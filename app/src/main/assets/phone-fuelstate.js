/* 油量状态（续航估计）· 车机 ⇄ 手机同步。
   ① 本地模型（没配对、没网络也照常算，存在 CFG 里）：
      CFG.fuelLitres  = 起点时油箱里有多少升        CFG.fuelRefOdo = 起点时的里程（Drives.odo，米）
      CFG.fuelRefAt   = 起点时间（毫秒）              CFG.fuelBy / CFG.fuelUpAt = 谁改的 / 什么时候改的
      CFG.fuelWarn1 / fuelWarn2 = 两次低油提醒的续航阈值（km，默认 100 / 50）
      现在剩余升数 = 起点升数 − OBD 实测扣掉的（见 ⑥）− 没有 OBD 那段的公里 × 油耗/100 × 比例；续航 = 剩余升数 ÷ 最近油耗 × 100
      老版本只有 CFG.fillGps（点过「刚加满油」）：第一次启动时当成「满箱起点」迁移过来。
   ② 云端 vehicles/{手机账号}/status/…（用 Phone.api，配对好了才会执行）：
      status/fuel   {tankL, consL100, litres, refAt(ms), refOdoM, warn1Km, warn2Km, by, updatedAt, setRangeKm?, setAt?}
                    车机是唯一真相；手机想改续航就写 setRangeKm + setAt，车机处理后用栏位遮罩把 setRangeKm 删掉
      status/range  {rangeKm, litres, pct, odoM, at(ms)}  车机约每 60 秒、或续航变化 ≥ 1 km 时写，手机只看
      fuelRecords   手机记的加油：加油后 = 之前剩余 + 加的升数；比以前最高的还高 → 这次就是新的「满油」（CFG.tankL 跟着升高，只升不降）；不看 fullTank
                    手机上改了最近那一笔（updatedAt 变了）：把那一笔的油量差换成新的（st.lr 记着那一笔加油前后的升数和抬高前的油箱大小）
      status/docs   {roadTaxDate, insuranceDate, licenseDate, updatedAt}  ⇄ CFG.roadTax / insurance / license，以 updatedAt 新的为准
   ③ 两次低油提醒：续航 ≤ 第一阈值响一次，≤ 第二阈值再响一次；续航回到阈值以上（加油 / 重设）自动重新生效
   ④ 点顶栏上的续航（圆环、大数字…）→ 弹出「对准仪表板」，填仪表板上的 RANGE
   ⑤ 自动学比例：仪表板的 RANGE 每开 1 公里少的不一定是 1 公里。每次对准（顶栏或设置页）跟上一次对准比：
      开了 ≥ 5 公里、中间没加油/加满/别处重设 → 样本 {km 开了多少, drop 仪表板少了多少}，只收 0.3 ≤ drop/km ≤ 1.5 的
      CFG.fuelRatio = Σdrop ÷ Σkm（最近 8 个样本，CFG.fuelCal）；耗油 = 公里 × 油耗/100 × ratio → 续航每公里少 ratio 公里
      CFG.fuelCalAt = 上次对准 {odo 米, km 仪表板读数, at}；加油/加满/手机重设会清掉它（基准重来），学到的 ratio 保留
      CFG.fuelCalN = 对准了几次（显示用）。ratio 只存车机本地，不上云；手机看的 status/range 用 rangeKm() 算，自然跟着变 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.FuelState) return;

  const PATH = 'status/fuel', RANGE_PATH = 'status/range', DOCS_PATH = 'status/docs', REC = 'fuelRecords';
  const PING_PATH = 'status/fuelPing';
  const PULL_MS = 60000, WATCH_MS = 10000, ALERT_MS = 5000, RANGE_MS = 60000, FRESH_MS = 24 * 3600e3, KEEP_IDS = 400;
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const DOC_CFG = { roadTaxDate: 'roadTax', insuranceDate: 'insurance', licenseDate: 'license' };

  const now = () => Date.now();
  const ms = v => v instanceof Date ? (isFinite(v.getTime()) ? v.getTime() : 0) : (isFinite(+v) ? +v : 0);
  const round = (v, n) => { const k = Math.pow(10, n || 0); return Math.round(v * k) / k; };
  const odoNow = () => (typeof Drives !== 'undefined' && isFinite(Drives.odo)) ? Drives.odo : 0;
  const tankL = () => +CFG.tankL > 0 ? +CFG.tankL : 36;
  const consL = () => +CFG.fuelCons > 0 ? +CFG.fuelCons : 5.5;
  const R_MIN = 0.3, R_MAX = 1.5, CAL_KM = 5, CAL_KEEP = 8;
  const ratio = () => { const r = +CFG.fuelRatio; return isFinite(r) && r >= R_MIN && r <= R_MAX ? r : 1; };
  const w1 = () => { const a = +CFG.fuelWarn1, b = +CFG.fuelWarn2; return Math.max(a > 0 ? a : 100, b > 0 ? b : 50); };
  const w2 = () => { const a = +CFG.fuelWarn1, b = +CFG.fuelWarn2; return Math.min(a > 0 ? a : 100, b > 0 ? b : 50); };

  let st = store.get('fuelSt', null) || {};   // { sig 上次和云端对过的设置, sigAt, cloudAt, setKey, done[] 已处理的加油记录, dirty, al:{a,b} 提醒记号, docSig, docAt, docCloud, docInit }
  const save = () => store.set('fuelSt', st);

  /* ---------- ① 本地模型 ---------- */
  const has = () => CFG.fuelRefOdo != null && CFG.fuelLitres != null && isFinite(+CFG.fuelRefOdo) && isFinite(+CFG.fuelLitres);

  // 老版本迁移：点过「刚加满油」（fillGps）但还没有新状态 → 满箱起点
  function migrate() {
    if (has() || CFG.fillGps == null || !isFinite(+CFG.fillGps)) return;
    CFG.fuelLitres = tankL(); CFG.fuelRefOdo = Math.round(+CFG.fillGps); CFG.fuelRefAt = now(); CFG.fuelBy = 'car'; CFG.fuelUpAt = 0;
    saveCfg();
  }

  // 开车那段（没有 OBD 实测的公里）按「公里 × 油耗 × 学到的比例」扣；OBD 实测的那段已经直接从 CFG.fuelLitres 扣掉了
  function litresNow(odo) {
    if (!has()) return null;
    const km = ((odo == null ? odoNow() : odo) - (+CFG.fuelRefOdo)) / 1000 - (+CFG.fuelObdKm || 0);
    const used = Math.max(0, km * consL() / 100 * ratio());
    return Math.min(tankL(), Math.max(0, +CFG.fuelLitres - used));
  }
  // 换算续航用的油耗：像仪表板一样看「最近的油耗」——OBD 最近约 50 公里的平均 × 学到的 OBD 系数；不够资料就用设置里的油耗
  function consR() {
    try {
      if (typeof FuelAvg !== 'undefined' && FuelAvg.recentAvg) { const a = FuelAvg.recentAvg(RECENT_KM, 20); if (a > 0) return Math.min(15, Math.max(3, a * mafK())); }
    } catch (e) {}
    return consL();
  }
  function rangeKm(odo) { const l = litresNow(odo); return l == null ? null : l / consR() * 100; }

  /* ---------- ⑥ OBD 实际耗油 ----------
     接了 OBD、引擎开着：每 5 秒用 OBD 的进气量算出的每小时耗油（d.lph）× 燃油修正 × 学到的系数，直接从 CFG.fuelLitres 扣。
     这段时间开过的公里记在 CFG.fuelObdKm（litresNow 不再按公里重复扣）。没有 lph 但车停着 = 怠速，用 CFG.idleLph。
     实际扣的 = 算出的升数 × 学到的比例（和按公里扣一样，让续航跟着仪表板走）。CFG.fuelIdle === false 关掉
     累计：CFG.fuelIdleL（算出的升数，含系数不含比例）、CFG.fuelObdRaw（OBD 原始升数）、CFG.fuelObdKmT（OBD 覆盖的公里）
     对准仪表板时几乎全程有 OBD：样本 {km: 车机算的续航少了多少, drop: 仪表板少了多少}，和按公里的样本一起学比例
     OBD 系数 CFG.fuelMafK 只从加油学（真的升数）：两次「刚加满油」之间手机记的加油升数 = 真的用掉的升数；
       样本 {L 真的升数, B OBD 原始升数}（最近 8 个，CFG.fuelMafCal），K = ΣL ÷ ΣB */
  const IDLE_KMH = 3, IDLE_MIN_L = 0.02, IDLE_MAX_DT = 15000, IDLE_DEF_LPH = 0.8, IDLE_QUIET_MS = 120000, IDLE_TICK_MS = 5000;
  const K_MIN = 0.6, K_MAX = 1.5, RECENT_KM = 50, PEND_MS = 1800000;
  const mafK = () => { const k = +CFG.fuelMafK; return isFinite(k) && k >= K_MIN && k <= K_MAX ? k : 1; };
  let idleAt = 0, idleAcc = 0, obdOdo = null;
  // 引擎开着时每小时烧多少升；不是这种状态（或没接 OBD）= null
  function idleLph() {
    if (CFG.fuelIdle === false || CFG.demo || typeof Obd === 'undefined' || !Obd.fresh || !Obd.fresh() || Obd.st === 'demo') return null;   // 演示模式的假数据不算
    const d = Obd.d || {};
    if (!(d.rpm > 300)) return null;                                   // 引擎没开
    const m = +d.lph;
    if (m > 0 && m < 40) {                                             // OBD 实测（进气量算的）
      const tr = (isFinite(+d.stft) ? +d.stft : 0) + (isFinite(+d.ltft) ? +d.ltft : 0);
      return m * Math.min(1.25, Math.max(0.75, 1 + tr / 100));
    }
    let v = d.speed;
    if (v == null && typeof currentSpeed === 'function') { try { v = (currentSpeed() || {}).v; } catch (e) {} }
    if (!(v < IDLE_KMH)) return null;                                  // 在开又没实测：按里程算
    return (+CFG.idleLph > 0 ? +CFG.idleLph : IDLE_DEF_LPH) / mafK();  // 手填的怠速是真的升数，不再乘系数
  }
  function idleTick() {
    const t = now(), dt = idleAt ? Math.min(t - idleAt, IDLE_MAX_DT) : 0; idleAt = t;
    const odo = odoNow(), dOdo = obdOdo == null ? 0 : odo - obdOdo; obdOdo = odo;
    if (!has() || dt <= 0) return;
    const lph = idleLph(); if (lph == null) return;
    if (t - (+CFG.fuelRefAt || 0) < IDLE_QUIET_MS) return;             // 刚加油 / 重设后两分钟不扣（免得影响「手机和车机同一次加油」的去重）
    if (dOdo > 0 && dOdo < 1000) { const k = dOdo / 1000; CFG.fuelObdKm = round((+CFG.fuelObdKm || 0) + k, 4); CFG.fuelObdKmT = round((+CFG.fuelObdKmT || 0) + k, 4); }
    idleAcc += lph * dt / 3600000;                                     // OBD 原始升数
    if (idleAcc * mafK() < IDLE_MIN_L) return;                         // 攒够 0.02 升再动，不要每几秒就写一次存档和云端
    const raw = idleAcc, b = raw * mafK(), used = Math.min(b * ratio(), Math.max(0, +CFG.fuelLitres)); idleAcc = 0;
    CFG.fuelLitres = round(+CFG.fuelLitres - used, 5); CFG.fuelIdleL = round((+CFG.fuelIdleL || 0) + b, 5); CFG.fuelObdRaw = round((+CFG.fuelObdRaw || 0) + raw, 5);   // 5 位小数：每次只扣 0.02 升，进位误差不会累积
    st.dirty = 1; save(); saveCfg();
  }
  // 学 OBD 系数：加一个样本，重算 K
  function learnK(L, B) {
    if (!(B >= 0.5) || !(L > 0) || L / B < K_MIN * 0.7 || L / B > K_MAX / 0.7) return false;   // 差太多 = 读数或输入有问题，不学
    const list = (Array.isArray(CFG.fuelMafCal) ? CFG.fuelMafCal : []).concat([{ L: round(L, 2), B: round(B, 2) }]).slice(-CAL_KEEP);
    const sl = list.reduce((t, x) => t + (+x.L || 0), 0), sb = list.reduce((t, x) => t + (+x.B || 0), 0);
    CFG.fuelMafCal = list; CFG.fuelMafK = round(Math.min(K_MAX, Math.max(K_MIN, sl / sb)), 3); saveCfg(); return true;
  }
  // 加满到加满之间：手机记的加油升数 = 真的用掉的升数。seg = 这一段从哪里开始（上一次「刚加满油」）
  const snap = () => ({ odo: Math.round(odoNow()), okm: +CFG.fuelObdKmT || 0, ol: +CFG.fuelObdRaw || 0, P: 0, at: now() });
  function segClose() {                                     // 「刚加满油」：结束上一段、开新的一段
    const g = st.seg; st.seg = snap(); st.pend = null;
    if (g) {
      const km = (odoNow() - g.odo) / 1000, okm = (+CFG.fuelObdKmT || 0) - g.okm, B = (+CFG.fuelObdRaw || 0) - g.ol;
      const kmL = Math.max(0, km - okm) * consL() / 100;                     // 没有 OBD 那段按公里估的真升数
      st.pend = { kmL, B, P: g.P, at: now() };
      if (g.P > 0) segLearn();                              // 加油记录在按钮之前就到了
    }
    save();
  }
  function segLearn() { const p = st.pend; if (!p) return; st.pend = null; save(); if (p.B >= 3 && learnK(p.P - p.kmL, p.B)) { try { toast('加满油：车机学到 OBD 系数 ' + mafK().toFixed(2) + '，续航更准', 3200); } catch (e) {} } }
  function segPump(liters) {                                // 手机记了一笔加油
    const p = st.pend;
    if (p && now() - p.at < PEND_MS) { p.P += liters; segLearn(); return; }   // 刚按过「刚加满油」：这笔是那次加满的
    if (st.seg) { st.seg.P += liters; save(); }
  }

  function refresh() { try { if (typeof document !== 'undefined' && document.getElementById('svcState') && typeof Settings !== 'undefined') Settings.refresh(); } catch (e) {} }

  // 改了油量状态之后：存起来、重新算提醒记号（不响）、通知云端；对准的基准清掉（对准自己会在之后重新记）
  function commit(litres, by, quiet) {
    CFG.fuelCalAt = null;
    CFG.fuelLitres = round(Math.min(tankL(), Math.max(0, litres)), 3); CFG.fuelRefOdo = Math.round(odoNow()); CFG.fuelRefAt = now(); CFG.fuelObdKm = 0;
    CFG.fuelBy = by || 'car'; CFG.fuelUpAt = now(); saveCfg();
    armSilently(); st.dirty = 1; save();
    if (!quiet) { refresh(); kick(); }
  }
  function fill(quiet) {                                    // 加满了
    const t = now();   // 刚加满（手机记录和「刚加满油」按钮几乎同时到）不重复处理
    if (has() && +CFG.fuelLitres >= tankL() - 0.01 && CFG.fuelBy === 'car' && t - (+CFG.fuelRefAt || 0) < 90000 && Math.abs(odoNow() - CFG.fuelRefOdo) < 100) { if (st.seg && st.seg.P > 0) segClose(); return false; }   // 手机记录刚把油加满：照样结束这一段（学系数）
    segClose(); commit(tankL(), 'car', quiet); return true;
  }
  function setRange(km, by, quiet) {                       // 现在还能跑 km 公里
    km = +km; if (!isFinite(km) || km < 0 || km > 1000) return false;
    const l = km * consR() / 100;
    if (l > tankL() + 0.05) CFG.tankL = round(l, 1);      // 填的比满箱还多 → 这就是新的满油（油箱只升不降），不再被旧的满箱上限压住
    commit(l, by || 'car', quiet); return true;
  }
  function refuel(liters, full, quiet, id) {               // 加油记录：加油后 = 之前剩余 + 加的升数；比以前最高的还高 = 这次就是新的「满油」（油箱大小跟着更新）
    const before = has() ? litresNow() : null;
    if (!full && +liters > 0 && isFinite(+liters)) segPump(+liters);
    if (full) { const ok = fill(quiet); if (ok && id) { st.lr = { id, before, after: tankL() }; save(); } return ok; }   // 只有车机上手按「刚加满油」才走这里
    liters = +liters; if (!isFinite(liters) || liters <= 0 || !has()) return false;   // 还不知道油箱里原来有多少：算不出来
    if (id && +CFG.fuelLitres >= tankL() - 0.01 && CFG.fuelBy === 'car' && now() - (+CFG.fuelRefAt || 0) < 90000 && Math.abs(odoNow() - CFG.fuelRefOdo) < 100) return false;   // 车机刚按过「刚加满油」，手机记的是同一次：不重复
    const raw = before + liters, prev = tankL(), learned = raw > prev + 0.05;
    if (learned) CFG.tankL = round(raw, 1);                  // 新的满油
    commit(raw, 'car', quiet);
    if (id) { st.lr = { id, before, after: Math.min(tankL(), raw), prevTank: learned ? prev : null }; save(); }
    if (learned) { try { toast('满油更新：油箱约 ' + round(raw, 1) + ' 升，满油约 ' + Math.round(raw / consR() * 100) + ' 公里', 4200); } catch (e) {} }
    return true;
  }
  /* 手机上改了最近那一笔加油（升数）：把那一笔造成的油量差换成新的，开过的路照扣；这一笔抬高过的油箱大小也跟着改（最多退回这笔之前）。
     只处理最近一笔，更早的记录改了不回头重算 */
  function reapply(r) {
    const lr = st.lr; if (!lr || lr.id !== r.id || !has() || lr.before == null) return false;
    const liters = +r.liters; if (!isFinite(liters) || liters <= 0) return false;
    const raw = lr.before + liters, cur = litresNow() || 0, oldAfter = lr.after;
    let prev = lr.prevTank == null ? null : lr.prevTank;
    if (prev != null) CFG.tankL = round(Math.max(prev, raw), 1);
    else if (raw > tankL() + 0.05) { prev = tankL(); CFG.tankL = round(raw, 1); }
    const after = Math.min(tankL(), raw);
    st.lr = { id: lr.id, before: lr.before, after, prevTank: prev }; save();
    if (Math.abs(after - oldAfter) < 0.01) return false;
    commit(Math.max(0, cur + (after - oldAfter)), 'car', true); return true;
  }

  function label() {
    if (!has()) return '还没设：填现在大概还能跑多少公里，按「设定」；或加满油时按「刚加满油」';
    return '现在估计还能跑 ' + Math.max(0, Math.round(rangeKm())) + ' 公里 · 约 ' + round(litresNow(), 1) + ' 升';
  }

  /* ---------- ③ 两次低油提醒 ---------- */
  const alarm = () => st.al || (st.al = { a: false, b: false });
  const HYS = 5;     // 续航要回到阈值 + 5 km 以上才重新生效（油耗估计晃一下不会重复响）
  function armSilently() {
    const r = rangeKm(), a = alarm(); if (r == null) return;
    a.a = r <= w1(); a.b = r <= w2(); save();
  }
  const cnNum = n => {
    n = Math.max(0, Math.round(n)); const D = '零一二三四五六七八九';
    if (n < 10) return D[n]; if (n < 20) return '十' + (n % 10 ? D[n % 10] : '');
    if (n < 100) return D[Math.floor(n / 10)] + '十' + (n % 10 ? D[n % 10] : '');
    const h = Math.floor(n / 100), r = n % 100; if (n >= 1000) return String(n);
    return D[h] + '百' + (r === 0 ? '' : r < 10 ? '零' + D[r] : r < 20 ? '一十' + (r % 10 ? D[r % 10] : '') : D[Math.floor(r / 10)] + '十' + (r % 10 ? D[r % 10] : ''));
  };
  function warn(level, r) {
    const th = level === 1 ? w1() : w2(), n = r >= th * 0.9 ? th : Math.max(0, Math.min(th, Math.ceil(round(r, 1) / 5) * 5)), txt = level === 1 ? '油量不多了，还能跑' + cnNum(n) + '公里' : '油量很少了，只能再跑' + cnNum(n) + '公里，快去加油';
    try { Alert.show({ title: level === 1 ? '油量不多了' : '油量很少了', sub: '估计还能开 ' + Math.round(r) + ' 公里，找个油站吧', emoji: '⛽', kind: level === 1 ? 'warn' : 'danger', ms: 9000 }); } catch (e) {}
    try { sayNow(txt); } catch (e) {}
    return txt;
  }
  function checkAlarm() {
    const r = rangeKm(); if (r == null) return null;
    const a = alarm(), A = w1(), B = w2(); let fired = null;
    if (r > A + HYS) a.a = false;
    if (r > B + HYS) a.b = false;
    if (r <= B && !a.b) { a.b = true; a.a = true; fired = warn(2, r); }
    else if (r <= A && !a.a) { a.a = true; fired = warn(1, r); if (r <= B) a.b = true; }
    save(); return fired;
  }

  /* ---------- ② 云端同步 ---------- */
  let api = null, pushing = false, lastRangeAt = 0, lastRangeKm = null;
  const settingsNow = () => ({ tankL: round(tankL(), 1), consL100: round(consL(), 2), warn1Km: Math.round(w1()), warn2Km: Math.round(w2()) });
  const sigOf = s => JSON.stringify([s.tankL, s.consL100, s.warn1Km, s.warn2Km]);

  function adopt(d) {                                       // 云端的设置比车机新：套用（先检查再套用）
    const o = {};
    if (isFinite(d.tankL) && d.tankL >= 5 && d.tankL <= 300) o.tankL = round(+d.tankL, 1);
    if (isFinite(d.consL100) && d.consL100 >= 1 && d.consL100 <= 40) o.consL100 = round(+d.consL100, 2);
    const a = isFinite(d.warn1Km) && d.warn1Km >= 5 && d.warn1Km <= 1000 ? Math.round(+d.warn1Km) : null, b = isFinite(d.warn2Km) && d.warn2Km >= 5 && d.warn2Km <= 1000 ? Math.round(+d.warn2Km) : null;
    if (o.tankL != null) CFG.tankL = o.tankL; if (o.consL100 != null) CFG.fuelCons = o.consL100;
    if (a != null) CFG.fuelWarn1 = a; if (b != null) CFG.fuelWarn2 = b;
    saveCfg();
  }

  async function pushNow(clearSet) {
    const at = now(), s = settingsNow();
    const obj = { tankL: s.tankL, consL100: s.consL100, warn1Km: s.warn1Km, warn2Km: s.warn2Km, by: has() ? (CFG.fuelBy || 'car') : 'car', updatedAt: new Date(at) };
    const keys = Object.keys(obj);
    if (has()) { obj.litres = round(+CFG.fuelLitres, 2); obj.refAt = Math.round(+CFG.fuelRefAt || at); obj.refOdoM = Math.round(+CFG.fuelRefOdo); keys.push('litres', 'refAt', 'refOdoM'); }
    if (clearSet) keys.push('setRangeKm');                  // 掩码里有、内容里没有 = 删掉
    await api.set(PATH, obj, keys);
    st.cloudAt = at; st.sig = sigOf(s); st.seen = st.sig; st.dirty = 0; save();
  }

  // 记下车机上设置是什么时候被改的（冲突时拿来和云端的 updatedAt 比谁新）
  function noteLocal() {
    const sg = sigOf(settingsNow()); if (sg !== st.seen) { st.seen = sg; if (st.sig !== undefined && sg !== st.sig) { st.localAt = now(); save(); } }
    if (st.docInit) { const dg = docSig(docsNow()); if (dg !== st.docSeen) { st.docSeen = dg; if (st.docSig !== undefined && dg !== st.docSig) { st.docLocalAt = now(); save(); } } }
  }

  async function syncFuel() {
    noteLocal();
    const d = await api.get(PATH), s = settingsNow(), sg = sigOf(s);
    if (!d) { await pushNow(false); return; }
    const cAt = ms(d.updatedAt);
    let push = !!st.dirty, clear = false, localChanged = sg !== st.sig;
    if (cAt && cAt !== st.cloudAt) {                        // 云端有新的修改（用「不同」不是「更新」：不怕两边时钟差几分钟）
      if (localChanged && (st.localAt || 0) > cAt) push = true;                         // 车机的改动更新：以车机为准
      else { adopt(d); st.sig = sigOf(settingsNow()); st.cloudAt = cAt; localChanged = false; if (sigOf(settingsNow()) !== sg) { /* 设置变了，提醒记号重算 */ armSilently(); } }
      if (!has() && isFinite(d.litres) && isFinite(d.refOdoM) && d.refOdoM <= odoNow() + 1000) {   // 新装 / 还原备份：把云端的油量状态接过来
        CFG.fuelLitres = Math.min(tankL(), Math.max(0, +d.litres)); CFG.fuelRefOdo = Math.round(+d.refOdoM); CFG.fuelRefAt = ms(d.refAt) || now(); CFG.fuelBy = d.by || 'car'; CFG.fuelUpAt = cAt; saveCfg(); armSilently();
      }
    }
    if (localChanged) push = true;
    if (has() && (!isFinite(d.litres) || Math.abs(+d.litres - +CFG.fuelLitres) > 0.01 || Math.abs((+d.refOdoM || 0) - Math.round(+CFG.fuelRefOdo)) > 1)) push = true;   // 云端的油量和车机不一样：车机说了算
    if (d.setRangeKm != null) {                             // 手机发来的「现在还能跑多少公里」
      const sr = +d.setRangeKm, key = ms(d.setAt) + '|' + d.setRangeKm;
      if (key === st.setKey) clear = true;                  // 上次处理过了但没清掉：再清一次
      else if (isFinite(sr) && sr >= 0 && sr <= 1000) { setRange(sr, 'car', true); st.setKey = key; save(); clear = true; refresh(); }
      else clear = true;                                    // 不合理的值：直接清掉
    }
    if (push || clear) await pushNow(clear);
  }

  async function syncRecords() {
    const all = (await api.list(REC, 300)).filter(r => r && r.id), first = !Array.isArray(st.done), t0 = now();
    const done = new Set(st.done || []);
    // 已处理过的记录被改了（手机写了新的 updatedAt）：第一次对账只记下，之后有变化才处理最近那一笔
    const ed = st.ed || (st.ed = {}), firstEd = st.edInit !== 1; let edited = 0;
    all.forEach(r => { const u = ms(r.updatedAt); if (!u || ed[r.id] === u || !done.has(r.id)) return; ed[r.id] = u; if (!firstEd && r.source !== 'car' && reapply(r)) edited++; });
    st.edInit = 1;
    if (edited) { save(); refresh(); await pushNow(false); }
    const list = all.filter(r => !done.has(r.id)).map(r => ({ r, t: ms(r.createdAt) || ms(r.date) })).sort((a, b) => a.t - b.t);
    if (!list.length) { if (first) { st.done = []; save(); } return; }
    let n = 0;
    list.forEach(x => {
      const r = x.r; done.add(r.id);
      if (r.source === 'car') return;                       // 车机自己记的，记的时候已经算过了
      if (first && t0 - x.t > FRESH_MS) return;            // 第一次不翻旧账，只看最近一天内的
      if (has() && x.t && x.t < (+CFG.fuelRefAt || 0) - 60000) return;   // 记的时间比车机上次重设还早：已经被后来的重设盖过了
      if (r.updatedAt) { const u = ms(r.updatedAt); if (u) ed[r.id] = u; }
      if (refuel(r.liters, false, true, r.id)) n++;                 // 不再看「加满」：新逻辑里没有这个开关
    });
    st.done = Array.from(done).slice(-KEEP_IDS); save();
    if (n) { refresh(); await pushNow(false); }
  }

  /* ---- 证件到期日：status/docs ⇄ CFG.roadTax / insurance / license ---- */
  const docsNow = () => { const o = {}; Object.keys(DOC_CFG).forEach(k => { const v = CFG[DOC_CFG[k]]; o[k] = ISO.test(v || '') ? v : ''; }); return o; };
  const docSig = o => JSON.stringify(Object.keys(DOC_CFG).map(k => o[k]));
  const isoOf = v => typeof v === 'string' ? (v === '' || ISO.test(v) ? v : null) : v instanceof Date && isFinite(v.getTime()) ? v.getFullYear() + '-' + String(v.getMonth() + 1).padStart(2, '0') + '-' + String(v.getDate()).padStart(2, '0') : null;

  async function pushDocs() {
    const at = now(), o = docsNow(), obj = Object.assign({}, o, { updatedAt: new Date(at) });
    await api.set(DOCS_PATH, obj, Object.keys(obj));
    st.docSig = docSig(o); st.docSeen = st.docSig; st.docCloud = at; st.docInit = 1; save();
  }
  async function syncDocs() {
    noteLocal();
    const d = await api.get(DOCS_PATH), mine = docsNow(), sg = docSig(mine);
    if (!d) { if (Object.keys(mine).some(k => mine[k])) await pushDocs(); return; }
    const cAt = ms(d.updatedAt), theirs = {}; Object.keys(DOC_CFG).forEach(k => { const v = isoOf(d[k]); if (v != null) theirs[k] = v; });
    const localChanged = sg !== st.docSig;
    if (!st.docInit) {                                      // 第一次对：两边谁有值用谁（云端有就用云端），都有以云端为准，只有车机有的补上去
      let need = false; Object.keys(DOC_CFG).forEach(k => { const c = theirs[k] || '', m = mine[k]; if (c && c !== m) CFG[DOC_CFG[k]] = c; else if (!c && m) need = true; });
      saveCfg(); st.docInit = 1; st.docCloud = cAt; st.docSig = docSig(docsNow()); save(); refresh();
      if (need) await pushDocs();
      return;
    }
    if (cAt && cAt !== st.docCloud && !(localChanged && (st.docLocalAt || 0) > cAt)) {   // 云端有新的修改：套用
      Object.keys(theirs).forEach(k => { if (CFG[DOC_CFG[k]] !== theirs[k]) CFG[DOC_CFG[k]] = theirs[k]; });
      saveCfg(); st.docCloud = cAt; st.docSig = docSig(docsNow()); save(); refresh();
    } else if (localChanged) await pushDocs();
  }

  /* ---- 状态/续航：给手机看 ---- */
  async function writeRange(force) {
    const r = rangeKm(); if (r == null) return;
    const t = now(); if (!force && lastRangeKm != null && Math.abs(r - lastRangeKm) < 1 && t - lastRangeAt < RANGE_MS) return;
    if (!force && t - lastRangeAt < 10000) return;
    const l = litresNow();
    await api.set(RANGE_PATH, { rangeKm: round(r, 1), litres: round(l, 2), pct: Math.round(l / tankL() * 100), odoM: Math.round(odoNow()), at: t });
    lastRangeAt = t; lastRangeKm = r;
  }

  let gFuel, gRecs, gDocs, gRange;
  function kick() { if (gFuel) gFuel(); }                   // 车机这边刚改了：马上推上去
  function tickAll() { return gFuel().then(() => gRecs()).then(() => gDocs()).then(() => gRange(true)); }
  function watch() {
    if (!api) return;
    noteLocal();
    const needFuel = st.dirty || sigOf(settingsNow()) !== st.sig, needDocs = st.docInit && docSig(docsNow()) !== st.docSig;
    if (needFuel) gFuel(); if (needDocs) gDocs(); gRange(false);
  }

  if (typeof Phone !== 'undefined' && Phone.api) Phone.api.ready(function (a) {
    if (api) return; api = a;                                // 配对多次也只启动一次
    gFuel = a.guard(() => syncFuel()); gRecs = a.guard(() => syncRecords()); gDocs = a.guard(() => syncDocs()); gRange = a.guard(f => writeRange(f));
    tickAll(); setInterval(tickAll, PULL_MS); setInterval(watch, WATCH_MS);
    startBell();
  });

  /* ---- 「门铃」：手机每次记 / 改 / 删加油都碰一下 status/fuelPing，车机只轮询这一小份文档（蓝牙连着约 3 秒一次，没连约 15 秒一次）；
         一变就马上重对加油记录和价格，不用等 60 秒的整表轮询 ---- */
  const BELL_ON_MS = 3000, BELL_OFF_MS = 15000;
  let bellAt = null, bellBusy = false, bellLast = 0;
  const carOn = () => { try { const c = typeof CarBt !== 'undefined' && CarBt.state && CarBt.state(); return !!(c && c.known && c.on); } catch (e) { return false; } };
  async function bell() {
    if (bellBusy || !api) return; bellBusy = true;
    try {
      const d = await api.get(PING_PATH), at = d ? ms(d.at) : 0;
      if (!at) return;
      if (bellAt == null) { bellAt = at; return; }          // 第一次只记下：开机时的 tickAll 已经对过了
      if (at === bellAt) return;
      bellAt = at;
      if (typeof window !== 'undefined' && window.PhoneFuelTick) { try { window.PhoneFuelTick(); } catch (e) {} }
      await gRecs();
    } catch (e) {} finally { bellBusy = false; }
  }
  function startBell() {
    setInterval(() => { const t = now(); if (t - bellLast >= (carOn() ? BELL_ON_MS : BELL_OFF_MS) - 200) { bellLast = t; bell(); } }, 1000);
  }

  /* ---------- ⑤ 对准仪表板：自动学比例 ---------- */
  const cal = () => Array.isArray(CFG.fuelCal) ? CFG.fuelCal.filter(x => x && +x.km > 0 && isFinite(+x.drop)) : [];
  const calAt = () => { const a = CFG.fuelCalAt; return a && a.odo != null && a.km != null && isFinite(+a.odo) && isFinite(+a.km) ? a : null; };
  // 仪表板现在显示 n km：跟上一次对准比，够格就记一个样本、重算比例。要在 setRange 之前调（setRange 会清掉基准）
  function calibrate(n) {
    const a = calAt(); if (!a) return null;
    let km = (odoNow() - (+a.odo)) / 1000; const B = Math.max(0, (+CFG.fuelIdleL || 0) - (+a.idle || 0)), okm = Math.max(0, (+CFG.fuelObdKmT || 0) - (+a.okm || 0));
    let drop = (+a.km) - n; const obd = km >= CAL_KM && okm >= km * 0.8;
    if (obd) km = B / consR() * 100;                          // 几乎全程有 OBD：拿「车机算的续航少了多少」跟仪表板比
    else { drop -= B / consR() * 100; km -= okm; }            // 混着：OBD 那份单独扣掉，只拿按公里算的那份学
    if (!(km >= CAL_KM) || drop / km < R_MIN || drop / km > R_MAX) return null;   // 开得太少 / 读数不合理（输错了）：不学
    const got = { km: round(km, 2), drop: round(drop, 2) }, list = cal().concat([got]).slice(-CAL_KEEP);
    const sk = list.reduce((t, x) => t + (+x.km), 0), sd = list.reduce((t, x) => t + (+x.drop), 0);
    CFG.fuelCal = list; CFG.fuelRatio = round(Math.min(R_MAX, Math.max(R_MIN, sd / sk)), 3);
    return got;
  }
  // 清除学到的比例：续航不跳（从现在的剩余升数起，用原来的算法），样本清空，对准的基准留着
  function clearRatio() {
    if (has() && ratio() !== 1) { CFG.fuelLitres = round(litresNow(), 3); CFG.fuelRefOdo = Math.round(odoNow()); CFG.fuelObdKm = 0; st.dirty = 1; save(); }
    CFG.fuelRatio = 1; CFG.fuelCal = []; CFG.fuelCalN = calAt() ? 1 : 0; saveCfg();
    armSilently(); refresh(); kick();
    toast('已清除学到的比例，恢复原来的算法', 2400); return true;
  }
  function calInfo() {
    const c = cal(), a = calAt(), r = ratio(), n = +CFG.fuelCalN || 0, learned = c.length > 0 || r !== 1;
    const since = a ? Math.max(0, (odoNow() - (+a.odo)) / 1000) : null, parts = [];
    if (n) parts.push('已对准 ' + n + ' 次');
    const mk = Array.isArray(CFG.fuelMafCal) ? CFG.fuelMafCal.length : 0; if (mk) parts.push('OBD 系数 ' + mafK().toFixed(2) + '（加满学了 ' + mk + ' 次）');
    if (since != null) parts.push(since < 0.5 ? '刚对准过' : '上次对准 ' + Math.round(since) + ' 公里前');
    else parts.push(n ? '加过油 / 重设过，再对准一次重新开始算' : '先对准一次，开 ' + CAL_KM + ' 公里以上再对准');
    if (learned) parts.push('开始用学到的比例算续航');
    else if (since != null) parts.push(since < CAL_KM ? '再开 ' + Math.ceil(CAL_KM - since) + ' 公里以上再对准' : '现在再对准就能学到');
    return { learned, ratio: r, samples: c.length, head: learned ? '车机学到的：每开 1 公里，仪表板少 ' + r.toFixed(2) + ' 公里' : '还没学到比例，每次对准后会越来越准', sub: parts.join(' · ') };
  }
  function ratioLabel() { const i = calInfo(); return i.learned ? '每开 1 公里，仪表板少 ' + i.ratio.toFixed(2) + ' 公里 · ' + i.sub : i.head + ' · ' + i.sub; }

  /* ---------- ④ 顶栏点续航：对准仪表板 ---------- */
  function validKm(v) { const s = String(v == null ? '' : v).trim(); if (!/^\d+(\.\d+)?$/.test(s)) return null; const n = parseFloat(s); return n >= 0 && n <= 1000 ? n : null; }
  function submit(v, from) {                               // 设置页和顶栏共用的「对准」
    const n = validKm(v);
    if (n == null) { toast('请输入 0–1000 之间的公里数', 2400); return false; }
    const full = tankL() / consR() * 100, got = calibrate(n);
    setRange(n, 'car');                                     // commit 会清掉旧基准；比满箱多会把满箱抬高
    CFG.fuelCalAt = { odo: Math.round(odoNow()), km: n, at: now(), idle: +CFG.fuelIdleL || 0, okm: +CFG.fuelObdKmT || 0 }; CFG.fuelCalN = (+CFG.fuelCalN || 0) + 1; saveCfg(); refresh();
    toast('已对准：现在还能跑 ' + Math.round(n) + ' 公里' + (n > full + 0.5 ? '（满油更新为 ' + Math.round(n) + ' 公里）' : '') + (got ? '（比例 ' + ratio().toFixed(2) + '）' : ''), 2600);
    return true;
  }
  let box = null;
  function dialog() {
    if (box) return box;
    const css = document.createElement('style');
    css.textContent = '#fsBg{position:fixed;inset:0;z-index:76;background:rgba(0,0,0,.4);display:none}#fsBox{position:fixed;left:50%;top:50%;z-index:77;transform:translate(-50%,-50%);width:min(52vh,92vw);border-radius:2.2vh;padding:2.4vh;display:none}'
      + '#fsBox.show,#fsBg.show{display:block}#fsBox>b{display:block;font-size:2.2vh;font-weight:500}#fsBox p{font-size:1.5vh;line-height:1.45;color:var(--dim);margin:.6vh 0 1.4vh}#fsBox p em{font-style:normal;font-weight:600;color:var(--accent)}'
      + '#fsBox .fin{display:flex;align-items:center;gap:1vh;border:2px solid var(--accent);border-radius:1.4vh;padding:1vh 1.4vh}#fsBox .fin input{flex:1;min-width:0;background:none;border:0;outline:0;color:var(--txt);font-size:3.6vh;font-weight:600;font-variant-numeric:tabular-nums}#fsBox .fin small{font-size:2vh;color:var(--dim)}'
      + '#fsBox .fq{display:flex;gap:.7vh;margin:1.2vh 0}#fsBox .fq button{flex:1;padding:1vh 0;border-radius:1vh;background:var(--card2);color:var(--txt);font-size:1.6vh;border:1px solid var(--edge)}'
      + '#fsBox .fi{margin:1.2vh 0 0;padding:1.1vh 1.4vh;border-radius:1.2vh;background:rgba(74,163,255,.13);font-size:1.5vh;line-height:1.6;color:var(--txt)}#fsBox .fi b{display:block;font-size:1.6vh;font-weight:500}#fsBox .fi span{color:var(--dim)}'
      + '#fsBox .fb{display:grid;grid-template-columns:1fr 1fr;gap:1vh;margin-top:1.2vh}#fsBox .fb button{padding:1.5vh;border-radius:1.4vh;background:var(--card2);color:var(--txt);border:1px solid var(--edge);font-size:1.8vh}#fsBox .fb .pri{background:var(--accent);color:#fff;border-color:transparent}'
      + '#fsBox .fclr{display:block;margin:1.2vh auto 0;background:none;border:0;padding:.4vh 1vh;font-size:1.4vh;color:var(--dim);text-decoration:underline}#fsBox .fclr[hidden]{display:none}';
    document.head.appendChild(css);
    const bg = document.createElement('div'); bg.id = 'fsBg'; document.body.appendChild(bg);
    box = document.createElement('div'); box.id = 'fsBox'; box.className = 'glass';
    box.innerHTML = '<b>对准仪表板</b><p id="fsSub"></p><div class="fin"><input id="fsIn" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" placeholder="0–1000"><small>km</small></div>'
      + '<div class="fq" id="fsQ">' + [-5, -1, 1, 5].map(d => '<button data-d="' + d + '">' + (d < 0 ? '−' : '+') + Math.abs(d) + '</button>').join('') + '</div>'
      + '<div class="fi" id="fsInfo"><b></b><span></span></div>'
      + '<div class="fb"><button id="fsNo">取消</button><button class="pri" id="fsYes">对准</button></div><button class="fclr" id="fsClr">清除学到的比例，恢复原来的算法</button>';
    document.body.appendChild(box);
    const close = () => { box.classList.remove('show'); bg.classList.remove('show'); }, inp = box.querySelector('#fsIn');
    bg.addEventListener('click', close);
    box.querySelector('#fsNo').addEventListener('click', close);
    box.querySelector('#fsYes').addEventListener('click', () => { if (submit(inp.value, 'top')) close(); });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') box.querySelector('#fsYes').click(); });
    box.querySelector('#fsQ').addEventListener('click', e => {   // 微调：在输入框的数字上加减
      const b = e.target.closest('[data-d]'); if (!b) return;
      const cur = validKm(inp.value), r = rangeKm(), base = cur != null ? cur : r != null ? r : 0;
      inp.value = String(Math.max(0, Math.min(1000, Math.round(base) + (+b.dataset.d))));
    });
    box.querySelector('#fsClr').addEventListener('click', () => { clearRatio(); paint(false); });
    box._close = close; return box;
  }
  function paint(fillInput) {                               // 副标题、学到的比例；fillInput = 输入框填现在的估计
    const b = dialog(), r = rangeKm(), i = calInfo(), sub = b.querySelector('#fsSub');
    sub.textContent = '看仪表板上的 RANGE，把数字填进来。'; sub.appendChild(document.createElement('br'));
    if (r == null) sub.appendChild(document.createTextNode('车机还没算过续航'));
    else { sub.appendChild(document.createTextNode('车机现在算的是 ')); const e = document.createElement('em'); e.textContent = Math.max(0, Math.round(r)) + ' km'; sub.appendChild(e); }
    b.querySelector('#fsInfo b').textContent = i.head; b.querySelector('#fsInfo span').textContent = i.sub;
    b.querySelector('#fsClr').hidden = !i.learned;
    if (fillInput) b.querySelector('#fsIn').value = r == null ? '' : String(Math.max(0, Math.round(r)));
  }
  function prompt() {
    const b = dialog(); paint(true);
    const inp = b.querySelector('#fsIn');
    b.classList.add('show'); document.getElementById('fsBg').classList.add('show');
    setTimeout(() => { try { inp.focus(); inp.select(); } catch (e) {} }, 60);
  }
  // 顶栏里点的是续航类的块（TopBar.state()[槽位] 以 range 开头，而且现在画的真的是它）
  function onTop(e) {
    const s = e.target && e.target.closest && e.target.closest('.top .tbs[data-k]'); if (!s || typeof TopBar === 'undefined' || !TopBar.state) return;
    const k = s.dataset.k, id = TopBar.state()[k];
    if (!/^range/.test(id || '') || !s.querySelector('.tbc') || (s._id && !/^range/.test(s._id))) return;
    prompt();
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', onTop);              // 冒泡阶段：长按之后那一下 click 已被顶栏在捕获阶段吞掉，到不了这里
    document.addEventListener('click', e => {               // 设置页「设定」按钮
      const b = e.target && e.target.closest && e.target.closest('#fsSet'); if (!b) return;
      const inp = document.getElementById('fsRange'); if (inp && submit(inp.value, 'set')) inp.value = '';
    });
    document.addEventListener('click', e => {               // 设置页「清除学到的比例」
      if (e.target && e.target.closest && e.target.closest('#fsRatioClr')) clearRatio();
    });
  }

  migrate(); armSilentlyIfNew();
  function armSilentlyIfNew() { if (!st.al) armSilently(); }
  setInterval(() => { try { checkAlarm(); } catch (e) { console.error('FuelState', e); } }, ALERT_MS);
  setInterval(() => { try { idleTick(); } catch (e) { console.error('FuelState', e); } }, IDLE_TICK_MS);

  window.FuelState = { rangeKm, litres: litresNow, has, fill, setRange, refuel, label, submit, prompt, checkAlarm, ratio, calInfo, ratioLabel, clearRatio, validKm, cnNum, _st: () => st, _tick: () => api && tickAll(), _watch: watch, _bell: bell, _idle: idleTick };
})();
