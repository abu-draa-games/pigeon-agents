// عملاء الحمام أونلاين — عزبة أبو دراع لإنتاج الألعاب
'use strict';
const $ = id => document.getElementById(id);
const CHARACTERS = ['أحمد طارق', 'الكوش', 'فشاوى', 'مصطفى أبو كلبه', 'الناغى'];
const COLORS = [0x3b82f6, 0x22c55e, 0xf97316, 0xa855f7, 0xeab308, 0xef4444];
const isMustafa = n => /مصطف/.test(n || '');
const isNagy = n => /الناغ/.test(n || '');

let ws, myId = null, myName = '', isHost = false, roomCode = '', playing = false, muted = false;
let hp = 100, ammo = 3, aiming = false, suspicion = 0, alive = true;
const agents = new Map(); // id -> {name, group, hp, alive, fat, tx,tz,try, revealed}
let feedLines = [];

CHARACTERS.forEach(c => {
  const b = document.createElement('button'); b.textContent = c;
  b.onclick = () => { $('name').value = c; document.querySelectorAll('#chars button').forEach(x => x.classList.toggle('sel', x === b)); };
  $('chars').appendChild(b);
});

function connect(cb) {
  if (ws && ws.readyState === 1) return cb();
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(proto + '//' + location.host);
  ws.onopen = cb;
  ws.onmessage = e => handle(JSON.parse(e.data));
  ws.onclose = () => { if (playing) banner('انقطع الاتصال 😢'); };
}
function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
function myChosenName() { return $('name').value.trim(); }

$('createBtn').onclick = () => { myName = myChosenName(); if (!myName) return err('اكتب اسمك أو اختار شخصية الأول'); connect(() => send({ t: 'create', name: myName })); };
$('joinBtn').onclick = () => { myName = myChosenName(); if (!myName) return err('اكتب اسمك أو اختار شخصية الأول'); if (!$('code').value.trim()) return err('اكتب كود الغرفة'); connect(() => send({ t: 'join', name: myName, code: $('code').value.trim() })); };
$('startBtn').onclick = () => send({ t: 'start', fill: $('fill').checked });
$('againBtn').onclick = () => { $('endPanel').style.display = 'none'; $('lobbyPanel').style.display = 'flex'; };
function err(m) { $('err').textContent = m; }
function banner(m) { const b = $('banner'); b.textContent = m; b.style.opacity = 1; clearTimeout(b._t); b._t = setTimeout(() => b.style.opacity = 0, 2600); }
function feed(m) { feedLines.unshift(m); feedLines = feedLines.slice(0, 5); $('feed').innerHTML = feedLines.join('<br>'); }

function handle(m) {
  if (m.t === 'error') err(m.msg);
  else if (m.t === 'joined') { myId = m.id; roomCode = m.code; isHost = m.host; err(''); $('roomBox').style.display = 'block'; $('roomCode').textContent = m.code; }
  else if (m.t === 'lobby') {
    isHost = m.hostId === myId;
    $('players').innerHTML = m.players.map((p, i) => `<div class="slot ${p.id === myId ? 'me' : ''}"><span style="color:#${COLORS[i % 6].toString(16).padStart(6, '0')}">●</span> ${p.name}${p.id === myId ? ' (إنت)' : ''}${p.host ? ' 👑' : ''}</div>`).join('');
    $('startBtn').style.display = isHost ? 'block' : 'none';
    $('waitMsg').textContent = isHost ? 'ابعت الكود لصحابك، ولما يدخلوا دوس ابدأ اللعب' : 'مستني صاحب الغرفة يبدأ...';
  }
  else if (m.t === 'start') startGame(m);
  else if (m.t === 'state') { const a = agents.get(m.id); if (a) { a.tx = m.x; a.tz = m.z; a.try = m.ry; a.aim = m.aim; if (m.aim) reveal(a); } }
  else if (m.t === 'bots') m.players.forEach(p => { const a = agents.get(p.id); if (a) { a.tx = p.x; a.tz = p.z; a.try = p.ry; a.hp = p.hp; if (!p.alive) killVisual(a); } });
  else if (m.t === 'shot') { const a = agents.get(m.id); if (a) { reveal(a); muzzle(a.group.position, m.ry); panicFlock(a.group.position); } feed('🔫 ' + (m.name || 'عميل') + ' ضرب نار!'); }
  else if (m.t === 'hp') { const a = agents.get(m.id); if (a) a.hp = m.hp; if (m.id === myId) { hp = m.hp; flashRed(); updateStats(); } }
  else if (m.t === 'death') { const a = agents.get(m.id); if (a) killVisual(a); if (m.id === myId) { alive = false; banner('مت يا ' + myName + ' 💀'); } feed('💀 ' + m.by + ' خلّص على ' + m.name); }
  else if (m.t === 'event') doEvent(m.ev);
  else if (m.t === 'zone') { zoneR = m.r; if (zoneMesh) zoneMesh.scale.set(m.r, 1, m.r); }
  else if (m.t === 'ability') doAbilityVisual(m);
  else if (m.t === 'voice') playVoice(m);
  else if (m.t === 'end') {
    playing = false; $('hud').style.display = 'none';
    $('endTitle').textContent = m.winner ? (m.winner.id === myId ? '🏆 كسبت يا ' + myName + '!' : '🏆 كسب ' + m.winner.name) : 'تعادل!';
    $('endList').innerHTML = m.players.map(p => `${p.name} — قتلات: ${p.kills}`).join('<br>');
    $('endPanel').style.display = 'flex';
  }
}

