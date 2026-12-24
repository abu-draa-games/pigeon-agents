// اختبار: لاعبان يدخلان نفس الغرفة وتتزامن الحركة والضرب والصوت
const { spawn } = require('child_process');
const WebSocket = require('ws');
const PORT = 3456;
const server = spawn('node', ['server.js'], { env: { ...process.env, PORT }, stdio: 'pipe' });
const wait = ms => new Promise(r => setTimeout(r, ms));
function client() {
  return new Promise((res, rej) => {
    const ws = new WebSocket('ws://localhost:' + PORT);
    ws.msgs = []; ws.waiters = [];
    ws.on('message', d => { const m = JSON.parse(d); ws.msgs.push(m); ws.waiters = ws.waiters.filter(w => !w(m)); });
    ws.waitFor = pred => new Promise(r => { const f = ws.msgs.find(pred); if (f) return r(f); ws.waiters.push(m => pred(m) ? (r(m), true) : false); });
    ws.sendObj = o => ws.send(JSON.stringify(o));
    ws.on('open', () => res(ws)); ws.on('error', rej);
  });
}
(async () => {
  let ok = true; const check = (name, cond) => { console.log((cond ? '✅' : '❌') + ' ' + name); if (!cond) ok = false; };
  try {
    await wait(700);
    // سيناريو محمد: عمل غرفة بالناغى، ضغط اسمه وابدأ — لازم يبدأ من غير خطأ اسم مكرر
    const host = await client();
    host.sendObj({ t: 'create', name: 'الناغى', token: 'tok-host' });
    const hostJoined = await host.waitFor(m => m.t === 'joined');
    check('الناغى عمل غرفة وهو صاحبها', !!hostJoined.code && hostJoined.host);
    // إعادة دخول بنفس الاسم على نفس الاتصال (ضغطة زيادة) = نفس اللاعب
    host.msgs.length = 0;
    host.sendObj({ t: 'join', name: 'الناغى', code: hostJoined.code, token: 'tok-host' });
    const rejoin = await host.waitFor(m => m.t === 'joined' || m.t === 'error');
    check('إعادة الدخول بنفس الاسم/التوكن مش خطأ مكرر', rejoin.t === 'joined' && rejoin.id === hostJoined.id);
    // إعادة اتصال من سوكيت جديد بنفس التوكن = نفس اللاعب
    const host2 = await client();
    host2.sendObj({ t: 'join', name: 'الناغى', code: hostJoined.code, token: 'tok-host' });
    const reattach = await host2.waitFor(m => m.t === 'joined' || m.t === 'error');
    check('إعادة الاتصال بنفس التوكن رجعت نفس اللاعب', reattach.t === 'joined' && reattach.id === hostJoined.id && reattach.host);
    host.close(); // سوكيت قديم يقفل: اللاعب ميموتش
    await wait(300);
    // نفس الاسم بتوكن مختلف = مكرر يترفض
    const dupClient = await client();
    dupClient.sendObj({ t: 'join', name: 'الناغى', code: hostJoined.code, token: 'tok-other' });
    const dupErr = await dupClient.waitFor(m => m.t === 'error');
    check('نفس الاسم من لاعب تاني اترفض', !!dupErr);
    dupClient.close();
    // اسم مختلف يدخل عادي
    const guest = await client();
    guest.sendObj({ t: 'join', name: 'الكوش', code: hostJoined.code, token: 'tok-guest' });
    const guestJoined = await guest.waitFor(m => m.t === 'joined');
    check('اسم مختلف دخل الغرفة', !!guestJoined.id);
    // صاحب الغرفة يبدأ مباشرة
    host2.sendObj({ t: 'start', fill: true });
    const hostStart = await guest.waitFor(m => m.t === 'start');
    check('صاحب الغرفة الناغى بدأ الماتش بنجاح', hostStart.players.length === 6 && hostStart.players.some(p => p.name === 'الناغى'));
    host2.close(); guest.close();
    await wait(300);

    const a = await client(), b = await client();
    a.sendObj({ t: 'create', name: 'مصطفى أبو كلبه' });
    const joined = await a.waitFor(m => m.t === 'joined');
    check('إنشاء غرفة بكود: ' + joined.code, !!joined.code && joined.host);
    b.sendObj({ t: 'join', name: 'الناغى', code: joined.code });
    const joinedB = await b.waitFor(m => m.t === 'joined');
    check('لاعب تاني دخل بالكود', !!joinedB.id);
    const lobby = await a.waitFor(m => m.t === 'lobby' && m.players.length === 2);
    check('اللوبي شايف اللاعبين الاتنين', lobby.players.length === 2);
    // اسم مكرر يترفض
    const c = await client();
    c.sendObj({ t: 'join', name: 'الناغى', code: joined.code });
    const dup = await c.waitFor(m => m.t === 'error');
    check('الاسم المكرر اترفض: ' + dup.msg, !!dup);
    c.close();
    a.sendObj({ t: 'start', fill: true });
    const start = await b.waitFor(m => m.t === 'start');
    check('الماتش بدأ بـ 6 عملاء', start.players.length === 6);
    const mustafa = start.players.find(p => p.name === 'مصطفى أبو كلبه');
    check('مصطفى تخين وصحة 130', mustafa.fat === true && mustafa.hp === 130);
    a.sendObj({ t: 'state', x: 5, z: -3, ry: 1.2, aim: true });
    const st = await b.waitFor(m => m.t === 'state' && m.x === 5);
    check('الحركة اتزامنت عند اللاعب التاني', st.z === -3);
    a.sendObj({ t: 'hit', target: joinedB.id, dmg: 34 });
    const hpMsg = await b.waitFor(m => m.t === 'hp' && m.id === joinedB.id);
    check('الضربة نقصت الصحة لـ 66', hpMsg.hp === 66);
    a.sendObj({ t: 'voice', data: Buffer.from('test-audio').toString('base64'), mime: 'audio/webm' });
    const voice = await b.waitFor(m => m.t === 'voice');
    check('الصوت وصل باسم اللي بيتكلم', voice.name === 'مصطفى أبو كلبه');
    a.close(); b.close();
  } catch (e) { console.error('❌ خطأ:', e.message); ok = false; }
  server.kill();
  console.log(ok ? '\n🎉 كل الاختبارات نجحت' : '\n⚠️ فيه اختبارات فشلت');
  process.exit(ok ? 0 : 1);
})();
