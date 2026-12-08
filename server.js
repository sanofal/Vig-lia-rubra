// Servidor Socket.IO do Vigília Rubra.
// Uso: npm i socket.io  &&  node servidor-vigilia.js   (porta em PORT, padrão 3000)
// Repassa posição, nome, personagem, recargas e o horário do anfitrião; também repassa
// eventos de gerador/apagão entre os jogadores da sala.
const http = require('http');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const MAX = 8;
const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('Vigilia Rubra multiplayer OK'); });
const io = new Server(server, { cors: { origin: '*' } });
const salas = new Map();

const limpa = (s, n) => String(s || '').replace(/[<>]/g, '').trim().slice(0, n);
const num = v => (Number.isFinite(v) ? v : undefined);
function codigo() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c;
  do { c = ''; for (let i = 0; i < 6; i++) c += A[Math.floor(Math.random() * A.length)]; } while (salas.has(c));
  return c;
}
const lista = () => [...salas.entries()].map(([code, s]) => ({ code, count: s.jogadores.size, max: MAX })).filter(r => r.count < r.max);

function sair(socket) {
  const code = socket.data.sala; if (!code) return;
  const s = salas.get(code);
  socket.leave(code); socket.data.sala = null;
  if (!s) return;
  s.jogadores.delete(socket.id);
  socket.to(code).emit('room:player-left', socket.id);
  if (!s.jogadores.size) salas.delete(code);
  else if (s.host === socket.id) { s.host = s.jogadores.keys().next().value; io.to(code).emit('room:host', s.host); }
  io.emit('rooms:list', lista());
}

io.on('connection', socket => {
  socket.data.sala = null;
  socket.on('rooms:list', () => socket.emit('rooms:list', lista()));

  socket.on('room:create', (d, ack) => {
    sair(socket);
    const code = codigo();
    salas.set(code, { host: socket.id, jogadores: new Map([[socket.id, { id: socket.id, name: limpa(d && d.name, 18) || 'Sobrevivente' }]]) });
    socket.join(code); socket.data.sala = code;
    if (typeof ack === 'function') ack({ ok: true, code, host: true });
    io.emit('rooms:list', lista());
  });

  socket.on('room:join', (d, ack) => {
    const code = limpa(d && d.code, 6).toUpperCase();
    const s = salas.get(code);
    if (!s) return typeof ack === 'function' && ack({ ok: false, error: 'Sala não encontrada.' });
    if (s.jogadores.size >= MAX) return typeof ack === 'function' && ack({ ok: false, error: 'Sala cheia.' });
    sair(socket);
    s.jogadores.set(socket.id, { id: socket.id, name: limpa(d && d.name, 18) || 'Sobrevivente' });
    socket.join(code); socket.data.sala = code;
    if (typeof ack === 'function') ack({ ok: true, code, host: s.host === socket.id });
    socket.emit('room:players', [...s.jogadores.values()].filter(p => p.id !== socket.id).map(p => Object.assign({ host: p.id === s.host }, p)));
    io.emit('rooms:list', lista());
  });

  socket.on('player:state', d => {
    const code = socket.data.sala, s = code && salas.get(code);
    if (!s || !d) return;
    const est = { id: socket.id, name: limpa(d.name, 18) || 'Sobrevivente', classe: limpa(d.classe, 20),
      x: num(d.x), z: num(d.z), yaw: num(d.yaw), r1: num(d.r1), r2: num(d.r2), host: s.host === socket.id };
    if (est.host && Number.isFinite(d.tempo)) est.tempo = d.tempo;
    s.jogadores.set(socket.id, Object.assign(s.jogadores.get(socket.id) || {}, est));
    socket.to(code).emit('player:state', est);
  });

  socket.on('room:event', d => {
    const code = socket.data.sala, s = code && salas.get(code);
    if (!s || !d) return;
    const tipo = limpa(d.tipo, 20);
    if (!['gerador', 'apagao'].includes(tipo)) return;
    const eu = s.jogadores.get(socket.id) || {};
    socket.to(code).emit('room:event', { tipo, i: Number.isInteger(d.i) ? d.i : undefined, name: eu.name || 'Jogador', from: socket.id });
  });

  socket.on('disconnect', () => sair(socket));
});

server.listen(PORT, () => console.log('Vigília Rubra multiplayer na porta ' + PORT));