// ---------- 3D ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9db8cc);
scene.fog = new THREE.Fog(0x9db8cc, 55, 130);
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 300);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
$('game').appendChild(renderer.domElement);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
scene.add(new THREE.HemisphereLight(0xdfefff, 0x8a7a5f, 0.95));
const sun = new THREE.DirectionalLight(0xfff2d8, 1.6);
sun.position.set(30, 45, 20); sun.castShadow = true;
sun.shadow.camera.left = -40; sun.shadow.camera.right = 40; sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -40;
scene.add(sun);

const mat = (c, r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
function box(w, h, d, c, x, y, z, parent = scene) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; }

// سطح العمارة
const roof = box(56, 1, 40, 0x8d9299, 0, -0.5, 0); roof.receiveShadow = true;
box(56, 1.6, 0.6, 0x6b7280, 0, 0.8, -20); box(56, 1.6, 0.6, 0x6b7280, 0, 0.8, 20);
box(0.6, 1.6, 40, 0x6b7280, -28, 0.8, 0); box(0.6, 1.6, 40, 0x6b7280, 28, 0.8, 0);
box(4, 3.4, 3, 0xa0522d, -20, 1.7, -13);           // مدخنة طوب
box(6, 2.2, 4, 0xb8bec6, 19, 1.1, -14);           // وحدة تكييف
box(5, 2.6, 5, 0x9aa3ad, 21, 1.3, 13);            // أوضة سلم
const tank = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 3.4, 14), mat(0x7d8791));
tank.position.set(-21, 1.7, 13); tank.castShadow = true; scene.add(tank);

// مدينة حوالين السطح
for (let i = 0; i < 42; i++) {
  const a = i / 42 * Math.PI * 2, r = 62 + Math.random() * 38, h = 12 + Math.random() * 26;
  const b = box(10 + Math.random() * 10, h, 10 + Math.random() * 10, [0xb6c2cc, 0xa8b6c4, 0xc4b8a6, 0x9fb0be][i % 4], Math.cos(a) * r, h / 2 - 6, Math.sin(a) * r);
  b.castShadow = false;
}
// سلك حمام
const wirePts = [new THREE.Vector3(-27, 7, -18), new THREE.Vector3(0, 5.6, -10), new THREE.Vector3(27, 7, -18)];
scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(new THREE.CatmullRomCurve3(wirePts).getPoints(30)), new THREE.LineBasicMaterial({ color: 0x222222 })));
box(0.25, 7, 0.25, 0x555555, -27, 3.5, -18); box(0.25, 7, 0.25, 0x555555, 27, 3.5, -18);

// يافطات
function signTexture(text, bg, fg) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = fg; g.lineWidth = 14; g.strokeRect(14, 14, 996, 228);
  g.fillStyle = fg; g.font = 'bold 92px system-ui, Tahoma, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 512, 134);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
