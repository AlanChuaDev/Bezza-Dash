/* 车机蓝牙断开：早早标记已停车、连回来撤销。用真正的 phone.js 里的 makeParking。运行：node tests/park-bt.test.js */
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../app/src/main/assets/phone.js'), 'utf8');
const body = src.slice(src.indexOf('function makeParking'), src.indexOf('/* PARK-END */'));
const makeParking = new Function(body + '; return makeParking;')();
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };
function boot(engine) {
  let now = 1e12, store = null; const writes = [];
  const env = { now: () => now, gear: () => null, nav: () => null, load: () => store, save: o => { store = JSON.parse(JSON.stringify(o)); }, acct: () => 'a',
    lastAt: () => 0, lastLL: () => null, write: (kind, f, at) => { writes.push({ kind, at }); return Promise.resolve(true); }, engine: () => !!(engine && engine.on) };
  const P = makeParking(env);
  return { P, writes, adv: ms => { now += ms; }, now: () => now };
}
(async () => {
await t('开着车（有定位、在动）→ 蓝牙断开 → 马上标记已停车并上传，时间 = 断开那一刻', async () => {
  const x = boot();
  x.P.onFix({ lat: 3.1, lng: 101.6, speed: 15, accuracy: 5 }); x.adv(8000);
  const off = x.now() - 8000; x.P.leave(off);
  assert.strictEqual(x.P.state().parked, true); assert.strictEqual(x.P.state().parkedAt, off);
  await new Promise(r => setImmediate(r)); x.adv(25000); x.P.tick(false);              // 前一个上传（live）完了，5 秒检查会把 park 传上去
  await new Promise(r => setImmediate(r)); assert.deepStrictEqual(x.writes.map(w => w.kind), ['live', 'park']); assert.strictEqual(x.writes[1].at, off);
});
await t('很快连回来：撤销已停车，等待把「行驶」传上去', () => {
  const x = boot();
  x.P.onFix({ lat: 3.1, lng: 101.6, speed: 15, accuracy: 5 }); x.P.leave(x.now()); assert.strictEqual(x.P.state().parked, true);
  assert.strictEqual(x.P.back(), true); assert.strictEqual(x.P.state().parked, false); assert.strictEqual(x.P.state().resume, true);
});
await t('本来就没停车：back 什么都不做', () => { const x = boot(); x.P.onFix({ lat: 3.1, lng: 101.6, speed: 15, accuracy: 5 }); assert.strictEqual(x.P.back(), false); assert.strictEqual(x.P.state().resume, false); });
await t('没有任何定位：leave 不动', () => { const x = boot(); x.P.leave(x.now()); assert.strictEqual(x.P.state().parked, false); });
await t('塞车：停着不动但引擎开着（OBD 转速）→ 停 10 分钟也不算停车；熄火后 3 分钟才算', () => {
  const eng = { on: true }, x = boot(eng);
  for (let i = 0; i < 120; i++) { x.P.onFix({ lat: 3.1, lng: 101.6, speed: 0, accuracy: 5 }); x.adv(5000); }
  assert.strictEqual(x.P.state().parked, false);
  eng.on = false; for (let i = 0; i < 40; i++) { x.P.onFix({ lat: 3.1, lng: 101.6, speed: 0, accuracy: 5 }); x.adv(5000); }
  assert.strictEqual(x.P.state().parked, true);
});
await t('塞车慢慢挪（5 km/h，没 OBD）：一直往前移，不算停车', () => {
  const x = boot(); let lat = 3.1;
  for (let i = 0; i < 120; i++) { x.P.onFix({ lat, lng: 101.6, speed: 5 / 3.6, accuracy: 5 }); lat += 7 / 111000; x.adv(5000); }
  assert.strictEqual(x.P.state().parked, false);
});
await t('没 OBD、真的停着不动 3 分钟 → 还是算停车', () => {
  const x = boot();
  for (let i = 0; i < 40; i++) { x.P.onFix({ lat: 3.1, lng: 101.6, speed: 0, accuracy: 5 }); x.adv(5000); }
  assert.strictEqual(x.P.state().parked, true);
});
console.log(n + ' passed');
})();
