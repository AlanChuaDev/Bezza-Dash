/* 模拟 ECO 灯：纯函数 EcoCore.step 的车速 / 转速边界、防抖、没 OBD、阈值可调、开关。
   运行：node tests/eco-light.test.js */
const assert = require('assert');
const C = require('../app/src/main/assets/eco-light.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const inp = (v, rpm, extra) => Object.assign({ enabled: true, v, demo: false, rpm: rpm == null ? null : rpm, rpmMax: 3000 }, extra || {});
/* 按顺序喂一串车速（或 [车速, 转速]），回传每一步亮不亮 */
const run = (seq, extra, start) => { let s = start === undefined ? null : start; return seq.map(x => (s = C.step(s, Array.isArray(x) ? inp(x[0], x[1], extra) : inp(x, null, extra)))); };

t('车速边界（刚开始，没有上一次）', () => {
  const at = v => C.step(null, inp(v));
  assert.deepStrictEqual([0, 14, 14.9, 15, 60, 110, 110.1, 111, 150].map(at), [false, false, false, true, true, true, false, false, false]);
});

t('转速边界（默认 3000）', () => {
  const at = rpm => C.step(null, inp(60, rpm));
  assert.deepStrictEqual([800, 2999, 3000, 3001, 4500].map(at), [true, true, true, false, false]);
});

t('车速防抖：亮着在 14–111 之间晃不会灭', () => {
  assert.deepStrictEqual(run([20, 15, 14.5, 14, 15, 14.2]), [true, true, true, true, true, true]);
  assert.deepStrictEqual(run([20, 13.9]), [true, false]);
  assert.deepStrictEqual(run([100, 110, 111, 110.5, 111]), [true, true, true, true, true]);
  assert.deepStrictEqual(run([100, 111.1]), [true, false]);
});

t('车速防抖：灭了要回到 16–109 才亮', () => {
  assert.deepStrictEqual(run([10, 14, 15, 15.9, 16]), [false, false, false, false, true]);
  assert.deepStrictEqual(run([120, 110, 109.5, 109]), [false, false, false, true]);
});

t('转速防抖 ±100', () => {
  assert.deepStrictEqual(run([[60, 2000], [60, 3050], [60, 3100], [60, 3101]]), [true, true, true, false]);
  assert.deepStrictEqual(run([[60, 3500], [60, 3000], [60, 2950], [60, 2900]]), [false, false, false, true]);
  // 在 3000 附近来回跳：不闪
  const seq = []; for (let i = 0; i < 20; i++) seq.push([60, i % 2 ? 3080 : 2920]);
  assert.ok(run(seq).every(x => x === true));
});

t('没有 OBD 转速：只看车速', () => {
  assert.strictEqual(C.step(null, inp(60, null)), true);
  assert.strictEqual(C.step(true, inp(60, null)), true);
  assert.strictEqual(C.step(null, inp(60, NaN)), true);
  assert.strictEqual(C.step(null, inp(5, null)), false);
});

t('没车速 / 演示资料 → 灭', () => {
  assert.strictEqual(C.step(true, inp(null)), false);
  assert.strictEqual(C.step(null, inp(undefined)), false);
  assert.strictEqual(C.step(true, inp(NaN)), false);
  assert.strictEqual(C.step(true, inp(60, 1500, { demo: true })), false);
});

t('转速上限可调', () => {
  assert.strictEqual(C.step(null, inp(60, 2600, { rpmMax: 2500 })), false);
  assert.strictEqual(C.step(null, inp(60, 2500, { rpmMax: 2500 })), true);
  assert.strictEqual(C.step(null, inp(60, 3400, { rpmMax: 3500 })), true);
  assert.strictEqual(C.step(null, inp(60, 3400, { rpmMax: '3500' })), true);    // 设置里存成字符串也行
  assert.deepStrictEqual(run([[60, 2000], [60, 2650]], { rpmMax: 2500 }), [true, false]);
});

t('乱填的上限：当 3000 / 夹到 1000–8000', () => {
  assert.deepStrictEqual([undefined, null, '', 'abc', 0, -5].map(v => C.rpmMax(v)), [3000, 3000, 3000, 3000, 3000, 3000]);
  assert.deepStrictEqual([200, 2800, 2800.4, 99999].map(v => C.rpmMax(v)), [1000, 2800, 2800, 8000]);
});

t('开关关掉 → 灭（页面上完全隐藏）', () => {
  assert.strictEqual(C.step(true, inp(60, 1500, { enabled: false })), false);
  assert.strictEqual(C.step(null, inp(60, null, { enabled: false })), false);
  assert.strictEqual(C.step(null, inp(60, null, { enabled: undefined })), true);  // 没设置过 = 默认开
});

t('一段正常开车：起步 → 巡航 → 大脚油门 → 高速 → 停车', () => {
  const seq = [[0, 800], [8, 1800], [16, 2000], [40, 2200], [60, 3300], [62, 2950], [62, 2880], [105, 2700], [112, 2800], [108, 2600], [30, 1500], [10, 900]];
  assert.deepStrictEqual(run(seq), [false, false, true, true, false, false, true, true, false, true, true, false]);
});

console.log(n + ' passed');