function bench(x, z, ry, signText) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
  for (let i = 0; i < 3; i++) box(5.4, 0.16, 0.55, 0xb08954, 0, 1.05, -0.65 + i * 0.65, g);
  for (let i = 0; i < 2; i++) box(5.4, 0.5, 0.14, 0xb08954, 0, 1.75 + i * 0.75, -1.05, g);
  box(0.5, 1, 1.6, 0xe8e8e8, -2.3, 0.5, 0, g); box(0.5, 1, 1.6, 0xe8e8e8, 2.3, 0.5, 0, g);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.3), new THREE.MeshStandardMaterial({ map: signTexture(signText, '#173a5e', '#ffd25e'), roughness: 0.7 }));
  sign.position.set(0, 2.15, -0.96); g.add(sign);
  const back = sign.clone(); back.rotation.y = Math.PI; back.position.z = -1.14; g.add(back);
  return g;
}
bench(-12, -16.5, 0, 'عزبة أبو دراع لإنتاج الألعاب');
bench(12, 16.5, Math.PI, 'بحبك أوي يا ميدو');

// منطقة آمنة
let zoneR = 34;
const zoneMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 7, 48, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
zoneMesh.position.y = 3.5; zoneMesh.scale.set(34, 1, 34); scene.add(zoneMesh);

// حمامة
function makePigeon(fat, tint) {
  const g = new THREE.Group();
  const bodyC = tint || 0xb9c2cb;
  const s = fat ? 1.65 : 1;
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), mat(bodyC));
  body.scale.set(0.92 * s, 0.88 * s, 1.25 * s); body.position.y = 0.52 * s; body.castShadow = true; g.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), mat(0xe6ebef));
  belly.scale.set(0.85 * s, 0.8 * s, 1.05 * s); belly.position.set(0, 0.42 * s, 0.14); g.add(belly);
  const head = new THREE.Group(); head.position.set(0, 0.92 * s, 0.42 * s); g.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 12), mat(0x8fa3b5)); skull.castShadow = true; head.add(skull);
  const neck = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), mat(0x2e8b7a, 0.45));
  neck.scale.set(0.9, 1, 0.9); neck.position.set(0, -0.18, -0.05); head.add(neck);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 8), mat(0x444444));
  beak.rotation.x = Math.PI / 2; beak.position.set(0, -0.02, 0.28); head.add(beak);
  [-0.13, 0.13].forEach(x => { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), mat(0xd63c2a, 0.3)); eye.position.set(x, 0.05, 0.15); head.add(eye); });
  const shades = new THREE.Group();
  box(0.44, 0.13, 0.05, 0x111111, 0, 0.05, 0.19, shades);
  shades.visible = false; head.add(shades);
  const tail = box(0.34 * s, 0.06, 0.55, 0x7e8b97, 0, 0.55 * s, -0.62 * s, g); tail.rotation.x = 0.35;
  const wings = [];
  [-1, 1].forEach(side => {
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 10), mat(0xa7b3be));
    w.scale.set(0.28, 0.55 * s, 1.15 * s); w.position.set(side * 0.4 * s, 0.58 * s, -0.05); w.castShadow = true; g.add(w); wings.push(w);
    const foot = box(0.16, 0.05, 0.24, 0xd63c2a, side * 0.16, 0.03, 0.08, g);
  });
  g.userData = { head, wings, shades, fat, phase: Math.random() * 9 };
  return g;
}
function nameSprite(text, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d'); g.font = 'bold 58px system-ui, Tahoma'; g.textAlign = 'center';
  g.fillStyle = 'rgba(0,0,0,.55)'; const w = g.measureText(text).width + 36;
  g.beginPath(); g.roundRect(256 - w / 2, 24, w, 80, 20); g.fill();
  g.fillStyle = color || '#fff'; g.fillText(text, 256, 82);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
  sp.scale.set(2.6, 0.65, 1); sp.position.y = 1.85; return sp;
}

