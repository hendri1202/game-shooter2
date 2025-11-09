const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const rateLimit = require('express-rate-limit');
const Joi = require('joi');
const config = require('./config');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
app.use(express.json());

// Rate limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api/', apiLimiter);

// Validation middleware
const validate = (schema) => (req, res, next) => {
  const { error } = schema.validate(req.body);
  if (error) {
    return res.status(400).json({ error: error.details[0].message });
  }
  next();
};

// Serve static files from project root
const staticDir = path.resolve(__dirname);
app.use(express.static(staticDir));

// Simple in-memory player/room/server registry
// Public servers 1..10
const publics = new Map(); // serverId -> { rooms: Map(roomName -> Set(socketId)) }
for (let i = 1; i <= 10; i++) publics.set(i, { rooms: new Map(), state: new Map() });

// Players indexed by socket id
const players = new Map(); // id -> { x,y,aim:{x,y}, color, name, publicId, room }

function pickRoomForPublic(publicId) {
  const pub = publics.get(publicId);
  if (!pub) return null;

  // Find a not-full room
  for (const [roomName, members] of pub.rooms.entries()) {
    if (members.size < config.ROOM_CAPACITY) {
      return roomName;
    }
  }

  // If no rooms are available, create a new one
  if (pub.rooms.size < config.MAX_ROOMS_PER_PUBLIC) {
    const roomName = `p${publicId}-r${pub.rooms.size + 1}`;
    pub.rooms.set(roomName, new Set());
    pub.state.set(roomName, createRoomState());
    return roomName;
  }

  return null;
}

function summarizePublicServers() {
  const list = [];
  for (let i = 1; i <= 10; i++) {
    const pub = publics.get(i);
    let playersOnline = 0;
    for (const members of pub.rooms.values()) playersOnline += members.size;
    list.push({
      id: i,
      players: playersOnline,
      capacity: config.ROOM_CAPACITY * config.MAX_ROOMS_PER_PUBLIC,
      roomsUsed: pub.rooms.size,
      roomsMax: config.MAX_ROOMS_PER_PUBLIC,
      full: playersOnline >= config.ROOM_CAPACITY * config.MAX_ROOMS_PER_PUBLIC,
    });
  }
  return list;
}

