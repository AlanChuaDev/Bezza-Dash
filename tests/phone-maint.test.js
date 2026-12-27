/* 车机端保养同步测试：在 vm 里跑真正的 phone-maint.js，用假的 Phone.api（内存里的云端文件）和假的 CFG / Service。
   运行：node tests/phone-maint.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const SRC = fs.readFileSync(path.join(__dirname, '../app/src/main/assets/phone-maint.js'), 'utf8');

function boot(opts) {
  opts = opts || {};
  const clock = { now: Date.parse('2026-03-10T08:00:00Z') }, intervals = [], writes = [], errs = [], mem = {};
  let cloud = opts.doc ? Object.assign({}, opts.doc) : null;
  const sb = {
    CFG: Object.assign({ oilEveryKm: 10000, oilEveryMon: 6, oilDate: '2025-12-01', oilGps: 100000, roadTax: '2026-08-01', insurance: '' }, opts.cfg || {}),
    Drives: { odo: 100000 + 4200 * 1000 / 1 * 0 + 4200000 },   // 已开 4200 km
    store: { get: (k, d) => mem[k] === undefined ? d : JSON.parse(mem[k]), set: (k, v) => { mem[k] = JSON.stringify(v); } },
    saveCfg() { sb.__saved++; }, __saved: 0, __oil: 0, __refresh: 0,
    $: id => id === 'svcState' ? {} : null,
    Settings: { refresh() { sb.__refresh++; } },
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; }, clearInterval() {}, setTimeout: fn => 0
  };
  sb.Service = { kmSinceOil: () => sb.CFG.oilGps != null ? (sb.Drives.odo - sb.CFG.oilGps) / 1000 : null, oilDone() { sb.__oil++; sb.CFG.oilGps = Math.round(sb.Drives.odo); sb.CFG.oilDate = '2026-03-10'; } };
  const api = {
    guard: fn => async function () { try { await fn.apply(null, arguments); } catch (e) { errs.push(e); } },
    async get(p) { assert.strictEqual(p, 'status/maintenance'); return cloud ? Object.assign({ id: 'maintenance' }, cloud) : null; },
    async set(p, obj, keys) {
      assert.strictEqual(p, 'status/maintenance'); assert(keys && keys.length, '一定要带栏位遮罩');
      const o = {}; keys.forEach(k => { if (k in obj) o[k] = obj[k]; });
      writes.push({ keys: keys.slice(), obj: o, at: clock.now }); cloud = Object.assign(cloud || {}, o);
    },
    ready(fn) { fn(api); }
  };
  const bells = []; sb.Phone = { api, onBell: (k, fn) => bells.push(fn) };          // 门铃：手机改保养 / 打开 app / 开机读一次全部（Phone.syncAll）
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }
  sb.Date = FakeDate; sb.window = sb;
  vm.createContext(sb); vm.runInContext(SRC, sb);
  const pull = { fn: () => bells.forEach(f => f()) }, watch = intervals.find(i => i.ms === 5000);
  assert(!intervals.some(i => i.ms === 30000), '不再每 30 秒读云端'); pull.fn();   // 开机：读一次全部
  const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
  const run = async sec => { for (let t = 0; t < sec; t += 5) { clock.now += 5000; watch.fn(); if (Math.round((clock.now / 1000)) % 30 < 5) pull.fn(); await flush(); } };
  return { sb, writes, errs, run, flush, cloud: () => cloud, setCloud: d => { cloud = d; }, clock };
}
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };

(async () => {
  await test('第一次：云端没有文件 → 全部上传（updatedBy car，已开 4200 公里）', async () => {
    const t = boot(); await t.flush();
    assert.strictEqual(t.writes.length, 1); const w = t.writes[0];
    assert.strictEqual(w.obj.updatedBy, 'car'); assert.strictEqual(w.obj.oilSinceKm, 4200);
    assert.strictEqual(w.obj.oilEveryKm, 10000); assert.strictEqual(w.obj.oilDate, '2025-12-01'); assert.strictEqual(w.obj.roadTax, '2026-08-01'); assert.strictEqual(w.obj.insurance, '');
    assert(typeof w.obj.updatedAt.getTime === 'function'); assert(!('oilChangedAt' in w.obj));
    assert.strictEqual(t.errs.length, 0);
  });

  await test('没变：10 分钟内不写，之后只刷新已开公里 + carSyncedAt（不动 updatedBy）', async () => {
    const t = boot(); await t.flush(); t.sb.Drives.odo += 12000;
    await t.run(9 * 60); assert.strictEqual(t.writes.length, 1);
    await t.run(90); assert.strictEqual(t.writes.length, 2);
    const w = t.writes[1]; assert.strictEqual(w.keys.join(), 'oilSinceKm,oilNextKm,carSyncedAt'); assert.strictEqual(w.obj.oilSinceKm, 4212);
    assert.strictEqual(t.cloud().updatedBy, 'car');
  });

  await test('车机改了路税 → 5 秒内上传全部栏位', async () => {
    const t = boot(); await t.flush();
    t.sb.CFG.roadTax = '2027-01-15'; await t.run(10);
    assert.strictEqual(t.writes.length, 2); assert.strictEqual(t.writes[1].obj.roadTax, '2027-01-15'); assert.strictEqual(t.writes[1].obj.updatedBy, 'car');
  });

  await test('手机改了设置 → 车机套用 CFG，存档，刷新设置页，回报 appliedPhoneAt，不会再套第二次', async () => {
    const t = boot(); await t.flush();
    const at = new Date(t.clock.now + 60000);
    t.setCloud(Object.assign({}, t.cloud(), { updatedBy: 'phone', updatedAt: at, oilEveryKm: 8000, oilEveryMon: 4, oilDate: '2026-02-01', roadTax: '2026-12-31', insurance: '2026-11-01' }));
    t.clock.now += 61000; await t.run(30);
    const C = t.sb.CFG; assert.strictEqual(C.oilEveryKm, 8000); assert.strictEqual(C.oilEveryMon, 4); assert.strictEqual(C.oilDate, '2026-02-01'); assert.strictEqual(C.roadTax, '2026-12-31'); assert.strictEqual(C.insurance, '2026-11-01');
    assert(t.sb.__saved >= 1 && t.sb.__refresh >= 1); assert.strictEqual(t.sb.__oil, 0, '没按换机油就不能重置机油');
    const ack = t.writes[t.writes.length - 1]; assert.strictEqual(ack.keys.slice().sort().join(), 'appliedPhoneAt,carSyncedAt,oilNextKm,oilSinceKm'); assert.strictEqual(+ack.obj.appliedPhoneAt, +at);
    assert.strictEqual(t.cloud().updatedBy, 'phone', '不能把 updatedBy 盖回 car');
    const count = t.writes.length; await t.run(120); assert.strictEqual(t.writes.length, count, '没有来回覆盖'); assert.strictEqual(t.sb.__saved, 1);
  });

  await test('手机按「刚换了机油」→ 车机做和按钮一样的事，只做一次', async () => {
    const t = boot(); await t.flush();
    t.setCloud(Object.assign({}, t.cloud(), { updatedBy: 'phone', updatedAt: new Date(t.clock.now + 1000), oilChangedAt: new Date(t.clock.now + 1000), oilDate: '2026-03-10', oilSinceKm: 0 }));
    await t.run(60); assert.strictEqual(t.sb.__oil, 1); assert.strictEqual(t.sb.Service.kmSinceOil(), 0);
    await t.run(120); assert.strictEqual(t.sb.__oil, 1);
    // 之后手机只改路税：oilChangedAt 没变，不能再重置机油
    t.sb.Drives.odo += 5000;
    t.setCloud(Object.assign({}, t.cloud(), { updatedBy: 'phone', updatedAt: new Date(t.clock.now + 5000), roadTax: '2027-05-05' }));
    await t.run(60); assert.strictEqual(t.sb.__oil, 1); assert.strictEqual(t.sb.CFG.roadTax, '2027-05-05');
  });

  await test('车机上按「刚换了机油」→ 上传 oilChangedAt', async () => {
    const t = boot(); await t.flush();
    t.sb.Service.oilDone(); await t.run(10);
    const w = t.writes[t.writes.length - 1]; assert(typeof w.obj.oilChangedAt.getTime === 'function'); assert.strictEqual(w.obj.oilSinceKm, 0); assert.strictEqual(w.obj.updatedBy, 'car');
  });

  await test('第一次同步时云端的旧「换机油」记录只记下，不执行', async () => {
    const old = new Date('2026-01-05T00:00:00Z');
    const t = boot({ doc: { updatedBy: 'phone', updatedAt: new Date('2026-03-01T00:00:00Z'), oilChangedAt: old, oilEveryKm: 9000 } });
    await t.flush(); assert.strictEqual(t.sb.__oil, 0); assert.strictEqual(t.sb.CFG.oilEveryKm, 9000);
  });

  await test('手机传来不合理的值：忽略', async () => {
    const t = boot(); await t.flush();
    t.setCloud(Object.assign({}, t.cloud(), { updatedBy: 'phone', updatedAt: new Date(t.clock.now + 1000), oilEveryKm: -5, oilEveryMon: 'abc', roadTax: 'tomorrow', insurance: '2026-09-09' }));
    await t.run(40); const C = t.sb.CFG;
    assert.strictEqual(C.oilEveryKm, 10000); assert.strictEqual(C.oilEveryMon, 6); assert.strictEqual(C.roadTax, '2026-08-01'); assert.strictEqual(C.insurance, '2026-09-09');
  });

  await test('联网失败不会炸：下次再试', async () => {
    const t = boot(); await t.flush();
    const get = t.sb.Phone.api.get; let bad = true; t.sb.Phone.api.get = async p => { if (bad) throw new Error('offline'); return get(p); };
    t.sb.CFG.roadTax = '2030-01-01'; await t.run(60); const before = t.writes.length;
    bad = false; await t.run(60); assert(t.writes.length > before); assert.strictEqual(t.cloud().roadTax, '2030-01-01');
  });

  console.log('\n' + n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });
