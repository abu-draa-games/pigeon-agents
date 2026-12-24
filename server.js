// عملاء الحمام أونلاين — عزبة أبو دراع لإنتاج الألعاب
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  if (p === '/healthz') { res.writeHead(200); return res.end('ok'); }
  const file = path.join(PUB, path.normalize(p));
  if (!file.startsWith(PUB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); return res.end('not found');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store, no-cache, must-revalidate' });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ server, maxPayload: 512 * 1024 });
const rooms = new Map();
const CHARACTERS = ['أحمد طارق', 'الكوش', 'فشاوى', 'مصطفى أبو كلبه', 'الناغى'];
let nextId = 1;

const norm = s => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 24);
const isMustafa = n => /مصطف/.test(n);
const isNagy = n => /الناغ/.test(n);
function makeCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let c; do { c = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); } while (rooms.has(c));
  return c;
}
function send(ws, obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function broadcast(room, obj, exceptId) {
  for (const p of room.players.values()) if (!p.bot && p.id !== exceptId) send(p.ws, obj);
}
function publicPlayers(room) {
  return [...room.players.values()].map(p => ({ id: p.id, name: p.name, host: p.id === room.hostId, bot: !!p.bot, alive: p.alive, hp: p.hp, kills: p.kills, x: p.x, z: p.z, ry: p.ry, fat: p.fat }));
}
function lobby(room) { broadcast(room, { t: 'lobby', code: room.code, hostId: room.hostId, players: publicPlayers(room), started: room.started }); }

function spawnPos(i) { const a = i / 6 * Math.PI * 2; return { x: Math.cos(a) * 16, z: Math.sin(a) * 11 }; }

function startMatch(room, fill) {
  if (fill) {
    let i = 0;
    while (room.players.size < 6) {
      const taken = new Set([...room.players.values()].map(p => p.name));
      const name = CHARACTERS.find(c => !taken.has(c)) || ('عميل ' + (++i));
      const id = 'bot' + (nextId++);
      const pos = spawnPos(room.players.size);
      room.players.set(id, { id, name, bot: true, ws: null, alive: true, hp: isMustafa(name) ? 130 : 100, kills: 0, fat: isMustafa(name), x: pos.x, z: pos.z, ry: Math.random() * 6.28, tx: pos.x, tz: pos.z, shootAt: Date.now() + 8000 + Math.random() * 12000 });
    }
  }
  let i = 0;
  for (const p of room.players.values()) {
    const pos = spawnPos(i++);
    p.x = pos.x; p.z = pos.z; p.alive = true; p.kills = 0;
    p.hp = isMustafa(p.name) ? 130 : 100; p.fat = isMustafa(p.name);
  }
  room.started = true; room.startedAt = Date.now(); room.zoneR = 46; room.eventAt = Date.now() + 13000;
  broadcast(room, { t: 'start', code: room.code, players: publicPlayers(room), zoneR: room.zoneR });
}

function checkWin(room) {
  if (!room.started) return;
  const alive = [...room.players.values()].filter(p => p.alive);
  if (room.players.size > 1 && alive.length <= 1) {
    room.started = false;
    broadcast(room, { t: 'end', winner: alive[0] ? { id: alive[0].id, name: alive[0].name } : null, players: publicPlayers(room) });
    lobby(room);
  }
}
function damage(room, target, dmg, from) {
  if (!target || !target.alive || !room.started) return;
  target.hp -= dmg;
  broadcast(room, { t: 'hp', id: target.id, hp: Math.max(0, target.hp), from: from ? from.name : '' });
  if (target.hp <= 0) {
    target.alive = false; target.hp = 0;
    if (from) from.kills++;
    broadcast(room, { t: 'death', id: target.id, name: target.name, by: from ? from.name : 'المنطقة', players: publicPlayers(room) });
    checkWin(room);
  }
}

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (!room.started) continue;
    // أحداث كل ~30 ثانية
    if (now >= room.eventAt) {
      room.eventAt = now + 30000;
      const ev = ['bread', 'disco', 'cat', 'gold'][Math.floor(Math.random() * 4)];
      broadcast(room, { t: 'event', ev, x: (Math.random()-0.5)*44, z: (Math.random()-0.5)*30, dir: Math.random()<0.5?1:-1 });
    }
    // منطقة بتضيق بعد دقيقة
    const elapsed = (now - room.startedAt) / 1000;
    const targetR = elapsed < 40 ? 46 : elapsed < 95 ? 46-(elapsed-40)/55*19 : elapsed < 155 ? 27-(elapsed-95)/60*10 : Math.max(10.5, 17-(elapsed-155)/60*6.5);
    if (Math.abs(targetR - room.zoneR) > 0.5) { room.zoneR = targetR; broadcast(room, { t: 'zone', r: room.zoneR }); }
    for (const p of room.players.values()) {
      if (p.alive && Math.hypot(p.x, p.z) > room.zoneR) damage(room, p, 1, null);
    }
    // عملاء كمبيوتر
    for (const p of room.players.values()) {
      if (!p.bot || !p.alive) continue;
      const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
      if (d < 1) { p.tx = (Math.random() - 0.5) * 40; p.tz = (Math.random() - 0.5) * 26; }
      else { const sp = (p.fat ? 0.045 : 0.07); p.x += dx / d * sp; p.z += dz / d * sp; p.ry = Math.atan2(dx, dz); }
      if (now > p.shootAt) {
        p.shootAt = now + 9000 + Math.random() * 14000;
        const targets = [...room.players.values()].filter(q => q.alive && q.id !== p.id);
        if (targets.length && Math.random() < 0.55) {
          const q = targets[Math.floor(Math.random() * targets.length)];
          broadcast(room, { t: 'shot', id: p.id, x: p.x, z: p.z, ry: Math.atan2(q.x - p.x, q.z - p.z) });
          if (Math.random() < 0.4) damage(room, q, 16, p);
        }
      }
    }
    broadcast(room, { t: 'bots', players: [...room.players.values()].filter(p => p.bot).map(p => ({ id: p.id, x: p.x, z: p.z, ry: p.ry, alive: p.alive, hp: p.hp })) });
  }
}, 200);

