const test = require('node:test'), assert = require('node:assert');
const F = require('../app/src/main/assets/floor-anim.js');
test('homography 把 4 个轮胎点投回车图上的点', () => {
  const src = [[1.23, .7], [-1.23, .7], [1.23, -.7], [-1.23, -.7]], dst = [[770, 782], [1100, 693], [280, 748], [700, 665]];
  const H = F.homography(src, dst);
  src.forEach((p, i) => { const q = F.project(H, p[0], p[1]); assert.ok(Math.hypot(q[0] - dst[i][0], q[1] - dst[i][1]) < 1e-6); });
});
test('停车不流、开车越快越快、有上限', () => {
  assert.strictEqual(F.flow(null), 0); assert.strictEqual(F.flow(2), 0);
  assert.ok(F.flow(60) > F.flow(10)); assert.strictEqual(F.flow(300), 14);
});
test('光线往车尾（-x）流，绕一圈回来', () => {
  const a = F.pos(5, 1, 0), b = F.pos(5, 1, 1);
  assert.ok(b < a); assert.ok(Math.abs(F.pos(5, 1, F.LW) - a) < 1e-9);
  for (let d = 0; d < 40; d += 0.7) { const p = F.pos(3, 1.7, d); assert.ok(p >= -F.XE && p < F.XE); }
});
