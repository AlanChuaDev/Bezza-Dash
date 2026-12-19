/* OBD 附加算法（纯计算，不碰界面，tests/obd-extra.test.js 会直接跑这份）
   ① 油门踏板：车子给的是 D / E 两个读数（两个传感器，数值不一样大）。自己学「松脚 = 0%、踩到底 = 100%」再换算
   ② 大力踩油门：踩得深（≥ 80%）并且很快（0.8 秒内涨了 ≥ 35 个百分点），一脚算一次，松到 50% 以下才重新算
   ③ 长期燃油修正（LTFT）：热车后平均值长期 ≥ +10% 或 ≤ −10%，提醒去检查（只提醒）
   ④ 催化器温度：高过设定值提醒（只提醒）
   ⑤ 清码后的里程、热车次数 */
(function () {
  var P = { HARD_P: 80, HARD_RISE: 35, HARD_MS: 800, REL_P: 50, MIN_SPAN: 60 };
  var L = { N_MIN: 40, GAP_MS: 5000, KEEP: 400, LIM: 10 };

  /* 把踏板读数换成 0–100。cal = { lo, hi }（会被更新，存起来下次接着用）。松脚读数就是 lo，踩得最深的读数是 hi（至少比 lo 大 60） */
  function pedNorm(cal, raw) {
    if (raw == null || !isFinite(raw)) return null;
    raw = +raw;
    if (cal.lo == null || raw < cal.lo) cal.lo = raw;
    if (cal.hi == null || raw > cal.hi) cal.hi = raw;
    var hi = Math.max(cal.hi, cal.lo + P.MIN_SPAN);
    var n = (raw - cal.lo) / (hi - cal.lo) * 100;
    return Math.max(0, Math.min(100, Math.round(n * 10) / 10));
  }

  /* 一脚踩下去算一次。st = { h: [], on: false }；p = 0–100，t = 毫秒。踩下去的那一刻回 true */
  function hardStep(st, p, t) {
    if (p == null) return false;
    st.h = st.h || [];
    st.h.push([t, p]);
    while (st.h.length && t - st.h[0][0] > P.HARD_MS * 2) st.h.shift();
    var lo = p;
    for (var i = 0; i < st.h.length; i++) if (t - st.h[i][0] <= P.HARD_MS && st.h[i][1] < lo) lo = st.h[i][1];
    if (!st.on && p >= P.HARD_P && p - lo >= P.HARD_RISE) { st.on = true; return true; }
    if (st.on && p < P.REL_P) st.on = false;
    return false;
  }

  /* 长期燃油修正：每 5 秒收一个样（热车后、引擎开着），攒够 40 个（约 3–4 分钟）看平均。
     回 { mean, n, flag: '' | 'high' | 'low' }。长期偏正 = ECU 一直在多喷油补偿（进气漏气、喷油嘴脏、空气流量计脏）；偏负 = 一直在减油 */
  function ltftStep(st, d, t) {
    st.v = st.v || [];
    if (d && d.ltft != null && d.rpm > 400 && d.coolant != null && d.coolant >= 70 && (st.at == null || t - st.at >= L.GAP_MS)) {
      st.at = t; st.v.push(+d.ltft);
      if (st.v.length > L.KEEP) st.v.shift();
    }
    var n = st.v.length, s = 0;
    for (var i = 0; i < n; i++) s += st.v[i];
    var mean = n ? s / n : null, flag = '';
    if (n >= L.N_MIN) flag = mean >= L.LIM ? 'high' : mean <= -L.LIM ? 'low' : '';
    return { mean: mean == null ? null : Math.round(mean * 10) / 10, n: n, flag: flag };
  }

  function ltftText(r) {
    if (!r || !r.flag) return '';
    var m = (r.mean > 0 ? '+' : '') + r.mean.toFixed(1) + '%';
    return r.flag === 'high'
      ? '长期燃油修正一直偏高（平均 ' + m + '）：电脑一直在多喷油补偿，可能进气漏气、喷油嘴脏或空气流量计脏，抽空去检查'
      : '长期燃油修正一直偏低（平均 ' + m + '）：电脑一直在减油，可能喷油嘴漏油或传感器不准，抽空去检查';
  }

  function catText(cat, lim) {
    if (cat == null || !(lim > 0) || cat < lim) return '';
    return '催化器温度 ' + Math.round(cat) + '°C 偏高：别连续高转速 / 猛踩，如果常常这样，查一下点火（火花塞）和喷油';
  }

  function sinceText(d) {
    if (!d || d.sinceKm == null) return '';
    return '清除故障码后跑了 ' + d.sinceKm + ' km' + (d.warmups != null ? ' · 热车 ' + d.warmups + ' 次' : '');
  }

  /* 试验续航：OBD 原厂扩展 2101 里的疑似油量字节 → 估计还能跑多少 km。
     只是用三次体检（字节 64 / 58 / 55 对应仪表板 RANGE 约 135 / 109 / 80 km）拉的一条直线，加油后要重新对。仅供对照，不参与任何计算 */
  var TR = { A: 5.86, B: -238 };
  function testRange(f) {
    if (f == null || !isFinite(f)) return null;
    var km = TR.A * +f + TR.B;
    return km < 0 ? 0 : Math.round(km / 5) * 5;
  }

  var api = { testRange: testRange, pedNorm: pedNorm, hardStep: hardStep, ltftStep: ltftStep, ltftText: ltftText, catText: catText, sinceText: sinceText, P: P, L: L };
  if (typeof window !== 'undefined') window.ObdX = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
