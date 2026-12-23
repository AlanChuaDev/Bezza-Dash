/* app.js 拆出来的第 12 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
/* =====================================================================
   开机流程 + 启动
   ===================================================================== */
let revealed = false;
function reveal() {
  if (revealed) return; revealed = true;
  $('boot').classList.add('hide'); document.body.classList.add('ready');
  setTimeout(() => Car3D.reveal(), 2300);
  setTimeout(() => Car3D.setLamps(true), 2900);
  setTimeout(() => pulseRing('var(--accent)'), 3000);
  setTimeout(() => Car3D.setLamps(false), 5200);
  setTimeout(() => toast('欢迎回来'), 3000);
  setTimeout(() => { const b = $('boot'); if (b) b.remove(); }, 1200);
  setTimeout(() => document.querySelectorAll('.rise').forEach(e => e.classList.remove('rise')), 3200);
}
function boot() {
  BootFx.tpl = $('boot').innerHTML.replace(/<div class="bhint">[^<]*<\/div>/, '');
  BootFx.applyBrand($('boot'));
  document.querySelectorAll('.rise').forEach((e, i) => e.style.setProperty('--d', (0.5 + i * 0.07) + 's'));
  const replay = store.get('replayBoot', 0); if (replay) store.set('replayBoot', 0);
  if (!CFG.boot && !replay) { $('boot').remove(); Car3D.reveal(); document.body.classList.add('ready'); revealed = true; document.querySelectorAll('.rise').forEach(e => e.classList.remove('rise')); return; }
  $('boot').addEventListener('click', reveal);
  setTimeout(reveal, 2800);
}

/* 背景粒子（夜间） */
const cv = $('bg'), cx2 = cv.getContext('2d'); let BW = 0, BH = 0;
const PART = Array.from({ length: 60 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.5 + .4, v: Math.random() * .0004 + .0001, a: Math.random() * .35 + .08 }));
function bgResize() { BW = cv.width = innerWidth; BH = cv.height = innerHeight; }
addEventListener('resize', bgResize); bgResize();
/* 分屏、拖动分屏线、转屏：YT Music 覆盖层和框按新窗口大小重算，不会大过框、盖住 ✕ */
addEventListener('resize', () => {
  if (!Embed.on || Embed.mode !== 'overlay') return;
  clearTimeout(Embed._rz); Embed._rz = setTimeout(() => {
    const b = BRIDGE(), o = Embed.overlayBounds();
    if (b && b.setOverlayBounds) { try { b.setOverlayBounds(o.w, o.h); } catch (e) {} }
    Embed.placeFrame(o);
  }, 250);
});
/* 星点很慢，每秒画 20 次就够（看起来一样）；全屏地图页、白天、开车跟随、过热、闲置时不画，
   而且不画的时候也不每帧醒来（以前即使不画也每秒被叫 60 次），改成每 0.6 秒看一下要不要恢复 */
function bgSkip() { return document.documentElement.dataset.theme === 'light' || Perf.isQuiet() || Heat.on || Idle.on || document.hidden || document.body.classList.contains('tracking') || document.body.dataset.page === 'map'; }
function bgDraw() {
  cx2.clearRect(0, 0, BW, BH); cx2.fillStyle = '#9cc9ff';
  for (const p of PART) { p.y -= p.v * 3; if (p.y < 0) { p.y = 1; p.x = Math.random(); } cx2.globalAlpha = p.a; cx2.beginPath(); cx2.arc(p.x * BW, p.y * BH, p.r, 0, 6.283); cx2.fill(); }
}
(function bgLoop() {
  if (bgSkip()) { setTimeout(bgLoop, 600); return; }
  requestAnimationFrame(bgDraw); setTimeout(bgLoop, 50);
})();

function tick() {
  const d = new Date();
  const h = d.getHours(), key = h + ':' + d.getMinutes() + (CFG.clock12 ? 'a' : 'b');
  if ($('clock').dataset.k !== key) {
    $('clock').dataset.k = key;
    if (CFG.clock12) { $('clock').textContent = (h % 12 || 12) + ':' + pad2(d.getMinutes()); const sm = document.createElement('small'); sm.textContent = h < 12 ? '上午' : '下午'; $('clock').appendChild(sm); }
    else $('clock').textContent = pad2(h) + ':' + pad2(d.getMinutes());
  }
  $('clock').title = (d.getMonth() + 1) + '月' + d.getDate() + '日 周' + '日一二三四五六'[d.getDay()];
}
setInterval(tick, 1000); tick();
setInterval(() => { renderGpsPill(); if (!CFG.demo) { if (ESP.connected && Date.now() - ESP.lastMsg > 30000 && ESP.lastMsg) { /* 长时间没数据，但连接还在：不处理 */ } } render(); }, 3000);

/* =====================================================================
   顶栏：室外天气（Open-Meteo，免费、不用密钥，按当前 GPS 位置）+ 平板电量
   ===================================================================== */
const Weather = {
  last: store.get('wx', null), busy: false,
  icon(code, day, pr) {
    if (code == null) return 'cloud';
    if (pr > 0.1 && code < 95) return 'rain';                       // 正在下雨（降水量 > 0.1 mm）：天气代码有时慢半拍，以降水量为准
    if (code <= 1) return day ? 'sun' : 'moon';
    if (code === 2) return 'pcloud';
    if (code >= 95) return 'storm';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 86) || (code >= 71 && code <= 77)) return 'rain';
    return 'cloud';
  },
  render() {
    const w = this.last, fresh = w && Date.now() - w.at < 3 * 3600e3;
    $('wxT').textContent = fresh ? Math.round(w.t) + '°C' : '--°C';
    const ic = this.icon(fresh ? w.code : null, fresh ? w.day : 1, fresh ? w.pr : null);
    $('wxIc').innerHTML = ICONS[ic]; $('wxIc').style.color = { sun: '#ffd166', moon: '#c9d6ff', pcloud: '#ffd166', rain: '#4aa3ff', storm: '#ffb454' }[ic] || '';   // 晴黄、雨蓝、雷雨橙
  },
  async update(force) {
    const f = GPSS.fix; if (!f || this.busy) return;
    const w = this.last, moved = w && w.ll ? haversine(w.ll, [f.lat, f.lng]) : 1e9;
    if (!force && w && Date.now() - w.at < (w.pr > 0 ? 5 : 10) * 60e3 && moved < 10000) return;      // 10 分钟（下雨时 5 分钟）或移动 10 公里才更新
    this.busy = true;
    try {
      const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + f.lat.toFixed(3) + '&longitude=' + f.lng.toFixed(3) + '&current=temperature_2m,apparent_temperature,weather_code,is_day,precipitation&timezone=auto';
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
      const r = await fetch(url, { signal: ctl.signal }); clearTimeout(to);
      const j = await r.json(), c = j && j.current;
      if (c && isFinite(c.temperature_2m)) { this.last = { t: c.temperature_2m, fl: c.apparent_temperature, code: c.weather_code, day: c.is_day, pr: c.precipitation, at: Date.now(), ll: [f.lat, f.lng] }; store.set('wx', this.last); }
    } catch (e) { /* 没网就保留上次的 */ }
    this.busy = false; this.render();
  }
};
GPS.onFix(() => Weather.update());

/* =====================================================================
   天气卡：点左上角温度 → 现在的天气 + 快下雨提示 + 接下来 8 小时 + 未来 7 天 + 雨云雷达按钮
   数据：Open-Meteo（免费、不用密钥）；地名：OpenStreetMap；15 分钟内不重查
   ===================================================================== */
