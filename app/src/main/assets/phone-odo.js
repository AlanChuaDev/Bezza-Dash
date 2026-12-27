/* 总里程（跟仪表 ODO 对得上）：车机自己往上加，手机显示。
   · 计数器 CFG.odoCnt（米）：接着 OBD 时用 OBD 车速 × 时间（跟仪表一样来自轮速，隧道也算）；没 OBD 用 GPS（Drives.odo 的增量）
   · 对准：手机记加油时填了里程表（fuelRecords.odometerKm）、或手机按「对准总里程」（status/odo.setKm）
     对准时找出「那个时间点」计数器是多少（每 5 分钟记一笔 odoHist），总里程 = 填的数 + 之后计数器走了多少 × 系数
   · 系数 CFG.odoK：每次对准比较「仪表多了几公里 ÷ 计数器多了几公里」（至少 80 公里才算，0.85–1.15 以外不要），取最近 6 次的中位数
   · 上传 status/odo { km, at, calKm, calAt, k, n, by:'car' }：对准后、手机打开 app、门铃 odo；手机写的 setKm / setAt 不会被盖掉
   · 机油：换机油那一刻的总里程记在 CFG.oilOdoKm，对准过就用它算「换机油后开了多少」（见 app-13 Service.kmSinceOil） */
var Odo = (function () {
  const HIST_MS = 300000, HIST_N = 2200, MIN_LEARN_KM = 80, KMIN = 0.85, KMAX = 1.15;
  let cnt = +CFG.odoCnt || 0, lastG = null, lastT = 0, savedAt = 0;
  let hist = store.get('odoHist', []);
  const now = () => Date.now();
  const gpsOdo = () => (typeof Drives !== 'undefined' && isFinite(Drives.odo)) ? Drives.odo : null;
  const base = () => { const b = CFG.odoBase; return b && isFinite(+b.km) && isFinite(+b.cnt) ? b : null; };
  const kNow = () => { const k = +CFG.odoK; return k >= KMIN && k <= KMAX ? k : 1; };

  /* 现在的总里程（公里）；还没对准过回 null */
  function total() { const b = base(); return b ? +b.km + Math.max(0, cnt - b.cnt) / 1000 * kNow() : null; }

  function persist(force) {
    const t = now();
    if (!force && t - savedAt < 15000) return;
    savedAt = t; CFG.odoCnt = Math.round(cnt); saveCfg();
    const h = hist[hist.length - 1];
    if (!h || t - h.at >= HIST_MS) { hist.push({ at: t, c: Math.round(cnt) }); if (hist.length > HIST_N) hist = hist.slice(-HIST_N); store.set('odoHist', hist); }
  }

  /* 每秒：OBD 新鲜而且两次之间不超过 5 秒（平板没被系统暂停）就用 OBD 车速，否则用 GPS 走了多少 */
  function tick() {
    const t = now(), g = gpsOdo(), dt = lastT ? (t - lastT) / 1000 : 0;
    const dG = g != null && lastG != null ? g - lastG : 0;
    lastT = t; lastG = g;
    const obd = typeof Obd !== 'undefined' && Obd.fresh && Obd.fresh() && Obd.d && isFinite(Obd.d.speed) ? +Obd.d.speed : null;
    let add = 0;
    if (obd != null && dt > 0 && dt <= 5) add = obd >= 1 ? obd / 3.6 * dt : 0;
    else if (dG > 0 && dG < 5000) add = dG;
    if (add > 0) { cnt += add; persist(false); }
  }

  /* 某个时间点计数器是多少：最近 5 分钟内就用现在的；更早找那时之前最近的一笔；比记录还早回 null */
  function cntAt(at) {
    if (!isFinite(at) || now() - at < HIST_MS) return cnt;
    let best = null;
    for (const h of hist) { if (h.at <= at) best = h; else break; }
    return best ? best.c : null;
  }

  function median(a) { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  /* 对准：km = 仪表读数，at = 读数的时间（毫秒），src = 'fuel' | 'phone' | 'car'。回 { ok, msg } */
  function calibrate(km, at, src) {
    km = +km; at = +at || now();
    if (!(km > 0 && km < 2e6)) return { ok: false, msg: '里程不对' };
    const c = cntAt(at); if (c == null) return { ok: false, msg: '太久以前的读数' };
    const b = base();
    if (b && at < (+b.at || 0) && src !== 'phone') return { ok: false, msg: '比上次对准还旧' };
    let learned = false;
    if (b) {
      const dC = (c - b.cnt) / 1000, dO = km - b.km;
      if (dO < -1 && src !== 'phone') return { ok: false, msg: '比上次填的还少，可能填错了' };
      const r = dC > 0 ? dO / dC : 0;
      if (dC >= MIN_LEARN_KM && r >= KMIN && r <= KMAX) {
        const L = (CFG.odoCal || []).concat([Math.round(r * 10000) / 10000]).slice(-6);
        CFG.odoCal = L; CFG.odoK = Math.round(median(L) * 10000) / 10000; learned = true;
      }
    }
    const old = total();
    CFG.odoBase = { km: Math.round(km * 10) / 10, cnt: Math.round(c), at, src };
    if (CFG.oilOdoKm == null && CFG.oilGps != null && typeof Drives !== 'undefined') {   // 第一次对准：把以前「换机油后开了几公里」换算成换机油时的总里程
      const since = (Drives.odo - CFG.oilGps) / 1000; if (isFinite(since) && since >= 0) CFG.oilOdoKm = Math.round((total() - since) * 10) / 10;
    }
    persist(true);
    const diff = old == null ? null : Math.round(total() - old);
    return { ok: true, learned, diff, msg: '总里程对准为 ' + Math.round(total()).toLocaleString() + ' km' + (diff ? '（差了 ' + (diff > 0 ? '+' : '') + diff + ' km）' : '') };
  }

  function info() {
    const b = base(); if (!b) return '还没对准：手机记加油时填里程表，或在手机按「对准总里程」';
    const days = Math.floor((now() - (+b.at || 0)) / 864e5);
    return '总里程 ' + Math.round(total()).toLocaleString() + ' km · 上次对准 ' + (days <= 0 ? '今天' : days + ' 天前') + (CFG.odoCal && CFG.odoCal.length ? ' · 系数 ' + kNow().toFixed(3) : '');
  }

  setInterval(tick, 1000);
  window.addEventListener('pagehide', () => persist(true));
  return { total, calibrate, info, cntAt, _tick: tick, get cnt() { return cnt; } };
})();

/* 跟手机同步：读手机的「对准」请求、上传总里程 */
if (typeof Phone !== 'undefined' && Phone.api) Phone.api.ready(function (api) {
  if (window.__phoneOdoOn) return;
  window.__phoneOdoOn = true;
  const PATH = 'status/odo', KEYS = ['km', 'at', 'calKm', 'calAt', 'k', 'n', 'by'];
  const ms = v => (v instanceof Date ? v.getTime() : +v) || 0;

  const push = api.guard(async function () {
    const km = Odo.total(), b = CFG.odoBase;
    await api.set(PATH, { km: km == null ? null : Math.round(km * 10) / 10, at: new Date(), calKm: b ? b.km : null, calAt: b ? new Date(+b.at) : null,
      k: +CFG.odoK || 1, n: (CFG.odoCal || []).length, by: 'car' }, KEYS);
  });

  const pull = api.guard(async function () {
    const d = await api.get(PATH), at = d ? ms(d.setAt) : 0;
    if (d && d.setKm != null && at > (+CFG.odoSetSeen || 0)) {
      CFG.odoSetSeen = at; saveCfg();
      const r = Odo.calibrate(d.setKm, at, 'phone');
      if (r.ok) toast('手机：' + r.msg, 3500);
    }
    await push();
  });

  /* 手机加油记录里的里程表（phone-fuel.js 读到新记录时调） */
  window.OdoFromFuel = function (recs) {
    let any = false;
    (recs || []).filter(r => r && +r.odometerKm > 0).sort((a, b) => ms(a.date) - ms(b.date)).forEach(r => {
      const res = Odo.calibrate(+r.odometerKm, ms(r.date) || ms(r.createdAt), 'fuel'); if (res.ok) any = true;
    });
    if (any) push();
  };

  if (Phone.onBell) { Phone.onBell(['odo', 'open'], () => pull()); } else pull();
});