wss.on('connection', ws => {
  ws.isAlive = true; ws.on('pong', () => ws.isAlive = true);
  let me = null, room = null;
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'create' || m.t === 'join') {
      const name = norm(m.name);
      if (!name) return send(ws, { t: 'error', msg: 'اكتب اسمك الأول' });
      // already in a room on this socket: never re-register (host taps start/create/join again)
      if (me && room && room.players.get(me.id) === me) {
        send(ws, { t: 'joined', id: me.id, code: room.code, host: room.hostId === me.id });
        lobby(room);
        return;
      }
      if (m.t === 'create') {
        room = { code: makeCode(), hostId: null, players: new Map(), started: false, zoneR: 34 };
        rooms.set(room.code, room);
      } else {
        room = rooms.get(String(m.code || '').trim().toUpperCase());
        if (!room) return send(ws, { t: 'error', msg: 'الكود غلط، اتأكد منه' });
        const self = [...room.players.values()].find(p => p.name === name && !p.bot && m.token && p.token === String(m.token).slice(0, 64));
        if (!self && room.started) return send(ws, { t: 'error', msg: 'الماتش بدأ خلاص، استنى اللي بعده' });
        if (!self && [...room.players.values()].filter(p => !p.bot).length >= 6) return send(ws, { t: 'error', msg: 'الغرفة مليانة' });
      }
      const token = String(m.token || '').slice(0, 64);
      // duplicate check excludes self: same name + same token = same player reconnecting/re-tapping
      const existing = [...room.players.values()].find(p => p.name === name && !p.bot);
      if (existing) {
        if (token && existing.token === token) {
          existing.ws = ws; me = existing;
          send(ws, { t: 'joined', id: me.id, code: room.code, host: room.hostId === me.id });
          lobby(room);
          return;
        }
        return send(ws, { t: 'error', msg: 'الاسم ده مستخدم في الغرفة، اختار غيره أو اكتب اسمك' });
      }
      const id = 'p' + (nextId++);
      me = { id, name, token, bot: false, ws, alive: true, hp: isMustafa(name) ? 130 : 100, kills: 0, fat: isMustafa(name), x: 0, z: 0, ry: 0 };
      room.players.set(id, me);
      if (!room.hostId) room.hostId = id;
      send(ws, { t: 'joined', id, code: room.code, host: room.hostId === id });
      lobby(room);
      return;
    }
    if (!me || !room) return;
    if (m.t === 'start') {
      if (room.hostId !== me.id) return send(ws, { t: 'error', msg: 'صاحب الغرفة بس اللي يبدأ' });
      if (!room.started) startMatch(room, m.fill !== false);
    } else if (m.t === 'state') {
      me.x = +m.x || 0; me.z = +m.z || 0; me.ry = +m.ry || 0;
      broadcast(room, { t: 'state', id: me.id, x: me.x, z: me.z, y: +m.y||0, ry: me.ry, weapon: !!m.weapon, peck: !!m.peck, dance: !!m.dance, flap: !!m.flap }, me.id);
    } else if (m.t === 'shot') {
      broadcast(room, { t: 'shot', id: me.id, name: me.name, x: me.x, z: me.z, ry: +m.ry || 0, weaponType: String(m.weaponType||'revolver') }, me.id);
    } else if (m.t === 'hit') {
      const target = room.players.get(m.target);
      if (target && target.id !== me.id && me.alive) damage(room, target, Math.min(60, Math.max(1, +m.dmg || 25)), me);
    } else if (m.t === 'ability') {
      broadcast(room, { t: 'ability', id: me.id, name: me.name, kind: String(m.kind || ''), x: +m.x || 0, z: +m.z || 0 }, me.id);
      if (m.kind === 'poop') {
        for (const p of room.players.values()) if (p.id !== me.id && p.alive && Math.hypot(p.x - m.x, p.z - m.z) < 3) damage(room, p, 12, me);
      }
    } else if (m.t === 'voice') {
      if (typeof m.data === 'string' && m.data.length < 400000) broadcast(room, { t: 'voice', id: me.id, name: me.name, data: m.data, mime: String(m.mime || 'audio/webm') }, me.id);
    } else if (m.t === 'selfhit') {
      if (me.alive) damage(room, me, Math.min(20, Math.max(1, +m.dmg || 3)), null);
    } else if (m.t === 'chat') {
      broadcast(room, { t: 'chat', name: me.name, msg: norm(m.msg).slice(0, 80) });
    }
  });
  ws.on('close', () => {
    if (!room || !me) return;
    if (me.ws !== ws) return; // stale socket after reconnect/reattach: player lives on new socket
    room.players.delete(me.id);
    if (room.hostId === me.id) {
      const next = [...room.players.values()].find(p => !p.bot);
      room.hostId = next ? next.id : null;
    }
    if ([...room.players.values()].every(p => p.bot)) rooms.delete(room.code);
    else { lobby(room); checkWin(room); }
  });
});

setInterval(() => { for (const ws of wss.clients) { if (!ws.isAlive) ws.terminate(); else { ws.isAlive = false; ws.ping(); } } }, 30000);

server.listen(PORT, () => console.log('عملاء الحمام أونلاين شغالة على بورت ' + PORT));