// سرب الحمام العادي
const flock = [];
for (let i = 0; i < 40; i++) {
  const p = makePigeon(false, [0xb9c2cb, 0xaeb9c4, 0xc7ced6, 0x9fb0be][i % 4]);
  p.position.set((Math.random() - 0.5) * 46, 0, (Math.random() - 0.5) * 30);
  p.rotation.y = Math.random() * 6.28; scene.add(p);
  flock.push({ g: p, tx: p.position.x, tz: p.position.z, wait: Math.random() * 3, fly: 0, vx: 0, vz: 0 });
}
function panicFlock(pos) {
  flock.forEach(f => { if (f.g.position.distanceTo(pos) < 14 && Math.random() < 0.75) { f.fly = 2.5 + Math.random() * 2; f.vx = (Math.random() - 0.5) * 9; f.vz = (Math.random() - 0.5) * 9; } });
}

// فتافيت
const crumbs = [];
function addCrumb(x, z, gold) {
  const c = new THREE.Mesh(new THREE.SphereGeometry(gold ? 0.3 : 0.17, 8, 6), mat(gold ? 0xffd25e : 0xd9a860, 0.6));
  c.position.set(x, 0.16, z); c.castShadow = true; scene.add(c);
  crumbs.push({ mesh: c, gold: !!gold });
}
for (let i = 0; i < 26; i++) addCrumb((Math.random() - 0.5) * 48, (Math.random() - 0.5) * 32, false);

// لاعبي
const me = { group: null, x: 0, z: 6, ry: 0, speed: 0, dash: 0, dance: 0 };
function startGame(m) {
  $('lobbyPanel').style.display = 'none'; $('endPanel').style.display = 'none'; $('hud').style.display = 'block';
  playing = true; alive = true; aiming = false; suspicion = 0;
  const mine = m.players.find(p => p.id === myId);
  hp = mine ? mine.hp : 100; ammo = 3;
  // شيل عملاء قدام
  agents.forEach(a => scene.remove(a.group)); agents.clear();
  if (me.group) scene.remove(me.group);
  m.players.forEach((p, i) => {
    const fat = isMustafa(p.name);
    const g = makePigeon(fat);
    g.position.set(p.x, 0, p.z); scene.add(g);
    const label = nameSprite(p.name, '#' + COLORS[i % 6].toString(16).padStart(6, '0'));
    label.visible = false; g.add(label);
    const marker = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 4), new THREE.MeshBasicMaterial({ color: 0xffd25e }));
    marker.rotation.x = Math.PI; marker.position.y = 2.5; marker.visible = false; g.add(marker);
    agents.set(p.id, { id: p.id, name: p.name, group: g, label, marker, hp: p.hp, alive: true, fat, tx: p.x, tz: p.z, try: 0, aim: false, revealed: false, dead: false });
    if (p.id === myId) { me.group = g; me.x = p.x; me.z = p.z; label.visible = false; }
  });
  banner('ابدأ! اختلط بالسرب 🕊️'); feed('🎯 آخر عميل واقف يكسب');
  updateStats();
}
function reveal(a) { a.revealed = true; a.label.visible = true; a.group.userData.shades.visible = true; }
function killVisual(a) {
  if (a.dead) return; a.dead = true; a.alive = false;
  a.group.rotation.z = Math.PI / 2; a.group.position.y = 0.25; a.label.visible = true;
  featherBurst(a.group.position);
}
function updateStats() {
  const aliveCount = [...agents.values()].filter(a => !a.dead).length;
  $('stats').innerHTML = `${myName}<br>❤️ ${Math.max(0, Math.round(hp))} &nbsp; 🔫 ${ammo}<br>🕊️ عملاء عايشين: ${aliveCount}<br>👁️ شك: ${Math.round(suspicion)}%`;
}
function flashRed() { document.body.style.boxShadow = 'inset 0 0 120px rgba(220,38,38,.8)'; setTimeout(() => document.body.style.boxShadow = '', 180); }

