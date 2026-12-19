/* OBD 附加算法测试：踏板换算、大力踩油门、长期燃油修正、催化器、清码后里程。运行：node tests/obd-extra.test.js */
const assert = require('assert');
const X = require('../app/src/main/assets/obd-extra.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// 踏板换算：松脚读数当 0；没踩深过时至少按 60 的行程算
let cal = {};
ok(X.pedNorm(cal, 16) === 0, '第一个读数 = 松脚 = 0');
ok(X.pedNorm(cal, 46) === 50, '涨 30（行程按至少 60）= 50%');
ok(X.pedNorm(cal, 90) === 100, '涨超过行程 = 100');
ok(cal.hi === 90 && cal.lo === 16, '记住最浅最深');
ok(X.pedNorm(cal, 53) === 50, '行程变成 74 后，涨 37 = 50%');
ok(X.pedNorm({}, null) === null && X.pedNorm({}, undefined) === null, '没读数 = null');
cal = { lo: 16, hi: 90 };
ok(X.pedNorm(cal, 12) === 0 && cal.lo === 12, '更低的读数更新松脚值');

// 大力踩油门：深 + 快，一脚一次
const run = pts => { const st = { h: [], on: false }; let c = 0; pts.forEach(([t, p]) => { if (X.hardStep(st, p, t)) c++; }); return c; };
ok(run([[0, 5], [250, 20], [500, 60], [750, 90]]) === 1, '0.75 秒从 5 踩到 90 = 一次');
ok(run([[0, 5], [500, 20], [1000, 40], [1500, 60], [2000, 85], [2500, 90]]) === 0, '慢慢踩到 90 不算');
ok(run([[0, 70], [250, 85], [500, 88]]) === 0, '本来就踩着，再加一点不算');
ok(run([[0, 5], [250, 30], [500, 70]]) === 0, '快但不够深（70）不算');
ok(run([[0, 5], [250, 50], [500, 90], [750, 100], [1000, 95], [1250, 100]]) === 1, '踩着不放只算一次');
ok(run([[0, 5], [250, 50], [500, 90], [750, 40], [1000, 10], [1250, 45], [1500, 90]]) === 2, '松到 50 以下再踩，再算一次');
ok(X.hardStep({}, null, 0) === false, '没读数不报');

// 长期燃油修正
const warm = (v, i) => ({ ltft: v, rpm: 900, coolant: 85 });
let st = {}, r;
for (let i = 0; i < 39; i++) r = X.ltftStep(st, warm(12), i * 5000);
ok(r.flag === '' && r.n === 39, '不到 40 个样本不判断');
r = X.ltftStep(st, warm(12), 39 * 5000);
ok(r.flag === 'high' && r.mean === 12, '平均 +12% 偏高');
ok(/偏高/.test(X.ltftText(r)) && /\+12\.0%/.test(X.ltftText(r)), '文字写清楚');
st = {}; for (let i = 0; i < 40; i++) r = X.ltftStep(st, warm(-11.5), i * 5000);
ok(r.flag === 'low' && /偏低/.test(X.ltftText(r)), '平均 −11.5% 偏低');
st = {}; for (let i = 0; i < 60; i++) r = X.ltftStep(st, warm(3), i * 5000);
ok(r.flag === '' && X.ltftText(r) === '', '+3% 正常');
st = {}; for (let i = 0; i < 60; i++) r = X.ltftStep(st, { ltft: 15, rpm: 900, coolant: 50 }, i * 5000);
ok(r.n === 0, '没热车不收样本');
st = {}; for (let i = 0; i < 60; i++) r = X.ltftStep(st, { ltft: 15, rpm: 0, coolant: 90 }, i * 5000);
ok(r.n === 0, '引擎没开不收样本');
st = {}; for (let i = 0; i < 60; i++) r = X.ltftStep(st, warm(15), i * 1000);
ok(r.n === 12, '每 5 秒才收一个样本');
st = {}; for (let i = 0; i < 40; i++) X.ltftStep(st, warm(12), i * 5000);
for (let i = 40; i < 80; i++) r = X.ltftStep(st, warm(0), i * 5000);
ok(r.flag === '' || r.mean < 10, '修正回到正常后警告消失');

// 催化器
ok(X.catText(520, 900) === '' && X.catText(null, 900) === '', '正常不提醒');
ok(/940/.test(X.catText(940, 900)), '超过提醒线');
ok(X.catText(940, 0) === '', '提醒线 0 = 不提醒');

// 清码后
ok(X.sinceText({}) === '' && X.sinceText(null) === '', '没数据不显示');
ok(X.sinceText({ sinceKm: 4497, warmups: 114 }) === '清除故障码后跑了 4497 km · 热车 114 次', '清码后里程');
ok(X.sinceText({ sinceKm: 12 }) === '清除故障码后跑了 12 km', '没有热车次数也行');
// 试验续航
ok(X.testRange(55) === 85 && X.testRange(64) === 135 && X.testRange(58) === 100, '三个体检点');
ok(X.testRange(10) === 0 && X.testRange(null) === null, '太低 = 0，没数据 = null');
console.log('obd-extra: ' + n + ' checks ok');
