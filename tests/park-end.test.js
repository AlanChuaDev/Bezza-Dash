/* 停了太久自动结束导航：用假的定位序列跑纯函数 ParkEndCore.step。
   运行：node tests/park-end.test.js */
const assert = require('assert');
const C = require('../app/src/main/assets/park-end.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const MIN = 60000, LIMIT = 30 * MIN, HOME = [3.1390, 101.6869];
const north = m => [HOME[0] + m / 111320, HOME[1]];                       // 往北 m 米
/* 跑一串定位：seq = [{ t 秒, ll, v 米/秒, acc, dr }]；回传第几秒结束（没结束 = null） */
function run(seq, limit) {
  let s = null;
  for (const f of seq) {
    const r = C.step(s, f.none ? null : { lat: f.ll[0], lng: f.ll[1], speed: f.v, accuracy: f.acc == null ? 5 : f.acc, dr: f.dr }, f.t * 1000, limit || LIMIT);
    s = r.s; if (r.end) return f.t;
  }
  return null;
}
const still = (from, to, step, ll, v) => { const out = []; for (let t = from; t <= to; t += step || 1) out.push({ t, ll: ll || HOME, v: v == null ? 0 : v }); return out; };

t('距离算得对', () => { const d = C.dist(HOME, north(50)); assert.ok(Math.abs(d - 50) < 0.5, String(d)); });

t('停着不动 30 分钟 → 结束（刚好 30 分钟那一下）', () => {
  assert.strictEqual(run(still(0, 1799)), null);
  assert.strictEqual(run(still(0, 2000)), 1800);
});

t('15 / 60 分钟可选，乱填当 30', () => {
  assert.strictEqual(run(still(0, 1000), 15 * MIN), 900);
  assert.strictEqual(run(still(0, 3700), 60 * MIN), 3600);
  assert.deepStrictEqual([C.minutes('15'), C.minutes(60), C.minutes('7'), C.minutes(undefined)], [15, 60, 30, 30]);
});

t('GPS 小飘动（50 米内、没车速）不影响', () => {
  const seq = still(0, 2000).map((f, i) => Object.assign(f, { ll: north((i % 7) * 5), v: i % 3 ? 0 : 0.4 }));
  assert.strictEqual(run(seq), 1800);
});

t('网页定位停着时没有车速（null）也算停', () => {
  assert.strictEqual(run(still(0, 2000).map(f => Object.assign(f, { v: null }))), 1800);
});

t('等红灯 / 塞车：中间有车速 → 重新计时', () => {
  const seq = still(0, 1500).concat([{ t: 1501, ll: HOME, v: 3 }], still(1502, 3400));
  assert.strictEqual(run(seq), 1501 + 1800);
  // 每 20 分钟动一下：永远不结束
  let s2 = []; for (let k = 0; k < 6; k++) s2 = s2.concat(still(k * 1200, k * 1200 + 1198), [{ t: k * 1200 + 1199, ll: HOME, v: 4 }]);
  assert.strictEqual(run(s2), null);
});

t('塞车慢慢挪：车速几乎 0，但离开原地超过 50 米 → 重新计时', () => {
  const seq = []; for (let i = 0; i <= 7200; i++) seq.push({ t: i, ll: north(i * 0.05), v: 0.05 });   // 两小时挪了 360 米
  assert.strictEqual(run(seq), null);
  const hop = still(0, 1700).concat(still(1701, 3600, 1, north(60)));       // 停 28 分钟，挪 60 米再停
  assert.strictEqual(run(hop), 1701 + 1800);
});

t('没有 GPS 信号的那段不算（隔很久才来一次定位）', () => {
  // 停 10 分钟 → 断 40 分钟 → 回来还在原地：断掉那段不算，还要再停满 20 分钟
  const seq = still(0, 600).concat(still(3000, 4300));
  assert.strictEqual(run(seq), 3000 + 1200);
  // 一直是 5 分钟才来一次定位：从来没有连续信号 → 不结束
  assert.strictEqual(run(still(0, 6 * 3600, 300)), null);
  // 20 秒一次还算有信号
  assert.strictEqual(run(still(0, 2400, 20)), 1800);
});

t('断信号后回来已经不在原地 → 从新位置重新计时', () => {
  const seq = still(0, 1700).concat(still(1800, 3700, 1, north(500)));
  assert.strictEqual(run(seq), 1800 + 1800);
});

t('推算的位置（隧道里）、很不准的定位、空定位都不算', () => {
  const dr = still(0, 4000).map(f => Object.assign(f, { dr: true }));
  assert.strictEqual(run(dr), null);
  const bad = still(0, 4000).map(f => Object.assign(f, { acc: 300 }));
  assert.strictEqual(run(bad), null);
  assert.strictEqual(run(still(0, 4000).map(f => ({ t: f.t, none: true }))), null);
  // 好定位里夹着坏定位：坏的跳过，不会重置也不会乱加
  const mix = still(0, 2000).map((f, i) => i % 10 === 5 ? Object.assign(f, { acc: 500, ll: north(900) }) : f);
  assert.strictEqual(run(mix), 1800);
});

t('正常开车：一直有车速 → 不结束', () => {
  const seq = []; for (let i = 0; i <= 5400; i++) seq.push({ t: i, ll: north(i * 15), v: 15 });
  assert.strictEqual(run(seq), null);
});
console.log(n + ' 项全部通过');