var WxPop = {
  data: null, place: '', placeAt: null, busy: false,
  TXT: { 0: '晴', 1: '大致晴朗', 2: '多云', 3: '阴', 45: '有雾', 48: '有雾', 51: '毛毛雨', 53: '毛毛雨', 55: '毛毛雨', 56: '冻毛毛雨', 57: '冻毛毛雨', 61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨',
    71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒', 80: '阵雨', 81: '阵雨', 82: '大阵雨', 85: '阵雪', 86: '阵雪', 95: '雷雨', 96: '雷雨冰雹', 99: '雷雨冰雹' },
  isOpen() { return $('wxPop').classList.contains('show'); },
  toggle() { if (this.isOpen()) this.close(); else this.open(); },
  open() {
    $('wxPop').classList.add('show'); $('wx').classList.add('open');
    this.render();
    if (!this.data || Date.now() - this.data.at > 15 * 60e3) this.load();
  },
  close() { $('wxPop').classList.remove('show'); $('wx').classList.remove('open'); },
  async load() {
    const f = GPSS.fix || (Weather.last && Weather.last.ll && { lat: Weather.last.ll[0], lng: Weather.last.ll[1] });
    if (!f) { if (!this.data) $('wxPop').innerHTML = '<div class="msg">还没有定位，拿不到天气</div>'; return; }
    if (this.busy) return; this.busy = true;
    try {
      const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + f.lat.toFixed(3) + '&longitude=' + f.lng.toFixed(3)
        + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day,precipitation'
        + '&hourly=temperature_2m,weather_code,precipitation_probability,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunset&timezone=auto&forecast_days=7';
      const j = await TT.get(url, 12000);
      if (j && j.current && j.daily) {
        this.data = { j, at: Date.now() }; store.set('wxPop', this.data);
        const c = j.current; Weather.last = { t: c.temperature_2m, fl: c.apparent_temperature, code: c.weather_code, day: c.is_day, pr: c.precipitation, at: Date.now(), ll: [f.lat, f.lng] }; store.set('wx', Weather.last); Weather.render();
      }
    } catch (e) { if (!this.data) $('wxPop').innerHTML = '<div class="msg">拿不到天气：' + (navigator.onLine === false ? '没有网络' : '服务器没回应，稍后再试') + '</div>'; }
    this.busy = false;
    if (!this.placeAt || haversine(this.placeAt, [f.lat, f.lng]) > 8000) this.loadPlace(f);
    if (this.isOpen()) this.render();
  },
  async loadPlace(f) {
    try {
      const j = await TT.get('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=zh-CN,en&lat=' + f.lat.toFixed(3) + '&lon=' + f.lng.toFixed(3), 8000);
      const a = (j && j.address) || {};
      this.place = a.city || a.town || a.municipality || a.county || a.state || ''; this.placeAt = [f.lat, f.lng]; store.set('wxPlace', { p: this.place, ll: this.placeAt });
      if (this.isOpen()) this.render();
    } catch (e) {}
  },
  ico(code, day, pr) { return ICONS[Weather.icon(code, day, pr)] || ICONS.cloud; },
  render() {
    const box = $('wxPop'), D = this.data && this.data.j;
    if (!D) { if (!box.innerHTML) box.innerHTML = '<div class="msg">正在载入天气…</div>'; return; }
    const c = D.current, H = D.hourly, d = D.daily;
    // 现在是第几个小时（时间都是当地时间字符串，例如 2026-11-24T09:00）
    let i0 = H.time.indexOf(String(c.time).slice(0, 13) + ':00'); if (i0 < 0) i0 = 0;
    const hrs = [];
    for (let i = i0; i < Math.min(H.time.length, i0 + 8); i++) {
      const h = +H.time[i].slice(11, 13), now = i === i0;
      hrs.push({ lab: now ? '现在' : fmtHour(h), code: now ? c.weather_code : H.weather_code[i], day: now ? c.is_day : H.is_day[i], t: now ? c.temperature_2m : H.temperature_2m[i], p: H.precipitation_probability ? H.precipitation_probability[i] : null, now });
    }
    // 快下雨提示：接下来 12 小时里，下雨机会 ≥ 60% 的第一个小时 → 到 < 40% 为止
    let al = '';
    const P = H.precipitation_probability || [];
    let st = -1, en = -1;
    for (let i = i0; i < Math.min(P.length, i0 + 13); i++) { if (st < 0 && P[i] >= 60) st = i; else if (st >= 0 && P[i] < 40) { en = i; break; } }
    if (st >= 0) {
      const hh = i => fmtHour(+H.time[i].slice(11, 13)).replace(/点$/, '') + (CFG.clock12 ? '点' : ':00');
      al = (st === i0 ? '现在附近可能正在下雨' : '大约 ' + hh(st) + ' 开始下雨') + (en > 0 ? '，' + hh(en) + ' 左右停' : '，会持续一阵子') + '（机会 ' + P[st] + '%）';
    }
    const lo = Math.min(...d.temperature_2m_min), hi = Math.max(...d.temperature_2m_max), span = Math.max(1, hi - lo);
    const pct = v => ((v - lo) / span * 100).toFixed(1) + '%';
    const dayName = (t, k) => k === 0 ? '今天' : k === 1 ? '明天' : '周' + '日一二三四五六'[new Date(t + 'T12:00').getDay()];
    const R = Math.round, sun = d.sunset && d.sunset[0] ? fmtClock(new Date(d.sunset[0])) : '';
    box.innerHTML = '<div class="hd"><svg viewBox="0 0 24 24">' + this.ico(c.weather_code, c.is_day, c.precipitation) + '</svg><div class="t">' + R(c.temperature_2m) + '°</div>'
      + '<div class="m"><b>' + esc((c.precipitation > 0.1 && c.weather_code < 60 ? '正在下雨' : this.TXT[c.weather_code] || '') + (this.place ? ' · ' + this.place : '')) + '</b>'
      + '<span>体感 ' + R(c.apparent_temperature) + '° · 湿度 ' + R(c.relative_humidity_2m) + '% · 风 ' + R(c.wind_speed_10m) + ' km/h</span>'
      + '<span>今天 ' + R(d.temperature_2m_min[0]) + '° / ' + R(d.temperature_2m_max[0]) + '°' + (sun ? ' · 日落 ' + sun : '') + '</span></div>'
      + '<button class="rd" id="wxRadar"><svg viewBox="0 0 24 24">' + ICONS.rain + '</svg>雨云雷达</button></div>'
      + (al ? '<div class="wxal"><svg viewBox="0 0 24 24">' + ICONS.rain + '</svg>' + esc(al) + '</div>' : '')
      + '<div class="sec">接下来几小时</div><div class="hours">' + hrs.map(h => '<div' + (h.now ? ' class="now"' : '') + '><span>' + h.lab + '</span><svg viewBox="0 0 24 24">' + this.ico(h.code, h.day) + '</svg><b>' + R(h.t) + '°</b><i>' + (h.p >= 20 ? h.p + '%' : '') + '</i></div>').join('') + '</div>'
      + '<div class="sec">未来 7 天</div><div class="days">' + d.time.map((t, k) => {
          const mn = d.temperature_2m_min[k], mx = d.temperature_2m_max[k], pp = d.precipitation_probability_max ? d.precipitation_probability_max[k] : 0;
          return '<div class="r"><span>' + dayName(t, k) + '</span><svg viewBox="0 0 24 24">' + this.ico(d.weather_code[k], 1) + '</svg><span class="p">' + (pp >= 20 ? '💧' + pp + '%' : '') + '</span><span class="lo">' + R(mn) + '°</span>'
            + '<div class="bar"><u style="left:' + pct(mn) + ';right:calc(100% - ' + pct(mx) + ')"></u>' + (k === 0 ? '<em style="left:' + pct(Math.max(mn, Math.min(mx, c.temperature_2m))) + '"></em>' : '') + '</div><span>' + R(mx) + '°</span></div>';
        }).join('') + '</div>'
      + '<div class="ft"><span>点外面任何地方关闭</span><span>Open-Meteo · ' + fmtClock(new Date(this.data.at)) + ' 更新</span></div>';
  }
};
/* 天气弹窗预先准备好：开 app 拿到定位就在后台抓，之后每 20 分钟更新；上次的资料先拿来显示，点下去马上就有 */
(function () {
  try { const d = store.get('wxPop', null); if (d && d.j && d.j.daily && Date.now() - d.at < 12 * 3600e3) WxPop.data = d; const pl = store.get('wxPlace', null); if (pl) { WxPop.place = pl.p || ''; WxPop.placeAt = pl.ll; } } catch (e) {}
  let first = true;
  GPS.onFix(() => { if (!first) return; first = false; setTimeout(() => { if (!WxPop.data || Date.now() - WxPop.data.at > 15 * 60e3) WxPop.load(); }, 2500); });
  setInterval(() => { if (!document.hidden && (!WxPop.data || Date.now() - WxPop.data.at > 20 * 60e3)) WxPop.load(); }, 5 * 60e3);
})();
$('wx').addEventListener('click', e => { e.stopPropagation(); WxPop.toggle(); });
$('wxPop').addEventListener('click', e => {
  e.stopPropagation();
  if (e.target.closest('#wxRadar')) { WxPop.close(); Pages.go('map'); setTimeout(() => Radar.toggle(true), 350); }
});
document.addEventListener('pointerdown', e => { if (WxPop.isOpen() && !e.target.closest('#wxPop') && !e.target.closest('#wx') && !e.target.closest('[data-wx]')) WxPop.close(); }, true);
setInterval(() => { Weather.update(); Weather.render(); }, 60000);

const Battery = {
  temp: null,
  /* 平板温度（电池温度），显示在右上角电量左边；≥ 42°C 变黄、≥ 47°C 变红并提醒 */
  setTemp(t) {
    if (!isFinite(t)) return; this.temp = t;
    try { Heat.onTemp(t); } catch (e) {}
    const el = $('tabTemp');
    el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/></svg>' + Math.round(t) + '°';
    el.classList.toggle('warm', t >= 42 && t < 47); el.classList.toggle('hot', t >= 47);
    if (t >= 47 && Date.now() - (this.hotAt || 0) > 15 * 60e3) { this.hotAt = Date.now(); toast('⚠ 平板太热了（' + Math.round(t) + '°C）：挡住阳光、开冷气，过热会自动降速或关机', 6000); }
  },
  set(level, charging) {
    if (!isFinite(level)) return;
    const pct = Math.round(clamp(level, 0, 1) * 100);
    $('battT').textContent = pct + '%';
    $('battFill').setAttribute('width', (19 * pct / 100).toFixed(1));
    $('battBolt').style.display = charging ? '' : 'none';
    $('batt').classList.toggle('low', pct <= 20 && !charging); $('batt').classList.toggle('chg', !!charging);
  },
  /* APK 里直接读系统电量最准；浏览器预览时用 navigator.getBattery() */
  poll() {
    const b = BRIDGE();
    if (b && b.getBattery) { try { const j = JSON.parse(b.getBattery()); if (j && j.level >= 0) { this.set(j.level, j.charging); if (j.thermal != null) Heat.thermal = +j.thermal; if (j.headroom != null) Heat.headroom = +j.headroom; if (j.temp != null) this.setTemp(+j.temp); return true; } } catch (e) {} }
    return false;
  },
  start() {
    if (this.poll()) { setInterval(() => this.poll(), 20000); return; }
    if (navigator.getBattery) navigator.getBattery().then(bt => {
      const f = () => this.set(bt.level, bt.charging); f();
      bt.addEventListener('levelchange', f); bt.addEventListener('chargingchange', f);
    }).catch(() => {});
  }
};

/* =====================================================================
   权限引导：打开 App 时缺「定位」或「读取正在播放」就弹出来；从系统设置回来自动刷新，全部打开就关掉
   ===================================================================== */
const Perm = {
  later: false,
  status() {
    const b = BRIDGE(); if (!b) return null;
    const q = (f, d) => { try { return b[f] ? !!b[f]() : d; } catch (e) { return d; } };
    return { loc: q('hasLocationPermission', true), ntf: q('hasNotificationAccess', true), mic: q('hasMicPermission', true), bt: q('hasBtPermission', true),
      file: CFG.msgCards === false ? true : q('hasAllFiles', true), a11y: CFG.backGuard === false ? true : q('backGuardOn', true) };
  },
  /* force = 别的地方要求马上显示（例如听语音时发现没权限） */
  render(force) {
    const st = this.status(); if (!st) return;
    const set = (id, ok) => { $(id).classList.toggle('ok', ok); $(id).querySelector('.pms').textContent = ok ? '已打开 ✓' : '未打开'; };
    set('pmLoc', st.loc); set('pmMic', st.mic); set('pmBt', st.bt); set('pmNtf', st.ntf); set('pmFile', st.file); set('pmA11y', st.a11y);
    $('pmTip').style.display = st.ntf && st.a11y ? 'none' : '';
    // 无障碍常被系统自己关掉：问过一次以后，只有它没开就不弹窗，改成打开 app 时提示 5 秒
    const a11yAsk = !st.a11y && (!store.get('a11yAsked', false) || this.a11yHere);     // 这次弹窗里有它：还没开就留着让你点
    const need = !st.loc || !st.mic || !st.bt || !st.ntf || !st.file || a11yAsk, shown = $('perm').classList.contains('show');
    if (need && (!this.later || force)) { $('perm').classList.add('show'); if (!st.a11y) { store.set('a11yAsked', true); this.a11yHere = true; } }
    else if (shown) { $('perm').classList.remove('show'); this.a11yHere = false; if (!need && st.a11y) toast('权限都已打开'); }
  },
  /* 打开 app 时：弹窗没出来、只有无障碍没开 → 提示 5 秒 */
  boot() {
    this.render();
    const st = this.status();
    if (st && !st.a11y && !$('perm').classList.contains('show')) toast('无障碍「Bezza Dash 防全屏」被系统关掉了：设置 → 无障碍 → 已安装的应用 → 打开它', 5000);
  }
};
$('pmLocBtn').addEventListener('click', () => { const b = BRIDGE(); if (b && b.requestRuntimePerms) { try { b.requestRuntimePerms(); } catch (e) {} } else if (b && b.requestLocation) try { b.requestLocation(); } catch (e) {} });
document.querySelectorAll('[data-pmrt]').forEach(el => el.addEventListener('click', () => { const b = BRIDGE(); if (b && b.requestRuntimePerms) try { b.requestRuntimePerms(); } catch (e) {} }));
$('pmNtfBtn').addEventListener('click', () => { const b = BRIDGE(); if (b && b.openNotificationAccess) { toast('找到「Bezza Dash」，打开开关后返回', 2600); try { b.openNotificationAccess(); } catch (e) {} } });
$('pmFileBtn').addEventListener('click', () => { const b = BRIDGE(); if (b && b.openAllFilesAccess) { toast('打开「允许管理所有文件」后返回', 2600); try { b.openAllFilesAccess(); } catch (e) {} } else toast('要更新 APK 才有这个功能'); });
$('pmA11yBtn').addEventListener('click', () => { const b = BRIDGE(); if (b && b.openAccessibilitySettings) { toast('已安装的应用 → Bezza Dash 防全屏 → 打开', 3000); try { b.openAccessibilitySettings(); } catch (e) {} } });
$('pmInfo').addEventListener('click', () => { const b = BRIDGE(); if (b && b.openAppDetails) { toast('右上角 ⋮ → 允许受限设置', 3000); try { b.openAppDetails(); } catch (e) {} } });
$('pmLater').addEventListener('click', () => { Perm.later = true; Perm.a11yHere = false; $('perm').classList.remove('show'); toast('可以在 设置 → 关于 里再打开'); });
/* 诊断：YT 没嵌进左边、变成全屏时，记下原因；回到本 app 时提示一次 */
window.onEmbedFail = why => {
  const W = String(why || '');
  const msg = /^unavailable/.test(W) ? '系统现在不让分屏（' + W.split(':')[1] + '）。Samsung 平板太热、省电模式、或多窗口被关掉时会这样'
    : W === 'overlay' ? '系统没有把它放进左边的覆盖层，直接全屏了（YT Music 可能已经有自己的全屏窗口：在最近任务里把它划掉再试）'
    : W === 'split' ? '系统没有把它放进分屏，直接全屏了' : W;
  store.set('embedFail', { at: Date.now(), msg }); toast('打开 ' + musicApp().name + ' 变成全屏：' + msg, 6000);
};
/* 分屏打开的结果：没开无障碍服务时，提示一次怎么让它自动分屏 */
window.onSplitOpen = how => {
  if (how !== 'noa11y' || store.get('splitTipDay', '') === new Date().toDateString()) return;
  store.set('splitTipDay', new Date().toDateString());
  setTimeout(() => toast('想自动分屏：设置 → 应用音乐 → 打开无障碍「Bezza Dash 防全屏」（或先手动把本 app 放进分屏）', 6000), 800);
};
window.onAppResume = () => {
  const ef = store.get('embedFail', null); if (ef && Date.now() - ef.at < 10 * 60000 && !ef.shown) { ef.shown = true; store.set('embedFail', ef); setTimeout(() => toast('刚才 ' + musicApp().name + ' 变成全屏的原因：' + ef.msg, 7000), 600); } GPS.restart(); Perm.render(); renderMedia(); BackGuard.paint(); if (Pages.cur === 'hub') Settings.refresh(); };

function applySpdScale() {
  const v = clamp(+CFG.spdScale || 100, 70, 150);
  document.documentElement.style.setProperty('--spdS', (v / 100).toFixed(2));
  const b = document.getElementById('spdScaleV'); if (b) b.textContent = v + '%';
}
applySpdScale();
if (CFG.showFps) $('fpsM').style.display = '';

/* 启动 */
fillIcons(); Nearby.render(); Weather.render(); Battery.start(); Relay.connect(); Obd.start(); Tpms.start();
MapView.setHeadingUp(CFG.headingUp !== false);
Theme.apply(); Settings.build(); Settings.refresh();
if (CFG.heatAt === '42' && !store.get('heatMig35')) { CFG.heatAt = '35'; saveCfg(); } store.set('heatMig35', 1);   // 旧默认 42°C 太晚：改成 35°C（只改一次，之后照你选的）
OfflineTiles.sync(); try { const kb = BRIDGE(); if (kb && kb.keepBgSet) kb.keepBgSet(CFG.keepBg !== false); } catch (e) {} ChatMsg.sync(); setTimeout(() => { try { CamData.update(false); } catch (e) {} }, 60000);
/* =====================================================================
   油价：data.gov.my 每周公布的官方油价（RON95 / RON97 / 柴油）；设置里可以自己填（例如补贴价）
   ===================================================================== */
var FuelPrice = {
  d: store.get('fuelPx', null),
  async load() {
    if (this.d && Date.now() - this.d.at < 2 * 86400e3) return;
    try {
      const j = await TT.get('https://api.data.gov.my/data-catalogue?id=fuelprice&sort=-date&limit=6', 12000);
      const r = (Array.isArray(j) ? j : []).find(x => !x.series_type || x.series_type === 'level');
      if (r && r.ron95) { this.d = { ron95: +r.ron95, ron97: +r.ron97, diesel: +r.diesel, date: r.date, at: Date.now() }; store.set('fuelPx', this.d); if ($('fpState')) Settings.refresh(); }
    } catch (e) {}
  },
  price() {
    if (CFG.fuelPrice > 0) return +CFG.fuelPrice;
    const d = this.d; if (!d) return CFG.fuelType === 'diesel' ? 2.15 : CFG.fuelType === 'ron97' ? 3.4 : 2.05;
    return CFG.fuelType === 'diesel' ? d.diesel : CFG.fuelType === 'ron97' ? d.ron97 : d.ron95;
  },
  cost(m) { return m / 1000 / 100 * (+CFG.fuelCons || 5.5) * this.price(); },
  label() { const d = this.d; return d ? '本周官方油价（' + d.date + '）：RON95 RM ' + d.ron95.toFixed(2) + ' · RON97 RM ' + d.ron97.toFixed(2) + ' · 柴油 RM ' + d.diesel.toFixed(2) : '官方油价还没拿到（要网络）'; }
};
setTimeout(() => FuelPrice.load(), 15000);

/* =====================================================================
   行程记录（自动）：车动起来就开始一趟，停车超过 10 分钟就结束；不用导航也会记
   · 每趟：起点 → 终点、时间、公里、平均 / 最高时速、超速记录、油钱、路线
   · 顺便累计总里程（保养提醒用）
   ===================================================================== */
var Drives = {
  list: store.get('drives', []), cur: store.get('driveCur', null), odo: store.get('odo', 0), last: null, parkLL: null, spd: null, day: null, _sv: 0,
  sel: null, tab: 'trip', viewing: false, backTo: null,
  STOP: 10 * 60e3, DETAIL: 60,                                    // 详细曲线 / 时间线只留最近 60 趟（其它的留总结）
  onFix(f) {
    const now = f.ts || Date.now(); if (f.accuracy != null && f.accuracy > 40) return;
    const ll = [f.lat, f.lng]; let v = f.speed != null && isFinite(f.speed) ? f.speed * 3.6 : null, d = 0, dt = 0;
    if (this.last) { d = haversine(this.last.ll, ll); dt = (now - this.last.ts) / 1000; if (v == null && dt > 0) v = d / dt * 3.6; }
    const ok = this.last && dt > 0 && dt < 60 && v != null && v > 3 && d < 500 && d / dt < 70;
    this.last = { ll, ts: now };
    if (this.cur && now - this.cur.lastMove > this.STOP) this.finish();
    if (!this.cur && v != null && v > 8) this.begin(this.parkLL || ll, now);
    if (!this.cur) { if (v != null && v < 3) this.parkLL = ll; return; }
    const c = this.cur;
    if (ok) { c.dist += d; c.moveMs += dt * 1000; c.max = Math.max(c.max, v); this.odo += d; }
    if (v != null && v > 5) { c.lastMove = now; c.endLL = [+ll[0].toFixed(5), +ll[1].toFixed(5)]; }
    const lp = c.pts[c.pts.length - 1];
    if ((!lp || haversine(lp, ll) >= 25) && v != null && v > 3) { c.pts.push([+ll[0].toFixed(5), +ll[1].toFixed(5)]); if (c.pts.length > 3000) c.pts = c.pts.filter((p, i) => i % 2 === 0); }
    this.speeding(c, v, ll, now);
    try { this.rec(c, v, ll, now, f); } catch (e) {}
    if (now - this._sv > 15000) { this._sv = now; store.set('driveCur', c); store.set('odo', Math.round(this.odo)); }
    if (Pages.cur === 'hub' && $('sub-trip').classList.contains('on') && now - (this._rt || 0) > 5000) { this._rt = now; this.render(); }
    if (Pages.cur === 'hub') Trip.renderStats();
  },
  /* 超速：比限速快 5 km/h 以上、持续 4 秒才算一次（记下最快多少） */
  speeding(c, v, ll, now) {
    const lim = (Nav.state === 'active' && Nav.routeLimit) || SpeedLimit.cur;
    if (!lim || v == null) { this.spd = null; return; }
    if (v > lim + 5) { if (!this.spd) this.spd = { at: now, ll: [+ll[0].toFixed(5), +ll[1].toFixed(5)], lim, max: v }; else this.spd.max = Math.max(this.spd.max, v); return; }
    if (this.spd && v <= lim + 2) { const s = this.spd; this.spd = null; if (now - s.at >= 4000 && c.speeding.length < 100) c.speeding.push({ ll: s.ll, lim: s.lim, kmh: Math.round(s.max), at: s.at, dur: Math.round((now - s.at) / 1000) }); }
  },
  /* ---------------------------------------------------------------
     仪表数据：每次 GPS 更新（约 1 秒）记一次
     · 每项最低 / 平均 / 最高，还有最高 / 最低那一刻的时间、地点、车速
     · 状态：停车（熄火）/ 怠速（引擎开、车不动）/ 停着（没接 OBD 分不出）/ 市区 / 高速（> 80）
     · 急刹 / 急加速（GPS 车速一秒变很多）、大力踩油门、水温过高、电压异常、收费站
     --------------------------------------------------------------- */
  GK: ['coolant', 'iat', 'volt', 'rpm', 'spd', 'fuel', 'throttle', 'load', 'pedal'],
  rec(c, v, ll, now, f) {
    if (v == null) return;
    const t = c._t ? Math.min(5, Math.max(0, (now - c._t) / 1000)) : 0; c._t = now;
    const o = typeof Obd !== 'undefined' && Obd.fresh() ? Obd.d : null, L = [+ll[0].toFixed(4), +ll[1].toFixed(4)];
    const eng = o ? (o.rpm == null || o.rpm > 300) : (typeof Obd !== 'undefined' && Obd.st === 'idle' ? false : null);
    const st = v < 3 ? (eng === true ? 'I' : eng === false ? 'P' : 'S') : v <= 80 ? 'C' : 'H';
    c.g = c.g || {}; c.st = c.st || {}; c._pd = c._pd || {}; c.ev = c.ev || []; c.seg = c.seg || []; c.ser = c.ser || [];
    // 时间：车子还会再动才算进去（最后停车那 10 分钟不算）
    if (v > 5) { for (const k in c._pd) c.st[k] = (c.st[k] || 0) + c._pd[k]; c._pd = {}; c.st[st] = (c.st[st] || 0) + t; }
    else c._pd[st] = (c._pd[st] || 0) + t;
    // 时间线：同一个状态维持 8 秒以上才换段（红绿灯停几秒不会切成一堆小段）
    const sec = Math.round((now - c.start) / 1000), last = c.seg[c.seg.length - 1];
    if (!last) c.seg.push([0, st]);
    else if (last[1] !== st) { if (!c._cs || c._cs[1] !== st) c._cs = [sec, st]; else if (sec - c._cs[0] >= 8 && c.seg.length < 400) { c.seg.push(c._cs); c._cs = null; } }
    else c._cs = null;
    // 每项最低 / 平均 / 最高
    const gs = (k, x) => {
      if (x == null || !isFinite(x)) return; x = +x; let g = c.g[k];
      if (!g) g = c.g[k] = { n: 0, s: 0, lo: x, hi: x, lt: now, ht: now, lL: L, hL: L, lv: Math.round(v), hv: Math.round(v), ls: st, hs: st };
      g.n++; g.s += x;
      if (x < g.lo) Object.assign(g, { lo: x, lt: now, lL: L, lv: Math.round(v), ls: st });
      if (x > g.hi) Object.assign(g, { hi: x, ht: now, hL: L, hv: Math.round(v), hs: st });
    };
    gs('spd', Math.round(v));
    if (o) {
      gs('coolant', o.coolant); gs('iat', o.iat); gs('volt', o.volt); if (eng) gs('rpm', o.rpm); gs('fuel', o.fuel); gs('throttle', o.throttle); gs('load', o.load); gs('pedal', o.pedN);
      if (o.fuel != null) { if (c.f0 == null) c.f0 = o.fuel; c.f1 = o.fuel; }
      if (o.lph != null && isFinite(o.lph)) { c.L = (c.L || 0) + o.lph * t / 3600; c.Ls = (c.Ls || 0) + t; }
      const hot = +CFG.obdHotC || 105;
      if (o.coolant != null) { if (o.coolant >= hot && !c._hot) { c._hot = 1; this.ev(c, 'hot', '水温过高 ' + o.coolant + '°C' + (st === 'I' ? '（怠速中）' : ''), L, v); } else if (o.coolant < hot - 3) c._hot = 0; }
      // 大力踩油门：有踏板读数就看「踩得深 + 踩得快」（一脚算一次）；没有就退回用油门开度 ≥ 75%
      if (o.pedN != null && window.ObdX) { const n = Obd.hardN || 0; if (c._hn == null || c._hn > n) c._hn = n; if (n > c._hn) { c.hardT = (c.hardT || 0) + n - c._hn; c._hn = n; } c._pm = Math.max(c._pm || 0, Obd.pmax || 0); Obd.pmax = 0; }   // 踩得多快在 Obd.pedal() 里看（OBD 每秒来好几次，GPS 一秒才一次）
      else if (o.throttle != null) { if (o.throttle >= 75 && !c._th) { c._th = 1; c.hardT = (c.hardT || 0) + 1; } else if (o.throttle < 50) c._th = 0; }
      if (eng && o.rpm >= (+CFG.limRpm || 5700) && now - (c._rpmAt || 0) > 60000) { c._rpmAt = now; this.ev(c, 'rpm', '转速 ' + Math.round(o.rpm) + '，接近红线', L, v); }
    }
    const vs = typeof Limits !== 'undefined' ? Limits.vState : '';
    if (vs && vs !== c._vs) this.ev(c, 'volt', vs, L, v); c._vs = vs || '';
    // 急刹 / 急加速：只用准的 GPS（误差 20 米内），间隔 0.5–2.5 秒
    if (c._v != null && (f.accuracy == null || f.accuracy <= 20)) {
      const dt = (now - c._vt) / 1000;
      if (dt >= 0.5 && dt <= 2.5) {
        const a = (v - c._v) / dt;
        if (a <= -13 && now - (c._hbAt || 0) > 5000) { c._hbAt = now; c.hb = (c.hb || 0) + 1; this.ev(c, 'brake', '急刹车 ' + Math.round(c._v) + ' → ' + Math.round(v) + ' km/h', L, c._v); }
        if (a >= 9 && now - (c._haAt || 0) > 5000) { c._haAt = now; c.ha = (c.ha || 0) + 1; }
      }
    }
    c._v = v; c._vt = now;
    // 胎压 / 胎温：每 30 秒
    if (S.tires && now - (c._tpAt || 0) > 30000) {
      c._tpAt = now; c.tp = c.tp || {};
      const temp = {}; try { for (const id in Tpms.sensors) { const s = Tpms.sensors[id], w = Tpms.wheel(s); if (w && now - s.at < 3 * 3600e3) temp[w] = Math.round(s.c); } } catch (e) {}
      for (const w of ['fl', 'fr', 'rl', 'rr']) {
        const p = S.tires[w]; if (p == null) continue; const cc = temp[w] != null ? temp[w] : null; let x = c.tp[w];
        if (!x) x = c.tp[w] = { p0: p, plo: p, phi: p, c0: cc, chi: cc };
        x.p1 = p; x.plo = Math.min(x.plo, p); x.phi = Math.max(x.phi, p); if (cc != null) { x.c1 = cc; x.chi = Math.max(x.chi == null ? cc : x.chi, cc); if (x.c0 == null) x.c0 = cc; }
      }
    }
    // 曲线：每 c.serI 秒（一开始 20 秒，太多就加倍）记一点：车速、水温
    c.serI = c.serI || 20;
    if (!c.ser.length || sec - c.ser[c.ser.length - 1][0] >= c.serI) {
      c.ser.push([sec, Math.round(v), o && o.coolant != null ? Math.round(o.coolant) : null, c._pm != null ? Math.round(c._pm) : null]); c._pm = null;   // 第 4 项：这一段里踏板踩得最深的
      if (c.ser.length > 360) { c.ser = c.ser.filter((p, i) => i % 2 === 0); c.serI *= 2; }
    }
  },
  ev(c, k, txt, L, v) { c.ev = c.ev || []; if (c.ev.length < 80) c.ev.push([Date.now(), k, txt, L ? L[0] : null, L ? L[1] : null, v != null ? Math.round(v) : null]); },
  /* 经过收费站（TollCheck 判断开过了）：记进这一趟，同一个站 5 分钟内只记一次 */
  toll(z) {
    const c = this.cur; if (!c || !z) return; c.tolls = c.tolls || [];
    const now = Date.now(); if (c.tolls.some(x => x.id === z.id && now - x.t < 300000)) return;
    const far = Toll.isFar(z), p = far ? null : Toll.price(z);
    c.tolls.push({ id: z.id, n: z.name, r: z.ref || '', b: z.price != null ? z.price : null, p: p != null ? +p : null, far: far ? 1 : 0, t: now, ll: z.ll ? [+z.ll[0].toFixed(5), +z.ll[1].toFixed(5)] : null, me: Toll.chk[z.id] && Toll.chk[z.id].p != null ? 1 : 0 });
    store.set('driveCur', c);
  },
  dtc(codes) { const c = this.cur; if (!c) return; c.dtc = codes.slice(0, 10); if (codes.length) this.ev(c, 'dtc', '故障码 ' + codes.join('、'), this.last ? this.last.ll : null, null); },
  begin(ll, now) {
    try { Parked.clear(); } catch (e) {}
    this.cur = { id: 'd' + now, start: now, lastMove: now, startLL: [+ll[0].toFixed(5), +ll[1].toFixed(5)], endLL: null, dist: 0, moveMs: 0, max: 0, pts: [ll], speeding: [], g: {}, st: {}, ev: [], seg: [], ser: [], tolls: [] };
    const o = typeof Obd !== 'undefined' && Obd.fresh() ? Obd.d : null;
    this.ev(this.cur, 'start', '出发' + (o && o.volt != null ? ' · 电瓶 ' + (+o.volt).toFixed(1) + ' V' : '') + (o && o.coolant != null ? ' · 水温 ' + o.coolant + '°C' : ''), this.cur.startLL, null);
    store.set('driveCur', this.cur);
  },
  finish() {
    const c = this.cur; this.cur = null; store.set('driveCur', null); store.set('odo', Math.round(this.odo));
    if (!c || c.dist < 300) return;
    c.end = c.lastMove; c.price = FuelPrice.price();
    if (c.seg) { const e = Math.round((c.end - c.start) / 1000); c.seg = c.seg.filter(s => s[0] < e); }
    if (c.ser) { const e = Math.round((c.end - c.start) / 1000); c.ser = c.ser.filter(s => s[0] <= e + 30); }
    const useObd = c.L > 0.02 && c.Ls > c.moveMs / 1000 * 0.6;        // 六成以上时间有 OBD 油耗：用真的油耗算
    c.fuelL = useObd ? Math.round(c.L * 100) / 100 : Math.round(c.dist / 1000 / 100 * (+CFG.fuelCons || 5.5) * 100) / 100; c.fuelObd = useObd ? 1 : 0;
    c.cost = Math.round(c.fuelL * c.price * 100) / 100;
    c.ev = c.ev || []; c.ev.push([c.end, 'park', '停车', c.endLL ? c.endLL[0] : null, c.endLL ? c.endLL[1] : null, null]);
    Object.keys(c).forEach(k => { if (k[0] === '_') delete c[k]; });
    c.score = this.score(c).v;
    this.list.push(c); if (this.list.length > 400) this.list.splice(0, this.list.length - 400);
    const keep = this.list.length - this.DETAIL; this.list.forEach((x, i) => { if (i < keep) { delete x.ser; delete x.seg; } });
    this.save();
    try { Parked.set(c.endLL || c.pts[c.pts.length - 1], this.known(c.endLL)); } catch (e) {}
    this.name(c).then(() => { try { if (Parked.d && c.endName && !Parked.d.name) { Parked.d.name = c.endName; store.set('parked', Parked.d); Parked.paint(); } } catch (e) {} });
  },
  save() { store.set('drives', this.list); },
  /* 驾驶评分：100 分起，超速、急刹、急加速、大力踩油门、怠速太久扣分 */
  score(c) {
    const idle = ((c.st && c.st.I) || 0) / 60, out = [];
    const ded = (n, per, cap, why) => { const x = Math.min(cap, n * per); if (x > 0) out.push([why, -Math.round(x)]); return x; };
    let v = 100;
    v -= ded((c.speeding || []).length, 6, 36, '超速 ' + (c.speeding || []).length + ' 次');
    v -= ded(c.hb || 0, 4, 20, '急刹 ' + (c.hb || 0) + ' 次');
    v -= ded(c.ha || 0, 2, 10, '急加速 ' + (c.ha || 0) + ' 次');
    v -= ded(c.hardT || 0, 1, 8, '大力踩油门 ' + (c.hardT || 0) + ' 次');
    v -= ded(Math.max(0, idle - 5), 1, 10, '怠速 ' + Math.round(idle) + ' 分钟');
    return { v: Math.max(0, Math.round(v)), out };
  },
  tollRM(c) { return (c.tolls || []).reduce((a, x) => a + (x.p || 0), 0); },
  alerts(c) { return (c.speeding || []).length + (c.ev || []).filter(e => /hot|volt|dtc|brake|rpm/.test(e[1])).length; },
  /* 起点 / 终点名字：先看是不是住宅、公司、收藏，不是就问 OpenStreetMap */
  known(ll) {
    if (!ll) return '';
    if (CFG.home && haversine(CFG.home.ll, ll) < 250) return '住宅';
    if (CFG.work && haversine(CFG.work.ll, ll) < 250) return '公司';
    const f = (Places.favs || []).find(x => haversine(x.ll, ll) < 150); return f ? f.name : '';
  },
  async rev(ll) {
    const j = await TT.get('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=zh-CN,en&lat=' + ll[0] + '&lon=' + ll[1], 8000);
    const a = (j && j.address) || {}; return (j && j.name) || a.road || a.neighbourhood || a.suburb || a.town || a.city || '';
  },
  async name(c) {
    for (const k of ['start', 'end']) {
      const ll = c[k + 'LL']; if (!ll || c[k + 'Name']) continue;
      c[k + 'Name'] = this.known(ll);
      if (!c[k + 'Name']) try { c[k + 'Name'] = await this.rev(ll); await new Promise(r => setTimeout(r, 1100)); } catch (e) {}   // Nominatim：每秒最多一次
    }
    this.save(); if (Pages.cur === 'hub') this.render();
  },
  /* 仪表最高 / 最低发生的地方：看详情时才慢慢查名字（一秒一个），查到存起来 */
  places: store.get('dvPlaces', {}), _q: [], _qBusy: false,
  placeOf(L) {
    if (!L) return '';
    const k = L[0].toFixed(3) + ',' + L[1].toFixed(3), kn = this.known(L);
    if (kn) return kn; if (this.places[k] != null) return this.places[k];
    if (!this._q.includes(k)) this._q.push(k); this.pump(); return '';
  },
  async pump() {
    if (this._qBusy) return; this._qBusy = true;
    while (this._q.length) {
      const k = this._q.shift(), ll = k.split(',').map(Number);
      try { this.places[k] = await this.rev(ll); } catch (e) { this.places[k] = ''; }
      const ks = Object.keys(this.places); if (ks.length > 500) ks.slice(0, 100).forEach(x => delete this.places[x]);
      store.set('dvPlaces', this.places);
      if (Pages.cur === 'hub' && $('sub-trip').classList.contains('on')) this.renderDet();
      await new Promise(r => setTimeout(r, 1100));
    }
    this._qBusy = false;
  },
  label(c, k) { return c[k + 'Name'] || this.known(c[k + 'LL']) || (c[k + 'LL'] ? c[k + 'LL'][0].toFixed(3) + ', ' + c[k + 'LL'][1].toFixed(3) : '?'); },
  dayKey(t) { const d = new Date(t); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); },
  dl(k) { if (k === this.dayKey(Date.now())) return '今天'; if (k === this.dayKey(Date.now() - 864e5)) return '昨天'; const d = new Date(k + 'T12:00'); return (d.getMonth() + 1) + '月' + d.getDate() + '日 周' + '日一二三四五六'[d.getDay()]; },
  get(id) { return id && this.cur && this.cur.id === id ? this.cur : this.list.find(x => x.id === id); },
  render() {
    if (!$('dvList')) return;
    const all = this.list.slice().sort((a, b) => b.start - a.start), now = new Date(), mon = all.filter(c => new Date(c.start).getMonth() === now.getMonth() && new Date(c.start).getFullYear() === now.getFullYear());
    const sum = (a, k) => a.reduce((x, c) => x + (k === 'spd' ? c.speeding.length : k === 'toll' ? this.tollRM(c) : c[k] || 0), 0);
    $('dvSum').innerHTML = '<div><b>' + mon.length + '</b><span>本月趟数</span></div><div><b>' + (sum(mon, 'dist') / 1000).toFixed(0) + '</b><span>本月公里</span></div><div><b>RM ' + (sum(mon, 'cost') + sum(mon, 'toll')).toFixed(0) + '</b><span>本月油钱 + 过路费</span></div><div><b>' + sum(mon, 'spd') + '</b><span>本月超速次数</span></div>';
    const days = [...new Set(all.map(c => this.dayKey(c.start)))].slice(0, 30);
    if (this.day && !days.includes(this.day)) this.day = null;
    $('dvDays').innerHTML = '<button data-dvday=""' + (this.day ? '' : ' class="on"') + '>全部</button>' + days.map(k => '<button data-dvday="' + k + '"' + (this.day === k ? ' class="on"' : '') + '>' + this.dl(k) + '</button>').join('');
    const show = (this.day ? all.filter(c => this.dayKey(c.start) === this.day) : all).slice(0, 60);
    const live = this.cur && !this.day ? this.cur : null;
    if (!this.get(this.sel)) this.sel = live ? live.id : show.length ? show[0].id : null;
    const row = (c, lv) => {
      const mm = Math.round(((lv ? Date.now() : c.end) - c.start) / 60000), n = this.alerts(c);
      return '<div class="it' + (lv ? ' live' : '') + (c.id === this.sel ? ' sel' : '') + '" data-dvsel="' + c.id + '"><div class="m"><b>' + (lv ? '进行中 · ' : '') + esc(fmtClock(new Date(c.start)) + (lv ? '' : ' – ' + fmtClock(new Date(c.end)))) + ' · ' + mm + ' 分钟' + (this.day || lv ? '' : ' · ' + this.dl(this.dayKey(c.start))) + '</b>'
        + '<small>' + esc(this.label(c, 'start') + ' → ' + (lv ? '…' : this.label(c, 'end'))) + ' · ' + (c.dist / 1000).toFixed(1) + ' km</small></div>'
        + (lv ? '' : '<span class="tg' + (n ? '' : ' ok') + '">' + (n ? n + ' 个提醒' : '正常') + '</span>') + '</div>';
    };
    let h = (live ? row(live, true) : '') + (show.length ? show.map(c => row(c)).join('') : (live ? '' : '<div class="empty">还没有记录。开车时 app 开着就会自动记</div>'));
    if (Trip.hist && Trip.hist.length) h += '<details class="old"><summary>旧的手动行程（' + Trip.hist.length + ' 条）</summary>' + Trip.hist.slice().reverse().map(x => { const d = new Date(x.start), mm = Math.round(x.moveMs / 60000); return '<div class="it"><div class="m">' + esc((d.getMonth() + 1) + '月' + d.getDate() + '日 ' + fmtClock(d)) + '<small>' + (x.dist / 1000).toFixed(1) + ' 公里 · ' + Math.floor(mm / 60) + ':' + pad2(mm % 60) + ' · 最高 ' + Math.round(x.max) + ' km/h</small></div></div>'; }).join('') + '</details>';
    const op = $('dvList').querySelector('details.old'); const wasOpen = op && op.open;
    $('dvList').innerHTML = h; if (wasOpen) { const o2 = $('dvList').querySelector('details.old'); if (o2) o2.open = true; }
    this.renderDet();
  },
  /* ---------- 右边详情 ---------- */
  renderDet() {
    const box = $('dvDet'); if (!box) return;
    const c = this.get(this.sel);
    if (!c) { box.innerHTML = '<div class="empty">选左边一趟看详情</div>'; return; }
    const lv = c === this.cur, end = lv ? Date.now() : c.end, d = new Date(c.start);
    const head = '<div class="dvh"><div class="t"><b>' + esc(this.label(c, 'start') + ' → ' + (lv ? '（还在开）' : this.label(c, 'end'))) + '</b><small>' + esc(this.dl(this.dayKey(c.start)) + ' · ' + fmtClock(d) + ' – ' + (lv ? '现在' : fmtClock(new Date(c.end)))) + '</small></div>'
      + '<button class="pbtn" data-dvgo="' + c.id + '">🗺 看路线</button><button class="pbtn" data-dvshare="' + c.id + '">📤 分享</button><button class="pbtn" data-dvcsv="1">⬇ 导出</button></div>'
      + '<div class="dvseg"><button data-dvtab="trip"' + (this.tab === 'trip' ? ' class="on"' : '') + '>🗺 行程</button><button data-dvtab="data"' + (this.tab === 'data' ? ' class="on"' : '') + '>📊 仪表数据</button></div>';
    box.innerHTML = head + (this.tab === 'data' ? this.detData(c, lv, end) : this.detTrip(c, lv, end));
  },
  fuelOf(c) { if (c.fuelL != null) return c.fuelL; return c.L > 0.02 && c.Ls > c.moveMs / 1000 * 0.6 ? c.L : c.dist / 1000 / 100 * (+CFG.fuelCons || 5.5); },
  costOf(c) { return c.cost != null ? c.cost : this.fuelOf(c) * FuelPrice.price(); },
  detTrip(c, lv, end) {
    const mm = Math.round((end - c.start) / 60000), mv = Math.round(c.moveMs / 60000), avg = c.moveMs > 30000 ? Math.round(c.dist / (c.moveMs / 1000) * 3.6) : null;
    const tl = c.tolls || [], trm = this.tollRM(c), unk = tl.some(x => x.p == null), cost = this.costOf(c);
    const k = (i, b) => '<div><i>' + i + '</i><b>' + b + '</b></div>';
    let h = '<div class="dvk">' + k('行驶距离', (c.dist / 1000).toFixed(1) + ' <small>km</small>') + k('总时间 / 移动', mm + ' <small>分 / ' + mv + ' 分</small>') + k('平均 / 最高', (avg != null ? avg : '--') + ' <small>/ ' + Math.round(c.max) + ' km/h</small>')
      + k('油钱' + (c.fuelObd ? '（OBD 实测）' : '（估）'), 'RM ' + cost.toFixed(2)) + k('过路费', tl.length ? 'RM ' + trm.toFixed(2) + (unk ? ' <small>起</small>' : '') : '<small>没经过</small>') + k('这趟总花费', 'RM ' + (cost + trm).toFixed(2) + (unk ? ' <small>起</small>' : '')) + '</div>';
    h += this.mini(c);
    h += '<div class="dvbox"><h4>🛣 经过的收费站<small>点「改价」，以后都用你的价格</small></h4>' + (tl.length ? tl.map((x, i) => {
      const tag = x.far ? '<span class="tg db">长途</span>' : x.p == null ? '<span class="tg q">待填</span>' : x.me ? '<span class="tg me">你改过</span>' : '<span class="tg db">资料库</span>';
      return '<div class="dvtr"><div class="n">' + fmtClock(new Date(x.t)) + '　' + esc(x.n) + '<small>' + esc(x.r || (x.p == null && !x.far ? '没有价格资料' : '')) + '</small></div><div class="p">' + (x.p != null ? 'RM ' + x.p.toFixed(2) : '?') + tag + '</div><button class="pbtn' + (x.p == null ? ' q' : '') + '" data-dvtoll="' + c.id + ':' + i + '">' + (x.p == null ? '填价' : '改价') + '</button></div>';
    }).join('') + (tl.length > 1 ? '<div class="dvtr"><div class="n"><b>合计</b></div><div class="p">RM ' + trm.toFixed(2) + (unk ? ' + ?' : '') + '</div></div>' : '') : '<div class="dvnote">这一趟没有经过收费站' + (lv ? '（经过时会自动记）' : '') + '</div>') + '</div>';
    h += this.events(c, false);
    return h;
  },
  /* 小地图：轨迹 + 收费站 + 超速的地方（点一下 = 看路线） */
  mini(c) {
    const P = c.pts || []; if (P.length < 2) return '';
    let a = 90, b = -90, l = 200, r = -200; P.forEach(p => { a = Math.min(a, p[0]); b = Math.max(b, p[0]); l = Math.min(l, p[1]); r = Math.max(r, p[1]); });
    const W = 600, H = 200, kx = Math.cos(a * D2R), sw = Math.max((r - l) * kx, 1e-4), sh = Math.max(b - a, 1e-4), s = Math.min((W - 40) / sw, (H - 30) / sh);
    const X = p => (W - sw * s) / 2 + (p[1] - l) * kx * s, Y = p => H - ((H - sh * s) / 2 + (p[0] - a) * s);
    const step = Math.max(1, Math.floor(P.length / 400)), path = P.filter((p, i) => i % step === 0 || i === P.length - 1).map(p => X(p).toFixed(1) + ',' + Y(p).toFixed(1)).join(' ');
    let m = '<polyline points="' + path + '" fill="none" stroke="#4aa3ff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>';
    (c.speeding || []).forEach(x => { m += '<circle cx="' + X(x.ll).toFixed(1) + '" cy="' + Y(x.ll).toFixed(1) + '" r="6" fill="#ff5a5f" stroke="#fff" stroke-width="2"/>'; });
    (c.tolls || []).forEach(x => { if (x.ll) m += '<rect x="' + (X(x.ll) - 7).toFixed(1) + '" y="' + (Y(x.ll) - 7).toFixed(1) + '" width="14" height="14" rx="3" fill="#f2c94c" stroke="#fff" stroke-width="2"/>'; });
    m += '<circle cx="' + X(P[0]).toFixed(1) + '" cy="' + Y(P[0]).toFixed(1) + '" r="7" fill="#34d399" stroke="#fff" stroke-width="2"/>';
    if (c !== this.cur) m += '<circle cx="' + X(P[P.length - 1]).toFixed(1) + '" cy="' + Y(P[P.length - 1]).toFixed(1) + '" r="7" fill="#ff5a5f" stroke="#fff" stroke-width="2"/>';
    return '<div class="dvbox" style="padding:.6vh"><svg class="dvmap" data-dvgo="' + c.id + '" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet">' + m + '</svg><div class="dvlg" style="margin:.5vh .6vh 0"><span><u style="background:#34d399;border-radius:50%"></u>起点</span><span><u style="background:#ff5a5f;border-radius:50%"></u>终点 / 超速</span><span><u style="background:#f2c94c"></u>收费站</span><span style="margin-left:auto">点地图看完整路线</span></div></div>';
  },
  events(c, all) {
    const E = (c.ev || []).map(e => ({ t: e[0], k: e[1], s: e[2] }));
    (c.speeding || []).forEach(x => E.push({ t: x.at, k: 'spd', s: '超速 ' + x.kmh + ' / ' + x.lim + (x.dur ? ' · ' + x.dur + ' 秒' : '') }));
    (c.tolls || []).forEach(x => E.push({ t: x.t, k: 'toll', s: '过收费站 ' + x.n + (x.p != null ? ' · RM ' + x.p.toFixed(2) : '') }));
    const IC = { start: '🔑', park: '🅿', hot: '🌡', volt: '🔋', dtc: '🔧', brake: '🛑', rpm: '⚙', spd: '🚨', toll: '💳' };
    const shown = E.filter(e => all || e.k !== 'toll').sort((a, b) => a.t - b.t);
    let h = shown.map(e => '<div class="dvev' + (/hot|volt|dtc|brake|rpm|spd/.test(e.k) ? ' bad' : '') + '"><em>' + fmtClock(new Date(e.t)) + '</em><span>' + (IC[e.k] || '•') + ' ' + esc(e.s) + '</span></div>').join('');
    if (all) h += '<div class="dvev"><em>—</em><span>' + (c.dtc ? (c.dtc.length ? '🔧 故障码：' + esc(c.dtc.join('、')) : '故障码：无 ✓') : '故障码：这趟没读（设置 → OBD → 读故障码）') + '</span></div>';
    return '<div class="dvbox"><h4>' + (all ? '这一趟发生的事' : '这一趟') + '</h4>' + (h || '<div class="dvnote">没有特别的事</div>') + (all ? '' : '<div class="dvnote">想看水温、电压、胎压 → 切到「📊 仪表数据」</div>') + '</div>';
  },
  detData(c, lv, end) {
    const g = c.g || {}, hasObd = !!(g.coolant || g.volt || g.rpm), sc = this.score(c), fuel = this.fuelOf(c), km = c.dist / 1000;
    const k = (i, b, cl) => '<div><i>' + i + '</i><b' + (cl ? ' class="' + cl + '"' : '') + '>' + b + '</b></div>';
    let h = '<div class="dvk">' + k('驾驶评分', sc.v + ' <small>/ 100</small>', sc.v >= 85 ? 'good' : sc.v < 60 ? 'hi' : '') + k('用油' + (c.fuelObd || (lv && c.L) ? '（OBD）' : '（估）'), fuel.toFixed(2) + ' <small>L</small>') + k('平均油耗', km > 0.5 ? (fuel / km * 100).toFixed(1) + ' <small>L/100km</small>' : '--') + '</div>';
    if (sc.out.length) h += '<div class="dvnote" style="margin:-.6vh 0 1.2vh">评分扣分：' + sc.out.map(x => esc(x[0]) + ' ' + x[1]).join('，') + '</div>';
    // 状态时间线
    const tot = Math.max(1, Math.round((end - c.start) / 1000)), seg = c.seg || [], NM = { P: '停车', S: '停着', I: '怠速', C: '市区', H: '高速' };
    if (seg.length) {
      const bars = seg.map((s, i) => { const e = i + 1 < seg.length ? seg[i + 1][0] : tot; return '<span class="st-' + s[1] + '" style="width:' + Math.max(0, (e - s[0]) / tot * 100).toFixed(2) + '%" title="' + NM[s[1]] + '"></span>'; }).join('');
      const st = c.st || {}, mins = ['P', 'S', 'I', 'C', 'H'].filter(x => st[x] > 30).map(x => NM[x] + ' ' + Math.round(st[x] / 60) + ' 分').join(' · ');
      h += '<div class="dvbox"><h4>状态时间线<small>GPS 车速判断' + (mins ? ' · ' + mins : '') + '</small></h4><div class="dvbar">' + bars + '</div>' + this.chart(c, tot)
        + '<div class="dvlg">' + ['P', 'S', 'I', 'C', 'H'].filter(x => seg.some(s => s[1] === x)).map(x => '<span><u class="st-' + x + '"></u>' + NM[x] + (x === 'I' ? '（引擎开、车不动）' : x === 'H' ? ' >80' : x === 'S' ? '（没接 OBD，分不出熄火）' : '') + '</span>').join('') + '<span style="margin-left:auto"><u style="background:#4aa3ff;height:.4vh"></u>车速</span>' + (c.ser && c.ser.some(p => p[2] != null) ? '<span><u style="background:#ff5a5f;height:.4vh"></u>水温</span>' : '') + '</div></div>';
    } else h += '<div class="dvbox"><div class="dvnote">这一趟是旧记录（或太久以前），没有时间线和曲线，只有总结</div></div>';
    // 仪表表格
    const hot = +CFG.obdHotC || 105, R = [
      ['coolant', '🌡 水温', '°C', 0, x => x >= hot], ['iat', '💨 进气温度', '°C', 0, x => x >= (+CFG.limIat || 60)], ['volt', '🔋 电压', ' V', 1, null, x => x < 11.5],
      ['rpm', '⚙ 转速', '', 0, x => x >= (+CFG.limRpm || 5700)], ['spd', '🚗 车速 (GPS)', ' km/h', 0, x => c.speeding && c.speeding.length && x >= Math.min(...c.speeding.map(s => s.kmh))],
      ['fuel', '⛽ 油量', '%', 0], ['pedal', '🦶 油门踏板', '%', 0], ['throttle', '🦶 油门开度', '%', 0], ['load', '🔧 引擎负荷', '%', 0]];
    const NMs = { P: '熄火', S: '停着', I: '怠速', C: '', H: '' }, at = (t, L, v, s) => fmtClock(new Date(t)) + ' · ' + (v < 3 ? '车速 0' + (NMs[s] ? ' · ' + NMs[s] : '') : '车速 ' + v + ' km/h') + (L ? '<small>📍 ' + esc(this.placeOf(L) || L[0].toFixed(3) + ', ' + L[1].toFixed(3)) + '</small>' : '');
    const f = (x, dg) => dg ? (+x).toFixed(dg) : Math.round(x).toLocaleString();
    const rows = R.filter(r => g[r[0]]).map(([key, n, u, dg, bad, badLo]) => {
      const x = g[key], avg = x.s / x.n;
      if (key === 'fuel') return '<tr><td class="n">' + n + '</td><td>' + f(x.lo, 0) + u + '</td><td>—</td><td>' + f(x.hi, 0) + u + '</td><td>' + (c.f0 != null && c.f1 != null ? '开始 ' + Math.round(c.f0) + '% → 现在 ' + Math.round(c.f1) + '%' : '') + '</td></tr>';
      return '<tr><td class="n">' + n + '</td><td' + (badLo && badLo(x.lo) ? ' class="hi"' : '') + '>' + f(x.lo, dg) + u + (key === 'volt' && x.lv < 3 ? '<small>发动 / 停车时</small>' : '') + '</td><td>' + f(avg, dg) + u + '</td><td' + (bad && bad(x.hi) ? ' class="hi"' : '') + '>' + f(x.hi, dg) + u + '</td><td>' + at(x.ht, x.hL, x.hv, x.hs) + '</td></tr>';
    }).join('');
    h += '<div class="dvbox"><h4>仪表数据<small>最低 · 平均 · 最高，最高那一刻在哪里</small></h4>' + (rows ? '<table class="dvg"><tr><th>项目</th><th>最低</th><th>平均</th><th>最高</th><th>最高时</th></tr>' + rows + '</table>' : '<div class="dvnote">旧记录只有：最高 ' + Math.round(c.max) + ' km/h</div>')
      + (hasObd ? '' : '<div class="dvnote">这一趟没有 OBD 资料，只有 GPS 车速。接上 OBD 插头（设置 → OBD）就会记水温、电压、转速、油耗。</div>')
      + '<div class="dvnote">「油温」：一般 OBD 不提供机油温度，所以这里用水温（引擎温度）看引擎热不热。</div></div>';
    // 胎压
    const tp = c.tp, TN = { fl: '左前', fr: '右前', rl: '左后', rr: '右后' }, low = +CFG.tireLow || 30;
    if (tp && Object.keys(tp).length) h += '<div class="dvbox"><h4>🛞 胎压 / 胎温<small>开始 → ' + (lv ? '现在' : '结束') + '（最高）</small></h4><div class="dvty">' + ['fl', 'fr', 'rl', 'rr'].filter(w => tp[w]).map(w => { const x = tp[w]; return '<div' + (x.plo < low ? ' class="hi"' : '') + '>' + TN[w] + ' ' + Math.round(x.p0) + ' → ' + Math.round(x.p1) + ' psi' + (x.c0 != null ? ' · ' + x.c0 + ' → ' + x.c1 + '°C（' + x.chi + '）' : '') + (x.plo < low ? ' ⚠ 偏低' : '') + '</div>'; }).join('') + '</div></div>';
    h += this.events(c, true);
    return h;
  },
  /* 车速（蓝）+ 水温（红虚线）+ 油门踏板（绿，每段踩得最深的）曲线 */
  chart(c, tot) {
    const s = c.ser || []; if (s.length < 2) return '';
    const W = 600, H = 60, vm = Math.max(60, ...s.map(p => p[1])), X = t => (t / tot * W).toFixed(1);
    const sp = s.map(p => X(p[0]) + ',' + (H - 2 - p[1] / vm * (H - 6)).toFixed(1)).join(' ');
    const ps = s.filter(p => p[3] != null), pl = ps.length > 1 ? '<polyline fill="none" stroke="#3ddc84" stroke-width="1.4" points="' + ps.map(p => X(p[0]) + ',' + (H - 2 - Math.max(0, Math.min(100, p[3])) / 100 * (H - 6)).toFixed(1)).join(' ') + '"/>' : '';   // 绿：油门踏板（这一段里踩得最深的）
    const cs = s.filter(p => p[2] != null), cl = cs.length > 1 ? '<polyline fill="none" stroke="#ff5a5f" stroke-width="1.6" stroke-dasharray="4 3" points="' + cs.map(p => X(p[0]) + ',' + (H - 2 - Math.max(0, Math.min(1, (p[2] - 30) / 90)) * (H - 6)).toFixed(1)).join(' ') + '"/>' : '';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" style="display:block;width:100%;height:6vh;margin-bottom:.4vh"><polyline fill="none" stroke="#4aa3ff" stroke-width="2" points="' + sp + '"/>' + cl + pl + '</svg>';
  },
  /* ---------- 看路线 / 返回 ---------- */
  view(id) {
    const c = this.get(id); if (!c || !c.pts.length) { toast('这一趟还没有轨迹'); return; }
    this.backTo = { sel: this.sel, tab: this.tab, day: this.day, top: $('dvDet') ? $('dvDet').scrollTop : 0, ltop: $('dvList') ? $('dvList').scrollTop : 0 };
    Trip.showing = false; Pages.go('map'); this.viewing = true; document.body.classList.add('dvview');
    setTimeout(() => {
      MapView.setTrail(c.pts); MapView.fit(c.pts, 90);
      const P = c.speeding.map(s => ({ ll: s.ll, label: s.kmh + ' km/h' }));
      MapView.setPois(P, ICONS.warn, i => { const s = c.speeding[i]; if (s) toast('超速：' + s.kmh + ' km/h（限速 ' + s.lim + '）· ' + fmtClock(new Date(s.at)), 3500); });
      toast((this.label(c, 'start') + ' → ' + (c.end ? this.label(c, 'end') : '…')) + (c.speeding.length ? ' · 橙色标记 = 超速的地方' : ''), 3500);
    }, 400);
  },
  back() {
    const b = this.backTo; Pages.go('hub', 'trip');
    if (b) { this.sel = b.sel; this.tab = b.tab; this.day = b.day; this.render(); setTimeout(() => { if ($('dvDet')) $('dvDet').scrollTop = b.top || 0; if ($('dvList')) $('dvList').scrollTop = b.ltop || 0; }, 40); }
    this.backTo = null;
  },
  /* ---------- 分享 / 导出 ---------- */
  text(c) {
    const lv = c === this.cur, end = lv ? Date.now() : c.end, g = c.g || {}, trm = this.tollRM(c), cost = this.costOf(c);
    const L = ['Bezza Dash 行车记录', this.dl(this.dayKey(c.start)) + ' ' + fmtClock(new Date(c.start)) + ' – ' + (lv ? '现在' : fmtClock(new Date(c.end))), this.label(c, 'start') + ' → ' + (lv ? '…' : this.label(c, 'end')),
      (c.dist / 1000).toFixed(1) + ' 公里 · ' + Math.round((end - c.start) / 60000) + ' 分钟 · 最高 ' + Math.round(c.max) + ' km/h',
      '油钱 RM ' + cost.toFixed(2) + (trm ? ' · 过路费 RM ' + trm.toFixed(2) : '') + ' · 总共 RM ' + (cost + trm).toFixed(2), '驾驶评分 ' + this.score(c).v];
    const add = (k, n, u, dg) => { const x = g[k]; if (x) L.push(n + ' 最低 ' + (+x.lo).toFixed(dg) + u + ' · 平均 ' + (x.s / x.n).toFixed(dg) + u + ' · 最高 ' + (+x.hi).toFixed(dg) + u + '（' + fmtClock(new Date(x.ht)) + '）'); };
    add('coolant', '水温', '°C', 0); add('volt', '电压', 'V', 1); add('rpm', '转速', '', 0); add('iat', '进气温度', '°C', 0);
    (c.tolls || []).forEach(x => L.push('收费站 ' + x.n + (x.p != null ? ' RM ' + x.p.toFixed(2) : ' ?')));
    (c.speeding || []).forEach(x => L.push('超速 ' + x.kmh + '/' + x.lim + ' ' + fmtClock(new Date(x.at))));
    return L.join('\n');
  },
  share(id) {
    const c = this.get(id); if (!c) return; const b = BRIDGE(), t = this.text(c);
    if (b && b.shareText) { try { b.shareText('Bezza Dash 行车记录', t); return; } catch (e) {} }
    try { navigator.clipboard.writeText(t); toast('已复制', 2000); } catch (e) { toast('这里不能分享'); }
  },
  csv() {
    const q = x => { x = x == null ? '' : String(x); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    const G = (c, k, w, dg) => { const x = (c.g || {})[k]; if (!x) return ''; const v = w === 'avg' ? x.s / x.n : x[w]; return dg != null ? (+v).toFixed(dg) : Math.round(v); };
    const head = ['日期', '开始', '结束', '起点', '终点', '公里', '分钟', '移动分钟', '平均km/h', '最高km/h', '用油L', '油钱RM', '过路费RM', '收费站', '超速次数', '急刹', '驾驶评分', '水温最低', '水温平均', '水温最高', '电压最低', '电压最高', '转速最高', '进气温度最高', '怠速分钟'];
    const rows = this.list.slice().sort((a, b) => a.start - b.start).map(c => [this.dayKey(c.start), fmtClock(new Date(c.start)), fmtClock(new Date(c.end)), this.label(c, 'start'), this.label(c, 'end'), (c.dist / 1000).toFixed(1), Math.round((c.end - c.start) / 60000), Math.round(c.moveMs / 60000),
      c.moveMs > 30000 ? Math.round(c.dist / (c.moveMs / 1000) * 3.6) : '', Math.round(c.max), this.fuelOf(c).toFixed(2), this.costOf(c).toFixed(2), this.tollRM(c).toFixed(2), (c.tolls || []).map(x => x.n).join(' / '), (c.speeding || []).length, c.hb || 0, this.score(c).v,
      G(c, 'coolant', 'lo'), G(c, 'coolant', 'avg'), G(c, 'coolant', 'hi'), G(c, 'volt', 'lo', 1), G(c, 'volt', 'hi', 1), G(c, 'rpm', 'hi'), G(c, 'iat', 'hi'), c.st && c.st.I ? Math.round(c.st.I / 60) : ''].map(q).join(','));
    const txt = '﻿' + head.join(',') + '\n' + rows.join('\n'), b = BRIDGE();
    if (!this.list.length) { toast('还没有记录可以导出'); return; }
    if (b && b.saveText) { try { const r = b.saveText('BezzaDash-行车记录-' + this.dayKey(Date.now()) + '.csv', 'text/csv', txt); toast(/^错误/.test(r) ? r : '已存到 ' + r + '（' + this.list.length + ' 趟）', 4000); return; } catch (e) {} }
    if (b && b.shareText) { try { b.shareText('Bezza Dash 行车记录.csv', txt); return; } catch (e) {} }
    try { navigator.clipboard.writeText(txt); toast('已复制 CSV', 2000); } catch (e) { toast('这里不能导出'); }
  }
};
if (Drives.cur && Date.now() - Drives.cur.lastMove > Drives.STOP) Drives.finish();   // app 关着的时候停了车
GPS.onFix(f => { try { Drives.onFix(f); } catch (e) {} });
document.addEventListener('click', e => {
  const g = e.target.closest('[data-dvgo]'); if (g) { Drives.view(g.dataset.dvgo); return; }
  const tl = e.target.closest('[data-dvtoll]'); if (tl) { const [id, i] = tl.dataset.dvtoll.split(':'); TollEd.open(id, +i); return; }
  const sh = e.target.closest('[data-dvshare]'); if (sh) { Drives.share(sh.dataset.dvshare); return; }
  if (e.target.closest('[data-dvcsv]')) { Drives.csv(); return; }
  const tb = e.target.closest('[data-dvtab]'); if (tb) { Drives.tab = tb.dataset.dvtab; Drives.renderDet(); return; }
  const s = e.target.closest('[data-dvsel]'); if (s) { Drives.sel = s.dataset.dvsel; Drives.render(); return; }
  const d = e.target.closest('[data-dvday]'); if (d) { Drives.day = d.dataset.dvday || null; Drives.sel = null; Drives.render(); }
});
document.querySelector('#hubSide [data-sub="trip"]').addEventListener('click', () => { Drives.tab = 'trip'; Drives.sel = null; setTimeout(() => Drives.render(), 50); });   // 进来默认「行程」、最新一趟
$('dvBack').addEventListener('click', () => Drives.back());
/* 平板返回键：正在看某趟的路线 → 回到行程页（同一趟、同一个分页） */
window.onHwBack = () => { if (Lyrics.tapOn()) { Lyrics.endTap(); return true; } if (Lyrics.fullOn()) { Lyrics.closeFull(true); return true; } if (Pages.cur === 'map' && Drives.viewing) { Drives.back(); return true; } return false; };