app.get('/api/servers', (req, res) => {
  try {
    res.json({ servers: summarizePublicServers() });
  } catch (error) {
    console.error('Error in /api/servers:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/rooms', (req, res) => {
  try {
    const publicId = Number(req.query.publicId);
    const pub = publics.get(publicId);
    if (!pub) return res.status(404).json({ rooms: [] });
    const rooms = [];
    for (const [name, members] of pub.rooms.entries()) rooms.push({ name, count: members.size, capacity: config.ROOM_CAPACITY });
    res.json({ rooms });
  } catch (error) {
    console.error('Error in /api/rooms:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

const loginSchema = Joi.object({
  name: Joi.string().trim().min(3).required(),
});

app.post('/api/login', validate(loginSchema), (req, res) => {
  try {
    const { name } = req.body;
    res.json({ ok: true, name: name.trim() });
  } catch (error) {
    console.error('Error in /api/login:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

io.on('connection', (socket) => {
  try {
    // Initialize minimal state for the new player
    players.set(socket.id, { x: 0, y: 0, aim: { x: 1, y: 0 }, color: '#ffa94d', name: null, publicId: null, room: null });

    socket.on('hello', ({ color, name }) => {
      try {
        const p = players.get(socket.id) || { x: 0, y: 0, aim: { x: 1, y: 0 } };
        p.color = color || p.color;
        p.name = typeof name === 'string' ? name : p.name;
        players.set(socket.id, p);
        // If not in a room, init is limited (no other players). Client will join public server later if MP.
        socket.emit('init', { id: socket.id, players: {} });
      } catch (error) {
        console.error('Error in "hello" event handler:', error);
      }
    });

    // Join a public server and auto-assign to a room
    socket.on('joinPublic', ({ publicId, name, color, roomName }) => {
      try {
        const pid = Number(publicId);
        if (!publics.has(pid)) return socket.emit('serverError', { error: 'Public server tidak ditemukan' });
        const pub = publics.get(pid);
        let chosen = roomName;
        if (roomName === '__new__'){
          if (pub.rooms.size >= config.MAX_ROOMS_PER_PUBLIC) return socket.emit('serverFull', { publicId: pid });
          chosen = `p${pid}-r${pub.rooms.size + 1}`;
          pub.rooms.set(chosen, new Set());
          pub.state.set(chosen, createRoomState());
        } else if (typeof chosen === 'string' && pub.rooms.has(chosen)) {
          const m = pub.rooms.get(chosen);
          if (m.size >= config.ROOM_CAPACITY) return socket.emit('serverFull', { publicId: pid });
        } else {
          chosen = pickRoomForPublic(pid);
        }
        if (!chosen) return socket.emit('serverFull', { publicId: pid });
        const members = pub.rooms.get(chosen);
        // Leave previous room if any
        const prev = players.get(socket.id);
        if (prev && prev.room) {
          const pPub = publics.get(prev.publicId);
          const pMembers = pPub?.rooms.get(prev.room);
          pMembers?.delete(socket.id);
          socket.leave(prev.room);
        }
        // Join new room
        members.add(socket.id);
        socket.join(chosen);
        const p = players.get(socket.id);
        if (name) p.name = name;
        if (color) p.color = color;
        p.publicId = pid;
        p.room = chosen;
        players.set(socket.id, p);

        // Prepare snapshot of players in this room
        const snapshot = {};
        for (const id of members.values()) {
          const s = players.get(id);
          if (s) snapshot[id] = { x: s.x, y: s.y, aim: s.aim, color: s.color, name: s.name };
        }
        socket.emit('init', { id: socket.id, players: snapshot, publicId: pid, room: chosen });
        socket.to(chosen).emit('join', { id: socket.id, color: p.color, name: p.name });
        // Send initial world state
        const st = pub.state.get(chosen) || createRoomState();
        pub.state.set(chosen, st);
        socket.emit('world', serializeWorld(st));
      } catch (error) {
        console.error('Error in "joinPublic" event handler:', error);
      }
    });

    socket.on('state', ({ x, y, aim }) => {
      try {
        const p = players.get(socket.id);
        if (!p) return;
        if (typeof x === 'number') p.x = x;
        if (typeof y === 'number') p.y = y;
        if (aim && typeof aim.x === 'number' && typeof aim.y === 'number') p.aim = aim;
        const room = p.room;
        if (room) socket.to(room).emit('state', { id: socket.id, x: p.x, y: p.y, aim: p.aim });
        else socket.broadcast.emit('state', { id: socket.id, x: p.x, y: p.y, aim: p.aim });
      } catch (error) {
        console.error('Error in "state" event handler:', error);
      }
    });

    socket.on('shoot', ({ x, y, a, count, spread, color }) => {
      try {
        const p = players.get(socket.id);
        if (!p) return;
        const col = color || p.color;
        const room = p.room;
        const payload = { id: socket.id, x: x ?? p.x, y: y ?? p.y, a, count, spread, color: col };
        if (room) socket.to(room).emit('shoot', payload);
        else socket.broadcast.emit('shoot', payload);
        // If in a room, add authoritative bullets to the room state
        if (room) {
          const pub = publics.get(p.publicId);
          const st = pub?.state.get(room);
          if (st) {
            const cnt = Math.max(1, Math.min(8, Number(count)||1));
            const sp = Number(spread)||0;
            const spreadTotal = sp * (cnt-1);
            for (let i=0;i<cnt;i++){
              const ang = a + (i*sp - spreadTotal/2);
              const v = fromAngle(ang, 420);
              st.bullets.push({ x: payload.x + Math.cos(ang)*16, y: payload.y + Math.sin(ang)*16, vx: v.x, vy: v.y, r: 3.2, life: 2.0, owner: socket.id, aoe: 0 });
            }
          }
        }
      } catch (error) {
        console.error('Error in "shoot" event handler:', error);
      }
    });

    socket.on('rocket', ({ x, y, a, color }) => {
      try {
        const p = players.get(socket.id);
        if (!p) return;
        const col = color || p.color;
        const room = p.room;
        const payload = { id: socket.id, x: x ?? p.x, y: y ?? p.y, a, color: col };
        if (room) socket.to(room).emit('rocket', payload);
        else socket.broadcast.emit('rocket', payload);
        if (room) {
          const pub = publics.get(p.publicId);
          const st = pub?.state.get(room);
          if (st){
            const v = fromAngle(a, 260);
            st.bullets.push({ x: payload.x + Math.cos(a)*18, y: payload.y + Math.sin(a)*18, vx: v.x, vy: v.y, r: 5.0, life: 3.5, owner: socket.id, aoe: 80 });
          }
        }
      } catch (error) {
        console.error('Error in "rocket" event handler:', error);
      }
    });

    socket.on('disconnect', () => {
      try {
        const p = players.get(socket.id);
        if (p?.room && publics.has(p.publicId)) {
          const pub = publics.get(p.publicId);
          const members = pub.rooms.get(p.room);
          members?.delete(socket.id);
          // Optional: clean empty rooms
          if (members && members.size === 0) {
            pub.rooms.delete(p.room);
            pub.state.delete(p.room);
          }
          socket.to(p.room).emit('leave', { id: socket.id });
        } else {
          socket.broadcast.emit('leave', { id: socket.id });
        }
        players.delete(socket.id);
      } catch (error) {
        console.error('Error in "disconnect" event handler:', error);
      }
    });
  } catch (error) {
    console.error('Error in io.on("connection"):', error);
  }
});

// ===== Authoritative world simulation (per room) =====
function createRoomState(){
  return { enemies: [], bullets: [], score: 0, waveTime: 0, spawnTimer: 0, spawnInterval: 1.2 };
}
function fromAngle(a, mag=1){ return { x: Math.cos(a)*mag, y: Math.sin(a)*mag }; }
function clamp(v, min, max){ return Math.max(min, Math.min(max, v)); }
function dist2(x1,y1,x2,y2){ const dx=x2-x1, dy=y2-y1; return dx*dx+dy*dy; }
function spawnEnemy(st){
  const margin=24; const side=(Math.random()*4)|0; let x=0,y=0;
  if(side===0){ x=Math.random()*config.WORLD_W; y=-margin; }
  if(side===1){ x=config.WORLD_W+margin; y=Math.random()*config.WORLD_H; }
  if(side===2){ x=Math.random()*config.WORLD_W; y=config.WORLD_H+margin; }
  if(side===3){ x=-margin; y=Math.random()*config.WORLD_H; }
  const t=st.waveTime; let kind='chaser'; const r=Math.random(); if(t>8&&r<0.25) kind='fast'; if(t>20&&r<0.42) kind='fast'; if(t>30&&r<0.16) kind='tank';
  const hp = kind==='tank'?8:(kind==='fast'?2:3);
  st.enemies.push({ id: Date.now().toString()+Math.random().toString(36).slice(2), x, y, vx:0, vy:0, r: kind==='tank'?18:12, kind, hp });
}
function stepRoom(pub, roomName, dt){
  const st = pub.state.get(roomName);
  if(!st) return;
  st.waveTime += dt;
  st.spawnTimer -= dt;
  const targetInterval = clamp(1.2 - Math.min(0.8, Math.floor(st.waveTime/10)*0.1) - (st.waveTime*0.008), 0.35, 1.2);
  st.spawnInterval = st.spawnInterval*0.98 + targetInterval*0.02;
  while(st.spawnTimer<=0){ spawnEnemy(st); st.spawnTimer += st.spawnInterval; }
  // players in room
  const members = pub.rooms.get(roomName) || new Set();
  const plist = Array.from(members).map(id=>({ id, p: players.get(id) })).filter(o=>!!o.p);
  // enemy AI move towards nearest player
  for(const e of st.enemies){
    if(plist.length>0){
      let best=plist[0].p; let bestd=Infinity;
      for(const {p} of plist){ const d=dist2(e.x,e.y,p.x,p.y); if(d<bestd){ bestd=d; best=p; } }
      const dx=best.x-e.x, dy=best.y-e.y; const L=Math.hypot(dx,dy)||1; let spd = e.kind==='tank'?55:(e.kind==='fast'?120:85);
      e.vx = (dx/L)*spd; e.vy=(dy/L)*spd;
    }
    e.x += e.vx*dt; e.y += e.vy*dt; e.x=clamp(e.x,0,config.WORLD_W); e.y=clamp(e.y,0,config.WORLD_H);
  }
  // bullets
  for(const b of st.bullets){ b.x += b.vx*dt; b.y += b.vy*dt; b.life -= dt; }
  st.bullets = st.bullets.filter(b=> b.life>0 && b.x>-50 && b.y>-50 && b.x<config.WORLD_W+50 && b.y<config.WORLD_H+50);
  // collisions
  for(const b of st.bullets){
    let hit=false;
    for(const e of st.enemies){ const rr=b.r+e.r; if(dist2(b.x,b.y,e.x,e.y) <= rr*rr){
      if(b.aoe && b.aoe>0){ const r2 = b.aoe*b.aoe; for(const e2 of st.enemies){ if(dist2(b.x,b.y,e2.x,e2.y)<=r2){ e2.hp -= (b.aoe>0?3:1); e2.lastOwner = b.owner || e2.lastOwner; } }
      } else { e.hp -= 1; e.lastOwner = b.owner || e.lastOwner; }
      hit=true; break; }
    }
    if(hit){ b.life=0; }
  }
  // remove dead, award score + coins (to last hitter)
  const alive=[];
  for(const e of st.enemies){ if(e.hp>0) alive.push(e); else {
      const reward = e.kind==='tank'?25:(e.kind==='fast'?10:12);
      st.score += reward;
      if (e.lastOwner){
        const sock = io.sockets.sockets.get(e.lastOwner);
        if (sock) sock.emit('coins', { delta: reward });
      }
    } }
  st.enemies = alive;
}

// Broadcast snapshots
const TICK = 1000 / config.TICK_RATE;
const SNAP = 1000 / config.SNAPSHOT_RATE;
let accSnap = 0;
setInterval(() => {
  const dt = TICK/1000;
  for (let pid=1; pid<=10; pid++){
    const pub = publics.get(pid); if(!pub) continue;
    for (const roomName of pub.rooms.keys()) stepRoom(pub, roomName, dt);
  }
  accSnap += TICK;
  if (accSnap >= SNAP){
    accSnap = 0;
    for (let pid=1; pid<=10; pid++){
      const pub = publics.get(pid); if(!pub) continue;
      for (const [roomName, st] of pub.state.entries()){
        io.to(roomName).emit('world', serializeWorld(st));
      }
    }
  }
}, TICK);

function serializeWorld(st){
  return { score: st.score, enemies: st.enemies.map(e=>({ id:e.id, x:e.x, y:e.y, kind:e.kind, hp:e.hp })) };
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Neon Arena server running at http://localhost:${PORT}`);
});