// مؤثرات
const particles = [];
function featherBurst(pos) {
  for (let i = 0; i < 22; i++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.1), new THREE.MeshBasicMaterial({ color: 0xe8edf1, side: THREE.DoubleSide }));
    f.position.copy(pos).y += 0.7; scene.add(f);
    particles.push({ m: f, vx: (Math.random() - 0.5) * 4, vy: 2 + Math.random() * 3, vz: (Math.random() - 0.5) * 4, life: 1.2 });
  }
}
function muzzle(pos, ry) {
  const f = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffc233 }));
  f.position.set(pos.x + Math.sin(ry) * 0.8, 0.85, pos.z + Math.cos(ry) * 0.8); scene.add(f);
  particles.push({ m: f, vx: 0, vy: 0, vz: 0, life: 0.09 });
}
function doEvent(ev) {
  if (ev === 'bread') { banner('🍞 مطر عيش!'); for (let i = 0; i < 16; i++) addCrumb((Math.random() - 0.5) * 44, (Math.random() - 0.5) * 30, false); flock.forEach(f => { f.tx = (Math.random() - 0.5) * 30; f.tz = (Math.random() - 0.5) * 20; f.wait = 0; }); }
  else if (ev === 'disco') { banner('🪩 ديسكو! ارقص'); discoUntil = performance.now() + 12000; }
  else if (ev === 'cat') { banner('🐱 قطة!!'); panicFlock(new THREE.Vector3(0, 0, 0)); cat.visible = true; cat.position.set(-24, 0, 0); catRun = 1; }
  else if (ev === 'gold') { banner('✨ فتاتة دهب!'); addCrumb((Math.random() - 0.5) * 40, (Math.random() - 0.5) * 26, true); }
  feed('📣 حدث: ' + { bread: 'مطر عيش', disco: 'ديسكو', cat: 'قطة', gold: 'فتاتة دهب' }[ev]);
}
let discoUntil = 0, catRun = 0;
const discoBall = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 0.9, roughness: 0.2 }));
discoBall.position.set(0, 9, 0); discoBall.visible = false; scene.add(discoBall);
const cat = new THREE.Group();
{ const b = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), mat(0xe08a3c)); b.scale.set(0.8, 0.7, 1.3); b.position.y = 0.55; cat.add(b);
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10), mat(0xe89a4c)); h.position.set(0, 0.85, 0.65); cat.add(h);
  [-0.18, 0.18].forEach(x => { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 4), mat(0xd67c2e)); ear.position.set(x, 1.2, 0.6); cat.add(ear); });
  const tail = box(0.12, 0.12, 0.9, 0xe08a3c, 0, 0.9, -0.8, cat); tail.rotation.x = -0.7;
  cat.visible = false; scene.add(cat); }

function doAbilityVisual(m) {
  const a = agents.get(m.id); if (!a) return;
  if (m.kind === 'poop') { dropPoop(m.x, m.z); feed('💩 ' + m.name + ' رمى قنبلة!'); }
  else if (m.kind === 'bait') { addCrumb(m.x, m.z, false); flock.forEach(f => { if (f.g.position.distanceTo(new THREE.Vector3(m.x, 0, m.z)) < 16) { f.tx = m.x + (Math.random() - 0.5) * 3; f.tz = m.z + (Math.random() - 0.5) * 3; f.wait = 0; } }); }
  else if (m.kind === 'dance') { a.danceUntil = performance.now() + 4000; }
}
function dropPoop(x, z) {
  const p = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), mat(0xffffff));
  p.position.set(x, 5, z); scene.add(p); particles.push({ m: p, vx: 0, vy: -7, vz: 0, life: 0.75, splat: true });
}

// ---------- تحكم ----------
const joy = { x: 0, y: 0, active: false };
const joyEl = $('joy'), stick = $('stick');
function joyMove(e) {
  const r = joyEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
  const d = Math.hypot(dx, dy); if (d > 1) { dx /= d; dy /= d; }
  joy.x = dx; joy.y = dy;
  stick.style.left = (37 + dx * 36) + 'px'; stick.style.top = (37 + dy * 36) + 'px';
}
joyEl.addEventListener('pointerdown', e => { joy.active = true; joyEl.setPointerCapture(e.pointerId); joyMove(e); });
joyEl.addEventListener('pointermove', e => { if (joy.active) joyMove(e); });
const joyEnd = () => { joy.active = false; joy.x = joy.y = 0; stick.style.left = '37px'; stick.style.top = '37px'; };
joyEl.addEventListener('pointerup', joyEnd); joyEl.addEventListener('pointercancel', joyEnd);
const keys = {};
addEventListener('keydown', e => keys[e.key.toLowerCase()] = true);
addEventListener('keyup', e => keys[e.key.toLowerCase()] = false);
let camYaw = 0, dragging = false, lastPX = 0;
renderer.domElement.addEventListener('pointerdown', e => { dragging = true; lastPX = e.clientX; });
addEventListener('pointermove', e => { if (dragging) { camYaw -= (e.clientX - lastPX) * 0.006; lastPX = e.clientX; } });
addEventListener('pointerup', () => dragging = false);

