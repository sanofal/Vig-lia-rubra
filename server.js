'use strict';
const http = require('http');
const { Server } = require('socket.io');
const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 6;
const rooms = new Map();
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Vigília Rubra Socket.IO server is online.');
});
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
  transports: ['websocket', 'polling'],
  pingInterval: 25000,
  pingTimeout: 20000
});
function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do { code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); }
  while (rooms.has(code));
  return code;
}
function publicRooms() {
  return [...rooms.values()].map(r => ({ code: r.code, count: r.players.size, max: MAX_PLAYERS }));
}
function sendRoomList(target) {
  if (target) target.emit('rooms:list', publicRooms());
  else io.emit('rooms:list', publicRooms());
}
function cleanName(value) {
  return String(value || 'Sobrevivente').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 18) || 'Sobrevivente';
}
function leaveRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.data.roomCode = null;
  socket.leave(code);
  if (!room) return;
  room.players.delete(socket.id);
  socket.to(code).emit('room:player-left', socket.id);
  if (room.players.size === 0) rooms.delete(code);
  else if (room.ownerId === socket.id) room.ownerId = room.players.keys().next().value;
  sendRoomList();
}
io.on('connection', socket => {
  socket.data.roomCode = null;
  socket.data.lastStateAt = 0;
  socket.on('rooms:list', () => sendRoomList(socket));
  socket.on('room:create', (data, ack) => {
    leaveRoom(socket);
    const code = makeCode();
    const player = { id: socket.id, name: cleanName(data && data.name), x: 0, z: 0, yaw: 0, classe: 'corredora' };
    const room = { code, ownerId: socket.id, players: new Map([[socket.id, player]]) };
    rooms.set(code, room);
    socket.data.roomCode = code;
    socket.join(code);
    if (typeof ack === 'function') ack({ ok: true, code, max: MAX_PLAYERS });
    sendRoomList();
  });
  socket.on('room:join', (data, ack) => {
    const code = String(data && data.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (socket.data.roomCode === code && rooms.has(code)) { if (typeof ack === 'function') ack({ ok: true, code, alreadyJoined: true, max: MAX_PLAYERS }); return; }
    const room = rooms.get(code);
    if (!room) { if (typeof ack === 'function') ack({ ok: false, error: 'Sala não encontrada.' }); return; }
    if (room.players.size >= MAX_PLAYERS) { if (typeof ack === 'function') ack({ ok: false, error: 'Sala cheia.' }); return; }
    leaveRoom(socket);
    const player = { id: socket.id, name: cleanName(data && data.name), x: 0, z: 0, yaw: 0, classe: 'corredora' };
    room.players.set(socket.id, player);
    socket.data.roomCode = code;
    socket.join(code);
    socket.emit('room:players', [...room.players.values()].filter(p => p.id !== socket.id));
    socket.to(code).emit('player:state', player);
    if (typeof ack === 'function') ack({ ok: true, code, max: MAX_PLAYERS });
    sendRoomList();
  });
  socket.on('player:state', data => {
    const code = socket.data.roomCode;
    const room = code && rooms.get(code);
    if (!room || !data || typeof data !== 'object') return;
    const now = Date.now();
    if (now - socket.data.lastStateAt < 45) return;
    socket.data.lastStateAt = now;
    const x = Number(data.x), z = Number(data.z), yaw = Number(data.yaw);
    if (![x, z, yaw].every(Number.isFinite)) return;
    const player = room.players.get(socket.id);
    if (!player) return;
    player.x = Math.max(-250, Math.min(250, x));
    player.z = Math.max(-250, Math.min(250, z));
    player.yaw = yaw;
    player.name = cleanName(data.name);
    player.classe = String(data.classe || 'corredora').slice(0, 24);
    socket.to(code).emit('player:state', player);
  });
  socket.on('disconnect', () => leaveRoom(socket));
});
server.listen(PORT, '0.0.0.0', () => console.log(`Vigília Rubra Socket.IO listening on ${PORT}`));
