/* 总里程：在 vm 里跑真正的 phone-odo.js，用假的 Obd / Drives / Phone。运行：node tests/phone-odo.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const SRC = fs.readFileSync(path.join(__dirname, '../app/src/main/assets/phone-odo.js'), 'utf8');

function boot(cfg) {
  let now = 1e12; const mem = {}, sets = [], bells = {}, toasts = [];
  let doc = null;
  const api = { ready(fn) { fn(api); }, guard: fn => fn, async get() { return doc; }, async set(p, o, keys) { sets.push({ p, o, keys }); } };
  const sb = {
    CFG: Object.assign({}, cfg || {}), saveCfg() {}, toast: m => toasts.push(m),
    store: { get: (k, d) => mem[k] === undefined ? d : mem[k], set: (k, v) => { mem[k] = v; } },
    Drives: { odo: 0 }, Obd: { at: 0, d: {}, fresh() { return this.on; }, on: false },
    Phone: { api, onBell(k, fn) { [].concat(k).forEach(x => { bells[x] = fn; }); } },
    setInterval() {}, addEventListener() {},
    Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } },
    console
  };
  sb.window = sb;
  vm.createContext(sb); vm.runInContext(SRC + ';this.Odo=Odo;', sb);
  const O = sb.Odo;
  /* 开 sec 秒：obd = km/h（null = 没接 OBD，用 GPS 每秒 gps 米） */
  const drive = (sec, obd, gps) => { for (let i = 0; i < sec; i++) { now += 1000; if (obd != null) { sb.Obd.on = true; sb.Obd.d.speed = obd; } else sb.Obd.on = false; sb.Drives.odo += gps || 0; O._tick(); } };
  const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
  return { sb, O, drive, sets, bells, toasts, flush, setDoc: d => { doc = d; }, adv: ms => { now += ms; }, now: () => now };
}
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };

(async () => {
  await test('还没对准：没有总里程；对准后 = 填的数 + 之后走的', async () => {
    const t = boot(); t.drive(1, 60);
    assert.strictEqual(t.O.total(), null);
    assert(t.O.calibrate(15000, t.now(), 'phone').ok);
    t.drive(3600, 60);                                   // OBD 60 km/h 开一小时
    assert(Math.abs(t.O.total() - 15060) < 0.2, t.O.total());
  });

  await test('有 OBD 用 OBD 车速（隧道没 GPS 也算）；没 OBD 用 GPS', async () => {
    const t = boot(); t.drive(1, 0); t.O.calibrate(1000, t.now(), 'phone');
    t.drive(600, 72, 0);                                  // OBD 72 km/h、GPS 不动 10 分钟 = 12 km
    assert(Math.abs(t.O.total() - 1012) < 0.1, t.O.total());
    t.drive(1, null, 0); t.drive(500, null, 20);           // 没 OBD：GPS 每秒 20 米 × 500 = 10 km
    assert(Math.abs(t.O.total() - 1022) < 0.1, t.O.total());
  });

  await test('加油填里程表：对准 + 学系数（仪表比计数器多 2%）', async () => {
    const t = boot(); t.drive(1, 0); t.O.calibrate(20000, t.now(), 'fuel');
    for (let h = 0; h < 5; h++) t.drive(3600, 60);        // 计数器 300 km
    const r = t.O.calibrate(20306, t.now(), 'fuel');      // 仪表多了 306
    assert(r.ok && r.learned, JSON.stringify(r));
    assert(Math.abs(t.sb.CFG.odoK - 1.02) < 0.001, t.sb.CFG.odoK);
    t.drive(3600, 100);                                    // 再开 100 km（计数器）→ 总里程多 102
    assert(Math.abs(t.O.total() - 20408) < 0.3, t.O.total());
  });

  await test('漏记（app 没开）：对准时补回来，但差太多不拿来学系数', async () => {
    const t = boot(); t.drive(1, 0); t.O.calibrate(5000, t.now(), 'fuel');
    t.drive(3600, 100);                                    // 记到 100 km
    const r = t.O.calibrate(5200, t.now(), 'fuel');       // 其实开了 200（一半没记到）
    assert(r.ok && !r.learned); assert.strictEqual(Math.round(t.O.total()), 5200);
    assert.strictEqual(t.sb.CFG.odoK, undefined);
  });

  await test('加油记录是几小时前的：用那个时间点的计数器', async () => {
    const t = boot(); t.drive(1, 0); t.O.calibrate(8000, t.now(), 'phone');
    t.drive(3600, 60);                                    // 60 km 时加油
    const at = t.now();
    for (let i = 0; i < 12; i++) { t.adv(300000); t.O._tick(); }   // 停一小时（让历史记录多几笔）
    t.drive(1800, 60);                                    // 之后又开 30 km 才同步到记录
    t.O.calibrate(8061, at, 'fuel');                       // 加油时仪表 8061
    assert(Math.abs(t.O.total() - 8091) < 0.6, t.O.total());
  });

  await test('填错（比上次少）不理；手机按「对准」可以强制改', async () => {
    const t = boot(); t.drive(1, 0); t.O.calibrate(9000, t.now(), 'phone'); t.drive(600, 60);
    assert(!t.O.calibrate(8000, t.now(), 'fuel').ok);
    assert(t.O.calibrate(8000, t.now(), 'phone').ok); assert.strictEqual(Math.round(t.O.total()), 8000);
  });

  await test('第一次对准：把以前「换机油后开了几公里」换算成换机油时的总里程', async () => {
    const t = boot({ oilGps: 0 }); t.sb.Drives.odo = 3200000; t.drive(1, 0);   // GPS 说换机油后开了 3200 km
    t.O.calibrate(42000, t.now(), 'phone');
    assert.strictEqual(t.sb.CFG.oilOdoKm, 38800);
  });

  await test('手机：门铃 odo 读 setKm 对准，再上传总里程（不写 setKm）', async () => {
    const t = boot(); t.drive(1, 0);
    t.setDoc({ setKm: 31000, setAt: t.now() }); await t.bells.odo(); await t.flush();
    assert.strictEqual(Math.round(t.O.total()), 31000);
    const w = t.sets.filter(s => s.p === 'status/odo').pop(); assert(w); assert.strictEqual(w.o.km, 31000);
    assert(w.keys.indexOf('setKm') < 0 && w.keys.indexOf('setAt') < 0);
    await t.bells.odo(); await t.flush();
    assert.strictEqual(t.toasts.length, 1, '同一个请求不重复对准');
  });

  await test('手机加油记录：填了里程表的拿来对准', async () => {
    const t = boot(); t.drive(1, 0);
    t.sb.OdoFromFuel([{ odometerKm: 12345, date: new Date(t.now()) }, { liters: 30 }]); await t.flush();
    assert.strictEqual(Math.round(t.O.total()), 12345);
    assert(t.sets.some(s => s.p === 'status/odo'));
  });

  console.log(n + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