let cooldowns = {};
function cd(k, ms) { const now = performance.now(); if (cooldowns[k] && now < cooldowns[k]) return false; cooldowns[k] = now + ms; return true; }

$('bAim').onclick = () => { if (!playing || !alive) return; aiming = !aiming; $('cross').style.display = aiming ? 'block' : 'none'; if (me.group) me.group.userData.shades.visible = aiming; if (aiming) suspicion = Math.min(100, suspicion + 25); updateStats(); };
$('bShoot').onclick = () => {
  if (!playing || !alive) return;
  if (!aiming) { $('bAim').click(); return; }
  if (ammo <= 0) return banner('مفيش ذخيرة! انقر فتافيت 🌾');
  if (!cd('shoot', 450)) return;
  ammo--; suspicion = 100; updateStats();
  send({ t: 'shot', ry: me.ry }); muzzle(me.group.position, me.ry); panicFlock(me.group.position);
  // أقرب عميل في اتجاه التصويب
  let best = null, bestScore = 0.35;
  agents.forEach(a => {
    if (a.id === myId || a.dead) return;
    const dx = a.group.position.x - me.x, dz = a.group.position.z - me.z, d = Math.hypot(dx, dz);
    if (d > 30) return;
    let diff = Math.abs(Math.atan2(dx, dz) - me.ry); diff = Math.min(diff, Math.PI * 2 - diff);
    const score = diff + d * 0.004;
    if (score < bestScore) { bestScore = score; best = a; }
  });
  if (best) { send({ t: 'hit', target: best.id, dmg: 34 }); featherBurst(best.group.position); feed('🎯 صبت ' + best.name); }
  else {
    // حمامة بريئة؟
    const innocent = flock.find(f => f.g.position.distanceTo(me.group.position) < 18 && Math.abs(Math.atan2(f.g.position.x - me.x, f.g.position.z - me.z) - me.ry) < 0.2);
    if (innocent) { featherBurst(innocent.g.position); innocent.fly = 3; banner('ضربت حمامة بريئة! 😱'); suspicion = 100; panicFlock(me.group.position); }
  }
};
$('bPeck').onclick = () => {
  if (!playing || !alive || !cd('peck', 350)) return;
  me.peckUntil = performance.now() + 400;
  const i = crumbs.findIndex(c => Math.hypot(c.mesh.position.x - me.x, c.mesh.position.z - me.z) < 2.2);
  if (i >= 0) { const c = crumbs.splice(i, 1)[0]; scene.remove(c.mesh); ammo += c.gold ? 6 : 2; if (c.gold) hp = Math.min(isMustafa(myName) ? 130 : 100, hp + 25); banner(c.gold ? '✨ فتاتة دهب! +ذخيرة وصحة' : '🌾 +ذخيرة'); updateStats(); setTimeout(() => addCrumb((Math.random() - 0.5) * 48, (Math.random() - 0.5) * 32, false), 4000); }
};
$('bDash').onclick = () => { if (playing && alive && cd('dash', 2500)) { me.dash = 0.55; featherBurst(me.group.position); } };
$('bPoop').onclick = () => { if (!playing || !alive || !cd('poop', 5000)) return; const x = me.x + Math.sin(me.ry) * 5, z = me.z + Math.cos(me.ry) * 5; dropPoop(x, z); send({ t: 'ability', kind: 'poop', x, z }); };
$('bBait').onclick = () => { if (!playing || !alive || !cd('bait', 6000)) return; const x = me.x + Math.sin(me.ry) * 7, z = me.z + Math.cos(me.ry) * 7; doAbilityVisual({ id: myId, name: myName, kind: 'bait', x, z }); send({ t: 'ability', kind: 'bait', x, z }); };
$('bDance').onclick = () => { if (!playing || !alive || !cd('dance', 3000)) return; me.dance = 4; send({ t: 'ability', kind: 'dance', x: me.x, z: me.z }); if (performance.now() < discoUntil) banner('🪩 الحمام بيحب رقصك!'); };
$('bMute').onclick = () => { muted = !muted; $('bMute').textContent = muted ? '🔇' : '🔊'; };

