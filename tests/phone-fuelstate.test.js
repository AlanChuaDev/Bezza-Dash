/* 车机端油量状态测试：在 vm 里跑真正的 phone-fuelstate.js，用假的 Phone.api（内存里的云端文件）和假的 CFG / Drives / Alert。
   运行：node tests/phone-fuelstate.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const SRC = fs.readFileSync(path.join(__dirname, '../app/src/main/assets/phone-fuelstate.js'), 'utf8');

// opts: cfg 额外设置, odo 起始里程(米), link 要不要有手机云端, cloud {路径: 文件}, records [加油记录]
function boot(opts) {
  opts = opts || {};
  const clock = { now: Date.parse('2026-03-10T08:00:00Z') }, mem = opts.mem || {}, intervals = [];
  const cloud = Object.assign({}, opts.cloud || {}), records = (opts.records || []).slice(), sets = [], alerts = [], says = [], toasts = [], errs = [];
  let offline = false;
  const sb = {
    CFG: Object.assign({ tankL: 36, fuelCons: 6, fuelWarn1: 100, fuelWarn2: 50, roadTax: '', insurance: '', license: '' }, opts.cfg || {}),
    Drives: { odo: opts.odo == null ? 100000000 : opts.odo },
    store: { get: (k, d) => mem[k] === undefined ? d : JSON.parse(mem[k]), set: (k, v) => { mem[k] = JSON.stringify(v); } },
    saveCfg() { sb.__saved++; }, __saved: 0,
    toast: t => toasts.push(t), sayNow: t => says.push(t), Alert: { show: o => alerts.push(o) },
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; }, clearInterval() {}, setTimeout: () => 0,
    console
  };
  const copy = o => o && JSON.parse(JSON.stringify(o), (k, v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) ? new sb.Date(v) : v);
  const api = {
    guard: fn => async function () { try { await fn.apply(null, arguments); } catch (e) { errs.push(e); } },
    async get(p) { if (offline) throw new Error('Failed to fetch'); return cloud[p] ? Object.assign({ id: p.split('/').pop() }, copy(cloud[p])) : null; },
    async set(p, obj, keys) {
      if (offline) throw new Error('Failed to fetch');
      sets.push({ p, obj: Object.assign({}, obj), keys: keys && keys.slice() });
      if (!keys) { cloud[p] = Object.assign({}, obj); return; }
      const d = cloud[p] = cloud[p] || {};
      keys.forEach(k => { if (k in obj) d[k] = obj[k]; else delete d[k]; });
    },
    async list(c) { if (offline) throw new Error('Failed to fetch'); assert.strictEqual(c, 'fuelRecords'); return records.map(r => Object.assign({}, r)); },
    ready(fn) { if (opts.link !== false) fn(api); }
  };
  sb.Phone = { api };
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }
  sb.Date = FakeDate; sb.window = sb;
  vm.createContext(sb); vm.runInContext(SRC, sb);
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise(r => setImmediate(r)); };
  const t = {
    sb, cloud, records, sets, alerts, says, toasts, errs, clock, mem, intervals, F: sb.FuelState, flush,
    setOffline: v => { offline = v; },
    drive(km) { sb.Drives.odo += km * 1000; },
    async tick() { await sb.FuelState._tick(); await flush(); },
    cfg: () => sb.CFG
  };
  return t;
}
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };
const round2 = v => Math.round(v * 100) / 100;
const near = (a, b, e) => assert(Math.abs(a - b) <= (e == null ? 0.01 : e), a + ' ≠ ' + b);
const M = 'status/fuel', R = 'status/range', D = 'status/docs';

(async () => {
  /* ---------- 本地模型 ---------- */
  await test('没设过：续航 null（旧行为：算不出来）', async () => {
    const t = boot({ link: false }); assert.strictEqual(t.F.rangeKm(), null); assert.strictEqual(t.F.has(), false);
    assert(/还没设/.test(t.F.label()));
  });

  await test('加满：满箱 36 L / 6 L每100km = 600 km；开 100 km 后 500 km、30 L', async () => {
    const t = boot({ link: false }); t.F.fill(); near(t.F.rangeKm(), 600); t.drive(100);
    near(t.F.rangeKm(), 500); near(t.F.litres(), 30); assert.strictEqual(t.cfg().fuelRefOdo, 100000000); assert.strictEqual(t.cfg().fuelBy, 'car');
    assert(t.sb.__saved > 0);
  });

  await test('油开光不会变负数；里程表倒退（重装）也不会超过满箱', async () => {
    const t = boot({ link: false }); t.F.fill(); t.drive(700); assert.strictEqual(t.F.rangeKm(), 0);
    t.sb.Drives.odo -= 800 * 1000; near(t.F.rangeKm(), 600);
  });

  await test('设定续航：现在还能跑 250 km → 15 L；之后开 50 km → 200 km', async () => {
    const t = boot({ link: false }); assert.strictEqual(t.F.setRange(250), true); near(t.F.litres(), 15); near(t.F.rangeKm(), 250);
    t.drive(50); near(t.F.rangeKm(), 200); assert.strictEqual(t.cfg().fuelLitres, 15);
  });

  await test('设定续航：超过满箱 → 当成新满油（油箱跟着升高）；校验 0–1000，不合理的不接受', async () => {
    const t = boot({ link: false }); t.F.setRange(900); near(t.F.rangeKm(), 900); near(t.cfg().tankL, 54);
    t.F.setRange(300); near(t.F.rangeKm(), 300); near(t.cfg().tankL, 54);
    assert.strictEqual(t.F.setRange(-1), false); assert.strictEqual(t.F.setRange(1001), false); assert.strictEqual(t.F.setRange('abc'), false);
    near(t.F.rangeKm(), 300);
    assert.strictEqual(t.F.validKm('0'), 0); assert.strictEqual(t.F.validKm('1000'), 1000); assert.strictEqual(t.F.validKm('1000.5'), null);
    assert.strictEqual(t.F.validKm(''), null); assert.strictEqual(t.F.validKm('12a'), null);
    assert.strictEqual(t.F.submit('2000'), false); assert(/0–1000/.test(t.toasts[t.toasts.length - 1]));
    assert.strictEqual(t.F.submit('120'), true); near(t.F.rangeKm(), 120);
  });

  await test('加油没加满：现有升数 + 加的升数，最多到油箱；没加满但还没起点 → 不算', async () => {
    const t = boot({ link: false }); assert.strictEqual(t.F.refuel(20, false), false); assert.strictEqual(t.F.has(), false);
    t.F.setRange(120); near(t.F.litres(), 7.2); t.drive(50);                  // 现在 70 km = 4.2 L
    t.F.refuel(10, false); near(t.F.litres(), 14.2); near(t.F.rangeKm(), 14.2 / 6 * 100);
    t.F.refuel(40, false); near(t.F.litres(), 54.2); near(t.cfg().tankL, 54.2);   // 比以前最高的（36）还高：这次就是新的满油，油箱大小跟着升
    t.F.setRange(60); t.F.refuel(20, true); near(t.F.litres(), 54.2);        // 车机上手按「刚加满油」= 满箱（现在的油箱大小）
  });

  await test('满油学习：加油后没超过最高的 → 不算加满；超过 → 新的满油；只升不降', async () => {
    const t = boot({ link: false }); t.F.setRange(100);                       // 6 L，油箱默认 36 L
    t.F.refuel(15, false); near(t.F.litres(), 21); near(t.cfg().tankL, 36);    // 21 L：没超过 36，不当满油
    t.F.refuel(20, false); near(t.F.litres(), 41); near(t.cfg().tankL, 41);    // 41 > 36：新满油 41 L，续航 = 41 / 6 × 100
    near(t.F.rangeKm(), 41 / 6 * 100);
    t.drive(50); near(t.F.litres(), 41 - 3);                                   // 开 50 km 用 3 L → 38
    t.F.refuel(5, false); near(t.F.litres(), 43); near(t.cfg().tankL, 43);      // 38 + 5 = 43 > 41：又升到 43
    t.F.refuel(1, false); near(t.F.litres(), 44); near(t.cfg().tankL, 44);      // 43 + 1 = 44 > 43 → 44
    t.drive(100); near(t.F.litres(), 38); t.F.refuel(3, false); near(t.F.litres(), 41); near(t.cfg().tankL, 44);   // 41 没超过 44：不是满油，油箱大小不变（只升不降）
  });

  await test('旧版迁移：只有 fillGps（开了 150 km）→ 当成满箱起点，续航 450 km', async () => {
    const t = boot({ link: false, cfg: { fillGps: 100000000 - 150000 } });
    assert.strictEqual(t.F.has(), true); near(t.F.rangeKm(), 600 - 150); assert.strictEqual(t.cfg().fuelRefOdo, 100000000 - 150000);
    near(t.F.litres(), 36 - 9);
  });

  await test('旧版迁移后再启动：用新状态（不再看 fillGps）', async () => {
    const t = boot({ link: false, cfg: { fillGps: 1000, fuelLitres: 10, fuelRefOdo: 100000000, fuelRefAt: 1 } });
    near(t.F.litres(), 10);
  });

  await test('油耗改了：按新油耗算（8 L/100km：剩 30 L → 375 km）', async () => {
    const t = boot({ link: false }); t.F.fill(); t.drive(50); t.cfg().fuelCons = 5; near(t.F.rangeKm(), (36 - 2.5) / 5 * 100);
  });

  /* ---------- 两次提醒 ---------- */
  await test('提醒：≤100 响一次、≤50 再响一次，之后不重复；用的是设置里的阈值', async () => {
    const t = boot({ link: false }); t.F.fill();
    t.drive(480); assert.strictEqual(t.F.checkAlarm(), null);                  // 剩 120
    t.drive(25); const a = t.F.checkAlarm(); assert(/油量不多了，还能跑一百公里/.test(a), a);   // 剩 95
    assert.strictEqual(t.alerts.length, 1); assert.strictEqual(t.says.length, 1); assert.strictEqual(t.alerts[0].title, '油量不多了');
    t.drive(2); assert.strictEqual(t.F.checkAlarm(), null); t.drive(10); assert.strictEqual(t.F.checkAlarm(), null);
    assert.strictEqual(t.says.length, 1);
    t.drive(40); const b = t.F.checkAlarm(); assert(/只能再跑(五十|四十五)公里/.test(b), b);   // 剩 ~43
    assert.strictEqual(t.alerts.length, 2); assert.strictEqual(t.alerts[1].kind, 'danger');
    t.drive(10); t.F.checkAlarm(); t.drive(20); t.F.checkAlarm(); assert.strictEqual(t.says.length, 2);
  });

  await test('提醒：加油后（续航回到阈值以上）重新生效，又能各响一次', async () => {
    const t = boot({ link: false }); t.F.fill(); t.drive(505); t.F.checkAlarm(); t.drive(50); t.F.checkAlarm(); assert.strictEqual(t.says.length, 2);
    t.F.fill();                                                                // 加满：静默重置
    t.drive(450); assert.strictEqual(t.F.checkAlarm(), null); t.drive(55);     // 剩 95
    assert(/还能跑一百公里/.test(t.F.checkAlarm())); t.drive(50); assert(t.F.checkAlarm());
    assert.strictEqual(t.says.length, 4);
  });

  await test('提醒：一口气低于两个阈值只响第二次；自己设了阈值就用自己的', async () => {
    const t = boot({ link: false, cfg: { fuelWarn1: 80, fuelWarn2: 20 } }); t.F.fill(); t.drive(560); t.drive(30);  // 剩 10
    const a = t.F.checkAlarm(); assert(/只能再跑(十|二十)公里/.test(a), a); assert.strictEqual(t.says.length, 1); assert.strictEqual(t.F.checkAlarm(), null);
    t.F.setRange(70);   // 重设到 70：静默（已经低于第一阈值，不响）
    assert.strictEqual(t.F.checkAlarm(), null); assert.strictEqual(t.says.length, 1);
    t.drive(20); assert.strictEqual(t.F.checkAlarm(), null);                    // 剩 50：不会补响
    t.drive(40); assert(t.F.checkAlarm());                                      // 剩 10：第二次
  });

  await test('提醒：重启 App 后记号还在，不会重复响', async () => {
    const t = boot({ link: false }); t.F.fill(); t.drive(510); t.F.checkAlarm(); assert.strictEqual(t.says.length, 1);
    const t2 = boot({ link: false, mem: t.mem, cfg: t.cfg(), odo: t.sb.Drives.odo }); assert.strictEqual(t2.F.checkAlarm(), null); assert.strictEqual(t2.says.length, 0);
  });

  await test('提醒：阈值写反（第一 < 第二）也按大的当第一次', async () => {
    const t = boot({ link: false, cfg: { fuelWarn1: 30, fuelWarn2: 90 } }); t.F.fill(); t.drive(515); assert(/油量不多了，还能跑九十公里/.test(t.F.checkAlarm()));
  });

  await test('中文数字：100 一百、50 五十、120 一百二十、105 一百零五、15 十五', async () => {
    const t = boot({ link: false }); const c = t.F.cnNum;
    assert.strictEqual(c(100), '一百'); assert.strictEqual(c(50), '五十'); assert.strictEqual(c(120), '一百二十'); assert.strictEqual(c(105), '一百零五'); assert.strictEqual(c(15), '十五'); assert.strictEqual(c(0), '零'); assert.strictEqual(c(215), '二百一十五');
  });

  /* ---------- 云端同步 ---------- */
  await test('第一次：云端没有 → 上传设置和油量状态，by car，带栏位遮罩；同时写 status/range', async () => {
    const t = boot({ cfg: { fuelLitres: 18, fuelRefOdo: 100000000, fuelRefAt: 5 } }); await t.tick();
    const f = t.cloud[M]; assert(f, '要写 status/fuel');
    assert.strictEqual(f.by, 'car'); assert.strictEqual(f.tankL, 36); assert.strictEqual(f.consL100, 6); assert.strictEqual(f.litres, 18);
    assert.strictEqual(f.refOdoM, 100000000); assert.strictEqual(f.refAt, 5); assert.strictEqual(f.warn1Km, 100); assert.strictEqual(f.warn2Km, 50); assert(typeof f.updatedAt.getTime === 'function');
    assert(t.sets.find(s => s.p === M).keys.includes('litres'), '一定要带栏位遮罩');
    const r = t.cloud[R]; assert.strictEqual(r.rangeKm, 300); assert.strictEqual(r.litres, 18); assert.strictEqual(r.pct, 50); assert.strictEqual(r.odoM, 100000000); assert.strictEqual(r.at, t.clock.now);
    assert.strictEqual(t.errs.length, 0);
  });

  await test('车机按「设定」→ 马上推上云端（by car），再开车不改云端 litres，status/range 跟着变', async () => {
    const t = boot(); await t.tick(); t.F.setRange(240); await t.flush();
    assert.strictEqual(t.cloud[M].litres, 14.4); assert.strictEqual(t.cloud[M].by, 'car');
    t.drive(40); t.clock.now += 61000; await t.tick(); assert.strictEqual(t.cloud[M].litres, 14.4); assert.strictEqual(t.cloud[R].rangeKm, 200);
  });

  await test('手机发来 setRangeKm：只处理一次，litres=km×油耗/100，起点=现在里程，并用遮罩删掉 setRangeKm', async () => {
    const t = boot({ cloud: { [M]: { tankL: 36, consL100: 6, litres: 36, refAt: 1, refOdoM: 100000000, warn1Km: 100, warn2Km: 50, by: 'car', updatedAt: new Date(1000), setRangeKm: 300, setAt: 5000 } } });
    t.sb.Drives.odo += 20000; await t.tick();
    near(t.F.litres(), 18); near(t.F.rangeKm(), 300); assert.strictEqual(t.cfg().fuelRefOdo, 100020000);
    assert.strictEqual(t.cloud[M].setRangeKm, undefined, '云端 setRangeKm 要清掉'); assert.strictEqual(t.cloud[M].litres, 18); assert.strictEqual(t.cloud[M].refOdoM, 100020000);
    assert(t.sets.find(s => s.p === M).keys.includes('setRangeKm'));
    const w = t.sets.filter(s => s.p === M).length;
    // 再来一次拉取：不会再处理（就算手机又写了同样的 setAt 也只算一次）
    t.drive(30); t.cloud[M].setRangeKm = 300; t.cloud[M].setAt = 5000; await t.tick(); near(t.F.rangeKm(), 270);
    // 新的请求（setAt 更新）才会再处理
    t.cloud[M].setRangeKm = 100; t.cloud[M].setAt = 9000; await t.tick(); near(t.F.rangeKm(), 100); assert.strictEqual(t.cloud[M].setRangeKm, undefined); assert(t.sets.filter(s => s.p === M).length > w);
  });

  await test('手机发来不合理的 setRangeKm（-5 / 99999）：忽略并清掉', async () => {
    const t = boot({ cfg: { fuelLitres: 18, fuelRefOdo: 100000000, fuelRefAt: 5 }, cloud: { [M]: { tankL: 36, consL100: 6, litres: 18, refOdoM: 100000000, updatedAt: new Date(1), setRangeKm: 99999, setAt: 1 } } });
    await t.tick(); near(t.F.rangeKm(), 300); assert.strictEqual(t.cloud[M].setRangeKm, undefined);
  });

  await test('设置双向同步：手机改了油箱 / 提醒阈值（updatedAt 比车机新）→ 车机套用；车机再改 → 推上去', async () => {
    const t = boot(); await t.tick(); assert.strictEqual(t.cloud[M].tankL, 36);
    t.clock.now += 5000; Object.assign(t.cloud[M], { tankL: 40, warn1Km: 120, warn2Km: 60, by: 'phone', updatedAt: new t.sb.Date(t.clock.now) });
    await t.tick(); assert.strictEqual(t.cfg().tankL, 40); assert.strictEqual(t.cfg().fuelWarn1, 120); assert.strictEqual(t.cfg().fuelWarn2, 60); assert.strictEqual(t.cloud[M].by, 'phone');
    const w = t.sets.filter(s => s.p === M).length; await t.tick(); assert.strictEqual(t.sets.filter(s => s.p === M).length, w, '没变就不写');
    t.clock.now += 5000; t.cfg().fuelCons = 7; t.clock.now += 1000; await t.sb.FuelState._watch(); await t.flush();           // 车机改了油耗
    assert.strictEqual(t.cloud[M].consL100, 7); assert.strictEqual(t.cloud[M].by, 'car'); assert.strictEqual(t.cloud[M].tankL, 40);
  });

  await test('冲突：车机和手机都改了设置，谁改得晚谁赢（比的是云端 updatedAt 和车机改动的时间）', async () => {
    const t = boot(); await t.tick();
    t.clock.now += 3000; Object.assign(t.cloud[M], { tankL: 50, by: 'phone', updatedAt: new t.sb.Date(t.clock.now) });      // 手机先改
    t.clock.now += 3000; t.cfg().tankL = 45; t.sb.FuelState._watch(); await t.flush();                                      // 车机后改（watch 会马上推）
    await t.tick(); assert.strictEqual(t.cfg().tankL, 45); assert.strictEqual(t.cloud[M].tankL, 45);
    const t2 = boot(); await t2.tick();
    t2.setOffline(true); t2.clock.now += 3000; t2.cfg().tankL = 45; t2.sb.FuelState._watch(); await t2.flush();             // 车机先改（离线，没推出去）
    t2.clock.now += 3000; Object.assign(t2.cloud[M], { tankL: 50, by: 'phone', updatedAt: new t2.sb.Date(t2.clock.now) });   // 手机后改
    t2.setOffline(false); await t2.tick(); assert.strictEqual(t2.cfg().tankL, 50); assert.strictEqual(t2.cloud[M].tankL, 50);
  });

  await test('手机记的加油：加油后 = 现有 + 升数（不看加满开关）；超过最高的 = 新满油；每笔只算一次', async () => {
    const t = boot({ cfg: { fuelLitres: 12, fuelRefOdo: 100000000, fuelRefAt: Date.parse('2026-03-10T07:00:00Z') } });
    t.records.push({ id: 'r1', liters: 10, fullTank: false, source: 'phone', createdAt: new t.sb.Date(t.clock.now - 60000), date: new t.sb.Date(t.clock.now - 60000) });
    await t.tick(); near(t.F.litres(), 22); assert.strictEqual(t.cloud[M].litres, 22); assert.strictEqual(t.cloud[M].by, 'car');
    await t.tick(); near(t.F.litres(), 22);                                    // 第二次拉取不会再加
    t.drive(60); t.records.push({ id: 'r2', liters: 30, fullTank: true, source: 'phone', createdAt: new t.sb.Date(t.clock.now), date: new t.sb.Date(t.clock.now) });
    t.clock.now += 1000; await t.tick(); near(t.F.litres(), 48.4); near(t.cfg().tankL, 48.4); assert.strictEqual(t.cloud[M].litres, 48.4); assert.strictEqual(t.cfg().fuelRefOdo, t.sb.Drives.odo);   // 22 - 3.6 + 30 = 48.4 > 36：新满油
    await t.tick(); assert.strictEqual(t.sets.filter(s => s.p === M && s.obj.litres === 48.4).length, 1);
    assert.deepStrictEqual(JSON.parse(t.mem.fuelSt).done, ['r1', 'r2']);
  });

  await test('手机改了最近一笔：升数改小 / 改大，油量跟着重算；开过的路照扣；抬高过的油箱跟着退回；只处理最近一笔', async () => {
    const t = boot({ cfg: { fuelLitres: 10, fuelRefOdo: 100000000, fuelRefAt: Date.parse('2026-03-10T07:00:00Z') } });
    const D = n => new t.sb.Date(t.clock.now + n);
    t.records.push({ id: 'a', liters: 40, fullTank: true, source: 'phone', createdAt: D(-60000), date: D(-60000) });   // 手滑多填了：10 + 40 = 50 > 36，被当成新满油
    await t.tick(); near(t.F.litres(), 50); near(t.cfg().tankL, 50);
    t.drive(30);                                                                // 开 30 km：6 L/100km → 用 1.8 L
    await t.tick(); near(t.F.litres(), 48.2);
    t.records[0] = Object.assign({}, t.records[0], { liters: 15, updatedAt: D(500) });          // 改成 15 L
    t.clock.now += 1000; await t.tick();
    near(t.F.litres(), 10 + 15 - 1.8); near(t.cfg().tankL, 36);                // 之前 10 + 15，再扣开过的 1.8；油箱退回 36
    assert.strictEqual(t.cloud[M].litres, round2(t.F.litres()));
    await t.tick(); near(t.F.litres(), 23.2);                                  // 同一个 updatedAt 不会重复处理
    t.records[0] = Object.assign({}, t.records[0], { liters: 20, updatedAt: D(9000) });       // 再改：15 → 20
    t.clock.now += 10000; await t.tick(); near(t.F.litres(), 28.2);
    t.records.push({ id: 'b', liters: 5, fullTank: false, source: 'phone', createdAt: D(20000), date: D(20000) });
    t.clock.now += 30000; await t.tick(); near(t.F.litres(), 33.2);
    t.records[0] = Object.assign({}, t.records[0], { liters: 1, updatedAt: D(90000) });       // 改的是更早的一笔：不回头重算
    t.clock.now += 100000; await t.tick(); near(t.F.litres(), 33.2);
  });

  await test('加油记录：旧记录没有 fullTank 字段 → 当作没加满；第一次不翻旧账（>1 天的只标记已处理）', async () => {
    const t = boot({ cfg: { fuelLitres: 12, fuelRefOdo: 100000000, fuelRefAt: Date.parse('2026-03-01T00:00:00Z') } });
    t.records.push({ id: 'old', liters: 30, fullTank: true, source: 'phone', createdAt: new t.sb.Date(t.clock.now - 3 * 86400e3) });
    t.records.push({ id: 'nofull', liters: 8, source: 'phone', createdAt: new t.sb.Date(t.clock.now - 3600e3) });
    await t.tick(); near(t.F.litres(), 20);                                    // 只有 nofull 算：12 + 8
    assert.deepStrictEqual(JSON.parse(t.mem.fuelSt).done.sort(), ['nofull', 'old']);
  });

  await test('加油记录：比车机上次重设更早的、车机自己记的，都不套用', async () => {
    const t = boot({ cfg: { fuelLitres: 10, fuelRefOdo: 100000000, fuelRefAt: t0() } });
    function t0() { return Date.parse('2026-03-10T08:00:00Z'); }
    t.records.push({ id: 'early', liters: 20, fullTank: true, source: 'phone', createdAt: new t.sb.Date(t0() - 600000) });
    t.records.push({ id: 'mine', liters: 20, fullTank: true, source: 'car', createdAt: new t.sb.Date(t0() + 1000) });
    await t.tick(); near(t.F.litres(), 10);
  });

  await test('手机「加满」记录和车机「刚加满油」几乎同时：只算一次', async () => {
    const t = boot({ cfg: { fuelLitres: 5, fuelRefOdo: 100000000, fuelRefAt: 1 } });
    t.records.push({ id: 'f1', liters: 30, fullTank: true, source: 'phone', createdAt: new t.sb.Date(t.clock.now) });
    t.F.fill(); const w = t.cfg().fuelRefAt; t.clock.now += 20000; assert.strictEqual(t.F.fill(), false);   // phone-fuel.js 又调一次 fillDone：不重复
    await t.tick(); assert.strictEqual(t.cfg().fuelRefAt, w); near(t.F.litres(), 36);
  });

  await test('门铃：手机一碰 status/fuelPing，车机马上对记录（不等整表轮询），同一个铃不重复处理', async () => {
    const t = boot({ cfg: { fuelLitres: 10, fuelRefOdo: 100000000, fuelRefAt: t0() } });
    function t0() { return Date.parse('2026-03-10T07:00:00Z'); }
    const ring = k => { t.cloud['status/fuelPing'] = { at: new t.sb.Date(t.clock.now + k), by: 'phone' }; };
    ring(0); await t.tick(); await t.F._bell(); await t.flush();             // 第一次只记下
    t.clock.now += 1000;
    t.records.push({ id: 'p1', liters: 5, fullTank: false, source: 'phone', createdAt: new t.sb.Date(t.clock.now), date: new t.sb.Date(t.clock.now) });
    await t.F._bell(); await t.flush(); near(t.F.litres(), 10);               // 没响：不动
    ring(2000); await t.F._bell(); await t.flush(); near(t.F.litres(), 15);   // 响了：马上 +5
    await t.F._bell(); await t.flush(); near(t.F.litres(), 15);               // 同一个铃：不重复
  });

  await test('离线：本地照常算、照常提醒；联网后补写', async () => {
    const t = boot(); await t.tick(); t.setOffline(true);
    t.F.setRange(80); t.drive(10); near(t.F.rangeKm(), 70); await t.flush(); await t.tick();
    assert.notStrictEqual(t.cloud[M].litres, 4.8, '离线时云端没变'); assert.strictEqual(JSON.parse(t.mem.fuelSt).dirty, 1);
    t.F.checkAlarm(); assert.strictEqual(t.says.length, 0);                    // 重设时静默
    t.drive(25); assert(t.F.checkAlarm());                                     // 剩 45：第二次提醒照响
    t.setOffline(false); await t.tick();
    assert.strictEqual(t.cloud[M].litres, 4.8); assert.strictEqual(t.cloud[M].refOdoM, 100000000 + 0); assert.strictEqual(JSON.parse(t.mem.fuelSt).dirty, 0);
    assert.strictEqual(t.cloud[R].rangeKm, 45);
  });

  await test('云端里程比车机还大（重装、里程表归零）→ 不接手云端的起点', async () => {
    const t = boot({ odo: 1000, cloud: { [M]: { tankL: 36, consL100: 6, litres: 30, refAt: 1, refOdoM: 900000000, updatedAt: new Date(1), by: 'car' } } });
    await t.tick(); assert.strictEqual(t.F.has(), false);
  });

  await test('新装 / 还原备份：本地没有状态，云端有 → 接过来', async () => {
    const t = boot({ odo: 5000000, cloud: { [M]: { tankL: 40, consL100: 6, litres: 30, refAt: 123, refOdoM: 4990000, updatedAt: new Date(1), by: 'car' } } });
    await t.tick(); assert.strictEqual(t.F.has(), true); assert.strictEqual(t.cfg().tankL, 40); near(t.F.litres(), 30 - 10 * 6 / 100);                                     // 云端起点之后开了 10 km
  });

  /* ---------- 证件到期 ---------- */
  await test('证件：云端没有 → 车机有值就上传三项；没值不写', async () => {
    const t0 = boot(); await t0.tick(); assert.strictEqual(t0.cloud[D], undefined);
    const t = boot({ cfg: { roadTax: '2026-08-01', license: '2028-01-05' } }); await t.tick();
    assert.strictEqual(t.cloud[D].roadTaxDate, '2026-08-01'); assert.strictEqual(t.cloud[D].insuranceDate, ''); assert.strictEqual(t.cloud[D].licenseDate, '2028-01-05'); assert(t.cloud[D].updatedAt);
  });

  await test('证件：第一次对账，云端有的用云端、车机独有的补上去', async () => {
    const t = boot({ cfg: { roadTax: '2026-08-01', insurance: '2026-09-09' }, cloud: { [D]: { roadTaxDate: '2026-12-31', insuranceDate: '', licenseDate: '2030-01-01', updatedAt: new Date(1000) } } });
    await t.tick(); assert.strictEqual(t.cfg().roadTax, '2026-12-31'); assert.strictEqual(t.cfg().license, '2030-01-01'); assert.strictEqual(t.cfg().insurance, '2026-09-09');
    assert.strictEqual(t.cloud[D].insuranceDate, '2026-09-09');
  });

  await test('证件：手机改了（更新）→ 车机套用；车机改了 → 推上去；不合理的日期忽略', async () => {
    const t = boot({ cfg: { roadTax: '2026-08-01' } }); await t.tick();
    t.clock.now += 5000; Object.assign(t.cloud[D], { roadTaxDate: '2026-11-11', licenseDate: '2031-02-02', insuranceDate: 'not-a-date', updatedAt: new t.sb.Date(t.clock.now) });
    await t.tick(); assert.strictEqual(t.cfg().roadTax, '2026-11-11'); assert.strictEqual(t.cfg().license, '2031-02-02'); assert.strictEqual(t.cfg().insurance, '');
    const w = t.sets.filter(s => s.p === D).length; await t.tick(); assert.strictEqual(t.sets.filter(s => s.p === D).length, w);
    t.clock.now += 5000; t.cfg().insurance = '2027-01-01'; t.clock.now += 1000; t.sb.FuelState._watch(); await t.flush();
    assert.strictEqual(t.cloud[D].insuranceDate, '2027-01-01'); assert.strictEqual(t.cloud[D].roadTaxDate, '2026-11-11');
  });

  await test('没配对：不碰云端，也不报错', async () => {
    const t = boot({ link: false }); t.F.fill(); t.F.setRange(100); t.F.checkAlarm(); await t.flush(); assert.strictEqual(t.sets.length, 0); assert.strictEqual(t.errs.length, 0);
  });

  /* ---------- 对准仪表板：自动学比例 ---------- */
  await test('比例默认 1：续航每公里少 1 公里，和旧行为一致；第一次对准不学、toast 不带比例', async () => {
    const t = boot({ link: false }); assert.strictEqual(t.F.ratio(), 1);
    assert.strictEqual(t.F.submit('89', 'top'), true); near(t.F.rangeKm(), 89); near(t.F.litres(), 89 * 6 / 100);
    t.drive(10); near(t.F.rangeKm(), 79); assert.strictEqual(t.F.ratio(), 1);
    assert.strictEqual(t.toasts[t.toasts.length - 1], '已对准：现在还能跑 89 公里');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(t.cfg().fuelCalAt)), { odo: 100000000, km: 89, at: t.clock.now, idle: 0, okm: 0 }); assert.strictEqual(t.cfg().fuelCalN, 1);
    assert(!t.F.calInfo().learned); assert(/还没学到/.test(t.F.calInfo().head)); assert(/还没学到/.test(t.F.ratioLabel()));
  });

  await test('对准两次（开 13 km，仪表板 100→90.64 只少了 9.36）→ 学到 0.72；之后续航每公里少 0.72', async () => {
    const t = boot({ link: false }); t.F.submit('100', 'top'); t.drive(13);
    near(t.F.rangeKm(), 87);                                                   // 车机按 1:1 算：100 − 13
    assert.strictEqual(t.F.submit('90.64', 'top'), true);                      // 仪表板只少了 9.36
    near(t.F.ratio(), 0.72, 0.001); near(t.F.rangeKm(), 90.64);
    assert(/（比例 0\.72）$/.test(t.toasts[t.toasts.length - 1]), t.toasts[t.toasts.length - 1]);
    t.drive(10); near(t.F.rangeKm(), 90.64 - 7.2); t.drive(50); near(t.F.rangeKm(), 90.64 - 43.2);
    const i = t.F.calInfo(); assert(i.learned); assert.strictEqual(i.samples, 1);
    assert.strictEqual(i.head, '车机学到的：每开 1 公里，仪表板少 0.72 公里'); assert(/已对准 2 次 · 上次对准 60 公里前 · 开始用学到的比例算续航/.test(i.sub), i.sub);
  });

  await test('几次对准：按公里加权（Σdrop ÷ Σkm），最多取最近 8 个样本', async () => {
    const t = boot({ link: false }); let dash = 300; t.F.submit(String(dash));
    t.drive(20); dash -= 16; t.F.submit(String(dash));                         // 0.8
    t.drive(80); dash -= 48; t.F.submit(String(dash));                         // 0.6
    near(t.F.ratio(), (16 + 48) / (20 + 80), 0.001);                          // 0.64，不是 (0.8+0.6)/2
    for (let i = 0; i < 8; i++) { t.drive(10); dash -= 9; t.F.submit(String(dash)); }
    assert.strictEqual(t.cfg().fuelCal.length, 8); near(t.F.ratio(), 0.9, 0.001);   // 旧的两个被挤掉
    assert.strictEqual(t.cfg().fuelCalN, 11);
  });

  await test('拒绝样本：开不到 5 km、比例 < 0.3 或 > 1.5（输错）、续航变多 → 不学，基准换成这次', async () => {
    const t = boot({ link: false }); t.F.submit('200');
    t.drive(4); t.F.submit('197'); assert.strictEqual(t.F.ratio(), 1); assert.strictEqual(t.cfg().fuelCal, undefined);   // 只开了 4 km
    t.drive(10); t.F.submit('196'); assert.strictEqual(t.F.ratio(), 1);        // 0.1：太小
    t.drive(10); t.F.submit('170'); assert.strictEqual(t.F.ratio(), 1);        // 2.6：太大
    t.drive(10); t.F.submit('180'); assert.strictEqual(t.F.ratio(), 1);        // 变多了
    assert.strictEqual(t.F.submit('abc'), false); assert(/0–1000/.test(t.toasts[t.toasts.length - 1])); assert.strictEqual(t.cfg().fuelCalAt.km, 180);
    t.drive(10); t.F.submit('172'); near(t.F.ratio(), 0.8, 0.001);            // 基准是上一次（180）
    t.sb.Drives.odo -= 50000; t.F.submit('170'); near(t.F.ratio(), 0.8, 0.001);   // 里程倒退：不学
  });

  await test('加满 / 加油 / 手机记加油 / 手机设续航 → 基准重来，但学到的比例保留', async () => {
    const t = boot({ link: false }); t.F.submit('100'); t.drive(10); t.F.submit('92'); near(t.F.ratio(), 0.8, 0.001);
    t.F.fill(); assert.strictEqual(t.cfg().fuelCalAt, null); near(t.F.ratio(), 0.8, 0.001);
    near(t.F.rangeKm(), 600); t.drive(10); near(t.F.rangeKm(), 592);           // 满箱后照样用 0.8
    t.drive(10); t.F.submit('300'); assert.strictEqual(t.cfg().fuelCal.length, 1);   // 加满后第一次对准：只是新基准
    t.drive(10); t.F.refuel(10, false); assert.strictEqual(t.cfg().fuelCalAt, null);
    t.drive(10); t.F.submit('250'); assert.strictEqual(t.cfg().fuelCal.length, 1); near(t.F.ratio(), 0.8, 0.001);
    t.F.setRange(100, 'car', true); assert.strictEqual(t.cfg().fuelCalAt, null);   // 手机发来 setRangeKm 走的就是这个
    t.drive(10); t.F.submit('90'); assert.strictEqual(t.cfg().fuelCal.length, 1);
    const t2 = boot({ cfg: { fuelLitres: 12, fuelRefOdo: 100000000, fuelRefAt: Date.parse('2026-03-10T07:00:00Z') } });
    t2.F.submit('200'); t2.drive(10); t2.F.submit('192'); assert(t2.cfg().fuelCalAt);
    t2.records.push({ id: 'p1', liters: 10, fullTank: false, source: 'phone', createdAt: new t2.sb.Date(t2.clock.now + 1000) });
    t2.clock.now += 2000; await t2.tick(); assert.strictEqual(t2.cfg().fuelCalAt, null); near(t2.F.ratio(), 0.8, 0.001);
  });

  await test('清除学到的比例：回到 1、样本清空、续航不跳、toast 确认、之后又是每公里少 1', async () => {
    const t = boot({ link: false }); t.F.submit('100'); t.drive(10); t.F.submit('92'); t.drive(20);
    near(t.F.rangeKm(), 76); assert(t.F.calInfo().learned);
    assert.strictEqual(t.F.clearRatio(), true); assert.strictEqual(t.F.ratio(), 1); assert.strictEqual(t.cfg().fuelCal.length, 0);
    near(t.F.rangeKm(), 76); assert.strictEqual(t.toasts[t.toasts.length - 1], '已清除学到的比例，恢复原来的算法');
    t.drive(10); near(t.F.rangeKm(), 66); assert(!t.F.calInfo().learned);
    t.F.submit('60'); near(t.F.ratio(), 32 / 30, 0.001);                      // 对准的基准留着（92，30 km 前）：从头重新学
    assert.strictEqual(t.cfg().fuelCal.length, 1);
  });

  await test('比例只存车机：云端 status/fuel 不带比例，status/range 用学到的比例算', async () => {
    const t = boot(); await t.tick(); t.F.submit('100'); t.drive(10); t.F.submit('92'); await t.flush();
    near(t.F.ratio(), 0.8, 0.001);
    const keys = Object.keys(t.cloud[M]); assert(!keys.some(k => /ratio|cal/i.test(k)), keys.join());
    assert.strictEqual(t.cloud[M].litres, 5.52); assert.strictEqual(t.cloud[M].consL100, 6);
    t.drive(50); t.clock.now += 61000; await t.tick(); assert.strictEqual(t.cloud[R].rangeKm, 52); assert.strictEqual(t.errs.length, 0);
  });

  await test('坏掉的比例（手改 / 旧数据）按 1 算', async () => {
    const t = boot({ link: false, cfg: { fuelRatio: 7, fuelCal: 'x', fuelCalAt: { odo: null, km: 5 } } }); t.F.setRange(100); t.drive(10); near(t.F.rangeKm(), 90);
    assert.strictEqual(t.F.ratio(), 1); assert(!t.F.calInfo().learned); t.F.submit('80'); assert.strictEqual(t.F.ratio(), 1);
  });


  /* ---------- 怠速扣油 ---------- */
  const idleFor = (t, sec) => { for (let i = 0; i < sec / 5; i++) { t.clock.now += 5000; t.F._idle(); } };
  const obd = (t, d, fresh) => { t.sb.Obd = { fresh: () => fresh !== false, d }; };

  await test('怠速：引擎开着、车不动，按 OBD 实测每小时油耗扣（0.9 L/h × 10 分钟 = 0.15 升），里程没动也扣', async () => {
    const t = boot({ link: false }); t.F.setRange(100); const before = t.F.litres();
    t.clock.now += 130000; obd(t, { rpm: 800, speed: 0, lph: 0.9 }); t.F._idle();
    idleFor(t, 600);
    near(before - t.F.litres(), 0.15, 0.03); near(t.cfg().fuelIdleL, before - t.F.litres(), 0.001);
  });

  await test('怠速：OBD 没给油耗就用设置里的（默认 0.8 L/h）；开着有油耗按实际扣；熄火的车、OBD 断线、关掉开关都不扣', async () => {
    const t = boot({ link: false }); t.F.setRange(100); t.clock.now += 130000; t.F._idle();
    const l0 = t.F.litres();
    obd(t, { rpm: 800, speed: 0 }); idleFor(t, 900); near(l0 - t.F.litres(), 0.2, 0.03);          // 15 分钟 × 0.8
    obd(t, { rpm: 2000, speed: 50 }); const l9 = t.F.litres(); idleFor(t, 600); assert.strictEqual(t.F.litres(), l9);   // 在开又没 OBD 油耗：靠里程
    obd(t, { rpm: 2000, speed: 50, lph: 3 }); idleFor(t, 600); near(l9 - t.F.litres(), 0.5, 0.03);      // 在开有 OBD 油耗：按实际扣（3 L/h × 10 分钟）
    const l1 = t.F.litres();
    obd(t, { rpm: 0, speed: 0 }); idleFor(t, 600); assert.strictEqual(t.F.litres(), l1);              // 熄火
    obd(t, { rpm: 800, speed: 0 }, false); idleFor(t, 600); assert.strictEqual(t.F.litres(), l1);     // OBD 数据过期
    obd(t, { rpm: 800, speed: 0 }); t.cfg().fuelIdle = false; idleFor(t, 600); assert.strictEqual(t.F.litres(), l1);
    delete t.sb.Obd; t.cfg().fuelIdle = true; idleFor(t, 600); assert.strictEqual(t.F.litres(), l1);   // 没接 OBD
    t.sb.Obd = { fresh: () => true, st: 'demo', d: { rpm: 800, speed: 0, lph: 0.9 } }; idleFor(t, 600); assert.strictEqual(t.F.litres(), l1);   // 演示模式的假数据
    obd(t, { rpm: 800, speed: 0 }); t.cfg().demo = true; idleFor(t, 600); assert.strictEqual(t.F.litres(), l1); t.cfg().demo = false;
  });

  await test('怠速：刚加油 / 重设后两分钟不扣；油量不会扣成负数；扣完会推给云端', async () => {
    const t = boot({ link: true }); t.F.setRange(100); obd(t, { rpm: 800, speed: 0, lph: 1.2 });
    const l0 = t.F.litres(); idleFor(t, 100); assert.strictEqual(t.F.litres(), l0);                    // 才过 100 秒
    idleFor(t, 1200); assert(t.F.litres() < l0);
    const t2 = boot({ link: false }); t2.F.setRange(0.1); obd(t2, { rpm: 800, speed: 0, lph: 4 }); t2.clock.now += 130000; t2.F._idle(); idleFor(t2, 3600);
    assert.strictEqual(t2.F.litres(), 0);
    assert.strictEqual(t.F._st().dirty, 1);
  });

  await test('怠速：对准仪表板学比例时，怠速那份先扣掉，不算两遍', async () => {
    const t = boot({ link: false }); t.F.submit('300'); obd(t, { rpm: 800, speed: 0, lph: 1.2 });
    t.clock.now += 130000; t.F._idle(); idleFor(t, 3600);                                              // 怠速 1 小时 ≈ 1.2 L ≈ 20 km 续航（油耗 6）
    const idleKm = t.cfg().fuelIdleL / 6 * 100; assert(idleKm > 15 && idleKm < 25, idleKm);
    t.drive(20); const dash = 300 - idleKm - 20 * 0.8;                                                 // 仪表板：怠速那份 + 开了 20 公里每公里少 0.8
    t.F.submit(String(dash), 'top'); near(t.F.ratio(), 0.8, 0.02);
  });

  /* ---------- OBD 实际耗油 + 最近油耗 + 加油学系数 ---------- */
  await test('OBD 开车：按实际耗油扣，开过的公里不再按油耗重复扣', async () => {
    const t = boot({ link: false }); t.F.setRange(300); t.clock.now += 130000; obd(t, { rpm: 2000, speed: 60, lph: 3 }); t.F._idle();
    const l0 = t.F.litres();
    for (let i = 0; i < 120; i++) { t.clock.now += 5000; t.drive(60 / 720); t.F._idle(); }       // 10 分钟、60 km/h = 10 km、3 L/h = 0.5 L
    near(l0 - t.F.litres(), 0.5, 0.03); near(t.cfg().fuelObdKm, 10, 0.1);
    delete t.sb.Obd; t.drive(10); near(l0 - t.F.litres(), 0.5 + 0.6, 0.04);                         // 断了 OBD 再开 10 km：按 6 L/100km
  });
  await test('续航用最近 50 公里的 OBD 平均油耗（× OBD 系数）换算；没有资料用设置里的', async () => {
    const t = boot({ link: false }); t.F.setRange(300); near(t.F.rangeKm(), 300);
    let up = null; t.sb.FuelAvg = { recentAvg: (u, m) => { up = [u, m]; return 8; } };
    near(t.F.rangeKm(), 300 * 6 / 8, 0.5); assert.deepStrictEqual(up, [50, 20]);
    t.cfg().fuelMafK = 1.25; near(t.F.rangeKm(), 18 / 10 * 100, 0.5);                              // 18 L ÷ (8 × 1.25)
    t.sb.FuelAvg = { recentAvg: () => null }; near(t.F.rangeKm(), 300);
  });
  await test('加满到加满：手机记的升数 ÷ OBD 原始耗油 = OBD 系数（按钮前后到的记录都算）', async () => {
    const t = boot({ link: false }); t.F.fill(); t.clock.now += 130000; obd(t, { rpm: 2000, speed: 60, lph: 4 }); t.F._idle();
    for (let i = 0; i < 7200; i++) { t.clock.now += 5000; t.F._idle(); }                           // 10 小时 × 4 L/h = 40 L 原始
    near(t.cfg().fuelObdRaw, 40, 0.1); delete t.sb.Obd;
    t.F.refuel(44, false, true, 'r1'); t.clock.now += 60000; t.F.fill();                            // 先记录、再按按钮
    near(t.cfg().fuelMafK, 1.1, 0.01);
    t.clock.now += 130000; obd(t, { rpm: 2000, speed: 60, lph: 4 }); t.F._idle();
    for (let i = 0; i < 3600; i++) { t.clock.now += 5000; t.F._idle(); }                           // 20 L 原始
    delete t.sb.Obd; t.F.fill(); t.clock.now += 60000; t.F.refuel(20, false, true, 'r2');           // 先按按钮、再记录
    near(t.cfg().fuelMafK, 64 / 60, 0.01);
  });
  await test('加油学系数：差太多（输错）不学；没 OBD 也不学', async () => {
    const t = boot({ link: false }); t.F.fill(); t.drive(300); t.F.refuel(30, false, true, 'a'); t.F.fill();
    assert.strictEqual(t.cfg().fuelMafK, undefined);
  });
  await test('对准仪表板（全程 OBD）：拿车机算的续航少了多少跟仪表板比，学比例', async () => {
    const t = boot({ link: false }); t.F.submit('300'); t.clock.now += 130000; obd(t, { rpm: 2000, speed: 60, lph: 3 }); t.F._idle();
    for (let i = 0; i < 720; i++) { t.clock.now += 5000; t.drive(60 / 720); t.F._idle(); }       // 1 小时 60 km、3 L = 车机少 50 km
    const ours = 300 - t.F.rangeKm(); near(ours, 50, 1);
    t.F.submit(String(Math.round(300 - 55)), 'top'); near(t.F.ratio(), 1.1, 0.03);
  });

  console.log('\n' + n + ' 项通过');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