// صوت لاسلكي: امسك واتكلم
let recorder = null, chunks = [];
$('bMic').addEventListener('pointerdown', async e => {
  e.preventDefault();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recorder = new MediaRecorder(stream); chunks = [];
    recorder.ondataavailable = ev => chunks.push(ev.data);
    recorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      if (blob.size > 280000) return banner('الصوت طويل أوي');
      const r = new FileReader();
      r.onload = () => send({ t: 'voice', data: String(r.result).split(',')[1], mime: blob.type });
      r.readAsDataURL(blob);
    };
    recorder.start(); $('bMic').textContent = '🔴 بيتكلم';
  } catch { banner('اسمح بالميكروفون الأول 🎤'); }
});
const micUp = () => { if (recorder && recorder.state === 'recording') recorder.stop(); $('bMic').textContent = '🎤 اتكلم'; };
$('bMic').addEventListener('pointerup', micUp); $('bMic').addEventListener('pointerleave', micUp);
function playVoice(m) {
  if (muted) return;
  const s = $('speaking'); s.textContent = '🎤 ' + m.name + ' بيتكلم'; s.style.display = 'block';
  const audio = new Audio('data:' + m.mime + ';base64,' + m.data);
  audio.onended = () => s.style.display = 'none';
  audio.play().catch(() => s.style.display = 'none');
}

// ---------- حلقة اللعب ----------
let lastT = performance.now(), sendAt = 0;
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  const t = now / 1000;

  // سرب
  flock.forEach(f => {
    const g = f.g;
    if (f.fly > 0) {
      f.fly -= dt; g.position.x += f.vx * dt; g.position.z += f.vz * dt;
      g.position.y = Math.min(6, g.position.y + dt * 5);
      g.userData.wings.forEach((w, i) => w.rotation.z = Math.sin(t * 22 + i * 3) * 0.9);
      if (f.fly <= 0) { g.position.x = Math.max(-25, Math.min(25, g.position.x)); g.position.z = Math.max(-17, Math.min(17, g.position.z)); }
    } else {
      g.position.y = Math.max(0, g.position.y - dt * 4);
      f.wait -= dt;
      const dx = f.tx - g.position.x, dz = f.tz - g.position.z, d = Math.hypot(dx, dz);
      if (d > 0.4 && f.wait <= 0) {
        g.position.x += dx / d * dt * 1.7; g.position.z += dz / d * dt * 1.7;
        g.rotation.y = Math.atan2(dx, dz);
        g.userData.head.position.z = 0.42 + Math.sin(t * 11 + g.userData.phase) * 0.09;
      } else if (f.wait <= 0) { f.wait = 1 + Math.random() * 3; f.tx = (Math.random() - 0.5) * 46; f.tz = (Math.random() - 0.5) * 30; }
      else g.userData.head.rotation.x = Math.max(0, Math.sin(t * 3.2 + g.userData.phase)) * 0.75; // نقر
    }
  });

  // أنا
  if (playing && me.group) {
    let mx = joy.x, mz = joy.y;
    if (keys['w'] || keys['arrowup']) mz -= 1; if (keys['s'] || keys['arrowdown']) mz += 1;
    if (keys['a'] || keys['arrowleft']) mx -= 1; if (keys['d'] || keys['arrowright']) mx += 1;
    const mag = Math.hypot(mx, mz);
    if (alive && mag > 0.12) {
      const fatSlow = isMustafa(myName) ? 0.78 : 1;
      const sp = (aiming ? 3.2 : 6.4) * fatSlow * (me.dash > 0 ? 2.4 : 1);
      const ang = Math.atan2(mx, -mz) + camYaw;
      me.x += Math.sin(ang) * sp * dt * Math.min(1, mag);
      me.z += Math.cos(ang) * sp * dt * Math.min(1, mag);
      me.x = Math.max(-26.5, Math.min(26.5, me.x)); me.z = Math.max(-18.5, Math.min(18.5, me.z));
      if (!aiming) me.ry = ang;
      me.speed = sp;
    } else me.speed = 0;
    if (aiming) me.ry = camYaw;
    if (me.dash > 0) me.dash -= dt;
    me.group.position.set(me.x, me.dash > 0 ? 1.1 : Math.abs(Math.sin(t * 9)) * (me.speed ? 0.07 : 0), me.z);
    me.group.rotation.y = me.ry;
    me.group.rotation.z = isMustafa(myName) && me.speed ? Math.sin(t * 7) * 0.13 : 0; // تمايل مصطفى
    me.group.userData.head.position.z = (isMustafa(myName) ? 0.69 : 0.42) + (me.speed ? Math.sin(t * 12) * 0.09 : 0);
    me.group.userData.head.rotation.x = me.peckUntil && now < me.peckUntil ? 0.8 : 0;
    if (me.dance > 0) { me.dance -= dt; me.group.rotation.y += dt * 9; me.group.position.y = Math.abs(Math.sin(t * 8)) * 0.35; }
    if (now > sendAt) { sendAt = now + 90; send({ t: 'state', x: me.x, z: me.z, ry: me.ry, aim: aiming }); }
    suspicion = Math.max(0, suspicion - dt * (aiming ? 0 : 4));
  }

  // باقي العملاء
  agents.forEach(a => {
    if (a.id === myId || a.dead) return;
    a.group.position.x += (a.tx - a.group.position.x) * Math.min(1, dt * 9);
    a.group.position.z += (a.tz - a.group.position.z) * Math.min(1, dt * 9);
    a.group.rotation.y = a.try;
    a.group.position.y = Math.abs(Math.sin(t * 9 + a.group.userData.phase)) * 0.06;
    a.group.rotation.z = a.fat ? Math.sin(t * 7) * 0.13 : 0;
    a.group.userData.shades.visible = !!a.aim;
    if (a.danceUntil && now < a.danceUntil) { a.group.rotation.y += dt * 9; a.group.position.y = Math.abs(Math.sin(t * 8)) * 0.35; }
    // تريكة الناغى: شايف العملاء دايمًا
    a.marker.visible = isNagy(myName);
    if (a.marker.visible) { a.marker.position.y = 2.5 + Math.sin(t * 4) * 0.18; a.marker.rotation.y = t * 3; }
  });

  // مؤثرات
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.life -= dt;
    p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
    if (!p.splat) p.vy -= dt * 4;
    p.m.rotation.x += dt * 5; p.m.rotation.y += dt * 7;
    if (p.life <= 0) { scene.remove(p.m); particles.splice(i, 1); }
  }
  discoBall.visible = now < discoUntil;
  if (discoBall.visible) { discoBall.rotation.y = t; sun.color.setHSL((t * 0.25) % 1, 0.55, 0.82); }
  else sun.color.set(0xfff2d8);
  if (catRun) { cat.position.x += dt * 11; cat.rotation.y = Math.PI / 2; if (cat.position.x > 27) { cat.visible = false; catRun = 0; } }
  crumbs.forEach((c, i) => { c.mesh.rotation.y = t * 2 + i; if (c.gold) c.mesh.position.y = 0.3 + Math.sin(t * 4) * 0.12; });

  // كاميرا
  const focus = me.group && playing ? me.group.position : new THREE.Vector3(0, 0, 0);
  const dist = aiming ? 5.5 : 10.5, height = aiming ? 3.4 : 7.5;
  const cx = focus.x - Math.sin(camYaw) * dist, cz = focus.z - Math.cos(camYaw) * dist;
  camera.position.lerp(new THREE.Vector3(cx, height, cz), Math.min(1, dt * 6));
  camera.lookAt(focus.x + Math.sin(camYaw) * 3, 1, focus.z + Math.cos(camYaw) * 3);
  if (!playing) { camYaw += dt * 0.07; camera.position.set(Math.sin(camYaw) * 26, 15, Math.cos(camYaw) * 26); camera.lookAt(0, 0, 0); }
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
setInterval(updateStats, 1000);
