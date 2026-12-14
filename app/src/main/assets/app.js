/* =====================================================================
   Bezza Dash v4
   ---------------------------------------------------------------------
   对外接口（ESP32 / Android 桥接）
   · window.setData(obj)       ESP32 状态数据（见下方 S）
   · window.setMedia({title,artist,playing,position,duration})  正在播放
   · window.setLight(lux)      光线传感器读数（可选，用于自动日夜）
   · window.Android.*          APK 注入的桥接（没有也能运行，会自动降级）
        openApp(pkg) setVolume(0-100) getVolume() mediaCommand("play"|"pause"|"next"|"prev")
        speak(text)（可选） keepScreenOn(bool)（可选）
   · ESP32 协议扩展：连接后若设置了配对密钥，先发 {"auth":"<密钥>"}；
     看守模式指令 {"cmd":"sentry","on":true}；
     ESP32 → app 可带 "sentry":{"armed":true,"pir":false,"vib":false,"log":[{"t":"23:10","type":"vib"}]}
   ===================================================================== */
'use strict';
const VERSION = 'v4.2';
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad2 = n => String(n).padStart(2, '0');

/* ---------- 本地存储（失败也不影响运行） ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('bezzaDash.v4.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('bezzaDash.v4.' + k, JSON.stringify(v)); } catch (e) {} }
};
/* 错误记录：网页出错自动记下来（最多 50 条，同样的错误合并计数），设置 → 系统 → 错误记录 看 */
var ErrLog = {
  _l: null,
  list() { if (!this._l) this._l = store.get('errLog', []); return this._l; },
  add(m) {
    m = String(m || '').slice(0, 300); if (!m) return;
    try { if (window.NavLog && NavLog.cur) NavLog.add('err', m); } catch (e) {}   // 导航中出错也记进行车记录
    const L = this.list(), top = L[0];
    if (top && top.m === m) { top.n = (top.n || 1) + 1; top.t = Date.now(); } else { L.unshift({ t: Date.now(), m, n: 1 }); if (L.length > 50) L.length = 50; }
    clearTimeout(this._s); this._s = setTimeout(() => store.set('errLog', L), 1500);
  },
  clear() { this._l = []; store.set('errLog', []); }
};
addEventListener('error', e => { try { if (e && e.message) ErrLog.add(e.message + (e.filename ? ' @' + String(e.filename).split('/').pop() + ':' + e.lineno : '')); } catch (_) {} });
addEventListener('unhandledrejection', e => { try { const r = e && e.reason; ErrLog.add('Promise：' + (r && (r.message || r) || '?')); } catch (_) {} });

/* ---------- 设置 ---------- */
/* 你自己的修改版 YT Music / CoMaps 包名（官方版不允许被嵌入） */
const YTM_PKG = 'anddea.youtube.music', COMAPS_PKG = 'app.comaps';
const DEFAULT_APPS = [
  { name: 'YT Music', pkg: YTM_PKG, color: '#e53935', embed: true },
  { name: 'CoMaps', pkg: COMAPS_PKG, color: '#2e7d32', embed: true },
  { name: 'Waze', pkg: 'com.waze', color: '#2aa7d6' },
  { name: 'Spotify', pkg: 'com.spotify.music', color: '#1db954' },
  { name: 'Google 地图', pkg: 'com.google.android.apps.maps', color: '#4285f4' }
];
/* 默认嵌入到左侧的包名（改过的 APK 如果换了包名，到 设置 → 快捷应用 里改包名、打开「嵌入」即可） */
const EMBED_DEFAULT_PKGS = [YTM_PKG, COMAPS_PKG];
const APP_PRESETS = [
  { name: 'YouTube', pkg: 'com.google.android.youtube', color: '#e53935' },
  { name: 'YT Music', pkg: YTM_PKG, color: '#e53935', embed: true },
  { name: 'Spotify', pkg: 'com.spotify.music', color: '#1db954' },
  { name: 'Waze', pkg: 'com.waze', color: '#2aa7d6' },
  { name: 'Google 地图', pkg: 'com.google.android.apps.maps', color: '#4285f4' },
  { name: 'CoMaps', pkg: COMAPS_PKG, color: '#2e7d32', embed: true },
  { name: '电话', pkg: 'com.google.android.dialer', color: '#34a853' }
];
const DEFAULTS = {
  wsUrl: 'ws://192.168.4.1/ws', token: '', demo: true, boot: true, uiLang: 'zh', bootBrand: 'BEZZA', bootBrandCustom: '',
  theme: 'time', dayStart: '06:30', nightStart: '19:00', bodyColor: '#c9ced6', keepAwake: true,
  spdScale: 100, followDrive: true, autoZoom: true, mapFps: 'auto', showFps: false, aiGlow: true, mapProvider: 'osm', customTiles: '', mapBase: 'ofm', poiDense: 'more', poiDrive: true, bootStyle: 'line', heatSave: true, heatRes: true, heatAt: '35', heatAtC: 35, heatBack: 'auto', heatBackC: 32, heatThermal: true, fuelAuto: true, limRpm: 5700, limIat: 60, limFuel: 15, tireHigh: 42, limTireT: 75, limSpeed: 0, vRunLo: 12.4, vHi: 15.2, vOff: 12.0, vCrank: 9.6, tileCache: true, tileCacheMb: '500', depOn: true, depList: [], findGweb: true, findFsq: true, findTt: true, findOsm: true, country: 'my', countryAt: 0, keysAt: 0, cnDict: true, cnAI: true, msgCards: true, msgGroups: false, msgVoice: true, msgQuick: '', mapEngine: 'gl', carPuck: 'red', map3D: false, navTilt: true, tomtomKey: '', traffic: null, avoidToll: false, headingUp: true, voice: false, navSplit: true, geminiKey: '', groqKey: '', ghKey: '', voiceFollow: true, shareTo: '', wazeKey: '', wazeOn: true, arrivePhoto: true, arrivePhotoM: 300, showTolls: true, showHw: true, parkNotify: true, clock12: false, speedVol: true, speedVolAmt: 2, fatigueH: 3, morningCard: true, morningVoice: true, habitSuggest: true, chatPlaces: true,
  googleKey: '', googleCap: '150', fsqKey: '', hereKey: '', hereCap: '100', hereCapM: '2500', hereSuggest: false,
  tbAutoNext: false, carBtOn: false, carBtAddr: '', carBtName: '', obdOn: false, obdAddr: '', obdName: '', obdSpeed: true, obdShowCar: true, obdWarnHot: true, obdHotC: '105', obdWarnCharge: true, tpmsOn: false, tpmsMap: {}, tireLow: '30',
  fuelType: 'ron95', fuelPrice: null, fuelCons: 5.5, tankL: 36, oilEveryKm: 10000, oilEveryMon: 6, oilDate: '', roadTax: '', insurance: '', showFuel: true, showInc: true, backGuard: true, lyrMode: '', lyrAuto: true, showLimit: true, overBeep: false, camAlert: true, camSound: true, doorBeep: true, turnChime: true, arriveChime: true, duckMusic: true, mapillaryToken: '', nightDim: true, dimLevel: 40, brightMode: 'auto', manualBright: 60, driveLock: true,
  warnVolt: 11.8, warnTemp: 45,
  fuelWarn1: 100, fuelWarn2: 50, license: '',
  camUrl: '', camAuto: true, embedShare: 50, musicPkg: YTM_PKG,
  relayOn: true, relayServer: 'https://ntfy.sh', relayTopic: '',
  apps: DEFAULT_APPS, home: null, work: null
};
const CFG = Object.assign({}, DEFAULTS, store.get('settings', {}));
if (!Array.isArray(CFG.apps) || !CFG.apps.length) CFG.apps = DEFAULT_APPS.slice();
const saveCfg = () => store.set('settings', CFG);
/* 设置迁移：旧版本存过的值在这里改掉（只改 DEFAULTS 对已保存的设置不起作用） */
const CFG_VER = 7;
if ((CFG.cfgVer || 0) < 2) {
  // v2：CARTO 瓦片现在要 API 密钥（满屏 "API KEY REQUIRED"），改成 OpenStreetMap；自定义地址里填的 CARTO 也一起清掉
  if (CFG.mapProvider === 'carto' || !CFG.mapProvider) CFG.mapProvider = 'osm';
  if (CFG.mapProvider === 'custom' && /cartocdn\.com/i.test(CFG.customTiles || '')) { CFG.mapProvider = 'osm'; CFG.customTiles = ''; }
}
if ((CFG.cfgVer || 0) < 3) {
  // v3：YT Music / CoMaps 默认用嵌入方式打开
  CFG.apps.forEach(a => { if (a.embed === undefined && EMBED_DEFAULT_PKGS.includes(a.pkg)) a.embed = true; });
}
if ((CFG.cfgVer || 0) < 4) {
  // v4：官方 YT Music 换成修改版（官方版不能嵌入、也连不上音乐卡）；确保 CoMaps 在快捷应用里，两者都用嵌入方式打开
  const OFFICIAL = 'com.google.android.apps.youtube.music';
  CFG.apps.forEach(a => { if (a.pkg === OFFICIAL) { a.pkg = YTM_PKG; a.name = 'YT Music'; a.icon = ''; } });
  const seen = new Set(); CFG.apps = CFG.apps.filter(a => !seen.has(a.pkg) && seen.add(a.pkg));
  if (!CFG.apps.some(a => a.pkg === YTM_PKG)) CFG.apps.unshift({ name: 'YT Music', pkg: YTM_PKG, color: '#e53935' });
  if (!CFG.apps.some(a => a.pkg === COMAPS_PKG)) CFG.apps.splice(1, 0, { name: 'CoMaps', pkg: COMAPS_PKG, color: '#2e7d32' });
  CFG.apps.forEach(a => { if (EMBED_DEFAULT_PKGS.includes(a.pkg)) a.embed = true; });
  if (!CFG.musicPkg || CFG.musicPkg === OFFICIAL) CFG.musicPkg = YTM_PKG;
}
/* 手机→平板转发用的 ntfy 频道名：随机生成，相当于密码（别人猜不到就发不进来） */
function newRelayTopic() {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789', r = new Uint8Array(12);
  try { crypto.getRandomValues(r); } catch (e) { for (let i = 0; i < 12; i++) r[i] = Math.random() * 256; }
  let t = ''; for (let i = 0; i < 12; i++) { t += a[r[i] % a.length]; if (i === 3 || i === 7) t += '-'; }
  return 'bezza-' + t;
}
if (!CFG.relayTopic) CFG.relayTopic = newRelayTopic();
if ((CFG.cfgVer || 0) < 6) {
  // v6：日夜模式改成 白天 / 夜间 / 跟随系统 / 自定义时间；原来的「自动」= 按时间，保留已设的时间
  if (!['light', 'dark', 'system', 'time'].includes(CFG.theme)) CFG.theme = 'time';
  delete CFG.autoBy;
}
if ((CFG.cfgVer || 0) < 7) {
  // v7：音乐 app / CoMaps 的「嵌入」设定被关掉过的，重新打开
  CFG.apps.forEach(a => { if (EMBED_DEFAULT_PKGS.includes(a.pkg) || a.pkg === (CFG.musicPkg || YTM_PKG)) a.embed = true; });
}
if ((CFG.cfgVer || 0) !== CFG_VER) { CFG.cfgVer = CFG_VER; saveCfg(); }

/* ---------- 车辆状态（null = 暂无数据，界面灰显） ---------- */
const S = {
  doors: { fl: null, fr: null, rl: null, rr: null, trunk: null },
  locked: null, temp: null, hum: null, volt: null, speed: null, gear: null, trip: null, lights: null, fan: null, tires: null,
  sentry: { armed: null, pir: null, vib: null, log: [] }
};
const DOOR_NAME = { fl: '左前门', fr: '右前门', rl: '左后门', rr: '右后门', trunk: '尾箱' };
const ESP = { connected: false, lastMsg: 0 };            // ESP32 连接状态
const MEDIA = { title: '', artist: '', playing: false, position: 0, duration: 0, has: false };
const BRIDGE = () => (window.Android && typeof window.Android === 'object') ? window.Android : null;

/* ---------- toast ---------- */
let _tt;
/* 底部提醒：字大、按字数决定显示多久（最少 4 秒、最多 10 秒），点一下就关；警告类有颜色边框和图标 */
function toast(m, ms, kind) {
  const t = $('toast'); m = String(m == null ? '' : m);
  const warn = kind === 'warn' || /^⚠|过热|太热|警告|报警|水温|电压|电瓶|胎压|测速|发电机|充电|超速|油不多/.test(m);
  t.classList.toggle('warn', warn);
  t.textContent = (warn && !/^⚠/.test(m) ? '⚠ ' : '') + m;
  t.classList.add('show');
  const auto = Math.min(10000, 4000 + Math.max(0, [...m].length - 12) * 110);
  clearTimeout(_tt); _tt = setTimeout(() => t.classList.remove('show'), Math.max(ms || 0, ms && ms < 1600 ? ms : auto));   // 很短的（例如每秒更新的倒数）照原来的时间
}

/* 大警告卡（测速照相、仪表报警）：画面上方中间，大字，几秒后自己关，点一下也能关 */
var Alert = {
  show(o) {
    let el = $('alertBox');
    if (!el) { el = document.createElement('div'); el.id = 'alertBox'; el.className = 'glass'; el.innerHTML = '<i></i><div><b></b><span></span></div>'; document.body.appendChild(el); el.addEventListener('click', () => this.hide()); }
    el.className = 'glass show ' + (o.kind || 'warn');
    el.querySelector('i').innerHTML = o.emoji ? '' : o.icon ? '<svg viewBox="0 0 24 24">' + o.icon + '</svg>' : '⚠';
    if (o.emoji) el.querySelector('i').textContent = o.emoji; el.querySelector('i').classList.toggle('emo', !!o.emoji);
    if (el.querySelector('i').classList.toggle('evb', !!(o.evi && window.EventIcons && EventIcons.has(o.evi)))) { el.querySelector('i').classList.remove('emo'); el.querySelector('i').innerHTML = EventIcons.html(o.evi); }   // 自己画的事件图标
    el.querySelector('b').textContent = o.title || ''; el.querySelector('span').textContent = o.sub || '';
    clearTimeout(this.t); this.t = setTimeout(() => this.hide(), o.ms || 8000);
  },
  hide() { const el = $('alertBox'); if (el) el.classList.remove('show'); clearTimeout(this.t); }
};

$('toast').addEventListener('click', () => { $('toast').classList.remove('show'); clearTimeout(_tt); });

/* ---------- 图标 ---------- */
const ICONS = {
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7-2.6"/>',
  lights: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
  fan: '<circle cx="12" cy="12" r="1.6"/><path d="M12 10.4C12 6 14 3 17 4s1 5-5 6.4zM13.6 12c4.4 0 7.4 2 6.4 5s-5 1-6.4-5zM12 13.6C12 18 10 21 7 20s-1-5 5-6.4zM10.4 12C6 12 3 10 4 7s5-1 6.4 5z"/>',
  trunk: '<path d="M3 15l2-6h14l2 6v4H3z"/><path d="M7 9V6h10v3"/>',
  beep: '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a9 9 0 0 1 0 12"/>',
  map: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  car: '<path d="M5 17v2M19 17v2M3 13l2-6h14l2 6v4H3z"/><circle cx="7.5" cy="14" r="1"/><circle cx="16.5" cy="14" r="1"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  home: '<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
  work: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"/>',
  speaker: '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a9 9 0 0 1 0 12"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  play2: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
  mute: '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M16 9l5 6M21 9l-5 6"/>',
  minus: '<path d="M6 12h12"/>', plus: '<path d="M12 6v12M6 12h12"/>',
  'chev-left': '<path d="M15 5l-7 7 7 7"/>', 'chev-right': '<path d="M9 5l7 7-7 7"/>',
  target: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  trip: '<path d="M5 19c0-6 14-2 14-12"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="6" r="2"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  camera: '<path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
  music: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  warn: '<path d="M12 3L2 20h20L12 3z"/><path d="M12 10v4M12 17.5v.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  more: '<circle cx="5.5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  toll: '<path d="M3 20V9h18v11M3 9l2-4h14l2 4M8 20v-6h8v6"/><path d="M12 9v3"/>',
  police: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9.5 12l2 2 3.5-4"/>',
  pothole: '<ellipse cx="12" cy="15" rx="8" ry="3.5"/><path d="M8 14.5c1-1.5 2.5-1 4-1.8 1.4-.7 2.6.2 4 .8M5 9l2 2M19 9l-2 2M12 5v3"/>',
  jamico: '<path d="M4 15l1.5-4h7l1.5 4v3H4zM14 13l1.2-3h5.3l1.5 3v3h-4"/><circle cx="6.5" cy="16" r=".8"/><circle cx="11.5" cy="16" r=".8"/>',
  bump: '<path d="M2 17h5c2-5 8-5 10 0h5"/><path d="M8 13l1-1M12 11.5V10M16 13l-1-1"/>',
  dside: '<rect x="4" y="5" width="9" height="15" rx="1"/><path d="M7 9h3M7 13h3M17 12h5M19 9.5l3 2.5-3 2.5"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  shuffle: '<path d="M3 7h3.5c4 0 6 10 10 10H21M3 17h3.5c1.6 0 2.8-1.6 3.9-3.6M13.6 9.6C14.7 8 15.6 7 17 7h4M18 4l3 3-3 3M18 14l3 3-3 3"/>',
  repeat: '<path d="M4 11V9a3 3 0 0 1 3-3h13M17 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H4M7 21l-3-3 3-3"/>',
  cone: '<path d="M9.5 4h5l4 15h-13z"/><path d="M4 20h16M8.2 10h7.6M7 15h10"/>',
  noentry: '<circle cx="12" cy="12" r="9"/><path d="M7 12h10"/>',
  crash: '<path d="M12 3L2 20h20L12 3z"/><path d="M12 10v4M12 17.5v.5"/>',
  lane: '<path d="M6 21L9 3M18 21L15 3M12 6v2M12 11v2M12 16v2"/>',
  therm: '<path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  batt: '<rect x="3" y="7" width="16" height="10" rx="2"/><path d="M22 11v2M8 12h4"/>',
  play: '<path d="M8 5v14l11-7z"/>', pause: '<rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/>',
  prev: '<rect x="5" y="5" width="2.4" height="14"/><path d="M19 5v14L8.5 12z"/>', next: '<rect x="16.6" y="5" width="2.4" height="14"/><path d="M5 5v14l10.5-7z"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>',
  up: '<path d="M12 20V5M6 11l6-6 6 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/>',
  pcloud: '<path d="M8 5.5a4 4 0 0 1 6.5 1.8M4.5 9.5A4 4 0 0 1 6 6.6"/><path d="M8 19h9a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8 13a3 3 0 0 0 0 6z"/>',
  rain: '<path d="M7 15h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 15z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
  storm: '<path d="M7 15h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 15z"/><path d="M12.5 15l-2 3.5h3l-2 3.5"/>'
};
function icon(name) { return ICONS[name] || ''; }
function fillIcons(root) {
  (root || document).querySelectorAll('[data-ico]').forEach(el => {
    const n = el.getAttribute('data-ico');
    if (ICONS[n]) el.innerHTML = ICONS[n];
  });
}

/* ---------- 地理小工具 ---------- */
const R_EARTH = 6371000, D2R = Math.PI / 180;
function haversine(a, b) {                       // a,b = [lat,lng]
  const dLat = (b[0] - a[0]) * D2R, dLng = (b[1] - a[1]) * D2R;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * D2R) * Math.cos(b[0] * D2R) * Math.sin(dLng / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(s)));
}
function destPoint(a, hdg, d) {                   // 从 a 朝 hdg 度走 d 米
  const R = 6371000, br = hdg * Math.PI / 180, la = a[0] * Math.PI / 180;
  return [a[0] + (d * Math.cos(br) / R) * 180 / Math.PI, a[1] + (d * Math.sin(br) / (R * Math.cos(la))) * 180 / Math.PI];
}
function bearing(a, b) {
  const y = Math.sin((b[1] - a[1]) * D2R) * Math.cos(b[0] * D2R);
  const x = Math.cos(a[0] * D2R) * Math.sin(b[0] * D2R) - Math.sin(a[0] * D2R) * Math.cos(b[0] * D2R) * Math.cos((b[1] - a[1]) * D2R);
  return (Math.atan2(y, x) / D2R + 360) % 360;
}
function fmtDist(m) {
  if (m == null || !isFinite(m)) return '--';
  if (m < 950) return (m < 100 ? Math.round(m / 5) * 5 : Math.round(m / 10) * 10) + ' 米';
  return (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' 公里';
}
function fmtDur(s) {
  const m = Math.round(s / 60);
  if (m < 60) return Math.max(1, m) + ' 分钟';
  return Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分';
}
/* 时间：设置里可以选 12 小时制（下午 3:15）或 24 小时制（15:15） */
function fmtClock(d) { const h = d.getHours(), m = pad2(d.getMinutes()); return CFG.clock12 ? (h < 12 ? '上午' : '下午') + ' ' + (h % 12 || 12) + ':' + m : pad2(h) + ':' + m; }
/* 把「4.2 公里 · 14 分钟」里的数字包起来，样式里把数字放大、单位缩小（文字内容不变） */
function numHtml(t) { return esc(t).replace(/(\d+(?:\.\d+)?)/g, '<strong>$1</strong>'); }
/* 主页：导航中，限速牌左边的到达时间。左边没有地方（地图展开、被提示条挡住）就藏起来 */
var HEta = {
  fit() {
    const e = $('hEta'); if (!e || getComputedStyle(e).display === 'none') return;
    const r = e.getBoundingClientRect(), p = $('carPanel').getBoundingClientRect(), a = $('alert');
    let ok = r.width > 0 && p.width > 0 && $('pg-home').classList.contains('on') && r.left >= p.left + 6;
    if (ok && a && a.classList.contains('show') && a.getBoundingClientRect().right > r.left - 8) ok = false;
    e.classList.toggle('hide', !ok);
  }
};
window.addEventListener('resize', () => { try { HEta.fit(); } catch (e) {} });
setInterval(() => { try { HEta.fit(); } catch (e) {} }, 1500);
function fmtHour(h) { return CFG.clock12 ? (h < 12 ? '上午' : '下午') + (h % 12 || 12) + '点' : h + '点'; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/* =====================================================================
   3D 车身（纯 CSS 3D + SVG 面片，不依赖任何库）
   世界坐标：x 车头方向，y 向上，z 向车身右侧；单位 cm。
   以后想换成真正的 glTF 模型，只需要替换这个模块并保留 Car3D.* 这几个方法：
   setDoor(key,v) setTrunk(v) setLamps(on) reveal() recolor() resize()
   ===================================================================== */
const Car3D = {
  faceCount: 0, recolor() {}, resize() { Callouts.schedule(); }, reveal() {},
  setLamps(on) { const w = $('carPhoto'); if (w) w.classList.toggle('lamps-on', !!on); },
  setDoor() {}, setTrunk() {}
};

/* =====================================================================
   车图标注（锁 / 尾箱）
   · 锚点用照片里的相对位置（占整张图宽高的比例），日夜两张图构图略有不同
   · 车顶上方有空位 → 标注放车顶上方；没空位（全屏车图时车顶贴着上沿）→ 放车尾右侧
   · 两个标注会互相推开，永远不重叠；引线从标注指到车上的对应位置
   ===================================================================== */
const Callouts = (function () {
  const GEO = {
    light: { lock: [0.640, 0.180], trunk: [0.885, 0.292], roof: 0.17, right: 0.915 },
    dark: { lock: [0.640, 0.245], trunk: [0.885, 0.345], roof: 0.235, right: 0.92 }
  };
  const NS = 'http://www.w3.org/2000/svg';
  const box = $('callouts'), svg = $('coLines'), stage = $('stage3d'), img = document.querySelector('#carPhoto .cd');
  const items = [{ k: 'lock', el: $('coLock') }, { k: 'trunk', el: $('coTrunk') }];
  let raf = 0;
  function schedule() { if (!raf) raf = requestAnimationFrame(layout); }

  /* 一维排布：pos 为期望起点，size 为长度；先两两对称推开，再整体收进 [lo, hi] */
  function spread(arr, gap, lo, hi) {
    arr.sort((a, b) => a.pos - b.pos);
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 1; i < arr.length; i++) {
        const p = arr[i - 1], c = arr[i], over = p.pos + p.size + gap - c.pos;
        if (over > 0) { p.pos -= over / 2; c.pos += over / 2; }
      }
    }
    for (let i = 0; i < arr.length; i++) arr[i].pos = Math.max(arr[i].pos, i ? arr[i - 1].pos + arr[i - 1].size + gap : lo);
    for (let i = arr.length - 1; i >= 0; i--) arr[i].pos = Math.min(arr[i].pos, i < arr.length - 1 ? arr[i + 1].pos - gap - arr[i].size : hi - arr[i].size);
    if (arr.length && arr[0].pos < lo) { const d = lo - arr[0].pos; arr.forEach(a => a.pos += d); }   // 实在放不下：从 lo 开始排
  }

  function layout() {
    raf = 0;
    const sr = stage.getBoundingClientRect(), ir = img.getBoundingClientRect();
    if (!sr.width || !sr.height || !ir.width || !ir.height) return;
    const g = GEO[document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'];
    const W = sr.width, H = sr.height, vh = innerHeight / 100;
    const gap = 0.8 * vh, minLine = 2.4 * vh, edge = 0.4 * vh;
    // 车图该多大：直接按车区长宽算（照片原本是 min(122cqh,112cqw)）。车顶上方放不下标注就缩小，
    // 一次算好、只在数值变了才改 —— 拖动分隔线时不会「恢复→缩小→恢复」来回抽搐
    {
      const lh0 = Math.max(...items.map(it => it.el.offsetHeight));
      const natural = Math.min(1.22 * H, 1.12 * W), maxH = (H * 1.06 - (lh0 + minLine * 1.6 + 1.2 * vh)) / (1 - g.roof);
      const target = natural > maxH ? Math.max(natural * 0.62, maxH) : 0;
      const cur = parseFloat(stage.style.getPropertyValue('--carH')) || 0;
      if (Math.abs(target - cur) > 1) {
        if (target) stage.style.setProperty('--carH', target.toFixed(0) + 'px'); else stage.style.removeProperty('--carH');
        schedule(); return;                                    // 车图大小下一帧生效后再摆标注
      }
    }
    const ix = ir.left - sr.left, iy = ir.top - sr.top;
    const P = items.map(it => ({ k: it.k, el: it.el, ax: ix + g[it.k][0] * ir.width, ay: iy + g[it.k][1] * ir.height, w: it.el.offsetWidth, h: it.el.offsetHeight }));
    const lh = Math.max(...P.map(p => p.h)), lw = Math.max(...P.map(p => p.w));
    const roofY = iy + g.roof * ir.height, carRight = ix + g.right * ir.width;
    const roomAbove = roofY - minLine - lh, roomRight = W - edge - (carRight + minLine) - lw;

    let mode = 'above';
    // 特斯拉式：标注永远在车上方，竖直引线往下指（锁 → 车顶，尾箱 → 车尾）。车顶上面放不下 → 车图缩小一点往下挪，空出位置
    const sumW = P.reduce((s, p) => s + p.w, 0) + gap * (P.length - 1);
    if (mode === 'above' && sumW > W - 2 * edge) {
      // 车区太窄，横着放不下：上下叠放（尾箱在上，锁在下），各自尽量对准锚点
      const order = P.slice().sort((a, b) => a.ay - b.ay);
      let y = Math.max(0, roofY - minLine - (lh + gap) * order.length + gap);
      order.forEach(p => { p.x = Math.max(edge, Math.min(W - edge - p.w, p.ax - p.w / 2)); p.y = y; p.lx = p.x + p.w / 2; p.ly = y + p.h; y += lh + gap; });
      mode = 'stack';
    } else if (mode === 'above') {
      const top = Math.max(0, Math.min(roomAbove, roofY - minLine * 1.6 - lh));
      const arr = P.map(p => ({ p, pos: p.ax - p.w / 2, size: p.w }));
      spread(arr, gap, edge, W - edge);
      arr.forEach(a => { a.p.x = a.pos; a.p.y = top + (lh - a.p.h) / 2; a.p.lx = a.pos + a.p.w / 2; a.p.ly = a.p.y + a.p.h; });
    } else {
      const left = Math.min(W - edge - lw, carRight + minLine);
      const arr = P.map(p => ({ p, pos: p.ay - p.h / 2, size: p.h }));
      spread(arr, gap, edge, H - edge);
      arr.forEach(a => { a.p.x = left; a.p.y = a.pos; a.p.lx = left; a.p.ly = a.pos + a.p.h / 2; });
    }

    svg.textContent = '';
    for (const p of P) {
      p.el.style.transform = 'translate(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px)';
      const ln = document.createElementNS(NS, 'line');
      ln.setAttribute('x1', p.lx.toFixed(1)); ln.setAttribute('y1', p.ly.toFixed(1));
      ln.setAttribute('x2', p.ax.toFixed(1)); ln.setAttribute('y2', p.ay.toFixed(1));
      const dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('cx', p.ax.toFixed(1)); dot.setAttribute('cy', p.ay.toFixed(1)); dot.setAttribute('r', (0.45 * vh).toFixed(1));
      svg.appendChild(ln); svg.appendChild(dot);
    }
    box.dataset.mode = mode;
    box.classList.add('ready');
  }

  const ro = new ResizeObserver(schedule);
  ro.observe(stage); items.forEach(it => ro.observe(it.el));
  document.querySelectorAll('#carPhoto img').forEach(im => im.addEventListener('load', schedule));
  new MutationObserver(schedule).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return { schedule, layout };
})();

/* =====================================================================
   状态渲染、警告、WebSocket、演示数据、音乐、音量
   ===================================================================== */
const DOOR_KEYS = ['fl', 'fr', 'rl', 'rr', 'trunk'];
let prevLocked = null, prevDoors = {}, prevGear = null;
const GPSS = { fix: null, lastFix: 0, err: null, perm: 'unknown', watching: false, sim: false };

/* 车速：ESP32 优先，没有就用 GPS */
function currentSpeed() {
  if (S.speed != null && ESP.connected) return { v: S.speed, src: 'ESP32' };
  if (CFG.obdSpeed !== false && window.Obd && Obd.fresh() && Obd.d.speed != null) return { v: Obd.d.speed, src: 'OBD' };
  if (CFG.demo && S.speed != null) return { v: S.speed, src: '演示' };
  const f = GPSS.fix;
  if (f && Date.now() - GPSS.lastFix < 6000 && f.speed != null && isFinite(f.speed)) return { v: Math.max(0, f.speed * 3.6), src: 'GPS' };
  return { v: null, src: '' };
}

/* 警告列表：{lvl:'warn'|'bad', text} */
function computeWarnings() {
  const w = [];
  const open = DOOR_KEYS.filter(k => S.doors[k] === true).map(k => DOOR_NAME[k]);
  const sp = currentSpeed().v || 0;
  if (open.length) w.push({ lvl: sp > 5 ? 'bad' : 'warn', text: open.join('、') + (sp > 5 ? ' 未关好（行驶中）' : ' 没关好') });
  if (S.volt != null && S.volt < CFG.warnVolt) w.push({ lvl: 'bad', text: '车电池电压偏低 ' + S.volt.toFixed(1) + ' V（低于 ' + CFG.warnVolt + ' V）' });
  if (S.temp != null && S.temp >= CFG.warnTemp) w.push({ lvl: 'bad', text: '车内温度过高 ' + Math.round(S.temp) + '°C，注意儿童和宠物' });
  if (Battery.temp != null && Battery.temp >= 47) w.push({ lvl: 'bad', text: '平板温度过高 ' + Math.round(Battery.temp) + '°C（挡住阳光、开冷气）' });
  else if (Battery.temp != null && Battery.temp >= 42) w.push({ lvl: 'warn', text: '平板有点热 ' + Math.round(Battery.temp) + '°C' });
  if (window.Obd) Obd.warnings(w);
  if (window.Tpms) Tpms.warnings(w);
  if (!CFG.demo && !ESP.connected && store.get('espSeen', false)) w.push({ lvl: 'warn', text: 'ESP32 已断线，车辆数据不可用' });   // 从没连上过（还没装 ESP32）就不提示
  if (GPSS.perm === 'denied') w.push({ lvl: 'warn', text: '没有定位权限，地图和车速不可用' });
  else if (gpsLost()) w.push({ lvl: 'warn', text: 'GPS 信号丢失' });
  return w;
}
function gpsLost() {
  if (GPSS.sim) return false;
  if (!GPSS.watching) return false;
  return !GPSS.fix || Date.now() - GPSS.lastFix > 15000;
}

/* ================= 渲染 ================= */
function render() {
  const sp = currentSpeed();
  const moving = (sp.v || 0) > 5;

  // 车门（3D + 2D）
  const openList = [];
  for (const k of DOOR_KEYS) {
    const v = S.doors[k], el = $('d-' + k);
    if (el) { el.classList.toggle('nodata', v === null); el.classList.toggle('open', v === true); el.classList.toggle('closed', v === false); }
    if (k === 'trunk') Car3D.setTrunk(v); else Car3D.setDoor(k, v);
    if (v === true) openList.push(DOOR_NAME[k]);
    if (prevDoors[k] === false && v === true) pulseRing('var(--warn)');
    prevDoors[k] = v;
  }
  const al = $('alert');
  if (openList.length) {
    $('alertText').textContent = moving ? '行驶中，' + openList.join('、') + '未关好' : openList.join('、') + '已打开';
    if (moving && CFG.doorBeep !== false && Date.now() - (render._door || 0) > 8000) { render._door = Date.now(); chime('door'); }   // 行驶中门没关：每 8 秒响一次
    al.classList.add('show'); al.classList.toggle('danger', moving);
  } else al.classList.remove('show', 'danger');

  // 锁
  const co = $('coLock');
  co.classList.toggle('locked', S.locked === true); co.classList.toggle('unlocked', S.locked === false); co.classList.toggle('unk', S.locked === null);
  $('coLockIc').innerHTML = ICONS[S.locked === false ? 'unlock' : 'lock'];
  $('coTrunk').classList.toggle('open', S.doors.trunk === true);
  $('coTrunk').firstChild.textContent = S.doors.trunk === true ? '尾箱已开' : '开尾箱';
  if (prevLocked !== null && S.locked !== null && S.locked !== prevLocked) { flashLights(S.locked ? 2 : 1); pulseRing(S.locked ? 'var(--ok)' : 'var(--warn)'); }
  prevLocked = S.locked;

  // 车速、挡位
  if (typeof DriveLock !== 'undefined') DriveLock.check(sp.v);
  $('speed').textContent = sp.v == null ? '--' : Math.round(sp.v);
  $('speedSrc').textContent = 'KM/H' + (sp.src ? ' · ' + sp.src : '');
  [...$('gear').children].forEach(e => e.classList.toggle('on', S.gear === e.textContent));
  if (S.gear !== prevGear) { onGearChange(prevGear, S.gear); prevGear = S.gear; }

  // 数值卡
  setStat('s-temp', S.temp, 1, v => (v - 15) / 35, v => v >= CFG.warnTemp ? 'bad' : v >= CFG.warnTemp - 7 ? 'warn' : '');
  setStat('s-hum', S.hum, 0, v => v / 100);
  setStat('s-volt', S.volt, 1, v => (v - 10) / 5, v => v < CFG.warnVolt ? 'bad' : v < CFG.warnVolt + 0.4 ? 'warn' : '');
  const tripKm = S.trip != null ? S.trip : (Trip.cur ? Trip.cur.dist / 1000 : null);
  setStat('s-trip', tripKm, 1, v => Math.min(v / 50, 1));
  $('b-lights').classList.toggle('active', S.lights === true); $('dk-lights').classList.toggle('active', S.lights === true);
  $('b-fan').classList.toggle('active', S.fan === true); $('dk-fan').classList.toggle('active', S.fan === true);

  // 底栏温度
  const dt = $('dkTemp');
  $('dkTempV').textContent = S.temp == null ? '--' : Math.round(S.temp);
  dt.classList.toggle('bad', S.temp != null && S.temp >= CFG.warnTemp);
  dt.classList.toggle('warn', S.temp != null && S.temp >= CFG.warnTemp - 7 && S.temp < CFG.warnTemp);

  // 警告（车图下方 + 车辆页）
  const ws = computeWarnings(), tri = ICONS.warn;
  $('warns').innerHTML = ws.slice(0, 2).map(x => '<div class="w ' + (x.lvl === 'bad' ? 'bad' : '') + '"><svg viewBox="0 0 24 24">' + tri + '</svg>' + esc(x.text) + '</div>').join('')
    + (ws.length > 2 ? '<div class="more">还有 ' + (ws.length - 2) + ' 条，到「车辆」页查看</div>' : '');
  $('wlist').innerHTML = ws.length ? ws.map(x => '<div class="w ' + (x.lvl === 'bad' ? 'bad' : '') + '"><svg viewBox="0 0 24 24">' + tri + '</svg>' + esc(x.text) + '</div>').join('') : '<div class="ok">一切正常</div>';

  // GPS / 看守小面板
  renderGpsPill();
  renderSentry();
}
function setStat(id, val, digits, pct, level) {
  const el = $(id); el.classList.remove('nodata', 'warn', 'bad');
  el.querySelector('span').textContent = val == null ? '--' : val.toFixed(digits);
  el.querySelector('.bar i').style.transform = 'scaleX(' + (val == null ? 0 : clamp(pct(val), 0, 1)).toFixed(3) + ')';
  if (val == null) el.classList.add('nodata'); else if (level) { const c = level(val); if (c) el.classList.add(c); }
}
function renderGpsPill() {
  const p = $('gpsPill'), t = $('gpsText');
  p.classList.remove('on', 'bad', 'demo');
  if (GPSS.perm === 'denied') { p.classList.add('bad'); t.textContent = '无定位权限'; }
  else if (GPSS.sim) { p.classList.add('demo'); t.textContent = 'GPS 模拟'; }
  else if (!GPSS.watching) { t.textContent = 'GPS --'; }
  else if (gpsLost()) { p.classList.add('bad'); t.textContent = 'GPS 丢失'; }
  else { p.classList.add('on'); t.textContent = 'GPS ±' + Math.round(GPSS.fix.accuracy || 0) + 'm'; }
}
function renderSentry() {
  const sn = S.sentry, tog = $('sentryTog');
  const hw = sn.armed !== null || sn.pir !== null || sn.vib !== null;
  tog.classList.toggle('dis', !hw); tog.classList.toggle('on', sn.armed === true);
  const b = (el, v) => { el.textContent = v === null ? '未接入硬件' : v ? '检测到' : '正常'; };
  b($('sentryPir'), sn.pir); b($('sentryVib'), sn.vib);
  $('sentryLog').innerHTML = sn.log && sn.log.length
    ? sn.log.slice(-30).reverse().map(l => '<div class="it"><div class="m">' + esc(l.type === 'pir' ? '人体靠近' : l.type === 'vib' ? '车身震动' : l.type) + '<small>' + esc(l.t) + '</small></div></div>').join('')
    : '<div class="empty">还没有记录。接上 ESP32 和传感器后，这里会显示触发时间和类型。</div>';
}

/* ================= 特效 ================= */
let _flashT = null;
function flashLights(n) {
  clearInterval(_flashT); let i = 0, on = false; Car3D.setLamps(false); 
  _flashT = setInterval(() => {
    on = !on; Car3D.setLamps(on);
    if (++i >= n * 2) { clearInterval(_flashT);  Car3D.setLamps(false); }
  }, 240);
}
function pulseRing(color) {
  const r = document.createElement('div'); r.className = 'ring'; r.style.setProperty('--c', color || 'var(--accent)');
  $('stage3d').appendChild(r); setTimeout(() => r.remove(), 1400);
}

/* ================= 数据入口 ================= */
function setData(obj) {
  if (!obj || typeof obj !== 'object') return;
  for (const k in obj) {
    if (k === 'doors' && obj.doors) Object.assign(S.doors, obj.doors);
    else if (k === 'sentry' && obj.sentry) Object.assign(S.sentry, obj.sentry);
    else if (k in S) S[k] = obj[k];
  }
  ESP.lastMsg = Date.now();
  render(); if (obj.tires && window.Tires) Tires.render();
}
window.setData = setData;

/* ================= 指令出口 ================= */
function sendCommand(cmd, extra) {
  if (ws && ws.readyState === 1) { ws.send(JSON.stringify(Object.assign({ cmd }, extra || {}))); return true; }
  if (CFG.demo) { demoCommand(cmd, extra); return true; }
  toast('ESP32 未连接，指令没有发出'); return false;
}
function demoCommand(cmd, extra) {
  if (cmd === 'lock') { S.locked = true; toast('已上锁（演示）'); }
  else if (cmd === 'unlock') { S.locked = false; toast('已开锁（演示）'); }
  else if (cmd === 'lights') S.lights = !S.lights;
  else if (cmd === 'fan') S.fan = !S.fan;
  else if (cmd === 'trunk') S.doors.trunk = !S.doors.trunk;
  else if (cmd === 'beep') { flashLights(3); toast('嘟嘟（演示）'); }
  else if (cmd === 'sentry') { S.sentry.armed = !!(extra && extra.on); toast(S.sentry.armed ? '看守模式已开启（演示）' : '看守模式已关闭（演示）'); }
  render();
}

/* ================= WebSocket ================= */
let ws = null, wsRetry = null, wsWatch = null;
function connectWS() {
  if (CFG.demo) return;
  clearTimeout(wsRetry);
  try { ws = new WebSocket(CFG.wsUrl); } catch (e) { return scheduleRetry(); }
  const mine = ws;
  ws.onopen = () => {
    ESP.connected = true; setConn('on', '已连接 ESP32'); store.set('espSeen', true);
    if (CFG.token) { try { mine.send(JSON.stringify({ auth: CFG.token })); } catch (e) {} }
    render();
  };
  ws.onmessage = e => { try { setData(JSON.parse(e.data)); } catch (_) {} };
  ws.onclose = () => { if (ws !== mine) return; ESP.connected = false; setConn('', '未连接'); render(); scheduleRetry(); };
  ws.onerror = () => { try { mine.close(); } catch (e) {} };
}
function scheduleRetry() { if (!CFG.demo) { clearTimeout(wsRetry); wsRetry = setTimeout(connectWS, 3000); } }
function setConn(cls, text) { $('conn').className = 'pill ' + cls; $('connText').textContent = text; }

/* ================= 演示数据 ================= */
let demoTimer = null;
function startDemo() {
  S.doors = { fl: false, fr: false, rl: false, rr: false, trunk: false };
  S.locked = false; S.gear = 'P'; S.speed = 0; S.lights = false; S.fan = false; S.trip = 0;
  S.sentry = { armed: null, pir: null, vib: null, log: [] };
  ESP.connected = false;
  let t = 0;
  demoTimer = setInterval(() => {
    t++;
    S.temp = 31 + Math.sin(t / 8) * 2; S.hum = 58 + Math.sin(t / 11) * 6; S.volt = 12.6 + Math.sin(t / 6) * 0.3;
    if (GPSS.drive) { /* 模拟开车自己管车速 */ }
    else if (S.gear === 'D' || S.gear === 'R') { S.speed = 45 + Math.sin(t / 5) * 25; S.trip += S.speed / 3600; } else S.speed = 0;
    render();
  }, 1000);
  render();
}
function applyMode() {
  clearInterval(demoTimer); clearTimeout(wsRetry);
  if (ws) { ws.onclose = null; try { ws.close(); } catch (e) {} ws = null; }
  ESP.connected = false;
  Object.keys(S.doors).forEach(k => S.doors[k] = null);
  Object.assign(S, { locked: null, temp: null, hum: null, volt: null, speed: null, gear: null, trip: null, lights: null, fan: null });
  S.sentry = { armed: null, pir: null, vib: null, log: [] };
  prevLocked = null; prevDoors = {};
  GPSS.sim = false;
  if (CFG.demo) { setConn('demo', '演示模式'); startDemo(); }
  else { setConn('', '连接中…'); render(); connectWS(); }
  if (typeof GPS !== 'undefined') GPS.refreshMode();
}

/* ================= 音乐 ================= */
let lastMedia = store.get('lastMedia', null);              // 上一首（音乐 app 没开时显示，方便一键续播）
function setMedia(m) {
  m = m || {};
  MEDIA.title = m.title || ''; MEDIA.artist = m.artist || ''; MEDIA.playing = !!m.playing;
  MEDIA.position = +m.position || 0; MEDIA.duration = +m.duration || 0; MEDIA.has = !!(m.title || m.artist); MEDIA.posAt = Date.now();
  if ('art' in m) MEDIA.art = m.art || '';                 // 封面只在换歌时传
  else if (MEDIA.has && (!MEDIA.art || MEDIA.artFor !== MEDIA.title + '|' + MEDIA.artist)) {
    // 网页重新载入过、或中间丢了封面：主动向 APK 要现在这首歌的封面
    const b = BRIDGE(); try { if (b && b.mediaArt) MEDIA.art = b.mediaArt() || ''; } catch (e) {}
  }
  if (Array.isArray(m.acts)) MEDIA.acts = m.acts; if ('rating' in m) MEDIA.rating = !!m.rating;
  if (MEDIA.has) MEDIA.artFor = MEDIA.title + '|' + MEDIA.artist;   // 暂停时（没有歌曲资料）不清掉封面，换歌才换
  if (MEDIA.has && (!lastMedia || lastMedia.title !== MEDIA.title || lastMedia.artist !== MEDIA.artist)) { lastMedia = { title: MEDIA.title, artist: MEDIA.artist }; store.set('lastMedia', lastMedia); }
  renderMedia();
  if (window.Lyrics) Lyrics.onMedia();
}
window.setMedia = setMedia;
/* 封面晚一点才下载好（音乐 app 只给网址时） */
window.setMediaArt = (key, art) => { if (MEDIA.has && key === MEDIA.title + '|' + MEDIA.artist && art) { MEDIA.art = art; MEDIA.artFor = key; renderMedia(); } };
function renderMedia() {
  $('media').classList.toggle('idle', !MEDIA.has);
  const nb = BRIDGE(); let idle = '需要安装 APK 才能读取播放状态', ok = true;
  if (nb) { try { if (nb.hasNotificationAccess) ok = nb.hasNotificationAccess(); } catch (e) {} idle = ok ? '点 ▶ 打开 ' + musicApp().name + ' 播放' : '点这里授权「读取正在播放」'; }
  if (MEDIA.has) { $('mTitle').textContent = MEDIA.title || '未知曲目'; $('mArtist').textContent = MEDIA.artist || '未知歌手'; }
  else if (lastMedia && nb && ok) { $('mTitle').textContent = lastMedia.title || '上次播放'; $('mArtist').textContent = '上次播放' + (lastMedia.artist ? ' · ' + lastMedia.artist : '') + ' · 点 ▶ 继续'; }
  else { $('mTitle').textContent = '没有正在播放'; $('mArtist').textContent = idle; }
  $('mPlay').firstElementChild.innerHTML = ICONS[MEDIA.playing ? 'pause' : 'play'];
  if (!Seek.on) $('mProg').style.transform = 'scaleX(' + (MEDIA.duration > 0 ? clamp(MEDIA.position / MEDIA.duration, 0, 1) : 0).toFixed(4) + ')';
  const art = MEDIA.has && MEDIA.art ? MEDIA.art : '';
  if ($('mArt').dataset.src !== art) {
    $('mArt').dataset.src = art; if (art) $('mArt').src = art; else $('mArt').removeAttribute('src');
    $('media').style.setProperty('--art', art ? 'url("' + art + '")' : 'none');
  }
  $('media').classList.toggle('hasart', !!art);
  MediaX.paint();
}
/* 收藏 / 随机 / 循环：用音乐 app 自己提供的按钮（YT Music 给 Android Auto 的那几个），没有就提示 */
var MediaX = {
  RE: { like: /like|thumb|heart|fav|喜欢|赞|收藏/i, shuffle: /shuffle|随机/i, repeat: /repeat|loop|循环/i },
  st: store.get('mediaX', {}),
  find(k) { return (MEDIA.acts || []).find(a => this.RE[k].test(a.a + ' ' + a.n)); },
  paint() {
    const key = MEDIA.title + '|' + MEDIA.artist;
    $('mLike').classList.toggle('on', !!(this.st.like || {})[key]);
    $('mShuf').classList.toggle('on', !!this.st.shuffle);
    $('mRep').classList.toggle('on', !!this.st.repeat); $('mRep').classList.toggle('one', this.st.repeat === 2);
    ['like', 'shuffle', 'repeat'].forEach(k => $(k === 'like' ? 'mLike' : k === 'shuffle' ? 'mShuf' : 'mRep').classList.toggle('na', !!MEDIA.acts && !this.find(k) && !(k === 'like' && MEDIA.rating)));
  },
  run(k) {
    if (!MEDIA.has) { toast('先播放一首歌'); return; }
    const b = BRIDGE(), a = this.find(k); let ok = false;
    if (b && b.mediaCustom) { try { ok = b.mediaCustom(a ? a.a : '', k === 'like' && !a && !!MEDIA.rating); } catch (e) {} }
    else if (CFG.demo || !b) ok = true;                                    // 网页演示：只改按钮样子
    if (!ok) { toast(musicApp().name + ' 没有提供「' + ({ like: '收藏', shuffle: '随机播放', repeat: '循环播放' })[k] + '」按钮'); return; }
    const key = MEDIA.title + '|' + MEDIA.artist;
    if (k === 'like') { const L = this.st.like = this.st.like || {}; if (L[key]) delete L[key]; else L[key] = 1; const ks = Object.keys(L); if (ks.length > 300) delete L[ks[0]]; toast(L[key] ? '已收藏' : '已取消收藏', 1400); }
    if (k === 'shuffle') { this.st.shuffle = !this.st.shuffle; toast(this.st.shuffle ? '随机播放' : '顺序播放', 1400); }
    if (k === 'repeat') { this.st.repeat = ((this.st.repeat || 0) + 1) % 3; toast(['关闭循环', '列表循环', '单曲循环'][this.st.repeat], 1400); }
    store.set('mediaX', this.st); this.paint();
  }
};
/* 点「本次行程」（开车时的小卡 / 音乐卡第二页）→ 车辆中心的行程页 */
document.querySelector('#media .mp-trip').addEventListener('click', () => Pages.go('hub', 'trip'));
$('driveCard').addEventListener('click', () => Pages.go('hub', 'trip'));
document.querySelectorAll('[data-mx]').forEach(b => b.addEventListener('click', () => MediaX.run(b.dataset.mx)));
/* 音乐卡三页：滑动换页，小圆点跟着走，记住上次看的那页 */
var MPages = {
  cur: 0,
  init() {
    const el = $('mPages');
    el.addEventListener('scroll', () => { const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)); if (i !== this.cur) this.set(i, true); }, { passive: true });
    $('mDots').addEventListener('click', e => { const ds = [...$('mDots').children], i = ds.indexOf(e.target); if (i >= 0) this.go(i); });
    const i = store.get('mPage', 0); if (i) setTimeout(() => this.go(i, true), 300);
  },
  set(i, fromScroll) { this.cur = i; [...$('mDots').children].forEach((d, k) => d.classList.toggle('on', k === i)); store.set('mPage', i); if (i === 2) Tires.render(); },
  go(i, instant) { const el = $('mPages'); el.scrollTo({ left: i * el.clientWidth, behavior: instant ? 'auto' : 'smooth' }); this.set(i); }
};
MPages.init();
/* 胎压（第三页）：ESP32 送 tires:{fl,fr,rl,rr}（psi）；还没装硬件时显示 --，演示模式给假数据 */
var Tires = {
  get LOW() { return +CFG.tireLow || 30; }, get HIGH() { return +CFG.tireHigh || 42; },
  render() {
    let t = S.tires, demo = false;
    if (!t && CFG.demo) { t = { fl: 33, fr: 33, rl: 32, rr: 26 }; demo = true; }
    ['fl', 'fr', 'rl', 'rr'].forEach(k => {
      const v = t && isFinite(+t[k]) && t[k] !== null ? +t[k] : null, K = k.toUpperCase();
      const low = v != null && v < this.LOW, hi = v != null && v > this.HIGH;
      $('tp' + K).firstChild.textContent = v == null ? '--' : Math.round(v);
      $('tp' + K).classList.toggle('low', low); $('tp' + K).classList.toggle('hi', hi);
      $('tpw' + K).classList.toggle('low', low); $('tpw' + K).classList.toggle('hi', hi);
    });
    $('tpSub').textContent = demo ? 'PSI · 演示' : t ? 'PSI' : CFG.tpmsOn ? '等传感器讯号…（车子开一下才会送）' : '设置 → 车辆 打开胎压传感器';
  }
};
/* =====================================================================
   OBD（蓝牙插头，ELM327）：APK 连插头、一直问资料，送 window.onObd({...})
   · 车速、转速、水温、进气温度、油门、负荷、进气量、进气压力、电压、油量（有给才有）
   · 油耗：有进气量（MAF）直接算；没有就用进气压力 + 转速 + 1.3 升排量估算
   ===================================================================== */
var Obd = {
  st: 'off', why: '', d: {}, at: 0, pids: [], id: '', dtcTxt: '', lastSay: {},
  fresh() { return Date.now() - this.at < 3500; },
  active() { return CFG.obdOn && (!!CFG.obdAddr || CFG.demo); },
  start() {
    const b = BRIDGE();
    clearInterval(this.demoT);
    if (CFG.demo && CFG.obdOn) { this.st = 'demo'; this.demoT = setInterval(() => this.demoTick(), 1000); this.paint(); return; }
    if (!b || !b.obdConnect) { this.st = CFG.obdOn ? 'noapk' : 'off'; this.paint(); return; }
    if (!CFG.obdOn || !CFG.obdAddr) { try { b.obdStop(); } catch (e) {} this.st = 'off'; this.d = {}; this.at = 0; this.paint(); return; }
    if (!this.perm()) { this.st = 'perm'; this.paint(); return; }
    try { b.obdConnect(CFG.obdAddr); } catch (e) {}
  },
  perm() { const b = BRIDGE(); try { return !!JSON.parse(b.btStatus()).perm; } catch (e) { return false; } },
  askPerm(then) {
    const b = BRIDGE(); if (!b || !b.btRequest) return;
    window.onBtPerm = ok => { window.onBtPerm = null; if (ok) then(); else toast('没有蓝牙权限，连不了 OBD 和胎压传感器', 3000); };
    b.btRequest();
  },
  demoTick() {
    const v = currentSpeed().v || 0, d = this.d;
    Object.assign(d, { speed: Math.round(v), rpm: Math.round(750 + v * 28 + Math.random() * 60), coolant: 88, iat: 34, throttle: +(8 + v / 6).toFixed(1), load: +(22 + v / 3).toFixed(1), map: Math.round(32 + v / 2), volt: 14.1, t: Date.now() });
    this.at = Date.now(); this.derive(); this.paint();
  },
  onMsg(o) {
    if (o.state) this.st = o.state;
    if (o.why != null) this.why = o.why; else if (o.state === 'on' && !o.t) this.why = '';
    if (o.pids) this.pids = o.pids;
    if (o.id) this.id = o.id;
    if (o.t) { Object.assign(this.d, o); this.at = Date.now(); this.derive(); }
    if (o.state && o.state !== 'on') this.at = 0;
    this.paint();
  },
  derive() {
    const d = this.d;
    let maf = d.maf;
    if (maf == null && d.map != null && d.rpm != null) {                 // 进气压力法：MAF ≈ MAP × 转速/120 × 排量 × 充气效率 × 空气分子量 /(R × 温度)
      const T = (d.iat != null ? d.iat : 30) + 273.15;
      maf = d.map * 1000 * (d.rpm / 120) * 1.329e-3 * 0.85 * 0.02897 / (8.314 * T);
    }
    d.lph = maf != null ? maf * 3600 / (14.7 * 745) : null;            // 汽油：空燃比 14.7、密度 745 g/L
    d.l100 = d.lph != null && d.speed > 5 ? d.lph / d.speed * 100 : null;
    if (!ESP.connected && d.volt != null) S.volt = d.volt;
    try { FuelAvg.tick(d); } catch (e) {}
    this.alerts();
  },
  /* 严重的（水温、充电）大字 + 语音，每种 10 分钟最多说一次 */
  alerts() {
    const d = this.d, say = (k, t) => { if (Date.now() - (this.lastSay[k] || 0) < 600e3) return; this.lastSay[k] = Date.now(); try { chime('over'); } catch (e) {} toast('⚠ ' + t, 6000); sayNow(t); };
    if (CFG.obdWarnHot !== false && d.coolant != null && d.coolant >= (+CFG.obdHotC || 105)) { if (Date.now() - (this.lastSay.hot || 0) >= 600e3) Alert.show({ title: '水温过高 ' + d.coolant + '°C', sub: '请马上靠边停车熄火', kind: 'danger', ms: 15000 }); say('hot', '水温过高，' + d.coolant + ' 度，请马上靠边停车熄火'); }
    try { Limits.obd(d, say); } catch (e) {}
    if (false) say('chg', d.volt < 13 ? '充电异常，电压只有 ' + d.volt.toFixed(1) + ' 伏，发电机或皮带可能有问题' : '电压过高 ' + d.volt.toFixed(1) + ' 伏');
  },
  warnings(w) {
    if (!this.fresh()) return;
    const d = this.d;
    if (CFG.obdWarnHot !== false && d.coolant != null && d.coolant >= (+CFG.obdHotC || 105)) w.push({ lvl: 'bad', text: '水温过高 ' + d.coolant + '°C，马上靠边停车熄火' });
    if (CFG.obdWarnCharge !== false && Limits.vState) w.push({ lvl: 'bad', text: Limits.vState });
  },
  label() {
    return { off: CFG.obdOn ? '还没选插头' : '已关闭', connecting: '连接中…', on: this.fresh() ? '已连接' : '已连接，等资料', idle: '插头连着，引擎没开', noecu: '车子电脑没回应（引擎开了吗？）', err: '连不上，5 秒后再试', perm: '要蓝牙权限', noapk: '只有平板 APK 能用', demo: '演示资料' }[this.st] || this.st;
  },
  ITEMS: [['rpm', 0x0C, '转速', 'rpm', 0], ['speed', 0x0D, '车速', 'km/h', 0], ['coolant', 0x05, '水温', '°C', 0], ['iat', 0x0F, '进气温度', '°C', 0],
    ['throttle', 0x11, '油门', '%', 0], ['load', 0x04, '引擎负荷', '%', 0], ['volt', 0x42, '电压', 'V', 1], ['fuel', 0x2F, '油量', '%', 0],
    ['l100', 0, '即时油耗', 'L/100km', 1], ['lph', 0, '油耗（每小时）', 'L/h', 1], ['maf', 0x10, '进气量', 'g/s', 1], ['map', 0x0B, '进气压力', 'kPa', 0]],
  paint() {
    // 车辆页的引擎资料
    const show = CFG.obdOn && CFG.obdShowCar !== false;
    if ($('obdStats')) $('obdStats').style.display = show ? '' : 'none';
    if (show) {
      const f = this.fresh(), d = f ? this.d : {};
      setStat('s-rpm', d.rpm != null ? d.rpm : null, 0, v => v / 6500, v => v > 6000 ? 'bad' : v > 5000 ? 'warn' : '');
      setStat('s-cool', d.coolant != null ? d.coolant : null, 0, v => (v - 40) / 80, v => v >= (+CFG.obdHotC || 105) ? 'bad' : v >= (+CFG.obdHotC || 105) - 7 ? 'warn' : '');
      const useL100 = d.l100 != null;
      $('s-fuelcU').textContent = useL100 ? 'L/100km' : 'L/h';
      setStat('s-fuelc', useL100 ? d.l100 : d.lph != null ? d.lph : null, 1, v => v / (useL100 ? 15 : 3));
      setStat('s-load', d.load != null ? d.load : null, 0, v => v / 100);
    }
    // 设置页
    const st = $('obdState'); if (!st) return;
    st.textContent = this.label();
    $('obdWhy').textContent = this.why || (this.id ? '插头：' + this.id : '');
    $('obdDev').textContent = CFG.obdAddr ? (CFG.obdName || '未命名') + ' · ' + CFG.obdAddr : '还没选';
    const f = this.fresh(), d = this.d, known = this.pids.length > 0;
    $('obdLive').innerHTML = !CFG.obdOn ? '' : this.ITEMS.map(([k, pid, n, u, dg]) => {
      const v = f ? d[k] : null, na = known && pid && !this.pids.includes(pid) && !(k === 'volt');
      return '<div class="' + (na ? 'na' : '') + '"><b>' + (v == null ? '--' : (+v).toFixed(dg)) + '</b><small>' + n + ' · ' + u + (na ? '（车子没提供）' : '') + '</small></div>';
    }).join('');
    if (this.dtcTxt) $('obdDtc').textContent = this.dtcTxt;
  },
  /* 选插头：已配对的 + 附近扫到的，像 OBD 的排前面 */
  pick() {
    const b = BRIDGE();
    if (!b || !b.btDevices) { toast('只有平板 APK 能连 OBD'); return; }
    if (!this.perm()) { this.askPerm(() => this.pick()); return; }
    let st = {}; try { st = JSON.parse(b.btStatus()); } catch (e) {}
    if (!st.on) { toast('先打开平板的蓝牙', 2600); b.btSettings(); return; }
    let list = []; try { list = JSON.parse(b.btDevices()) || []; } catch (e) {}
    toast('正在找附近的蓝牙设备（6 秒）…', 2400);
    window.onBtScan = o => {
      if (o && o.addr && !list.some(x => x.addr === o.addr)) list.push(o);
      if (!o || !o.done) return;
      window.onBtScan = null;
      const like = x => /obd|elm|v-?link|icar|vgate|konnwei|obdlink|obdii|327/i.test(x.name || '');
      list.sort((x, y) => (like(y) - like(x)) || ((y.bonded ? 1 : 0) - (x.bonded ? 1 : 0)));
      const btns = list.slice(0, 8).map(x => ({ t: (like(x) ? '⭐ ' : '') + (x.name || '未命名'), sub: x.addr + (x.bonded ? ' · 已配对' : x.ble ? ' · BLE' : ''), run: () => { CFG.obdAddr = x.addr; CFG.obdName = x.name || ''; CFG.obdOn = true; saveCfg(); Settings.refresh(); this.start(); toast('已选 ' + (x.name || x.addr) + '，正在连接…', 2600); } }));
      btns.push({ t: '去蓝牙设置配对', sub: '经典蓝牙的插头（例如 iCar 2 蓝牙版）要先配对，密码 1234 或 0000', run: () => b.btSettings() });
      btns.push({ t: '取消' });
      Ask.show('选择 OBD 插头', list.length ? '插头要插在车上、车子开到 ACC 或发动才找得到' : '没找到蓝牙设备：插头插好、车子发动后再试，或先去蓝牙设置配对', btns);
    };
  },
  job(what) {
    const b = BRIDGE();
    if (CFG.demo && CFG.obdOn) { this.onJob(what === 'dtc' ? { dtc: ['P0171'] } : { cleared: true }); return; }
    if (!b || !b.obdJob || this.st !== 'on') { toast('OBD 还没连上', 2200); return; }
    $('obdDtc').textContent = what === 'dtc' ? '正在读取…' : '正在清除…';
    b.obdJob(what);
  },
  DTC: { P0100: '进气量传感器（MAF）线路', P0101: '进气量传感器读数不对', P0110: '进气温度传感器线路', P0115: '水温传感器线路', P0116: '水温传感器读数不对', P0118: '水温传感器讯号过高', P0120: '油门位置传感器线路',
    P0128: '引擎一直热不起来（节温器可能卡开）', P0130: '前含氧传感器线路', P0133: '前含氧传感器反应慢', P0135: '前含氧传感器加热器', P0136: '后含氧传感器线路', P0141: '后含氧传感器加热器', P0171: '混合气太稀（漏气、喷油嘴或进气量传感器）', P0172: '混合气太浓',
    P0300: '多缸失火（火花塞、点火线圈）', P0301: '第 1 缸失火', P0302: '第 2 缸失火', P0303: '第 3 缸失火', P0304: '第 4 缸失火', P0325: '爆震传感器', P0335: '曲轴位置传感器', P0340: '凸轮轴位置传感器', P0420: '三元催化器效率低',
    P0440: '油箱蒸汽回收系统', P0443: '炭罐电磁阀', P0455: '油箱蒸汽大漏（油箱盖没盖紧？）', P0500: '车速传感器', P0505: '怠速控制', P0560: '系统电压', P0562: '系统电压太低', P0563: '系统电压太高', P0600: '引擎电脑通讯', P0700: '自排变速箱有故障（另有故障码）', P0705: '排挡位置开关', P0715: '变速箱输入转速传感器', P0720: '变速箱输出转速传感器' },
  dtcName(c) {
    if (this.DTC[c]) return this.DTC[c];
    const sys = { P: '引擎 / 变速箱', C: '底盘（ABS 等）', B: '车身', U: '电脑通讯' }[c[0]] || '';
    return sys + (c[1] === '1' ? '（原厂专用码，要查 Perodua 资料）' : '');
  },
  onJob(o) {
    if (o.err) this.dtcTxt = '失败：' + o.err;
    if (o.dtc) try { Drives.dtc(o.dtc); } catch (e) {}
    else if (o.dtc) this.dtcTxt = o.dtc.length ? o.dtc.map(c => c + ' ' + this.dtcName(c)).join('；') : '没有故障码 ✓';
    else if ('cleared' in o) this.dtcTxt = o.cleared ? '已清除故障码（问题没修好的话故障灯会再亮）' : '清除失败（车子没回应）';
    this.paint();
    if (o.dtc && o.dtc.length) Ask.show('故障码', o.dtc.map(c => c + '：' + this.dtcName(c)).join('\n'), [{ t: '知道了', pri: true }]);
  }
};
window.onObd = o => { try { Obd.onMsg(typeof o === 'string' ? JSON.parse(o) : o); } catch (e) {} };
window.onObdJob = o => { try { Obd.onJob(typeof o === 'string' ? JSON.parse(o) : o); } catch (e) {} };

/* =====================================================================
   蓝牙胎压传感器：APK 只听广播，原始资料送 window.onTpms({a 地址, n 名称, r 讯号, m [厂商资料 hex], s [服务资料 hex]})
   · 甲种（TPMSII / ZEEPIN / TP630）：厂商资料 18 字节，开头 0001；第 3 字节 80–83 = 第几个轮子
   · 乙种（SYTPMS，名称「BR」）：厂商资料 7 字节：状态、电压/10、温度、绝对胎压/10 psi、校验
   ===================================================================== */
var Tpms = {
  sensors: store.get('tpmsSensors', {}), diag: false, raw: {},
  start() { const b = BRIDGE(); if (!b || !b.tpmsScan) return; if ((CFG.tpmsOn || this.diag) && !Obd.perm()) { Obd.askPerm(() => this.start()); return; } try { b.tpmsScan(!!CFG.tpmsOn || this.diag, this.diag); } catch (e) {} this.apply(); },
  toggleDiag() {
    const b = BRIDGE(); if (!b || !b.tpmsScan) { toast('只有平板 APK 能用'); return; }
    this.diag = !this.diag; this.raw = {}; $('tpmsDiag').textContent = this.diag ? '停止侦测' : '开始侦测'; this.start(); this.paint();
    if (this.diag) toast('侦测中：靠近轮胎，传感器每几分钟才送一次，转一下轮子或打一点气会马上送', 4000);
  },
  le(h, i, n) { let v = 0; for (let k = n - 1; k >= 0; k--) v = v * 256 + parseInt(h.substr((i + k) * 2, 2), 16); return v; },
  decode(o) {
    for (const m of o.m || []) {
      if (m.length === 36 && m.startsWith('0001')) {                    // 甲种
        let c = this.le(m, 12, 4); if (c > 0x7fffffff) c -= 0x100000000;
        return { id: m.substr(6, 10), kind: 'TPMSII', idx: parseInt(m.substr(4, 2), 16) - 0x80, psi: this.le(m, 8, 4) / 1000 * 0.1450377, c: c / 100, batt: parseInt(m.substr(32, 2), 16) + '%', alarm: parseInt(m.substr(34, 2), 16) };
      }
      if (m.length === 14 && (o.n === 'BR' || !o.n)) {                   // 乙种
        let c = parseInt(m.substr(4, 2), 16); if (c > 127) c -= 256;
        return { id: o.a, kind: 'SYTPMS', idx: null, psi: Math.max(0, parseInt(m.substr(6, 4), 16) / 10 - 14.5), c, batt: (parseInt(m.substr(2, 2), 16) / 10).toFixed(1) + 'V', alarm: parseInt(m.substr(0, 2), 16) & 0x80 ? 1 : 0 };
      }
    }
    return null;
  },
  onAdv(o) {
    if (this.diag) { this.raw[o.a] = o; this.paint(); }
    const s = this.decode(o); if (!s) return;
    s.at = Date.now(); s.a = o.a;
    this.sensors[s.id] = s; store.set('tpmsSensors', this.sensors);
    this.apply(); this.paint();
  },
  wheel(s) { const m = CFG.tpmsMap || {}; if (m[s.id]) return m[s.id] === 'none' ? null : m[s.id]; return s.idx >= 0 && s.idx < 4 ? ['fl', 'fr', 'rl', 'rr'][s.idx] : null; },
  assign(id, w) {
    const m = CFG.tpmsMap = Object.assign({}, CFG.tpmsMap || {});
    for (const k in m) if (m[k] === w && k !== id && w !== 'none') delete m[k];     // 一个轮子只能有一个传感器
    m[id] = w; saveCfg(); this.apply(); this.paint();
  },
  apply() {
    if (!CFG.tpmsOn) return;
    const t = { fl: null, fr: null, rl: null, rr: null }; let any = false;
    for (const id in this.sensors) {
      const s = this.sensors[id], w = this.wheel(s);
      if (!w || Date.now() - s.at > 6 * 3600e3) continue;                // 6 小时没收到就不算
      t[w] = Math.round(s.psi * 10) / 10; any = true;
    }
    S.tires = any ? t : null; Tires.render();
  },
  warnings(w) {
    if (!CFG.tpmsOn || !S.tires) return;
    const N = { fl: '左前', fr: '右前', rl: '左后', rr: '右后' }, low = +CFG.tireLow || 30;
    const bad = Object.keys(N).filter(k => S.tires[k] != null && S.tires[k] < low);
    if (bad.length) w.push({ lvl: bad.some(k => S.tires[k] < low - 6) ? 'bad' : 'warn', text: '胎压低：' + bad.map(k => N[k] + ' ' + Math.round(S.tires[k]) + ' psi').join('、') + '（标准 36 psi）' });
  },
  paint() {
    const box = $('tpmsList'); if (!box) return;
    const ids = Object.keys(this.sensors).sort((a, b) => this.sensors[b].at - this.sensors[a].at);
    $('tpmsState').textContent = !CFG.tpmsOn ? '已关闭' : ids.length ? ids.length + ' 个传感器' : '等讯号…';
    const W = [['fl', '左前'], ['fr', '右前'], ['rl', '左后'], ['rr', '右后'], ['none', '不用']];
    box.innerHTML = ids.slice(0, 8).map(id => {
      const s = this.sensors[id], w = this.wheel(s) || ((CFG.tpmsMap || {})[id] === 'none' ? 'none' : ''), age = Math.round((Date.now() - s.at) / 60000);
      return '<div class="tpmsrow"><div class="v"><b>' + s.psi.toFixed(1) + ' psi · ' + Math.round(s.c) + '°C</b><small>' + s.kind + ' · ' + esc(id) + ' · 电池 ' + s.batt + ' · ' + (age < 1 ? '刚刚' : age + ' 分钟前') + '</small></div>'
        + W.map(([k, n]) => '<button data-id="' + esc(id) + '" data-tw="' + k + '"' + (w === k ? ' class="on"' : '') + '>' + n + '</button>').join('') + '</div>';
    }).join('');
    const raw = Object.values(this.raw).sort((a, b) => b.r - a.r).slice(0, 25);
    $('tpmsRaw').textContent = this.diag ? (raw.length ? raw.map(o => (o.n || '（没名字）') + '  ' + o.a + '  ' + o.r + 'dBm\n  厂商: ' + (o.m.join(' ') || '-') + (o.s.length ? '\n  服务: ' + o.s.join(' ') : '')).join('\n') : '侦测中…（还没收到任何蓝牙广播）') : '';
  }
};
window.onTpms = o => { try { o = typeof o === 'string' ? JSON.parse(o) : o; if (o && !o.err) Tpms.onAdv(o); } catch (e) {} };
setInterval(() => { if (CFG.tpmsOn) { Tpms.apply(); } if (Obd.st === 'on' && !Obd.fresh()) Obd.paint(); }, 60e3);
/* =====================================================================
   「显示」页：所有读得到的资料放在一起看（平板、车速、引擎 OBD、胎压、车内 ESP32），每秒更新
   ===================================================================== */
var Disp = {
  on() { return Pages.cur === 'hub' && $('sub-disp').classList.contains('on'); },
  card(name, v, unit, dg, cls, lim) {
    const has = v != null && v !== '' && !(typeof v === 'number' && !isFinite(v));
    return '<div class="dv' + (has ? '' : ' na') + (cls ? ' ' + cls : '') + '"' + (lim ? ' data-lim="' + lim + '"' : '') + '><b>' + (has ? (typeof v === 'number' ? v.toFixed(dg || 0) : esc(v)) : '--') + (unit ? '<small>' + unit + '</small>' : '') + '</b><span>' + name + '</span></div>';
  },
  grp(title, src, cards) { return '<div class="cardx card dgrp"><h3>' + title + (src ? '<span class="src">' + src + '</span>' : '') + '</h3><div class="dg">' + cards.join('') + '</div></div>'; },
  render() {
    if (!this.on()) return;
    const C = this.card.bind(this), sp = currentSpeed(), f = GPSS.fix, o = Obd.fresh() ? Obd.d : {}, hot = +CFG.obdHotC || 105;
    const T = S.tires || {}, N = { fl: '左前', fr: '右前', rl: '左后', rr: '右后' }, low = +CFG.tireLow || 30;
    const tc = {}; for (const id in Tpms.sensors) { const s = Tpms.sensors[id], w = Tpms.wheel(s); if (w) tc[w] = s; }
    let html = '';
    html += this.grp('车速 / 定位', sp.src ? '来源：' + sp.src : '', [
      C('车速', sp.v != null ? Math.round(sp.v) : null, 'km/h', 0, +CFG.limSpeed > 0 && sp.v > +CFG.limSpeed ? 'bad' : '', 'speed'), C('GPS 精准度', f && f.accuracy != null ? Math.round(f.accuracy) : null, 'm'),
      C('定位', GPSS.perm === 'denied' ? '没权限' : gpsLost() ? '信号丢失' : f ? '正常' : null), C('方向', f && f.heading != null && isFinite(f.heading) ? Math.round(f.heading) : null, '°')]);
    const LK = { coolant: 'coolant', rpm: 'rpm', iat: 'iat', volt: 'volt', fuel: 'fuel' };
    html += this.grp('引擎（OBD）', CFG.obdOn ? Obd.label() : '设置 → 车辆连接 打开', Obd.ITEMS.map(([k, pid, n, u, dg]) => {
      const v = o[k] != null ? +o[k] : null, cls = v == null ? '' : Limits.cls(k, v, o);
      return C(n, v, u, dg, cls, LK[k]);
    }).concat([C('平均油耗（这趟）', FuelAvg.tripAvg(), 'L/100km', 1), C('平均油耗（最近）', FuelAvg.recentAvg(), 'L/100km', 1)]));
    html += this.grp('胎压', CFG.tpmsOn ? '标准 36 psi' : '设置 → 车辆连接 打开', ['fl', 'fr', 'rl', 'rr'].map(k => C(N[k] + '胎压', T[k] != null ? +T[k] : null, 'psi', 1, T[k] != null && (T[k] < low || T[k] > Tires.HIGH) ? (T[k] < low - 6 ? 'bad' : 'warn') : '', 'tireP'))
      .concat(['fl', 'fr', 'rl', 'rr'].map(k => C(N[k] + '温度', tc[k] ? Math.round(tc[k].c) : null, '°C', 0, tc[k] && tc[k].c >= (+CFG.limTireT || 75) ? 'bad' : '', 'tireT'))));
    html += this.grp('车内（ESP32）', ESP.connected ? '已连接' : CFG.demo ? '演示' : '还没接 ESP32', [
      C('车内温度', S.temp, '°C', 1, S.temp != null && S.temp >= CFG.warnTemp ? 'bad' : '', 'cabin'), C('湿度', S.hum, '%'), C('车电池', S.volt, 'V', 1, S.volt != null && ESP.connected && S.volt < CFG.warnVolt ? 'bad' : '', 'batt'), C('车门', DOOR_KEYS.some(k => S.doors[k] === true) ? '有门开着' : DOOR_KEYS.some(k => S.doors[k] === false) ? '全关' : null),
      C('锁', S.locked == null ? null : S.locked ? '已锁' : '没锁'), C('排挡', S.gear)]);
    html += this.grp('平板', '', [
      C('平板温度', Battery.temp, '°C', 0, Battery.temp >= Heat.thr() + 5 ? 'bad' : Battery.temp >= Heat.thr() ? 'warn' : '', 'tab'), C('电量', $('battT').textContent.replace('%', '') || null, '%'),
      C('充电', $('batt').classList.contains('chg') ? '充电中' : '没在充'), C('网络', navigator.onLine === false ? '没有网络' : '已连接')]);
    $('dispBox').innerHTML = html;
  }
};
setInterval(() => Disp.render(), 1000);

/* =====================================================================
   仪表报警值：仪表页长按卡片就能改（只有设了有意义的才能改）
   电压比较聪明：熄火、发动那一下、引擎开着分开看，持续一段时间才算，也记住你车子平常的电压
   ===================================================================== */
var Limits = {
  /* key: [标题, [[CFG 键, 说明, 默认, 步长, 单位, 最小, 最大]…]] */
  DEF: {
    coolant: ['水温', [['obdHotC', '高过多少报警（语音 + 大字）', 105, 1, '°C', 90, 125]]],
    rpm: ['转速', [['limRpm', '高过多少提醒（你的红线是 6000）', 5700, 100, 'rpm', 3000, 7000]]],
    iat: ['进气温度', [['limIat', '高过多少提醒（持续 30 秒）', 60, 1, '°C', 35, 90]]],
    fuel: ['油量', [['limFuel', '低过多少提醒加油', 15, 1, '%', 5, 40]]],
    volt: ['电压（OBD）', [['vRunLo', '引擎开着：连续 60 秒低过（发电机可能没在充电）', 12.4, 0.1, 'V', 11.5, 13.5], ['vHi', '引擎开着：连续 10 秒高过（充电电压太高）', 15.2, 0.1, 'V', 14.6, 16],
      ['vOff', '熄火 1 分钟后低过（电瓶偏弱）', 12.0, 0.1, 'V', 11.0, 12.6], ['vCrank', '发动那一下最低低过（电瓶老了）', 9.6, 0.1, 'V', 8, 11]]],
    tireP: ['胎压', [['tireLow', '低过多少提醒（标准 36）', 30, 1, 'psi', 20, 35], ['tireHigh', '高过多少提醒', 42, 1, 'psi', 37, 50]]],
    tireT: ['胎温', [['limTireT', '高过多少提醒', 75, 1, '°C', 50, 100]]],
    cabin: ['车内温度', [['warnTemp', '高过多少提醒（注意小孩、宠物）', 45, 1, '°C', 30, 70]]],
    batt: ['车电池（ESP32）', [['warnVolt', '低过多少提醒', 11.8, 0.1, 'V', 10.5, 12.6]]],
    tab: ['平板温度', [['heatAtC', '到多少度开始过热省电（和设置里同一个）', 35, 0.5, '°C', 30, 50]]],
    speed: ['车速', [['limSpeed', '超过多少提醒（0 = 不提醒；和限速提醒分开）', 0, 5, 'km/h', 0, 160]]]
  },
  get(k, dflt) { const v = +CFG[k]; return isFinite(v) && CFG[k] !== '' && CFG[k] != null ? v : dflt; },
  cls(k, v, o) {
    if (k === 'coolant') { const h = this.get('obdHotC', 105); return v >= h ? 'bad' : v >= h - 7 ? 'warn' : ''; }
    if (k === 'rpm') return v >= this.get('limRpm', 5700) ? 'bad' : '';
    if (k === 'iat') return v >= this.get('limIat', 60) ? 'warn' : '';
    if (k === 'fuel') return v <= this.get('limFuel', 15) ? 'warn' : '';
    if (k === 'volt') return this.vState ? 'bad' : '';
    return '';
  },
  /* ---- 电压（OBD） ---- */
  vState: '', run: null, low: null, hi: null, offAt: null, buf: [], crank: null, base: store.get('voltBase', null),
  obd(d, say) {
    if (CFG.obdWarnCharge === false || d.volt == null) { this.vState = ''; return; }
    const now = Date.now(), v = +d.volt, on = d.rpm != null && d.rpm > 400;
    this.buf.push({ t: now, v }); this.buf = this.buf.filter(x => now - x.t < 12000);
    if (on && !this.run) { this.run = now; this.offAt = null; this.crank = { min: Math.min(...this.buf.map(x => x.v)), until: now + 3000 }; }
    if (!on && this.run) { this.run = null; this.offAt = now; this.low = this.hi = null; }
    if (this.crank) { this.crank.min = Math.min(this.crank.min, v); if (now > this.crank.until) { const m = this.crank.min; this.crank = null; if (m < this.get('vCrank', 9.6) && m > 5) say('crank', '发动时电压掉到 ' + m.toFixed(1) + ' 伏，电瓶可能老了，找时间检查'); } }
    let st = '';
    if (on && now - this.run > 15000) {                                      // 发动 15 秒后才看
      const lo = this.get('vRunLo', 12.4), hiV = this.get('vHi', 15.2);
      this.low = v < lo ? (this.low || now) : null; this.hi = v > hiV ? (this.hi || now) : null;
      if (this.low && now - this.low > 60000) { st = '引擎开着电压一直只有 ' + v.toFixed(1) + ' V：发电机可能没在充电（皮带 / 发电机）'; say('chg', '电压一直只有 ' + v.toFixed(1) + ' 伏，发电机可能没在充电，尽快检查'); }
      if (this.hi && now - this.hi > 10000) { st = '充电电压太高 ' + v.toFixed(1) + ' V（调压器可能有问题，会伤电瓶）'; say('chgHi', '充电电压太高，' + v.toFixed(1) + ' 伏，尽快检查'); }
      // 记住平常开车时的电压；比平常低很多（低 1.2 V 以上、持续 2 分钟）也提醒
      if (v >= lo && v <= hiV) { this.base = this.base == null ? v : this.base * 0.995 + v * 0.005; if (!this._bs || now - this._bs > 60000) { this._bs = now; store.set('voltBase', Math.round(this.base * 100) / 100); } }
      if (this.base != null && v < this.base - 1.2) { this.dip = this.dip || now; if (now - this.dip > 120000 && !st) { st = '电压比平常低很多（平常约 ' + this.base.toFixed(1) + ' V，现在 ' + v.toFixed(1) + ' V）'; say('dip', '电压比平常低很多，留意一下充电系统'); } } else this.dip = null;
    }
    if (!on && this.offAt && now - this.offAt > 60000 && v < this.get('vOff', 12.0) && v > 5) { st = '熄火时电瓶只有 ' + v.toFixed(1) + ' V，偏弱'; say('weak', '电瓶电压只有 ' + v.toFixed(1) + ' 伏，偏弱，找时间检查'); }
    this.vState = st;
    // 其他（不用语音，只弹提醒）
    const tw = (k, t) => { if (now - (this.tw && this.tw[k] || 0) < 600e3) return; (this.tw = this.tw || {})[k] = now; toast(t, 6000, 'warn'); };
    if (on && d.rpm >= this.get('limRpm', 5700)) tw('rpm', '转速 ' + Math.round(d.rpm) + '，快到红线了');
    if (d.iat != null && d.iat >= this.get('limIat', 60)) { this.iatAt = this.iatAt || now; if (now - this.iatAt > 30000) tw('iat', '进气温度很高 ' + Math.round(d.iat) + '°C'); } else this.iatAt = null;
    if (d.fuel != null && d.fuel <= this.get('limFuel', 15)) tw('fuel', '油不多了：剩约 ' + Math.round(d.fuel) + '%，找油站加油');
  },
  /* 车速（不看限速，就是你自己设的上限） */
  speed(v) {
    const L = this.get('limSpeed', 0); if (!(L > 0) || v == null) return;
    if (v > L) { this.spAt = this.spAt || Date.now(); if (Date.now() - this.spAt > 3000 && Date.now() - (this.spTold || 0) > 60000) { this.spTold = Date.now(); try { chime('over'); } catch (e) {} toast('车速 ' + Math.round(v) + '，超过你设的 ' + L, 4000, 'warn'); } } else this.spAt = null;
  },
  /* 长按卡片：改报警值 */
  edit(key) {
    const D = this.DEF[key]; if (!D) { toast('这个不用设报警', 1800); return; }
    if (key === 'tab' && CFG.heatAt !== 'c') { CFG.heatAtC = Heat.thr(); }
    this.key = key;
    NavSheet.open('lim', D[0] + ' · 报警值');
    this.paintEdit();
  },
  paintEdit() {
    const D = this.DEF[this.key]; if (!D) return;
    $('nsBody').innerHTML = '<div class="limed">' + D[1].map(([k, t, df, st, u]) => {
      const v = this.get(k, df);
      return '<div class="lrow"><div class="lt">' + esc(t) + '</div><div class="lc"><button data-lim-d="' + k + '" data-s="-1">−</button><b>' + (st < 1 ? v.toFixed(1) : v) + '<small>' + u + '</small></b><button data-lim-d="' + k + '" data-s="1">+</button></div></div>';
    }).join('') + '<div class="row" style="margin-top:1.6vh"><button class="pbtn" data-lim-reset="1">恢复默认</button></div></div>';
  },
  step(k, dir) {
    const D = this.DEF[this.key], r = D && D[1].find(x => x[0] === k); if (!r) return;
    const [, , df, st, , mn, mx] = r, v = clamp(Math.round((this.get(k, df) + dir * st) / st) * st, mn, mx);
    CFG[k] = st < 1 ? Math.round(v * 10) / 10 : v;
    if (k === 'obdHotC' || k === 'tireLow') CFG[k] = String(CFG[k]);
    if (k === 'heatAtC') { CFG.heatAt = 'c'; try { Heat.onTemp(Battery.temp); } catch (e) {} }
    saveCfg(); this.paintEdit(); try { Tires.render(); Disp.render(); } catch (e) {}
  },
  reset() { const D = this.DEF[this.key]; if (!D) return; D[1].forEach(([k, , df]) => { CFG[k] = k === 'obdHotC' || k === 'tireLow' ? String(df) : df; }); if (this.key === 'tab') CFG.heatAt = '35'; saveCfg(); this.paintEdit(); }
};
(() => {
  let t = 0;
  $('dispBox').addEventListener('pointerdown', e => { const c = e.target.closest('.dv'); if (!c) return; const k = c.dataset.lim; c.classList.add('pressing'); t = setTimeout(() => { c.classList.remove('pressing'); Limits.edit(k); }, 600); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => $('dispBox').addEventListener(ev, () => { clearTimeout(t); document.querySelectorAll('.dv.pressing').forEach(x => x.classList.remove('pressing')); }));
  $('dispBox').addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-lim-d]'); if (b) { Limits.step(b.dataset.limD, +b.dataset.s); return; }
    if (e.target.closest('[data-lim-reset]')) Limits.reset();
  });
})();

/* =====================================================================
   OBD 自动算平均油耗：每次收到资料就把「这几秒用了多少油、走了多少公里」加起来
   · 一趟 = 引擎开着到熄火超过 5 分钟；最近几趟（约 300 公里内）的平均 → 自动更新设置里的油耗
   ===================================================================== */
var FuelAvg = {
  trip: store.get('fuelTrip', null), hist: store.get('fuelHist', []), last: 0, offAt: 0,
  tick(d) {
    const now = Date.now(), dt = this.last ? Math.min(5, (now - this.last) / 1000) : 0; this.last = now;
    const on = d.rpm != null && d.rpm > 400;
    if (!on) { if (!this.offAt) this.offAt = now; if (this.trip && now - this.offAt > 300000) this.close(); return; }
    this.offAt = 0;
    if (d.lph == null || d.speed == null || dt <= 0) return;
    if (!this.trip) this.trip = { at: now, L: 0, km: 0 };
    this.trip.L += d.lph * dt / 3600; this.trip.km += d.speed * dt / 3600;
    if (!this._sv || now - this._sv > 30000) { this._sv = now; store.set('fuelTrip', this.trip); this.apply(); }
  },
  close() {
    const t = this.trip; this.trip = null; store.set('fuelTrip', null);
    if (t && t.km >= 2) { this.hist.push({ at: t.at, L: Math.round(t.L * 1000) / 1000, km: Math.round(t.km * 100) / 100 }); if (this.hist.length > 40) this.hist.shift(); store.set('fuelHist', this.hist); }
    this.apply();
  },
  tripAvg() { const t = this.trip; return t && t.km >= 1 ? t.L / t.km * 100 : null; },
  recent() {
    let L = 0, km = 0; const all = this.hist.slice().reverse();
    if (this.trip && this.trip.km >= 1) { L += this.trip.L; km += this.trip.km; }
    for (const h of all) { if (km >= 300) break; L += h.L; km += h.km; }
    return { L, km };
  },
  recentAvg() { const r = this.recent(); return r.km >= 5 ? r.L / r.km * 100 : null; },
  /* 自动更新设置里的油耗（至少有 30 公里的资料、而且数字合理才用） */
  apply() {
    if (CFG.fuelAuto === false) return;
    const r = this.recent(); if (r.km < 30) return;
    const a = Math.round(r.L / r.km * 1000) / 10;
    if (a >= 2.5 && a <= 20 && Math.abs(a - (+CFG.fuelCons || 0)) >= 0.1) { CFG.fuelCons = a; saveCfg(); }
  },
  label() { const a = this.recentAvg(), r = this.recent(); return a != null ? '最近 ' + Math.round(r.km) + ' 公里平均 ' + a.toFixed(1) + ' L/100km' : '还在收集资料（开满 30 公里后自动更新）'; }
};
/* 拖动进度条换位置（特斯拉式：按住出现小圆点和时间，放手才跳） */
var Seek = {
  on: false, frac: 0,
  at(e) { const r = $('mProgBar').getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1); },
  show() {
    $('mProg').style.transform = 'scaleX(' + this.frac.toFixed(4) + ')'; $('mProgBar').style.setProperty('--f', this.frac.toFixed(4));
    const t = Math.round(this.frac * MEDIA.duration), mm = Math.floor(t / 60), ss = t % 60;
    $('mProgT').textContent = mm + ':' + pad2(ss); $('mProgT').style.left = (this.frac * 100).toFixed(2) + '%';
  }
};
$('mProgBar').addEventListener('pointerdown', e => {
  if (!MEDIA.has || !(MEDIA.duration > 0)) return;
  Seek.on = true; Seek.frac = Seek.at(e); $('mProgBar').classList.add('seek'); Seek.show();
  try { $('mProgBar').setPointerCapture(e.pointerId); } catch (_) {}
  e.preventDefault(); e.stopPropagation();
});
$('mProgBar').addEventListener('pointermove', e => { if (Seek.on) { Seek.frac = Seek.at(e); Seek.show(); } });
const seekEnd = e => {
  if (!Seek.on) return; Seek.on = false; $('mProgBar').classList.remove('seek');
  const sec = Seek.frac * MEDIA.duration; MEDIA.position = sec; MEDIA.posAt = Date.now(); if (window.Lyrics) Lyrics.paint(true);
  const b = BRIDGE(); if (b && b.mediaSeek) { try { b.mediaSeek(sec); } catch (_) {} }
  renderMedia();
};
$('mProgBar').addEventListener('pointerup', seekEnd); $('mProgBar').addEventListener('pointercancel', seekEnd);
/* 一键播放用的音乐应用：快捷应用里有同包名的就用它（带「嵌入」设置），否则按包名直接开 */
function musicApp() {
  const pkg = CFG.musicPkg || YTM_PKG;
  return CFG.apps.find(a => a.pkg === pkg) || { name: /youtube\.music/.test(pkg) ? 'YT Music' : '音乐', pkg, embed: EMBED_DEFAULT_PKGS.includes(pkg) };
}
/* 音乐卡空白时按 ▶：先发「播放」键（系统会交给上次播放的 app 续播）；2.5 秒还没开始，就打开音乐 app 再按一次播放 */
let _quickT = null;
function quickPlay() {
  const b = BRIDGE();
  if (!b || !b.mediaCommand) { toast('需要 APK 桥接才能控制音乐'); return; }
  try { b.mediaCommand('play'); } catch (e) {}
  toast('正在播放…', 1500);
  clearTimeout(_quickT);
  // 每 0.3 秒看一次：开始播了就停。音乐 app 刚被叫醒就多等一会儿（最多 7 秒），中间再按一次播放；
  // 还是没播：只提示，不自动弹出音乐 app 的页面（要看页面就点专辑封面）
  // 同时像蓝牙耳机一样直接把播放键发给音乐 app（不打开它的画面）
  MusicWake.key('play');
  // 3 秒还没播（很少见）：自动把音乐 app 打开、按播放，开始播了就收起窗口
  const t0 = Date.now();
  const tick = () => {
    if (MEDIA.playing) return;
    if (Date.now() - t0 < 3000) { _quickT = setTimeout(tick, 300); return; }
    MusicWake.run(true);
  };
  _quickT = setTimeout(tick, 300);
}
/* 叫醒音乐 app：在左边打开它的窗口 →（要播的话）等它准备好按播放 → 开始播了 / 预热完就自己收起来，音乐照样在后面播
   · play=true：按 ▶ 时用；最多等 15 秒，还没播就留着窗口让你自己点
   · 你中途自己关掉窗口、或在里面换了别的 app，就不再动它 */
const MusicWake = {
  busy: false,
  /* 播放键直接发给音乐 app；返回找到几个接收器（0 = 不支持 / 旧 APK） */
  key(cmd) { const b = BRIDGE(); try { return b && b.mediaButtonTo ? +b.mediaButtonTo(musicApp().pkg, cmd || 'play') || 0 : 0; } catch (e) { return 0; } },
  run(play) {
    const b = BRIDGE(); if (!b || !b.mediaCommand || this.busy) return;
    const app = musicApp();
    if (Embed.on) { if (play) { try { b.mediaCommand('play'); } catch (e) {} } return; }      // 窗口已经开着：直接按播放
    this.busy = true; const t0 = Date.now(); let lastPlay = 0, seenOn = false;
    if (play) toast('正在启动 ' + app.name + '…', 2500);
    openApp(app);
    const done = (close, msg) => {
      clearInterval(this._t); this.busy = false;
      if (msg) toast(msg, 3500);
      if (close) setTimeout(() => { if (Embed.on && Embed.pkg === app.pkg) Embed.close(); }, play ? 1200 : 200);
    };
    this._t = setInterval(() => {
      const el = Date.now() - t0;
      if (Embed.on) seenOn = true;
      if (seenOn && (!Embed.on || Embed.pkg !== app.pkg)) { done(false); return; }                // 你自己关掉了 / 换了别的
      if (!play) { if (el > (MEDIA.has ? 2500 : 5000)) done(true); return; }
      if (MEDIA.playing) { done(true); return; }
      if (el > 1500 && Date.now() - lastPlay > 1500) { lastPlay = Date.now(); try { b.mediaCommand('play'); } catch (e) {} }
      if (el > 15000) done(false, app.name + ' 还没开始播：在窗口里点一下播放');
    }, 400);
  }
};
/* 告诉 APK 音乐卡只连这个应用 */
function syncMusicPkg() { const b = BRIDGE(); if (b && b.setMusicPackage) try { b.setMusicPackage(CFG.musicPkg || YTM_PKG); } catch (e) {} if (b && b.setExternalNavSplit) try { b.setExternalNavSplit(CFG.navSplit !== false); } catch (e) {} if (b && b.setBackGuard) try { b.setBackGuard(CFG.backGuard !== false); } catch (e) {} if (b && b.setChatPlaces) try { b.setChatPlaces(CFG.chatPlaces !== false); } catch (e) {} }
/* 防全屏（无障碍服务）的状态 */
var BackGuard = {
  on() { const b = BRIDGE(); try { return !!(b && b.backGuardOn && b.backGuardOn()); } catch (e) { return false; } },
  paint() {
    const el = $('bgState'); if (!el) return;
    const b = BRIDGE(), on = this.on(); let info = ''; try { info = b && b.backGuardInfo ? b.backGuardInfo() : ''; } catch (e) {}
    el.textContent = on ? '已打开 ✓ · ' + (info || '还没有拦过') : '还没打开：点「去打开」，在列表里找「Bezza Dash 防全屏」打开';
    $('bgGo').style.display = on ? 'none' : ''; $('bgInfo').style.display = on ? 'none' : '';
  }
};
/* 没授权「读取正在播放」时，点音乐卡文字直接去授权页 */
/* 点音乐卡（歌名 / 封面）：打开 YT Music（覆盖层从地图下面弹上来）；还没授权「读取正在播放」时先弹权限引导 */
function onMediaCardTap() {
  const b = BRIDGE(); let ok = true; try { if (b && b.hasNotificationAccess) ok = b.hasNotificationAccess(); } catch (e) {}
  if (b && !ok && typeof Perm !== 'undefined') { Perm.later = false; Perm.render(); return; }
  if (Date.now() - (Embed._tapClose || 0) < 800) return;            // 挡板刚收起 YT：挡板一消失，平板会把同一下点击再交给封面，别又打开
  if (Embed.on) { Embed.close(false); return; }                     // YT 已经弹出来：再点一次封面 = 收起
  openApp(musicApp());
}
$('media').querySelector('.tt').addEventListener('click', () => {      // 歌名：不打开音乐 app（只有专辑封面才打开）；还没授权时照样弹授权引导
  const b = BRIDGE(); let ok = true; try { if (b && b.hasNotificationAccess) ok = b.hasNotificationAccess(); } catch (e) {}
  if (b && !ok && typeof Perm !== 'undefined') { Perm.later = false; Perm.render(); }
});
$('media').querySelector('.art').addEventListener('click', onMediaCardTap);
function mediaCmd(c) {
  const b = BRIDGE();
  if (c === 'toggle' && !MEDIA.has) { quickPlay(); return; }
  if (c === 'toggle') c = MEDIA.playing ? 'pause' : 'play';
  if (b && b.mediaCommand) { try { b.mediaCommand(c); } catch (e) {} } else toast('需要 APK 桥接才能控制音乐');
}
setInterval(() => {                                               // 进度条：按真正过去的时间算（以前每秒 +1 会慢慢落后，歌词就对不上）
  if (MEDIA.playing && MEDIA.duration > 0) { const n = Date.now(); MEDIA.position = Math.min(MEDIA.duration, MEDIA.position + (n - MEDIA.posAt) / 1000); MEDIA.posAt = n; renderMedia(); }
}, 1000);
/* =====================================================================
   歌词：LRCLIB（免费、开放的歌词库，有时间轴）
   · 音乐卡歌名下面一直显示现在这一句；点一下展开整页歌词（跟着唱到哪里滚到哪里，点一句跳到那里）
   · YouTube 的歌名常带「【】《歌詞》官方 MV」之类，先清理再找；找不到就不显示
   ===================================================================== */
var Lyrics = {
  key: '', lines: null, plain: '', cur: -1, busy: false, cache: store.get('lyrCache', {}),
  off: store.get('lyrOff', {}),                                     // 每首歌自己调过的快慢（秒）——手动的最优先
  auto: store.get('lyrAuto', {}),                                   // 听歌声自动对准的结果（下次放同一首马上用）
  raw() { return MEDIA.position + (MEDIA.playing && MEDIA.posAt ? (Date.now() - MEDIA.posAt) / 1000 : 0); },
  /* 时长差：视频版比歌词库的版本长 3~25 秒，多半是 MV 前面多了一段 → 歌词整体往后挪 */
  durOff() { const d = this.info && this.info.dur; if (!d || !(MEDIA.duration > 0)) return 0; const x = MEDIA.duration - d; return x >= 3 && x <= 25 ? -Math.round(x * 10) / 10 : 0; },
  src() { return this.key in this.off ? 'hand' : this.auto[this.key] ? 'audio' : window.LyrSync && LyrSync.tmp != null && LyrSync.key === this.key ? 'tmp' : this.durOff() ? 'dur' : ''; },
  offset() { const s = this.src(); return s === 'hand' ? this.off[this.key] : s === 'audio' ? this.auto[this.key].a : s === 'tmp' ? LyrSync.tmp : s === 'dur' ? this.durOff() : 0; },
  now() { return this.raw() + this.offset(); },
  setHand(v) {
    if (!this.key) return;
    this.off[this.key] = Math.round(v * 100) / 100;
    const ks = Object.keys(this.off); if (ks.length > 80) delete this.off[ks[0]];
    store.set('lyrOff', this.off); LyrSync.stop(); this.showOff(); this.paint(true);
  },
  nudge(d) { this.setHand(this.offset() + d); },
  reAuto() { delete this.off[this.key]; delete this.auto[this.key]; store.set('lyrOff', this.off); store.set('lyrAuto', this.auto); LyrSync.reset(); LyrSync.done = {}; this.showOff(); this.paint(true); toast('重新自动对拍：听歌声对准中…'); },
  offText() {
    const s = this.src(), v = this.offset(), sec = x => (x > 0 ? '提早 ' : '延后 ') + Math.abs(x).toFixed(1) + ' 秒';
    if (s === 'hand') return '手动对拍' + (Math.abs(v) >= 0.05 ? ' · ' + sec(v) : '');
    if (s === 'audio') return '已听歌声对准' + (Math.abs(v) >= 0.05 ? ' · ' + sec(v) : '');
    if (s === 'tmp') return '听歌声对准中' + (Math.abs(v) >= 0.05 ? ' · 先' + sec(v) : '');
    if (LyrSync.running && LyrSync.st === 'on') return '正在听歌声对拍…' + (s === 'dur' ? '（先按时长调了 ' + Math.abs(v).toFixed(1) + ' 秒）' : '');
    if (s === 'dur') return '已按时长自动调 ' + Math.abs(v).toFixed(1) + ' 秒';
    return '';
  },
  showOff() {
    const v = this.offset(), el = $('lyrOffV'); if (el) el.textContent = Math.abs(v) >= 0.05 ? (v > 0 ? '提早 ' : '延后 ') + Math.abs(v).toFixed(1) + ' 秒' : '对拍';
    const b = $('lyrSync'); if (b) b.classList.toggle('adj', this.src() === 'hand');
    const t = this.offText(); if ($('lfSt')) $('lfSt').textContent = t;
    if (t !== this._ot) { this._ot = t; const a = $('lsAut'); if (a) { a.textContent = t; clearTimeout(this._otT); this._otT = setTimeout(() => { a.textContent = ''; }, 6000); } }
  },
  clean(t) {
    return String(t || '').replace(/[（(\[【《「『]?\s*(官方|官方版|完整版|高音質|高音质|動態歌詞|动态歌词|歌詞版|歌词版|歌詞|歌词|字幕|Lyrics?( Video)?|Official( Music)?( Video| MV| Audio)?|MV|HD|4K|Audio|Live|純音樂|纯音乐|Pinyin|拼音)\s*[）)\]】》」』]?/gi, ' ')
      .replace(/\s*[|｜]\s*.*$/, '').replace(/\s+/g, ' ').trim();
  },
  /* 从 YouTube 的标题 / 频道名猜出 [歌名, 歌手] 的几种组合，按顺序试 */
  guesses() {
    const T = this.clean(MEDIA.title), A = this.clean(MEDIA.artist).replace(/\s*-\s*Topic$/i, '').replace(/(VEVO|Official|官方频道|官方頻道)$/i, '').trim();
    const g = [], cjk = x => /[㐀-鿿]/.test(x) ? x.replace(/\s+[A-Za-z][A-Za-z .&']*$/, '').trim() : x;   // 「周杰倫 Jay Chou」→「周杰倫」
    const add = (t, a) => { t = cjk((t || '').trim()); a = cjk((a || '').trim()); if (t && !g.some(x => x[0] === t && x[1] === a)) g.push([t, a]); };
    const br = T.match(/[【\[《「]([^】\]》」]+)[】\]》」]/), rest = T.replace(/[【\[《「][^】\]》」]*[】\]》」]/g, ' ').replace(/\s+/g, ' ').trim();
    const dash = T.split(/\s+[-–—]\s+/);
    const realArtist = A && !/\d{3,}|lyric|music|channel|音乐|音樂|歌词|歌詞/i.test(MEDIA.artist);
    if (dash.length >= 2) { add(dash[1], dash[0]); add(dash[0], dash[1]); }
    if (br) { add(br[1].replace(/\s+[A-Za-z][A-Za-z ]*$/, ''), rest); add(rest, br[1]); }
    add(T, realArtist ? A : '');
    return g.slice(0, 4);
  },
  onMedia() {
    if (!MEDIA.has || !MEDIA.title) { this.paint(true); return; }
    const k = MEDIA.title + '|' + MEDIA.artist;
    if (k === this.key) { this.paint(); return; }
    this.key = k; this.lines = null; this.plain = ''; this.cur = -1; this.info = null; if (window.LyrSync) LyrSync.reset(); this.paint(true);
    if (this.cache[k]) { this.set(this.cache[k]); return; }
    clearTimeout(this.t); this.t = setTimeout(() => this.find(k), 600);          // 切歌很快时不要每首都查
  },
  async find(k) {
    const dur = MEDIA.duration;
    let best = null;
    for (const [t, a] of this.guesses()) {
      if (k !== this.key) return;
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 7000);
        const r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams(Object.assign({ track_name: t }, a ? { artist_name: a } : {})), { signal: ctl.signal });
        clearTimeout(to);
        const arr = await r.json();
        if (Array.isArray(arr) && arr.length) {
          const sc = x => (x.syncedLyrics ? 0 : 1000) + (dur > 0 && x.duration ? Math.abs(x.duration - dur) : 30);
          const pick = arr.filter(x => x.syncedLyrics || x.plainLyrics).sort((x, y) => sc(x) - sc(y))[0];
          if (pick && (!best || sc(pick) < sc(best))) best = pick;
          if (best && best.syncedLyrics && (!dur || Math.abs((best.duration || dur) - dur) < 3)) break;   // 够好了，不用再试
        }
      } catch (e) {}
    }
    if (k !== this.key) return;
    const d = best ? { s: best.syncedLyrics || '', p: best.plainLyrics || '', n: best.trackName || '', a: best.artistName || '', dur: best.duration || 0 } : { none: 1 };
    this.cache[k] = d; const ks = Object.keys(this.cache); if (ks.length > 40) delete this.cache[ks[0]];
    try { store.set('lyrCache', this.cache); } catch (e) {}
    this.set(d);
  },
  set(d) {
    this.info = d;
    this.lines = d.s ? d.s.split(/\n/).map(l => { const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/); return m ? { t: +m[1] * 60 + +m[2], x: m[3] } : null; }).filter(x => x && x.x) : null;
    this.plain = !this.lines && d.p ? d.p : '';
    this.cur = -1; this.showOff(); this.paint(true); if (this.isOpen()) this.renderList(); if (this.fullOn()) this.renderFull();
  },
  has() { return !!(this.lines && this.lines.length) && MEDIA.has; },
  idx() { const L = this.lines; if (!L) return -1; const t = this.now() + 0.25; let i = -1; for (let k = 0; k < L.length && L[k].t <= t; k++) i = k; return i; },
  /* 样式：''=自动（主页=中间大字，其他页=顶栏）/ top 只要顶栏 / spot 只要主页大字 / card 只在音乐卡 / off 关掉 */
  MODES: [['', '自动', '主页中间大字，切到别的页就放顶栏'], ['top', '只要顶栏', '每一页最上面一条'], ['spot', '只要主页大字', '车子上方三行'], ['card', '只在音乐卡', '音乐卡歌名下面一行'], ['ktv', 'KTV', '底部两行大字，一左一右，唱到的字变蓝'], ['full', '全屏', '停车时整个屏幕都是歌词，开车自动收起，停下来又打开'], ['off', '关掉歌词', '']],
  mode() { return CFG.lyrMode || ''; },
  /* 音乐卡右上角按钮：小屏幕图示 = 歌词出现在屏幕哪里 */
  GLYPH: { '': '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M6 8h12" opacity=".55"/><path d="M7 13h10" stroke-width="2.6"/>',
    top: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M6 8h12" stroke-width="2.6"/>',
    spot: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M6 12h12" stroke-width="2.6"/>',
    card: '<rect x="2" y="4" width="20" height="16" rx="3"/><rect x="6" y="13" width="12" height="4" rx="1.2" fill="currentColor" stroke="none"/>',
    ktv: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M5 12h9" stroke-width="2.4"/><path d="M10 16h9" stroke-width="2.4" opacity=".6"/>',
    full: '<rect x="2" y="4" width="20" height="16" rx="3" fill="currentColor" fill-opacity=".35"/><path d="M6 10h12M6 14h9" stroke-width="2.2"/>',
    off: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M3 21L21 3"/>' },
  SHORT: { '': '自动', top: '顶栏', spot: '大字', card: '卡片', ktv: 'KTV', full: '全屏', off: '关' },
  paintBtn() {
    const m = this.mode(), b = $('mLyrBtn'); if (!b || b.dataset.m === m) return;
    b.dataset.m = m; $('mLyrIc').innerHTML = this.GLYPH[m] || this.GLYPH['']; $('mLyrN').textContent = this.SHORT[m] || '自动'; b.classList.toggle('off', m === 'off');
  },
  /* 点一下：自动 → 顶栏 → 大字 → 卡片 → 关 → 自动… */
  cycle() {
    const order = this.MODES.map(x => x[0]), i = order.indexOf(this.mode()), m = order[(i + 1) % order.length];
    this.setMode(m);
    const d = this.MODES.find(x => x[0] === m);
    if (m === 'full' && !this.moving() && this.has()) this.openFull();
    toast('歌词：' + d[1] + (d[2] ? '（' + d[2] + '）' : '') + (m !== 'off' && MEDIA.has && !this.has() ? ' · 这首歌没找到歌词' : '') + ' · 再点换下一个');
  },
  setMode(m) {
    const was = this.mode(); CFG.lyrMode = m; saveCfg(); this._still = 0;
    if (was === 'ktv' && m !== 'ktv' && this.isOpen()) { this._quiet = 1; this.close(); this._quiet = 0; }
    if (was === 'full' && m !== 'full' && this.fullOn()) { this._quiet = 1; this.closeFull(); this._quiet = 0; } this.paint(true); if (window.Settings && Settings.refresh && Pages.cur === 'hub') try { Settings.refresh(); } catch (e) {} },
  place() {
    this.paintBtn();
    const has = this.has(), m0 = this.mode(), home = Pages.cur === 'home', full = this.fullOn();
    if (m0 === 'ktv' && has && !this.isOpen() && !full) { this._quiet = 1; this.open(true); this._quiet = 0; }   // KTV 模式：每一页都在底部
    if (m0 === 'full' && has && !full) {                           // 全屏模式：停下来 3 秒就打开（开车时先像「自动」那样显示）
      if (this.moving()) this._still = 0; else if (!this._still) this._still = Date.now(); else if (Date.now() - this._still > 3000) { this._still = 0; this.openFull(); return; }
    }
    const m = m0 === 'full' ? '' : m0;
    const spot = has && !full && home && (m === '' || m === 'spot'), top = has && !full && (m === 'top' || (m === '' && !home)), card = has && m === 'card';
    document.body.classList.toggle('lyspot', spot);
    $('lyrTop').parentNode.classList.toggle('lyr', top);
    $('lyrTop').classList.toggle('pause', !MEDIA.playing);
    $('media').classList.toggle('haslyr', card);
    this.vis = { spot, top, card };
    if (spot && MEDIA.playing) this.fillLoop();
  },
  paint(force) {
    this.place();
    if (!this.has()) { $('mLyr').textContent = ''; this.cur = -1; return; }
    const i = this.idx(), L = this.lines;
    if (this.fullOn()) this.fullTick();
    if (i === this.cur && !force) return;
    this.cur = i;
    const txt = i >= 0 ? L[i].x : '♪ ' + L[0].x;
    const els = [$('mLyr'), $('lyrTopL')];
    els.forEach(el => el.classList.add('fade'));
    $('lyrSpot').classList.add('fade');
    clearTimeout(this._ft); this._ft = setTimeout(() => {
      els.forEach(el => { el.textContent = txt; el.classList.remove('fade'); });
      $('lsP0').textContent = i > 0 ? L[i - 1].x : '';
      $('lsP1').textContent = txt; $('lsP1').style.setProperty('--p', '0%');
      $('lsP2').textContent = L[i + 1] ? L[i + 1].x : '';
      $('lyrSpot').classList.remove('fade');
    }, 120);
    const who = (this.info && this.info.n) || MEDIA.title, ar = (this.info && this.info.a) || MEDIA.artist;
    $('lyrTopS').textContent = who; $('lsWho').textContent = '♪ ' + who + (ar ? ' · ' + ar : '');
    const art = MEDIA.art || ''; if ($('lyrTopCv').dataset.a !== art) { $('lyrTopCv').dataset.a = art; $('lyrTopCv').style.backgroundImage = art ? 'url("' + art + '")' : ''; }
    if (this.isOpen()) this.hl();
    if (this.fullOn()) this.hlFull();
  },
  /* 唱到哪个字：从左到右慢慢变蓝（没有逐字时间，就按这一句的长短平均分） */
  prog() {
    const L = this.lines, i = this.idx(); if (!L || i < 0) return 0;
    const t0 = L[i].t, t1 = L[i + 1] ? L[i + 1].t : t0 + 5, dur = Math.max(0.6, Math.min(t1 - t0, 12) * 0.92);
    return Math.max(0, Math.min(1, (this.now() - t0) / dur));
  },
  fillLoop() {
    if (this._fl) return;
    let last = 0;
    const step = ts => {
      if (!this.vis || !this.vis.spot || !MEDIA.playing || document.hidden) { this._fl = 0; return; }
      if (ts - last > 50) { last = ts; $('lsP1').style.setProperty('--p', (this.prog() * 100).toFixed(1) + '%'); }
      this._fl = requestAnimationFrame(step);
    };
    this._fl = requestAnimationFrame(step);
  },
  /* KTV 模式：两行交替（第 1 句在上左、第 2 句在下右…），唱到的字一点一点变蓝 */
  ktvOn() { return this.isOpen() && $('lyrPop').classList.contains('ktv'); },
  setKtv(on) {
    $('lyrPop').classList.toggle('ktv', on); store.set('lyrKtv', on);
    if (this.isOpen()) $('askBg').classList.toggle('show', !on || $('askBox').classList.contains('show'));   // KTV：不盖暗色底，后面的地图照样看得到
    this.ktvKey = null; if (on) this.ktvLoop();
  },
  ktvLoop() {
    cancelAnimationFrame(this._kr);
    const step = () => { if (!this.ktvOn()) return; this.ktvPaint(); this._kr = requestAnimationFrame(step); };
    this._kr = requestAnimationFrame(step);
  },
  ktvPaint() {
    const P = $('lyrKtv').children, L = this.lines;
    if (!L || !L.length) {
      const msg = this.plain ? '这首歌只有没时间轴的歌词' : (this.info && this.info.none ? '暂无歌词' : '正在找歌词…');
      if (this.ktvKey !== msg) { this.ktvKey = msg; P[0].textContent = msg; P[1].textContent = ''; P[0].className = 'k0 wait'; P[1].className = 'k1'; }
      return;
    }
    const i = this.idx(), cur = Math.max(0, i), nx = cur + 1;
    const a = cur % 2, b = 1 - a, key = this.key + '#' + cur;
    if (this.ktvKey !== key) {
      this.ktvKey = key;
      P[a].textContent = L[cur].x; P[b].textContent = L[nx] ? L[nx].x : '';
      P[a].className = 'k' + a + ' on'; P[b].className = 'k' + b + ' wait';
    }
    P[a].style.setProperty('--p', (this.prog() * 100).toFixed(1) + '%');
  },
  isOpen() { return $('lyrPop').classList.contains('show'); },
  open(ktv) {
    if (!MEDIA.has) return;
    $('lyrT').textContent = (this.info && this.info.n) || MEDIA.title; $('lyrA').textContent = (this.info && this.info.a) || MEDIA.artist;
    this.renderList(); this.showOff(); $('lyrPop').classList.add('show'); $('askBg').classList.add('show');
    this.setKtv(ktv != null ? ktv : !!store.get('lyrKtv', false));
    this.cur = -2; this.paint(true);
  },
  close() {
    if (this.mode() === 'ktv' && !this._quiet && this.isOpen()) { CFG.lyrMode = ''; saveCfg(); toast('歌词：自动（KTV 关掉了）'); }   // 自己关掉 KTV = 不要这个模式
    $('lyrPop').classList.remove('show'); if (!$('askBox').classList.contains('show')) $('askBg').classList.remove('show'); },
  listHtml() {
    if (this.lines && this.lines.length) return this.lines.map((l, i) => '<p data-li="' + i + '">' + esc(l.x) + '</p>').join('');
    if (this.plain) return this.plain.split(/\n/).map(x => '<p>' + esc(x) + '</p>').join('');
    return '<div class="msg">' + (this.info && this.info.none ? '暂无歌词' : '正在找歌词…') + '</div>';
  },
  renderList() { $('lyrList').innerHTML = this.listHtml(); this.hl(true); },
  hl(jump) {
    const box = $('lyrList'), ps = box.querySelectorAll('p[data-li]'); if (!ps.length) return;
    ps.forEach(p => p.classList.toggle('on', +p.dataset.li === this.cur));
    const p = ps[Math.max(0, this.cur)]; if (!p) return;
    const y = p.offsetTop - box.clientHeight / 2 + p.offsetHeight / 2;
    if (jump) { box.style.scrollBehavior = 'auto'; box.scrollTop = y; box.style.scrollBehavior = ''; } else if (!this.touching) box.scrollTop = y;
  },
  seek(t) {
    const b = BRIDGE();
    if (b && b.mediaSeek) { try { b.mediaSeek(Math.max(0, t)); MEDIA.position = Math.max(0, t); MEDIA.posAt = Date.now(); LyrSync.reset(); this.paint(true); } catch (err) {} }
    else toast('需要 APK 桥接才能跳到那一句');
  },
  /* 点一句跳到那里唱：歌词时间要换回音乐 app 的时间（减掉对拍的偏移） */
  seekLine(i) { if (this.lines && this.lines[i]) this.seek(this.lines[i].t - this.offset() + 0.05); },
  /* ===== ⑤ 沉浸全屏（停车时） ===== */
  moving() { try { return (currentSpeed().v || 0) > 5; } catch (e) { return false; } },
  fullOn() { return $('lyrFull').classList.contains('show'); },
  tap() {
    if (!MEDIA.has) return;
    if (this.moving()) this.open(); else this.openFull();
  },
  openFull() {
    if (!MEDIA.has) return;
    if (this.moving()) { toast('开车中不全屏，先给你小窗歌词'); this.open(); return; }
    this.close(); $('lyrFull').classList.add('show'); this.renderFull(); this.place();
  },
  closeFull(user) {
    if (user && this.mode() === 'full') { CFG.lyrMode = ''; saveCfg(); toast('歌词：自动（全屏关掉了）'); }
    $('lyrFull').classList.remove('show'); this.place(); this.paint(true); },
  renderFull() {
    const art = MEDIA.art || '';
    $('lfT').textContent = (this.info && this.info.n) || MEDIA.title || ''; $('lfA').textContent = (this.info && this.info.a) || MEDIA.artist || '';
    ['lfArt', 'lfBg'].forEach(id => { if (art) $(id).src = art; else $(id).removeAttribute('src'); });
    $('lfList').innerHTML = this.listHtml();
    this.cur = -2; this.showOff(); this.fullTick(); this.paint(true); this.hlFull(true);
  },
  fullTick() {
    const d = MEDIA.duration || 0, p = Math.min(d, this.raw());
    $('lfProg').style.width = (d > 0 ? p / d * 100 : 0).toFixed(2) + '%';
    $('lfPos').textContent = fmtMs(p); $('lfDur').textContent = fmtMs(d);
    const pl = $('lfPlay').firstElementChild, ic = ICONS[MEDIA.playing ? 'pause' : 'play']; if (pl.dataset.i !== ic) { pl.dataset.i = ic; pl.innerHTML = ic; }
    if (this.moving()) { this.closeFull(); toast('车子开动了，歌词收起来'); }
  },
  hlFull(jump) {
    const box = $('lfList'), ps = box.querySelectorAll('p[data-li]'); if (!ps.length) return;
    ps.forEach(p => { const k = +p.dataset.li; p.classList.toggle('on', k === this.cur); p.classList.toggle('n1', k === this.cur + 1); });
    const p = ps[Math.max(0, this.cur)]; if (!p) return;
    const y = p.offsetTop - box.clientHeight * 0.4;
    if (jump) box.scrollTop = y; else if (!this.ftouch) box.scrollTo({ top: y, behavior: 'smooth' });
  },
  /* ===== 对拍：听到某一句开始唱时点一下 → 算出这首歌要提早 / 延后几秒 ===== */
  tapOn() { return $('lyrTap').classList.contains('show'); },
  startTap() {
    if (!this.has()) { toast('这首歌没有带时间轴的歌词，对不了拍'); return; }
    const L = this.lines, i = this.idx();
    let k = Math.min(L.length - 1, Math.max(0, i + 1));
    if (L[k] && L[k].t - this.now() < 1.2 && L[k + 1]) k++;            // 下一句马上就来：给多一句的时间
    this.tapK = k; $('ltNext').textContent = '「' + L[k].x + '」'; $('lyrTap').classList.add('show');
    clearTimeout(this._tapT); this._tapT = setTimeout(() => this.endTap(), 60000);
  },
  hitTap() {
    const L = this.lines; if (!L || !L[this.tapK]) return this.endTap();
    const v = L[this.tapK].t - (this.raw() - 0.08);                     // 人按下去通常慢一点点
    this.endTap(); this.setHand(v);
    toast('已对准：' + (Math.abs(v) < 0.05 ? '刚好' : (v > 0 ? '提早 ' : '延后 ') + Math.abs(v).toFixed(1) + ' 秒') + '（以后放这首都用这个）');
  },
  endTap() { clearTimeout(this._tapT); $('lyrTap').classList.remove('show'); },
  /* 长按任何歌词：选样式 / 对拍 / 全屏 */
  menu() {
    const m = this.mode(), cur = this.MODES.find(x => x[0] === m);
    const btns = this.MODES.map(x => ({ t: (x[0] === m ? '✓ ' : '') + x[1], sub: x[2], pri: x[0] === m, run: () => { this.setMode(x[0]); toast('歌词：' + x[1]); } }));
    btns.push({ t: '🎯 对拍', row: true, run: () => this.startTap() }, { t: '⛶ 全屏', row: true, run: () => this.openFull() });
    if (this.src() === 'hand') btns.push({ t: '↺ 清掉手动对拍，重新自动', run: () => this.reAuto() });
    Ask.show('歌词样式', '现在：' + (cur ? cur[1] : '自动') + (this.offText() ? ' · ' + this.offText() : ''), btns);
  }
};
function fmtMs(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + pad2(s % 60); }
/* 歌词上的点 / 长按：点 = 停车时全屏、开车时小窗；长按 = 样式选单 */
function lyrPress(el, onTap) {
  let t = null, long = false;                                       // 长按到了先变一下，放开手指才出选单（不然放开那一下会点到选单里的按钮）
  el.addEventListener('pointerdown', () => { long = false; clearTimeout(t); t = setTimeout(() => { long = true; el.classList.add('held'); try { navigator.vibrate && navigator.vibrate(15); } catch (e) {} }, 500); });
  el.addEventListener('pointerup', () => { clearTimeout(t); if (long) { el.classList.remove('held'); setTimeout(() => Lyrics.menu(), 60); } });
  ['pointerleave', 'pointercancel'].forEach(ev => el.addEventListener(ev, () => { clearTimeout(t); if (long) { long = false; el.classList.remove('held'); } }));
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('click', e => { e.stopPropagation(); if (long) { long = false; return; } onTap(); });
}
lyrPress($('mLyr'), () => Lyrics.tap());
lyrPress($('lyrTop'), () => Lyrics.tap());
lyrPress($('lyrSpot'), () => Lyrics.tap());
lyrPress($('mLyrBtn'), () => Lyrics.cycle());
$('lyrX').addEventListener('click', () => Lyrics.close());
$('lyrSync').addEventListener('click', () => $('lyrPop').classList.toggle('sync'));
$('lyrKtvBtn').addEventListener('click', () => Lyrics.setKtv(!$('lyrPop').classList.contains('ktv')));   // 右上角话筒：KTV 模式 ↔ 整页歌词
$('lyrKtv').addEventListener('click', () => Lyrics.setKtv(false));
$('lyrOffV').addEventListener('click', () => { Lyrics.close(); Lyrics.startTap(); });   // 点「对拍」字：用点一下的方式对准
$('lyrSlow').addEventListener('click', () => Lyrics.nudge(-0.5));   // 歌词跑太快：往后拉
$('lyrFast').addEventListener('click', () => Lyrics.nudge(0.5));    // 歌词跑太慢：往前推
$('askBg').addEventListener('click', () => Lyrics.close());
$('lyrList').addEventListener('click', e => { const p = e.target.closest('p[data-li]'); if (p) Lyrics.seekLine(+p.dataset.li); });   // 点一句：跳到那里唱
$('lyrList').addEventListener('pointerdown', () => { Lyrics.touching = true; clearTimeout(Lyrics.tt); });
$('lyrList').addEventListener('pointerup', () => { clearTimeout(Lyrics.tt); Lyrics.tt = setTimeout(() => { Lyrics.touching = false; }, 3000); });
$('lfList').addEventListener('click', e => { const p = e.target.closest('p[data-li]'); if (p) Lyrics.seekLine(+p.dataset.li); });
$('lfList').addEventListener('pointerdown', () => { Lyrics.ftouch = true; clearTimeout(Lyrics.ftt); });
$('lfList').addEventListener('pointerup', () => { clearTimeout(Lyrics.ftt); Lyrics.ftt = setTimeout(() => { Lyrics.ftouch = false; }, 3000); });
$('lfBar').addEventListener('click', e => { const r = $('lfBar').getBoundingClientRect(); if (MEDIA.duration > 0) Lyrics.seek((e.clientX - r.left) / r.width * MEDIA.duration); });
document.querySelectorAll('#lyrFull [data-lf]').forEach(b => b.addEventListener('click', () => { mediaCmd(b.dataset.lf); setTimeout(() => Lyrics.fullTick(), 300); }));
$('lfX').addEventListener('click', () => Lyrics.closeFull(true));
$('lfTap').addEventListener('click', () => Lyrics.startTap());
$('lfKtv').addEventListener('click', () => { Lyrics.closeFull(); Lyrics.open(true); });
lyrPress($('lfMode'), () => Lyrics.cycle());
$('ltHit').addEventListener('click', () => Lyrics.hitTap());
$('ltCancel').addEventListener('click', () => Lyrics.endTap());
setInterval(() => { if (!document.hidden && (MEDIA.playing || Lyrics.fullOn())) Lyrics.paint(); }, 250);

/* =====================================================================
   歌词自动对拍（听歌声）：
   · APK 用系统的 Visualizer 听「正在放的声音」，每秒 20 次报人声频段（300–3400Hz）有多响 —— 不录音、不存档
   · 每一句歌词开始的地方，人声通常会「突然变响」；把整首歌词前后挪 −10～+10 秒，看挪多少时这些「突然变响」最对得上
   · 对得够明显（比随便挪的平均高出 3.8 个标准差、至少 6 句）才用；连续两次结果差不多 → 记住这首，停止听
   · 你手动对过拍的歌不会被它改；平板不支持 / 不给权限就自动不用
   ===================================================================== */
var LyrSync = {
  st: '', buf: [], key: '', running: false, last: 0, hits: [], done: {},
  want() {
    const L = Lyrics.lines;
    return CFG.lyrAuto !== false && Lyrics.mode() !== 'off' && MEDIA.playing && Lyrics.has() && L.length >= 6
      && !(Lyrics.key in Lyrics.off) && !Lyrics.auto[Lyrics.key] && !this.done[Lyrics.key] && !['fail', 'perm', 'nosig'].includes(this.st);
  },
  tick() {
    const b = BRIDGE(); if (!b || !b.audioEnv) return;
    const w = this.want();
    if (w && !this.running) { this.running = true; this.t1 = Date.now(); try { b.audioEnv(true); } catch (e) { this.running = false; } Lyrics.showOff(); }
    else if (!w && this.running) this.stop();
  },
  stop() { if (!this.running) return; this.running = false; const b = BRIDGE(); try { if (b && b.audioEnv) b.audioEnv(false); } catch (e) {} Lyrics.showOff(); },
  reset() { this.buf = []; this.hits = []; this.tmp = null; this.last = Date.now(); this.key = Lyrics.key; },
  on(o) {
    if (!o) return;
    if (o.st) {
      this.st = o.st;
      if (o.st === 'fail' || o.st === 'perm') { this.running = false; Lyrics.showOff(); if (o.st === 'perm') toast('没有允许「麦克风/音频」权限，歌词自动对拍关掉了（可手动对拍）'); }
      return;
    }
    if (!this.running || !MEDIA.playing || !o.ts || !o.ts.length) return;
    if (Lyrics.key !== this.key) this.reset();
    const now = Date.now(), r0 = Lyrics.raw(), B = this.buf;
    const add = o.ts.map((t, i) => [r0 - (now - (o.t0 + t)) / 1000, +o.e[i] || 0]);
    if (B.length) { const lr = B[B.length - 1][0]; if (add[0][0] < lr - 0.6 || add[0][0] > lr + 3) this.reset(); }   // 跳过 / 拉回进度：重新收集
    for (const x of add) this.buf.push(x);
    const lo = r0 - 120; while (this.buf.length && this.buf[0][0] < lo) this.buf.shift();
    const span = this.buf.length ? this.buf[this.buf.length - 1][0] - this.buf[0][0] : 0;
    if (span > 8 && this.buf.every(x => !x[1])) { this.st = 'nosig'; this.stop(); return; }   // 一直是 0：这台平板不给听
    if (span >= 20 && now - this.last > 10000) { this.last = now; this.solve(); }
  },
  /* 返回 { a: 最好的偏移, z: 有多明显, n: 用到几句 } */
  score(buf, lines, prior) {
    const n = buf.length; if (n < 40) return null;
    const r = buf.map(x => x[0]), e = buf.map(x => x[1]), on = new Float64Array(n), cum = new Float64Array(n + 1);
    let s = 0;
    for (let i = 0; i < n; i++) { if (i >= 8) s -= e[i - 8]; const m = i ? s / Math.min(i, 8) : e[0]; on[i] = Math.max(0, e[i] - m); s += e[i]; }
    for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + on[i];
    const lb = t => { let a = 0, b = n; while (a < b) { const c = (a + b) >> 1; if (r[c] < t) a = c + 1; else b = c; } return a; };
    const win = (t0, t1) => cum[lb(t1)] - cum[lb(t0)];
    const rA = r[0] + 0.7, rB = r[n - 1] - 0.3, res = [];
    let best = null;
    for (let a = prior - 10; a <= prior + 10.001; a += 0.05) {
      let sum = 0, cnt = 0;
      for (const L of lines) { const p = L.t - a; if (p < rA || p > rB) continue; sum += win(p - 0.05, p + 0.3) - win(p - 0.5, p - 0.15); cnt++; }
      const v = cnt >= 6 ? sum / cnt : null; res.push(v);
      if (v != null && (!best || v > best.v)) best = { a: Math.round(a * 100) / 100, v, n: cnt };
    }
    const vs = res.filter(v => v != null); if (!best || vs.length < 40) return null;
    const mu = vs.reduce((x, y) => x + y, 0) / vs.length, sd = Math.sqrt(vs.reduce((x, y) => x + (y - mu) * (y - mu), 0) / vs.length) || 1e-9;
    return { a: best.a, z: (best.v - mu) / sd, n: best.n };
  },
  solve() {
    const k = Lyrics.key, prior = Lyrics.durOff(), R = this.score(this.buf, Lyrics.lines, prior);
    this.lastR = R;
    if (!R || R.n < 6 || R.z < 3.8) return;
    this.hits.push(R.a);
    const h = this.hits;
    if (this.tmp == null || Math.abs(R.a - this.tmp) >= 0.2) this.tmp = R.a;      // 先用着，改动太小就不跳来跳去
    if (h.length >= 2 && Math.abs(h[h.length - 1] - h[h.length - 2]) <= 0.15) {       // 两次差不多：记住这首，不用再听
      const a = Math.round((h[h.length - 1] + h[h.length - 2]) / 2 * 100) / 100;
      this.done[k] = 1; this.tmp = null;
      if (!(k in Lyrics.off)) { Lyrics.auto[k] = { a }; const ks = Object.keys(Lyrics.auto); if (ks.length > 200) delete Lyrics.auto[ks[0]]; store.set('lyrAuto', Lyrics.auto); }
      this.stop(); Lyrics.showOff(); Lyrics.paint(true);
    } else { Lyrics.showOff(); Lyrics.paint(true); }
  }
};
window.onAudioEnv = o => { try { LyrSync.on(o); } catch (e) {} };
setInterval(() => { try { LyrSync.tick(); } catch (e) {} }, 1000);

/* ================= 音量 ================= */
let volume = store.get('volume', 50), preMute = 0, _volT = null;
function volShow() {
  const bub = $('volBub'); if (bub.parentNode !== document.body) document.body.appendChild(bub);
  const r = $('volUp').getBoundingClientRect(); bub.style.left = (r.right + innerHeight * 0.008) + 'px'; bub.style.top = (r.top + r.height / 2) + 'px';
  $('volTxt').textContent = volume; $('volFill').style.width = volume + '%';
  $('volBub').classList.add('show'); clearTimeout(_volT); _volT = setTimeout(() => $('volBub').classList.remove('show'), 1500);
  $('volSvg').innerHTML = ICONS[volume === 0 ? 'mute' : 'speaker'];
}
function setVol(v, quiet) {
  volume = clamp(Math.round(v), 0, 100); store.set('volume', volume);
  const b = BRIDGE();
  if (b && b.setVolume) { try { b.setVolume(volume > 0 && window.SpeedVol ? clamp(volume + SpeedVol.boost, 0, 100) : volume); } catch (e) {} } else if (!quiet && !window._volWarned) { window._volWarned = true; toast('音量调节需要 APK 桥接（现在只是界面演示）'); }
  volShow();
}
function volInit() {
  const b = BRIDGE();
  if (b && b.getVolume) { try { const v = +b.getVolume(); if (isFinite(v)) volume = clamp(Math.round(v), 0, 100); } catch (e) {} }
  $('volSvg').innerHTML = ICONS.speaker;
}

/* =====================================================================
   内置地图引擎（不依赖 Leaflet / 任何库，直接拉 XYZ 瓦片）
   · 拖动、双指缩放、滚轮缩放、旋转（车头朝上）
   · 标记（我的位置 / 目的地）、路线折线、行程轨迹
   对外：MapView.setCenter / follow / setMe / setRoute / setTrail / fitRoute ...
   ===================================================================== */
function makeClassicMap() {
  const root = $('tm');
  const TS = 256;
  const view = { lat: 3.139, lng: 101.6869, z: 15, rot: 0 };       // 默认吉隆坡，等到 GPS 定位后会跳过去
  const st = { follow: true, headingUp: true, me: null, meHdg: 0, dest: null, route: null, trail: null, w: 0, h: 0, hasFix: false, userMoved: 0 };

  const rot = document.createElement('div'); rot.className = 'tm-rot'; root.appendChild(rot);
  const tilesEl = document.createElement('div'); tilesEl.className = 'tm-tiles'; rot.appendChild(tilesEl);
  const NS = 'http://www.w3.org/2000/svg';
  const vec = document.createElementNS(NS, 'svg'); vec.setAttribute('class', 'tm-vec'); rot.appendChild(vec);
  const trailPath = document.createElementNS(NS, 'path'), routeCase = document.createElementNS(NS, 'path'), routePath = document.createElementNS(NS, 'path');
  trailPath.setAttribute('fill', 'none'); trailPath.setAttribute('stroke', '#ffb020'); trailPath.setAttribute('stroke-width', '4'); trailPath.setAttribute('stroke-linecap', 'round'); trailPath.setAttribute('stroke-linejoin', 'round'); trailPath.setAttribute('opacity', '.9');
  routeCase.setAttribute('fill', 'none'); routeCase.setAttribute('stroke', 'rgba(0,0,0,.45)'); routeCase.setAttribute('stroke-width', '11'); routeCase.setAttribute('stroke-linecap', 'round'); routeCase.setAttribute('stroke-linejoin', 'round');
  routePath.setAttribute('fill', 'none'); routePath.setAttribute('stroke', '#3b9bff'); routePath.setAttribute('stroke-width', '7'); routePath.setAttribute('stroke-linecap', 'round'); routePath.setAttribute('stroke-linejoin', 'round');
  vec.appendChild(trailPath); vec.appendChild(routeCase); vec.appendChild(routePath);
  const marks = document.createElement('div'); marks.className = 'tm-marks'; rot.appendChild(marks);
  const poiEls = [];

  const meEl = document.createElement('div'); meEl.className = 'tm-mk me-mk';
  meEl.innerHTML = '<div class="pulse"></div><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="9" fill="#2b86ff" stroke="#fff" stroke-width="3"/><path d="M20 3 L27 15 L20 12 L13 15 Z" fill="#fff" stroke="#2b86ff" stroke-width="1.2" stroke-linejoin="round"/></svg>';
  const destEl = document.createElement('div'); destEl.className = 'tm-mk dest-mk';
  destEl.innerHTML = '<svg viewBox="0 0 36 48"><path d="M18 46 C18 46 3 28 3 17 a15 15 0 0 1 30 0 C33 28 18 46 18 46z" fill="#ff4d4f" stroke="#fff" stroke-width="2.5"/><circle cx="18" cy="17" r="5.5" fill="#fff"/></svg>';
  meEl.style.display = destEl.style.display = 'none'; marks.appendChild(destEl); marks.appendChild(meEl);

  /* ---------- 坐标换算 ---------- */
  const worldPx = (lat, lng, z) => {
    const s = TS * Math.pow(2, z), sin = Math.sin(clamp(lat, -85.05, 85.05) * D2R);
    return [(lng + 180) / 360 * s, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s];
  };
  const unproject = (x, y, z) => {
    const s = TS * Math.pow(2, z), n = Math.PI - 2 * Math.PI * y / s;
    return [Math.atan(Math.sinh(n)) / D2R, x / s * 360 - 180];
  };
  const maxZ = () => 19, minZ = () => 3;

  /* ---------- 瓦片源 ---------- */
  const tileCache = new Map();
  function tileSource() {
    const dark = document.documentElement.dataset.theme !== 'light';
    if (CFG.mapProvider === 'custom' && CFG.customTiles) return { id: 'custom', url: CFG.customTiles, attr: '自定义地图源', filter: '', maxNative: 19 };
    // OpenStreetMap 官方瓦片：不需要密钥，个人轻量使用允许；没有官方深色版，夜间用滤镜反色成深色
    // 使用条件：显示「© OpenStreetMap 贡献者」、User-Agent 能识别出本应用（APK 里已设置）、不批量预下载
    return { id: 'osm', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attr: '© OpenStreetMap 贡献者',
      filter: dark ? 'invert(1) hue-rotate(180deg) brightness(.92) contrast(.88) saturate(.55)' : '', maxNative: 19 };
  }
  function tileUrl(src, x, y, z) {
    const s = 'abcd'[(x + y) & 3];
    return src.url.replace('{s}', s).replace('{z}', z).replace('{x}', x).replace('{y}', y).replace('{r}', '');
  }

  /* ---------- 绘制 ---------- */
  let raf = 0;
  function schedule() { if (!raf) raf = requestAnimationFrame(draw); }
  function size() {
    const r = root.getBoundingClientRect(); st.w = r.width; st.h = r.height;
  }
  const lineCoords = (pts, cxw, cyw, z, maxPts) => {
    if (!pts || !pts.length) return '';
    const step = Math.max(1, Math.floor(pts.length / (maxPts || 2500)));
    let d = '';
    for (let i = 0; i < pts.length; i += step) {
      const w = worldPx(pts[i][0], pts[i][1], z);
      d += (i === 0 ? 'M' : 'L') + (w[0] - cxw).toFixed(1) + ' ' + (w[1] - cyw).toFixed(1);
    }
    if ((pts.length - 1) % step) { const w = worldPx(pts[pts.length - 1][0], pts[pts.length - 1][1], z); d += 'L' + (w[0] - cxw).toFixed(1) + ' ' + (w[1] - cyw).toFixed(1); }
    return d;
  };
  let lastSrcId = '';
  function draw() {
    raf = 0;
    if (!st.w || !st.h) { size(); if (!st.w) return; }
    const src = tileSource();
    if (src.id !== lastSrcId) { lastSrcId = src.id; tilesEl.innerHTML = ''; tileCache.clear(); $('attr').textContent = src.attr; root.style.background = ''; }
    tilesEl.style.filter = src.filter || '';
    const z = clamp(view.z, minZ(), maxZ());
    rot.style.transform = 'translate(-50%,-50%) rotate(' + (-view.rot).toFixed(2) + 'deg)';
    const [cx, cy] = worldPx(view.lat, view.lng, z);
    // 瓦片
    const zi = clamp(Math.round(z), 0, src.maxNative), f = Math.pow(2, z - zi);
    const [cxi, cyi] = worldPx(view.lat, view.lng, zi);
    const rad = Math.hypot(st.w, st.h) / 2 / f + TS;
    const x0 = Math.floor((cxi - rad) / TS), x1 = Math.floor((cxi + rad) / TS), y0 = Math.max(0, Math.floor((cyi - rad) / TS)), y1 = Math.min(Math.pow(2, zi) - 1, Math.floor((cyi + rad) / TS));
    const n = Math.pow(2, zi), want = new Set();
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const wx = ((tx % n) + n) % n, key = zi + '/' + wx + '/' + ty;
      const id = zi + '/' + tx + '/' + ty; want.add(id);
      let im = tileCache.get(id);
      if (!im) {
        im = document.createElement('img'); im.draggable = false; im.alt = '';
        im.onload = () => im.classList.add('ok'); im.onerror = () => { im.dataset.fail = '1'; };
        im.src = tileUrl(src, wx, ty, zi); tilesEl.appendChild(im); tileCache.set(id, im);
      }
      im.style.left = ((tx * TS - cxi) * f).toFixed(2) + 'px'; im.style.top = ((ty * TS - cyi) * f).toFixed(2) + 'px';
      im.style.width = im.style.height = (TS * f + 0.6).toFixed(2) + 'px';
    }
    for (const [id, im] of tileCache) { const on = want.has(id); if ((im.style.display !== 'none') !== on) im.style.display = on ? '' : 'none'; }   // 不是当前缩放级别 / 不在画面里的旧图块藏起来，不然拖动时会错位重叠
    if (tileCache.size > 220) {
      for (const [id, im] of tileCache) { if (!want.has(id)) { im.remove(); tileCache.delete(id); } if (tileCache.size <= 160) break; }
    }
    // 矢量 / 标记
    routePath.setAttribute('d', lineCoords(st.route, cx, cy, z)); routeCase.setAttribute('d', routePath.getAttribute('d'));
    trailPath.setAttribute('d', lineCoords(st.trail, cx, cy, z, 1800));
    const place = (el, ll) => { const w = worldPx(ll[0], ll[1], z); el.style.transform = 'translate(' + (w[0] - cx).toFixed(1) + 'px,' + (w[1] - cy).toFixed(1) + 'px)'; el.style.display = ''; };
    if (st.me) { place(meEl, st.me); meEl.querySelector('svg').style.transform = 'rotate(' + (st.meHdg - (st.headingUp ? 0 : 0) + view.rot).toFixed(1) + 'deg)'; } else meEl.style.display = 'none';
    if (st.dest) place(destEl, st.dest); else destEl.style.display = 'none';
    for (const pe of poiEls) { place(pe, pe._ll); pe.firstChild.style.transform = 'rotate(' + view.rot.toFixed(1) + 'deg)'; }
    destEl.firstChild.style.transform = 'rotate(' + view.rot.toFixed(1) + 'deg)';
    destEl.firstChild.style.transformOrigin = '50% 100%';
    updateButtons();
  }
  function updateButtons() {
    $('locBtn').classList.toggle('act', st.follow);
    $('hdgBtn').classList.toggle('act', st.headingUp);
  }

  /* ---------- 操作 ---------- */
  function setView(lat, lng, z, r) {
    if (lat != null) { view.lat = clamp(lat, -84, 84); view.lng = ((lng + 540) % 360) - 180; }
    if (z != null) view.z = clamp(z, minZ(), maxZ());
    if (r != null) view.rot = ((r % 360) + 360) % 360;
    schedule();
  }
  function panBy(dx, dy) {                              // dx,dy 屏幕像素；要先按旋转反推
    const a = view.rot * D2R, c = Math.cos(a), s = Math.sin(a);
    const rx = dx * c - dy * s, ry = dx * s + dy * c;
    const [cx, cy] = worldPx(view.lat, view.lng, view.z);
    const ll = unproject(cx - rx, cy - ry, view.z);
    setView(ll[0], ll[1]);
  }
  function zoomAt(dz, px, py) {                         // 以屏幕点缩放
    const oz = view.z, nz = clamp(oz + dz, minZ(), maxZ());
    if (nz === oz) return;
    if (px == null) { view.z = nz; schedule(); return; }
    const a = view.rot * D2R, c = Math.cos(a), s = Math.sin(a);
    const ox = px - st.w / 2, oy = py - st.h / 2, rx = ox * c - oy * s, ry = ox * s + oy * c;
    const [cx, cy] = worldPx(view.lat, view.lng, oz);
    const pt = unproject(cx + rx, cy + ry, oz);          // 手指下的经纬度
    view.z = nz;
    const [px2, py2] = worldPx(pt[0], pt[1], nz);
    const ll = unproject(px2 - rx, py2 - ry, nz);
    view.lat = ll[0]; view.lng = ll[1]; schedule();
  }

  /* ---------- 手势 ---------- */
  const ptrs = new Map(); let g = null;
  root.addEventListener('pointerdown', e => {
    if (e.target.closest('.mo') || e.target.closest('.poi-mk')) return;
    root.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    g = { moved: 0, d0: ptrs.size === 2 ? pdist() : 0, z0: view.z };
  });
  root.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 1) { g.moved += Math.abs(dx) + Math.abs(dy); if (g.moved > 4) { panBy(dx, dy); userMoved(); } }
    else if (ptrs.size === 2) {
      const d = pdist(); if (!g.d0) { g.d0 = d; g.z0 = view.z; }
      const mid = pmid(), r = root.getBoundingClientRect();
      const target = g.z0 + Math.log2(d / g.d0);
      zoomAt(target - view.z, mid[0] - r.left, mid[1] - r.top); userMoved();
    }
  });
  const up = e => { ptrs.delete(e.pointerId); g = ptrs.size ? { moved: 99, d0: 0, z0: view.z } : null; };
  root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
  root.addEventListener('wheel', e => { e.preventDefault(); const r = root.getBoundingClientRect(); zoomAt(-e.deltaY * 0.0015, e.clientX - r.left, e.clientY - r.top); userMoved(); }, { passive: false });
  const pdist = () => { const a = [...ptrs.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1; };
  const pmid = () => { const a = [...ptrs.values()]; return [(a[0].x + a[1].x) / 2, (a[0].y + a[1].y) / 2]; };
  function userMoved() { if (st.follow) { st.follow = false; updateButtons(); } st.userMoved = Date.now(); }

  new ResizeObserver(() => { size(); schedule(); }).observe(root);

  /* ---------- API ---------- */
  const api = {
    view, state: st, worldPx, unproject,
    resize() { size(); schedule(); },
    redraw() { lastSrcId = ''; schedule(); },
    zoom(d) { zoomAt(d); },
    setMe(ll, hdg, speedKmh) {
      st.me = ll; if (hdg != null && isFinite(hdg)) st.meHdg = hdg; st.hasFix = true;
      if (st.follow) {
        let r = view.rot;
        if (st.headingUp && (speedKmh == null || speedKmh > 4) && hdg != null && isFinite(hdg)) { const d = ((hdg - view.rot + 540) % 360) - 180; r = view.rot + d * 0.5; }
        else if (!st.headingUp) r = 0;
        setView(ll[0], ll[1], null, r);
      } else schedule();
    },
    follow(on) {
      st.follow = on;
      if (on && st.me) { setView(st.me[0], st.me[1], Math.max(view.z, 16), st.headingUp ? view.rot : 0); }
      updateButtons();
    },
    setHeadingUp(on) { st.headingUp = on; if (!on) setView(null, null, null, 0); else if (st.follow) setView(null, null, null, st.meHdg); updateButtons(); schedule(); },
    toggleHeadingUp() { api.setHeadingUp(!st.headingUp); CFG.headingUp = st.headingUp; saveCfg(); return st.headingUp; },
    setDest(ll) { st.dest = ll; schedule(); },
    setRoute(pts) { st.route = pts; schedule(); },
    setTrail(pts) { st.trail = pts; schedule(); },
    /* 附近地点的图钉：list = [{ll, label}]，点图钉回调 onTap(index) */
    setPois(list, icon, onTap) {
      poiEls.forEach(el => el.remove()); poiEls.length = 0;
      (list || []).forEach((p, i) => {
        const el = document.createElement('div'); el.className = 'tm-mk poi-mk'; el._ll = p.ll;
        el.innerHTML = '<button aria-label="' + esc(p.label || '') + '"><svg viewBox="0 0 24 24">' + (icon || '') + '</svg></button>';
        if (window.EventIcons) EventIcons.mark(el.firstChild, p.evi);
        el.firstChild.addEventListener('click', ev => { ev.stopPropagation(); if (onTap) onTap(i); });
        marks.insertBefore(el, destEl); poiEls.push(el);
      });
      schedule();
    },
    fit(pts, pad) {
      if (!pts || !pts.length) return;
      size(); let a = 90, b = -90, c = 180, d = -180;
      pts.forEach(p => { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); });
      const mlat = (a + b) / 2, mlng = (c + d) / 2, pd = pad || 90;
      let z = maxZ();
      for (; z > minZ(); z -= 0.25) {
        const p0 = worldPx(b, c, z), p1 = worldPx(a, d, z);
        if (Math.abs(p1[0] - p0[0]) < st.w - pd * 2 && Math.abs(p1[1] - p0[1]) < st.h - pd * 2) break;
      }
      st.follow = false; setView(mlat, mlng, Math.min(z, 17), 0); updateButtons();
    }
  };
  /* 新引擎才有的功能：旧地图里做最简单的处理 */
  Object.assign(api, {
    engine: 'classic', attr: '© OpenStreetMap 贡献者',
    theme() { schedule(); },
    setTilt() {}, setNavTilt() {}, setTraffic() {}, setNextTurn() {},
    setRoutes(list, sel) { st.route = list && list.length ? list[sel || 0] : null; schedule(); }
  });
  return api;
}


/* 选地图引擎：默认 3D 矢量地图；不支持 WebGL / 设置里选了旧地图 / 加载失败 → 旧地图 */
function mapButtons(st) {
  $('locBtn').classList.toggle('act', !!st.follow);
  $('hdgBtn').classList.toggle('act', !!st.headingUp);
  $('tiltBtn').classList.toggle('act', !!st.tilt);
}
let MapView = null, onFpsT = 0;
function useClassicMap(reason) {
  const old = MapView;
  const gl = document.getElementById('glmap'); if (gl) gl.remove();
  $('tm').style.display = '';
  MapView = makeClassicMap();
  document.body.dataset.engine = 'classic'; $('attr').textContent = MapView.attr;
  if (old && old.state) { if (old.state.me) MapView.setMe(old.state.me, old.state.meHdg); if (old.state.dest) MapView.setDest(old.state.dest); }
  MapView.setHeadingUp(CFG.headingUp !== false);
  if (reason) toast('3D 地图加载失败，已改用旧地图（' + reason + '）', 3200);
}
if (CFG.mapEngine !== 'classic' && window.makeGLMap) {
  try {
    MapView = window.makeGLMap({ mapEl: $('mapEl'), clamp, isDark: () => document.documentElement.dataset.theme !== 'light', onButtons: mapButtons,
      autoZoom: () => CFG.autoZoom !== false, followDrive: () => CFG.followDrive !== false, fpsMode: () => (window.Heat && Heat.on) ? '30' : (CFG.mapFps || 'auto'),
      onFps: n => { if (CFG.showFps) { const e = $('fpsM'); if (!onFpsT || Date.now() - onFpsT > 500) { onFpsT = Date.now(); e.textContent = n + ' 帧/秒'; e.classList.toggle('low', n < 40); } } },
      onTracking: on => document.body.classList.toggle('tracking', on),
      markOk: ll => MarkNear.ok(ll),
      puck: () => CFG.carPuck || 'red', onPuckPress: el => PuckPick.open(el),
      ttKey: () => CFG.tomtomKey || '', base: () => (CFG.mapBase === 'tomtom' && CFG.tomtomKey) ? 'tomtom' : 'ofm', poiDense: () => CFG.poiDense || 'more',
      onBaseFail: msg => toast('TomTom 地图载入不了（' + msg + '），先用 OpenFreeMap', 4000),
      onFail: e => { if (MapView && MapView.engine === 'gl') useClassicMap(navigator.onLine === false ? '没有网络' : '地图服务器连不上'); } });
  } catch (e) { MapView = null; }
}
if (MapView) { document.body.dataset.engine = 'gl'; $('tm').style.display = 'none'; $('attr').textContent = MapView.attr; MapView.setTilt(!!CFG.map3D); }   // 旧地图的空容器会盖住 3D 地图，藏起来
else useClassicMap();

/* 车标样式：长按地图上的车标（或 设置 → 地图 → 车标样式）弹出列表选 */
const PuckPick = {
  open(anchor) {
    if (!window.BZ_PUCKS || !MapView || !MapView.setPuck) { toast('车标样式只在 3D 地图可以换', 2500); return; }
    let m = $('puckPick');
    if (!m) { m = document.createElement('div'); m.id = 'puckPick'; m.className = 'glass'; document.body.appendChild(m);
      m.addEventListener('click', e => { const b = e.target.closest('button[data-id]'); if (!b) return; PuckPick.set(b.dataset.id); PuckPick.close(); }); }
    const cur = CFG.carPuck || 'red';
    m.innerHTML = '<h4>车标样式<small>长按车标可以随时换</small></h4><div class="pk-grid">' + BZ_PUCKS.list.map(p =>
      '<button data-id="' + p.id + '" class="' + (p.id === cur ? 'on' : '') + '"><i class="' + (p.tall ? 'tall' : '') + '">' + BZ_PUCKS.svg(p.id) + '</i><b>' + esc(p.name) + '</b><small>' + esc(p.sub) + '</small></button>').join('') + '</div>';
    m.classList.add('show');
    const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null, mr = m.getBoundingClientRect();
    const cx = r ? r.left + r.width / 2 : innerWidth / 2, cy = r ? r.top : innerHeight / 2;
    m.style.left = Math.max(8, Math.min(innerWidth - mr.width - 8, cx - mr.width / 2)) + 'px';
    m.style.top = Math.max(8, Math.min(innerHeight - mr.height - 8, cy - mr.height - 24)) + 'px';
  },
  set(id) { CFG.carPuck = id; saveCfg(); if (MapView && MapView.setPuck) MapView.setPuck(id); const p = BZ_PUCKS.list.find(x => x.id === id); if (p) toast('车标：' + p.name, 1500); },
  close() { const m = $('puckPick'); if (m) m.classList.remove('show'); }
};
document.addEventListener('pointerdown', e => { const m = $('puckPick'); if (m && m.classList.contains('show') && !e.target.closest('#puckPick')) PuckPick.close(); }, true);

/* 地图按钮 */
/* 路况：TomTom 路况图块，每 2.5 分钟刷新；没填密钥就提示去设置 */
function applyTraffic() { MapView.setTraffic(!!CFG.traffic && !!CFG.tomtomKey, CFG.tomtomKey); $('trafBtn').classList.toggle('act', !!CFG.traffic && !!CFG.tomtomKey); }
$('camMark').addEventListener('click', () => MyCams.mark());
$('trafBtn').addEventListener('click', () => {
  if (!CFG.tomtomKey) { toast('先到 设置 → 地图与导航 填 TomTom 密钥', 3000); return; }
  CFG.traffic = !CFG.traffic; saveCfg(); applyTraffic(); toast(CFG.traffic ? '显示路况' : '关闭路况');
});
applyTraffic();
$('tiltBtn').addEventListener('click', () => { CFG.map3D = !MapView.state.tilt; saveCfg(); MapView.setTilt(CFG.map3D); toast(CFG.map3D ? '3D 视角' : '2D 视角'); });
$('zIn').addEventListener('click', () => MapView.zoom(1));
$('zOut').addEventListener('click', () => MapView.zoom(-1));
$('locBtn').addEventListener('click', () => { if (!MapView.state.me) { toast('还没有定位'); return; } MapView.follow(true); });
$('hdgBtn').addEventListener('click', () => { const on = MapView.toggleHeadingUp(); toast(on ? '车头朝上' : '北向朝上'); });

/* =====================================================================
   GPS 定位 + 行程统计 + 轨迹记录
   ===================================================================== */
const GPS = (function () {
  let wid = null, simT = null, simI = 0, simPos = [3.1578, 101.7117];
  const listeners = [];
  const SIM_LOOP = [[3.1578, 101.7117], [3.1590, 101.7160], [3.1560, 101.7200], [3.1520, 101.7180], [3.1510, 101.7130], [3.1545, 101.7100], [3.1578, 101.7117]];

  function onFix(pos) {
    const c = pos.coords;
    if (drv) { drv.real = { pos, at: Date.now() }; return; }          // 演示开车中：真实定位先收着，结束后再用
    GPSS.fix = { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy, speed: c.speed, heading: c.heading, ts: pos.timestamp };
    GPSS.lastFix = Date.now(); GPSS.err = null; GPSS.perm = 'granted'; GPSS.sim = false;
    listeners.forEach(fn => fn(GPSS.fix));
    $('noGps').classList.remove('show');
    render();
  }
  /* 隧道、高楼中间 GPS 断掉（导航中、刚才在开）：车标按最后的车速沿路线继续往前推（有 OBD 就用 OBD 的真实车速）；
     GPS 回来马上接上。最多推 3 公里 / 3 分钟，免得停在隧道里塞车时越推越远 */
  let dr = null;
  setInterval(() => {
    if ((drv && !(drv.tunnelUntil > Date.now())) || GPSS.sim || Nav.state !== 'active' || !Nav.pts || !GPSS.fix) { dr = null; return; }
    const now = Date.now();
    if (!dr) {
      if (now - GPSS.lastFix < 2500 || GPSS.fix.dr || !((GPSS.fix.speed || 0) > 2)) return;
      dr = { realAt: GPSS.lastFix, s: Nav.done || 0, v: GPSS.fix.speed, start: now, last: now, moved: 0 };
      try { NavLog.add('dr', '没有 GPS，开始沿路线推算'); } catch (e) {}
    }
    if (GPSS.lastFix > dr.realAt) { dr = null; return; }                 // GPS 回来了
    if (now - dr.start > 180000 || dr.moved > 3000) return;
    const ob = typeof Obd !== 'undefined' && Obd.fresh && Obd.fresh() && Obd.d && Obd.d.speed != null ? Obd.d.speed / 3.6 : null;
    const v = ob != null ? ob : dr.v, dt = (now - dr.last) / 1000; dr.last = now;
    const d = v * dt; dr.s = Math.min(Nav.total || dr.s + d, dr.s + d); dr.moved += d;
    const p = pointAt(Nav.pts, Nav.cum, dr.s);
    GPSS.fix = { lat: p.ll[0], lng: p.ll[1], accuracy: 30, speed: v, heading: p.hdg, ts: now, dr: true };
    listeners.forEach(fn => fn(GPSS.fix)); render();
  }, 1000);
  function onErr(e) {
    GPSS.err = e;
    if (e && e.code === 1) { GPSS.perm = 'denied'; if ((GPSS.retries = (GPSS.retries || 0) + 1) <= 5) setTimeout(() => GPS.restart(), 3000);   // 系统其实已允许时自动重试（最多 5 次）
      $('noGps').textContent = '没有定位权限，请在系统里允许定位'; $('noGps').classList.add('show'); }
    else if (!GPSS.fix) { $('noGps').textContent = '正在获取定位…'; $('noGps').classList.add('show'); }
    render();
  }
  /* APK 里优先用原生 GPS（Java 每秒推送，带车速和行驶方向）；浏览器预览才用网页定位 */
  let native = false;
  window.onNativeFix = f => {
    if (!f || !isFinite(f.lat)) return;
    native = true;
    if (wid != null) { try { navigator.geolocation.clearWatch(wid); } catch (e) {} wid = null; }   // 有原生定位就不用网页那套了
    onFix({ coords: { latitude: f.lat, longitude: f.lng, accuracy: f.acc, speed: f.speed != null ? f.speed : null, heading: f.hdg != null ? f.hdg : null }, timestamp: f.t || Date.now() });
  };
  function start() {
    const nb = BRIDGE();
    if (nb && nb.nativeLocation && !native) { try { nb.nativeLocation(true); } catch (e) {} }
    if (native) return;
    if (wid != null || !('geolocation' in navigator)) { if (!('geolocation' in navigator)) { GPSS.err = { code: -1 }; GPS.refreshMode(); } return; }
    GPSS.watching = true;
    try { wid = navigator.geolocation.watchPosition(onFix, onErr, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }); } catch (e) { onErr(e); }
    $('noGps').textContent = '正在获取定位…'; $('noGps').classList.add('show');
    // 有 APK：以系统的定位权限为准（WebView 自己的权限查询不准）；浏览器预览才用 navigator.permissions
    const b = BRIDGE();
    if (b && b.hasLocationPermission) { try { GPSS.perm = b.hasLocationPermission() ? 'granted' : 'denied'; } catch (e) {} render(); }
    else try { navigator.permissions && navigator.permissions.query({ name: 'geolocation' }).then(p => { GPSS.perm = p.state === 'prompt' ? 'unknown' : p.state; p.onchange = () => { GPSS.perm = p.state; render(); }; render(); }).catch(() => {}); } catch (e) {}
  }
  /* 权限刚打开 / 从系统设置回来：停掉旧的定位监听重新开始（被拒绝过的监听不会自己恢复） */
  function restart() {
    const b = BRIDGE(); let ok = true; try { if (b && b.hasLocationPermission) ok = !!b.hasLocationPermission(); } catch (e) {}
    if (!ok) { GPSS.perm = 'denied'; render(); return; }
    if (GPSS.perm === 'denied' || (GPSS.err && GPSS.err.code === 1) || !GPSS.fix) {
      try { if (wid != null) navigator.geolocation.clearWatch(wid); } catch (e) {}
      wid = null; GPSS.err = null; GPSS.perm = 'granted'; start();
    }
  }
  /* 演示模式下如果真的没有 GPS，就用一条假路线跑起来，方便预览地图和导航 */
  function refreshMode() {
    clearInterval(simT);
    if (!CFG.demo && drv) drive(false);                                // 关掉演示模式：停止模拟开车
    if (CFG.demo && (!('geolocation' in navigator) || GPSS.err || !GPSS.fix)) {
      setTimeout(() => {
        if (!CFG.demo || (GPSS.fix && Date.now() - GPSS.lastFix < 5000)) return;
        GPSS.sim = true; $('noGps').classList.remove('show');
        simI = 0; simPos = SIM_LOOP[0].slice();
        simT = setInterval(simStep, 1000); simStep();
      }, 2500);
    } else { GPSS.sim = false; }
  }
  function simStep() {
    if (!GPSS.sim) { clearInterval(simT); return; }
    if (drv) return;                                                   // 正在沿导航路线开：绕圈模拟先停
    const v = S.gear === 'D' ? Math.max(20, S.speed || 40) : 0;                      // 挂 D 挡才会动
    let hdg = GPSS.fix ? GPSS.fix.heading : 0;
    if (v > 0) {
      let step = v / 3.6;
      while (step > 0) {
        const tgt = SIM_LOOP[(simI + 1) % SIM_LOOP.length], d = haversine(simPos, tgt);
        hdg = bearing(simPos, tgt);
        if (d <= step) { simPos = tgt.slice(); simI = (simI + 1) % SIM_LOOP.length; step -= d; }
        else { const t = step / d; simPos = [simPos[0] + (tgt[0] - simPos[0]) * t, simPos[1] + (tgt[1] - simPos[1]) * t]; step = 0; }
      }
    }
    GPSS.fix = { lat: simPos[0], lng: simPos[1], accuracy: 5, speed: v / 3.6, heading: hdg || 0, ts: Date.now() };
    GPSS.lastFix = Date.now();
    listeners.forEach(fn => fn(GPSS.fix));
    render();
  }
  /* ---------- 演示模式：沿导航路线自己开 ----------
     · 直路约 60 km/h，快到转弯先减到 25，到终点慢慢停下；1 / 2 / 4 倍速
     · 「开错路」：朝路线侧面直开一段，触发偏离 → 重新规划，再沿新路线开 */
  let drv = null, lastMult = 1;
  const TURNY = { turn: 1, roundabout: 1, rotary: 1, fork: 1, 'off ramp': 1, 'on ramp': 1, 'end of road': 1, arrive: 1 };
  function pointAt(pts, cum, s) {
    let i = 1; while (i < pts.length - 1 && cum[i] < s) i++;
    const a = pts[i - 1], b = pts[i], L = (cum[i] - cum[i - 1]) || 1, t = Math.max(0, Math.min(1, (s - cum[i - 1]) / L));
    return { ll: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], hdg: bearing(a, b) };
  }
  function project(pts, cum, ll) {                                   // 当前位置投影到路线上，返回沿线距离
    const k = Math.cos(ll[0] * Math.PI / 180); let best = 1e18, bs = 0;
    for (let i = 1; i < pts.length; i++) {
      const ax = pts[i - 1][1] * k, ay = pts[i - 1][0], bx = pts[i][1] * k, by = pts[i][0], px = ll[1] * k, py = ll[0];
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
      const qx = ax + dx * t - px, qy = ay + dy * t - py, d = qx * qx + qy * qy;
      if (d < best) { best = d; bs = cum[i - 1] + (cum[i] - cum[i - 1]) * t; }
    }
    return bs;
  }
  function drive(on) {
    if (!on) {
      if (!drv) return;
      clearInterval(drv.t); const real = drv.real; drv = null; GPSS.drive = false;
      S.gear = CFG.demo ? 'P' : S.gear; S.speed = CFG.demo ? 0 : S.speed;
      if (real && Date.now() - real.at < 5000) onFix(real.pos);          // 回到真实位置
      else if (!GPSS.sim) { GPSS.fix = null; refreshMode(); }
      render(); return;
    }
    if (drv || !Nav.pts) return;
    const f = GPSS.fix, here = f ? [f.lat, f.lng] : Nav.pts[0];
    drv = { pts: Nav.pts, s: Nav.origin ? 0 : project(Nav.pts, Nav.cum, here), v: 0, mult: lastMult, off: null, last: Date.now(), real: null };
    // 从路线起点开（定位可能离路线有点远）：直接把车放到路线上
    GPSS.drive = true; S.gear = 'D';
    drv.t = setInterval(driveStep, 1000); driveStep();
  }
  function driveStep() {
    if (!drv) return;
    if (Nav.state !== 'active' || !Nav.pts) { drive(false); return; }
    const now = Date.now(), dt = Math.min(2, (now - drv.last) / 1000) * drv.mult; drv.last = now;
    let ll, hdg;
    if (drv.off) {                                                     // 开错路中：沿侧面方向直开
      if (Nav.pts !== drv.pts || drv.off.left <= 0) {                  // 已经重新规划（或开够了）→ 回到路线上
        drv.pts = Nav.pts; drv.s = project(Nav.pts, Nav.cum, drv.off.ll); drv.off = null;
      } else {
        drv.v = Math.min(drv.v + 2 * dt, 40 / 3.6);
        const d = drv.v * dt; drv.off.left -= d; drv.off.ll = destPoint(drv.off.ll, drv.off.hdg, d);
        ll = drv.off.ll; hdg = drv.off.hdg;
      }
    }
    if (!drv.off) {
      if (Nav.pts !== drv.pts) { drv.pts = Nav.pts; drv.s = project(Nav.pts, Nav.cum, GPSS.fix ? [GPSS.fix.lat, GPSS.fix.lng] : Nav.pts[0]); }
      const total = Nav.total || 0, s0 = drv.s;
      // 限速：下一个转弯前减到 25 km/h，终点前停下
      let allow = 60 / 3.6;
      for (const st of Nav.steps) { if (st.at > s0 + 1 && TURNY[(st.maneuver || {}).type]) { allow = Math.min(allow, Math.sqrt(Math.pow(25 / 3.6, 2) + 2 * 2.2 * Math.max(0, st.at - s0 - 15))); break; } }
      allow = Math.min(allow, Math.sqrt(2 * 2.2 * Math.max(0, total - s0 - 8)));
      drv.v = Math.max(0, Math.min(drv.v + 2.5 * dt, allow));
      drv.s = Math.min(total, s0 + drv.v * dt);
      const p = pointAt(Nav.pts, Nav.cum, drv.s); ll = p.ll; hdg = p.hdg;
      if (total - drv.s < 3) drv.v = 0;
    }
    S.speed = drv.v * 3.6; S.gear = 'D'; S.trip = (S.trip || 0) + drv.v * dt / 1000;
    if (drv.tunnelUntil > now) return;                                // 模拟隧道：车照样往前开，但不给定位
    GPSS.fix = { lat: ll[0], lng: ll[1], accuracy: 5, speed: drv.v * drv.mult, heading: hdg, ts: now };   // 倍速时地图按真实移动速度预测，才顺
    GPSS.lastFix = now; GPSS.err = null; $('noGps').classList.remove('show');
    listeners.forEach(fn => fn(GPSS.fix));
    render();
  }
  function wrongTurn() {
    if (!drv || drv.off) return;
    const f = GPSS.fix; if (!f) return;
    const side = Math.random() < 0.5 ? -90 : 90;
    drv.off = { ll: [f.lat, f.lng], hdg: ((f.heading || 0) + side + 360) % 360, left: 450 };
    drv.v = Math.max(drv.v, 25 / 3.6);
    toast('模拟：开错路了（' + (side < 0 ? '向左' : '向右') + '拐出路线）', 2500);
  }
  function driveMult() { if (!drv) return 1; drv.mult = lastMult = drv.mult === 1 ? 2 : drv.mult === 2 ? 4 : 1; return drv.mult; }
  function tunnel(ms) { if (drv) drv.tunnelUntil = Date.now() + ms; }
  return { start, restart, refreshMode, onFix: fn => listeners.push(fn), drive, wrongTurn, driveMult, tunnel, driving: () => !!drv, mult: () => drv ? drv.mult : 1 };
})();

/* ================= 行程 ================= */
const Trip = {
  cur: null, hist: store.get('tripHist', []), last: null, recording: store.get('trackOn', true), showing: false,
  fresh() { return { start: Date.now(), dist: 0, moveMs: 0, max: 0, pts: [] }; },
  load() { const t = store.get('trip', null); this.cur = t && t.start ? t : this.fresh(); },
  save() { store.set('trip', this.cur); },
  update(f) {
    if (!this.cur) this.load();
    const c = this.cur, now = f.ts || Date.now();
    if (f.accuracy != null && f.accuracy > 40) return;
    const ll = [f.lat, f.lng];
    let sp = f.speed != null && isFinite(f.speed) ? f.speed * 3.6 : null;
    if (this.last) {
      const d = haversine(this.last.ll, ll), dt = (now - this.last.ts) / 1000;
      if (sp == null && dt > 0) sp = d / dt * 3.6;
      if (dt > 0 && dt < 60 && sp != null && sp > 3 && d < 500 && d / dt < 70) {            // 超过 250km/h 的跳点丢掉
        c.dist += d; c.moveMs += dt * 1000; c.max = Math.max(c.max, sp);
      }
      const lp = c.pts.length ? c.pts[c.pts.length - 1] : null;
      if (this.recording && (!lp || haversine(lp, ll) >= 15) && (sp == null || sp > 3)) { c.pts.push([+ll[0].toFixed(6), +ll[1].toFixed(6)]); if (c.pts.length > 6000) c.pts.splice(0, 1000); }
    }
    this.last = { ll, ts: now };
    if (!this._sv || now - this._sv > 10000) { this._sv = now; this.save(); }
    if (this.showing) MapView.setTrail(c.pts);
    this.renderStats();
  },
  /* 行程页最上面四格：显示「这一趟」（自动行程记录正在记的那趟）；没在开车就是 0 */
  renderStats() {
    if (!$('t-dist')) return;
    const c = (window.Drives && Drives.cur) || { dist: 0, moveMs: 0, max: 0 };
    $('t-dist').textContent = (c.dist / 1000).toFixed(1);
    const m = Math.round(c.moveMs / 60000); $('t-time').textContent = Math.floor(m / 60) + ':' + pad2(m % 60);
    const avg = c.moveMs > 5000 ? c.dist / (c.moveMs / 1000) * 3.6 : null;
    $('t-avg').textContent = avg == null ? '--' : Math.round(avg);
    $('t-max').textContent = c.max > 0 ? Math.round(c.max) : '--';
  }
};
Trip.load();
GPS.onFix(f => Trip.update(f));

/* =====================================================================
   导航：Nominatim 搜索 → OSRM 路线 → 逐向指引
   · Nominatim 规则：每秒最多 1 次请求，不做边打边搜，必须带识别来源（APK 里用自带 User-Agent）
   · OSRM 公共演示服务器仅适合个人轻量使用；以后量大或想稳定，换成自己的 OSRM / Valhalla
   ===================================================================== */
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
/* =====================================================================
   TomTom 搜索（有密钥才用）：商业数据，马来西亚的店、新地址、乡下地方比 OpenStreetMap 全，还能容忍错字
   · search：搜索 / 边打边搜   · nearby：附近分类（油站…）   · alongRoute：沿路线找
   · details / photo：地点详情（营业时间、评分、照片）
   ===================================================================== */
const TT = {
  B: 'https://api.tomtom.com/search/2/',
  on() { return !!CFG.tomtomKey; },
  k() { return 'key=' + encodeURIComponent(CFG.tomtomKey); },
  here() { const f = GPSS.fix || (MapView.state.me && { lat: MapView.state.me[0], lng: MapView.state.me[1] }); return f ? [f.lat, f.lng] : null; },
  async get(url, ms, opt) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms || 9000);
    if (opt && opt.signal) opt.signal.addEventListener('abort', () => ctl.abort());
    try { const r = await fetch(url, Object.assign({}, opt || {}, { signal: ctl.signal })); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    finally { clearTimeout(to); }
  },
  place(r) {
    const poi = r.poi || {}, a = r.address || {}, pos = r.position || {};
    const street = [a.streetNumber, a.streetName].filter(Boolean).join(' ');
    const name = poi.name || street || a.municipalitySubdivision || a.municipality || a.freeformAddress || '';
    const det = r.dataSources && r.dataSources.poiDetails && r.dataSources.poiDetails[0];
    return { name, sub: a.freeformAddress && a.freeformAddress !== name ? a.freeformAddress : [a.municipality, a.countrySubdivision].filter(Boolean).join(', '),
      ll: [+pos.lat, +pos.lon], info: { src: 'tomtom', phone: poi.phone || '', url: poi.url || '', hours: poi.openingHours || null, detailId: det ? det.id : '',
        brand: poi.brands && poi.brands[0] ? poi.brands[0].name : '', detour: r.detourTime } };
  },
  bias(ll) { ll = ll || this.here(); return ll ? '&lat=' + ll[0].toFixed(5) + '&lon=' + ll[1].toFixed(5) : ''; },
  async search(q, o) {
    o = o || {};
    const j = await this.get(this.B + 'search/' + encodeURIComponent(q) + '.json?' + this.k() + '&limit=' + (o.limit || 8) + '&countrySet=' + searchCC().join(',').toUpperCase() + '&language=en-GB&openingHours=nextSevenDays'
      + (o.typeahead ? '&typeahead=true' : '') + this.bias(o.ll) + (o.radius ? '&radius=' + o.radius : ''), o.ms || 9000, { signal: o.signal });
    return (j.results || []).map(r => this.place(r)).filter(p => p.name && isFinite(p.ll[0]));
  },
  async nearby(cats, ll, radius, limit, signal) {
    const j = await this.get(this.B + 'nearbySearch/.json?' + this.k() + '&lat=' + ll[0].toFixed(5) + '&lon=' + ll[1].toFixed(5) + '&radius=' + radius + '&limit=' + (limit || 50)
      + '&categorySet=' + cats + '&language=en-GB&openingHours=nextSevenDays', 9000, { signal });
    return (j.results || []).map(r => this.place(r)).filter(p => p.name && isFinite(p.ll[0]));
  },
  async alongRoute(q, cats, pts, signal) {
    const j = await this.get(this.B + 'searchAlongRoute/' + encodeURIComponent(q) + '.json?' + this.k() + '&maxDetourTime=1200&limit=20&spreadingMode=auto&categorySet=' + cats + '&language=en-GB', 12000,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ route: { points: pts.map(p => ({ lat: +p[0].toFixed(5), lon: +p[1].toFixed(5) })) } }), signal });
    return (j.results || []).map(r => this.place(r)).filter(p => p.name && isFinite(p.ll[0]));
  },
  /* 按分类名字找（例如 toll gate = 收费站）；回传和 nearby 一样的格式，多带 cats（分类名字） */
  async category(q, ll, radius, limit) {
    const j = await this.get(this.B + 'categorySearch/' + encodeURIComponent(q) + '.json?' + this.k() + '&lat=' + ll[0].toFixed(5) + '&lon=' + ll[1].toFixed(5) + '&radius=' + radius + '&limit=' + (limit || 100) + '&language=en-GB', 12000);
    return (j.results || []).map(r => Object.assign(this.place(r), { cats: ((r.poi || {}).categories || []).join(',') })).filter(p => p.name && isFinite(p.ll[0]));
  },
  async details(id) { const j = await this.get(this.B + 'poiDetails.json?' + this.k() + '&id=' + encodeURIComponent(id), 9000); return j && j.result || null; },
  photo(id) { return this.B + 'poiPhoto?' + this.k() + '&id=' + encodeURIComponent(id) + '&width=640&height=400'; }
};
/* 搜索结果按「和你打的字有多像」排：名字 / 地址里对上的词越多越前面；差不多像的，TomTom 先、再按远近
   （以前照各家后台的排序 + 远近，一模一样的地址反而排在后面） */
function rankPlaces(q, list) {
  const norm = x => (window.CnName ? CnName.t2s(String(x || '')) : String(x || '')).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim();
  const nq = norm(q), first = norm(String(q || '').split(/[,，]/)[0]);
  const words = nq.split(' ').filter(w => w.length >= 2 && !/^(the|and|of|di|ke|dan|malaysia)$/.test(w));
  const cjk = (nq.match(/[\u4e00-\u9fff]/g) || []);
  const score = p => {
    const n = norm(p.name), all = n + ' ' + norm(p.sub);
    let s = 0;
    if (words.length) s += words.filter(w => all.includes(w)).length / words.length;
    if (cjk.length >= 2) s += cjk.filter(c => all.includes(c)).length / cjk.length;
    if (n && (n === nq || n === first)) s += 1.2;                         // 名字一模一样
    else if (n && first && (n.startsWith(first) || first.startsWith(n))) s += 0.5;
    else if (n && nq.includes(n) && n.length >= 4) s += 0.3;
    if (p.zh) s += 0.6;
    try { s += Places.bonus(p); } catch (e) {}                             // 常去的地方往前
    return s;
  };
  const SP = { tomtom: 0, google: 0, learn: 0, here: 1, osm: 2, foursquare: 3 };
  const sp = p => Math.min(...((p.info && p.info.srcs) || [p.info && p.info.src]).map(x => SP[x] != null ? SP[x] : 4));
  return list.map(p => ({ p, s: Math.round(score(p) * 4) / 4, k: sp(p), d: p.d != null ? p.d : 1e9 }))
    .sort((a, b) => b.s - a.s || a.k - b.k || a.d - b.d).map(x => x.p);
}
/* 多个来源的结果合并：同名且很近（或几乎同一点）算同一个地方，资料互相补；按离你远近排 */
/* 搜索的国家（设置里选，默认马来西亚）：只留这个国家的结果；选「附近几国」就是马来西亚、新加坡、文莱、泰国都要 */
const SEARCH_LAND = {
  my: { n: '马来西亚', cc: ['my'], box: [0.8, 7.5, 99.5, 119.4], no: [[0, 1.46, 103.55, 104.1], [6.75, 90, 0, 103], [4.4, 5.05, 114.2, 115.1]] },
  sg: { n: '新加坡', cc: ['sg'], box: [1.15, 1.48, 103.6, 104.1] },
  th: { n: '泰国', cc: ['th'], box: [5.6, 20.6, 97.3, 105.7] },
  bn: { n: '文莱', cc: ['bn'], box: [4.0, 5.1, 114.0, 115.4] },
  id: { n: '印尼', cc: ['id'], box: null },
  all: { n: '附近几国', cc: ['my', 'sg', 'bn', 'th'], box: null }
};
function searchLand() { return SEARCH_LAND[CFG.country] || SEARCH_LAND.my; }
function searchCC() { return searchLand().cc; }
function inMY(ll) {
  const L = searchLand(); if (!L.box || !ll || !isFinite(ll[0]) || !isFinite(ll[1])) return true;
  const la = +ll[0], ln = +ll[1], B = L.box;
  if (la < B[0] || la > B[1] || ln < B[2] || ln > B[3]) return false;
  return !(L.no || []).some(r => la >= r[0] && la <= r[1] && ln >= r[2] && ln <= r[3]);   // 例：马来西亚要扣掉新加坡、泰国南部那一块
}
function mergePlaces(lists, here, loose) {
  const out = [], norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
  const w1 = x => (String(x || '').toLowerCase().match(/[a-z0-9\u4e00-\u9fff]+/) || [''])[0];
  for (const L of lists) for (const p of (L || [])) {
    if (!p || !p.ll || !isFinite(p.ll[0]) || !isFinite(p.ll[1])) continue;
    if (Hidden.has(p)) continue;                                    // 自己藏起来的（那个来源的那一笔）
    const dup = out.find(o => { const d = haversine(o.ll, p.ll); return d < 25 || (d < 250 && norm(o.name) && norm(o.name) === norm(p.name))
      || (loose && d < 150 && w1(o.name) && (w1(o.name) === w1(p.name) || w1(o.info && o.info.brand) === w1(p.name) || w1(p.info && p.info.brand) === w1(o.name))); });
    if (dup) {
      const srcs = [...new Set([].concat((dup.info && dup.info.srcs) || (dup.info && dup.info.src ? [dup.info.src] : []), (p.info && p.info.src) ? [p.info.src] : []))];
      dup.info = Object.assign({}, p.info || {}, dup.info || {}, { srcs }); if (!dup.sub && p.sub) dup.sub = p.sub; continue;
    }
    out.push(Object.assign({}, p, { info: Object.assign({}, p.info || {}, { srcs: p.info && p.info.src ? [p.info.src] : [] }) }));
  }
  if (here) { out.forEach(p => p.d = haversine(here, p.ll)); out.sort((a, b) => a.d - b.d); }
  return out;
}
/* =====================================================================
   更多地图资料来源（Google / Foursquare / HERE）：自己的密钥，填了才用
   · 都经过 APK 发请求（window.Android.httpReq），不受网页跨网域限制；浏览器预览时退回 fetch
   · Google 每天最多用 CFG.googleCap 次（本机算），到了当天就不再问 Google，绝不超过免费额度
   ===================================================================== */
const XHTTP = { n: 0, cb: {} };
window.onHttp = (id, status, text) => { const f = XHTTP.cb[id]; if (f) { delete XHTTP.cb[id]; f(status, text); } };
function xfetch(url, o) {
  o = o || {}; const b = BRIDGE(), ms = o.ms || 9000;
  const wrap = (status, text) => ({ ok: status >= 200 && status < 300, status, text: () => text, json: () => { try { return JSON.parse(text); } catch (e) { return {}; } } });
  if (b && b.httpReq) return new Promise((res, rej) => {
    const id = 'h' + (++XHTTP.n), to = setTimeout(() => { delete XHTTP.cb[id]; rej(new Error('timeout')); }, ms);
    if (o.signal) o.signal.addEventListener('abort', () => { clearTimeout(to); delete XHTTP.cb[id]; rej(new Error('abort')); });
    XHTTP.cb[id] = (st, tx) => { clearTimeout(to); if (st === 0) rej(new Error(tx || 'net')); else res(wrap(st, tx)); };
    try { b.httpReq(id, o.method || 'GET', url, JSON.stringify(o.headers || {}), o.body || ''); } catch (e) { clearTimeout(to); rej(e); }
  });
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms);
  if (o.signal) o.signal.addEventListener('abort', () => ctl.abort());
  return fetch(url, { method: o.method || 'GET', headers: o.headers, body: o.body || undefined, signal: ctl.signal }).then(r => r.text().then(t => wrap(r.status, t))).finally(() => clearTimeout(to));
}
const here0 = () => { const f = GPSS.fix || (MapView.state.me && { lat: MapView.state.me[0], lng: MapView.state.me[1] }); return f ? [f.lat, f.lng] : null; };

/* ---------- Google（Places API New + 街景） ---------- */
const GG = {
  on() { return !!String(CFG.googleKey || '').trim(); },
  k() { return String(CFG.googleKey || '').trim(); },
  use() { const d = new Date().toDateString(); let u = store.get('gUse', null); if (!u || u.d !== d) u = { d, n: 0 }; return u; },
  can(n) { return this.on() && this.use().n + (n || 1) <= (+CFG.googleCap || 200); },
  count(n) { const u = this.use(); u.n += n || 1; store.set('gUse', u); },
  sess: null,
  async post(path, body, mask, signal) {
    if (!this.can()) throw new Error('cap'); this.count();
    const r = await xfetch('https://places.googleapis.com/v1/' + path, { method: 'POST', signal, ms: 8000, headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': this.k(), 'X-Goog-FieldMask': mask }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('G' + r.status); return r.json();
  },
  async get(path, mask) {
    if (!this.can()) throw new Error('cap'); this.count();
    const r = await xfetch('https://places.googleapis.com/v1/' + path, { ms: 8000, headers: { 'X-Goog-Api-Key': this.k(), 'X-Goog-FieldMask': mask } });
    if (!r.ok) throw new Error('G' + r.status); return r.json();
  },
  bias(ll, r) { return ll ? { circle: { center: { latitude: ll[0], longitude: ll[1] }, radius: r || 30000 } } : undefined; },
  place(p) { const l = p.location || {}; return { name: (p.displayName || {}).text || '', sub: p.formattedAddress || '', ll: [+l.latitude, +l.longitude], info: { src: 'google', gid: p.id } }; },
  async text(q, signal) {   // 文字搜索（Pro 级别：只要名称、地址、坐标）
    const j = await this.post('places:searchText', { textQuery: q, languageCode: 'zh-CN', regionCode: searchCC()[0].toUpperCase(), maxResultCount: 10, locationBias: this.bias(here0()) }, 'places.id,places.displayName,places.formattedAddress,places.location', signal);
    return (j.places || []).map(p => this.place(p)).filter(p => p.name && isFinite(p.ll[0]));
  },
  async suggest(q, signal) {   // 边打边提示：有 session 的联想不另算钱，选了才查坐标
    if (!this.sess) this.sess = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
    const j = await this.post('places:autocomplete', { input: q, languageCode: 'zh-CN', includedRegionCodes: searchCC(), sessionToken: this.sess, locationBias: this.bias(here0()) }, '*', signal);
    return (j.suggestions || []).map(x => x.placePrediction).filter(Boolean).map(p => ({ name: ((p.structuredFormat || {}).mainText || {}).text || (p.text || {}).text || '', sub: ((p.structuredFormat || {}).secondaryText || {}).text || '', ll: null, info: { src: 'google', gid: p.placeId } })).filter(p => p.name);
  },
  async locate(gid) {   // 选了联想结果：查坐标（结束这次 session）
    const tok = this.sess; this.sess = null;
    const j = await this.get('places/' + encodeURIComponent(gid) + (tok ? '?sessionToken=' + encodeURIComponent(tok) : ''), 'id,displayName,formattedAddress,location');
    return this.place(j);
  },
  async details(gid) {   // 地点卡：评分、营业时间、电话、网站、照片
    return this.get('places/' + encodeURIComponent(gid) + '?languageCode=zh-CN', 'rating,userRatingCount,currentOpeningHours,regularOpeningHours,nationalPhoneNumber,websiteUri,photos');
  },
  async find(name, ll) {   // 别的来源的地点：用名字在附近 250 米找 Google 的同一个地方
    const j = await this.post('places:searchText', { textQuery: name, maxResultCount: 1, locationBias: this.bias(ll, 250) }, 'places.id,places.displayName,places.location');
    const p = (j.places || [])[0]; if (!p) return null; const x = this.place(p);
    return haversine(x.ll, ll) < 300 ? x : null;
  },
  photo(name) { this.count(); return 'https://places.googleapis.com/v1/' + name + '/media?maxWidthPx=900&key=' + encodeURIComponent(this.k()); },
  TYPES: { fuel: ['gas_station'], parking: ['parking'], food: ['restaurant'], cafe: ['cafe'], hotel: ['lodging'], shop: ['supermarket', 'convenience_store'], atm: ['atm'] },
  async nearby(k, ll, r, signal) {
    const t = this.TYPES[k]; if (!t) return [];
    const j = await this.post('places:searchNearby', { includedTypes: t, maxResultCount: 20, languageCode: 'zh-CN', rankPreference: 'DISTANCE', locationRestriction: this.bias(ll, Math.min(r, 50000)) }, 'places.id,places.displayName,places.formattedAddress,places.location', signal);
    return (j.places || []).map(p => this.place(p)).filter(p => p.name && isFinite(p.ll[0]));
  },
  street(ll, hdg) {   // 街景静态图（没有街景时回 404，图片会自己消失）
    if (!this.can()) return null; this.count();
    return 'https://maps.googleapis.com/maps/api/streetview?size=900x500&location=' + ll[0].toFixed(6) + ',' + ll[1].toFixed(6) + '&heading=' + Math.round(hdg) + '&fov=85&pitch=0&source=outdoor&return_error_code=true&key=' + encodeURIComponent(this.k());
  },
  hours(h) {   // → PlaceCard 用的 {text, open}
    if (!h) return null;
    const d = new Date().getDay(), w = (h.weekdayDescriptions || [])[(d + 6) % 7];
    return { text: w ? w.replace(/^[^:：]+[:：]\s*/, '今天 ') : '', open: h.openNow };
  }
};
/* ---------- Foursquare（餐厅、咖啡馆、店铺很多） ---------- */
const FSQ = {
  on() { return !!String(CFG.fsqKey || '').trim(); },
  async q(params, signal) {
    const r = await xfetch('https://places-api.foursquare.com/places/search?' + new URLSearchParams(params), { signal, ms: 8000, headers: { Authorization: 'Bearer ' + String(CFG.fsqKey).trim(), 'X-Places-Api-Version': '2025-06-17' } });
    if (!r.ok) throw new Error('F' + r.status);
    return (r.json().results || []).map(p => ({ name: p.name || '', sub: (p.location || {}).formatted_address || '', ll: [+p.latitude, +p.longitude], info: { src: 'foursquare', fsq: p.fsq_place_id || p.fsq_id, cat: ((p.categories || [])[0] || {}).name || '' } })).filter(p => p.name && isFinite(p.ll[0]));
  },
  search(q, signal) { const h = here0(); return this.q(Object.assign({ query: q, limit: 10 }, h ? { ll: h[0].toFixed(5) + ',' + h[1].toFixed(5), radius: 50000 } : {}), signal); },
  WORDS: { fuel: 'petrol station', parking: 'parking', food: 'restaurant', cafe: 'cafe', hotel: 'hotel', shop: 'supermarket', atm: 'atm' },
  nearby(k, ll, r, signal) { return this.WORDS[k] ? this.q({ query: this.WORDS[k], ll: ll[0].toFixed(5) + ',' + ll[1].toFixed(5), radius: Math.min(r, 100000), sort: 'DISTANCE', limit: 30 }, signal) : Promise.resolve([]); }
};
/* ---------- HERE（地址、路况事故、限速） ---------- */
const HERE = {
  on() { return !!String(CFG.hereKey || '').trim(); },
  k() { return encodeURIComponent(String(CFG.hereKey).trim()); },
  /* 每天最多问 HERE 几次（本机算，设置里改；到了当天就不再问，免得超出免费额度） */
  use() { const d = new Date().toDateString(); let u = store.get('hUse', null); if (!u || u.d !== d) u = { d, n: 0 }; return u; },
  useM() { const m = new Date().toISOString().slice(0, 7); let u = store.get('hUseM', null); if (!u || u.m !== m) u = { m, n: 0 }; return u; },
  can() { return this.use().n < (+CFG.hereCap || 100) && this.useM().n < (+CFG.hereCapM || 2500); },
  count() { const u = this.use(), m = this.useM(); u.n++; m.n++; store.set('hUse', u); store.set('hUseM', m); },
  item(x) { const p = x.position || x.access && x.access[0] || {}; return { name: x.title || '', sub: (x.address || {}).label || '', ll: [+p.lat, +p.lng], info: { src: 'here', phone: (((x.contacts || [])[0] || {}).phone || [{}])[0].value || '', hoursText: ((x.openingHours || [])[0] || {}).text ? x.openingHours[0].text.join('、') : '' } }; },
  async get(url, signal) { if (!this.can()) throw new Error('cap'); this.count(); const r = await xfetch(url + '&apiKey=' + this.k(), { signal, ms: 8000 }); if (!r.ok) throw new Error('H' + r.status); return r.json(); },
  at() { const h = here0() || [3.139, 101.6869]; return h[0].toFixed(5) + ',' + h[1].toFixed(5); },
  async search(q, signal) { const j = await this.get('https://discover.search.hereapi.com/v1/discover?at=' + this.at() + '&limit=10&lang=zh-CN&q=' + encodeURIComponent(q), signal); return (j.items || []).map(x => this.item(x)).filter(p => p.name && isFinite(p.ll[0])); },
  async suggest(q, signal) { const j = await this.get('https://autosuggest.search.hereapi.com/v1/autosuggest?at=' + this.at() + '&limit=6&lang=zh-CN&q=' + encodeURIComponent(q), signal); return (j.items || []).filter(x => x.position).map(x => this.item(x)).filter(p => p.name); },
  CATS: { fuel: '700-7600-0116', parking: '800-8500-0000', food: '100-1000-0000', cafe: '100-1100-0010', hotel: '500-5000-0000', shop: '600-6300-0066', atm: '700-7010-0108' },
  async nearby(k, ll, r, signal) { if (!this.CATS[k]) return []; const j = await this.get('https://browse.search.hereapi.com/v1/browse?at=' + ll[0].toFixed(5) + ',' + ll[1].toFixed(5) + '&categories=' + this.CATS[k] + '&limit=40&lang=zh-CN&in=circle:' + ll[0].toFixed(5) + ',' + ll[1].toFixed(5) + ';r=' + Math.round(r), signal); return (j.items || []).map(x => this.item(x)).filter(p => p.name && isFinite(p.ll[0])); },
  /* 路况事故 → 换成 TomTom 的格式交给 Incidents（类型对应 TomTom 的 iconCategory） */
  TYPE: { accident: 1, construction: 9, roadClosure: 8, laneRestriction: 7, disabledVehicle: 14, congestion: 6, roadHazard: 3, weather: 3, flooding: 11, plannedEvent: 9, massTransit: 0, other: 0 },
  async incidents(ll, r) {
    const j = await this.get('https://data.traffic.hereapi.com/v7/incidents?in=circle:' + ll[0].toFixed(5) + ',' + ll[1].toFixed(5) + ';r=' + Math.round(r) + '&locationReferencing=shape');
    return (j.results || []).map(x => {
      const d = x.incidentDetails || {}, pt = ((((x.location || {}).shape || {}).links || [])[0] || {}).points || [];
      if (!pt.length) return null;
      return { properties: { id: 'here-' + d.id, iconCategory: d.roadClosed ? 8 : (this.TYPE[d.type] != null ? this.TYPE[d.type] : 0), magnitudeOfDelay: d.criticality === 'critical' ? 4 : d.criticality === 'major' ? 3 : 2, events: [{ description: (d.description || {}).value || '' }], endTime: d.endTime || '', from: '', to: '', roadNumbers: [], src: 'HERE' },
        geometry: pt.length > 1 ? { type: 'LineString', coordinates: pt.map(q => [q.lng, q.lat]) } : { type: 'Point', coordinates: [pt[0].lng, pt[0].lat] } };
    }).filter(Boolean);
  },
  /* HERE 的「弹性折线」解码 */
  decode(enc) {
    const T = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let i = 0; const nums = [];
    while (i < enc.length) { let v = 0, sh = 0, c; do { c = T.indexOf(enc[i++]); v |= (c & 31) << sh; sh += 5; } while (c & 32 && i < enc.length); nums.push(v); }
    const sgn = v => (v & 1) ? ~(v >>> 1) : (v >>> 1);
    const prec = nums[1] & 15, thirdDim = (nums[1] >> 4) & 7, m = Math.pow(10, prec), out = [];
    let la = 0, lo = 0, k = 2;
    while (k < nums.length) { la += sgn(nums[k++]); lo += sgn(nums[k++]); if (thirdDim) k++; out.push([la / m, lo / m]); }
    return out;
  },
  /* 导航路线的限速：HERE 算同一条路，拿每一段的限速，交给 SpeedLimit 当成路段 */
  async limits(from, to) {
    const j = await this.get('https://router.hereapi.com/v8/routes?transportMode=car&origin=' + from[0].toFixed(6) + ',' + from[1].toFixed(6) + '&destination=' + to[0].toFixed(6) + ',' + to[1].toFixed(6) + '&return=polyline&spans=speedLimit');
    const ways = [];
    ((j.routes || [])[0] || { sections: [] }).sections.forEach((sec, si) => {
      const pts = this.decode(sec.polyline || ''), sp = sec.spans || [];
      sp.forEach((s, i) => {
        if (!(s.speedLimit > 0)) return;
        const a = s.offset, b = i + 1 < sp.length ? sp[i + 1].offset : pts.length - 1;
        const seg = pts.slice(a, b + 1); if (seg.length < 2) return;
        ways.push({ id: 'here-' + si + '-' + i, kmh: Math.round(s.speedLimit * 3.6 / 5) * 5 || Math.round(s.speedLimit * 3.6), pts: seg });
      });
    });
    return ways;
  }
};
/* 已经没了的地方：只藏「那个来源的那一笔」，其它来源不受影响；设置里可以还原 */
const Hidden = {
  list: store.get('hiddenPl', []),
  key(p, src) { const i = p.info || {}; const id = src === 'google' ? i.gid : src === 'foursquare' ? i.fsq : src === 'tomtom' ? i.detailId : '';
    return src + ':' + (id || String(p.name || '').toLowerCase().replace(/\s+/g, '') + '@' + p.ll[0].toFixed(4) + ',' + p.ll[1].toFixed(4)); },
  has(p) { if (!this.list.length || !p || !p.ll) return false; const src = (p.info && p.info.src) || ''; if (!src) return false; const k = this.key(p, src); return this.list.some(h => h.k === k); },
  hide(p) {
    const srcs = (p.info && p.info.srcs && p.info.srcs.length ? p.info.srcs : [p.info && p.info.src]).filter(Boolean);
    srcs.forEach(src => { const k = this.key(p, src); if (!this.list.some(h => h.k === k)) this.list.push({ k, name: p.name, src, at: Date.now() }); });
    store.set('hiddenPl', this.list.slice(-300));
  },
  restore(k) { this.list = this.list.filter(h => h.k !== k); store.set('hiddenPl', this.list); }
};
/* 来源的小标签 */
const SRC_LBL = { mine: '🕘 常去', fav: '⭐ 收藏', learn: '学过的', google: 'Google', tomtom: 'TomTom', osm: 'OSM', foursquare: 'Foursquare', here: 'HERE' };
function srcTags(p) { const s = (p.info && p.info.srcs) || (p.info && p.info.src ? [p.info.src] : []); return s.length ? '<i class="srct">' + s.map(x => SRC_LBL[x] || x).join(' · ') + '</i>' : ''; }
const OSRM = 'https://router.project-osrm.org/route/v1/driving/';
const PHOTON = 'https://photon.komoot.io/api/';
/* =====================================================================
   路线规划：有 TomTom 密钥用 TomTom（算进实时路况），没有就用 OSRM
   统一成同一种格式：{ pts, distance, duration, delay, steps:[{at, maneuver:{type,modifier}, name}], toll, tollRoads, src }
   ===================================================================== */
const TT_MANEUVER = {
  ARRIVE: ['arrive'], ARRIVE_LEFT: ['arrive'], ARRIVE_RIGHT: ['arrive'], DEPART: ['depart'], WAYPOINT_LEFT: ['arrive'], WAYPOINT_RIGHT: ['arrive'], WAYPOINT_REACHED: ['arrive'],
  STRAIGHT: ['continue', 'straight'], KEEP_LEFT: ['fork', 'slight left'], KEEP_RIGHT: ['fork', 'slight right'],
  BEAR_LEFT: ['turn', 'slight left'], BEAR_RIGHT: ['turn', 'slight right'], TURN_LEFT: ['turn', 'left'], TURN_RIGHT: ['turn', 'right'],
  SHARP_LEFT: ['turn', 'sharp left'], SHARP_RIGHT: ['turn', 'sharp right'], MAKE_UTURN: ['turn', 'uturn'], TRY_MAKE_UTURN: ['turn', 'uturn'],
  ENTER_MOTORWAY: ['on ramp', 'straight'], ENTER_FREEWAY: ['on ramp', 'straight'], ENTER_HIGHWAY: ['on ramp', 'straight'],
  TAKE_EXIT: ['off ramp', 'slight left'], MOTORWAY_EXIT_LEFT: ['off ramp', 'slight left'], MOTORWAY_EXIT_RIGHT: ['off ramp', 'slight right'],
  SWITCH_PARALLEL_ROAD: ['merge', 'straight'], SWITCH_MAIN_ROAD: ['merge', 'straight'], ENTRANCE_RAMP: ['on ramp', 'straight'],
  ROUNDABOUT_CROSS: ['roundabout', 'straight'], ROUNDABOUT_RIGHT: ['roundabout', 'right'], ROUNDABOUT_LEFT: ['roundabout', 'left'], ROUNDABOUT_BACK: ['roundabout', 'uturn'],
  TAKE_FERRY: ['continue', 'straight'], FOLLOW: ['continue', 'straight']
};
const TOLL_DATA = [   // [站名, 路号, 小型车价格 RM, 纬度, 经度]  来源：用户提供的收费站文件（2026），经过时弹窗核对
  ['Penchala','E11',2.10,3.1538,101.6114],['Petaling Jaya (PJS)','E11',2.10,3.0844,101.6152],['Puchong Barat','E11',2.10,3.0185,101.6083],
  ['Puchong Selatan','E11',2.10,2.9774,101.6228],['Kemuning','E5',2.00,2.9998,101.5312],['Sunway','E5',2.00,3.0592,101.6067],
  ['Awan Besar','E5',2.00,3.0631,101.6664],['Awan Kecil','E5',2.00,3.0645,101.6742],['Batu','E33',2.50,3.2041,101.6852],
  ['Ayer Panas','E33',2.50,3.1923,101.7258],['Sentul Pasar','E33',2.50,3.1979,101.6961],['Segambut','E33',2.50,3.1868,101.6534],
  ['Salak South','E20',2.00,3.0998,101.7032],['Seri Kembangan','E20',2.20,2.9994,101.6788],['Putrajaya','E20',3.50,2.9642,101.6579],
  ['Pantai','E23',2.50,3.1245,101.6631],['Damansara','E23',2.00,3.1332,101.6295],['Bukit Kiara','E23',3.00,3.1589,101.6462],
  ['Alam Damai','E19',2.30,3.0695,101.7451],['Bukit Teratai','E19',2.30,3.1128,101.7634],['Ampang (SUKE)','E19',2.30,3.1512,101.7689],
  ['Denai Alam','E31',2.30,3.1632,101.5194],['RRIM (Kwasa Damansara)','E31',2.30,3.1721,101.5582],['Kota Damansara (DASH)','E31',2.30,3.1654,101.5941],
  ['Chan Sow Lin','E39',3.50,3.1289,101.7165],['Setiawangsa','E39',3.50,3.1812,101.7412],['Taman Melati','E39',3.50,3.2265,101.7289],
  ['Mines (Utara & Selatan)','E9',2.00,3.0335,101.7082],['Loke Yew','E9',2.00,3.1241,101.7185],['Pantai Dalam','E10',2.30,3.0992,101.6681],
  ['PJS 5','E10',2.30,3.0815,101.6382],['PJS 2','E10',1.00,3.0801,101.6245],['Batu 9 (Cheras)','E7',1.30,3.0715,101.7662],
  ['Batu 11 (Cheras)','E7',1.30,3.0452,101.7731],['Sungai Long (SILK)','E18',1.80,3.0445,101.7921],['Bukit Kajang','E18',1.80,3.0012,101.7892],
  ['Sungai Ramal','E18',1.80,2.9915,101.7512],['Sungai Balak','E18',1.80,3.0215,101.7589],['Dato\' Keramat (AKLEH)','E12',2.50,3.1642,101.7295],
  ['SMART Tunnel','E38',3.00,3.1385,101.7212],['Seri Muda (LKSA)','E13',1.70,3.0352,101.5361],['Alam Impian (LKSA)','E13',0.90,3.0182,101.5194],
  ['Bukit Jelutong (GCE)','E35',1.90,3.1125,101.5582],['Elmina (GCE)','E35',1.90,3.1912,101.5184],['Lagong (GCE)','E35',1.90,3.2712,101.5294],
  ['Gombak (KLK)','E8',6.00,3.2422,101.7272],['Bentong (KLK)','E8',3.50,3.5042,101.8841],['Jambatan Pulau Pinang (Penang Bridge 1)','E36',7.00,5.3765,100.3951],
  ['Jambatan Sultan Abdul Halim Muadzam Shah (Penang Bridge 2)','E28',8.50,5.2285,100.4312],['Bangunan Sultan Iskandar (JB Causeway CIQ)','E2',2.90,1.4648,103.7652],['Tanjung Kupang (Second Link CIQ)','E3',6.14,1.3782,103.6124],
  ['Ijok','E25',2.50,3.3218,101.4182],['Kuang Timur','E25',2.50,3.2681,101.5512],['Kuang Barat','E25',2.50,3.2715,101.5389],
  ['Kundang Timur','E25',2.50,3.2842,101.5165],['Kundang Barat','E25',2.50,3.2869,101.5042],['Taman Rimba Templer','E25',2.50,3.2985,101.6184],
  ['Bukit Raja (Sepadu)','E30',1.00,3.0642,101.4712],['Sungai Rasau (Sepadu)','E30',1.00,3.0589,101.4518],['Kapar (Sepadu)','E30',0.60,3.0615,101.4125],
  ['Bandar Bukit Raja (Sepadu)','E30',1.30,3.0812,101.4385],['Sungai Nyior','E15',1.20,5.4125,100.3712],['Bagan Ajam','E15',1.50,5.4412,100.3821],
  ['Perai (BORR)','E15',1.60,5.3852,100.3845],['Kubang Semang','E17',1.60,5.4021,100.4612],['Lunas','E17',1.60,5.4245,100.5312],
  ['Mambau','E29',3.20,2.6712,101.8942],['Lukut','E29',1.30,2.5785,101.8215],['Senai (LINKEDUA)','E3',2.30,1.6185,103.6542],
  ['Lima Kedai','E3',4.40,1.4812,103.6125],['Perling','E3',2.30,1.4685,103.6712]
];
/* 过路费估算
   · 开放式收费站（市区高速、桥、固定价的站）：路线经过哪个站（离路线 60 米内）就加那个站的价格，价格用 TOLL_DATA，你核对改过的优先
   · 封闭式长途（PLUS、ELITE、LPT、WCE…）：没有固定价，按路线走在这条路上的公里数乘每公里单价
   · 认不出的收费路段记「部分不明」 */
const Toll = {
  INTER: /\bE\s?(1|2|6|8|21|22|26|27|32)\b|PLUS|ELITE|LPT|Karak|Utara|Selatan|Pantai Timur|WCE|EKVE|SKVE|LEKAS|SDE/i,
  RATES: { E1: 0.118, E2: 0.118, E6: 0.118, E8: 0.12, E32: 0.16, E27: 0.25, E26: 0.15, E21: 0.145, E22: 0.165 },
  rate(names) {
    for (const n of names) { const m = /\bE\s?(\d+)\b/i.exec(n); if (m && this.RATES['E' + m[1]]) return this.RATES['E' + m[1]]; if (/WCE/i.test(n)) return 0.16; if (/EKVE/i.test(n)) return 0.25; if (/SKVE/i.test(n)) return 0.15; if (/LEKAS/i.test(n)) return 0.145; if (/SDE/i.test(n)) return 0.165; if (/LPT|Pantai Timur/i.test(n)) return 0.12; }
    return 0.118;
  },
  PLAZAS: TOLL_DATA.map(a => ({ id: a[1] + ':' + a[0], name: a[0], ref: a[1], price: a[2], ll: [a[3], a[4]] })),
  /* 站名对照：去掉「Plaza Tol / Toll Plaza」、括号、标点再比（OpenStreetMap 的名字和表里的写法常不一样） */
  norm(n) { return String(n || '').toLowerCase().replace(/plaza\s*tol(l)?|toll\s*plaza|\btol(l)?\b|\(.*?\)|[^a-z0-9]/g, ''); },
  match(name) {
    const k = this.norm(name); if (k.length < 3) return null;
    return this.PLAZAS.find(z => { const a = this.norm(z.name); return a === k || (a.length >= 4 && k.length >= 4 && (a.includes(k) || k.includes(a))); }) || null;
  },
  /* OpenStreetMap 上真实的收费亭位置（app 本来就会下载身边 20 公里和路线沿路的）→ 变成可以比对的站：
     名字对得上表 → 用表的站（价格、核对记录都共用）；对不上 → 用 OSM 自己的编号，价格看你有没有输入过 */
  osmBooths() {
    const src = (typeof Tolls !== 'undefined' ? Tolls.near.concat(Tolls.route || [], Tolls.tt || []) : []), out = [];
    src.forEach(b => {
      const t = b.name && b.name !== '收费站' ? this.match(b.name) : null;
      const id = t ? t.id : 'osm:' + (b.name && b.name !== '收费站' ? this.norm(b.name) : b.ll[0].toFixed(3) + ',' + b.ll[1].toFixed(3));
      if (out.some(o => o.id === id && haversine(o.ll, b.ll) < 1500)) return;
      out.push({ id, name: t ? t.name : b.name, ref: t ? t.ref : '', price: t ? t.price : null, ll: b.ll, osm: true });
    });
    return out;
  },
  chk: store.get('tollChk', {}),                                  // { 站id: { p: 你改的价格 } }，有记录 = 已核对，不再弹窗
  price(p) { const c = this.chk[p.id]; return c && c.p != null ? c.p : p.price; },
  isFar(p) { const c = this.chk[p.id]; return !!(c && c.far); },     // 你标成「长途按距离收」的站：不算固定价
  saveChk() { store.set('tollChk', this.chk); },
  // 路线经过的收费站（离路线 60 米内）
  plazasOn(P) {
    if (!P || P.length < 2) return [];
    let a = 90, b = -90, c = 200, e = -200;
    for (const p of P) { if (p[0] < a) a = p[0]; if (p[0] > b) b = p[0]; if (p[1] < c) c = p[1]; if (p[1] > e) e = p[1]; }
    const out = [];
    for (const z of this.PLAZAS.concat(this.osmBooths().filter(o => !this.isFar(o) && this.price(o) != null))) {
      if (z.ll[0] < a - 0.002 || z.ll[0] > b + 0.002 || z.ll[1] < c - 0.002 || z.ll[1] > e + 0.002) continue;
      const kx = Math.cos(z.ll[0] * D2R) * 111320, ky = 110540, px = z.ll[1] * kx, py = z.ll[0] * ky; let bd = 1e9, bi = 0;
      for (let i = 1; i < P.length; i++) {
        const ax = P[i - 1][1] * kx, ay = P[i - 1][0] * ky, bx = P[i][1] * kx, by = P[i][0] * ky, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2)), dd = Math.hypot(ax + dx * t - px, ay + dy * t - py);
        if (dd < bd) { bd = dd; bi = i; }
      }
      if (bd <= 150) out.push({ z, i: bi, d: bd });                 // 收费站的点常标在收费广场中间，离路线线条可以有一百多米
    }
    // 同一个站两个方向各有一个点（相隔几百米内、同名同路号）：只算一次，取离路线近的那个
    const keep = [];
    out.sort((x, y) => x.d - y.d).forEach(o => { if (!keep.some(k => (k.z.id === o.z.id || (k.z.name === o.z.name && k.z.ref === o.z.ref)) && haversine(k.z.ll, o.z.ll) < 1500)) keep.push(o); });
    return keep.sort((x, y) => x.i - y.i).map(x => x.z);
  },
  estimate(segs, pts) {
    let rm = 0, unknown = 0, inter = 0, urban = 0;
    (segs || []).forEach(g => {
      if (g.len < 200) return;
      if (g.names.some(n => this.INTER.test(n)) || (!g.names.length && g.len > 25000)) { rm += g.len / 1000 * this.rate(g.names); inter++; } else urban++;
    });
    const pl = this.plazasOn(pts);
    pl.forEach(z => { rm += this.price(z); });
    if (urban && !pl.length) rm += urban * 2;                        // 有收费路段，但表里没有对得上的站：照以前先估每段约 RM 2
    if (!pl.length && !inter && !urban && !unknown) return null;
    return { rm: Math.round(rm * 10) / 10, n: pl.length + inter, unknown, plazas: pl.map(z => z.name) };
  },
  apply(r) {                                                        // 给一条路线算收费（Routing.plan 里每条路线都走这里）
    r.tollEst = this.estimate(r.tollSegs, r.pts);
    if (r.tollEst && r.tollEst.plazas.length) { r.toll = true; if (!r.tollRoads.length) r.tollRoads = r.tollEst.plazas.slice(0, 3); }
    return r;
  },
  text(e) { return !e ? '' : (e.rm > 0 ? '约 RM ' + (e.rm < 10 ? e.rm.toFixed(1) : Math.round(e.rm)) : '') + (e.unknown ? (e.rm > 0 ? '+' : '') + '部分不明' : '') + '（估）'; }
};
/* =====================================================================
   离线路线（西马）：没网 / 路线服务器连不上时，平板自己算路线（BRouter + 下载好的西马路网）
   · 设置 → 地图 → 离线路线 下载（两个区块，经度 100–105、纬度 0–10）
   · 离线路线没有路名、没有实时路况和收费资料，只给转弯指引；有网就照常用 TomTom / OSRM
   ===================================================================== */
var Offline = {
  st: {}, cb: {}, n: 0,
  status() { const b = BRIDGE(); try { this.st = b && b.offlineStatus ? JSON.parse(b.offlineStatus()) : {}; } catch (e) { this.st = {}; } return this.st; },
  ready() { const s = this.status(); return !!(s.have && s.need && s.have.length >= s.need); },
  label() {
    const s = this.status(); if (!BRIDGE() || !BRIDGE().offlineStatus) return '要在平板 APK 里用';
    if (s.busy) return this.prog || '正在连线 brouter.de…';             // 下载中：显示最新进度（设置页刷新也不会盖掉）
    if (!s.have || !s.have.length) return '还没下载（约 100–200 MB，用 Wi-Fi 下载比较好）';
    return (s.have.length >= s.need ? '已下载 ✓ ' : '只下载了一部分 ') + (s.bytes / 1048576).toFixed(0) + ' MB · ' + new Date(s.at).toLocaleDateString('zh-CN');
  },
  download() { const b = BRIDGE(); if (!b || !b.offlineDownload) { toast('要在平板 APK 里用'); return; } if (this.status().busy) { if (b.offlineCancel) b.offlineCancel(); toast('已停止，下次按下载会接着下载', 2500); return; } this.prog = ''; this.sp = null; b.offlineDownload(); toast('开始下载西马路网（约 100–200 MB），可以继续用别的功能', 3000); this.paint('正在连线 brouter.de…'); },
  del() { const b = BRIDGE(); if (b && b.offlineDelete) b.offlineDelete(); this.paint(); toast('离线路线资料已删除', 2000); },
  paint(t) { if ($('offInfo')) $('offInfo').textContent = t || this.label(); },
  /* BRouter 的指令 → 我们的转弯动作 */
  CMD: { 1: ['continue', 'straight'], 2: ['turn', 'left'], 3: ['turn', 'slight left'], 4: ['turn', 'sharp left'], 5: ['turn', 'right'], 6: ['turn', 'slight right'], 7: ['turn', 'sharp right'],
    8: ['fork', 'slight left'], 9: ['fork', 'slight right'], 10: ['turn', 'uturn'], 11: ['turn', 'uturn'], 15: ['turn', 'uturn'], 13: ['roundabout', 'right'], 14: ['roundabout', 'left'], 17: ['off ramp', 'slight left'], 18: ['off ramp', 'slight right'], 100: ['arrive'] },
  route(from, to, opt) {
    const b = BRIDGE(); if (!b || !b.offlineRoute) return Promise.reject(new Error('没有离线路线'));
    const id = 'o' + (++this.n);
    return new Promise((res, rej) => {
      const to2 = setTimeout(() => { delete this.cb[id]; rej(new Error('离线算路线超时')); }, 70000);
      this.cb[id] = j => {
        clearTimeout(to2); delete this.cb[id];
        if (!j || j.err || !j.pts || j.pts.length < 2) { rej(new Error('离线路线：' + (j && j.err || '算不出来'))); return; }
        const pts = j.pts, cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]));
        const steps = [{ at: 0, maneuver: { type: 'depart' }, name: '', sign: '' }];
        (j.hints || []).forEach(h => { const m = this.CMD[h[1]]; if (!m || m[0] === 'arrive' || m[0] === 'continue') return; steps.push({ at: cum[Math.min(cum.length - 1, h[0])], maneuver: { type: m[0], modifier: m[1], exit: h[2] || null }, name: '', sign: '' }); });
        steps.push({ at: cum[cum.length - 1], maneuver: { type: 'arrive' }, name: '', sign: '' });
        res({ pts, distance: j.dist || cum[cum.length - 1], duration: j.secs || cum[cum.length - 1] / 13, delay: 0, steps, toll: false, tollRoads: [], tollSegs: [], tollEst: null, src: 'offline' });
      };
      try { b.offlineRoute(id, from[0], from[1], to[0], to[1], !!(opt && opt.avoidToll)); } catch (e) { clearTimeout(to2); delete this.cb[id]; rej(e); }
    });
  },
  async test() {
    const f = GPSS.fix; if (!f) { toast('还没有定位'); return; }
    if (!this.ready()) { toast('先下载离线路线资料'); return; }
    this.paint('正在离线试算（到 KLCC）…'); const t0 = Date.now();
    try { const r = await this.route([f.lat, f.lng], [3.1579, 101.7116], {}); this.paint('试算成功 ✓ ' + (r.distance / 1000).toFixed(1) + ' 公里 · ' + fmtDur(r.duration) + ' · ' + r.steps.length + ' 个转弯 · 用了 ' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒'); }
    catch (e) { this.paint('试算失败：' + e.message); }
  }
};
window.onOfflineRoute = (id, j) => { const f = Offline.cb[id]; if (f) f(j); };
window.onOfflineDl = o => {
  const O = Offline;
  if (o.end) { O.prog = ''; O.paint(o.err ? '下载失败：' + o.err : null); toast(o.err ? '离线路线下载：' + o.err : '西马离线路线下载好了 ✓', 4000, o.err ? 'warn' : ''); return; }
  if (o.done < 0) { O.prog = '正在连线 brouter.de（第 ' + (o.k + 1) + ' / ' + o.n + ' 块）…'; O.paint(O.prog); return; }
  // 速度和剩下时间（最近 5 秒平均）
  const now = Date.now(); if (!O.sp || O.sp.k !== o.k) O.sp = { k: o.k, pts: [] };
  O.sp.pts.push([now, o.done]); while (O.sp.pts.length > 2 && now - O.sp.pts[0][0] > 5000) O.sp.pts.shift();
  const a = O.sp.pts[0], bps = now - a[0] > 500 ? (o.done - a[1]) / ((now - a[0]) / 1000) : 0;
  const mb = x => (x / 1048576).toFixed(x < 10485760 ? 1 : 0), left = o.total > 0 && bps > 0 ? (o.total - o.done) / bps : 0;
  O.prog = '第 ' + (o.k + 1) + ' / ' + o.n + ' 块：' + mb(o.done) + (o.total > 0 ? ' / ' + mb(o.total) : '') + ' MB'
    + (bps > 0 ? ' · ' + (bps / 1048576).toFixed(1) + ' MB/秒' : '') + (left > 5 ? ' · 还要约 ' + (left < 90 ? Math.round(left) + ' 秒' : Math.round(left / 60) + ' 分钟') : '');
  O.paint(O.prog);
};
const Routing = {
  /* 返回最多 3 条路线，按时间从短到长 */
  async plan(from, to, opt) {
    opt = opt || {};
    let list = [];
    const offOK = !this.vias(opt).length && Offline.ready();
    if (navigator.onLine === false && offOK) list = [await Offline.route(from, to, opt)];   // 明确没网：直接离线算
    if (!list.length && CFG.tomtomKey) { try { list = await this.tomtom(from, to, opt); } catch (e) { list = []; } }   // TomTom 出错就退回 OSRM
    // opt.via = 途经点 [lat,lng]（途中加一站）
    if (!list.length) {
      try { list = await this.osrm(from, to, opt); }
      catch (e) { if (!offOK) throw e; list = [await Offline.route(from, to, opt)]; try { NavLog.add('reroute', '用离线路线'); } catch (x) {} toast('连不上路线服务器，用离线路线', 2500); }
    }
    list.forEach(r => Toll.apply(r));                                  // 收费：经过的收费站价格加起来
    if (opt.quiet) list.forEach(r => { r.steps = r.steps.filter((st, i) => i === 0 || i === r.steps.length - 1 || !/^(arrive|depart)$/.test((st.maneuver || {}).type)); });   // 捷径的引导点不报「到达途经点」
    if (opt.avoidToll && list.some(r => !r.toll)) list = list.filter(r => !r.toll);
    return list.sort((a, b) => a.duration - b.duration).slice(0, 3);
  },
  async getJSON(url, ms) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms || 15000);
    try { const r = await fetch(url, { signal: ctl.signal }); return await r.json(); } finally { clearTimeout(to); }
  },
  vias(opt) { return opt.vias && opt.vias.length ? opt.vias : opt.via ? [opt.via] : []; },
  async osrm(from, to, opt) {
    const V = this.vias(opt);
    const base = OSRM + from[1] + ',' + from[0] + ';' + V.map(v => v[1] + ',' + v[0] + ';').join('') + to[1] + ',' + to[0] + '?overview=full&geometries=geojson&steps=true' + (V.length ? '' : '&alternatives=3');
    let j = await this.getJSON(base + (opt.avoidToll ? '&exclude=toll' : ''));
    if (opt.avoidToll && (!j || j.code !== 'Ok')) j = await this.getJSON(base);        // 服务器不支持避开收费：拿全部再挑
    if (!j || j.code !== 'Ok' || !j.routes || !j.routes.length) throw new Error((j && (j.message || j.code)) || 'no route');
    return j.routes.map(rt => {
      const pts = rt.geometry.coordinates.map(c => [c[1], c[0]]), steps = [], tollRoads = [], tollSegs = []; let acc = 0, toll = false, seg = null;
      (rt.legs || []).forEach(leg => leg.steps.forEach(st => {
        steps.push({ at: acc, maneuver: st.maneuver || {}, name: st.name || st.ref || '', sign: [st.exits ? '出口 ' + String(st.exits).split(';')[0] : '', st.destinations || ''].filter(Boolean).join(' → ') });
        const g = st.geometry && st.geometry.coordinates || [];
        for (let i = 1; i < g.length; i++) acc += haversine([g[i - 1][1], g[i - 1][0]], [g[i][1], g[i][0]]);
        if ((st.intersections || []).some(x => (x.classes || []).includes('toll'))) {
          toll = true; const n = st.ref || st.name; if (n && !tollRoads.includes(n)) tollRoads.push(n);
          if (!seg) { seg = { len: 0, names: [] }; tollSegs.push(seg); } seg.len += st.distance || 0; if (n) seg.names.push(n);
        } else if ((st.distance || 0) > 300) seg = null;                // 中间夹着一段不收费的路 = 下一段收费路
      }));
      return { pts, distance: rt.distance, duration: rt.duration, delay: 0, steps, toll, tollRoads: tollRoads.slice(0, 3), tollSegs, tollEst: null, src: 'osrm' };
    });
  },
  async tomtom(from, to, opt) {
    const V = this.vias(opt);
    const url = 'https://api.tomtom.com/routing/1/calculateRoute/' + from[0] + ',' + from[1] + ':' + V.map(v => v[0] + ',' + v[1] + ':').join('') + to[0] + ',' + to[1] + '/json?key=' + encodeURIComponent(CFG.tomtomKey)
      + (opt.departAt ? '&departAt=' + encodeURIComponent(opt.departAt) : '') + '&traffic=true&travelMode=car&routeType=fastest&maxAlternatives=' + (V.length || opt.departAt ? 0 : 2) + '&instructionsType=coded&sectionType=tollRoad&language=en-GB' + (opt.avoidToll ? '&avoid=tollRoads' : '');
    // 多要三种分段：塞车段、车道、限速。万一密钥/接口不支持，就退回只要收费路段
    let j = null;
    try { j = await this.getJSON(url + '&sectionType=traffic&sectionType=lanes&sectionType=speedLimit'); } catch (e) { j = null; }
    if (!j || !j.routes || !j.routes.length) j = await this.getJSON(url);
    if (!j || !j.routes || !j.routes.length) throw new Error((j && j.error && j.error.description) || 'no route');
    return j.routes.map(rt => {
      const pts = [].concat(...(rt.legs || []).map(l => l.points.map(p => [p.latitude, p.longitude])));
      const ins = (rt.guidance && rt.guidance.instructions) || [];
      const tollSecs = (rt.sections || []).filter(x => x.sectionType === 'TOLL_ROAD');
      const tollRoads = [];
      ins.forEach(i => { if (tollSecs.some(x => i.pointIndex >= x.startPointIndex && i.pointIndex <= x.endPointIndex)) { const n = (i.roadNumbers && i.roadNumbers[0]) || i.street; if (n && !tollRoads.includes(n)) tollRoads.push(n); } });
      const steps = ins.map(i => { const m = TT_MANEUVER[i.maneuver] || ['continue', 'straight']; return { at: i.routeOffsetInMeters || 0, maneuver: { type: m[0], modifier: m[1], exit: i.roundaboutExitNumber || null }, name: i.street || (i.roadNumbers || []).join(' / '),
        sign: [i.exitNumber ? '出口 ' + i.exitNumber : '', i.signpostText || i.towardsRoadName || ''].filter(Boolean).join(' → ') }; });
      const lastIns = ins[ins.length - 1] || {}, destSide = lastIns.maneuver === 'ARRIVE_LEFT' ? 'L' : lastIns.maneuver === 'ARRIVE_RIGHT' ? 'R' : '';
      const sm = rt.summary || {}, secs = rt.sections || [];
      const tollSegs = tollSecs.map(x => { let len = 0; for (let i = x.startPointIndex + 1; i <= x.endPointIndex && i < pts.length; i++) len += haversine(pts[i - 1], pts[i]);
        return { len, names: ins.filter(i => i.pointIndex >= x.startPointIndex && i.pointIndex <= x.endPointIndex).map(i => (i.roadNumbers && i.roadNumbers[0]) || i.street || '').filter(Boolean) }; });
      const jams = secs.filter(x => x.sectionType === 'TRAFFIC').map(x => ({ a: x.startPointIndex, b: x.endPointIndex, mag: x.magnitudeOfDelay || 0, closed: x.simpleCategory === 'ROAD_CLOSURE', delay: x.delayInSeconds || 0 }));
      const lanes = secs.filter(x => x.sectionType === 'LANES' && Array.isArray(x.lanes) && x.lanes.length > 1).map(x => ({ a: x.startPointIndex, b: x.endPointIndex, lanes: x.lanes.map(l => ({ dirs: l.directions || [], follow: l.follow || null })) }));
      const limits = secs.filter(x => x.sectionType === 'SPEED_LIMIT' && x.maxSpeedLimitInKmh).map(x => ({ a: x.startPointIndex, b: x.endPointIndex, kmh: x.maxSpeedLimitInKmh }));
      return { pts, distance: sm.lengthInMeters, duration: sm.travelTimeInSeconds, delay: sm.trafficDelayInSeconds || 0, steps, toll: tollSecs.length > 0, tollRoads: tollRoads.slice(0, 3), tollSegs, tollEst: null, src: 'tomtom', jams, lanes, limits, destSide };
    });
  }
};

const Nav = {
  state: 'idle',                 // idle | preview | active
  dest: null, route: null, steps: [], cum: [], stepStart: [], progress: 0, off: 0, lastReroute: 0, spoken: {}, lastSearch: 0, pending: null,

  /* ---------- 搜索 ---------- */
  async search(q) {
    q = (q || '').trim(); if (!q) return;
    const box = $('results'); box.classList.add('show'); box.innerHTML = '<div class="msg">搜索中…</div>';
    const wait = 1100 - (Date.now() - this.lastSearch);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    this.lastSearch = Date.now();
    // 五个来源一起查（填了密钥的才查）：谁先回来先显示，重复的合并；Google 的排最前面，其它按距离
    const seq = this._sseq = (this._sseq || 0) + 1, parts = {};
    const src = { g: GG.on() && GG.can() ? () => GG.text(q) : null, tt: TT.on() ? () => TT.search(q, { limit: 10 }) : null, h: null, f: FSQ.on() ? () => FSQ.search(q) : null, osm: () => this.osmSearch(q),
      ph: () => this.photonSearch(q), nm: q.length >= 3 && CFG.nameSearch !== false ? () => this.nameSearch(q, 40000) : null };
    this._lastQ = q; this._here = null; this._hereRun = null;
    // 中文：先换成英文名（学过的 / 对照表 / Gemini）再查，这些结果排最前面，显示「中文（英文）」
    if (CnName.has(q)) src.cn = async () => {
      const out = [], L = CnName.learned(q);
      if (L && L.ll) out.push({ name: L.en, zh: q, ll: L.ll, sub: '你之前选过', cn: 1, info: { src: 'learn' } });
      const cands = (await CnName.expand(q)).slice(0, 3);
      for (const c of cands) {
        const rs = await Promise.all([TT.on() ? TT.search(c.en, { limit: 6 }).catch(() => []) : [], FSQ.on() ? FSQ.search(c.en).catch(() => []) : [], this.osmSearch(c.en).catch(() => [])]);
        [].concat(...rs).forEach(p => { p.cn = 1; if (c.whole && Share.same(c.en, p.name)) p.zh = q; out.push(p); });
      }
      return out;
    };
    const keys = Object.keys(src).filter(k => src[k]);
    const render = final => {
      if (seq !== this._sseq) return;
      const list = Places.withMine(q, rankPlaces(q, this.combine(['cn', 'g', 'tt', 'h', 'f', 'osm', 'ph', 'nm', 'vr'].map(k => parts[k] || []))));   // 最像你打的字的排最前面
      if (list.length) this.showResults(list.slice(0, 16), !final && keys.some(k => !parts[k]));
      else if (final) box.innerHTML = '<div class="msg">' + (navigator.onLine === false ? '没有网络，检查手机热点' : '找不到「' + esc(q) + '」，试试换个写法或加上城市名') + '</div>' + this.hereBar();
    };
    await Promise.all(keys.map(k => src[k]().then(r => { parts[k] = r || []; }, () => { parts[k] = []; }).then(() => render(false))));
    // 找到的太少（不到 3 个）：放宽再找一轮 —— 换写法（缩写展开、去门牌号和逗号后面的、拆词）+ 更大范围的名字搜索
    const got = () => this.combine(['cn', 'g', 'tt', 'h', 'f', 'osm', 'ph', 'nm'].map(k => parts[k] || [])).length;
    const kw = q.toLowerCase().replace(/[^0-9a-z\u00c0-\u024f\u4e00-\u9fff\s]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !/^(restoran|restaurant|resto|kedai|cafe|kopitiam|gerai|stall|the|jalan|jln|taman|tmn)$/.test(w));
    const hit = () => !kw.length || this.combine(['cn', 'g', 'tt', 'h', 'f', 'osm', 'ph', 'nm'].map(k => parts[k] || [])).some(p => kw.every(w => ((p.name || '') + ' ' + (p.zh || '')).toLowerCase().includes(w)));
    if (seq === this._sseq && (got() < 3 || !hit())) {   // 太少，或者结果里没有一个名字真的对得上 → 放宽再找
      keys.push('vr'); render(false);
      const vs = this.variants(q).slice(0, 3), jobs = [];
      vs.forEach(v => { jobs.push(this.osmSearch(v).catch(() => [])); jobs.push(this.photonSearch(v).catch(() => [])); if (TT.on()) jobs.push(TT.search(v, { limit: 6 }).catch(() => [])); });
      if (HERE.on()) {          // HERE 不自动问：别的来源没找到时，出一个按钮，你按了才问一次（省次数）
        this._here = { q, st: 'ask' };
        this._hereRun = async () => {
          this._here.st = 'busy'; render(false);
          try { parts.h = await HERE.search(q); } catch (e) { parts.h = []; }
          this._here.st = HERE.can() || (parts.h && parts.h.length) ? 'done' : 'ask'; render(true);
        };
      }
      if (CFG.nameSearch !== false) { jobs.push(this.nameSearch(q, 250000).catch(() => [])); vs.slice(0, 1).forEach(v => jobs.push(this.nameSearch(v, 250000).catch(() => []))); }
      parts.vr = [].concat(...await Promise.all(jobs));
    }
    render(true);
  },
  /* 搜索诊断：每个来源各查一次，列出有没有找到、找到几个、前几个叫什么、有没有出错（不会改任何设置） */
  async diagSearch(q) {
    const out = $('srchDiagOut'), L = ['查：' + q + '　国家：' + searchLand().n + '　定位：' + (GPSS.fix || MapView.state.me ? '有' : '没有（名字搜索要靠定位）')], rows = [];
    out.innerHTML = '测试中…';
    const srcs = [['TomTom' + (TT.on() ? '' : '（没填密钥）'), TT.on() && (() => TT.search(q, { limit: 10 }))], ['HERE' + (HERE.on() ? '' : '（没填密钥）'), HERE.on() && (() => HERE.search(q))],
      ['Foursquare' + (FSQ.on() ? '' : '（没填密钥）'), FSQ.on() && (() => FSQ.search(q))], ['Google' + (GG.on() ? '' : '（没填密钥）'), GG.on() && GG.can() && (() => GG.text(q))],
      ['OSM Nominatim', () => this.osmSearch(q)], ['OSM Photon', () => this.photonSearch(q)], ['名字搜索 40 公里', () => this.nameSearch(q, 40000)], ['名字搜索 250 公里', () => this.nameSearch(q, 250000)]];
    await Promise.all(srcs.map(async ([n, f]) => {
      if (!f) { rows.push([n, '跳过']); return; }
      const t = Date.now();
      try { const r = await f(), ok = (r || []).filter(p => inMY(p.ll)); rows.push([n, (r || []).length + ' 个' + (ok.length !== (r || []).length ? '（留下 ' + ok.length + '）' : '') + ' · ' + (Date.now() - t) + 'ms' + (ok.length ? '：' + ok.slice(0, 3).map(p => p.name).join(' / ') : '')]); }
      catch (e) { rows.push([n, '出错：' + (e && e.message || e) + ' · ' + (Date.now() - t) + 'ms']); }
    }));
    const order = srcs.map(x => x[0]);
    rows.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
    out.innerHTML = L.concat(rows.map(r => r[0] + '　' + r[1])).map(esc).join('<br>');
  },
  /* 换几种写法再找：马来文缩写展开、去掉门牌号 / 逗号后面的 / 括号、拆掉没用的词 */
  variants(q) {
    const ABBR = { jln: 'jalan', lrg: 'lorong', tmn: 'taman', lbh: 'lebuh', lbrh: 'lebuhraya', bdr: 'bandar', kg: 'kampung', sg: 'sungai', sj: 'subang jaya', pj: 'petaling jaya', kl: 'kuala lumpur', jb: 'johor bahru', rst: 'restoran', rest: 'restoran', hosp: 'hospital', sek: 'sekolah', mjd: 'masjid', plz: 'plaza' };
    const base0 = String(q || '').replace(/[（(].*?[）)]/g, ' ').trim(), out = [];
    const base = base0.replace(/^(no\.?|lot|unit|blok|block)\s*[\w-]+[,\s]+/i, '').trim() || base0;   // 先去掉门牌号
    const add = x => { x = String(x || '').replace(/\s+/g, ' ').replace(/^[\s,，]+|[\s,，]+$/g, ''); if (x.replace(/[^A-Za-z\u00c0-\u024f\u4e00-\u9fff]/g, '').length >= 4 && x.toLowerCase() !== base0.toLowerCase() && !/^(kuala lumpur|selangor|johor bahru|penang|petaling jaya|malaysia|kl|pj|jb)$/i.test(x) && !out.some(o => o.toLowerCase() === x.toLowerCase())) out.push(x); };
    add(base);
    add(base.toLowerCase().replace(/\b([a-z]{2,5})\.?\b/g, (m, w) => ABBR[w] || m));   // jln→jalan …
    add(base.split(/[,，]/)[0]);                                               // 逗号前面的
    add(base.replace(/\b(restoran|restaurant|kedai makan|kedai|cafe|café|kopitiam|stall|gerai)\b/ig, ' '));  // 去掉店种
    if (!CnName.has(base) && /\s/.test(base)) { const w = base.replace(/,/g, ' ').split(/\s+/).filter(Boolean); if (w.length >= 3) add(w.slice(-2).join(' ')); }
    add(base.split(/[,，]/)[0] + ' Malaysia');
    return out;
  },
  /* Photon（OpenStreetMap 的另一个搜索，打字联想用的那个）：按「搜索」时也一起查，容忍错字，偏向你身边 */
  async photonSearch(q) {
    const f = GPSS.fix || (MapView.state.me && { lat: MapView.state.me[0], lng: MapView.state.me[1] });
    const url = PHOTON + '?limit=8&q=' + encodeURIComponent(q) + (f ? '&lat=' + f.lat.toFixed(4) + '&lon=' + f.lng.toFixed(4) + '&location_bias_scale=0.4' : '');
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 9000);
    try {
      const r = await fetch(url, { signal: ctl.signal }); const j = await r.json();
      return (j.features || []).map(ft => {
        const p = ft.properties || {}, c = (ft.geometry || {}).coordinates || [];
        if (p.countrycode && !searchCC().includes(String(p.countrycode).toLowerCase())) return null;     // 只要这一带的
        const name = p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || p.city || '';
        const sub = [p.name && p.street ? [p.housenumber, p.street].filter(Boolean).join(' ') : '', p.district || p.locality, p.city, p.state].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i && x !== name).join(', ');
        return { name, sub, ll: [+c[1], +c[0]], info: { src: 'osm' } };
      }).filter(x => x && x.name && isFinite(x.ll[0]) && isFinite(x.ll[1]));
    } finally { clearTimeout(to); }
  },
  /* 名字里「包含」你打的字（OpenStreetMap 数据库直接查，半个名字、中间几个字都找得到；范围先 40 公里，不够再放大） */
  async nameSearch(q, radius) {
    const f = GPSS.fix || (MapView.state.me && { lat: MapView.state.me[0], lng: MapView.state.me[1] }); if (!f) return [];
    const all = String(q || '').replace(/[^0-9A-Za-z\u00c0-\u024f\u4e00-\u9fff\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
    // 「Restoran / Restaurant / Kedai …」这种店种词不一定写在店名里，先拿掉；剩下的词不管顺序，每个都要出现在名字里
    const STOP = /^(restoran|restaurant|resto|kedai|kedai makan|cafe|café|kopitiam|gerai|stall|the|sdn|bhd)$/i;
    let words = all.filter(w => !STOP.test(w)); if (!words.length) words = all;
    words = words.slice(0, 4);
    if (!words.length || words.join('').length < 3) return [];
    const at = '(around:' + radius + ',' + f.lat.toFixed(5) + ',' + f.lng.toFixed(5) + ')', clean = w => w.replace(/"/g, '');
    const AND = (key, ci) => words.map(w => '["' + key + '"~"' + clean(w) + '"' + (ci ? ',i' : '') + ']').join('');
    // 连在一起写的店名（MamaLove）也找：把词接起来再当一个词找
    const glued = words.length > 1 ? 'nwr["name"~"' + clean(words.join('')) + '",i]' + at + ';' : '';
    const els = await overpassQ('(nwr' + AND('name', 1) + at + ';nwr' + AND('name:zh', 0) + at + ';nwr' + AND('alt_name', 1) + at + ';' + glued + ');out center 40;', 25000);
    return (els || []).map(e => {
      const t = e.tags || {}, c = e.center || e, ll = [+c.lat, +c.lon];
      const name = t['name:zh'] && CnName.has(q) ? t['name:zh'] : (t.name || t['name:en'] || '');
      const sub = [t['addr:street'] ? [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ') : '', t['addr:suburb'] || t['addr:city'] || '', t.amenity || t.shop || t.tourism || t.leisure || ''].filter(Boolean).join(', ');
      return { name, sub, ll, info: { src: 'osm', phone: t.phone || t['contact:phone'] || '', url: t.website || '', hoursText: t.opening_hours || '' } };
    }).filter(p => p.name && isFinite(p.ll[0]) && isFinite(p.ll[1])).map(p => Object.assign(p, { d: haversine([f.lat, f.lng], p.ll) })).sort((a, b) => a.d - b.d).slice(0, 12);
  },
  async osmSearch(q) {
    let url = NOMINATIM + '?format=jsonv2&limit=7&addressdetails=0&extratags=1&countrycodes=' + searchCC().join(',') + '&accept-language=zh-CN,en&q=' + encodeURIComponent(q);
    const f = GPSS.fix || (MapView.state.me && { lat: MapView.state.me[0], lng: MapView.state.me[1] });
    if (f) url += '&viewbox=' + [f.lng - 1, f.lat + 1, f.lng + 1, f.lat - 1].join(',');
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
    let arr = [];
    try { const r = await fetch(url, { signal: ctl.signal, headers: { 'Accept': 'application/json' } }); if (r.ok) arr = await r.json(); } finally { clearTimeout(to); }
    return (arr || []).map(p => { const x = p.extratags || {}; return { name: (p.name || p.display_name.split(',')[0]), sub: p.display_name, ll: [+p.lat, +p.lon],
      info: { src: 'osm', phone: x.phone || x['contact:phone'] || '', url: x.website || '', hoursText: x.opening_hours || '' } }; });
  },
  /* 合并：重复的只留一个（来源标签会合在一起）；有 Google 的照 Google 的顺序排最前面，其它按距离 */
  combine(lists) {
    const h = TT.here(), m = mergePlaces(lists, null);
    m.forEach(p => { if (h) p.d = haversine(h, p.ll); });
    const isG = p => ((p.info && p.info.srcs) || []).includes('google');
    m.splice(0, m.length, ...m.filter(p => inMY(p.ll)));
    return m.filter(isG).concat(m.filter(p => !isG(p)).sort((a, b) => (a.d || 0) - (b.d || 0)));
  },
  /* 没找到时的「用 HERE 再找一次」按钮（按了才问；今天或这个月用完了就变灰） */
  hereBar() {
    const h = this._here; if (!h || h.q !== this._lastQ) return '';
    const d = HERE.use().n, m = HERE.useM().n, cd = +CFG.hereCap || 100, cm = +CFG.hereCapM || 2500;
    if (h.st === 'busy') return '<div class="msg ld">正在问 HERE…</div>';
    if (h.st === 'done') return '<div class="msg">已经用 HERE 问了 1 次（今天 ' + d + '/' + cd + '）</div>';
    if (!HERE.can()) return '<div class="msg herefull">' + (d >= cd ? '今天 HERE 已用完（' + d + '/' + cd + '），明天再试' : '这个月 HERE 已用完（' + m + '/' + cm + '），下个月再试') + '</div>';
    return '<button class="msg herebtn" data-here="1">还是没有？用 HERE 再找一次（今天 ' + d + '/' + cd + '）</button>';
  },
  showResults(list, pending) {
    this.lastResults = list;
    $('results').classList.add('show');
    $('results').innerHTML = list.map((p, i) => '<div class="it" data-i="' + i + '"><b>' + (p.ll ? '<button class="hidex" data-hx="' + i + '" aria-label="已经没了">✕</button>' : '') + (p.d != null ? '<span class="dist">' + fmtDist(p.d) + '</span>' : '') + srcTags(p) + esc(p.zh ? CnName.label(p.zh, p.name) : p.name) + '</b><span>' + esc(p.sub || '') + '</span></div>').join('')
      + (pending ? '<div class="msg ld">还在找更多…</div>' : '') + this.hereBar();
  },
  /* 边打边搜：用 Photon（专门做输入联想的免费服务；Nominatim 条款不允许边打边搜，只在按「搜索」时用） */
  _sugCtl: null,
  async suggest(q) {
    this._here = null;
    if (this._sugCtl) this._sugCtl.abort();
    const ctl = new AbortController(); this._sugCtl = ctl;
    let url = PHOTON + '?limit=7&q=' + encodeURIComponent(q);
    const f = GPSS.fix || (MapView.state.me && { lat: MapView.state.me[0], lng: MapView.state.me[1] });
    if (f) url += '&lat=' + f.lat.toFixed(4) + '&lon=' + f.lng.toFixed(4);            // 优先显示附近的
    try {
      const to = setTimeout(() => ctl.abort(), 8000);
      const ttP = TT.on() && q.length >= 3 ? TT.search(q, { limit: 6, typeahead: true, signal: ctl.signal, ms: 6000 }).catch(() => []) : Promise.resolve([]);
      const gP = GG.on() && GG.can() && q.length >= 2 ? GG.suggest(q, ctl.signal).catch(() => []) : Promise.resolve([]);
      const hP = HERE.on() && CFG.hereSuggest === true && q.length >= 2 ? HERE.suggest(q, ctl.signal).catch(() => []) : Promise.resolve([]);
      let j = {};
      try { const r = await fetch(url, { signal: ctl.signal }); j = await r.json(); } catch (e) { if (ctl.signal.aborted && ctl !== this._sugCtl) return; }
      clearTimeout(to);
      const tt = await ttP;
      if (ctl !== this._sugCtl || $('q').value.trim() !== q) return;                  // 已经打了新的字
      const list = (j.features || []).map(ft => {
        const p = ft.properties || {}, c = (ft.geometry || {}).coordinates || [];
        const name = p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || p.city || '';
        const sub = [p.name && p.street ? [p.housenumber, p.street].filter(Boolean).join(' ') : '', p.district || p.locality, p.city, p.state, p.country]
          .filter(Boolean).filter((x, i, a) => a.indexOf(x) === i && x !== name).join(', ');
        return { name, sub, ll: [+c[1], +c[0]] };
      }).filter(x => x.name && isFinite(x.ll[0]) && isFinite(x.ll[1]));
      const [gs, hs] = await Promise.all([gP, hP]);
      if (ctl !== this._sugCtl || $('q').value.trim() !== q) return;
      const merged = mergePlaces([tt, hs, list], TT.here());
      // Google 的联想没有坐标（选了才查）：同名的已经在别的来源有了，就只加上 Google 标签
      const norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
      const gOnly = gs.filter(g => { const o = merged.find(m => norm(m.name) === norm(g.name)); if (o) { o.info.srcs = [...new Set(['google'].concat(o.info.srcs || []))]; return false; } return true; });
      const all = Places.withMine(q, gOnly.concat(rankPlaces(q, merged.filter(p => inMY(p.ll))))).slice(0, 12);
      if (all.length) this.showResults(all);
      else { $('results').classList.add('show'); $('results').innerHTML = '<div class="msg">没有联想结果，按「搜索」再找一次</div>'; }
    } catch (e) { /* 联想失败不打扰，按「搜索」照样能用 */ }
  },
  pick(i) {
    const p = this.lastResults && this.lastResults[i]; if (!p) return;
    if (!p.ll && p.info && p.info.gid) {                                  // Google 联想：选了才查坐标
      toast('正在找位置…', 1500);
      GG.locate(p.info.gid).then(x => { if (x && isFinite(x.ll[0])) { this.lastResults[i] = Object.assign({}, p, { ll: x.ll, sub: p.sub || x.sub }); this.pick(i); } else toast('找不到这个地点的位置'); }, () => toast('Google 查不到（今天次数用完或网络不好）'));
      return;
    }
    if (PlacePick.kind) { PlacePick.jump(p.name, p.ll); return; }
    $('results').classList.remove('show'); $('q').blur();
    if (CnName.has(this._lastQ) && !CnName.has(p.name) && p.ll && (p.zh || p.cn)) CnName.learn(this._lastQ, p.name, p.ll);   // 中文搜过、选了这个：记住，下次一打就有
    this.preview(p.zh ? CnName.label(p.zh, p.name) : p.name, p.ll, p.sub, p.info);
    try { Places.learn(p, this._lastQ); } catch (e) {}   // 学起来：这几个字 → 这个地方
  },

  /* ---------- 路线 ---------- */
  async preview(name, ll, sub, info) {
    GoCount.stop(); try { Arrive.close(); } catch (e) {}
    Places.addRecent({ name, sub: sub || '', ll }, info);
    const f = GPSS.fix; if (!f && !this.origin) { toast('还没有定位，无法规划路线'); return; }
    this.dest = { name, ll, sub: sub || '', info: info || null }; Places.renderFav(); this.setState('preview');
    PlaceCard.show(this.dest);
    $('rpName').textContent = name; $('rpSum').textContent = '正在规划路线…'; $('rpGo').classList.add('dis');
    $('pvName').textContent = name; $('pvHead').textContent = this.fromShare ? '手机发来的目的地' : '路线预览';
    MapView.setDest(ll); MapView.setRoutes([], 0); this.routes = []; $('rpOpts').innerHTML = '';
    await this.plan(true);
  },
  /* 规划（或按「避开收费」重新规划）：最多 3 条，地图上灰色是备选，点一下切换 */
  async plan(fit) {
    const d = this.dest, fx = GPSS.fix, f = this.origin ? { lat: this.origin.ll[0], lng: this.origin.ll[1] } : fx; if (!f || !d) return;   // 起点：自己选的地方，或我现在的位置
    this.paintFrom();
    const seq = this._seq = (this._seq || 0) + 1;
    $('rpSum').textContent = '正在规划路线…'; $('rpGo').classList.add('dis');
    try {
      const list = await Routing.plan([f.lat, f.lng], d.ll, { avoidToll: !!CFG.avoidToll });
      if (seq !== this._seq || this.dest !== d) return;
      this.routes = list; this.choose(0);
      $('rpGo').classList.remove('dis');
      Shortcuts.offer([f.lat, f.lng], d.ll, list[0], { avoidToll: !!CFG.avoidToll }).then(r => {   // 常走捷径：多一个选项（慢慢来，先显示原来的）
        if (!r || seq !== this._seq || this.dest !== d || this.state !== 'preview') return;
        this.routes = this.routes.concat([r]); this.choose(this.sel || 0);
      });
      if (fit) { if (window.Peek && Peek.on) Peek.fit(); else MapView.fit([].concat(...list.map(r => r.pts)).concat([[f.lat, f.lng]]), 110); }
    } catch (e) {
      if (seq !== this._seq) return;
      $('rpSum').textContent = '规划失败：' + (navigator.onLine === false ? '没有网络' : '服务器不可用或找不到可行驶路线');
    }
  },
  choose(i) {
    const rt = this.routes[i]; if (!rt) return;
    this.sel = i; this.setRoute(rt);
    MapView.setRoutes(this.routes.map(r => r.pts), i, k => this.choose(k));
    const fastest = Math.min(...this.routes.map(r => r.duration)), shortest = Math.min(...this.routes.map(r => r.distance));
    const tags = r => [r.shortcut ? '你的捷径 · 走过 ' + r.shortcut.n + ' 次' : '', r.duration === fastest && this.routes.length > 1 ? '最快' : '', r.distance === shortest && this.routes.length > 1 ? '最短' : '', !r.toll ? '无收费' : ''].filter(Boolean);
    // 三条路线并排：分钟（大字）、公里 · 塞车、过路费；「最快 / 最短 / 捷径」是顶上的小标签
    const dur = r => { const m = Math.round(r.duration / 60); return m < 60 ? m + '<small>分钟</small>' : Math.floor(m / 60) + '<small>小时</small>' + (m % 60 ? (m % 60) + '<small>分</small>' : ''); };
    $('rpOpts').style.setProperty('--n', Math.max(1, Math.min(3, this.routes.length)));
    $('rpOpts').innerHTML = this.routes.slice(0, 3).map((r, k) => '<button class="ropt' + (k === i ? ' on' : '') + '" data-ro="' + k + '"><div class="tg">' + tags(r).filter(t => t !== '无收费').map(t => '<em' + (/捷径/.test(t) ? ' class="sc"' : '') + '>' + t.replace(/ · 走过.*/, '') + '</em>').join('') + '</div>'
      + '<b>' + dur(r) + '</b><span>' + fmtDist(r.distance) + (r.delay > 120 ? ' · 塞车 +' + Math.round(r.delay / 60) + ' 分' : r.shortcut && r.shortcut.saved > 30 ? ' · 省 ' + Math.round(r.shortcut.saved / 60) + ' 分' : '') + '</span>'
      + (r.toll ? '<i class="tl">' + esc(Toll.text(r.tollEst) || '有收费') + '</i>' : '<i class="tl free">不收费</i>') + '<i class="wz" data-wzr="' + k + '"></i></button>').join('');
    try { Waze.badges(); Waze.preview(); } catch (e) {}
    $('rpAvoid').classList.toggle('on', !!CFG.avoidToll); $('rpAvoid').textContent = CFG.avoidToll ? '已避开收费' : '避开收费';
    $('rpRoad').textContent = rt.tollRoads && rt.tollRoads.length ? '经 ' + rt.tollRoads.join('、') : '';
    $('rpSum').textContent = fmtDist(rt.distance || this.total) + ' · ' + fmtDur(rt.duration) + ' · ' + fmtClock(new Date(Date.now() + rt.duration * 1000)) + ' 到达' + (rt.src === 'tomtom' ? ' · 含路况' : '');
  },
  setRoute(rt) {
    this.pts = rt.pts;
    this.route = rt; this.duration = rt.duration;
    this.cum = [0];
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + haversine(this.pts[i - 1], this.pts[i]));
    this.total = this.cum[this.cum.length - 1] || rt.distance;
    try { TurnPeek.reset(true); } catch (e) {}                          // 新路线：先回到平常的转弯卡
    this.steps = rt.steps.length ? rt.steps : [{ at: 0, maneuver: { type: 'depart' }, name: '' }];
    this.stepStart = this.steps.map(s => s.at);
    this.progress = 0; this.off = 0; this.spoken = {}; this.done = 0;
    // TomTom 的分段（按折线点编号）→ 换成沿线米数
    const at = i => this.cum[Math.max(0, Math.min(this.cum.length - 1, i))] || 0;
    this.jams = (rt.jams || []).map(j => ({ from: at(j.a), to: at(j.b), mag: j.mag, closed: j.closed, pts: this.pts.slice(j.a, j.b + 1) })).filter(j => j.pts.length > 1);
    this.lanes = (rt.lanes || []).map(l => ({ from: at(l.a), to: at(l.b), lanes: l.lanes }));
    this.limits = (rt.limits || []).map(l => ({ from: at(l.a), to: at(l.b), kmh: l.kmh }));
    this._jamN = -1; this.paintJams();
  },
  /* 自己设起点：路线卡上「起点：…」 */
  paintFrom() { const b = $('rpFrom'); if (!b) return; b.textContent = '起点：' + (this.origin ? this.origin.name : '我的位置') + ' · 更改'; b.classList.toggle('set', !!this.origin); },
  pickFrom() {
    const go = () => PlacePick.start('start');
    if (!this.origin) { go(); return; }
    Ask.show('起点', this.origin.name, [{ t: '换一个起点', row: true, run: go }, { t: '用我的位置', pri: true, row: true, run: () => { this.origin = null; this.plan(true); } }]);
  },
  start() {
    GoCount.stop();
    if (!this.route) return;
    // 起点不是你现在的位置：问你要改从现在的位置出发，还是用演示模式从那个起点开（看路线、测收费站都方便）
    if (this.origin && !this._fromOK) {
      Ask.show('起点不是你现在的位置', '起点：' + this.origin.name, [
        { t: '改从我的位置出发', row: true, run: () => { this.origin = null; this.plan(true); toast('改从你现在的位置规划，规划好再按开始导航', 3000); } },
        { t: '用演示模式从起点开', pri: true, row: true, run: () => { this._fromOK = true; this.start(); this._fromOK = false; setTimeout(() => GPS.drive(true), 300); } }]);
      return;
    }
    if (typeof Nearby !== 'undefined' && Nearby.cat) Nearby.clear();
    MapView.setRoutes([this.pts], 0);                                                             // 开始导航：只留选中的那条
    this.setState('active'); MapView.setNavTilt(true, CFG.navTilt !== false); MapView.follow(true); MapView.setHeadingUp(CFG.headingUp);
    { const pts = this.pts; setTimeout(() => { try { OfflineTiles.prefetchRoute(pts); } catch (e) {} }, 4000); }   // 沿路地图先抓下来（没网也有）
    if (document.body.dataset.page === 'map') Pages.go('home');                                 // 开始导航回主页，和 Tesla 一样
    this._prevSplit = null;
    if (!document.body.classList.contains('embedded') && Split.get() < Split.MAX) { this._prevSplit = Split.get(); Split.temp(Split.MAX); }   // 地图自动展开到上限 70%（和手拉一样）
    this.via = null; this.next = null; this.legBusy = false; this.paintStops(); this.parkAsked = false; Rain.check(true); setTimeout(() => { try { HomeHint.run(); } catch (e) {} }, 6000); setTimeout(() => { FuelMap.refresh(true); Incidents.spoken = {}; Incidents.closedSeen = {}; Incidents.refresh(true); }, 800);
    if (CFG.demo) { GPS.drive(true); toast('演示模式：车会沿路线自己开（⋯ 里可调倍速、模拟开错路）', 3200); }
    setTimeout(() => { try { const b = Toll.osmBooths(); NavLog.add('toll', '已知收费站：OSM ' + Tolls.near.length + ' 个、TomTom ' + (Tolls.tt || []).length + ' 个' + (b.length ? '（最近：' + b.map(z => [z, GPSS.fix ? haversine([GPSS.fix.lat, GPSS.fix.lng], z.ll) : 0]).sort((x, y) => x[1] - y[1]).slice(0, 2).map(x => x[0].name + ' ' + (x[1] / 1000).toFixed(1) + ' 公里').join('、') + '）' : '')); } catch (e) {} }, 6000);
    try { Arrive.begin(); } catch (e) {}
    try { Waze.onStart(); NavPlus.reset(); NavLog.begin(this.dest && this.dest.name, (this.total / 1000).toFixed(1), Math.round((this.duration || 0) / 60), !!(window.NavTest && NavTest.on)); } catch (e) {}
    this.update(); this.say('开始导航，全程 ' + fmtDist(this.total));
  },
  end(quiet) {
    GoCount.stop();
    try { TurnPeek.reset(true); } catch (e) {}
    if (!PlacePick.keepNav) this.origin = null;                       // 结束 / 取消：起点回到我的位置
    try { if (this.state === 'active') NavLog.end(quiet ? '到达 / 自动结束' : '手动结束'); } catch (e) {}
    if (window.NavTest && NavTest.on) setTimeout(() => NavTest.finish(), 50);
    if (this.state === 'active' && this._prevSplit != null) { Split.temp(this._prevSplit); this._prevSplit = null; }   // 导航结束：地图恢复导航前的样子
    this.setState('idle'); this.dest = null; this.route = null; this.pts = null; this.steps = []; MapView.setNavTilt(false);
    if (window.NavMenu) NavMenu.close(); if (GPS.driving()) GPS.drive(false);
    this.via = null; this.next = null; this.legBusy = false; this.paintStops(); Park.hide(); try { ArrivePhoto.hide(); Highway.hide(); $('turnSign').classList.remove('show'); $('destSide').className = 'ds'; $('destSide').dataset.s = ''; } catch (e) {} Rain.clear(); NavSheet.close(); MapView.setPois(null); setTimeout(() => { FuelMap.key = null; FuelMap.lastQ = 0; FuelMap.refresh(true); Incidents.refresh(true); }, 500);
    this.jams = []; this.lanes = []; this.limits = []; this.routeLimit = null; this._jamN = -1; this.paintJams(); $('turnLanes').classList.remove('show');
    MapView.setDest(null); MapView.setRoutes([], 0); this.routes = []; $('rpOpts').innerHTML = '';
    try { Waze.clear(); } catch (e) {}
    if (!quiet) toast('已结束导航');
  },
  /* 目的地在路的哪一边：TomTom 直接给；OSRM 看「到达」的方向；都没有就用路线最后一段和目的地的位置算 */
  destSideOf() {
    const rt = this.route || {}; if (rt.destSide) return rt.destSide;
    const last = this.steps[this.steps.length - 1] || {}, mo = (last.maneuver || {}).modifier || '';
    if (/left/.test(mo)) return 'L'; if (/right/.test(mo)) return 'R';
    const P = this.pts, d = this.dest && this.dest.ll; if (!P || P.length < 2 || !d) return '';
    const a = P[P.length - 2], b = P[P.length - 1]; if (haversine(b, d) < 8) return '';
    const kx = Math.cos(b[0] * D2R), cross = ((b[1] - a[1]) * kx) * (d[0] - b[0]) - (b[0] - a[0]) * ((d[1] - b[1]) * kx);
    return cross > 0 ? 'L' : 'R';
  },
  /* 途经点（A，实心旗）和下一站（B，半透明旗 + 半透明路线） */
  paintStops() {
    const list = [];
    if (this.via) list.push({ ll: this.via.ll, label: this.via.name, kind: 'a' });
    if (this.next) list.push({ ll: this.next.ll, label: this.next.name, kind: 'b' });
    if (MapView.setStops) MapView.setStops(list, ICONS.flag);
    if (MapView.setNextLeg) MapView.setNextLeg(this.next && this.next.pts);
    this.stopText();
  },
  stopText() {                                             // 导航条 / 行程卡上的「途经 … / 之后 → …」
    const dn = this.dest ? this.dest.name : '';
    $('etaStop').textContent = this.state !== 'active' ? '' : this.via ? '途经 ' + this.via.name + ' · ' + fmtDist(Math.max(0, alongRoute(this.via.ll)[0] - (this.done || 0))) : this.next ? '之后 → ' + this.next.name : '';
    $('tcDest').textContent = this.via ? '经 ' + this.via.name + ' → ' + dn : this.next ? dn + ' → 之后 ' + this.next.name : dn;
  },
  /* 到达目的地，还有「下一站」：不结束，接着导航过去 */
  async legNext() {
    const n = this.next; this.next = null;
    if (CFG.arriveChime !== false && NavSnd.chimes()) chime('arrive');
    this.say('已到达' + this.dest.name + '，继续前往' + n.name); toast('已到达 ' + this.dest.name + '，继续前往 ' + n.name, 4000);
    this.dest = { name: n.name, ll: n.ll, sub: n.sub || '', info: n.info || null }; MapView.setDest(n.ll);
    this.parkAsked = false; Park.hide(); this.paintStops();
    if (n.rt) { this.setRoute(n.rt); MapView.setRoutes([this.pts], 0); MapView.setNavTilt(true, CFG.navTilt !== false); this.update(); return; }
    this.legBusy = true;
    try { await this.reroute(true); } finally { this.legBusy = false; }
  },
  /* 路线上的塞车段：地图上盖在蓝线上（橙 = 慢、红 = 塞），行程卡进度条上也标出来；走过的段去掉 */
  paintJams() {
    const left = (this.jams || []).filter(j => j.to > (this.done || 0));
    if (left.length === this._jamN) return; this._jamN = left.length;
    if (MapView.setJams) MapView.setJams(left);
    const T = this.total || 1;
    $('tcJams').innerHTML = left.map(j => '<b class="' + (j.mag >= 3 || j.closed ? 'r' : '') + '" style="left:' + (100 * j.from / T).toFixed(2) + '%;width:' + Math.max(0.8, 100 * (j.to - j.from) / T).toFixed(2) + '%"></b>').join('');
  },
  /* 车道指引：前方 700 米内有车道信息就显示 */
  paintLanes(done) {
    const L = (this.lanes || []).find(l => l.from >= done - 5 && l.from - done < 700);
    const el = $('turnLanes');
    if (!L) { if (el.classList.contains('show')) { el.classList.remove('show'); el.innerHTML = ''; } return; }
    const key = L.from + '|' + L.lanes.length; if (el.dataset.k === key && el.classList.contains('show')) return;
    const MOD = { STRAIGHT: 'straight', LEFT: 'left', RIGHT: 'right', SLIGHT_LEFT: 'slight left', SLIGHT_RIGHT: 'slight right', SHARP_LEFT: 'sharp left', SHARP_RIGHT: 'sharp right', U_TURN_LEFT: 'uturn', U_TURN_RIGHT: 'uturn' };
    el.innerHTML = L.lanes.map(l => { const d = l.follow || l.dirs[0] || 'STRAIGHT'; return '<i class="' + (l.follow ? 'go' : '') + '"><svg viewBox="0 0 24 24">' + this.arrow('turn', MOD[d] || 'straight') + '</svg></i>'; }).join('');
    el.dataset.k = key; el.classList.add('show');
  },
  setState(s) {
    this.state = s; document.body.dataset.nav = s === 'idle' ? '' : s === 'active' ? 'on' : 'preview'; if (s !== 'preview') this.fromShare = false; if (window.Peek) Peek.update();
    if (s === 'active') setTimeout(() => this.hereLimits(), 1500);
  },
  /* 导航开始 / 重新规划：向 HERE 拿整条路的限速，当成路段交给 SpeedLimit（TomTom 路线没给限速的地方用得到） */
  hereLimits() {
    const f = GPSS.fix, d = this.dest; if (!HERE.on() || !f || !d || this.state !== 'active') return;
    const key = d.ll.join(','); if (this._hl === key && Date.now() - this._hlAt < 600000) return; this._hl = key; this._hlAt = Date.now();
    HERE.limits([f.lat, f.lng], d.ll).then(ways => { if (!ways.length) return; SpeedLimit.ways = ways.concat(SpeedLimit.ways.filter(w => !String(w.id).startsWith('here-'))).slice(0, 800); }).catch(() => {});
  },

  /* ---------- 逐向指引 ---------- */
  update() {
    if (this.state !== 'active' || !this.pts || !GPSS.fix || this.legBusy) return;
    const here = [GPSS.fix.lat, GPSS.fix.lng];
    // 找最近的路段（量到线段本身，不是折点 —— 高速上折点可能隔几百米；只在当前进度附近往前找，避免折返路线误判）
    const P = this.pts, kx = Math.cos(here[0] * D2R) * 111320, ky = 110540;
    const seg = (i) => {                                    // 点到第 i 段（P[i]→P[i+1]）的距离和沿线位置
      const ax = P[i][1] * kx, ay = P[i][0] * ky, bx = P[i + 1][1] * kx, by = P[i + 1][0] * ky, px = here[1] * kx, py = here[0] * ky;
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
      return [Math.hypot(ax + dx * t - px, ay + dy * t - py), this.cum[i] + (this.cum[i + 1] - this.cum[i]) * t];
    };
    let bi = this.progress, bd = 1e12, done = this.cum[bi] || 0;
    const scan = (a, b) => { for (let i = a; i < b; i++) { const r = seg(i); if (r[0] < bd) { bd = r[0]; bi = i; done = r[1]; } } };
    if (P.length < 2) { bd = haversine(here, P[0]); }
    else {
      scan(Math.max(0, this.progress - 5), Math.min(P.length - 1, this.progress + 400));
      if (bd > 120) scan(0, P.length - 1);
    }
    this.progress = bi; this.done = done;
    try { Shortcuts.track(here, bd, done); } catch (e) {}
    const remain = Math.max(0, this.total - done);
    this.paintJams(); this.paintLanes(done);
    const lim = (this.limits || []).find(l => done >= l.from && done < l.to); this.routeLimit = lim ? lim.kmh : null;
    // 偏离路线 → 重新规划
    // 偏离判断：离路线 > 45 米；而且（离得很远 > 120 米 / 车速慢方向不准 / 车头方向和这段路线差 > 45°）才算；连续 2 次定位才重新规划
    // 车头方向和路线一致（平行的路、定位飘了一下）先不算，真的走错了通常 120 米内方向就会对不上
    // 偏离判断（小路也要认得出来）：
    // · 离路线超过 30 米（GPS 不准时放宽到「误差 + 15 米」）就开始算；超过 60 米、或车头方向和路线差 25° 以上 → 马上算走错
    // · 方向差不多（可能是旁边平行的小路，也可能是 GPS 飘）：持续 6 秒以上还在外面 → 算走错（GPS 飘通常几秒就回来）
    const acc = GPSS.fix.accuracy && isFinite(GPSS.fix.accuracy) ? GPSS.fix.accuracy : 10, offLim = Math.max(30, Math.min(60, acc + 15));
    if (bd > offLim) { if (!this.offSince) this.offSince = Date.now(); } else this.offSince = 0;
    let away = bd > offLim;
    if (away && bd <= 60 && P.length > 1 && GPSS.fix.heading != null && isFinite(GPSS.fix.heading) && GPSS.fix.speed != null && GPSS.fix.speed * 3.6 > 8) {
      const sj = Math.max(0, Math.min(bi, P.length - 2));
      if (angDiff(bearing(P[sj], P[sj + 1]), GPSS.fix.heading) <= 25 && Date.now() - this.offSince < 6000) away = false;
    }
    this.off = away ? this.off + 1 : 0;
    if (this.off >= 2 && Date.now() - this.lastReroute > 15000) {
      this.lastReroute = Date.now(); this.off = 0; toast('偏离路线，重新规划…'); try { NavLog.add('off', '离路线 ' + Math.round(bd) + ' 米'); } catch (e) {} this.reroute(); return;
    }
    if (this.via && haversine(here, this.via.ll) < 60) {          // 到了途经点：继续去终点
      const n = this.via.name; this.via = null; this.paintStops(); toast('已到达途经点 ' + n + '，继续前往 ' + this.dest.name, 3500); this.say('已到达途经点'); this.reroute(true); return;
    }
    Rain.check(false);
    if (remain < 1300 && !this.parkAsked) { this.parkAsked = true; Park.near(this.dest.ll, true); }
    if (remain < 30) { try { Shortcuts.arrive(here); } catch (e) {} }
    if (remain < 30 && this.next) { this.legNext(); return; }
    if (remain < 30) { if (CFG.arriveChime !== false && NavSnd.chimes()) chime('arrive'); const side = this.destSideOf(), dest = this.dest; this.say('已到达目的地' + (side ? '，在' + (side === 'L' ? '左边' : '右边') : '')); try { Arrive.done(dest, side); } catch (e) { toast('已到达 ' + dest.name, 4000); } this.end(true); try { Arrive.pin(); } catch (e) {} return; }
    // 当前处于哪一步，下一步动作在哪
    let si = 0; for (let i = 0; i < this.stepStart.length; i++) if (this.stepStart[i] <= done + 1) si = i;
    const next = this.steps[si + 1] || this.steps[si];
    const distTo = Math.max(0, (this.stepStart[si + 1] != null ? this.stepStart[si + 1] : this.total) - done);
    const m = next.maneuver || {};
    this.curStep = si; MapView.setNextTurn(distTo);
    const isVia = m.type === 'arrive' && si + 1 < this.steps.length - 1;   // 中途的「到达」= 途经点
    const realR = (isVia ? '到达途经点' : this.text(m.type, m.modifier, m.exit)) + (next.name ? ' · ' + next.name : '');
    // 路牌（出口号码 → 往哪里）：3 公里内才显示
    const sign = next.sign && distTo < 3000 ? next.sign : '';
    // 转弯卡：平时显示下一个路口；左滑看后面的路口时显示那个路口（灰色卡），距离还是跟着车实时变
    const pk = TurnPeek.k > 0 ? TurnPeek.step(si) : null;
    const cs = pk ? pk.st : next, cm = cs.maneuver || {}, cd = pk ? pk.dist : distTo;
    const cVia = cm.type === 'arrive' && (pk ? pk.i : si + 1) < this.steps.length - 1;
    const cSign = cs.sign && cd < 3000 ? cs.sign : '';
    $('turnIc').innerHTML = this.arrow(cm.type, cm.modifier);
    $('turnD').textContent = fmtDist(cd);
    $('turnR').textContent = (cVia ? '到达途经点' : this.text(cm.type, cm.modifier, cm.exit)) + (cs.name ? ' · ' + cs.name : '');
    $('turn').classList.toggle('peek', !!pk); $('turnPk').textContent = pk ? (TurnPeek.k === 1 ? '下下个路口' : '第 ' + (TurnPeek.k + 1) + ' 个路口') : '';
    if ($('turnSign').textContent !== (pk ? cSign : sign)) { $('turnSign').textContent = pk ? cSign : sign; $('turnSign').classList.toggle('show', !!(pk ? cSign : sign)); }
    this.curRoad = (this.steps[si] || {}).name || '';
    // 目的地在左边 / 右边：剩 800 米开始显示图标（关了语音也看得到），400 米说一次
    const side = remain < 800 && !this.next ? this.destSideOf() : '';
    if ($('destSide').dataset.s !== side) {
      $('destSide').dataset.s = side; $('destSide').className = 'ds' + (side ? ' show ' + side : '');
      $('destSide').innerHTML = side ? '<svg viewBox="0 0 24 24">' + ICONS.dside + '</svg>目的地在' + (side === 'L' ? '左边' : '右边') : '';
    }
    try { ArrivePhoto.tick(remain, side); Highway.tick(done); NavPlus.tick(remain); } catch (e) {}
    // ETA
    const spd = GPSS.fix.speed != null && GPSS.fix.speed > 3 ? GPSS.fix.speed : null;
    const eta = NavPlus.eta(remain);                                // 有最近查到的实时路况就用它，不然按原来的路线时间比例
    $('etaT').textContent = fmtClock(new Date(Date.now() + eta * 1000));
    $('etaS').innerHTML = numHtml(fmtDist(remain) + ' · ' + fmtDur(eta));          // 文字不变（语音读的是 textContent），数字单独放大
    $('hEtaT').innerHTML = esc($('etaT').textContent).replace(/^(上午|下午)\s*/, '<small>$1</small>'); $('hEtaS').innerHTML = numHtml(fmtDist(remain) + ' · ' + fmtDur(eta)); HEta.fit();
    // 车辆页的行程卡（地图收起时看）：下一个转弯 + 到达时间 + 剩余 + 进度
    $('tcTurnIc').innerHTML = this.arrow(m.type, m.modifier); $('tcTurnD').textContent = fmtDist(distTo); $('tcTurnR').textContent = sign || realR;   // 行程卡永远是真正的下一个路口
    if (side) $('tcTurnR').insertAdjacentHTML('beforeend', '<b class="ds">· 目的地在' + (side === 'L' ? '左边' : '右边') + '</b>');
    $('tcTurn').classList.toggle('soon', distTo < 200 && m.type !== 'depart');
    $('tcEta').textContent = $('etaT').textContent; this.stopText();
    $('tcRem').textContent = fmtDur(eta) + ' · ' + fmtDist(remain);
    $('tcProgI').style.transform = 'scaleX(' + (this.total ? Math.min(1, done / this.total) : 0).toFixed(4) + ')';
    // 不能重新规划（没网）而且离开了路线：转弯卡显示「回到原路线」，箭头指向最近的路线点
    if (bd > 60 && this.rerouteFail && Date.now() - this.rerouteFail < 300000) {
      const tgt = P[Math.min(P.length - 1, bi + 1)], hd = GPSS.fix.heading;
      const rel = hd != null && isFinite(hd) ? ((bearing(here, tgt) - hd + 540) % 360) - 180 : 0;
      const mod = Math.abs(rel) > 150 ? 'uturn' : rel < -30 ? 'left' : rel > 30 ? 'right' : 'straight';
      $('turnIc').innerHTML = this.arrow('turn', mod); $('turnD').textContent = fmtDist(bd); $('turnR').textContent = '回到原路线' + (mod === 'uturn' ? '（掉头）' : '');
      return;
    }
    // 语音提醒：按车速提前（高速上 2 公里、1 公里、500 米；市区 400 米），快到时再说一次（大约 7 秒前）
    if (m.type !== 'depart') {
      const v = Math.max(GPSS.fix.speed || 0, 0), fast = v * 3.6 > 70 || Highway.onHighway();
      const near = Math.max(120, Math.min(260, v * 7)), bands = fast ? [2000, 1000, 500] : [400];
      const say1 = (k, t) => { if (this.spoken[si + '|' + k]) return false; this.spoken[si + '|' + k] = 1; this.say(t); return true; };
      const what = this.text(m.type, m.modifier, m.exit) + (next.name && m.type !== 'arrive' ? '，进入 ' + next.name : '');
      if (m.type === 'arrive') {
        // 到达：只在前面说一次（连左右边），真正到了再说「已到达」
        if (distTo < 400 && distTo > 40) say1('ar', fmtDist(Math.round(distTo / 50) * 50) + '后到达目的地' + (side ? '，在' + (side === 'L' ? '左边' : '右边') : ''));
      } else if (distTo < near) {
        if (!this.spoken[si + '|n']) { if (CFG.turnChime !== false && NavSnd.chimes()) chime('turn'); say1('n', what); }
      } else {
        const b = bands.filter(x => distTo <= x && distTo > near + 60).pop();   // 最近的那一档
        if (b != null && !this.spoken[si + '|' + b]) {
          // 跳过已经过了的大档（例如一开始就只剩 800 米，就不补说 2 公里）
          bands.forEach(x => { if (x > b) this.spoken[si + '|' + x] = 1; });
          if (NavSnd.mode() === 'chime' && CFG.turnChime !== false) chime('far');
          say1(b, (distTo >= 1000 ? '前方' + fmtDist(Math.round(distTo / 100) * 100) : fmtDist(Math.round(distTo / 50) * 50) + '后') + what);   // 说实际距离（例如 1.5 公里），不是档位
        }
      }
    }
  },
  async reroute(quiet) {
    const f = GPSS.fix, ll = this.dest.ll;
    try {
      const list = await Routing.plan([f.lat, f.lng], ll, { avoidToll: !!CFG.avoidToll, via: this.via ? this.via.ll : null });
      if (this.state !== 'active' || !list.length) return;
      this.rerouteFail = 0; try { NavLog.add('reroute', '成功 · ' + (list[0].distance / 1000).toFixed(1) + ' 公里'); } catch (e) {}
      this.setRoute(list[0]); MapView.setRoutes([this.pts], 0); if (!quiet) this.say('已重新规划路线');
      Rain.check(true);
    } catch (e) {
      // 没网（或路线服务器连不上）：不要每 15 秒弹一次；2 分钟提醒一次，转弯卡改成引导你回到原路线；有网马上自动重算
      this.rerouteFail = Date.now(); try { NavLog.add('rerr', (navigator.onLine === false ? '没有网络 ' : '') + String(e && e.message || e).slice(0, 80)); } catch (x) {}
      if (!this.failToldAt || Date.now() - this.failToldAt > 120000) { this.failToldAt = Date.now(); toast(navigator.onLine === false ? '没有网络，暂时不能重新规划：请回到蓝色路线' : '路线服务器连不上，请先回到蓝色路线', 4500, 'warn'); this.say('暂时不能重新规划，请回到原路线'); }
    }
  },
  text(type, mod, exit) {
    const dir = { 'left': '左转', 'right': '右转', 'slight left': '向左前方行驶', 'slight right': '向右前方行驶', 'sharp left': '向左后方急转', 'sharp right': '向右后方急转', 'straight': '直行', 'uturn': '掉头' }[mod] || '';
    switch (type) {
      case 'depart': return '出发';
      case 'arrive': return '到达目的地';
      case 'roundabout': case 'rotary': return exit ? '进入环岛，从第 ' + exit + ' 个出口出' : '进入环岛';
      case 'exit roundabout': case 'exit rotary': return '驶出环岛';
      case 'merge': return '汇入' + (dir ? '，' + dir : '');
      case 'on ramp': return '驶入匝道';
      case 'off ramp': return '驶出匝道';
      case 'fork': return mod && mod.includes('left') ? '靠左行驶' : '靠右行驶';
      case 'end of road': return dir || '前方道路尽头转弯';
      case 'continue': return dir || '继续直行';
      default: return dir || '直行';
    }
  },
  arrow(type, mod) {
    if (type === 'arrive') return ICONS.flag;
    if (mod === 'uturn') return '<path d="M8 20V9a4 4 0 0 1 8 0v4M12 10l4 4 4-4"/>';
    if (type === 'roundabout' || type === 'rotary') return '<circle cx="12" cy="14" r="4"/><path d="M12 10V3M9 5l3-3 3 3"/>';
    switch (mod) {
      case 'left': return '<path d="M18 20v-8a3 3 0 0 0-3-3H6M10 5L5 9l5 4"/>';
      case 'right': return '<path d="M6 20v-8a3 3 0 0 1 3-3h9M14 5l5 4-5 4"/>';
      case 'slight left': return '<path d="M16 20v-6L9 7M9 12V7h5"/>';
      case 'slight right': return '<path d="M8 20v-6l7-7M15 12V7h-5"/>';
      case 'sharp left': return '<path d="M18 20L7 9M7 15V9h6"/>';
      case 'sharp right': return '<path d="M6 20L17 9M17 15V9h-6"/>';
      default: return '<path d="M12 20V5M6 11l6-6 6 6"/>';
    }
  },
  say(t) {
    try { NavLog.add('say', t); } catch (e) {}
    if (!CFG.voice) return;
    const b = BRIDGE();
    if (b && b.speak) { try { b.speak(t); } catch (e) {} return; }
    try { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(t); u.lang = 'zh-CN'; speechSynthesis.cancel(); speechSynthesis.speak(u); } } catch (e) {}
  }
};
window.addEventListener('online', () => { if (Nav.state === 'active' && Nav.rerouteFail) { Nav.lastReroute = Date.now(); Nav.reroute(); } });   // 网络回来：马上重新规划
GPS.onFix(f => {
  try { Limits.speed(currentSpeed().v); } catch (e) {}
  if (MapView.setPoiMode) { const v = f.speed != null ? f.speed * 3.6 : 0, d = MapView._poiDrv; const drv = CFG.poiDrive !== false && (d ? v > 12 : v > 20); if (drv !== d) { MapView._poiDrv = drv; MapView.setPoiMode({ drive: drv }); } }   // 有一点缓冲，不会在 20 km/h 附近一直切换
  MapView.setMe([f.lat, f.lng], f.heading, f.speed != null ? f.speed * 3.6 : null);
  Nav.update();
  try { SpeedLimit.onFix(f); Cams.onFix(f); } catch (e) {}
  try { Waze.onFix(f); } catch (e) {}
});

/* ---------- 小工具：点到折线的距离 + 那一段的方向；Overpass 查询（两台服务器轮流试） ---------- */
function nearSeg(here, pts) {
  const kx = Math.cos(here[0] * D2R) * 111320, ky = 110540; let best = 1e12, hdg = 0;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][1] * kx, ay = pts[i - 1][0] * ky, bx = pts[i][1] * kx, by = pts[i][0] * ky, px = here[1] * kx, py = here[0] * ky;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
    const d = Math.hypot(ax + dx * t - px, ay + dy * t - py);
    if (d < best) { best = d; hdg = (Math.atan2(dx, dy) / D2R + 360) % 360; }
  }
  return [best, hdg];
}
async function overpassQ(q, ms, srv) {
  const body = 'data=' + encodeURIComponent('[out:json][timeout:' + (srv || 20) + '];' + q);
  let last;
  for (const url of OVERPASS) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms || 20000);
    try {
      const r = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return (await r.json()).elements || [];
    } catch (e) { last = e; } finally { clearTimeout(to); }
  }
  throw last;
}
const angDiff = (a, b) => { const d = Math.abs(((a - b) % 360 + 540) % 360 - 180); return d; };

/* ---------- 叮一声（WebAudio，不用音频文件） ---------- */
/* 提示音（不用音频文件，照特斯拉风格自己合成：短、柔和、像木琴的「叮」）
   over 超速 · cam1 测速第一次 · cam2 测速快到了 · door 车门没关 · turn 快到路口 · arrive 到达 */
function chime(kind) {
  if (kind === true) kind = 'over'; else if (kind === false) kind = 'cam1';
  const N = {                                                   // [频率, 开始秒, 长度秒, 音量]
    over: [[1319, 0, .45, .28], [1760, .13, .55, .26]],
    cam1: [[784, 0, .5, .26], [1047, .2, .6, .26]],
    cam2: [[1397, 0, .25, .32], [1397, .17, .25, .32], [1760, .34, .55, .32]],
    door: [[1047, 0, .4, .26], [784, .22, .55, .26], [1047, .9, .4, .22], [784, 1.12, .55, .22]],
    far: [[988, 0, .5, .15]],                                   // 提示音模式：离路口约 400 米，比 turn 更轻的一声
    turn: [[1175, 0, .6, .2]],
    arrive: [[1047, 0, .5, .24], [1319, .16, .5, .24], [1568, .32, .8, .26]]
  }[kind] || [[880, 0, .5, .25]];
  // 先请系统把音乐调小（渐小），提示声播完再渐渐恢复
  const total = Math.max(...N.map(n => n[1] + n[2])) * 1000;
  let delay = 0.02;
  if (CFG.duckMusic !== false && MEDIA.playing) { const b = BRIDGE(); if (b && b.duck) { try { b.duck(Math.round(total + 700)); delay = 0.28; } catch (e) {} } }
  try {
    const A = chime.ctx || (chime.ctx = new (window.AudioContext || window.webkitAudioContext)());
    if (A.state === 'suspended') A.resume();
    const t0 = A.currentTime + delay, out = A.createGain(); out.gain.value = 1; out.connect(A.destination);
    for (const [f, at, len, vol] of N) {
      const t = t0 + at;
      // 木琴感：基音 + 一个很快消失的高泛音
      for (const [mul, g0, dec] of [[1, vol, len], [4, vol * 0.18, len * 0.25]]) {
        const o = A.createOscillator(), g = A.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(f * mul, t);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(g0, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + dec + 0.05);
      }
    }
  } catch (e) {}
}
/* 马上闭嘴：停掉正在念的话（早安卡关掉、按麦克风时） */
function shutUp() {
  const b = BRIDGE();
  try { if (window.CarAsk) { CarAsk.ttsPend = 0; CarAsk.askN = (CarAsk.askN || 0) + 1; } } catch (e) {}
  try { if (b && b.stopSpeak) b.stopSpeak(); } catch (e) {}
  try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {}
}
/* 接在正在念的话后面念（AI 回答一句一句排队） */
function sayAdd(t) {
  const b = BRIDGE();
  if (b && b.speakAdd) { try { b.speakAdd(t); return; } catch (e) {} }
  try { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(t); u.lang = 'zh-CN'; speechSynthesis.speak(u); } } catch (e) {}
}
/* 试听语音：不管有没有开「语音播报」都念一次 */
function sayNow(t) {
  const b = BRIDGE();
  if (b && b.speakNow) { try { b.speakNow(t); return; } catch (e) {} }
  try { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(t); u.lang = 'zh-CN'; speechSynthesis.cancel(); speechSynthesis.speak(u); } } catch (e) {}
}

/* =====================================================================
   限速：导航用 TomTom 路线自带的限速；没有就查 OpenStreetMap 附近道路的 maxspeed
   · 查询很省：一次拿附近 80 米内所有标了限速的路，开在这些路上就不用再查；同一个地方没数据就不再问
   ===================================================================== */
const SpeedLimit = {
  ways: [], busy: false, lastQ: 0, lastAt: null, cur: null, over: false, lastBeep: 0,
  parse(v) {
    if (!v) return null; v = String(v).split(';')[0].trim();
    const n = parseFloat(v); if (!isFinite(n) || n <= 0) return null;
    return /mph/i.test(v) ? Math.round(n * 1.609) : Math.round(n);
  },
  async query(here) {
    this.busy = true; this.lastQ = Date.now(); this.lastAt = here;
    try {
      const els = await overpassQ('way(around:80,' + here[0].toFixed(5) + ',' + here[1].toFixed(5) + ')["highway"]["maxspeed"];out tags geom 60;', 15000);
      const got = els.map(e => ({ id: e.id, kmh: this.parse(e.tags && e.tags.maxspeed), pts: (e.geometry || []).map(g => [g.lat, g.lon]) })).filter(w => w.kmh && w.pts.length > 1);
      const ids = new Set(got.map(w => w.id));
      this.ways = got.concat(this.ways.filter(w => !ids.has(w.id))).slice(0, 300);
    } catch (e) { /* 没网 / 服务器忙：下次再说 */ }
    finally { this.busy = false; }
  },
  fromOsm(f) {
    const here = [f.lat, f.lng], hdg = f.heading, moving = (f.speed || 0) > 3;
    let best = null, bd = 22;
    for (const w of this.ways) {
      const r = nearSeg(here, w.pts); if (r[0] >= bd) continue;
      if (moving && hdg != null && Math.min(angDiff(r[1], hdg), angDiff(r[1], hdg + 180)) > 35) continue;   // 路口：方向对不上的横路不算
      bd = r[0]; best = w;
    }
    if (best) return best.kmh;
    const moved = this.lastAt ? haversine(here, this.lastAt) : 1e9;
    if (!this.busy && Date.now() - this.lastQ > 12000 && moved > 120 && navigator.onLine !== false) this.query(here);
    return null;
  },
  onFix(f) {
    if (!CFG.showLimit) { this.show(null); return; }
    let lim = Nav.state === 'active' && Nav.routeLimit ? Nav.routeLimit : null;
    if (lim == null) lim = this.fromOsm(f);
    this.show(lim);
  },
  show(lim) {
    this.cur = lim;
    $('spdLim').classList.toggle('show', !!lim); $('spdLimV').textContent = lim || '';
    $('mapLimV').textContent = lim || ''; $('mapLim').querySelector('.lim').classList.toggle('show', !!lim);
    $('mapLim').classList.toggle('on', !!lim || $('mapCam').classList.contains('show'));
    const v = currentSpeed().v, over = !!lim && v != null && v > lim + 5;
    document.querySelector('.spd').classList.toggle('over', over);
    if (over && !this.over && CFG.overBeep && Date.now() - this.lastBeep > 30000) { this.lastBeep = Date.now(); chime(true); }
    this.over = over;
  }
};

/* 点在路线上的沿线米数和离路线多远（量到路段） */
/* 地图小标记显示范围：导航中 = 路线两边 1 公里内；不导航 = 离车 3 公里内（没定位就都显示） */
var MarkNear = {
  cache: new Map(),
  ok(ll) {
    if (Nav.state === 'active' && Nav.pts && Nav.pts.length > 1) {
      const k = ll[0].toFixed(5) + ',' + ll[1].toFixed(5); let c = this.cache.get(k);
      if (!c || c.p !== Nav.pts) { c = { p: Nav.pts, off: alongRoute(ll)[1] }; this.cache.set(k, c); if (this.cache.size > 3000) this.cache.clear(); }
      return c.off <= 1000;
    }
    if (Nav.state === 'preview' && Nav.routes && Nav.routes.length) {           // 选路线时：任何一条路线两边 1 公里内
      const k = ll[0].toFixed(5) + ',' + ll[1].toFixed(5); let c = this.cache.get(k);
      if (!c || c.p !== Nav.routes) { c = { p: Nav.routes, off: Math.min(...Nav.routes.map(r => offLine(ll, r.pts))) }; this.cache.set(k, c); if (this.cache.size > 3000) this.cache.clear(); }
      if (c.off <= 1000) return true;
    }
    const f = GPSS.fix; if (!f) return true;
    return haversine([f.lat, f.lng], ll) <= 3000;
  }
};
/* 点离一条折线多远（米）：先用方框快速跳过远的段 */
function offLine(ll, P) {
  if (!P || P.length < 2) return 1e9;
  const kx = Math.cos(ll[0] * D2R) * 111320, ky = 110540, px = ll[1] * kx, py = ll[0] * ky; let bd = 1e12;
  for (let i = 1; i < P.length; i++) {
    const ax = P[i - 1][1] * kx, ay = P[i - 1][0] * ky, bx = P[i][1] * kx, by = P[i][0] * ky;
    if (Math.min(ax, bx) - px > bd || px - Math.max(ax, bx) > bd || Math.min(ay, by) - py > bd || py - Math.max(ay, by) > bd) continue;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
    bd = Math.min(bd, Math.hypot(ax + dx * t - px, ay + dy * t - py));
  }
  return bd;
}
function alongRoute(ll) {
  const P = Nav.pts, C = Nav.cum; if (!P || P.length < 2) return [0, 1e9];
  const kx = Math.cos(ll[0] * D2R) * 111320, ky = 110540; let bd = 1e12, bs = 0;
  for (let i = 1; i < P.length; i++) {
    const ax = P[i - 1][1] * kx, ay = P[i - 1][0] * ky, bx = P[i][1] * kx, by = P[i][0] * ky, px = ll[1] * kx, py = ll[0] * ky;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
    const d = Math.hypot(ax + dx * t - px, ay + dy * t - py);
    if (d < bd) { bd = d; bs = C[i - 1] + (C[i] - C[i - 1]) * t; }
  }
  return [bs, bd];
}

/* =====================================================================
   地点卡：路线预览时在路线卡最上面显示照片和资料
   · 照片按顺序找：TomTom 地点照片 → 维基百科 / Wikimedia（地标）→ Mapillary 街景（填了 Token 才有）→ 没有就只显示文字
   · 资料：营业时间（今天几点到几点、现在开没开）、电话、评分
   ===================================================================== */
const PlaceCard = {
  seq: 0,
  clear() { $('rpPh').innerHTML = ''; $('rpDt').innerHTML = ''; $('rpInfo').classList.remove('show'); $('rp').classList.remove('hasinfo'); },
  hoursToday(h) {
    if (!h || !Array.isArray(h.timeRanges)) return null;
    const d = new Date(), today = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    const T = t => new Date(t.date + 'T' + pad2(t.hour) + ':' + pad2(t.minute) + ':00');
    const rs = h.timeRanges.filter(r => r.startTime && r.startTime.date === today);
    if (!rs.length) return { text: '今天休息', open: false };
    const open = h.timeRanges.some(r => d >= T(r.startTime) && d < T(r.endTime));
    const full = rs.some(r => T(r.endTime) - T(r.startTime) >= 86340000);
    return { text: full ? '24 小时营业' : '今天 ' + rs.map(r => pad2(r.startTime.hour) + ':' + pad2(r.startTime.minute) + '–' + pad2(r.endTime.hour) + ':' + pad2(r.endTime.minute)).join('、'), open };
  },
  details(info, extra) {
    const out = [];
    const h = this.hoursToday(info.hours);
    if (h) out.push('<span class="' + (h.open ? 'ok' : 'no') + '">' + (h.open ? '营业中' : '已打烊') + '</span><span>' + esc(h.text) + '</span>');
    else if (info.hoursText) out.push('<span>营业时间 ' + esc(info.hoursText) + '</span>');
    const gh = !h && info.gHours;
    if (gh && gh.text) out.push((gh.open != null ? '<span class="' + (gh.open ? 'ok' : 'no') + '">' + (gh.open ? '营业中' : '已打烊') + '</span>' : '') + '<span>' + esc(gh.text) + '</span>');
    if (extra && extra.rating) out.push('<span>★ ' + esc(extra.rating) + '</span>');
    if (info.phone) out.push('<span>☎ ' + esc(info.phone) + '</span>');
    return out.join('');
  },
  async show(dest) {
    const seq = ++this.seq; this.clear();
    let info = Object.assign({}, dest.info || {});
    const paint = (photos, src, extra) => {
      if (seq !== this.seq) return;
      $('rpPh').innerHTML = photos.length ? photos.slice(0, 6).map((u, i) => '<img src="' + esc(u) + '" data-pi="' + i + '" alt="" loading="lazy" onerror="this.remove()">').join('') + '<span class="src">' + esc(src) + '</span>' : '';
      $('rpPh').dataset.src = src;
      $('rpDt').innerHTML = this.details(info, extra);
      const any = !!(photos.length || $('rpDt').innerHTML);
      $('rpInfo').classList.toggle('show', any); $('rp').classList.toggle('hasinfo', any);
    };
    paint([], '', null);
    try {
      // 1) 没有 TomTom 资料（OpenStreetMap 结果、分享、收藏）：用名字在附近查一下 TomTom，拿营业时间和照片
      if (TT.on() && !info.detailId && dest.name) {
        const near = await TT.search(dest.name, { ll: dest.ll, radius: 250, limit: 3 }).catch(() => []);
        const hit = near.find(x => haversine(x.ll, dest.ll) < 250);
        if (hit) info = Object.assign({}, hit.info, info, { detailId: hit.info.detailId, hours: info.hours || hit.info.hours, phone: info.phone || hit.info.phone });
        if (seq !== this.seq) return; paint([], '', null);
      }
      // 2) 三个来源一起查，谁先回来谁先放；排列顺序固定：TomTom → Mapillary 街景 → 维基百科 / Wikimedia
      const got = { g: null, tt: null, mp: null, wk: null }, LBL = { g: 'Google', tt: 'TomTom', mp: '街景 Mapillary', wk: 'Wikimedia' };
      let rating = '';
      const draw = () => {
        if (seq !== this.seq) return;
        const list = [];
        ['g', 'tt', 'mp', 'wk'].forEach(k => (got[k] || []).slice(0, k === 'tt' ? 6 : 4).forEach(u => list.push({ u, k })));
        const shown = list.slice(0, 10), used = [...new Set(shown.map(x => LBL[x.k]))];
        this.srcOf = shown.map(x => LBL[x.k]);
        paint(shown.map(x => x.u), used.length ? '照片 ' + used.join(' · ') : '', rating ? { rating } : null);
      };
      const jobs = [];
      if (TT.on() && info.detailId) jobs.push(TT.details(info.detailId).then(d => {
        got.tt = d && Array.isArray(d.photos) ? d.photos.map(x => TT.photo(x.id)) : [];
        rating = d && d.rating && d.rating.value ? (d.rating.value / 2).toFixed(1) + (d.rating.totalRatings ? '（' + d.rating.totalRatings + '）' : '') : '';
        draw();
      }).catch(() => {}));
      if (GG.on() && GG.can(3)) jobs.push((async () => {             // Google：评分、营业时间、电话、照片（最多 3 张）
        let gid = info.gid;
        if (!gid && dest.name) { const x = await GG.find(dest.name, dest.ll); gid = x && x.info.gid; }
        if (!gid || seq !== this.seq) return;
        const d = await GG.details(gid);
        if (d.rating) rating = d.rating.toFixed(1) + (d.userRatingCount ? '（' + d.userRatingCount + '）' : '');
        info.gHours = GG.hours(d.currentOpeningHours || d.regularOpeningHours);
        if (!info.phone && d.nationalPhoneNumber) info.phone = d.nationalPhoneNumber;
        got.g = (d.photos || []).slice(0, 3).map(ph => GG.photo(ph.name));
        draw();
      })().catch(() => {}));
      if (CFG.mapillaryToken) jobs.push(this.mapillary(dest.ll).then(r => { got.mp = r || []; draw(); }).catch(() => {}));
      jobs.push(this.wiki(dest).then(r => { got.wk = r || []; draw(); }).catch(() => {}));
      await Promise.all(jobs);
    } catch (e) {}
  },
  async wiki(dest) {
    const [lat, lon] = dest.ll, norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
    const j = await TT.get('https://en.wikipedia.org/w/api.php?action=query&generator=geosearch&ggscoord=' + lat + '%7C' + lon + '&ggsradius=400&ggslimit=10&prop=pageimages&piprop=thumbnail&pithumbsize=640&format=json&origin=*', 7000);
    const pages = Object.values((j.query && j.query.pages) || {}).filter(p => p.thumbnail);
    const n = norm(dest.name), hit = pages.find(p => { const t = norm(p.title); return n && t && (t.includes(n) || n.includes(t)); });
    const out = hit ? [hit.thumbnail.source] : [];
    const c = await TT.get('https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch&ggscoord=' + lat + '%7C' + lon + '&ggsradius=70&ggslimit=6&ggsnamespace=6&prop=imageinfo&iiprop=url&iiurlwidth=640&format=json&origin=*', 7000).catch(() => null);
    Object.values((c && c.query && c.query.pages) || {}).forEach(p => { const ii = p.imageinfo && p.imageinfo[0]; if (ii && ii.thumburl && /\.(jpe?g|png|webp)$/i.test(p.title)) out.push(ii.thumburl); });
    return out;
  },
  async mapillary(ll) {
    const d = 0.0006, bb = [ll[1] - d, ll[0] - d, ll[1] + d, ll[0] + d].map(x => x.toFixed(6)).join(',');
    const j = await TT.get('https://graph.mapillary.com/images?access_token=' + encodeURIComponent(CFG.mapillaryToken) + '&fields=id,thumb_1024_url&limit=4&bbox=' + bb, 8000);
    return (j.data || []).map(x => x.thumb_1024_url).filter(Boolean);
  }
};
$('rpPh').addEventListener('click', e => {
  const im = e.target.closest('img'); if (!im) return;
  $('photoBig').src = im.src; $('photoSrc').textContent = (PlaceCard.srcOf && PlaceCard.srcOf[+im.dataset.pi]) || $('rpPh').dataset.src || ''; $('photoBox').classList.add('show');
});
$('photoBox').addEventListener('click', () => $('photoBox').classList.remove('show'));

/* =====================================================================
   导航面板：转弯列表 / 途中加一站 / 附近停车场（浮在最上层，地图收起时也能用）
   ===================================================================== */
var NavSheet = {
  mode: null, cat: 'fuel', list: [], ctl: null,
  open(mode, title) {
    this.mode = mode; $('nsTitle').textContent = title;
    $('nsChips').classList.toggle('show', mode === 'stop');
    const el = $('navSheet'); el.classList.add('show');
    const w = el.getBoundingClientRect().width;
    el.style.left = Math.max(12, (innerWidth - w) / 2) + 'px'; el.style.top = Math.round(innerHeight * 0.08) + 'px';
  },
  close() { $('navSheet').classList.remove('show'); this.mode = null; if (this.ctl) this.ctl.abort(); },
  /* ----- 转弯列表 ----- */
  steps() {
    if (!Nav.pts) return;
    this.open('steps', '转弯列表');
    const done = Nav.done || 0;
    const rows = Nav.steps.map((st, i) => ({ st, i })).filter(x => x.st.at > done - 5 && (x.st.maneuver || {}).type !== 'depart');
    $('nsBody').innerHTML = rows.length ? rows.map((x, k) => {
      const m = x.st.maneuver || {}, isVia = m.type === 'arrive' && x.i < Nav.steps.length - 1;
      return '<div class="it' + (k === 0 ? ' cur' : '') + '"><div class="ar"><svg viewBox="0 0 24 24">' + Nav.arrow(m.type, m.modifier) + '</svg></div><div class="tx"><b>' + esc(isVia ? '到达途经点' : Nav.text(m.type, m.modifier)) + '</b><span>' + esc(x.st.name || (m.type === 'arrive' && !isVia ? Nav.dest.name : '')) + '</span></div><div class="d">' + fmtDist(Math.max(0, x.st.at - done)) + '</div></div>';
    }).join('') : '<div class="msg">前方没有转弯了</div>';
  },
  /* ----- 途中加一站：沿着前方路线（40 公里内）两边 700 米找 ----- */
  stop(cat) {
    if (!Nav.pts) return;
    if (cat) this.cat = cat;
    this.open('stop', '途中加一站');
    $('nsChips').innerHTML = CATS.filter(c => c.k !== 'hotel').map(c => '<button data-sc="' + c.k + '" class="' + (c.k === this.cat ? 'on' : '') + '">' + EventIcons.or(c.k, c.ico) + c.n + '</button>').join('');
    this.search();
  },
  async search() {
    const c = CATS.find(x => x.k === this.cat); if (!c) return;
    if (this.ctl) this.ctl.abort(); const ctl = this.ctl = new AbortController();
    $('nsBody').innerHTML = '<div class="msg ld">正在沿整条路线找' + c.n + '…</div>';
    // 整条剩下的路线（以前只找前方 40 公里，长途就只看到前面一点）；TomTom 先回来先显示，OpenStreetMap 到了再补上
    await Finder.along(c, { signal: ctl.signal, onPart: (list, pending) => {
      if (ctl.signal.aborted || this.mode !== 'stop') return;
      this.list = list.slice(0, 60).map(x => Object.assign(x, { brand: x.info && x.info.brand && x.info.brand !== x.name ? x.info.brand : '' }));
      if (!this.list.length && pending) return;
      this.renderStops(c);
      if (pending) $('nsBody').insertAdjacentHTML('beforeend', '<div class="msg ld">还在找更多…</div>');
    } });
  },
  renderStops(c) {
    $('nsBody').innerHTML = this.list.length ? this.list.map((x, i) => '<div class="it" data-si="' + i + '"><div class="ar">' + EventIcons.or(c.k, c.ico) + '</div><div class="tx"><b>' + esc(x.name) + '</b><span>' + (x.brand ? esc(x.brand) + ' · ' : '')
      + (x.detour != null ? (x.detour < 30 ? '就在路边' : '绕路约 ' + Math.max(1, Math.round(x.detour / 60)) + ' 分钟') : x.off < 80 ? '就在路边' : '绕路约 ' + fmtDist(x.off * 2)) + '</span></div><div class="d">前方 ' + fmtDist(Math.max(0, x.ahead)) + '</div></div>').join('')
      : '<div class="msg">前方路线附近没找到' + c.n + '</div>';
  },
  pickStop(i) {
    const x = this.list[i], c = CATS.find(y => y.k === this.cat); if (!x) return;
    this.close(); StopAsk.choose(x);                    // 列表里已经选了 = 已确认，直接问 A / B
  }
};
$('nsClose').addEventListener('click', () => NavSheet.close());
$('nsChips').addEventListener('click', e => { const b = e.target.closest('[data-sc]'); if (b) NavSheet.stop(b.dataset.sc); });
$('nsBody').addEventListener('click', e => {
  const it = e.target.closest('[data-si]'); if (it && NavSheet.mode === 'stop') { NavSheet.pickStop(+it.dataset.si); return; }
  const pk = e.target.closest('[data-pk2]'); if (pk) { NavSheet.close(); Park.pick(+pk.dataset.pk2); }
});
document.addEventListener('pointerdown', e => { if (NavSheet.mode && !e.target.closest('#navSheet,#navMenu,#turn')) NavSheet.close(); }, true);
$('turn').addEventListener('click', () => { if (TurnPeek.swiped) { TurnPeek.swiped = false; return; } NavSheet.mode === 'steps' ? NavSheet.close() : NavSheet.steps(); });
/* =====================================================================
   左上角转弯卡左右滑（和 Google 地图一样）：左滑 = 下一个路口的后一个，再左滑 = 再后一个；右滑回来
   · 地图马上移到那个路口，白色圆形标记压在蓝色路线上；卡片变灰，一看就知道这不是现在的路口
   · 9 秒没再滑自己回到现在的路口；点一下卡片仍然打开转弯列表
   ===================================================================== */
var TurnPeek = {
  k: 0, tm: null, swiped: false,
  step(si) {                                       // 要看的那一步（超过最后一步就停在最后：到达）
    const max = Math.max(0, Nav.steps.length - 2 - si); if (this.k > max) this.k = max;
    if (this.k < 1) return null;
    const i = si + 1 + this.k;
    return { st: Nav.steps[i], i, dist: Math.max(0, (Nav.stepStart[i] != null ? Nav.stepStart[i] : Nav.total) - (Nav.done || 0)) };
  },
  pointAt(s) {                                     // 路线上沿线 s 米的位置 + 开到那里的行驶方向
    const P = Nav.pts, C = Nav.cum; let j = 0;
    while (j < P.length - 2 && C[j + 1] < s) j++;
    const t = Math.max(0, Math.min(1, (s - C[j]) / ((C[j + 1] - C[j]) || 1)));
    return { ll: [P[j][0] + (P[j + 1][0] - P[j][0]) * t, P[j][1] + (P[j + 1][1] - P[j][1]) * t], brg: bearing(P[j], P[j + 1]) };
  },
  go(d) {
    if (Nav.state !== 'active' || !Nav.steps || Nav.curStep == null) return;
    const max = Math.max(0, Nav.steps.length - 2 - Nav.curStep), k = Math.max(0, Math.min(max, this.k + d));
    if (k === this.k) { if (d > 0) toast(max === 0 ? '后面没有路口了' : '已经是最后一个路口', 1500); return; }
    this.k = k; clearTimeout(this.tm);
    if (k === 0) { this.reset(); return; }
    this.tm = setTimeout(() => this.reset(), 9000);
    try { Nav.update(); } catch (e) {}
    const p = this.step(Nav.curStep); if (!p) return;
    const pt = this.pointAt(Nav.stepStart[p.i] != null ? Nav.stepStart[p.i] : Nav.total), m = p.st.maneuver || {};
    if (MapView.peekTurn) MapView.peekTurn(pt.ll, pt.brg, Nav.arrow(m.type, m.modifier));
  },
  reset(quiet) {
    clearTimeout(this.tm); this.k = 0;
    if (MapView.clearPeek) MapView.clearPeek();
    $('turn').classList.remove('peek'); $('turnPk').textContent = '';
    if (!quiet && Nav.state === 'active') { try { Nav.update(); } catch (e) {} }
  }
};
(function () {
  const el = $('turn'); let x0 = null, y0 = 0;
  el.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; });
  el.addEventListener('pointerup', e => {
    if (x0 == null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) { TurnPeek.swiped = true; setTimeout(() => { TurnPeek.swiped = false; }, 400); TurnPeek.go(dx < 0 ? 1 : -1); }
  });
  el.addEventListener('pointercancel', () => { x0 = null; });
})();

/* =====================================================================
   常走捷径：导航时你没照路线走、从别的路切过去，又在原路线更前面接回来，而且没比原路线慢
   → 记下这段路。同一段走过 2 次以上，以后规划经过那里的路线时，多给一个「你的捷径」选项
   · 连续 3 次走了反而比原路线慢 → 不再推荐   · 设置 → 地图 → 我的捷径 可以看 / 删
   ===================================================================== */
var Shortcuts = {
  list: store.get('shortcuts', []), dev: null, lastOn: null, MIN: 2,
  save() { store.set('shortcuts', this.list); if ($('scN')) $('scN').textContent = this.label(); },
  label() { const n = this.list.filter(x => x.n >= this.MIN && (x.slow || 0) < 3).length; return this.list.length ? '记住了 ' + this.list.length + ' 段，常走的 ' + n + ' 段' : '导航时你自己切小路、又比原路线快，就会记下来'; },
  near(P, C, ll) {                                       // 点到折线：[沿线米数, 离线米数]
    const kx = Math.cos(ll[0] * D2R) * 111320, ky = 110540; let bd = 1e12, bs = 0;
    for (let i = 1; i < P.length; i++) {
      const ax = P[i - 1][1] * kx, ay = P[i - 1][0] * ky, bx = P[i][1] * kx, by = P[i][0] * ky, px = ll[1] * kx, py = ll[0] * ky;
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
      const d = Math.hypot(ax + dx * t - px, ay + dy * t - py); if (d < bd) { bd = d; bs = C[i - 1] + (C[i] - C[i - 1]) * t; }
    }
    return [bs, bd];
  },
  /* Nav.update 每次定位都叫：bd = 离路线多远，done = 走到路线哪里 */
  track(here, bd, done) {
    const now = Date.now(), N = Nav;
    if (!this.dev) {
      if (bd < 30) { this.lastOn = { s: done, ll: here, t: now, P: N.pts, C: N.cum, total: N.total, dur: N.duration, via: !!N.via }; return; }
      if (bd > 70 && this.lastOn && this.lastOn.P === N.pts && now - this.lastOn.t < 60000)
        this.dev = Object.assign({}, this.lastOn, { pts: [this.lastOn.ll, here], len: haversine(this.lastOn.ll, here) });
      return;
    }
    const d = this.dev, lp = d.pts[d.pts.length - 1], step = haversine(lp, here);
    if (step >= 20) { d.pts.push([+here[0].toFixed(6), +here[1].toFixed(6)]); d.len += step; }
    if (now - d.t > 40 * 60000 || d.pts.length > 1500 || (!d.via && N.via)) { this.dev = null; return; }   // 太久 / 加了途经点：不算
    const r = this.near(d.P, d.C, here);
    if (r[1] < 30) {                                       // 接回原路线了
      this.dev = null;
      const skip = r[0] - d.s; if (skip < 250 || d.len < 200) return;                      // 只是偏了一下 / 回头了
      const planned = (d.dur || 0) * skip / (d.total || 1), actual = (now - d.t) / 1000;
      this.learn(d.pts.concat([here]), planned, actual);
    }
  },
  /* 目的地到了还在「偏离」中：也算一段 */
  arrive(here) { const d = this.dev; this.dev = null; if (!d) return; const skip = d.total - d.s; if (skip < 250 || d.len < 200) return; this.learn(d.pts.concat([here]), (d.dur || 0) * skip / (d.total || 1), (Date.now() - d.t) / 1000); },
  learn(pts, planned, actual) {
    if (CFG.demo && !this.demoOK) return;                  // 演示开车不记（假的）
    const a = pts[0], b = pts[pts.length - 1], mid = pts[Math.floor(pts.length / 2)];
    const old = this.list.find(x => haversine(x.a, a) < 120 && haversine(x.b, b) < 120 && haversine(x.pts[Math.floor(x.pts.length / 2)], mid) < 150);
    const gain = planned - actual, fast = actual <= planned * 1.1 + 30;
    if (old) {
      if (fast) { old.n++; old.slow = 0; old.saved = Math.round((old.saved * 0.6 + gain * 0.4)); old.pts = pts; }
      else old.slow = (old.slow || 0) + 1;
      old.last = Date.now(); this.save();
      if (fast && old.n === this.MIN) toast('记住了一条你常走的捷径，下次经过会多给一个选项', 3500);
      return;
    }
    if (!fast) return;
    this.list.push({ id: 's' + Date.now(), a, b, pts: this.thin(pts), n: 1, saved: Math.round(gain), slow: 0, last: Date.now() });
    if (this.list.length > 60) this.list.sort((x, y) => y.last - x.last).length = 60;
    this.save();
  },
  thin(pts) { const out = [pts[0]]; for (const p of pts) if (haversine(out[out.length - 1], p) >= 35) out.push(p); out.push(pts[pts.length - 1]); return out; },
  /* 规划时：哪条常走捷径的两头都在这条路线上（而且顺序对）→ 用它当引导点再规划一条 */
  match(rt) {
    const C = [0]; for (let i = 1; i < rt.pts.length; i++) C.push(C[i - 1] + haversine(rt.pts[i - 1], rt.pts[i]));
    return this.list.filter(x => x.n >= this.MIN && (x.slow || 0) < 3).map(x => {
      const A = this.near(rt.pts, C, x.a), B = this.near(rt.pts, C, x.b);
      if (A[1] > 60 || B[1] > 60 || B[0] - A[0] < 200) return null;
      const m = this.near(rt.pts, C, x.pts[Math.floor(x.pts.length / 2)]);
      if (m[1] < 40) return null;                          // 这条路线本来就走捷径那条路
      return x;
    }).filter(Boolean).sort((p, q) => q.n - p.n)[0] || null;
  },
  async offer(from, to, base, opt) {
    const sc = this.match(base); if (!sc) return null;
    const P = sc.pts, vias = [0.25, 0.5, 0.75].map(f => P[Math.min(P.length - 1, Math.round((P.length - 1) * f))]);
    try {
      const r = (await Routing.plan(from, to, Object.assign({}, opt, { vias, quiet: true })))[0];
      if (!r) return null;
      r.shortcut = sc; r.duration = Math.max(60, Math.min(r.duration, base.duration - Math.max(0, sc.saved)));   // 路线服务不知道你走得比较快：按你的记录估
      return r;
    } catch (e) { return null; }
  },
  manage() {
    NavSheet.open('sc', '我的捷径');
    $('nsBody').innerHTML = this.list.length ? this.list.slice().sort((x, y) => y.n - x.n).map(x => '<div class="it"><div class="ar"><svg viewBox="0 0 24 24">' + ICONS.trip + '</svg></div><div class="tx"><b>走过 ' + x.n + ' 次' + (x.n >= this.MIN ? ((x.slow || 0) >= 3 ? ' · 最近变慢，暂停推荐' : ' · 常走') : ' · 再走 ' + (this.MIN - x.n) + ' 次就会推荐') + '</b><span>' + (x.saved > 30 ? '比原路线快约 ' + Math.max(1, Math.round(x.saved / 60)) + ' 分钟 · ' : '') + fmtDist(this.thin(x.pts).reduce((a, p, i, A) => a + (i ? haversine(A[i - 1], p) : 0), 0)) + ' · ' + new Date(x.last).toLocaleDateString('zh-CN') + '</span></div><button class="pbtn" data-scgo="' + x.id + '">看</button><button class="pbtn dng" data-scdel="' + x.id + '">删除</button></div>').join('')
      : '<div class="msg">还没有记住的捷径。导航时你自己切小路、在路线更前面接回来又没有比较慢，就会记下来；走过 2 次以上，以后规划会多给你一个选项。</div>';
  }
};

/* =====================================================================
   路况事件（TomTom）：施工 / 封路 / 车道封闭 / 车祸 / 塞车 / 故障车 / 淹水 / 雾 …
   · 地图上显示图标，点一下看详情   · 导航中：前方 1 公里和 300 米语音提醒
   · 前方路线上新出现封路 → 自动重新规划   · 每 5 分钟更新一次（免费额度一天 2500 次，用不完）
   ===================================================================== */
var Incidents = {
  list: [], at: null, lastQ: 0, spoken: {}, closedSeen: {},
  T: { 0: ['路况', 'crash', 'g'], 1: ['车祸', 'crash', 'r'], 2: ['有雾', 'warn', 'g'], 3: ['危险路况', 'warn', 'o'], 4: ['大雨', 'drop', 'g'], 5: ['路面结冰', 'warn', 'g'], 6: ['塞车', 'warn', 'o'],
       7: ['车道封闭', 'lane', 'o'], 8: ['封路', 'noentry', 'r'], 9: ['道路施工', 'cone', 'o'], 10: ['大风', 'warn', 'g'], 11: ['淹水', 'drop', 'r'], 14: ['故障车', 'warn', 'o'] },
  on() { return CFG.showInc !== false && (!!CFG.tomtomKey || HERE.on()); },
  clear() { this.list = []; this.at = null; if (MapView.setIncidents) MapView.setIncidents(null); },
  boxes() {                                                // 导航：整条剩下路线切成一块块（每块不超过 TomTom 的面积上限）；没导航：身边 ±12 公里
    const out = [], add = pts => { let a = 90, b = -90, c = 180, d = -180; pts.forEach(p => { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); }); out.push([c - 0.01, a - 0.01, d + 0.01, b + 0.01]); };
    if (Nav.state === 'active' && Nav.pts) {
      const P = Nav.pts, C = Nav.cum, done = Nav.done || 0; let cur = [];
      for (let i = 0; i < P.length; i++) { if (C[i] < done - 200) continue; cur.push(P[i]); if (cur.length > 1 && haversine(cur[0], P[i]) > 45000) { add(cur); cur = [P[i]]; } }
      if (cur.length) add(cur);
      return out.slice(0, 8);
    }
    const f = GPSS.fix; if (!f) return out;
    add([[f.lat - 0.11, f.lng - 0.11], [f.lat + 0.11, f.lng + 0.11]]);
    return out;
  },
  async refresh(force) {
    if (!MapView.setIncidents) return;
    if (!this.on()) { if (this.list.length) this.clear(); return; }
    const f = GPSS.fix, nav = Nav.state === 'active';
    if (!f && !nav) return;
    if (!force && Date.now() - this.lastQ < (nav ? 300000 : 300000) && (nav || (this.at && haversine([f.lat, f.lng], this.at) < 6000))) return;
    if (this.busy) return; this.busy = true; this.lastQ = Date.now(); if (f) this.at = [f.lat, f.lng];
    const fields = '{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description,code},startTime,endTime,from,to,length,delay,roadNumbers}}}';
    try {
      const all = {}, boxes = CFG.tomtomKey ? this.boxes() : [];
      // HERE：身边 20 公里（导航中再加目的地附近），和 TomTom 重复的（同类型、150 米内）不要
      const hereP = HERE.on() && !TT.on() ? Promise.all([f ? [f.lat, f.lng] : null, nav && Nav.dest ? Nav.dest.ll : null].filter(Boolean).map(c => HERE.incidents(c, 20000).catch(() => []))).then(a => [].concat(...a)) : Promise.resolve([]);
      await Promise.all(boxes.map(bb => fetch('https://api.tomtom.com/traffic/services/5/incidentDetails?key=' + encodeURIComponent(CFG.tomtomKey) + '&bbox=' + bb.map(x => x.toFixed(4)).join(',') + '&fields=' + encodeURIComponent(fields) + '&language=en-GB&timeValidityFilter=present')
        .then(r => r.ok ? r.json() : { incidents: [] }).then(j => (j.incidents || []).forEach(x => { const p = x.properties || {}; if (p.id) all[p.id] = x; })).catch(() => {})));
      const tt = Object.values(all), pt = x => { const g = x.geometry || {}; const c = g.type === 'Point' ? g.coordinates : (g.coordinates || [])[0]; return c ? [c[1], c[0]] : null; };
      const hx = (await hereP).filter(h => { const a = pt(h); return a && !tt.some(t => { const b = pt(t); return b && (t.properties || {}).iconCategory === h.properties.iconCategory && haversine(a, b) < 150; }); });
      const seen = {}; this.show(tt.concat(hx.filter(h => !seen[h.properties.id] && (seen[h.properties.id] = 1))));
    } finally { this.busy = false; }
  },
  show(raw) {
    const out = [];
    raw.forEach(x => {
      const p = x.properties || {}, g = x.geometry || {}, c = g.type === 'Point' ? g.coordinates : (g.coordinates || [])[0];
      if (!c || !isFinite(c[0])) return;
      const t = this.T[p.iconCategory] || this.T[0];
      out.push({ id: p.id, cat: p.iconCategory, name: t[0], icon: ICONS[t[1]], evi: EventIcons.inc(p.iconCategory), cls: t[2], ll: [c[1], c[0]], line: g.type === 'LineString' ? g.coordinates.map(q => [q[1], q[0]]) : null,
        desc: ((p.events || []).map(e => e.description).filter(Boolean)).join('，'), from: p.from || '', to: p.to || '', road: (p.roadNumbers || []).join(' / '), end: p.endTime || '', delay: p.delay || 0, len: p.length || 0, mag: p.magnitudeOfDelay || 0 });
    });
    // 导航中：只要路线附近的（1 公里内），算出在前方多远
    if (Nav.state === 'active' && Nav.pts) out.forEach(x => { const a = alongRoute(x.ll); x.ahead = a[0] - (Nav.done || 0); x.off = a[1]; });
    this.list = out.filter(x => x.cat !== 6 || x.mag >= 2).slice(0, 150);    // 轻微塞车太多，地图上有路况颜色了
    MapView.setIncidents(this.list.map(x => ({ ll: x.ll, icon: x.icon, evi: x.evi, cls: x.cls, label: x.name })), i => this.tap(i));
    this.checkClosed();
  },
  text(x) { return [x.road, x.from && x.to ? x.from + ' → ' + x.to : x.from || x.to].filter(Boolean).join(' · '); },
  tap(i) {
    const x = this.list[i]; if (!x) return;
    const end = x.end ? new Date(x.end) : null;
    const sub = [this.text(x), x.desc, x.len ? '长 ' + fmtDist(x.len) : '', x.delay > 60 ? '慢 ' + Math.round(x.delay / 60) + ' 分钟' : '', end && isFinite(end) ? '预计到 ' + (end.toDateString() === new Date().toDateString() ? fmtClock(end) : end.toLocaleDateString('zh-CN') + ' ' + fmtClock(end)) : ''].filter(Boolean).join('\n');
    Ask.show(x.name, sub, [{ t: '知道了', pri: true }]);
    $('askS').style.whiteSpace = 'pre-line';
  },
  onRoute(x) { return x.off != null && x.off < 40 && x.ahead > -20; },
  /* 前方路线上出现封路 → 自动重新规划（同一处只做一次） */
  checkClosed() {
    if (Nav.state !== 'active') return;
    const c = this.list.find(x => x.cat === 8 && this.onRoute(x) && x.ahead > 150 && !this.closedSeen[x.id]);
    if (!c) return; this.closedSeen[c.id] = 1;
    toast('前方 ' + fmtDist(c.ahead) + ' 封路，正在重新规划…', 3500); Nav.say('前方封路，重新规划路线'); Nav.reroute(true);
  },
  /* 每次定位：前方 1 公里、300 米各说一次 */
  tick() {
    if (Nav.state !== 'active' || !this.list.length || !Nav.pts) return;
    const done = Nav.done || 0;
    for (const x of this.list) {
      if (x.off == null || x.off > 40) continue;
      const a = alongRoute(x.ll)[0] - done; x.ahead = a;
      if (a < 0 || a > 1100) continue;
      const k = x.id + (a < 350 ? 'n' : 'f'); if (this.spoken[k]) continue; this.spoken[k] = 1;
      if (a >= 350 && this.spoken[x.id + 'n']) continue;
      const msg = '前方 ' + fmtDist(Math.round(a / 50) * 50) + x.name + (x.cat === 7 && /left/i.test(x.desc) ? '，左边车道封闭' : x.cat === 7 && /right/i.test(x.desc) ? '，右边车道封闭' : '');
      Nav.say(msg); toast(msg, 3500); if (CFG.camSound !== false) chime('cam1');
      break;
    }
  }
};
setInterval(() => { try { if (!Idle.on || Nav.state === 'active') Incidents.refresh(false); } catch (e) {} }, 60000);   // 停着没人碰：不刷新
GPS.onFix(() => { try { Incidents.tick(); if (!Incidents.list.length || Nav.state !== 'active') Incidents.refresh(false); } catch (e) {} });

/* =====================================================================
   通用确认框（居中）：Ask.show(标题, 小字, [{t, sub, k, pri, run, row}])
   ===================================================================== */
var Ask = {
  show(t, sub, btns) {
    this.stopCd();
    const ai = $('askImg'); if (ai) { ai.removeAttribute('src'); ai.style.display = 'none'; }
    $('askT').textContent = t; $('askS').textContent = sub || ''; $('askS').style.whiteSpace = ''; $('askS').style.display = sub ? '' : 'none';
    const box = $('askBtns'); box.innerHTML = '';
    let row = null;
    btns.forEach(b => {
      const el = document.createElement('button'); if (b.pri) el.className = 'pri';
      el.innerHTML = (b.k ? '<span class="k' + (b.k === 'B' ? ' b' : '') + '">' + b.k + '</span>' : '') + '<span><em></em>' + (b.sub ? '<i></i>' : '') + '</span>';
      el.querySelector('em').textContent = b.t; if (b.sub) el.querySelector('i').textContent = b.sub;
      el.addEventListener('click', () => { this.stopCd(); if (b.keep !== true) this.hide(); if (b.run) b.run(); });
      if (b.auto) { el.classList.add('cd'); el.style.setProperty('--cd', b.auto + 'ms'); this._cdBtn = el; }   // 倒计时：按钮变成蓝色进度条，时间到自动按
      if (b.row) { if (!row) { row = document.createElement('div'); row.className = 'row'; box.appendChild(row); } row.appendChild(el); } else { row = null; box.appendChild(el); }
    });
    $('askBg').classList.add('show'); $('askBox').classList.add('show');
    clearTimeout(this.t); this.t = setTimeout(() => this.hide(), 20000);    // 开车中没理它：20 秒自己关掉
    this.onHide = null;
    const ab = btns.find(b => b.auto);
    if (ab) { const el = this._cdBtn; this._cdT = setTimeout(() => { if (el && el.isConnected && $('askBox').classList.contains('show')) el.click(); }, ab.auto); }
  },
  stopCd() { clearTimeout(this._cdT); this._cdT = null; if (this._cdBtn) { this._cdBtn.classList.remove('cd'); this._cdBtn = null; } },
  hide() {
    this.stopCd(); $('askBox').classList.remove('big');
    $('askBg').classList.remove('show'); $('askBox').classList.remove('show'); clearTimeout(this.t);
    const f = this.onHide; this.onHide = null; if (f) try { f(); } catch (e) {}
  }
};
$('askBg').addEventListener('click', () => Ask.hide());

/* =====================================================================
   导航中加一个地点：先问「加进行程吗？」→ 再问 A 先去这里（途经点）/ B 完成这趟再去（下一站）
   · 地图上的店名、地图上的油站、「途中加一站」列表都走这里
   ===================================================================== */
var StopAsk = {
  ask(x) {
    if (Nav.state !== 'active') { Nav.preview(x.name, x.ll, x.sub || '', x.info || null); return; }
    const a = alongRoute(x.ll), ahead = a[0] - (Nav.done || 0);
    const where = a[1] < 80 && ahead > 0 ? '就在路线上，前方 ' + fmtDist(ahead) : '离路线约 ' + fmtDist(a[1]) + (GPSS.fix ? ' · 离你 ' + fmtDist(haversine([GPSS.fix.lat, GPSS.fix.lng], x.ll)) : '');
    Ask.show('把「' + x.name + '」加进行程？', where, [
      { t: '取消', row: true }, { t: '添加', pri: true, row: true, run: () => this.choose(x) }]);
  },
  choose(x) {
    const d = Nav.dest ? Nav.dest.name : '目的地';
    Ask.show('先去哪里？', x.name, [
      { k: 'A', t: '先去 ' + x.name, sub: '途经点：到了再继续去 ' + d + (Nav.via ? '（会换掉现在的途经点 ' + Nav.via.name + '）' : ''), run: () => this.addVia(x) },
      { k: 'B', t: '先到 ' + d + '，再去 ' + x.name, sub: '到达后自动接着导航过去' + (Nav.next ? '（会换掉 ' + Nav.next.name + '）' : ''), run: () => this.addNext(x) },
      { t: '取消' }]);
  },
  addVia(x) {
    Nav.via = { name: x.name, ll: x.ll }; Nav.paintStops();
    toast('已加途经点：' + x.name, 2500); Nav.reroute(true);
  },
  async addNext(x) {
    if (!Nav.dest) return;
    const n = Nav.next = { name: x.name, ll: x.ll, sub: x.sub || '', info: x.info || null, pts: null, rt: null }; Nav.paintStops();
    toast('到达 ' + Nav.dest.name + ' 后接着去 ' + x.name, 2800);
    try {
      const list = await Routing.plan(Nav.dest.ll, x.ll, { avoidToll: !!CFG.avoidToll });
      if (Nav.next !== n || !list.length) return;
      n.rt = list[0]; n.pts = list[0].pts; Nav.paintStops();
    } catch (e) {}
  }
};

/* =====================================================================
   Finder：TomTom + OpenStreetMap 一起查、合并去重
   · near(c, 中心, 半径)：附近    · along(c, …)：沿导航路线（整条剩下的路）
   ===================================================================== */
const Finder = {
  osmItem(e, c, extra) {
    const t = e.tags || {}, ll = [e.lat != null ? e.lat : e.center && e.center.lat, e.lon != null ? e.lon : e.center && e.center.lon];
    if (!isFinite(ll[0]) || !isFinite(ll[1])) return null;
    const name = t['name:zh'] || t.name || t.brand || c.n;
    return Object.assign({ name, sub: [t.brand && t.brand !== name ? t.brand : '', t['addr:street']].filter(Boolean).join(' · '), ll,
      info: { src: 'osm', brand: t.brand || '', phone: t.phone || '', hoursText: t.opening_hours || '' } }, extra ? extra(ll) : {});
  },
  async near(c, center, r, signal) {
    const tt = TT.on() && c.tt ? TT.nearby(c.tt, center, r, 50, signal).catch(() => []) : Promise.resolve([]);
    const osm = overpassQ('(' + c.q.split(';').map(x => x + '(around:' + r + ',' + center[0].toFixed(5) + ',' + center[1].toFixed(5) + ');').join('') + ');out center 120;', 20000)
      .then(els => els.map(e => this.osmItem(e, c)).filter(Boolean)).catch(() => []);
    const [a, b] = await Promise.all([tt, osm]);
    return mergePlaces([a, b], center, true);
  },
  async along(c, opt) {
    opt = opt || {};
    const P = Nav.pts, C = Nav.cum; if (!P || P.length < 2) return [];
    const done = Nav.done || 0, end = C[C.length - 1], remain = Math.max(1, end - done);
    const sample = (gap, max) => { const out = []; let nx = done; for (let i = 0; i < P.length; i++) if (C[i] >= nx) { out.push(P[i]); nx = C[i] + gap; } out.push(P[P.length - 1]); return out.slice(0, max); };
    const osmPts = sample(Math.max(700, remain / 140), 150), ttPts = sample(Math.max(150, remain / 900), 1000);
    const ps = osmPts.map(p => p[0].toFixed(5) + ',' + p[1].toFixed(5)).join(',');
    const parts = { tt: null, osm: null };
    const fin = () => mergePlaces([parts.tt || [], parts.osm || []], null, true)
      .map(x => { if (x.ahead == null) { const a = alongRoute(x.ll); x.ahead = a[0] - done; x.off = a[1]; } return x; })
      .filter(x => x.ahead > -30 && x.off < 900).sort((a, b) => a.ahead - b.ahead);
    const run = (key, pr) => pr.then(r => { parts[key] = r; }, () => { parts[key] = []; }).then(() => { if (opt.onPart) opt.onPart(fin(), parts.tt === null || parts.osm === null); });
    await Promise.all([
      run('tt', TT.on() && c.tt && ttPts.length >= 2 ? TT.alongRoute(c.en, c.tt, ttPts, opt.signal).then(r => r.map(x => { const a = alongRoute(x.ll); return { name: x.name, ll: x.ll, ahead: a[0] - done, off: a[1], detour: x.info.detour, info: x.info }; })) : Promise.resolve([])),
      run('osm', overpassQ('(' + c.q.split(';').map(x => x + '(around:700,' + ps + ');').join('') + ');out center 300;', 30000)
        .then(els => els.map(e => this.osmItem(e, c, ll => { const r = alongRoute(ll); return { ahead: r[0] - done, off: r[1] }; })).filter(Boolean)))
    ]);
    return fin();
  }
};

/* =====================================================================
   地图上的油站：导航时显示整条路线经过的油站；不导航时显示附近 3 公里（没有就 8 公里、再没有就 15 公里）
   · 点一下：导航中 = 加为途经点；没导航 = 出路线预览
   ===================================================================== */
const FuelMap = {
  list: [], key: null, at: null, busy: false, lastQ: 0,
  clear() { this.list = []; this.key = null; this.at = null; if (MapView.setFuel) MapView.setFuel(null); },
  async refresh(force) {
    if (!MapView.setFuel) return;
    if (!CFG.showFuel) { if (this.list.length || this.key) this.clear(); return; }
    if (this.busy) return;
    const c = CATS.find(x => x.k === 'fuel'), nav = Nav.state === 'active' && Nav.pts;
    const f = GPSS.fix; if (!f && !nav) return;
    if (nav) {
      if (!force && this.key === Nav.pts) return;
      this.busy = true; this.key = Nav.pts; this.at = null;
      try { const r = await Finder.along(c); if (Nav.pts === this.key) this.show(r); } catch (e) {} finally { this.busy = false; }
      return;
    }
    const here = [f.lat, f.lng];
    if (!force && this.key === 'near' && this.at && haversine(here, this.at) < 2000) return;   // 移动 2 公里内不重查
    if (!force && Date.now() - this.lastQ < 20000) return;
    this.busy = true; this.key = 'near'; this.at = here; this.lastQ = Date.now();
    try {
      let r = [];
      for (const rad of [3000, 8000, 15000]) { r = await Finder.near(c, here, rad); if (r.length) break; }   // 3 公里没有 → 8 公里 → 15 公里
      if (Nav.state !== 'active') this.show(r.slice(0, 40));
    } catch (e) {} finally { this.busy = false; }
  },
  show(list) {
    this.list = list.slice(0, 80);
    const c = CATS.find(x => x.k === 'fuel');
    MapView.setFuel(this.list.map(x => ({ ll: x.ll, label: x.name, evi: 'fuel' })), c.ico, i => this.pick(i));
  },
  pick(i) {
    const x = this.list[i]; if (!x) return;
    StopAsk.ask(x);                                     // 导航中：先问要不要加、再问 A / B（以前点了就直接改路线）
  }
};
GPS.onFix(() => { try { FuelMap.refresh(false); } catch (e) {} });

/* =====================================================================
   目的地附近停车场：离终点 1.3 公里时自动找一次，地图右上角弹小卡；⋯ 里也能随时找
   ===================================================================== */
const Park = {
  list: [],
  async near(ll, auto) {
    if (!auto) { NavSheet.open('park', '目的地附近停车场'); $('nsBody').innerHTML = '<div class="msg ld">正在找…</div>'; }
    if (TT.on()) {
      try {
        const r = await TT.nearby('7369,7313', ll, 700, 20);
        if (r.length) { this.list = r.map(x => ({ name: x.name, sub: x.info.brand || '', ll: x.ll, d: haversine(ll, x.ll) })).sort((a, b) => a.d - b.d).slice(0, 8); return this.render(auto); }
      } catch (e) {}
    }
    try {
      const els = await overpassQ('nwr["amenity"="parking"]["access"!~"private|no"](around:700,' + ll[0].toFixed(5) + ',' + ll[1].toFixed(5) + ');out center 60;', 20000);
      this.list = els.map(e => {
        const t = e.tags || {}, p = [e.lat != null ? e.lat : e.center && e.center.lat, e.lon != null ? e.lon : e.center && e.center.lon];
        if (!isFinite(p[0])) return null;
        const kind = t.parking === 'multi-storey' ? '立体停车场' : t.parking === 'underground' ? '地下停车场' : '停车场';
        return { name: t.name || kind, sub: [t.name ? kind : '', t.fee === 'yes' ? '收费' : t.fee === 'no' ? '免费' : ''].filter(Boolean).join(' · '), ll: p, d: haversine(ll, p) };
      }).filter(Boolean).sort((a, b) => a.d - b.d).slice(0, 8);
    } catch (e) { this.list = []; if (!auto) $('nsBody').innerHTML = '<div class="msg">找不到：' + (navigator.onLine === false ? '没有网络' : '服务器忙，稍后再试') + '</div>'; return; }
    this.render(auto);
  },
  render(auto) {
    if (Nav.state !== 'active') return;
    if (auto) {
      if (!this.list.length) return;
      $('parkList').innerHTML = this.list.slice(0, 3).map((x, i) => '<div class="pk" data-pk="' + i + '"><b>' + esc(x.name) + '</b><span>离终点 ' + fmtDist(x.d) + '</span></div>').join('');
      $('parkCard').classList.add('show'); clearTimeout(this.t); this.t = setTimeout(() => this.hide(), 45000);
    } else if (NavSheet.mode === 'park') {
      $('nsBody').innerHTML = this.list.length ? this.list.map((x, i) => '<div class="it" data-pk2="' + i + '"><div class="ar">' + EventIcons.or('parking') + '</div><div class="tx"><b>' + esc(x.name) + '</b><span>' + esc(x.sub || '') + '</span></div><div class="d">离终点 ' + fmtDist(x.d) + '</div></div>').join('') : '<div class="msg">终点 700 米内没找到停车场</div>';
    }
  },
  pick(i) {
    const x = this.list[i]; if (!x || Nav.state !== 'active') return;
    this.hide(); Nav.dest = { name: x.name, ll: x.ll, sub: '' }; MapView.setDest(x.ll); Nav.parkAsked = true;
    toast('改为导航到 ' + x.name, 2500); Nav.reroute(true);
  },
  hide() { $('parkCard').classList.remove('show'); clearTimeout(this.t); }
};
$('parkX').addEventListener('click', () => Park.hide());
$('parkList').addEventListener('click', e => { const b = e.target.closest('[data-pk]'); if (b) Park.pick(+b.dataset.pk); });

/* =====================================================================
   前方下雨：按到达每个点的时间，查 Open-Meteo 那时那地的降雨（15 分钟一格），10 分钟查一次
   ===================================================================== */
const Rain = {
  at: 0, told: '',
  clear() { this.at = 0; this.told = ''; this.show(''); },
  show(msg) {
    $('rainT').textContent = msg; $('rainChip').classList.toggle('show', !!msg);
    $('tcRain').textContent = msg; $('tcRain').classList.toggle('show', !!msg);
  },
  async check(force) {
    if (Nav.state !== 'active' || !Nav.pts) return;
    if (!force && Date.now() - this.at < 600000) return;
    this.at = Date.now();
    const done = Nav.done || 0, total = Nav.total || 0, remain = total - done;
    if (remain < 2000) { this.show(''); return; }
    const n = Math.min(8, Math.max(2, Math.ceil(remain / 4000))), pts = [];
    for (let k = 0; k <= n; k++) {
      const sAt = done + remain * k / n; let i = 0; while (i < Nav.cum.length - 1 && Nav.cum[i] < sAt) i++;
      pts.push({ ll: Nav.pts[i], ahead: sAt - done, t: Date.now() / 1000 + (Nav.duration || 0) * (sAt - done) / (total || 1) });
    }
    try {
      const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + pts.map(p => p.ll[0].toFixed(3)).join(',') + '&longitude=' + pts.map(p => p.ll[1].toFixed(3)).join(',')
        + '&minutely_15=precipitation&forecast_minutely_15=24&timeformat=unixtime&timezone=GMT';
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
      const r = await fetch(url, { signal: ctl.signal }); clearTimeout(to);
      let j = await r.json(); if (!Array.isArray(j)) j = [j];
      let hit = null;
      pts.forEach((p, k) => {
        if (hit) return;
        const m = j[k] && j[k].minutely_15; if (!m || !m.time) return;
        let idx = m.time.findIndex(t => t + 900 > p.t); if (idx < 0) return;
        const mm = Math.max(m.precipitation[idx] || 0, m.precipitation[idx + 1] || 0);
        if (mm >= 0.3) hit = { ahead: p.ahead, heavy: mm >= 2.5 };
      });
      if (Nav.state !== 'active') return;
      const msg = hit ? (hit.ahead < 800 ? '这里正在下' + (hit.heavy ? '大雨' : '雨') : '前方 ' + fmtDist(hit.ahead) + ' 有' + (hit.heavy ? '大雨' : '雨')) : '';
      this.show(msg);
      if (msg && !this.told) { this.told = msg; toast(msg + '，注意减速', 3500); Nav.say(msg); }
      if (!msg) this.told = '';
    } catch (e) { this.at = Date.now() - 480000; }                    // 失败：2 分钟后再试
  }
};

/* =====================================================================
   测速摄像头（OpenStreetMap 的 highway=speed_camera）
   · 导航时：一次查整条路线的范围，只提醒路线上前方的
   · 不导航：查附近 5 公里，提醒行驶方向前方的
   ===================================================================== */
const Cams = {
  osm: [], forRoute: null, lastAt: null, lastQ: 0, busy: false, warned: {},
  async load(q, routeKey, here) {
    this.busy = true; this.lastQ = Date.now(); if (here) this.lastAt = here;
    try {
      const els = await overpassQ(q, 25000);
      this.osm = els.filter(e => isFinite(e.lat)).map(e => ({ id: 'o' + e.id, ll: [e.lat, e.lon], max: SpeedLimit.parse(e.tags && e.tags.maxspeed), src: 'osm' }));
      this.forRoute = routeKey;
    } catch (e) { this.lastQ = Date.now() - 40000; if (routeKey) this.forRoute = routeKey; }   // 失败：20 秒后可以再试
    finally { this.busy = false; }
  },
  /* 三个来源合在一起：自己标记的最准；JPJ 名单是大概位置；重复的（80 米内）以自己标的为准 */
  all(here) {
    const mine = MyCams.list.map(c => Object.assign({ src: 'mine' }, c)).concat(window.NavTest && NavTest.on ? NavTest.cams : []);
    const jpj = (window.JPJ_CAMS || []).filter(c => !here || Math.abs(c.ll[0] - here[0]) < 0.6 && Math.abs(c.ll[1] - here[1]) < 0.6).concat(typeof CamData !== 'undefined' ? CamData.list(here) : []);
    const out = mine.slice();
    for (const c of this.osm.concat(jpj)) if (!out.some(o => haversine(o.ll, c.ll) < 80)) out.push(c);
    return out;
  },
  onFix(f) {
    if (!CFG.camAlert) { this.show(null); return; }
    const here = [f.lat, f.lng], nav = Nav.state === 'active' && Nav.pts;
    if (nav) {
      const key = Nav.pts;
      if (this.forRoute !== key && !this.busy) {
        let s = 90, w = 180, n = -90, e = -180; for (const p of Nav.pts) { s = Math.min(s, p[0]); n = Math.max(n, p[0]); w = Math.min(w, p[1]); e = Math.max(e, p[1]); }
        if (n - s < 4 && e - w < 4) this.load('node["highway"="speed_camera"](' + [s - 0.01, w - 0.01, n + 0.01, e + 0.01].map(x => x.toFixed(4)).join(',') + ');out 400;', key);
        else this.forRoute = key;                                      // 路线太长（跨州）：不查 OpenStreetMap，JPJ 和自己标的照样提醒
      }
    } else if (!this.busy && (f.speed || 0) > 4 && Date.now() - this.lastQ > 60000 && (!this.lastAt || haversine(here, this.lastAt) > 2500 || this.forRoute)) {
      this.load('node["highway"="speed_camera"](around:5000,' + here[0].toFixed(4) + ',' + here[1].toFixed(4) + ');out 200;', null, here);
    }
    const v = Math.max(0, f.speed || 0), far = Math.min(900, Math.max(500, v * 15));   // 第一次提醒：约 500 米前；开得快就提早（大约 15 秒前）
    let best = null, bd = far;
    for (const c of this.all(here)) {
      if (Math.abs(c.ll[0] - here[0]) > 0.02 || Math.abs(c.ll[1] - here[1]) > 0.02) continue;   // 2 公里外的不用算
      if (c.hdg != null && f.heading != null && angDiff(c.hdg, f.heading) > 50) continue;      // 自己标的有方向：对面车道的不提醒
      let d;
      if (nav) {
        if (c.rFor !== Nav.pts) { const r = alongRoute(c.ll); c.s = r[0]; c.off = r[1]; c.rFor = Nav.pts; }
        if (c.off > 45) continue;
        d = c.s - (Nav.done || 0); if (d < -20) continue;
      } else {
        d = haversine(here, c.ll);
        if (f.heading == null || angDiff(bearing(here, c.ll), f.heading) > 30) continue;
      }
      if (d < bd) { bd = d; best = c; }
    }
    this.show(best ? { d: Math.max(0, bd), max: best.max, id: best.id, approx: best.src === 'jpj' } : null);
  },
  show(c) {
    const txt = c ? '测速 ' + fmtDist(c.d) + (c.max ? ' · 限 ' + c.max : '') : '';
    $('spdCam').classList.toggle('show', !!c); $('spdCamT').textContent = txt;
    $('mapCam').classList.toggle('show', !!c); $('mapCamT').textContent = txt;
    const near = !!c && c.d < 160;
    $('spdCam').classList.toggle('near', near); $('mapCam').classList.toggle('near', near);
    $('mapLim').classList.toggle('on', !!c || $('mapLim').querySelector('.lim').classList.contains('show'));
    if (!c) return;
    const w = this.warned[c.id] || (this.warned[c.id] = { at: Date.now() });
    if (Date.now() - w.at > 600000) { w.s1 = w.s2 = false; w.at = Date.now(); }        // 10 分钟后再经过同一个，重新提醒
    if (!w.s1) {                                                                       // 第一次：约 500 米前
      w.s1 = true;
      if (CFG.camSound !== false) chime('cam1');
      // 测速照相一定要讲（导航提示就算设成静音也照讲），同时弹大卡片 8 秒
      const say = '前方' + fmtDist(Math.round(c.d / 50) * 50) + '有测速照相' + (c.max ? '，限速' + c.max : '');
      try { NavLog.add('cam', say); } catch (e) {}
      setTimeout(() => sayAdd(say), CFG.camSound !== false ? 700 : 0);   // 排在导航语音后面，不切掉正在念的
      Alert.show({ title: '前方 ' + fmtDist(Math.round(c.d / 50) * 50) + ' 测速照相', sub: (c.max ? '限速 ' + c.max + ' km/h' : '注意车速') + (c.src === 'jpj' ? ' · AwAS' : ''), icon: ICONS.camera, evi: 'camera', kind: 'warn', ms: 8000 });
    } else if (!w.s2 && near) {                                                        // 第二次：快到了
      w.s2 = true;
      if (CFG.camSound !== false) chime('cam2');
    }
  }
};

/* =====================================================================
   Waze 路况（OpenWeb Ninja 的 Waze API，免费每月 50 次，用完就停、不会扣钱）
   · 只在导航时查：开始导航查 1 次（整条路线前面 150 公里）；全程 40 分钟以上的，开到一半再查 1 次
   · 短程（全程不到 10 分钟）不查，省次数
   · 路线上有人报警察：约 1 公里前一定念出来（导航提示静音也念）+ 大卡片；车祸 / 障碍物 / 封路照导航提示方式
   ===================================================================== */
var Waze = {
  list: [], trip: 0, q1: false, q2: false, busy: false, warned: {}, last: '',
  URL: 'https://api.openwebninja.com/waze/alerts',                      // 文件：GET /alerts，data 是事件列表
  on() { return CFG.wazeOn !== false && !!String(CFG.wazeKey || '').trim(); },
  mon() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1); },
  use() { let u = store.get('wzUse', null); if (!u || u.m !== this.mon()) u = { m: this.mon(), n: 0 }; return u; },
  left() { return Math.max(0, (+CFG.wazeCap || 50) - this.use().n); },
  count() { const u = this.use(); u.n++; store.set('wzUse', u); },
  label() { const u = this.use(); return '这个月用了 ' + u.n + ' / ' + (+CFG.wazeCap || 50) + ' 次' + (this.last ? ' · 上次：' + this.last : ''); },
  pre: null,                                                         // 选路线时查的那次：{ at, dest, list }
  sameDest(p) { return p && Nav.dest && Nav.dest.ll && p.dest && haversine(p.dest, Nav.dest.ll) < 300 && Date.now() - p.at < 15 * 60e3; },
  onStart() {
    this.trip++; this.q2 = false; this.warned = {};
    // 选路线时刚查过同一个目的地（15 分钟内）：直接沿用，不再用次数
    if (this.sameDest(this.pre)) { this.q1 = true; this.list = this.pre.list.slice(); } else { this.q1 = false; this.list = []; }
    this.paint();
  },
  /* 选路线阶段：查 1 次，范围包住全部路线（切换路线不用再查）；同一个目的地 15 分钟内不重查 */
  async preview() {
    if (!this.on() || Nav.state !== 'preview' || !Nav.routes || !Nav.routes.length || this.busy || (window.NavTest && NavTest.on)) return;
    if (this.sameDest(this.pre)) { if (this.list !== this.pre.list) { this.list = this.pre.list.slice(); this.paint(); this.badges(); } return; }
    if (Math.max(...Nav.routes.map(r => r.duration || 0)) < 600) return;            // 全程不到 10 分钟：不查
    let s = 90, n = -90, w = 180, e = -180;
    for (const r of Nav.routes) { let d = 0; for (let i = 0; i < r.pts.length; i++) { if (i) d += haversine(r.pts[i - 1], r.pts[i]); if (d > 150000) break; const p = r.pts[i]; s = Math.min(s, p[0]); n = Math.max(n, p[0]); w = Math.min(w, p[1]); e = Math.max(e, p[1]); } }
    if (s > n) return;
    const dest = Nav.dest && Nav.dest.ll ? Nav.dest.ll.slice() : null, trip = this.trip;
    const r = await this.query('preview', false, [s - 0.01, w - 0.01, n + 0.01, e + 0.01]);
    if (!r || r.err || trip !== this.trip) return;
    this.pre = { at: Date.now(), dest, list: this.list.slice() };
    this.badges();
  },
  /* 路线卡上：每条路线经过几个警察 */
  badges() {
    if (!Nav.routes) return;
    const pol = this.list.filter(a => a.type === 'POLICE');
    document.querySelectorAll('[data-wzr]').forEach(el => {
      const r = Nav.routes[+el.dataset.wzr]; if (!r) return;
      const k = pol.filter(a => this.onRoute(Object.assign({}, a), r.pts)).length;
      el.innerHTML = k ? EventIcons.html('police') + ' ' + k : '';
    });
  },
  clear() { this.list = []; this.q1 = this.q2 = false; this.paint(); },
  /* 路线前面（从现在的位置起）最多 150 公里的范围 */
  box() {
    const P = Nav.pts, C = Nav.cum; if (!P || P.length < 2) return null;
    const from = Nav.done || 0; let s = 90, n = -90, w = 180, e = -180;
    for (let i = 0; i < P.length; i++) { if (C[i] < from - 200) continue; if (C[i] > from + 150000) break; s = Math.min(s, P[i][0]); n = Math.max(n, P[i][0]); w = Math.min(w, P[i][1]); e = Math.max(e, P[i][1]); }
    if (s > n) return null;
    return [s - 0.01, w - 0.01, n + 0.01, e + 0.01];
  },
  async query(why, test, bbIn) {
    if (this.busy || !String(CFG.wazeKey || '').trim()) return null;
    if (!this.left()) { this.last = '这个月的次数用完了'; return null; }
    let bb = bbIn || this.box();
    if (!bb && test) { const f = GPSS.fix; if (!f) return { err: '还没有 GPS 位置' }; bb = [f.lat - 0.03, f.lng - 0.03, f.lat + 0.03, f.lng + 0.03]; }
    if (!bb) return null;
    this.busy = true; const trip = this.trip;
    try {
      const qs = 'bottom_left=' + bb[0].toFixed(5) + ',' + bb[1].toFixed(5) + '&top_right=' + bb[2].toFixed(5) + ',' + bb[3].toFixed(5) + '&max_alerts=200';
      // 文件写 Server = api.openwebninja.com/waze，路径 /alerts（max_alerts 最多 200）；找不到（404，不算次数）再试旧的 alerts-and-jams，对的那个记住
      const urls = [String(CFG.wazeUrl || '').trim(), store.get('wzPath', ''), this.URL, 'https://api.openwebninja.com/waze/alerts-and-jams'].filter((u, i, a) => u && a.indexOf(u) === i);
      let r;
      for (const u of urls) {
        r = await xfetch(u + '?' + qs, { ms: 15000, headers: { 'x-api-key': String(CFG.wazeKey).trim(), Accept: 'application/json' } });
        if (r.status !== 404) { store.set('wzPath', u); break; }
      }
      if (r.status !== 404) this.count();
      const why = (() => { try { const e = r.json(); return String(e.message || (e.error && (e.error.message || e.error)) || '').slice(0, 80); } catch (x) { return ''; } })();
      if (r.status === 401 || r.status === 403) { this.last = '密钥不对或还没订阅 Waze 免费方案' + (why ? '（' + why + '）' : ''); return { err: this.last }; }
      if (r.status === 429) { this.last = '次数用完了'; store.set('wzUse', { m: this.mon(), n: +CFG.wazeCap || 50 }); return { err: this.last }; }
      if (r.status === 404) { this.last = '网址不对（' + r.status + '）'; return { err: this.last }; }
      if (!r.ok) { this.last = '出错（' + r.status + (why ? '：' + why : '') + '）'; return { err: this.last }; }
      const j = r.json(), arr = (j.data && (j.data.alerts || (Array.isArray(j.data) ? j.data : null))) || j.alerts || [];
      const now = Date.now();
      const got = arr.map(a => {
        const lat = +(a.latitude != null ? a.latitude : a.location ? a.location.y : a.lat), lng = +(a.longitude != null ? a.longitude : a.location ? a.location.x : a.lng);
        const t = a.publish_datetime_utc ? Date.parse(a.publish_datetime_utc) : a.pubMillis ? +a.pubMillis : null;
        return { id: String(a.alert_id || a.uuid || a.id || (lat.toFixed(5) + ',' + lng.toFixed(5))), ll: [lat, lng], type: String(a.type || '').toUpperCase(), sub: String(a.subtype || '').toUpperCase(), at: t, rel: a.alert_reliability != null ? +a.alert_reliability : a.reliability != null ? +a.reliability : null, street: a.street || '',
          hdg: [a.magvar, a.heading, a.direction, a.bearing].map(x => x != null && x !== '' ? +x : NaN).find(x => isFinite(x)) ?? null };   // 报告的方向（有的话）：用来分对面车道
      }).filter(a => isFinite(a.ll[0]) && isFinite(a.ll[1]) && /POLICE|ACCIDENT|HAZARD|ROAD_CLOSED/.test(a.type) && (!a.at || now - a.at < 3 * 3600e3) && (a.rel == null || a.rel >= 3));
      const pol = got.filter(a => a.type === 'POLICE').length;
      this.last = new Date().toTimeString().slice(0, 5) + ' 找到 ' + got.length + ' 个' + (pol ? '（警察 ' + pol + '）' : '');
      if (trip === this.trip && !test) {
        const keep = this.list.filter(o => !got.some(g => g.id === o.id));
        this.list = keep.concat(got); this.paint();
      }
      return { n: got.length, pol };
    } catch (e) { this.last = navigator.onLine === false ? '没有网络' : '连不上'; return { err: this.last }; }
    finally { this.busy = false; try { if ($('wzInfo')) $('wzInfo').textContent = this.label(); } catch (e) {} }
  },
  KIND: { POLICE: ['police', '警察'], ACCIDENT: ['crash', '车祸'], HAZARD: ['warn', '障碍物'], ROAD_CLOSED: ['noentry', '封路'] },
  name(a) {
    if (a.type === 'HAZARD') { if (/CAR_STOPPED/.test(a.sub)) return '故障车'; if (/OBJECT/.test(a.sub)) return '路上有东西'; if (/POT_HOLE/.test(a.sub)) return '坑洞'; if (/CONSTRUCTION/.test(a.sub)) return '施工'; if (/FLOOD/.test(a.sub)) return '水灾'; }
    return (this.KIND[a.type] || [, '路况'])[1];
  },
  paint() {
    if (!MapView || !MapView.setMarks) return;
    MapView.setMarks('wz', this.list.map(a => ({ ll: a.ll, emoji: a.type === 'POLICE' ? '👮🏻‍♀️' : null, evi: EventIcons.waze(a), icon: ICONS[(this.KIND[a.type] || ['warn'])[0]] || ICONS.warn, label: 'Waze：' + this.name(a), cls: a.type === 'POLICE' ? 'wz-pol' : '' })),
      i => { const a = this.list[i]; if (a) toast('Waze：' + this.name(a) + (a.at ? ' · ' + Math.max(1, Math.round((Date.now() - a.at) / 60000)) + ' 分钟前有人报' : '') + (a.street ? ' · ' + a.street : ''), 3500); });
  },
  onFix(f) {
    const test = !!(window.NavTest && NavTest.on);
    if ((!this.on() && !test) || Nav.state !== 'active' || !Nav.pts) return;
    const dur = Nav.duration || 0;
    if (test) { this.q1 = this.q2 = true; }                            // 测试导航：用假的警察，不用次数
    if (!this.q1 && dur >= 600 && GPSS.fix) { this.q1 = true; setTimeout(() => this.query('start'), 5000); }
    if (this.q1 && !this.q2 && dur >= 2400 && Nav.total && (Nav.done || 0) / Nav.total >= 0.5) { this.q2 = true; this.query('half'); }
    // 和 Waze 一样：按车速提前约 25 秒提醒（市区最少 400 米、高速最多 1.2 公里），快到 150 米再响一声；
    // 警告卡上的距离一路倒数，开过去才消失；对面车道的不报（有方向资料就比方向，没有就要贴着路线 25 米内）
    const v = Math.max(0, (GPSS.fix && GPSS.fix.speed) || 0), lead = Math.max(400, Math.min(1200, v * 25));
    let live = null;
    for (const a of this.list) {
      if (!this.onRoute(a)) continue;
      const d = a.s - (Nav.done || 0), w = this.warned[a.id] || (this.warned[a.id] = {});
      if (a.type === 'POLICE' && w.s1 && d > -30 && d < lead + 200 && (!live || d < live.d)) live = { a, d };
      if (d < 0) continue;
      const nm = this.name(a), ago = a.at ? Math.max(1, Math.round((Date.now() - a.at) / 60000)) : null;
      if (!w.s1 && d <= lead && d > 60) {
        w.s1 = Date.now();
        const dist = fmtDist(Math.max(100, Math.round(d / 50) * 50));
        try { NavLog.add('waze', nm + ' ' + dist); } catch (e) {}
        if (a.type === 'POLICE') { chime('cam1'); setTimeout(() => sayAdd('前方' + dist + '有人报警察'), 700); live = { a, d }; }
        else {
          const m = NavSnd.mode();
          if (m === 'voice') sayAdd('前方' + dist + '有' + nm); else if (m === 'chime') chime('turn');
          toast('Waze：前方 ' + dist + ' ' + nm + (ago ? '（' + ago + ' 分钟前报）' : ''), 5000, 'warn');
        }
      } else if (w.s1 && !w.s2 && d <= 150 && a.type === 'POLICE') { w.s2 = 1; chime('cam2'); }
    }
    if (live) {
      const a = live.a, ago = a.at ? Math.max(1, Math.round((Date.now() - a.at) / 60000)) : null;
      Alert.show({ title: live.d > 15 ? '前方 ' + fmtDist(Math.max(10, Math.round(live.d / 10) * 10)) + ' 有警察' : '警察就在这里', sub: 'Waze 用户报的' + (ago ? ' · ' + ago + ' 分钟前' : ''), emoji: '👮🏻‍♀️', evi: 'police', kind: 'warn', ms: 4000 });
      this.liveId = a.id;
    } else if (this.liveId) { this.liveId = null; Alert.hide(); }
  },
  /* 在不在我的路线上（同方向）：报告有方向就比方向（差 60° 内），没有方向就要贴着路线 25 米内（高速对面车道一般隔 20–40 米） */
  onRoute(a, P) {
    P = P || Nav.pts; if (!P) return false;
    if (a.rFor !== P) { const r = P === Nav.pts ? alongRoute(a.ll) : [0, offLine(a.ll, P)]; a.s = r[0]; a.off = r[1]; a.rFor = P; a.segHdg = null;
      if (a.hdg != null) { let bi = 1, bd = 1e12; for (let i = 1; i < P.length; i++) { const dd = offLine(a.ll, [P[i - 1], P[i]]); if (dd < bd) { bd = dd; bi = i; } } a.segHdg = bearing(P[bi - 1], P[bi]); } }
    if (a.hdg != null && a.segHdg != null) return a.off <= 60 && angDiff(a.hdg, a.segHdg) <= 60;
    return a.off <= 25;
  }
};

/* =====================================================================
   行车记录：导航过程记下来（念了什么、重新规划、收费站、测速、警察、GPS 断掉、换路线、出错），
   回来在 设置 → 地图 → 行车记录 一键分享给我，看记录找问题。只留最近 8 趟，每趟最多 600 条
   ===================================================================== */
var NavLog = {
  trips: store.get('navLog', []), cur: null, saveT: 0,
  begin(dest, km, min, test) {
    this.cur = { at: Date.now(), dest: dest || '', km, min, test: !!test, ev: [] };
    this.trips.unshift(this.cur); if (this.trips.length > 8) this.trips.length = 8;
    this.add('start', '去 ' + (dest || '?') + ' · ' + km + ' 公里 · ' + min + ' 分钟' + (test ? '（测试）' : ''));
  },
  add(k, msg) {
    if (!this.cur) return;
    const f = GPSS.fix, ev = [Date.now() - this.cur.at, k, String(msg || '').slice(0, 160), f ? +f.lat.toFixed(5) : null, f ? +f.lng.toFixed(5) : null, f && f.speed != null ? Math.round(f.speed * 3.6) : null];
    this.cur.ev.push(ev); if (this.cur.ev.length > 600) this.cur.ev.shift();
    clearTimeout(this.saveT); this.saveT = setTimeout(() => this.save(), 2000);
  },
  end(why) { if (!this.cur) return; this.add('end', why || '结束'); this.save(); this.cur = null; },
  save() { store.set('navLog', this.trips); },
  NAMES: { arrive: '到达', start: '开始', end: '结束', say: '语音', reroute: '重新规划', rerr: '规划失败', toll: '收费站', cam: '测速', waze: 'Waze', recheck: '查更快路线', faster: '更快路线', switch: '换路线', dr: 'GPS 断', gps: 'GPS', share: '分享', err: '出错', test: '测试', off: '偏离' },
  text(t) {
    const h = (ms) => { const x = Math.round(ms / 1000); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); };
    return '行车记录 ' + new Date(t.at).toLocaleString('zh-CN') + '\n' + t.dest + ' · ' + t.km + ' 公里 · ' + t.min + ' 分钟' + (t.test ? '（测试）' : '') + '\n'
      + t.ev.map(e => h(e[0]) + ' [' + (this.NAMES[e[1]] || e[1]) + '] ' + e[2] + (e[3] != null ? ' @' + e[3] + ',' + e[4] : '') + (e[5] != null ? ' ' + e[5] + 'km/h' : '')).join('\n');
  },
  open(i) {
    NavSheet.open('navlog', '行车记录');
    if (i == null) {
      $('nsBody').innerHTML = this.trips.length ? this.trips.map((t, k) => '<div class="dep" data-nl="' + k + '"><b>' + esc(t.dest || '?') + (t.test ? '（测试）' : '') + '</b><span>' + new Date(t.at).toLocaleString('zh-CN') + ' · ' + t.ev.length + ' 条</span></div>').join('')
        + '<div class="row" style="margin-top:1.4vh"><button class="pbtn dng" data-nlclr="1">全部清除</button></div>' : '<div class="msg">还没有记录：导航一次就会有</div>';
      return;
    }
    const t = this.trips[i]; if (!t) return;
    $('nsBody').innerHTML = '<div class="row" style="margin-bottom:1.2vh"><button class="pbtn" data-nlshare="' + i + '">分享给我</button><button class="pbtn" data-nlback="1">返回</button></div><pre class="errlog">' + esc(this.text(t)) + '</pre>';
  },
  share(i) {
    const t = this.trips[i]; if (!t) return; const b = BRIDGE(), txt = this.text(t);
    if (b && b.shareText) { try { b.shareText('Bezza Dash 行车记录', txt); return; } catch (e) {} }
    try { navigator.clipboard.writeText(txt); toast('已复制，可以贴给我', 2500); } catch (e) { toast('这里不能分享'); }
  }
};
/* =====================================================================
   到达目的地：结算卡（这趟几公里、多久、平均速度、比预计早 / 晚、油钱、收费站、超速），
   终点标记先留在地图上；收藏 / 附近停车 / 关闭，30 秒没动自动关。车还在开（> 15 km/h）就等停下来再弹
   ===================================================================== */
var Arrive = {
  s: null, r: null, tm: null, wt: null, left: 0,
  begin() {
    const t = Trip.cur || {}, c = Drives.cur;
    this.s = { at: Date.now(), d0: t.dist || 0, eta: Date.now() + (Nav.duration || 0) * 1000, plan: Nav.total || 0, tolls: [], drv: c ? c.id : null, sp0: c && c.speeding ? c.speeding.length : 0 };
  },
  toll(name, p) { if (this.s && Nav.state === 'active') this.s.tolls.push({ name, p: p != null && isFinite(p) ? +p : null }); },
  done(dest, side) {
    const s = this.s; this.s = null; if (!s || !dest) return;
    const now = Date.now(), t = Trip.cur || {}, c = Drives.cur;
    let dist = (t.dist || 0) - s.d0; if (!(dist > 50)) dist = s.plan;                 // 行程表中途归零了：用路线长度
    const min = (now - s.at) / 60000;
    const spd = c && c.speeding ? (c.id === s.drv ? c.speeding.length - s.sp0 : c.speeding.length) : 0;
    let cost = null; try { cost = FuelPrice.cost(dist); } catch (e) {} if (!isFinite(cost)) cost = null;
    const tollRM = s.tolls.reduce((a, x) => a + (x.p || 0), 0);
    const r = this.r = { name: dest.name, sub: dest.sub || '', ll: dest.ll, side, at: now, km: dist / 1000, min, avg: min > 0.5 ? dist / 1000 / (min / 60) : null,
      late: s.eta > s.at + 60000 ? Math.round((now - s.eta) / 60000) : null, L: dist / 1000 / 100 * (+CFG.fuelCons || 5.5), cost,
      tolls: s.tolls.length, tollRM, tollUnk: s.tolls.some(x => x.p == null), spd: Math.max(0, spd) };
    try { NavLog.add('arrive', r.km.toFixed(1) + ' 公里 · ' + Math.round(min) + ' 分钟' + (r.avg ? ' · 平均 ' + Math.round(r.avg) + ' km/h' : '') + (r.late != null ? ' · ' + this.lateTxt(r.late) : '') + (cost != null ? ' · 油钱约 RM ' + cost.toFixed(2) : '') + (r.tolls ? ' · 收费站 ' + r.tolls + ' 个 RM ' + tollRM.toFixed(2) : '') + ' · 超速 ' + r.spd + ' 次'); } catch (e) {}
    try { Places.bump(dest, 2); } catch (e) {}
    if (window.NavTest && NavTest.on) { this.r = null; return; }                       // 测试导航有自己的结果
    this.when(r);
  },
  lateTxt(m) { return m <= -1 ? '比预计早 ' + (-m) + ' 分钟' : m >= 1 ? '比预计晚 ' + m + ' 分钟' : '和预计一样'; },
  /* 导航结束会把终点拿掉：结算卡开着时放回去 */
  pin() { if (this.r && $('doneCard').classList.contains('show')) MapView.setDest(this.r.ll); },
  when(r) {
    clearInterval(this.wt); let k = 0;
    const go = () => { clearInterval(this.wt); if (this.r === r) { this.show(r); this.pin(); } };
    if (!((DriveLock.v || 0) > 15)) { go(); return; }
    this.wt = setInterval(() => { if (this.r !== r || ++k > 90) { clearInterval(this.wt); return; } if (!((DriveLock.v || 0) > 15)) go(); }, 2000);
  },
  show(r) {
    const tile = (v, u, l) => '<div><b>' + v + (u ? '<small>' + u + '</small>' : '') + '</b><span>' + l + '</span></div>';
    const m = Math.round(r.min), dur = m >= 60 ? Math.floor(m / 60) + ':' + pad2(m % 60) : String(m);
    $('arrName').textContent = r.name;
    $('arrSub').textContent = [r.side ? '在路的' + (r.side === 'L' ? '左边' : '右边') : '', r.sub].filter(Boolean).join(' · ');
    $('arrGrid').innerHTML = tile(r.km.toFixed(1), '公里', '这趟') + tile(dur, m >= 60 ? '' : '分钟', '用时') + tile(r.avg ? Math.round(r.avg) : '--', 'km/h', '平均') + tile(fmtClock(new Date(r.at)), '', '到达');
    const li = (ic, t, cls) => '<div class="' + (cls || '') + '"><i>' + ic + '</i>' + t + '</div>';
    let h = '';
    if (r.late != null) h += li('⏱', this.lateTxt(r.late), r.late <= -1 ? 'good' : r.late >= 3 ? 'bad' : '');
    h += li('⛽', '大概用油 ' + r.L.toFixed(1) + ' 升' + (r.cost != null ? ' · 约 RM ' + r.cost.toFixed(2) : ''));
    if (r.tolls) h += li('🛣', '经过收费站 ' + r.tolls + ' 个' + (r.tollRM > 0 ? ' · RM ' + r.tollRM.toFixed(2) + (r.tollUnk ? ' 起' : '') : r.tollUnk ? ' · 价格不明' : ''));
    h += r.spd ? li('⚠️', '超速 ' + r.spd + ' 次', 'bad') : li('👍', '这趟没有超速', 'good');
    $('arrLines').innerHTML = h;
    $('arrFav').classList.toggle('on', Places.isFav(r)); $('arrFav').textContent = Places.isFav(r) ? '⭐ 已收藏' : '☆ 收藏这里';
    $('doneCard').classList.add('show');
    this.left = 30; this.tick(); clearInterval(this.tm); this.tm = setInterval(() => this.tick(), 1000);
  },
  tick() { if (--this.left < 0) { this.close(); return; } $('arrN').textContent = this.left + 1; },
  hold() { clearInterval(this.tm); this.tm = null; $('arrN').textContent = ''; },     // 碰了卡片：不自动关
  close() {
    clearInterval(this.tm); clearInterval(this.wt); this.tm = null;
    const was = $('doneCard').classList.contains('show'); $('doneCard').classList.remove('show'); this.r = null;
    if (was && Nav.state === 'idle') MapView.setDest(null);
  }
};
$('arrClose').addEventListener('click', () => Arrive.close());
$('doneCard').addEventListener('pointerdown', e => { if (!e.target.closest('#arrClose')) Arrive.hold(); });
$('arrFav').addEventListener('click', () => { const r = Arrive.r; if (!r) return; Places.toggleFav(r); const on = Places.isFav(r); $('arrFav').classList.toggle('on', on); $('arrFav').textContent = on ? '⭐ 已收藏' : '☆ 收藏这里'; });
$('arrPark').addEventListener('click', () => { Arrive.close(); Pages.go('map'); setTimeout(() => { try { if (Nearby.cat !== 'parking') Nearby.open('parking'); } catch (e) {} }, 300); });

document.addEventListener('click', e => {
  const a = e.target.closest('[data-nl]'); if (a) { NavLog.open(+a.dataset.nl); return; }
  const sh = e.target.closest('[data-nlshare]'); if (sh) { NavLog.share(+sh.dataset.nlshare); return; }
  if (e.target.closest('[data-nlback]')) { NavLog.open(); return; }
  if (e.target.closest('[data-nlclr]')) { NavLog.trips = []; NavLog.cur = null; NavLog.save(); NavLog.open(); toast('行车记录已清除', 1800); }
});

/* =====================================================================
   导航进阶：途中找更快的路、实时到达时间、几点出发最好、分享到达时间
   ===================================================================== */
var NavPlus = {
  live: null, lastQ: 0, busy: false, asked: 0,
  reset() { this.live = null; this.lastQ = Date.now(); this.busy = false; },
  /* 到达还要多久（秒）：3 分钟一次的实时路况结果（按剩下的路程比例），没有就用原来的路线时间比例 */
  eta(remain) {
    const L = this.live;
    if (L && Nav.pts === L.pts && Date.now() - L.at < 10 * 60e3 && L.remain > 0) return L.secs * remain / L.remain;
    return (Nav.duration || 0) * (remain / (Nav.total || 1));
  },
  /* 路线 a 是不是走同一条路（抽 12 个点，九成以上离现在的路线 40 米内） */
  same(rt) {
    const P = Nav.pts, from = Nav.progress || 0, rest = P.slice(Math.max(0, from - 2));
    let ok = 0, n = 0; for (let i = 0; i < rt.pts.length; i += Math.max(1, Math.floor(rt.pts.length / 12))) { n++; if (offLine(rt.pts[i], rest) < 40) ok++; }
    return n && ok / n >= 0.9;
  },
  /* 每 3 分钟：从现在的位置重新算一次（有 TomTom 才有实时路况），同一条路 → 更新到达时间；别的路快 3 分钟以上 → 问你换不换 */
  tick(remain) {
    if (Nav.state !== 'active' || !Nav.pts || this.busy || !(TT.on() || (window.NavTest && NavTest.on)) || Nav.via || Nav.rerouteFail) return;
    if (Date.now() - this.lastQ < 180000 || remain < 2500 || !GPSS.fix || GPSS.fix.dr) return;
    this.lastQ = Date.now(); this.busy = true;
    const f = GPSS.fix, pts = Nav.pts, dest = Nav.dest;
    Routing.plan([f.lat, f.lng], dest.ll, { avoidToll: !!CFG.avoidToll }).then(list => {
      if (Nav.state !== 'active' || Nav.pts !== pts || !list.length) return;
      const remainNow = Math.max(1, (Nav.total || 0) - (Nav.done || 0));
      const cur = list.find(r => !r._alt && this.same(r));
      if (cur) this.live = { pts, at: Date.now(), secs: cur.duration, remain: remainNow };
      const curSecs = cur ? cur.duration : this.eta(remainNow);
      const best = list.filter(r => r !== cur).sort((a, b) => a.duration - b.duration)[0];
      try { NavLog.add('recheck', '现在这条 ' + Math.round(curSecs / 60) + ' 分钟' + (best ? '，别的路 ' + Math.round(best.duration / 60) + ' 分钟' : '')); } catch (e) {}
      if (!best || curSecs - best.duration < 180 || best.duration > curSecs * 0.92 || Date.now() - this.asked < 5 * 60e3) return;
      this.asked = Date.now();
      const save = Math.round((curSecs - best.duration) / 60);
      try { NavLog.add('faster', '问换不换：省 ' + save + ' 分钟'); } catch (e) {}
      Nav.say('找到一条更快的路线，可以省' + save + '分钟');
      Ask.show('有更快的路线：省 ' + save + ' 分钟', '经 ' + ((best.tollRoads || [])[0] || '其他路') + ' · ' + fmtDur(best.duration) + (best.toll ? ' · 有收费' : ''), [
        { t: '不换', row: true, auto: 10000 },
        { t: '换过去', pri: true, row: true, run: () => { if (Nav.state !== 'active') return; Nav.setRoute(best); MapView.setRoutes([Nav.pts], 0); this.live = null; Nav.say('已换到更快的路线'); try { NavLog.add('switch', '换到更快的路线，省 ' + save + ' 分钟'); } catch (e) {} } }]);
    }).catch(() => {}).finally(() => { this.busy = false; });
  },
  /* 几点出发最好：现在、15 分钟、30 分钟、1 小时、2 小时后出发各要多久（TomTom 按历史路况预测） */
  async depart() {
    if (!Nav.dest || !Nav.routes || !Nav.routes.length) return;
    if (!TT.on()) { toast('要先在设置填 TomTom 密钥（预测路况用）', 3000); return; }
    const f = GPSS.fix, from = f ? [f.lat, f.lng] : Nav.routes[0].pts[0], to = Nav.dest.ll;
    NavSheet.open('depart', '几点出发最好'); $('nsBody').innerHTML = '<div class="msg ld">正在算…</div>';
    const iso = d => { const z = -d.getTimezoneOffset(), p = n => String(Math.floor(Math.abs(n))).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':00' + (z >= 0 ? '+' : '-') + p(z / 60) + ':' + p(z % 60); };
    const offs = [0, 15, 30, 60, 120], rows = [];
    for (const m of offs) {
      const t = new Date(Date.now() + m * 60000);
      try { const r = (await Routing.tomtom(from, to, { avoidToll: !!CFG.avoidToll, departAt: m ? iso(t) : null }))[0]; if (r) rows.push({ m, t, secs: r.duration }); } catch (e) {}
    }
    if (!rows.length) { $('nsBody').innerHTML = '<div class="msg">算不出来（网络或 TomTom 密钥问题）</div>'; return; }
    const best = Math.min(...rows.map(r => r.secs));
    $('nsBody').innerHTML = rows.map(r => '<div class="dep' + (r.secs === best ? ' best' : '') + '"><b>' + (r.m ? r.m < 60 ? r.m + ' 分钟后' : r.m / 60 + ' 小时后' : '现在') + ' · ' + fmtClock(r.t) + ' 出发</b><span>' + fmtDur(r.secs) + ' · ' + fmtClock(new Date(r.t.getTime() + r.secs * 1000)) + ' 到' + (r.secs === best ? ' · 最快' : '') + '</span></div>').join('')
      + '<div class="kbs">按 TomTom 的历史路况预测，实际以出发时为准</div>';
  },
  /* 分享到达时间：WhatsApp 小窗口打开，内容写好，你按发送 */
  share() {
    if (Nav.state !== 'active' || !Nav.dest) { toast('导航中才能分享到达时间'); return; }
    const t = $('etaT').textContent, left = String($('etaS').textContent).split('·')[0].trim();
    const msg = '我在路上，预计 ' + t + ' 到 ' + (Nav.dest.name || '目的地') + '（还有 ' + left + '）。\n位置：https://maps.google.com/?q=' + Nav.dest.ll[0].toFixed(5) + ',' + Nav.dest.ll[1].toFixed(5);
    const num = String(CFG.shareTo || '').replace(/[^\d,]/g, '').split(',').filter(Boolean)[0] || '';
    const url = 'https://wa.me/' + num + '?text=' + encodeURIComponent(msg);
    const b = BRIDGE();
    if (b && b.openUrlPopup) { try { b.openUrlPopup(url, 'com.whatsapp'); toast(num ? '已打开 WhatsApp 小窗，按发送就好' : '选要发给谁，再按发送', 3000); } catch (e) {} }
    else window.open(url, '_blank');
    try { NavLog.add('share', '分享到达时间 ' + t); } catch (e) {}
  }
};
$('rpDepart').addEventListener('click', () => NavPlus.depart());

/* =====================================================================
   测试导航（设置 → 地图）：在你现在的位置旁边生成一条模拟路线，车自己开一趟，所有导航功能都会碰到：
   高速提前提醒、车道、限速、塞车段、收费站弹窗、测速照相、Waze 警察、更快路线卡片、开错路重新规划、
   隧道（GPS 断掉）、环岛第几出口、目的地在左边、到达。跑完弹出测试结果；全程不上网、不用 Waze 次数
   ===================================================================== */
var NavTest = {
  on: false, cams: [], orig: null, phase: '', marks: {}, watch: 0,
  build(o) {
    const pts = [], add = (a, b) => { const n = Math.max(2, Math.round(haversine(a, b) / 20)); for (let i = pts.length ? 1 : 0; i <= n; i++) pts.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); };
    const A = o, B = destPoint(A, 90, 3000), C = destPoint(B, 0, 1200), D = destPoint(C, 90, 900);
    add(A, B); add(B, C); add(C, D);
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]));
    const idx = m => { let i = 0; while (i < cum.length - 1 && cum[i] < m) i++; return i; }, at = m => pts[idx(m)];
    const steps = [
      { at: 0, maneuver: { type: 'depart' }, name: 'Lebuhraya Ujian (E99)', sign: '' },
      { at: cum[idx(3000)], maneuver: { type: 'off ramp', modifier: 'slight right' }, name: 'Jalan Ujian', sign: '出口 1201 → Petaling Jaya' },
      { at: cum[idx(4200)], maneuver: { type: 'roundabout', modifier: 'right', exit: 2 }, name: 'Jalan Bulatan', sign: '' },
      { at: cum[cum.length - 1], maneuver: { type: 'arrive' }, name: '', sign: '' }];
    const rt = { pts, distance: cum[cum.length - 1], duration: 420, delay: 120, steps, toll: true, tollRoads: ['E99'], tollSegs: [], tollEst: null, src: 'test', destSide: 'L',
      limits: [{ a: 0, b: idx(3000), kmh: 90 }, { a: idx(3000), b: pts.length - 1, kmh: 50 }],
      lanes: [{ a: idx(2700), b: idx(3000), lanes: [{ dirs: ['STRAIGHT'] }, { dirs: ['STRAIGHT'] }, { dirs: ['SLIGHT_RIGHT'], follow: 'SLIGHT_RIGHT' }] }],
      jams: [{ a: idx(1700), b: idx(2100), mag: 2, delay: 60 }] };
    rt.tollEst = { rm: 2.5, n: 1, unknown: 0, plazas: ['Plaza Tol Ujian'] };
    return { rt, at, cum, pts, steps };
  },
  /* 从 from 接回原路线（原路线 s 米处），后面照原路线走 */
  rejoin(from, s) {
    const T = this.T, k = T.cum.findIndex(c => c >= s); if (k < 0) return null;
    const pts = [], n = Math.max(2, Math.round(haversine(from, T.pts[k]) / 20));
    for (let i = 0; i <= n; i++) pts.push([from[0] + (T.pts[k][0] - from[0]) * i / n, from[1] + (T.pts[k][1] - from[1]) * i / n]);
    const head = (n) * 0 + haversine(from, T.pts[k]);
    T.pts.slice(k + 1).forEach(p => pts.push(p));
    const steps = [{ at: 0, maneuver: { type: 'depart' }, name: '回到路线', sign: '' }].concat(T.steps.filter(x => x.at > s).map(x => Object.assign({}, x, { at: x.at - s + head })));
    const dist = head + (T.cum[T.cum.length - 1] - s);
    return { pts, distance: dist, duration: dist / 10, delay: 0, steps, toll: false, tollRoads: [], tollSegs: [], src: 'test', destSide: 'L', limits: [], lanes: [], jams: [] };
  },
  start() {
    if (Nav.state === 'active') { toast('先结束现在的导航再测试'); return; }
    const f = GPSS.fix, o = f ? [f.lat, f.lng] : [3.1390, 101.6869];
    const T = this.T = this.build(o);
    this.on = true; this.phase = 'run'; this.marks = {}; this.zMax = 0;
    this.orig = { plan: Routing.plan, demo: CFG.demo };
    Routing.plan = async (from) => {
      if (this.phase === 'faster') {                                   // 「更快路线」测试：同一条路慢一点 + 一条快 5 分钟的
        const rest = Nav.pts.slice(Math.max(0, Nav.progress)), dist = Math.max(1, Nav.total - Nav.done);
        const mk = (dur, alt) => ({ pts: rest, distance: dist, duration: dur, delay: 0, steps: [], toll: false, tollRoads: ['Jalan Pintas'], tollSegs: [], src: 'test', _alt: alt });
        return [mk(dist / 6, false), mk(dist / 6 - 300, true)];
      }
      return [this.rejoin(from, Math.min(T.cum[T.cum.length - 1] - 200, (this.offAt || 3500) + 350))];
    };
    this.cams = [{ id: 'test-cam', ll: T.at(2000), max: 90, src: 'mine' }];
    Tolls.near = Tolls.near.filter(b => b.osm !== 'test').concat([{ ll: T.at(1000), name: 'Plaza Tol Ujian', osm: 'test' }]);
    delete Toll.chk['osm:' + Toll.norm('Plaza Tol Ujian')]; TollCheck.seen = {};
    Nav.dest = { name: '测试目的地', ll: T.pts[T.pts.length - 1] }; Nav.routes = [T.rt];
    // 假的 Waze 警察：选路线时就放进去（路线卡上会显示 👮🏻‍♀️ 1），开始导航沿用
    Waze.list = [{ id: 'test-pol', ll: T.at(2600), type: 'POLICE', sub: '', at: Date.now() - 300000, rel: 8, street: 'Lebuhraya Ujian' }];
    Waze.pre = { at: Date.now(), dest: Nav.dest.ll.slice(), list: Waze.list.slice() }; Waze.paint();
    Nav.state = 'preview'; Nav.setState('preview'); Pages.go('map'); Nav.choose(0); $('rpName').textContent = '测试目的地';
    toast('测试导航：3 秒后自动开始，车会自己开（约 3 分钟）', 3000);
    setTimeout(() => {
      if (!this.on) return;
      Nav.start();
      GPS.drive(true); if (GPS.mult() === 1) GPS.driveMult();            // 2 倍速
      NavLog.add('test', '开始测试导航');
      clearInterval(this.watch); this.watch = setInterval(() => this.step(), 1000);
    }, 3000);
  },
  step() {
    if (!this.on) return;
    if (Nav.state !== 'active') { this.finish(); return; }
    const d = Nav.done || 0, M = this.marks;
    if ($('turnLanes').classList.contains('show')) M.lanes = 1;
    if (Nav.routeLimit) M.limit = 1;
    if (Nav.jams && Nav.jams.length) M.jam = 1;
    try { if (MapView.map) this.zMax = Math.max(this.zMax, MapView.map.getZoom()); } catch (e) {}
    if (this.phase === 'run' && d > 1300 && !M.fasterAsked) { M.fasterAsked = 1; this.phase = 'faster'; NavPlus.lastQ = 0; NavPlus.asked = 0; setTimeout(() => { if (this.phase === 'faster') this.phase = 'run'; }, 4000); }
    if (!M.wrong && Nav.pts === this.T.pts && d > 3450) { M.wrong = 1; this.offAt = d; GPS.wrongTurn(); }
    if (M.wrong && !M.tunnel && Nav.pts !== this.T.pts) { M.tunnel = 1; setTimeout(() => { if (this.on) { GPS.tunnel(9000); NavLog.add('test', '模拟进隧道 9 秒'); } }, 4000); }
  },
  finish() {
    clearInterval(this.watch); if (!this.on) return; this.on = false; this.phase = '';
    Routing.plan = this.orig.plan; Tolls.near = Tolls.near.filter(b => b.osm !== 'test'); Waze.list = []; Waze.pre = null; Waze.paint(); this.cams = [];
    const ev = (NavLog.trips[0] && NavLog.trips[0].test ? NavLog.trips[0].ev : []), has = (k, re) => ev.some(e => e[1] === k && (!re || re.test(e[2])));
    const R = [
      ['开始导航语音', has('say', /开始导航/)],
      ['高速提前提醒（2 公里 / 1 公里 / 500 米）', has('say', /前方\s*[12][\d.]*\s*公里/) && has('say', /米后/)],
      ['车道指示', !!this.marks.lanes], ['限速显示', !!this.marks.limit], ['塞车路段', !!this.marks.jam],
      ['收费站弹窗', has('toll')], ['测速照相提醒', has('cam')], ['Waze 警察提醒', has('waze', /警察/)],
      ['途中更快路线卡片', has('faster')], ['开错路 → 重新规划', has('off') && has('reroute')],
      ['隧道（GPS 断掉）继续走', has('dr')], ['环岛说第几个出口', has('say', /第\s*2\s*个出口/)],
      ['目的地在左边', has('say', /在左边/)], ['到达', has('say', /已到达/)],
      ['快到路口地图放大', this.zMax >= 18 ? true : MapView.map ? false : null]];
    NavSheet.open('navtest', '测试结果');
    $('nsBody').innerHTML = R.map(r => '<div class="dep"><b>' + (r[1] === null ? '— ' : r[1] ? '✓ ' : '✗ ') + r[0] + '</b>' + (r[1] === null ? '<span>旧地图不测</span>' : '') + '</div>').join('')
      + '<div class="kbs">打 ✗ 的把「行车记录」分享给我：设置 → 地图 → 行车记录 → 最上面那趟（测试）</div>';
  }
};

/* =====================================================================
   雨云雷达（RainViewer 免费数据，不用注册）：地图右边雨云按钮开关；右下角时间条可以拖、可以播放
   · 过去 1 小时 + 未来约 30 分钟预测（有提供才有）；5 分钟更新一次
   ===================================================================== */
const Radar = {
  on: false, frames: [], idx: 0, nowIdx: 0, host: '', at: 0, playT: null, refT: null,
  async load(force) {
    if (!force && this.frames.length && Date.now() - this.at < 300000) return;
    const j = await TT.get('https://api.rainviewer.com/public/weather-maps.json', 9000);
    const past = (j.radar && j.radar.past) || [], fc = (j.radar && j.radar.nowcast) || [];
    this.host = j.host || 'https://tilecache.rainviewer.com';
    this.frames = past.map(f => ({ t: f.time, path: f.path, fc: false })).concat(fc.map(f => ({ t: f.time, path: f.path, fc: true })));
    this.nowIdx = Math.max(0, past.length - 1); this.at = Date.now();
    $('rdSlider').max = Math.max(0, this.frames.length - 1);
  },
  url(f) { return this.host + f.path + '/256/{z}/{x}/{y}/4/1_1.png'; },     // 4 = 绿→黄→红 配色；1_1 = 平滑 + 显示雪
  async toggle(force) {
    if (!MapView.setRadar) { toast('雨云只在 3D 地图里有'); return; }
    const want = force != null ? force : !this.on;
    if (want === this.on) return;
    this.on = want; $('radarBtn').classList.toggle('act', want); document.body.classList.toggle('radar', want);
    if (!want) { this.stop(); clearInterval(this.refT); MapView.setRadar(null); return; }
    $('rdTime').textContent = '载入中…';
    try {
      await this.load();
      if (!this.frames.length) throw new Error('empty');
      this.show(this.nowIdx);
      clearInterval(this.refT); this.refT = setInterval(async () => { if (!this.on || this.playT) return; try { await this.load(true); this.show(this.nowIdx); } catch (e) {} }, 300000);
      if (Pages.cur === 'home' && Split.get() < 0.1) Split.set(Split.MAX);
      MapView.follow(false); setTimeout(() => { const v = MapView.view; if (v && v.z > 11) MapView.map && MapView.map.easeTo({ zoom: 10.5, duration: 600 }); }, 400);   // 拉远一点，看得到周围的雨
    } catch (e) { toast('雨云数据载入失败' + (navigator.onLine === false ? '：没有网络' : '，稍后再试')); this.toggle(false); }
  },
  show(i) {
    if (!this.frames.length) return;
    this.idx = clamp(i, 0, this.frames.length - 1);
    const f = this.frames[this.idx]; MapView.setRadar(this.url(f));
    $('rdSlider').value = this.idx;
    const d = Math.round((f.t * 1000 - Date.now()) / 60000);
    $('rdTime').textContent = this.idx === this.nowIdx ? '现在 ' + fmtClock(new Date(f.t * 1000)) : (f.fc ? '+' + Math.max(0, d) + ' 分 预测' : fmtClock(new Date(f.t * 1000)));
  },
  play() {
    if (this.playT) { this.stop(); return; }
    $('rdPlay').firstElementChild.innerHTML = ICONS.pause;
    let i = 0; this.show(0);
    this.playT = setInterval(() => { i++; if (i >= this.frames.length) { this.stop(); this.show(this.nowIdx); return; } this.show(i); }, 650);
  },
  stop() { clearInterval(this.playT); this.playT = null; $('rdPlay').firstElementChild.innerHTML = ICONS.play2; }
};
$('radarBtn').addEventListener('click', () => Radar.toggle());
$('rdPlay').addEventListener('click', () => Radar.play());
$('rdSlider').addEventListener('input', e => { Radar.stop(); Radar.show(+e.target.value); });
if (!window.makeGLMap || CFG.mapEngine === 'classic') $('radarBtn').style.display = 'none';

/* =====================================================================
   语音指令：点麦克风 → 安卓语音识别（免费）→ 听懂就执行
   「导航去 X」「回家」「去公司」「附近油站」「取消导航」「下一首」「暂停」「音量大一点」「打开雨云」「锁车」(会先确认)
   ===================================================================== */
/* ---------- AI 顶部光效：听你说话（蓝色呼吸）/ 思考中（颜色在顶边左右摆动，时快时慢）/ 回答中（轻轻跳动） ----------
   AIGlow.set('listen' | 'think' | 'speak' | '', 最长毫秒)：最长时间一到自动关掉，不会一直亮着 */
var AIGlow = {
  st: '', el: null, blob: null, hopT: 0, killT: 0,
  COLORS: ['#4a6bff', '#8a5cff', '#ff5fa8', '#35d0ff'],
  EASES: ['cubic-bezier(.2,.8,.2,1)', 'cubic-bezier(.65,0,.35,1)', 'cubic-bezier(.4,0,.2,1)', 'cubic-bezier(.1,.9,.3,1)', 'ease-in-out'],
  CSS: '#aiGlow{position:fixed;left:0;right:0;top:0;height:120px;z-index:99990;pointer-events:none;opacity:0;transition:opacity .45s ease}'
    + '#aiGlow.listen,#aiGlow.think,#aiGlow.speak{opacity:1}'
    + '#aiGlow i,#aiGlow b{position:absolute;top:0;pointer-events:none}'
    + '#aiGlow i{left:0;right:0;height:72px;background:linear-gradient(90deg,#2f6bff,#8a5cff,#ff5fa8,#35d0ff,#2f6bff) 0 0/100vw 100% repeat-x;-webkit-mask-image:linear-gradient(#000,transparent);mask-image:linear-gradient(#000,transparent);transition:height .6s ease}'
    + '#aiGlow.listen i{background:linear-gradient(90deg,#2f6bff,#35d0ff,#2f6bff);animation:agBr 2.2s ease-in-out infinite}'
    + '#aiGlow.speak i{background:linear-gradient(90deg,#35d0ff,#8a5cff,#35d0ff);animation:agBr 1s ease-in-out infinite}'
    + '#aiGlow.think i{height:14px;animation:agDrift 7s linear infinite}'
    + '#aiGlow b{left:0;width:36%;height:110px;opacity:0;background:#6b7cff;transform-origin:50% 0;will-change:transform;transition:opacity .4s;-webkit-mask-image:radial-gradient(ellipse 50% 100% at 50% 0,#000 0,rgba(0,0,0,.55) 45%,transparent 76%);mask-image:radial-gradient(ellipse 50% 100% at 50% 0,#000 0,rgba(0,0,0,.55) 45%,transparent 76%)}'
    + '#aiGlow.think b{opacity:1}'
    + '@keyframes agBr{0%,100%{opacity:.4}50%{opacity:1}}'
    + '@keyframes agDrift{to{background-position:-100vw 0}}',
  init() {
    if (this.el) return;
    const css = document.createElement('style'); css.textContent = this.CSS; document.head.appendChild(css);
    const el = document.createElement('div'); el.id = 'aiGlow'; el.innerHTML = '<i></i><b></b>'; document.body.appendChild(el);
    this.el = el; this.blob = el.querySelector('b');
  },
  set(st, maxMs) {
    if (typeof CFG !== 'undefined' && CFG.aiGlow === false) st = '';
    this.init();
    clearTimeout(this.killT);
    if (st === this.st) { if (st && maxMs) this.killT = setTimeout(() => this.set(''), maxMs); return; }
    this.st = st;
    clearTimeout(this.hopT);
    this.el.className = st || '';
    if (st) this.killT = setTimeout(() => this.set(''), maxMs || 30000);
    if (st === 'think') {                          // 一开始就落在顶边随便哪里，不是每次都从左边出来
      this.blob.style.transition = 'none';
      this.blob.style.transform = 'translateX(' + Math.round(Math.random() * this.el.offsetWidth * 0.8) + 'px) scale(1,1)';
      void this.blob.offsetWidth;
      this.hop();
    }
  },
  /* 摆动：每一次的目标位置、快慢、缓急、宽窄、厚薄、颜色都是随机的；有时没到就改主意，有时到了停一小会儿——所以没有规律 */
  hop() {
    if (this.st !== 'think') return;
    const W = this.el.offsetWidth || window.innerWidth, r = Math.random, bw = W * 0.36;
    const cx = (r() * 1.1 - 0.05) * W;
    const sx = 0.7 + r() * 0.7, sy = 0.65 + r() * 0.5;
    const k = r(), dur = k < 0.22 ? 260 + r() * 220 : k < 0.82 ? 600 + r() * 900 : 1700 + r() * 1700;
    this.blob.style.transition = 'transform ' + Math.round(dur) + 'ms ' + this.EASES[Math.floor(r() * this.EASES.length)] + ',background-color 1100ms linear,opacity .4s';
    this.blob.style.backgroundColor = this.COLORS[Math.floor(r() * this.COLORS.length)];
    this.blob.style.transform = 'translateX(' + Math.round(cx - bw / 2) + 'px) scale(' + sx.toFixed(2) + ',' + sy.toFixed(2) + ')';
    this.hopT = setTimeout(() => this.hop(), r() < 0.3 ? dur * (0.4 + r() * 0.4) : dur + (r() < 0.25 ? 150 + r() * 600 : 0));
  },
  speakDone() { if (this.st === 'speak') this.set(''); }
};

/* =====================================================================
   车里常说的话（voice-phrases.js，一千多条）：你说的话先跟词库比对 ——
   一模一样 → 直接用；带歌名 / 地点 / app 名的说法（「来点周杰伦的歌」「载我去 KLCC」）→ 抓出名字；
   听错一两个字也认得（相似度 82% 以上）。对上了就换成标准指令执行，不用问 AI；交给 AI 时也挑最像的几条给它当例子
   ===================================================================== */
var Phrases = {
  exact: null, tpl: null, flat: null,
  norm(x) { return String(x || '').toLowerCase().replace(/[，。！？、,.!?；;：:\s'"“”‘’（）()]/g, ''); },
  grams(s) { const g = new Set(); if (s.length < 2) g.add(s); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; },
  /* 编辑距离（超过 max 就提早停） */
  lev(a, b, max) {
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let lo = i;
      for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < lo) lo = cur[j]; }
      if (lo > max) return 99; prev = cur;
    }
    return prev[b.length];
  },
  sim(a, b) { let n = 0; a.forEach(x => { if (b.has(x)) n++; }); return 2 * n / ((a.size + b.size) || 1); },
  init() {
    if (this.exact && (this.n || !window.VOICE_PHRASES)) return;     // 说法库是晚一点才载入的（defer）：还没到就先用空的，到了再建一次
    this.n = (window.VOICE_PHRASES || []).length;
    this.exact = new Map(); this.tpl = []; this.flat = [];
    const esc = c => c.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
    for (const [p, c] of (window.VOICE_PHRASES || [])) {
      const m = p.match(/\{([span])\}/);
      if (m) {
        const [pre, post] = p.split(m[0]), lit = s => [...s].filter(ch => !/\s/.test(ch)).map(esc).join('\\s*');
        this.tpl.push({ re: new RegExp('^\\s*' + lit(pre) + '\\s*(.+?)\\s*' + lit(post) + '\\s*$', 'i'), c, slot: m[1], len: p.length });
      } else { const k = this.norm(p); if (!this.exact.has(k)) this.exact.set(k, c); this.flat.push([k, c, this.grams(k), p]); }
    }
    this.tpl.sort((a, b) => b.len - a.len);                         // 字多的模板先比（比较具体）
  },
  /* 找对应的标准指令；对不上回 null */
  match(raw) {
    this.init();
    const t = this.norm(raw); if (!t) return null;
    if (this.exact.has(t)) return this.exact.get(t);
    const lite = String(raw).replace(/[，。！？、,.!?；;：:"“”‘’]/g, ' ').replace(/\s+/g, ' ').trim();   // 保留大小写（KLCC、Mid Valley 搜得准）
    for (const T of this.tpl) {
      const m = lite.match(T.re); if (!m) continue;
      let v = m[1].trim().replace(/^(一下|一首|首|点)\s*/, '').replace(/\s*(的歌|歌曲|这首|那首|吧|好吗|一下)$/, '').trim();
      if (!v || (T.slot !== 'n' && this.norm(v).length < 2) || (T.slot === 'n' && !/^\d{1,3}$/.test(v))) continue;
      if (this.exact.has(this.norm(v))) continue;                    // 抓出来的「名字」其实是另一句指令：不算
      return T.c.replace(/\{[span]\}/, v);
    }
    if (t.length >= 4) {                                             // 听错字：差几个字（5 个字以内差 1 个、10 个字差 2 个）也算
      const allow = t.length >= 10 ? 2 : t.length >= 5 ? 1 : 0; let best = null, bd = 99;
      if (allow) for (const f of this.flat) { if (Math.abs(f[0].length - t.length) > allow || f[0].length < 4) continue; const d = this.lev(t, f[0], allow); if (d < bd) { bd = d; best = f; } }
      if (best && bd <= allow) return best[1];
    }
    return null;
  },
  /* 给 AI 的例子：和这句话最像的 n 条 */
  examples(q, n) {
    this.init();
    const g = this.grams(this.norm(q));
    return this.flat.map(f => [this.sim(g, f[2]), f]).filter(x => x[0] >= 0.25).sort((a, b) => b[0] - a[0]).slice(0, n || 12).map(x => '「' + x[1][3] + '」→ CMD: ' + x[1][1]);
  }
};
const Voice = {
  hideT: null, pending: null,
  /* AI 答完（读完）自动再听几秒，可以直接追问，不用按麦克风；没说话就安静地关掉 */
  onTtsDone() {
    const f = this.follow; this.follow = null;
    if (!f || Date.now() - f.at > 120000 || $('voiceBox').classList.contains('listen') || this.hook) return;
    if (CFG.voiceFollow === false || MEDIA.playing) return;                // 关掉了「继续听」，或正在放歌：不打断
    if ((window.ChatBox && ChatBox.open) || $('askBox').classList.contains('show')) return;
    setTimeout(() => { this.followOn = true; this.start(f.greet ? '请说…' : '继续听你说…', '直接说就可以，不用按麦克风；不说话会自己关掉'); }, 350);
  },
  start(title, hint) {
    const b = BRIDGE();
    if (!b || !b.voiceStart) { toast('语音指令要在平板 APK 里用（浏览器预览不能用）'); return; }
    if (this.hook) ChatMsg.stopListen();
    if (!title) { this.follow = null; this.followOn = false; }
    this.box(title || '正在听…', hint || '说「导航去 …」「回家」「附近油站」「下一首」…', true);
    $('micBtn').classList.add('on');
    shutUp();
    // 你说话的同时先跟 AI 连好线，说完直接发问题（省半秒左右）
    if ((CFG.geminiKey || '').trim() && Date.now() - (this.warmAt || 0) > 60000) { this.warmAt = Date.now(); try { fetch('https://generativelanguage.googleapis.com/', { mode: 'no-cors', cache: 'no-store' }).catch(() => {}); } catch (e) {} }
    try { b.voiceStart(); } catch (e) { this.box('语音识别打不开', '', false, 2500); }
  },
  box(t, x, listen, hideMs, btns) {
    clearTimeout(this.hideT);
    $('vbT').textContent = t; $('vbX').textContent = x || '';
    $('voiceBox').classList.add('show'); $('voiceBox').classList.toggle('listen', !!listen);
    $('vbBtns').innerHTML = (btns || []).map((b, i) => '<button data-vb="' + i + '" class="' + (b.pri ? 'pri' : '') + '">' + esc(b.t) + '</button>').join('');
    this._btns = btns || [];
    if (!listen) $('micBtn').classList.remove('on');
    if (hideMs) this.hideT = setTimeout(() => this.hide(), hideMs);
  },
  hide() { $('voiceBox').classList.remove('show'); $('micBtn').classList.remove('on'); },
  onEvent(e) {
    if (!e) return;
    if (this.hook) {                                            // 消息卡片在听：听到的话交给它，不弹语音框
      if (e.error != null) { if (e.error === 9 || e.error === 'perm' || e.error === 3) { ChatMsg.stopListen(); return; } clearTimeout(this._hr); this._hr = setTimeout(() => ChatMsg.rec(), 350); return; }
      if (e.rms != null || e.state || !e.final) return;
      this.hook(e.texts && e.texts[0] || '', e.texts || []); return;
    }
    if (this.followOn && (e.error != null || (e.final && !(e.texts && e.texts[0])))) { this.followOn = false; try { AIGlow.set(''); } catch (_) {} this.hide(); return; }   // 追问时没说话：安静关掉
    if (e.final) this.followOn = false;
    if (e.error != null) {
      const M = { 7: '没听清，再说一次', 6: '没听到声音', 2: '网络有问题', 1: '网络有问题', 3: '麦克风有问题', 9: '需要允许麦克风', perm: '需要允许麦克风才能用语音', unavailable: '这台平板没有语音识别（请装 Google App 或 Speech Services）', start: '语音识别打不开' };
      AIGlow.set(''); this.box(M[e.error] || '语音识别出错了', '', false, 2600); return;
    }
    if (e.rms != null) {                                         // 说话音量 → 波形跳动
      const v = Math.max(0, Math.min(1, (e.rms + 2) / 12)), bars = $('vbWave').children;
      for (let i = 0; i < bars.length; i++) bars[i].style.transform = 'scaleY(' + Math.max(0.15, v * (0.55 + 0.45 * Math.sin(Date.now() / 90 + i * 1.3) ** 2)).toFixed(2) + ')';
      return;
    }
    if (e.state === 'ready') { AIGlow.set('listen', 15000); return; }
    if (e.state === 'end') { $('voiceBox').classList.remove('listen'); if (AIGlow.st === 'listen') AIGlow.set(''); return; }
    const txt = e.texts && e.texts[0] || '';
    if (!e.final) { if (txt) this.box('正在听…', txt, true); return; }
    $('micBtn').classList.remove('on'); AIGlow.set('');
    if (!txt) { this.box('没听清，再说一次', '', false, 2600); return; }
    this.run(txt, e.texts || [txt]);
  },
  /* 把听到的话变成动作。先比对指令表（同一个功能好几种说法），没有就去画面上找写着这几个字的按钮点下去 */
  /* 去掉客气话：「帮我播放彩虹好吗」→「播放彩虹」；「播放一下彩虹」→「播放彩虹」 */
  plain(x) {
    let t = String(x || '').trim().replace(/[，。！？、,.!?]+$/g, '');
    for (let k = 0; k < 3; k++) t = t.replace(/^(请|麻烦(你)?|帮我|帮忙|你(可以|能)?(帮我)?|可以|能不能|能否|可不可以|给我|小车|嘿|喂)\s*/, '');
    for (let k = 0; k < 3; k++) t = t.replace(/\s*(吗|好吗|好不好|可以吗|行吗|一下下?|给我听|听听|谢谢|啦|吧|呗)$/, '');
    return t.replace(/^(播放|放|播)一下/, '播放').replace(/^(?!播放)(播|放)(?!大|小|一下)(.{2,})$/, (m, a, b) => '播放' + b);
  },
  run(raw, alts) {
    const pl = this.plain(raw);
    const cands = [raw].concat(pl && pl !== raw ? [pl] : [], (alts || []).filter(x => x && x !== raw)).slice(0, 4);
    // 「问一下 / 请问 / 问车子 …」开头 = 问车子的问题
    const pre = /^(请问|问一下|问问|问车子?|车子|我想问)[，,\s]*/;
    if (pre.test(raw.trim())) { const q = raw.trim().replace(pre, ''); if (q) { CarAsk.ask(q, raw); return; } }
    for (const c of cands) if (this.tryPlaylist(c)) return;            // 「播放 中文歌曲」「放我的歌单 xx」：先看用户自己的歌单
    for (const c of cands) if (this.tryCmd(c)) return;
    // 车里常说的话（词库）：对上了就换成标准指令执行
    for (const c of cands) {
      const m = Phrases.match(c); if (!m) continue;
      if (this.tryCmd(m)) { try { NavLog.add('say', '词库：「' + c + '」→ ' + m); } catch (e) {} return; }
      const la2 = LocalAns.answer(m); if (la2) { this.box('「' + raw + '」', la2, false, 7000); this.speak(la2); return; }
    }
    { const la = LocalAns.answer(raw); if (la) { if (LocalAns.greet(raw)) this.follow = { at: Date.now(), greet: true }; this.box('「' + raw + '」', la, false, LocalAns.greet(raw) ? 2500 : 7000); this.speak(la); return; } }   // app 自己有的资料：马上答，不问 AI
    for (const c of cands) if (this.tryTap(c)) return;
    // 不是指令：有 Gemini 密钥就一律问 AI（日常问题也行，车子的问题会参考手册）；没密钥只有像问题的才查小百科
    if (aiOn() && CarAsk.worth(raw)) { CarAsk.ask(raw, raw, cands.slice(1)); return; }
    if (CarAsk.carWords.test(raw) || CarAsk.isQuestion(raw)) { CarAsk.ask(raw, raw); return; }
    this.box('没听懂', '「' + raw + '」· 说「帮助」看能说什么', false, 3500);
  },
  norm(x) { return String(x || '').toLowerCase().replace(/[，。！？、,.!?\s'"“”]/g, ''); },
  rest(raw, re) { return String(raw || '').replace(/[，。！？、!?]/g, ' ').replace(re, '').replace(/\s+/g, ' ').trim(); },   // 保留原来的大小写和空格（英文歌名、地名搜得准）
  done(raw, msg, ms) { this.box('「' + raw + '」', msg, false, ms || 2600); },
  confirm(raw, name, fn) { this.box('确定要' + name + '吗？', '「' + raw + '」', false, 8000, [{ t: '取消', run: () => this.hide() }, { t: name, pri: true, run: () => { fn(); this.box(name, '已执行', false, 1600); } }]); },
  tap(sel) { const el = typeof sel === 'string' ? document.querySelector(sel) : sel; if (el) { el.click(); return true; } return false; },
  speak(t) { sayNow(t); },
  CATS: { 加油站: 'fuel', 油站: 'fuel', 汽油: 'fuel', 停车场: 'parking', 停车: 'parking', 泊车: 'parking', 餐厅: 'food', 饭店: 'food', 吃饭: 'food', 吃的: 'food', 美食: 'food', 咖啡: 'cafe', 咖啡店: 'cafe', 酒店: 'hotel', 旅馆: 'hotel', 超市: 'shop', 便利店: 'shop', 提款机: 'atm', atm: 'atm', 银行: 'atm' },
  tryCmd(raw) {
    const t = this.norm(raw), N = Nav, D = (msg, ms) => this.done(raw, msg, ms);
    let m;
    const catRe = '(加油站|油站|汽油|停车场|停车|泊车|餐厅|饭店|吃饭|吃的|美食|咖啡店|咖啡|酒店|旅馆|超市|便利店|提款机|atm|银行)';
    const R = [
      // ---- 帮助 / 关闭 ----
      [/^(帮助|你会做什么|你能做什么|能说什么|可以说什么|怎么用)/, () => { this.help(); this.hide(); }],
      [/^(取消|算了|没事|关闭|不对|不是|错了)$/, () => { if (N.state === 'preview' && GoCount.busy()) { N.end(true); D('已取消'); return; } this.hide(); NavSheet.close(); NavMenu.close(); }],
      [/^(别说了|停|停止|闭嘴|安静|不要说了|好了|没有了|没问题了|谢谢)$/, () => { shutUp(); this.follow = null; this.hide(); }],
      // ---- 导航 ----
      [/^(取消|结束|停止|退出|关闭)导航/, () => { if (N.state !== 'idle') { N.end(); D('已结束导航'); } else D('现在没有在导航'); }],
      [/(还有)?多久(到|才到|可以到)|几点到|什么时候到|还要多久/, () => { if (N.state !== 'active') { D('现在没有在导航'); return; } const s = $('etaS').textContent, e = $('etaT').textContent; this.speak('预计' + e + '到达，还有' + s.replace('·', '，')); D('预计 ' + e + ' 到 · ' + s, 4000); }],
      [/还有多远|还剩多远|多少公里/, () => { if (N.state !== 'active') { D('现在没有在导航'); return; } const s = $('etaS').textContent; this.speak('还有' + s.split('·')[0]); D('还有 ' + s, 4000); }],
      [/(下一个|下个)?(路口|转弯)(在哪|怎么走)|怎么走/, () => { if (N.state !== 'active') { D('现在没有在导航'); return; } const t2 = $('turnD').textContent + ' ' + $('turnR').textContent; this.speak(t2); D(t2, 4000); }],
      [/全程(路线)?|看(一下)?全部路线|路线总览/, () => { const it = NavMenu.items.map(f => { try { return f(); } catch (e) { return null; } }).find(x => x && x.label === '全程路线'); if (it) { it.run(); D('全程路线'); } else D('现在没有在导航'); }],
      [/转弯列表|所有转弯|路线步骤/, () => { if (N.pts) { NavSheet.steps(); this.hide(); } else D('现在没有在导航'); }],
      [/避开收费|不走收费|不要收费/, () => { if (!CFG.avoidToll) { CFG.avoidToll = true; saveCfg(); if (N.state === 'preview') N.plan(false); else if (N.state === 'active') N.reroute(true); } D('避开收费站'); }],
      [/(可以|允许)?走收费|不用避开收费/, () => { if (CFG.avoidToll) { CFG.avoidToll = false; saveCfg(); if (N.state === 'preview') N.plan(false); else if (N.state === 'active') N.reroute(true); } D('不避开收费站'); }],
      [/分享(到达|预计)?(时间)?|发(给|个)?.*到达时间/, () => { NavPlus.share(); this.hide(); }],
      [/开始导航|出发|走吧|^(开始|确定|对|没错|对的)$/, () => { if (N.state === 'preview') { N.start(); D('开始导航'); } else D(N.state === 'active' ? '已经在导航了' : '先说要去哪里'); }],
      [/回家|回住宅|去住宅|返回住宅/, () => { this.goPlace('home'); D('导航回家'); }],
      [/去公司|回公司|上班|去办公室/, () => { this.goPlace('work'); D('导航去公司'); }],
      [new RegExp('(途中|路上|顺路|沿路)(加|找|去)?(个|一个|一下)?' + catRe), () => { const k = this.CATS[t.match(new RegExp(catRe))[1]]; if (N.state === 'active') { NavSheet.stop(k); this.hide(); } else this.near(k, raw); }],
      [new RegExp('(附近|最近|周围|找)(的)?' + catRe), () => { const k = this.CATS[t.match(new RegExp(catRe))[1]]; if (N.state === 'active') { NavSheet.stop(k); this.hide(); } else this.near(k, raw); }],
      [/目的地(附近)?(的)?停车/, () => { if (N.dest) { Park.near(N.dest.ll, false); this.hide(); } else D('现在没有目的地'); }],
      [/记录(一下)?(坑洞|坑|积水|水灾|警察|路障|塞车|施工|车祸|不平|减速墩|bump|危险)/, () => { const m = t.match(/(坑|积水|水灾|警察|路障|塞车|施工|车祸|不平|减速墩|bump|危险)/); const k = { 坑: 'pothole', 积水: 'flood', 水灾: 'flood', 警察: 'police', 路障: 'police', 塞车: 'jam', 施工: 'works', 车祸: 'crash', 不平: 'bump', 减速墩: 'bump', bump: 'bump', 危险: 'other' }[m ? m[1] : '危险']; Hazards.add(k); D('已记录：' + Hazards.type(k)[1]); }],
      [/(我的)?车(子)?停在哪|找我的车|我停在哪/, () => { Parked.show(); D(Parked.d ? '车停在 ' + Parked.text() : '还没有记录停车位置'); }],
      [/取消途经|不去(那个|这)?(油站|途经)/, () => { if (N.via) { N.via = null; N.paintStops(); N.reroute(true); D('已取消途经点'); } else if (N.next) { N.next = null; N.paintStops(); D('已取消下一站'); } else D('没有途经点'); }],
      // ---- 音乐 ----
      [/全屏歌词|歌词全屏|大歌词/, () => { Lyrics.openFull(); this.hide(); }],
      [/(关闭|关掉|不要|隐藏|收起)(那个)?歌词/, () => { if (Lyrics.fullOn()) Lyrics.closeFull(true); else Lyrics.setMode('off'); D('歌词已关'); }],
      [/(打开|显示|开|看)(一下)?歌词/, () => { if (Lyrics.mode() === 'off') Lyrics.setMode(''); Lyrics.tap(); this.hide(); }],
      [/歌词(不准|对不上|太快|太慢|快了|慢了|校准|对拍)|对拍/, () => { Lyrics.startTap(); this.hide(); }],
      [/^(下一首|下一曲|切歌|换一首|换首歌|跳过)/, () => { mediaCmd('next'); D('下一首'); }],
      [/^(上一首|上一曲|前一首)/, () => { mediaCmd('prev'); D('上一首'); }],
      [/暂停|别放了|停止播放|不要放|关掉音乐|停一下/, () => { if (MEDIA.playing) mediaCmd('pause'); D('已暂停'); }],
      [/^(播放|继续播放|继续|放歌|放音乐|放首歌|开音乐)$/, () => { if (!MEDIA.playing) mediaCmd('toggle'); D('播放音乐'); }],
      [/^(播放|我想听|我要听|放一首|放首|来一首|来首)(.+)$|^(放|听)(?!大|小|一下)(.{2,})$/, () => { const q = this.rest(raw, /^\s*(请)?(帮我)?(播放|我想听|我要听|放一首|放首|来一首|来首|放|听)\s*/).replace(/\s*(的歌|歌曲)$/, ''); this.song(q, raw); }],
      [/现在(放|播)的是什么|这(首)?(是)?什么歌|歌名/, () => { const x = MEDIA.has ? MEDIA.title + (MEDIA.artist ? '，' + MEDIA.artist : '') : '现在没有在放歌'; this.speak(x); D(x, 4000); }],
      // ---- 音量 ----
      [/静音|闭嘴|安静/, () => { setVol(0); D('已静音'); }],
      [/(音量|声音)(调到|调成|设为|开到)(\d{1,3})/, () => { const n = +t.match(/(\d{1,3})/)[1]; setVol(n); D('音量 ' + volume); }],
      [/(音量|声音)(大|调大|调高|高|加大|加)|大声|听不到/, () => { setVol(volume + 15); D('音量 ' + volume); }],
      [/(音量|声音)(小|调小|调低|低|减小|减)|小声|太吵/, () => { setVol(volume - 15); D('音量 ' + volume); }],
      // ---- 天气（用 app 自己的 Open-Meteo 数据，不用 AI）----
      [/天气|气温|几度|多少度|热不热|冷不冷|带伞/, () => { this.weather(raw); }],
      // ---- 地图 ----
      [/(打开|显示|看)(一下)?(雨云|雷达|下雨)|哪里下雨|会不会下雨/, () => { Radar.toggle(true); D('打开雨云'); }],
      [/(关闭|关掉|隐藏)(雨云|雷达)/, () => { Radar.toggle(false); D('关闭雨云'); }],
      [/(打开|显示|看)(一下)?路况|哪里塞车|塞不塞车/, () => { if (!CFG.traffic) this.tap('#trafBtn'); D('打开路况'); }],
      [/(关闭|关掉|隐藏)路况/, () => { if (CFG.traffic) this.tap('#trafBtn'); D('关闭路况'); }],
      [/全屏地图|地图全屏/, () => { Pages.go('map'); D('全屏地图'); }],
      [/(打开|展开|显示)地图/, () => { if (Pages.cur !== 'home') Pages.go('home'); Split.set(Split.MAX); D('打开地图'); }],
      [/(收起|关闭|关掉|隐藏)地图/, () => { if (Pages.cur !== 'home') Pages.go('home'); Split.set(0); D('收起地图'); }],
      [/(地图)?放大|拉近/, () => { MapView.zoom(1); D('放大'); }],
      [/(地图)?缩小|拉远/, () => { MapView.zoom(-1); D('缩小'); }],
      [/(回到|显示)?我的位置|我在哪|定位/, () => { this.tap('#locBtn'); D('回到我的位置'); }],
      [/车头朝上/, () => { CFG.headingUp = true; saveCfg(); MapView.setHeadingUp(true); D('车头朝上'); }],
      [/北(向|方)?朝上|北朝上/, () => { CFG.headingUp = false; saveCfg(); MapView.setHeadingUp(false); D('北向朝上'); }],
      [/3d|立体|倾斜/, () => { this.tap('#tiltBtn'); D('切换 3D'); }],
      [/(这里|这边|前面)(有)?(测速|照相|相机|aes|awas)|标记测速/, () => { MyCams.mark(); this.hide(); }],
      // ---- 画面 ----
      [/白天模式|日间模式|亮色模式/, () => { CFG.theme = 'light'; saveCfg(); Theme.apply(); D('白天模式'); }],
      [/夜间模式|晚上模式|黑夜模式|暗色模式|深色模式/, () => { CFG.theme = 'dark'; saveCfg(); Theme.apply(); D('夜间模式'); }],
      [/自动(日夜|切换)|跟随时间/, () => { CFG.theme = 'time'; saveCfg(); Theme.apply(); D('按时间自动切换日夜'); }],
      [/(屏幕)?(亮一点|调亮|太暗|亮点)/, () => { CFG.brightMode = 'auto'; CFG.brightBias = Math.min(30, (+CFG.brightBias || 0) + 10); saveCfg(); Dim.apply(true); D('亮一点'); }],
      [/(屏幕)?(暗一点|调暗|太亮|暗点)/, () => { CFG.brightMode = 'auto'; CFG.brightBias = Math.max(-30, (+CFG.brightBias || 0) - 10); saveCfg(); Dim.apply(true); D('暗一点'); }],
      [/(回)?主页|回首页|回到车/, () => { Pages.go('home'); D('主页'); }],
      [/(打开)?设置/, () => { Pages.go('hub', 'set'); D('设置'); }],
      [/(看)?(行程|里程|开了多远)/, () => { Pages.go('hub', 'trip'); D('行程'); }],
      [/看守|哨兵/, () => { Pages.go('hub', 'sentry'); D('看守'); }],
      [/(倒车)?摄像头|倒车影像/, () => { Pages.go('hub', 'cam'); D('摄像头'); }],
      [/(车辆)?控制/, () => { Pages.go('hub', 'ctl'); D('车辆控制'); }],
      [/检查更新|有没有新版本|更新/, () => { Update.check(true); this.hide(); }],
      // ---- 车辆（要 ESP32）----
      [/锁车|上锁|锁门/, () => this.confirm(raw, '锁车', () => sendCommand('lock'))],
      [/开锁|解锁/, () => this.confirm(raw, '开锁', () => sendCommand('unlock'))],
      [/(打开|开)(尾箱|后箱|行李箱)/, () => this.confirm(raw, '打开尾箱', () => sendCommand('trunk'))],
      [/(车内灯|室内灯|开灯|关灯)/, () => { sendCommand('lights'); D('车内灯'); }],
      [/风扇/, () => { sendCommand('fan'); D('风扇'); }],
      [/找车|我的车在哪|闪灯|响喇叭/, () => { sendCommand('beep'); D('找车'); }],
      // ---- 演示 ----
      [/(模拟)?(快一点|加速|倍速)/, () => { if (GPS.driving()) { const k = GPS.driveMult(); D('模拟速度 ' + k + '×'); } else D('没有在演示开车'); }],
      [/(模拟)?开错路/, () => { if (GPS.driving()) { GPS.wrongTurn(); this.hide(); } else D('没有在演示开车'); }],
      // ---- 打开快捷应用里的 app ----
      [/^(打开|开|启动|切到|切换到)(.+)$/, () => this.openApp(t.replace(/^(打开|开|启动|切到|切换到)/, ''), raw)],
      // ---- 导航去某地（放最后：「去 / 到 X」）----
      [/^(请)?(帮我)?(导航|带我|开车|我要|我想|载我)?(去|到|前往)(.+)$|^导航(.+)$/, () => { const q = this.rest(raw, /^\s*(请)?(帮我)?(导航|带我|开车|我要|我想|载我)?\s*(去|到|前往)?\s*/); if (q) this.go(q, raw); else D('要去哪里？'); }],
      // ---- 只说分类名（「停车场」「油站」「ATM」）= 找附近的 ----
      [new RegExp('^' + catRe + '$'), () => { const k = this.CATS[t]; if (N.state === 'active') { NavSheet.stop(k); this.hide(); } else this.near(k, raw); }]
    ];
    for (const [re, fn] of R) if (re.test(t)) { const r = fn(); return r !== false; }
    return false;
  },
  near(k, raw) { Pages.go('map'); setTimeout(() => { if (Nearby.cat !== k) Nearby.open(k); }, 300); this.done(raw, '找附近的'); },
  /* 「今天天气如何」：读 app 自己的天气（Open-Meteo，15 分钟内不重查）：现在几度、天气、今天最低最高、下雨概率、几点可能下雨 */
  async weather(raw) {
    this.box('「' + raw + '」', '正在查天气…', false);
    AIGlow.set('think', 15000);
    try { if (!WxPop.data || Date.now() - WxPop.data.at > 15 * 60e3) await WxPop.load(); } catch (e) {}
    const D = WxPop.data && WxPop.data.j, c = D && D.current;
    if (!c) { AIGlow.set(''); this.done(raw, '拿不到天气（没有定位或没有网络）', 3500); this.speak('现在拿不到天气'); return; }
    const w = WxPop.TXT[c.weather_code] || '', parts = [], said = [], t0 = Math.round(c.temperature_2m);
    parts.push('现在 ' + t0 + '°' + (w ? ' ' + w : '')); said.push('现在' + t0 + '度' + (w ? '，' + w : ''));
    if (c.apparent_temperature != null && Math.abs(c.apparent_temperature - c.temperature_2m) >= 2) { const a0 = Math.round(c.apparent_temperature); parts.push('体感 ' + a0 + '°'); said.push('体感' + a0 + '度'); }
    const d = D.daily;
    if (d && d.temperature_2m_min) {
      const lo = Math.round(d.temperature_2m_min[0]), hi = Math.round(d.temperature_2m_max[0]), pm = d.precipitation_probability_max ? d.precipitation_probability_max[0] : null;
      parts.push('今天 ' + lo + '° – ' + hi + '°'); said.push('今天' + lo + '到' + hi + '度');
      if (pm != null) { parts.push('下雨概率 ' + pm + '%'); said.push('下雨概率百分之' + pm); }
    }
    try {
      const H = D.hourly, P = (H && H.precipitation_probability) || [], now = (c.time || '').slice(0, 13) + ':00', i0 = Math.max(0, H.time.indexOf(now));
      const r = P.findIndex((p, i) => i >= i0 && i < i0 + 14 && p >= 60);
      if (r >= 0) { const hh = +H.time[r].slice(11, 13); parts.push('大约 ' + fmtHour(hh) + ' 可能下雨'); said.push(fmtHour(hh) + '左右可能下雨，记得带伞'); }
    } catch (e) {}
    AIGlow.set('speak', 2500 + said.join('，').length * 300); this.speak(said.join('，')); this.done(raw, parts.join(' · '), 7000);
  },
  openApp(name, raw) {
    const n = this.norm(name); if (!n) return false;
    const alias = { 油管音乐: 'ytmusic', youtubemusic: 'ytmusic', ytmusic: 'ytmusic', 音乐: 'ytmusic', 油管: 'youtube', 谷歌地图: 'google', 地图app: 'google', 电话: '电话' };
    const want = alias[n] || n;
    const hit = CFG.apps.find(a => { const an = this.norm(a.name); return an === want || an.includes(want) || want.includes(an) || (want === 'ytmusic' && /music/.test(an)) || (want === 'google' && /google/.test(an)); });
    if (!hit) return false;                                     // 不是 app 名字：交给后面去「点按钮」
    openApp(hit); this.done(raw, '打开 ' + hit.name);
    return true;
  },
  /* 语音点歌
     · YT Music 正在运行：先叫它「按名字播放」（不跳画面），3.5 秒后看歌有没有换
     · 没换 / 没在运行：在我们 app 里弹出 YT Music（嵌入面板），直接打开这首歌的搜索结果，点第一首就播 */
  /* 语音点歌（按顺序试，尽量不跳出画面）：
     1. YT Music 有在播 / 暂停着：直接叫它「搜这首来播」（和 Android Auto 语音点歌一样，不开任何画面）
     2. YT Music 还没开：先在左边打开它，等它准备好再叫它播
     3. 7 秒后歌名没变 = 它没接受 → 退回旧办法：后台查影片编号，用「播放」链接打开 */
  song(q, raw, noFix) {
    q = q.trim(); if (!q) { mediaCmd('toggle'); this.done(raw, '播放音乐'); return; }
    // 歌星 / 歌名纠错（voice-music.js）：听成同音字的歌手名改回词库里的写法；没把握不改。语音框里有「不对？」「我说的其实是…」
    this._fix = null;
    if (window.VoiceMusic) {
      const q0 = q;
      try { const f = noFix ? null : VoiceMusic.fixQuery(q); if (f) q = f.q; this._fix = { heard: q0, to: q, names: f && f.names, seg: f ? f.seg : '', changed: !!(f && f.fixed), raw }; } catch (e) { this._fix = null; }
      if (!this._fix) this._fix = { heard: q0, to: q, names: '', seg: '', changed: false, raw };
    }
    const b = BRIDGE();
    if (!b || (!b.playSong && !b.findSong)) { this.done(raw, '点歌要在平板 APK 里用'); return; }
    this._songQ = q; clearTimeout(this._songT); clearInterval(this._songW);
    if (!b.playSong) { this.findFlow(q, raw); return; }
    let r = 'fail'; try { r = b.playSong(q); } catch (e) {}
    if (r === 'session') { this.watchSong(q, raw); return; }
    // 还没有 YT Music 的播放控制：马上在后台查歌（不再先开 YT 等它准备好，省 5~12 秒），查到就直接打开这首歌
    this.findFlow(q, raw);
  },
  watchSong(q, raw) {
    const before = MEDIA.title + '|' + MEDIA.artist;
    this.sbox('正在播放', '「' + q + '」', 3500);
    this._songT = setTimeout(() => {
      if (this._songQ !== q) return;
      if (MEDIA.has && MEDIA.playing && MEDIA.title + '|' + MEDIA.artist !== before) { this._songQ = null; this.hideAfter(q, before); return; }   // 换歌了 = 成功
      this.findFlow(q, raw);
    }, 5000);
  },
  findFlow(q, raw) {
    const b = BRIDGE();
    if (!b || !b.findSong) { this.searchPage(q, raw); return; }
    this.sbox('正在找「' + q + '」', '');
    this._songQ = q; clearTimeout(this._songT);
    try { b.findSong(q); } catch (e) { this.searchPage(q, raw); return; }
    this._songT = setTimeout(() => { if (this._songQ === q) { this._songQ = null; this.searchPage(q, raw); } }, 10000);   // 10 秒没结果：退回搜索页
  },
  onSong(r) {
    if (!r || r.q !== this._songQ) return;
    this._songQ = null; clearTimeout(this._songT);
    if (!r.id) { this.searchPage(r.q); return; }
    const title = String(r.title || '').replace(/\\"/g, '"').replace(/\\u0026/g, '&').replace(/\\\//g, '/');
    const before = MEDIA.title + '|' + MEDIA.artist;
    this.openedFor = r.q; openApp(Object.assign({}, musicApp(), { embed: true }), 'https://music.youtube.com/watch?v=' + r.id);
    this.sbox('正在播放', title || r.q, 3500);
    this.hideAfter(r.q, before);
  },
  /* 语音点歌为了播歌才打开的 YT 窗口：歌一开始播就收起来（音乐照样在背后播），不挡地图 */
  hideAfter(q, before) {
    if (this.openedFor !== q) return;
    clearInterval(this._hideW); let n = 0;
    const done = () => { clearInterval(this._hideW); this.openedFor = null; setTimeout(() => { try { Embed.close(); } catch (e) {} }, 1200); };
    if (MEDIA.has && MEDIA.playing && MEDIA.title + '|' + MEDIA.artist !== before) { done(); return; }
    this._hideW = setInterval(() => {
      if (MEDIA.has && MEDIA.playing && MEDIA.title + '|' + MEDIA.artist !== before) done();
      else if (++n > 25) { clearInterval(this._hideW); this.openedFor = null; }        // 20 秒还没播：留着窗口让你自己点
    }, 800);
  },
  searchPage(q, raw) {
    this.openedFor = null;
    const app = musicApp(), url = 'https://music.youtube.com/search?q=' + encodeURIComponent(q);
    openApp(Object.assign({}, app, { embed: true }), url);
    this.sbox('「' + q + '」', '已在 YT Music 打开搜索结果，点第一首就能播', 4000);
  },
  /* 点歌过程中的语音框：被纠正过的写 ‹已识别为：XXX›，带「不对？」（还原，之后这个听到的不再改）和「我说的其实是…」（选正确的歌手，记住，下次直接用） */
  sbox(t, x, ms) {
    const f = this._fix;
    if (!f) { this.box(t, x, false, ms); return; }
    const btns = [];
    if (f.changed) btns.push({ t: '不对？', run: () => this.fixUndo() });
    btns.push({ t: '我说的其实是…', run: () => this.fixTeach() });
    if (f.changed) this.box('已识别为：' + (f.names || f.to), '听到「' + f.heard + '」· ' + (/^正在找/.test(t) ? '正在找…' : /^正在播放/.test(t) ? '正在播放' : (x || '')), false, ms ? ms + 3000 : 0, btns);
    else this.box(t, x, false, ms ? ms + 1500 : 0, btns);
  },
  fixUndo() {
    const f = this._fix; if (!f) return;
    try { VoiceMusic.reject(f.seg, f.heard); } catch (e) {}
    toast('好，「' + (f.seg || f.heard) + '」以后不改了', 2500);
    this.song(f.heard, f.raw, true);
  },
  fixTeach() {
    const f = this._fix; if (!f || !window.VoiceMusic) return;
    NavSheet.open('mfix', '我说的其实是…');
    $('nsBody').innerHTML = '<div class="msg" style="white-space:normal">听到「' + esc(f.heard) + '」。输入或选一下正确的歌手，下次再听到就直接用</div>'
      + '<div class="approw" style="grid-template-columns:1fr auto"><input id="mfIn" type="text" placeholder="歌手名（中文、英文都行）" autocomplete="off" spellcheck="false"><button class="embtn on" id="mfGo" style="width:auto;color:#fff">找</button></div><div id="mfList"></div>';
    const list = () => {
      const v = $('mfIn').value.trim(), r = v ? VoiceMusic.find(v, 8) : []; this._mf = r;
      $('mfList').innerHTML = r.map((x, i) => '<div class="it" data-mfpick="' + i + '"><div class="tx"><b>' + esc(x.name) + '</b><span>' + esc(x.en) + '</span></div></div>').join('')
        + (v ? '<div class="it" data-mfpick="-1"><div class="tx"><b>就用「' + esc(v) + '」</b><span>词库里没有也行</span></div></div>' : '');
    };
    $('mfIn').addEventListener('input', list); $('mfGo').addEventListener('click', list);
    setTimeout(() => { try { $('mfIn').focus(); } catch (e) {} }, 250);
  },
  fixPick(i) {
    const f = this._fix, v = ($('mfIn') && $('mfIn').value.trim()) || ''; if (!f || !window.VoiceMusic) return;
    const name = i >= 0 ? (this._mf && this._mf[i] || {}).name : v; if (!name) return;
    NavSheet.close();
    let r = { seg: f.heard, rest: '' }; try { r = VoiceMusic.learnFrom(f.heard, name); } catch (e) {}
    this.syncBias();
    toast('记住了：「' + r.seg + '」= ' + name, 3000);
    this.song((name + ' ' + (r.rest || '')).trim(), f.raw, true);
  },
  /* 识别器偏向词：热门歌星 + 自学过的名字 + 我的歌单名（≤300，API 33+ 才有用；旧 APK 没有这个桥接就不做） */
  syncBias() {
    const b = BRIDGE(); if (!b || !b.voiceBias || !window.VoiceMusic) return;
    try { b.voiceBias(JSON.stringify(VoiceMusic.bias(PlayList.names()))); } catch (e) {}
  },
  /* 「播放 中文歌曲」「放我的歌单 xx」「play playlist xx」：先在自己的歌单名里找，找到就打开那个歌单；没有才按歌名去搜 */
  tryPlaylist(c) {
    const L = PlayList.list(); if (!L.length) return false;
    const m = String(c || '').trim().replace(/[，。！？、,.!?]+$/g, '').match(/^(?:请|帮我|麻烦|给我)*\s*(?:(?:播放|放|播|我想听|我要听|想听|听|来点|来一首|点播)|(?:please\s+)?(?:play|put on|start)|(?:pasang|mainkan|nak dengar))\s*(?:返|一下|下)?\s*(.*)$/i);
    if (!m) return false;
    const explicit = /歌单|播放列表|playlist|senarai/i.test(m[1]);
    const rest = m[1].replace(/(我的|我嘅|my)?\s*(歌单|播放列表|playlist|senarai\s*main|senarai)\s*/ig, ' ').trim();
    if (!rest) {
      if (!explicit) return false;
      if (L.length === 1) { this.playPlaylist(L[0], c); return true; }
      this.box('要放哪个歌单？', '', false, 9000, L.slice(0, 3).map(p => ({ t: p.n.slice(0, 10), run: () => this.playPlaylist(p, c) })).concat([{ t: '取消', run: () => this.hide() }]));
      return true;
    }
    const pl = PlayList.find(rest, explicit);
    if (!pl) return false;
    this.playPlaylist(pl, c); return true;
  },
  playPlaylist(pl, raw) {
    const b = BRIDGE(); this._fix = null; this._songQ = null; clearTimeout(this._songT); clearInterval(this._songW);
    let u = String(pl.u || '').trim();
    if (!u) { this.done(raw, '歌单「' + pl.n + '」还没有填链接', 3500); return; }
    const m = u.match(/[?&]list=([\w-]+)/);
    if (m) u = 'https://music.youtube.com/watch?list=' + m[1];       // 用「播放」链接：打开就自己从第一首开始播
    else if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    const before = MEDIA.title + '|' + MEDIA.artist;
    this.openedFor = pl.n; openApp(Object.assign({}, musicApp(), { embed: true }), u);
    this.box('正在播放歌单', pl.n, false, 3500);
    this.hideAfter(pl.n, before);
  },
  /* 画面上找写着这几个字的按钮（说「停车场」「ATM」「开始导航」「结束」都行）；找到多个就让你选 */
  tryTap(raw) {
    let t = this.norm(raw).replace(/^(请)?(帮我)?(点|按|点击|按一下|点一下|打开|开)/, '').replace(/(按钮|一下)$/, '');
    if (t.length < 2) return false;
    const vis = el => { const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return false; const st = getComputedStyle(el); return st.visibility !== 'hidden' && st.display !== 'none' && +st.opacity > 0.05; };
    const label = el => this.norm(el.getAttribute('aria-label') || el.innerText || el.textContent || '');
    const els = [...document.querySelectorAll('button,[data-cat],[data-app],[data-sub],[data-stab],[data-ro],.it,.di,[data-tog]')].filter(el => !el.closest('#voiceBox'));
    const scored = [];
    for (const el of els) {
      let l = label(el); if (!l) { const row = el.closest('.sline'); if (row && el.dataset.tog) l = this.norm(row.querySelector('.lb') && row.querySelector('.lb').firstChild && row.querySelector('.lb').firstChild.textContent); }
      if (!l || l.length < 2) continue;
      let sc = 0;
      if (l === t) sc = 3; else if (l.startsWith(t) || t.startsWith(l)) sc = 2; else if (l.includes(t) || (t.includes(l) && l.length >= 2)) sc = 1;
      if (sc && vis(el)) scored.push({ el, sc, l });
    }
    if (!scored.length) return false;
    scored.sort((a, b) => b.sc - a.sc || a.l.length - b.l.length);
    const top = scored.filter(x => x.sc === scored[0].sc);
    const uniq = []; for (const x of top) if (!uniq.some(u => u.l === x.l)) uniq.push(x);
    const press = x => { if (x.el.dataset.cmd && /lock|unlock|trunk/.test(x.el.dataset.cmd)) this.confirm(raw, x.l, () => x.el.click()); else { x.el.click(); this.done(raw, '点了「' + (x.el.innerText || x.el.getAttribute('aria-label') || '').trim().split('\n')[0] + '」'); } };
    if (uniq.length === 1 || scored[0].sc === 3) { press(uniq[0]); return true; }
    this.box('你要点哪一个？', '「' + raw + '」', false, 8000, uniq.slice(0, 3).map(x => ({ t: (x.el.innerText || x.el.getAttribute('aria-label') || x.l).trim().split('\n')[0].slice(0, 12), run: () => press(x) })).concat([{ t: '取消', run: () => this.hide() }]));
    return true;
  },
  help() {
    NavSheet.open('help', '语音指令：可以这样说');
    const G = [
      ['导航', '导航去 Pavilion · 回家 · 去公司 · 开始导航 · 取消导航 · 还有多久到 · 还有多远 · 下个路口怎么走 · 全程路线 · 转弯列表 · 避开收费'],
      ['找地方', '附近油站 / 停车场 / 餐厅 / 咖啡 / ATM · 途中加个油站 · 目的地附近停车场 · 取消途经点'],
      ['音乐', '播放周杰伦的稻香 · 我想听 Taylor Swift · 下一首 · 上一首 · 暂停 · 继续 · 这是什么歌'],
      ['音量', '音量大一点 / 小一点 · 音量调到 50 · 静音'],
      ['地图', '打开 / 收起地图 · 全屏地图 · 放大 · 缩小 · 我的位置 · 车头朝上 · 北向朝上 · 3D · 打开路况 · 打开雨云 · 这里有测速'],
      ['画面', '白天模式 · 夜间模式 · 亮一点 · 暗一点 · 回主页 · 打开设置 · 看行程 · 检查更新'],
      ['app', '打开 YT Music · 打开 Waze · 打开 Spotify（快捷应用里的都可以）'],
      ['车辆（接 ESP32 后）', '锁车 · 开锁 · 开尾箱（会先确认）· 车内灯 · 风扇 · 找车'],
      ['天气', '今天天气如何 · 现在几度 · 要不要带伞'],
      ['问 AI', '不是指令的话（车子的问题、日常小事、翻译、算数…）会交给 AI 回答，可以接着追问；说「请问…」也行'],
      ['其他', '屏幕上看得到的按钮，直接说上面的字也会点，例如「停车场」「结束」「开始导航」']
    ];
    $('nsBody').innerHTML = G.map(g => '<div class="it" style="cursor:default"><div class="tx"><b>' + esc(g[0]) + '</b><span style="white-space:normal">' + esc(g[1]) + '</span></div></div>').join('');
  },
  goPlace(kind) {
    if (!CFG[kind]) { goPlace(kind); return; }
    if (Pages.cur !== 'home' && Pages.cur !== 'map') Pages.go('home');
    goPlace(kind); this.autoStart();
  },
  async go(q, raw) {
    this.box('正在找「' + q + '」', '', false);
    let hit = null;
    try { if (TT.on()) { const r = await TT.search(q, { limit: 5 }); hit = r[0] ? { name: r[0].name, ll: r[0].ll, sub: r[0].sub, info: r[0].info } : null; } } catch (e) {}
    if (!hit) { const h = await Share.lookup(q); if (h) hit = { name: h.name, ll: h.ll, sub: '' }; }
    if (!hit) { this.box('找不到「' + q + '」', '换个说法，或者在搜索框里打字', false, 3500); return; }
    if (Pages.cur !== 'home' && Pages.cur !== 'map') Pages.go('home');
    if (Nav.state === 'active') Nav.end(true);
    Nav.preview(hit.name, hit.ll, hit.sub, hit.info);
    this.box('导航去 ' + hit.name, hit.sub || '', false, 3000);
    GoCount.arm(7);                                            // 先给你看地方：7 秒内不取消才开始
  },
  autoStart() {                                                // 语音说「导航去」：路线一出来就直接开始（像特斯拉）
    let n = 0; clearInterval(this._as);
    this._as = setInterval(() => {
      if (++n > 50 || Nav.state !== 'preview') { clearInterval(this._as); return; }
      if (!$('rpGo').classList.contains('dis')) { clearInterval(this._as); Nav.start(); }
    }, 300);
  }
};
window.onSongFound = r => { try { Voice.onSong(typeof r === 'string' ? JSON.parse(r) : r); } catch (_) {} };
window.onVoice = e => { try { Voice.onEvent(typeof e === 'string' ? JSON.parse(e) : e); } catch (_) {} };
$('micBtn').addEventListener('click', () => { if ($('micBtn').classList.contains('on')) { const b = BRIDGE(); try { b && b.voiceStop && b.voiceStop(); } catch (e) {} Voice.hide(); } else Voice.start(); });
$('vbBtns').addEventListener('click', e => { const b = e.target.closest('[data-vb]'); if (b) { const it = Voice._btns[+b.dataset.vb]; if (it && it.run) it.run(); } });
$('nsBody').addEventListener('click', e => { const p = e.target.closest('[data-mfpick]'); if (p) Voice.fixPick(+p.dataset.mfpick); });
window.addEventListener('load', () => setTimeout(() => { try { Voice.syncBias(); } catch (e) {} }, 1500));

/* 我的歌单（设置 → 音乐）：CFG.playlists = [{n: 歌单名, u: YT Music 歌单链接}]；语音说名字就打开并播放 */
var PlayList = {
  list() { return (Array.isArray(CFG.playlists) ? CFG.playlists : []).filter(p => p && String(p.n || '').trim() && String(p.u || '').trim()); },
  names() { return this.list().map(p => String(p.n).trim()); },
  /* 听到的名字 → 最像的歌单：完全一样 / 互相包含 / 同音字 / 字面相似；explicit = 说了「歌单」，门槛放低一点 */
  find(q, explicit) {
    const L = this.list(); if (!L.length) return null;
    const strip = x => x.replace(/(的)?(歌单|播放列表|歌曲|的歌|歌)$/, ''), qn = Phrases.norm(q), qs = strip(qn); let best = null;
    for (const p of L) {
      const nn = Phrases.norm(p.n), ns = strip(nn); let sc = 0;
      for (const a of [qn, qs]) for (const b of [nn, ns]) {
        if (!a || !b) continue;
        if (a === b) sc = 1; else if (Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a))) sc = Math.max(sc, 0.85);
      }
      if (sc < 0.85 && qs.length >= 2 && ns.length >= 2) {
        try {
          if (window.VoiceMusic && /[一-鿿]/.test(qs) && /[一-鿿]/.test(ns)) { const n = Math.min(qs.length, ns.length), d = VoiceMusic.pyDist(VoiceMusic.pyOf(qs), VoiceMusic.pyOf(ns)); if (d <= (n <= 2 ? 0.2 : n === 3 ? 0.5 : 0.8)) sc = Math.max(sc, 0.8); }
        } catch (e) {}
        const sm = Phrases.sim(Phrases.grams(qs), Phrases.grams(ns)); if (sm >= 0.6) sc = Math.max(sc, sm * 0.9);
      }
      if (sc && (!best || sc > best.sc)) best = { p, sc };
    }
    return best && best.sc >= (explicit ? 0.6 : 0.8) ? best.p : null;
  },
  render() {
    const el = $('plEdit'); if (!el) return;
    if (!Array.isArray(CFG.playlists)) CFG.playlists = [];
    if (el.contains(document.activeElement) && el.querySelectorAll('.approw').length === CFG.playlists.length) return;       // 正在打字：别重画
    el.innerHTML = CFG.playlists.length ? CFG.playlists.map((p, i) => '<div class="approw"><input data-plf="' + i + '.n" value="' + esc(p.n) + '" placeholder="歌单名（语音说这个）"><input data-plf="' + i + '.u" value="' + esc(p.u) + '" placeholder="YT Music 歌单链接" spellcheck="false" autocomplete="off"><button data-pldel="' + i + '" aria-label="删除">×</button></div>').join('')
      : '<small style="display:block;font-size:1.3vh;color:var(--dim);margin-bottom:1vh">还没有歌单</small>';
  },
  bind() {
    const el = $('plEdit'), add = $('plAdd'); if (!el || !add || el._bound) return; el._bound = true;
    add.addEventListener('click', () => { if (!Array.isArray(CFG.playlists)) CFG.playlists = []; CFG.playlists.push({ n: '', u: '' }); saveCfg(); this.render(); });
    el.addEventListener('change', e => { const a = e.target.closest('[data-plf]'); if (!a) return; const [i, f] = a.dataset.plf.split('.'), p = (CFG.playlists || [])[+i]; if (p) { p[f] = a.value.trim(); saveCfg(); try { Voice.syncBias(); } catch (_) {} } });
    el.addEventListener('click', e => { const d = e.target.closest('[data-pldel]'); if (d) { CFG.playlists.splice(+d.dataset.pldel, 1); saveCfg(); this.render(); try { Voice.syncBias(); } catch (_) {} } });
  }
};

/* =====================================================================
   开车中：主页的「本次行程」小卡 + 车图下路面光影流动
   · 车速超过 8 km/h 几秒 = 开车中；停下超过 1 分钟 = 停车（小卡变回导航卡）
   · 停车超过 5 分钟再开 = 新的一段行程
   ===================================================================== */
const Drive = {
  on: false, fastN: 0, stillAt: 0, base: null, lastEnd: 0, rs: 0,
  onFix(f) {
    const v = f.speed != null && isFinite(f.speed) ? f.speed * 3.6 : 0, now = Date.now(), c = Trip.cur;
    if (!c) return;
    if (v > 8) { this.fastN++; this.stillAt = 0; } else { this.fastN = 0; if (!this.stillAt) this.stillAt = now; }
    if (!this.on && this.fastN >= 3) {
      this.on = true;
      if (!this.base || now - this.lastEnd > 300000) this.base = { dist: c.dist, ms: c.moveMs, at: now };
      document.body.classList.add('driving');
    }
    if (this.on && this.stillAt && now - this.stillAt > 60000) { this.on = false; this.lastEnd = now; document.body.classList.remove('driving'); }
    if (this.on) {
      const rs = v < 25 ? 2.4 : v < 50 ? 1.6 : v < 80 ? 1.1 : 0.8;                        // 越快路面光影流得越快
      if (rs !== this.rs) { this.rs = rs; $('road').style.setProperty('--rs', rs + 's'); }
      $('road').querySelector('i').style.animationPlayState = v > 3 ? '' : 'paused';
    }
    if (this.base) {
      const d = Math.max(0, c.dist - this.base.dist), ms = Math.max(0, c.moveMs - this.base.ms);
      $('dvDist').textContent = $('mpDist').textContent = (d / 1000).toFixed(1);
      $('dvTime').textContent = $('mpTime').textContent = Math.round((now - this.base.at) / 60000);
      $('dvAvg').textContent = $('mpAvg').textContent = ms > 30000 ? Math.round(d / (ms / 1000) * 3.6) : '--';
      $('mpTripSub').textContent = this.on ? '行驶中' : '已停车';
    }
  }
};
GPS.onFix(f => { try { Drive.onFix(f); } catch (e) {} });

/* ---------- 自己标记测速照相：地图右边的相机按钮 → 记下位置和行驶方向（存在平板里） ---------- */
const MyCams = {
  list: store.get('myCams', []), last: null,
  save() { store.set('myCams', this.list); Settings && $('myCamN') && ($('myCamN').textContent = this.list.length ? '已标记 ' + this.list.length + ' 个' : '经过测速照相时，点地图右边的相机按钮标记'); },
  mark() {
    if (this.last && Date.now() - this.last.at < 6000) {                              // 6 秒内再按一次 = 撤销
      this.list = this.list.filter(c => c.id !== this.last.id); this.last = null; this.save(); toast('已撤销刚才的标记'); return;
    }
    const f = GPSS.fix; if (!f) { toast('还没有定位，不能标记'); return; }
    const moving = (f.speed || 0) > 3 && f.heading != null;
    const c = { id: 'm' + Date.now(), ll: [+f.lat.toFixed(6), +f.lng.toFixed(6)], hdg: moving ? Math.round(f.heading) : null, at: Date.now(), max: SpeedLimit.cur || null };
    this.list.push(c); this.last = c; this.save();
    toast('已标记测速照相' + (moving ? '（只提醒同方向）' : '') + '，6 秒内再按一次可撤销', 3000);
  },
  manage() {
    NavSheet.open('cams', '自己标记的测速');
    const here = TT.here();
    $('nsBody').innerHTML = this.list.length ? this.list.map(c => '<div class="it"><div class="ar">' + EventIcons.or('camera') + '</div><div class="tx"><b>' + (c.max ? '限速 ' + c.max : '测速照相') + (c.hdg != null ? ' · 单方向' : '') + '</b><span>' + new Date(c.at).toLocaleDateString('zh-CN') + (here ? ' · 离你 ' + fmtDist(haversine(here, c.ll)) : '') + '</span></div><button class="pbtn" data-camgo="' + c.id + '">看</button><button class="pbtn dng" data-camdel="' + c.id + '">删除</button></div>').join('')
      : '<div class="msg">还没有标记。开车经过测速照相时，点地图右边的相机按钮就会记下来。</div>';
  }
};
$('nsBody').addEventListener('click', e => {
  const d = e.target.closest('[data-camdel]'); if (d) { MyCams.list = MyCams.list.filter(c => c.id !== d.dataset.camdel); MyCams.save(); MyCams.manage(); return; }
  const sd = e.target.closest('[data-scdel]'); if (sd) { Shortcuts.list = Shortcuts.list.filter(x => x.id !== sd.dataset.scdel); Shortcuts.save(); Shortcuts.manage(); return; }
  const sg = e.target.closest('[data-scgo]'); if (sg) { const x = Shortcuts.list.find(y => y.id === sg.dataset.scgo); if (x) { NavSheet.close(); Pages.go('map'); setTimeout(() => { MapView.fit(x.pts, 120); if (MapView.setNextLeg && Nav.state !== 'active') { MapView.setNextLeg(x.pts); clearTimeout(Shortcuts.vt); Shortcuts.vt = setTimeout(() => { if (!Nav.next) MapView.setNextLeg(null); }, 15000); } }, 400); } return; }
  const g = e.target.closest('[data-camgo]'); if (g) { const c = MyCams.list.find(x => x.id === g.dataset.camgo); if (c) { NavSheet.close(); Pages.go('map'); setTimeout(() => { MapView.fit([c.ll]); MapView.setPois([{ ll: c.ll, label: '测速', evi: 'camera' }], ICONS.camera, () => {}); }, 400); } }
});

/* =====================================================================
   接收分享的地点（手机 Google 地图「分享」→ 平板 Bezza Dash）
   · APK 收到分享文字 / geo: / Google 地图链接后，在后台跟随短链接跳转，
     把 {text, urls:[跳转过程中的每个地址], body:最后页面的前一部分} 交给 window.onSharedPlace
   · 这里从中找出坐标和名称 → 显示路线预览，点「开始导航」用内置导航
   · 找不到坐标但有地名时，交给地图搜索
   ===================================================================== */
/* =====================================================================
   中文地名 → 地图资料库认得的英文 / 马来文名
   TomTom、Foursquare、OpenStreetMap 里的马来西亚地点几乎只有英文 / 马来文名，「双威伟乐城」要先变成「Sunway Velocity Mall」才查得到
   三层：① 学过的（你选过的、朋友发过的，存在平板里，没网也行） ② 内置常用地名对照表 ③ 问 Gemini（填了密钥才用）
   ===================================================================== */
var CnName = {
  /* 整个名字就是一个地点（商场、地标）：查到的结果会显示「中文（英文）」 */
  PLACES: {
    '双威伟乐城': 'Sunway Velocity Mall', '伟乐城': 'Sunway Velocity Mall', '双威金字塔': 'Sunway Pyramid', '双威金字塔购物中心': 'Sunway Pyramid', '双威泻湖': 'Sunway Lagoon', '双威大学': 'Sunway University',
    '谷中城': 'Mid Valley Megamall', '花园广场': 'The Gardens Mall', '金河广场': 'Sungei Wang Plaza', '柏威年': 'Pavilion Kuala Lumpur', '柏威年广场': 'Pavilion Kuala Lumpur',
    '时代广场': 'Berjaya Times Square', '成功时代广场': 'Berjaya Times Square', '乐天广场': 'Lot 10', '一乌达马': '1 Utama', '万达镇': 'Bandar Utama', '梳邦帝国': 'Empire Subang',
    'ioi城市广场': 'IOI City Mall', 'ioi广场': 'IOI Mall Puchong', '吉隆坡城中城': 'Suria KLCC', '城中城': 'Suria KLCC', '阳光广场': 'Suria KLCC',
    '双峰塔': 'Petronas Twin Towers', '双子塔': 'Petronas Twin Towers', '国油双峰塔': 'Petronas Twin Towers', '吉隆坡塔': 'KL Tower', '吉隆坡中央车站': 'KL Sentral', '中央车站': 'KL Sentral',
    '吉隆坡国际机场': 'KLIA', '国际机场': 'KLIA', '第二国际机场': 'KLIA2', '梳邦机场': 'Sultan Abdul Aziz Shah Airport',
    '黑风洞': 'Batu Caves', '独立广场': 'Dataran Merdeka', '国家清真寺': 'Masjid Negara', '国家皇宫': 'Istana Negara', '国家博物馆': 'Muzium Negara', '国家体育场': 'Stadium Nasional Bukit Jalil',
    '中央艺术坊': 'Central Market Kuala Lumpur', '茨厂街': 'Petaling Street', '阿罗街': 'Jalan Alor', '天后宫': 'Thean Hou Temple', '仙四师爷庙': 'Sin Sze Si Ya Temple',
    '云顶': 'Genting Highlands', '云顶高原': 'Genting Highlands', '云顶名胜世界': 'Resorts World Genting', '云顶奥特莱斯': 'Genting Highlands Premium Outlets', '金马仑': 'Cameron Highlands', '金马伦': 'Cameron Highlands',
    '福隆港': "Fraser's Hill", '波德申': 'Port Dickson', '布城': 'Putrajaya', '赛城': 'Cyberjaya', '乐高乐园': 'Legoland Malaysia',
    '马六甲红屋': 'Stadthuys', '鸡场街': 'Jonker Street', '升旗山': 'Penang Hill', '极乐寺': 'Kek Lok Si Temple', '槟城大桥': 'Penang Bridge', '第二大桥': 'Sultan Abdul Halim Muadzam Shah Bridge',
    '宜家': 'IKEA', '宜家家居': 'IKEA'
  },
  /* 地区、连锁店、常用词：出现在句子里就换掉（「蕉赖 麦当劳」→「Cheras McDonald's」） */
  WORDS: {
    '吉隆坡': 'Kuala Lumpur', '八打灵再也': 'Petaling Jaya', '八打灵': 'Petaling Jaya', '梳邦再也': 'Subang Jaya', '梳邦': 'Subang', '莎阿南': 'Shah Alam', '沙亚南': 'Shah Alam',
    '巴生港口': 'Port Klang', '巴生': 'Klang', '蕉赖': 'Cheras', '甲洞': 'Kepong', '增江': 'Jinjang', '泗岩沫': 'Segambut', '旧巴生路': 'Old Klang Road', '冼都': 'Sentul', '文良港': 'Setapak',
    '半山芭': 'Pudu', '富都': 'Pudu', '武吉免登': 'Bukit Bintang', '秋杰': 'Chow Kit', '孟沙': 'Bangsar', '满家乐': 'Mont Kiara', '大城堡': 'Sri Petaling', '武吉加里尔': 'Bukit Jalil', '敦拉萨': 'Tun Razak',
    '安邦': 'Ampang', '士拉央': 'Selayang', '加影': 'Kajang', '士毛月': 'Semenyih', '沙登': 'Serdang', '史里肯邦安': 'Seri Kembangan', '蒲种': 'Puchong', '万宜': 'Bangi', '双溪毛糯': 'Sungai Buloh',
    '万挠': 'Rawang', '瓜拉雪兰莪': 'Kuala Selangor', '适耕庄': 'Sekinchan', '吉胆岛': 'Pulau Ketam', '雪兰莪': 'Selangor', '芙蓉': 'Seremban', '森美兰': 'Negeri Sembilan', '淡边': 'Tampin',
    '马六甲': 'Melaka', '新山': 'Johor Bahru', '柔佛': 'Johor', '古来': 'Kulai', '士乃': 'Senai', '麻坡': 'Muar', '峇株巴辖': 'Batu Pahat', '居銮': 'Kluang', '居峦': 'Kluang', '哥打丁宜': 'Kota Tinggi',
    '昔加末': 'Segamat', '丰盛港': 'Mersing', '金马士': 'Gemas', '槟城': 'Penang', '乔治市': 'George Town', '北海': 'Butterworth', '大山脚': 'Bukit Mertajam', '怡保': 'Ipoh', '太平': 'Taiping',
    '金宝': 'Kampar', '红土坎': 'Lumut', '安顺': 'Teluk Intan', '霹雳': 'Perak', '亚罗士打': 'Alor Setar', '双溪大年': 'Sungai Petani', '吉打': 'Kedah', '玻璃市': 'Perlis', '关丹': 'Kuantan',
    '文冬': 'Bentong', '彭亨': 'Pahang', '瓜拉登嘉楼': 'Kuala Terengganu', '哥打巴鲁': 'Kota Bharu', '亚庇': 'Kota Kinabalu', '山打根': 'Sandakan', '斗湖': 'Tawau', '古晋': 'Kuching', '诗巫': 'Sibu', '美里': 'Miri', '民都鲁': 'Bintulu',
    '麦当劳': "McDonald's", '肯德基': 'KFC', '星巴克': 'Starbucks', '必胜客': 'Pizza Hut', '汉堡王': 'Burger King', '达美乐': "Domino's", '赛百味': 'Subway', '旧街场': 'OldTown White Coffee',
    '永旺': 'AEON', '永旺商场': 'AEON Mall', '巨人': 'Giant', '莲花': "Lotus's", '屈臣氏': 'Watsons', '国油': 'Petronas', '壳牌': 'Shell', '加德士': 'Caltex', '优衣库': 'Uniqlo', '大众书局': 'Popular Bookstore',
    '茶室': 'Kopitiam', '嘛嘛档': 'Mamak', '嘛嘛': 'Mamak', '肉骨茶': 'Bak Kut Teh', '叻沙': 'Laksa', '海南鸡饭': 'Hainanese Chicken Rice', '福建面': 'Hokkien Mee', '炒粿条': 'Char Kuey Teow', '清真寺': 'Masjid', '佛寺': 'Temple', '庙': 'Temple', '华小': 'SJK(C)', '中学': 'SMK', '小学': 'Sekolah Rendah', '邮局': 'Pejabat Pos', '银行': 'Bank', '药房': 'Pharmacy', '药店': 'Pharmacy', '洗车': 'Car Wash', '修车': 'Workshop', '汽车维修': 'Car Workshop', '轮胎店': 'Tyre Shop', '厕所': 'Toilet', '休息站': 'R&R', '服务站': 'Service Area', '收费站': 'Toll Plaza', '99速惠': '99 Speedmart', '速惠': '99 Speedmart', '便利店': 'Convenience Store', '马来亚银行': 'Maybank', '联昌银行': 'CIMB Bank', '联昌': 'CIMB', '大众银行': 'Public Bank', '兴业银行': 'RHB Bank', '丰隆银行': 'Hong Leong Bank', '安联银行': 'AmBank', '国民银行': 'Bank Rakyat', '沙巴': 'Sabah', '砂拉越': 'Sarawak', '森州': 'Negeri Sembilan', '吉兰丹': 'Kelantan', '登嘉楼': 'Terengganu', '纳闽': 'Labuan', '新加坡': 'Singapore', '兰卡威': 'Langkawi', '刁曼岛': 'Pulau Tioman', '热浪岛': 'Pulau Redang', '停泊': 'Parking', '大学城': 'University Town', '市政厅': 'City Hall', '法院': 'Court', '移民局': 'Immigration Department', '路政局': 'JPJ', '车辆检验': 'Puspakom', '教育部': 'Ministry of Education', '消防局': 'Fire Station', '购物商场': 'Shopping Mall', '电影院': 'Cinema', '戏院': 'Cinema', '游乐场': 'Playground', '海滩': 'Beach', '瀑布': 'Waterfall', '森林': 'Forest', '国家公园': 'National Park', '动物园': 'Zoo', '水族馆': 'Aquarium', '美食广场': 'Food Court', '美食中心': 'Food Court', '大排档': 'Hawker Centre', '小贩中心': 'Hawker Centre', '咖啡店': 'Coffee Shop', '咖啡馆': 'Cafe', '餐厅': 'Restaurant', '饭店': 'Restaurant', '机场': 'Airport', '火车站': 'Railway Station', '巴士站': 'Bus Terminal', '捷运站': 'MRT Station', '轻快铁站': 'LRT Station', '医院': 'Hospital', '诊所': 'Clinic', '警察局': 'Police Station', '学校': 'School',
    '大学': 'University', '商场': 'Mall', '购物中心': 'Shopping Centre', '广场': 'Plaza', '夜市': 'Night Market', '巴刹': 'Pasar', '公园': 'Park', '酒店': 'Hotel', '油站': 'Petrol Station', '加油站': 'Petrol Station', '停车场': 'Parking'
  },
  has(q) { return /[一-鿿]/.test(String(q || '')); },
  /* 繁体 → 简体（地名常用字） */
  T: '雙双偉伟樂乐場场廣广園园華华國国門门閣阁檳槟島岛臺台灣湾龍龙興兴東东寶宝豐丰號号際际機机車车蘭兰鄉乡馬马來来亞亚寧宁銀银葉叶劉刘陳陈黃黄麥麦勞劳當当書书飯饭館馆醫医診诊學学區区鎮镇縣县線线鐵铁輕轻運运會会廳厅莊庄鳳凤蘇苏錦锦紅红綠绿灣湾橋桥灘滩廟庙爾尔斯斯萊莱羅罗邊边達达頓顿擺摆賴赖曼曼盧卢濱滨塢坞霹霹靂雳檳槟蔴麻蓮莲鶴鹤藝艺術术產产業业貿贸廠厂務务夢梦麗丽體体電电視视廣广場场',
  t2s(q) { let s = String(q || ''); if (!this._tm) { this._tm = {}; for (let i = 0; i + 1 < this.T.length; i += 2) this._tm[this.T[i]] = this.T[i + 1]; } return s.replace(/[\u4e00-\u9fff]/g, c => this._tm[c] || c); },
  norm(q) { return this.t2s(String(q || '').toLowerCase()).replace(/[\s，,。·・]+/g, ''); },
  learnt: store.get('cnLearn', {}), aiCache: store.get('cnAI', {}),
  learn(zh, en, ll) {
    const k = this.norm(zh); if (!k || !en || this.has(en)) return;
    this.learnt[k] = { en, ll: ll || null, at: Date.now() };
    const ks = Object.keys(this.learnt); if (ks.length > 300) delete this.learnt[ks.sort((a, b) => this.learnt[a].at - this.learnt[b].at)[0]];
    store.set('cnLearn', this.learnt);
  },
  learned(zh) { return this.learnt[this.norm(zh)] || null; },
  /* 不用网络的部分：学过的 + 对照表 */
  local(q) {
    const out = [], k = this.norm(q), add = (en, whole, src) => { if (en && !out.some(x => x.en.toLowerCase() === en.toLowerCase())) out.push({ en, whole, src, zh: q }); };
    const L = this.learned(q); if (L) add(L.en, true, '学过的');
    if (CFG.cnDict !== false) {
      for (const z in this.PLACES) if (this.norm(z) === k) add(this.PLACES[z], true, '对照表');
      let s = this.t2s(q); const keys = Object.keys(this.PLACES).concat(Object.keys(this.WORDS)).sort((a, b) => b.length - a.length);
      for (const z of keys) if (s.includes(z)) s = s.split(z).join(' ' + (this.PLACES[z] || this.WORDS[z]) + ' ');
      s = s.replace(/\s+/g, ' ').trim();
      if (s && s !== this.t2s(q) && !this.has(s)) add(s, false, '对照表');
    }
    return out;
  },
  /* 问 Gemini：这个中文名在地图上最可能叫什么（最多 3 个） */
  async ai(q) {
    if (!aiOn() || CFG.cnAI === false) return [];
    const k = this.norm(q); if (this.aiCache[k]) return this.aiCache[k];
    const f = GPSS.fix, where = f ? '（用户现在大约在 ' + f.lat.toFixed(2) + ', ' + f.lng.toFixed(2) + ' 附近）' : '';
    const prompt = '用户在马来西亚' + where + '用中文搜索地点：「' + q + '」。\n请写出这个地点在 Google 地图 / OpenStreetMap 上最可能的英文或马来文名字，最多 3 个，最像的放第一个，每行一个，只写名字，不要编号、不要解释。'
      + '\n如果是「连锁店 + 地区」，写成「品牌 地区」（例如 McDonald\'s Cheras）。不知道就只回 ?';
    const r = await gemCall({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0, maxOutputTokens: 80 } }, { deadline: 9000, timeout: 6000 });
    if (!r || !r.text) return [];
    const t = r.text;
    const names = t.split(/\n/).map(x => x.replace(/^[\s\-*\d.、)）]+/, '').replace(/["“”]/g, '').trim()).filter(x => x && x !== '?' && !this.has(x) && x.length <= 80).slice(0, 3);
    this.aiCache[k] = names; const ks = Object.keys(this.aiCache); if (ks.length > 200) delete this.aiCache[ks[0]];
    store.set('cnAI', this.aiCache);
    return names;
  },
  /* 全部候选：学过的、对照表先（马上有），再加 Gemini 的 */
  async expand(q) {
    const out = this.local(q);
    if (!out.some(x => x.whole)) for (const en of await this.ai(q)) if (!out.some(x => x.en.toLowerCase() === en.toLowerCase())) out.push({ en, whole: true, src: 'Gemini', zh: q });
    return out.slice(0, 4);
  },
  label(zh, en) { return zh && en && this.has(zh) && !this.has(en) && this.norm(zh) !== this.norm(en) ? zh + '（' + en + '）' : (zh || en); }
};

const Share = {
  pending: null,
  ok(lat, lng) { return isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0); },
  dec(x) { let t = String(x || ''); for (let i = 0; i < 3; i++) { try { const d = decodeURIComponent(t.replace(/\+/g, ' ')); if (d === t) break; t = d; } catch (e) { break; } } return t; },
  /* 返回 { ll:[lat,lng] | null, name, query } */
  parse(p) {
    const raw = [p.text || ''].concat(p.urls || []), body = p.body || '';
    const all = raw.map(x => this.dec(x));
    const N = '(-?\\d{1,3}\\.\\d+)';
    const tries = [
      new RegExp('!3d' + N + '!4d' + N),                                              // 地点本身的坐标（最准）
      new RegExp('[?&](?:daddr|destination)=[^&#]*@' + N + '\\s*,\\s*' + N),             // Google 路线网址：终点 = 「地址 @纬度,经度」，@ 后面就是终点本身的坐标
      new RegExp('geo:' + N + ',' + N),
      new RegExp('[?&:](?:q|query|ll|daddr|destination|map|cp)=\\s*' + N + '\\s*[,~]\\s*\\+?' + N),   // 也包括 google.navigation:q=、waze://?ll=、HERE map=、Bing cp=纬~经
      new RegExp('[?&](?:m?lat|latitude)=' + N + '&(?:m?lon|lng|longitude)=' + N),               // OpenStreetMap mlat/mlon、华为 Petal 地图等 lat=&lon=
      new RegExp('#map=\\d+/' + N + '/' + N),                                                    // OpenStreetMap #map=17/纬/经
      new RegExp('here\\.com/[lp]/' + N + ',' + N),                                               // HERE WeGo
      new RegExp('/maps/(?:place|search|dir/[^/]*)/' + N + ',\\s*\\+?' + N),
      new RegExp('[?&/=]ll\\.' + N + ',\\s*' + N),                                      // Waze live-map：to=ll.3.1,101.6
      new RegExp('[?&](?:coordinate|latlng|location|to)=\\s*' + N + '\\s*,\\s*' + N),   // Apple 地图 coordinate=、其它

      new RegExp('^\\s*' + N + '\\s*,\\s*' + N + '\\s*$', 'm')                         // 纯坐标文字
    ];
    let ll = null;
    const find = (srcs, res) => { for (const re of res) for (const s of srcs) { const m = s.match(re); if (m && this.ok(+m[1], +m[2])) return [+m[1], +m[2]]; } return null; };
    ll = find(all, tries)                                              // 先看分享文字和跳转地址
      || this.dirDest(all)                                             // Google 路线网址 data=…!1d经!2d纬（最后一组是终点）
      || this.special(raw.concat(all))                                 // Waze 短链接（geohash）、Plus Code、度分秒
      || (body ? find([body], tries.slice(0, 1)) : null)              // 网页里的 !3d!4d（地点本身的坐标）
      || this.fromBody(body, all);                                     // Google 地点页：按地点编号在网页里找坐标
    // 不可靠的坐标：地图视野中心 @、sll=、center=、网页里的 lat/lng。Google 常常填的是「请求从哪里来」（平板在吉隆坡 → 一律吉隆坡），
    // 所以有地名时先按地名查，查不到才用它（以前直接用，结果每个地方都跑到吉隆坡市中心）
    const approx = ll ? null : (find(all, [new RegExp('[?&](?:sll|center)=\\s*' + N + '\\s*,\\s*' + N), new RegExp('@' + N + ',' + N)])
      || (body ? find([body], [new RegExp('center=' + N + '(?:%2C|,)' + N), new RegExp('"lat(?:itude)?"\\s*:\\s*' + N + '\\s*,\\s*"(?:lng|lon|longitude)"\\s*:\\s*' + N)]) : null));   // 最后才看网页内容
    // 名称：分享文字里第一行不是链接的内容 → /maps/place/名称/ → geo:…(名称) → q=地名
    let name = '', query = '';
    const lines = (p.text || '').split(/\n+/).map(x => x.trim()).filter(x => x && !/^(https?:|geo:)/i.test(x) && !/^-?\d+\.\d+\s*,/.test(x));
    if (lines.length) name = lines[0].replace(/https?:\/\/\S+/g, '').trim();
    if (/waze/i.test(p.text || '')) name = name.replace(/^.*?(?:drive to|navigate to|on my way to|驾车前往|开车去|导航到|导航至|前往)\s*/i, '');
    if (/\d°\s*\d|^[23456789CFGHJMPQRVWX]{4,8}\+/i.test(name) && ll) name = '';
    // WhatsApp 链接预览：「🔗 Rumah Pangsa Loke Yew Block 52 · 吉隆坡, 吉隆坡 | Google 地图」→ 名字 + 城市
    let area = '';
    name = name.replace(/^[^\p{L}\p{N}]+/u, '');
    { const cut = name.split(/\s*[|｜]\s*/)[0].split(/\s+[·•]\s+/); name = cut[0]; area = (cut[1] || '').split(/[,，]/)[0].trim(); }
    name = name.replace(/[:：]\s*$/, '').replace(/^(?:check out|看看)\s+/i, '').trim();
    for (const s of all) {
      if (!name) { const m = s.match(/\/maps\/place\/([^/@?]+)/); if (m && !/^-?\d+\.\d+,/.test(m[1])) name = m[1].trim(); }
      if (!name) { const m = s.match(/geo:[^?]*\?q=[^()]*\(([^)]+)\)/); if (m) name = m[1].trim(); }
      if (!query && !/share\.google/i.test(s)) { const m = s.match(/[?&](?:q|query|daddr|destination|address|to)=([^&#]+)/); if (m && !/^\s*-?\d+\.\d+\s*,/.test(m[1]) && !/^[A-Za-z0-9_-]{10,}$/.test(m[1].trim()) && !/^(?:place|ll)\./.test(m[1])) query = m[1].replace(/\(.*\)$/, '').trim(); }
    }
    if (!query && !ll) query = name || lines.join(' ');
    if (!ll && approx && !query) ll = approx;                          // 没有地名可查：只好用它
    return { ll, name: name.slice(0, 80), query: query.slice(0, 160), area, approx: ll ? null : approx };
  },
  /* Google 地点页（/maps/place/名字/data=…!1s0x…:0x…，网址里没有坐标）：坐标藏在网页内容里
     1) 预览图的大头针 markers=纬,经   2) 地点编号后面第一个 [null,null,纬,经]
     （不用网页的初始画面中心：那是 Google 按「平板在哪里」给的，不是地点） */
  fromBody(body, all) {
    if (!body) return null;
    const N = '(-?\\d{1,3}\\.\\d{3,})', here = TT.here();
    const okp = (a, b) => this.ok(a, b) && (!here || haversine(here, [a, b]) < 2500e3);   // 太离谱的（另一个国家）不要
    let m = body.match(new RegExp('markers=' + N + '(?:%2C|,)' + N)); if (m && okp(+m[1], +m[2])) return [+m[1], +m[2]];
    const ft = all.map(s => (s.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i) || [])[1]).find(Boolean);
    if (ft) {
      let i = body.indexOf(ft);
      while (i >= 0) {
        m = body.slice(i, i + 30000).match(new RegExp('\\[null,null,' + N + ',' + N + '\\]'));
        if (m && okp(+m[1], +m[2])) return [+m[1], +m[2]];
        i = body.indexOf(ft, i + ft.length);
      }
    }
    return null;
  },
  dirDest(all) {
    for (const s of all) { const ms = [...s.matchAll(/!1d(-?\d{1,3}\.\d+)!2d(-?\d{1,2}\.\d+)/g)]; if (ms.length) { const m = ms[ms.length - 1]; if (this.ok(+m[2], +m[1])) return [+m[2], +m[1]]; } }
    return null;
  },
  /* 没有普通坐标时再试：Waze 短链接 waze.com/ul/h + geohash、Plus Code（6PH57VP3+PR / 7VP3+PR 吉隆坡）、度分秒 3°08'51"N 101°42'45"E */
  special(all) {
    for (const s of all) {
      let m = s.match(/waze\.com\/ul\/h([0-9b-hjkmnp-z]{5,12})/i);
      if (m) { const g = this.geohash(m[1].toLowerCase()); if (g) return g; }
      m = s.match(/(\d{1,2})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]?\s*([NS])[\s,]*(\d{1,3})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]?\s*([EW])/i);
      if (m) { const la = (+m[1] + m[2] / 60 + m[3] / 3600) * (/s/i.test(m[4]) ? -1 : 1), lo = (+m[5] + m[6] / 60 + m[7] / 3600) * (/w/i.test(m[8]) ? -1 : 1); if (this.ok(la, lo)) return [la, lo]; }
      m = s.match(/(?:^|[^A-Z0-9])([23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3})(?![A-Z0-9])/i);
      if (m) { const r = this.olc(m[1].toUpperCase()); if (r && this.ok(r[0], r[1])) return r; }
    }
    return null;
  },
  geohash(h) {
    const B = '0123456789bcdefghjkmnpqrstuvwxyz'; let la = [-90, 90], lo = [-180, 180], even = true;
    for (const ch of h) { const v = B.indexOf(ch); if (v < 0) return null; for (let b = 4; b >= 0; b--) { const r = even ? lo : la, mid = (r[0] + r[1]) / 2; if ((v >> b) & 1) r[0] = mid; else r[1] = mid; even = !even; } }
    return [(la[0] + la[1]) / 2, (lo[0] + lo[1]) / 2];
  },
  olc(code) {
    const A = '23456789CFGHJMPQRVWX', R = [20, 1, 0.05, 0.0025, 0.000125], plus = code.indexOf('+');
    const dec = c => {
      c = c.replace('+', ''); let la = -90, lo = -180, rla = 20, rlo = 20;
      for (let i = 0; i < Math.min(10, c.length); i += 2) { rla = rlo = R[i / 2]; la += A.indexOf(c[i]) * rla; lo += A.indexOf(c[i + 1]) * rlo; }
      for (let i = 10; i < c.length; i++) { const d = A.indexOf(c[i]); rla /= 5; rlo /= 4; la += Math.floor(d / 4) * rla; lo += (d % 4) * rlo; }
      return [la + rla / 2, lo + rlo / 2];
    };
    if (plus === 8) return dec(code);
    if (plus < 2 || plus > 8 || plus % 2) return null;
    // 短码：用现在的位置（没有就用地图中心）补回前面几位，再取最近的那一格
    const f = GPSS.fix, ref = f ? [f.lat, f.lng] : [MapView.view.lat, MapView.view.lng];
    const pad = 8 - plus, res = Math.pow(20, 2 - pad / 2);
    let la = ref[0] + 90, lo = ref[1] + 180, pre = '';
    for (let i = 0; i < pad / 2; i++) { const a = Math.floor(la / R[i]), b = Math.floor(lo / R[i]); pre += A[a] + A[b]; la -= a * R[i]; lo -= b * R[i]; }
    const c = dec(pre + code);
    if (ref[0] + res / 2 < c[0] && c[0] - res >= -90) c[0] -= res; else if (ref[0] - res / 2 > c[0] && c[0] + res <= 90) c[0] += res;
    if (ref[1] + res / 2 < c[1]) c[1] -= res; else if (ref[1] - res / 2 > c[1]) c[1] += res;
    return c;
  },
  /* 「最近一次分享」里记下每一步（截图给我就知道卡在哪） */
  step(t) {
    this._steps = (this._steps || []).concat([new Date().toTimeString().slice(0, 8) + ' ' + t]).slice(-14);
    const x = store.get('lastShare', null); if (x) { x.steps = this._steps; store.set('lastShare', x); }
  },
  async lookup(q, near) {
    if (!q) return null;
    const L = CnName.has(q) && CnName.learned(q);
    if (L && L.ll) { this.step('学过的：「' + q + '」= ' + L.en); return { name: L.en, ll: L.ll, src: '学过的', en: L.en }; }
    const tries = [{ en: q }];
    if (CnName.has(q)) { const c = await CnName.expand(q); c.forEach(x => tries.push(x)); this.step('中文名「' + q + '」→ ' + (c.length ? c.map(x => x.en + '（' + x.src + '）').join('、') : '没有对应的英文名')); }
    for (const t of tries) {
      let hit = await this.lookup1(t.en, near);
      if (!hit && /[,，]/.test(t.en)) hit = await this.lookup1(t.en.split(/[,，]/)[0].trim(), near);   // 「Heryna Homestay, KM20, …」查不到：只用第一段再查
      this.step('按地名「' + t.en + '」查：' + (hit ? hit.src + ' 找到 ' + hit.name : '都没找到'));
      if (hit) { if (t.en !== q) hit.en = hit.name; return hit; }
    }
    return null;
  },
  /* 查到的名字要和要找的对得上（共用的字 / 词够多），不然宁可不用，免得把附近不相干的地方当成目的地 */
  same(q, name) {
    const n = x => String(x || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim();
    const a = n(q.split(/[,，]/)[0]), b = n(name); if (!a || !b) return false;
    const cjk = x => (x.match(/[\u4e00-\u9fff]/g) || []);
    const ca = cjk(a); if (ca.length >= 2) { const cb = new Set(cjk(b)); const hit = ca.filter(c => cb.has(c)).length; return hit >= Math.min(3, Math.ceil(ca.length * 0.5)); }
    const wa = a.split(' ').filter(w => w.length >= 3 && !/^(jalan|lorong|taman|the|and|sdn|bhd|kedai)$/.test(w)), wb = new Set(b.split(' '));
    if (!wa.length) return a.replace(/ /g, '') === b.replace(/ /g, '');
    // 品牌词（去掉 cafe / coffee / restaurant 这类通用词后的第一个词）必须对得上，不然「Boom Town Cafe」会对到「BB Town Cafe」
    const GEN = /^(cafe|coffee|restaurant|restoran|kopitiam|bistro|bar|shop|store|mall|hotel|food|bakery|kitchen|house|resort|homestay|stall|warung)$/;
    const brand = wa.find(w => !GEN.test(w));
    if (brand && !(wb.has(brand) || b.includes(brand))) return false;
    return wa.filter(w => wb.has(w) || b.includes(w)).length >= Math.min(2, wa.length);
  },
  async lookup1(q, near) {
    const hit = await this.lookup0(q, near);
    return hit && this.same(q, hit.name) ? hit : null;
  },
  async lookup0(q, near) {
    const f = GPSS.fix;
    // 设置 → 地图 →「找位置的方法」打勾的才用
    // TomTom 比 Foursquare 准（马来西亚的地址、店名），先问它；每个来源拿前几个，挑最像的那个
    const best = (arr, src) => { const r = rankPlaces(q, (arr || []).filter(x => this.same(q, x.name) || this.same(q, x.sub || '')))[0]; return r ? { name: r.name, ll: r.ll, src } : null; };
    if (TT.on() && CFG.findTt !== false) { try { const h = best(await TT.search(q, { limit: 5, ms: 8000 }), 'TomTom'); if (h) return h; } catch (e) {} }
    if (FSQ.on() && CFG.findFsq !== false) { try { const h = best(await FSQ.search(q), 'Foursquare'); if (h) return h; } catch (e) {} }
    if (CFG.findOsm === false) return null;
    const tries = [
      () => NOMINATIM + '?format=jsonv2&limit=1&accept-language=zh-CN,en&q=' + encodeURIComponent(q) + (f ? '&viewbox=' + [f.lng - 1.5, f.lat + 1.5, f.lng + 1.5, f.lat - 1.5].join(',') : ''),
      () => PHOTON + '?limit=1&q=' + encodeURIComponent(q) + (f ? '&lat=' + f.lat.toFixed(3) + '&lon=' + f.lng.toFixed(3) : '')
    ];
    for (const t of tries) {
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 9000);
        const r = await fetch(t(), { signal: ctl.signal, headers: { Accept: 'application/json' } }); clearTimeout(to);
        const j = await r.json();
        if (Array.isArray(j) && j[0]) return { name: (j[0].name || j[0].display_name || q).split(',')[0], ll: [+j[0].lat, +j[0].lon], src: 'OpenStreetMap' };
        const ft = j && j.features && j.features[0];
        if (ft && ft.geometry) return { name: (ft.properties || {}).name || q, ll: [ft.geometry.coordinates[1], ft.geometry.coordinates[0]], src: 'OpenStreetMap' };
      } catch (e) {}
    }
    return null;
  },
  /* 看起来像地址：马来西亚邮编 + 地名、或「Jalan / Lorong / Taman …,」、或结尾是 Malaysia */
  looksAddr(t) { t = String(t || ''); return /\b\d{5}\s+[A-Za-z]{3,}/.test(t) || /\b(Jalan|Jln|Lorong|Lrg|Persiaran|Lingkaran|Lebuhraya|Taman|Tmn|Bandar)\s+[^,\n]{2,40},\s*\S/i.test(t) || /,\s*(Malaysia|马来西亚)\s*$/i.test(t); },
  looksShared(q) { return /https?:\/\/|geo:/i.test(q) || /^\s*-?\d{1,2}\.\d+\s*,\s*-?\d{1,3}\.\d+\s*$/.test(q) || /\d°\s*\d/.test(q) || /(?:^|\s)[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}(?:\s|$)/i.test(q); },
  receive(p) {
    p = p || {};
    if (!p.webTried && !p.found) { this._steps = this._keep || []; this._keep = null; }
    const r = this.parse(p);
    if (p && (p.urls || []).length) {
      const b = p.body || '', ft = (p.urls || []).map(s => (this.dec(s).match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i) || [])[1]).find(Boolean), fi = ft ? b.indexOf(ft) : -1, ai = b.indexOf('APP_INITIALIZATION_STATE');
      const snip = [fi >= 0 ? '编号后：' + b.slice(fi, fi + 220) : (ft ? '网页里找不到地点编号' : ''), ai >= 0 ? '初始：' + b.slice(ai, ai + 90) : ''].filter(Boolean).join('\n');
      store.set('lastShare', { at: Date.now(), text: String(p.text || '').slice(0, 300), urls: (p.urls || []).slice(0, 8).map(u => String(u).slice(0, 300)), ll: r.ll, name: r.name, query: r.query, body: b.length, snip, steps: (this._steps || []).slice() });
    }
    { const fav = ((p && p.text) || '').match(/[?&]favorite=(home|work)/i); if (!r.ll && fav) { const P = fav[1].toLowerCase() === 'home' ? CFG.home : CFG.work; if (P && P.ll) { r.ll = P.ll; r.name = r.name || (fav[1].toLowerCase() === 'home' ? '住宅' : '公司'); } } }
    // Google 的链接（google.com/maps、share.google、maps.app.goo.gl…）：先让 APK 开个看不见的浏览器把 Google 地图跑完，拿地点本身的坐标（最多 20 秒）；跑不出来才用下面原来的找坐标和按地名查
    const all = (p.urls || []).concat(String(p.text || '').match(/https?:\/\/\S+/g) || []);
    const isG = u => /^https?:\/\/([a-z0-9-]+\.)*(google\.[a-z.]+\/maps|goo\.gl|share\.google|g\.co|goo\.gle|g\.page)/i.test(u);
    const gurl = all.slice().reverse().find(u => /^https:\/\/(www\.)?google\.[a-z.]+\/maps\//.test(u)) || all.find(isG);
    const b = BRIDGE(), zh0 = p.zh || (CnName.has(r.name) ? r.name : CnName.has(r.query) ? r.query : '');
    // 朋友直接打地址（「Lingkaran SV, Sunway Velocity, 55100 Kuala Lumpur」）：拿去 Google 地图搜，同样等它给坐标
    const gq = gurl || (!r.ll && r.query && this.looksAddr(r.query) ? 'https://www.google.com/maps/search/' + encodeURIComponent(r.query) : '');
    // 网址里已经有地点本身的坐标（!3d!4d、/place/纬度,经度、q=纬度,经度）就不用等隐形窗口
    const reliable = all.some(s => { const d = this.dec(s); return /!3d-?\d+\.\d+!4d-?\d+\.\d+/.test(d) || /\/maps\/place\/-?\d+\.\d+,-?\d+\.\d+/.test(d) || /[?&](?:q|query|destination|daddr)=-?\d+\.\d+(?:,|%2C)-?\d+\.\d+/i.test(d) || /[?&](?:daddr|destination)=[^&#]*@-?\d+\.\d+,-?\d+\.\d+/i.test(d); });
    // 搜索页（share.google 跳过去的是 Google 网页搜索，不是地图页）：弹出小浏览器，请你点一下地图 / 路线，
    // APK 拦住那个跳转（不让它去开 Google 地图 app），把地图链接交回来，走原来的流程
    const searchU = all.slice().reverse().find(u => /^https:\/\/(www\.)?google\.[a-z.]+\/search\?/.test(u));
    const gIsMap = !!gurl && /^https:\/\/(www\.)?google\.[a-z.]+\/maps\//.test(gurl);
    if (!p.browsed && !reliable && !gIsMap && CFG.findGweb !== false && b && b.openShareBrowser && (searchU || (gurl && /share\.google/i.test(gurl)))) {
      const id = 'b' + Date.now(), bu = searchU || gurl;
      const hasNm = !!String(p.text || '').replace(/https?:\/\/\S+/g, '').trim();
      let nm = hasNm ? String(p.text || '').replace(/https?:\/\/\S+/g, '').trim() : '';
      if (!nm && searchU) { try { nm = decodeURIComponent((searchU.match(/[?&]q=([^&]+)/) || [])[1] || '').replace(/\+/g, ' ').trim(); } catch (e) { nm = ''; } }
      this.step('小浏览器：打开搜索页，等你点地图或路线');
      toast('请在页面里点地图或「路线」', 3000);
      window.onShareBrowser = (rid, url, seen) => {
        if (rid !== id) return; window.onShareBrowser = null;
        (seen || []).slice(-6).forEach(s => this.step('小浏览器：看到 ' + String(s).slice(0, 140)));
        if (url) {
          this.step('小浏览器：拿到 ' + String(url).slice(0, 140));
          this._keep = (this._steps || []).slice();
          try { b.resolveShared((nm ? nm + '\n' : '') + url); return; } catch (e) { this._keep = null; this.step('小浏览器：交回失败 ' + e.message); }
        } else this.step('小浏览器：没点就关了，改用地名查');
        this.receive(Object.assign({}, p, { text: hasNm ? p.text : (nm ? nm + '\n' + (p.text || '') : p.text), webTried: true, browsed: true, zh: zh0 }));
      };
      try { b.openShareBrowser(id, bu); return; } catch (e) { window.onShareBrowser = null; this.step('小浏览器：打不开 ' + e.message); }
    }
    if (gq && !p.webTried && !reliable) {
      if (CFG.findGweb === false) this.step('Google 网页：设置里没勾，跳过');
      else if (!b || !b.resolveMapsWeb) this.step('Google 网页：要在平板 APK 里才能用');
      else {
        const id = 'm' + Date.now(), t0 = Date.now(), sec = () => Math.round((Date.now() - t0) / 1000);
        this.step('Google 网页：开始跑 ' + gq.slice(0, 80));
        clearInterval(this._gT); toast('正在向 Google 地图确认位置…', 1500);
        this._gT = setInterval(() => toast('正在向 Google 地图确认位置… ' + sec() + ' 秒', 1300), 1000);
        window.onMapsResolved = (rid, url) => {
          if (rid !== id) return; window.onMapsResolved = null; clearInterval(this._gT);
          this.step('Google 网页：' + (url ? sec() + ' 秒拿到坐标' : sec() + ' 秒没拿到坐标，改用地名查'));
          this.receive(Object.assign({}, p, { webTried: true, zh: zh0, urls: url ? (p.urls || []).concat([url]) : p.urls }));
        };
        try { b.resolveMapsWeb(id, gq); return; } catch (e) { clearInterval(this._gT); this.step('Google 网页：打不开 ' + e.message); }
      }
    }
    if (!r.ll && !r.query) { toast('收到的分享里没有找到地点', 2600); return; }
    if (!r.ll) {
      // 链接里没有坐标（Google 短链接常这样）：先在后台按地名查一下，查到就照样在主页显示，查不到才去地图页搜索
      this.lookup(r.query, r.approx).then(hit => {
        if (hit) this.receive({ text: (zh0 || r.name || hit.name) + '\n' + hit.ll[0] + ',' + hit.ll[1], urls: [], found: true, zh: zh0, en: hit.en || (CnName.has(hit.name) ? '' : hit.name) });
        else if (r.area && !this._area) { this._area = 1; this.lookup(r.query + ' ' + r.area).then(h2 => { this._area = 0; if (h2) this.receive({ text: (r.name || h2.name) + '\n' + h2.ll[0] + ',' + h2.ll[1], urls: [] }); else { if (Pages.cur !== 'map') Pages.go('map'); toast('没找到坐标，按地名搜索：' + r.query, 2600); $('q').value = r.query; Nav.search(r.query); } }); }
        else { if (Pages.cur !== 'map') Pages.go('map'); toast('没找到坐标，按地名搜索：' + r.query, 2600); $('q').value = r.query; Nav.search(r.query); }
      });
      return;
    }
    if (Pages.cur !== 'map') Pages.go('map');                                // 收到地点直接去地图页看路线
    if (Nav.state === 'active') Nav.end(true);
    Nav.fromShare = true;
    let name = r.name || r.query || '分享的地点';
    { const zh = p.zh || (CnName.has(name) ? name : ''), en = p.en || (!CnName.has(name) ? name : ''); if (zh && en) { name = CnName.label(zh, en); CnName.learn(zh, en, r.ll); } }   // 「双威伟乐城（Sunway Velocity Mall）」，顺便记住
    this.step('结果：' + name + ' ' + r.ll.map(v => (+v).toFixed(5)).join(','));
    toast('收到地点：' + name, 2400);
    $('results').classList.remove('show');
    if (GPSS.fix) { this.pending = null; setTimeout(() => Nav.preview(name, r.ll), 400); }
    else { this.pending = { name, ll: r.ll }; MapView.setDest(r.ll); setTimeout(() => MapView.fit([r.ll]), 400); toast('收到「' + name + '」，等定位成功后显示路线', 3000); }
  },
  /* 搜索框里贴链接 / 坐标也走这里 */
  fromText(t) {
    const b = BRIDGE();
    if (/https?:\/\//i.test(t) && b && b.resolveShared) { toast('正在解析链接…'); try { b.resolveShared(t); return; } catch (e) {} }
    this.receive({ text: t, urls: [] });
  }
};
/* =====================================================================
   手机分享 → ntfy 转发 → 平板（像特斯拉 App 的「发送到车」）
   · 手机装 ntfy，Google 地图「分享」→ ntfy → 选本机的频道；平板一直连着这个频道，收到就出路线
   · ntfy.sh 是开源的推送转发服务，免费；以后可以换成自己架的 ntfy 服务器（设置里改地址）
   ===================================================================== */
const Relay = {
  es: null, state: 'off', seen: new Set(store.get('relaySeen', [])),
  url() { return (CFG.relayServer || 'https://ntfy.sh').replace(/\/+$/, '') + '/' + encodeURIComponent(CFG.relayTopic) + '/sse'; },
  setState(s) { this.state = s; const el = document.getElementById('relayState'); if (el) el.textContent = { on: '已连接', wait: '连接中…', off: '已关闭', err: '连不上，自动重试中' }[s] || s; },
  connect() {
    this.close();
    if (!CFG.relayOn || !CFG.relayTopic || typeof EventSource === 'undefined') { this.setState('off'); return; }
    this.setState('wait');
    try { this.es = new EventSource(this.url()); } catch (e) { this.setState('err'); return; }
    this.es.onopen = () => this.setState('on');
    this.es.onerror = () => this.setState('err');                       // EventSource 会自己重连
    this.es.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m || m.event !== 'message' || !m.message || this.seen.has(m.id)) return;
      this.seen.add(m.id); store.set('relaySeen', [...this.seen].slice(-30));
      if (m.time && Date.now() / 1000 - m.time > 600) return;            // 超过 10 分钟的旧消息不处理
      const text = (m.title ? m.title + '\n' : '') + m.message;
      toast('手机发来地点', 1800);
      Share.fromText(text);
    };
  },
  close() { if (this.es) { try { this.es.close(); } catch (e) {} this.es = null; } }
};
/* =====================================================================
   WhatsApp / 微信 发来的地点：朋友照平常在 Google 地图 / Waze 按「分享」→ WhatsApp 或微信 → 选你
   · 平板登录同一个 WhatsApp（关联设备）/ 微信，收到消息时本 app 看通知，里面有地图链接、坐标、📍位置 才弹卡片
   · 按「看路线」才出路线；不存、不上传任何聊天内容
   ===================================================================== */
var Chat = {
  APPS: { 'com.whatsapp': 'WhatsApp', 'com.whatsapp.w4b': 'WhatsApp', 'com.tencent.mm': '微信' },
  got(m) {
    if (!m || !m.text || CFG.chatPlaces === false) return;
    if (m.at && Date.now() - m.at > 15 * 60e3) return;
    const app = this.APPS[m.app] || '聊天';
    let who = String(m.from || '').trim(), text = String(m.text).slice(0, 2000);
    if (!who || /^(whatsapp|whatsapp business|微信|wechat)$/i.test(who)) {                 // 汇总通知：发送人在内容前面「Mother: …」
      const g = text.match(/^([^:：\n]{1,40})[:：]\s*([\s\S]+)$/); if (g && !/^https?$/i.test(g[1].trim())) { who = g[1].trim(); text = g[2].trim(); }
    }
    who = who || '朋友';
    if (ChatBox.take(Object.assign({}, m, { from: who, text, place: true }))) return;   // 聊天框开着 / 连续来很多条：放进聊天框
    const isAddr = !/https?:\/\/|geo:/i.test(text) && Share.looksAddr(text);
    const head = '📍 ' + who + (m.group ? '（' + m.group + '）' : '') + ' 在 ' + app + ' 发来' + (isAddr ? '地址' : '地点');
    // 只有「📍 位置」没有链接：WhatsApp / 微信 自己的定位，通知里没有坐标；有店名就用店名搜
    const pin = /^(?:📍|\[位置]|\[Location])/i.test(text) && !/https?:\/\//i.test(text);
    const name = pin ? text.replace(/^(?:📍|\[位置]|\[Location])\s*/i, '').replace(/^(?:位置|Location|Live location|实时位置|共享实时位置|当前位置|Current location)$/i, '').trim() : '';
    const open = { t: '打开 ' + app + ' 看', run: () => openChat(m) };
    try { chime('turn'); } catch (e) {}
    if (pin && !name) { Ask.show(head, app + ' 自己的定位没有给坐标，要在 ' + app + ' 里看。下次请朋友在 Google 地图 / Waze 按「分享」发给你，就能直接导航。', [open, { t: '知道了' }]); return; }
    Ask.show(head, text.length > 160 ? text.slice(0, 160) + '…' : text, [
      { t: pin ? '搜索「' + name.slice(0, 24) + '」' : '看路线', pri: true, auto: 5000, run: () => Share.fromText(pin ? name : text) },
      open, { t: '不用了' }
    ]);
  }
};
/* 打开那个人的对话（通知自带的动作），不行就只打开 WhatsApp / 微信 */
function openChat(m) {
  const b = BRIDGE(); let ok = false;
  try { ok = !!(m && m.id && b && b.chatOpen && b.chatOpen(m.id)); } catch (e) {}
  if (!ok && b && b.openApp) try { b.openApp(m.app); } catch (e) {}
}
window.onChatPlace = j => { try { Chat.got(typeof j === 'string' ? JSON.parse(j) : j); } catch (e) {} };
window.onSharedPlace = p => { try { Share.receive(typeof p === 'string' ? JSON.parse(p) : p); } catch (e) { toast('分享的地点解析失败'); } };
GPS.onFix(() => { if (Share.pending && Nav.state === 'idle') { const s = Share.pending; Share.pending = null; Nav.fromShare = true; Nav.preview(s.name, s.ll); } });

/* ---- 事件 ---- */
/* 检查密钥：照输入框里现在的字，向对方服务问一次，成功、失败和原因都写在输入框下面（没按保存也能查） */
const KeyCheck = {
  has(id) { return !!this.T[id]; },
  why(r, what) {
    if (r.status === 401) return '密钥不对（复制时有没有少一段、多空格？）';
    if (r.status === 403) return '这个密钥没开' + (what || '这项服务') + '，或没有权限';
    if (r.status === 429) return '今天或这个月的次数用完了';
    if (r.status === 400) return '密钥不对或格式错';
    return '出错了（' + r.status + '）';
  },
  async one(name, url, o, what) {
    try { const r = await xfetch(url, Object.assign({ ms: 10000 }, o || {})); return r.ok ? [true, name + '：可以用'] : [false, name + '：' + this.why(r, what || name)]; }
    catch (e) { return [false, name + '：连不上（' + (e && e.message === 'timeout' ? '超时' : '网络不好或被挡住') + '）']; }
  },
  T: {
    tomtomKey: k => Promise.all([
      KeyCheck.one('搜索', 'https://api.tomtom.com/search/2/search/cafe.json?key=' + encodeURIComponent(k) + '&limit=1&countrySet=MY', 0, 'Search（搜索）'),
      KeyCheck.one('路况', 'https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point=3.1390,101.6869&key=' + encodeURIComponent(k), 0, 'Traffic（路况）'),
      KeyCheck.one('路线', 'https://api.tomtom.com/routing/1/calculateRoute/3.1390,101.6869:3.1579,101.7116/json?key=' + encodeURIComponent(k), 0, 'Routing（路线）')]),
    hereKey: k => Promise.all([KeyCheck.one('搜索', 'https://discover.search.hereapi.com/v1/discover?at=3.139,101.6869&limit=1&q=cafe&apiKey=' + encodeURIComponent(k))]),
    fsqKey: k => Promise.all([KeyCheck.one('搜索', 'https://places-api.foursquare.com/places/search?' + new URLSearchParams({ query: 'cafe', ll: '3.139,101.6869', limit: 1 }), { headers: { Authorization: 'Bearer ' + k, 'X-Places-Api-Version': '2025-06-17' } })]),
    googleKey: k => Promise.all([KeyCheck.one('地点搜索（会用掉 1 次）', 'https://places.googleapis.com/v1/places:searchText', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': k, 'X-Goog-FieldMask': 'places.id' }, body: JSON.stringify({ textQuery: 'cafe', maxResultCount: 1, regionCode: 'MY' }) }, 'Places API (New)，或还没绑结算账号')]),
    mapillaryToken: k => Promise.all([KeyCheck.one('街景', 'https://graph.mapillary.com/images?access_token=' + encodeURIComponent(k) + '&fields=id&limit=1&bbox=101.68,3.13,101.69,3.14')]),
    geminiKey: k => Promise.all([KeyCheck.one('Gemini', 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=' + encodeURIComponent(k))]),
    groqKey: k => Promise.all([KeyCheck.one('Groq', 'https://api.groq.com/openai/v1/models', { headers: { Authorization: 'Bearer ' + k } })]),
    ghKey: k => Promise.all([KeyCheck.one('GitHub AI（会用掉 1 次）', 'https://models.github.ai/inference/chat/completions', { method: 'POST', ms: 15000, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + k }, body: JSON.stringify({ model: 'openai/gpt-4.1-mini', messages: [{ role: 'user', content: 'hi' }], max_tokens: 1 }) }, 'Models 权限')]),
    wazeKey: async k => {
      if (!confirm('检查会用掉 1 次免费额度（每月 50 次），继续？')) return [[false, '没有检查']];
      const r = await KeyCheck.one('Waze 事件', (String(CFG.wazeUrl || '').trim() || Waze.URL) + '?bottom_left=3.10,101.65&top_right=3.20,101.75&max_alerts=1', { headers: { 'x-api-key': k, Accept: 'application/json' }, ms: 15000 }, '这个服务，或还没订阅免费方案');
      return [r];
    }
  },
  async run(id, root) {
    const inp = root.querySelector('[data-in="' + id + '"]'), out = $('kres-' + id), btn = root.querySelector('[data-kchk="' + id + '"]');
    const k = String(inp && inp.value || '').trim();
    out.style.display = '';
    if (!k) { out.innerHTML = '❌ 这一栏还没填'; return; }
    if (/\s/.test(k) || /[\u4e00-\u9fff]/.test(k)) { out.innerHTML = '❌ 密钥里有空格或中文，应该是一长串字母数字，请重新复制'; return; }
    out.textContent = '检查中…'; if (btn) btn.disabled = true;
    try {
      const rs = await this.T[id](k);
      out.innerHTML = rs.map(r => (r[0] ? '✅ ' : '❌ ') + esc(r[1])).join('<br>') + (rs.every(r => r[0]) ? '<br>密钥没问题。记得按保存。' : '');
    } catch (e) { out.innerHTML = '❌ 检查没成功：' + esc(e && e.message || e); }
    if (btn) btn.disabled = false;
  }
};
function doSearch() { const v = $('q').value; if (Share.looksShared(v)) Share.fromText(v); else Nav.search(v); }
$('qGo').addEventListener('click', doSearch);
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(Nav._sugT); doSearch(); } });
$('q').addEventListener('input', () => {
  clearTimeout(Nav._sugT);
  const v = $('q').value.trim();
  if (!v) { if (Nav._sugCtl) Nav._sugCtl.abort(); Places.showPanel(); return; }
  if (Share.looksShared(v)) return;
  { const mine = Places.mine(v); if (mine.length) Nav.showResults(mine, v.length >= 2); }   // 常去 / 收藏的先出来，不用等网络
  if (v.length < 2) return;
  Nav._sugT = setTimeout(() => Nav.suggest(v), 300);                                  // 停手 0.3 秒再查，不是每个字都发请求
});
$('qClr').addEventListener('click', () => { $('q').value = ''; clearTimeout(Nav._sugT); Places.showPanel(); $('q').focus(); });
$('results').addEventListener('click', e => {
  if (e.target.closest('[data-here]')) { e.stopPropagation(); if (Nav._hereRun && HERE.can()) Nav._hereRun(); return; }
  const hx = e.target.closest('[data-hx],[data-hn]');
  if (hx) {                                                        // ✕：这个地方已经没了
    e.stopPropagation();
    const near = hx.dataset.hn != null, p = near ? Nearby.list[+hx.dataset.hn] : (Nav.lastResults || [])[+hx.dataset.hx]; if (!p) return;
    const srcs = ((p.info && p.info.srcs) || [p.info && p.info.src]).filter(Boolean).map(x => SRC_LBL[x] || x).join('、');
    Ask.show('「' + p.name + '」已经没了？', '以后' + (srcs ? '从 ' + srcs + ' ' : '') + '查到的这一笔不再显示（其它来源不受影响）。设置 → 地图导航 可以还原。', [
      { t: '不再显示', pri: true, run: () => { Hidden.hide(p); hx.closest('.it').remove(); if (near) Nearby.list = Nearby.list.filter(x => x !== p); toast('已隐藏「' + p.name + '」', 2000); } },
      { t: '取消' }]);
    return;
  }
  const ni = e.target.closest('[data-ni]'); if (ni) { if (+ni.dataset.ni >= 0) Nearby.pick(+ni.dataset.ni); return; }
  if (Places.onClick(e)) return;
  const it = e.target.closest('.it'); if (it) Nav.pick(+it.dataset.i);
});
$('q').addEventListener('focus', () => { if (!$('q').value.trim()) Places.showPanel(); });

/* =====================================================================
   搜索框没打字时的列表（像 Google 地图）：住宅 / 公司、收藏、最近
   · 最近：出过路线的地点（搜索、分享、收藏都算），最新在前，最多 20 个
   · 收藏：路线预览卡上点 ☆ 收藏 / 取消
   ===================================================================== */
/* =====================================================================
   附近：点分类按钮 → 用 OpenStreetMap 的 Overpass 服务找附近 3 公里（太少就 8 公里）
   → 地图上插图钉 + 列表按距离排；点一个就出路线预览。再点同一个按钮 = 清掉
   ===================================================================== */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const CATS = [
  { k: 'fuel', n: '油站', tt: '7311', en: 'petrol station', q: 'nwr["amenity"="fuel"]', ico: '<path d="M4 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15M3 20h12M6 8h6M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3"/>' },
  { k: 'parking', n: '停车场', tt: '7369,7313', en: 'parking', q: 'nwr["amenity"="parking"]', ico: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3"/>' },
  { k: 'food', n: '餐厅', tt: '7315', en: 'restaurant', q: 'nwr["amenity"~"^(restaurant|fast_food|food_court)$"]', ico: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2-3 5s1 4 3 4v9"/>' },
  { k: 'cafe', n: '咖啡', tt: '9376', en: 'cafe', q: 'nwr["amenity"="cafe"]', ico: '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3v3M12 3v3"/>' },
  { k: 'hotel', n: '酒店', tt: '7314', en: 'hotel', q: 'nwr["tourism"~"^(hotel|motel|guest_house|hostel)$"]', ico: '<path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11" r="2"/>' },
  { k: 'shop', n: '超市', tt: '7332', en: 'supermarket', q: 'nwr["shop"~"^(supermarket|convenience)$"]', ico: '<path d="M3 4h2l2.4 11h11l2-8H6.2"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>' },
  { k: 'atm', n: 'ATM', tt: '7397', en: 'atm', q: 'nwr["amenity"="atm"];nwr["amenity"="bank"]["atm"="yes"]', ico: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M7 15h3"/>' }
];
const Nearby = {
  cat: null, list: [], ctl: null,
  render() { $('cats').innerHTML = CATS.map(c => '<button class="cat glass' + (this.cat === c.k ? ' on' : '') + '" data-cat="' + c.k + '">' + EventIcons.or(c.k, c.ico) + c.n + '</button>').join(''); },
  clear() { this.cat = null; this.list = []; if (this.ctl) this.ctl.abort(); MapView.setPois(null); this.render(); if ($('results').querySelector('[data-ni]')) $('results').classList.remove('show'); },
  async query(c, center, r) {
    const parts = c.q.split(';').map(x => x + '(around:' + r + ',' + center[0].toFixed(5) + ',' + center[1].toFixed(5) + ');').join('');
    const body = 'data=' + encodeURIComponent('[out:json][timeout:15];(' + parts + ');out center 80;');
    let last;
    const outer = this.ctl;
    for (const url of OVERPASS) {
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000), stop = () => ctl.abort();
      outer.signal.addEventListener('abort', stop);
      try {
        const res = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return (await res.json()).elements || [];
      } catch (e) { last = e; if (outer.signal.aborted) throw e; }      // 这台超时 / 忙：换下一台（以前超时就整个放弃）
      finally { clearTimeout(to); outer.signal.removeEventListener('abort', stop); }
    }
    throw last;
  },
  async open(k) {
    if (this.cat === k) { this.clear(); return; }
    const c = CATS.find(x => x.k === k); if (!c) return;
    if (this.ctl) this.ctl.abort(); const ctl = this.ctl = new AbortController();
    this.cat = k; this.render();
    const f = GPSS.fix, center = f ? [f.lat, f.lng] : [MapView.view.lat, MapView.view.lng];
    const box = $('results'); box.classList.add('show'); box.innerHTML = '<div class="msg ld" data-ni="-1">正在找附近的' + c.n + '…</div>';
    // TomTom 和 OpenStreetMap 同时查：谁先回来先显示，另一边到了再合并（TomTom 快，OpenStreetMap 全 —— 第一版只用 OpenStreetMap 时油站很全）
    const fromTT = async () => {
      if (!TT.on() || !c.tt) return [];
      let r = await TT.nearby(c.tt, center, 3000, 50, ctl.signal);
      if (r.length < 4) r = await TT.nearby(c.tt, center, 8000, 50, ctl.signal);
      return r.map(x => ({ name: x.name, sub: [x.info.brand && x.info.brand !== x.name ? x.info.brand : '', x.sub].filter(Boolean).join(' · '), ll: x.ll, info: x.info }));
    };
    const fromOSM = async () => {
      let els = await this.query(c, center, 3000);
      if (els.length < 4) els = await this.query(c, center, 8000);
      return els.map(e => {
        const t = e.tags || {}, ll = [e.lat != null ? e.lat : e.center && e.center.lat, e.lon != null ? e.lon : e.center && e.center.lon];
        const name = t['name:zh'] || t.name || t.brand || c.n;
        return { name, sub: [t.brand && t.brand !== name ? t.brand : '', t['addr:street'], t['addr:city']].filter(Boolean).join(' · '), ll,
          info: { src: 'osm', brand: t.brand || '', phone: t.phone || '', hoursText: t.opening_hours || '' } };
      }).filter(x => isFinite(x.ll[0]) && isFinite(x.ll[1]));
    };
    // 五个来源一起找（填了密钥的才找）：Google、TomTom、HERE、Foursquare、OpenStreetMap，重复的合并
    const extra = { g: GG.on() && GG.can() ? () => GG.nearby(k, center, 5000, ctl.signal) : null, h: HERE.on() && !TT.on() ? () => HERE.nearby(k, center, 5000, ctl.signal) : null, f: FSQ.on() ? () => FSQ.nearby(k, center, 5000, ctl.signal) : null };
    const parts = { tt: null, osm: null }; Object.keys(extra).forEach(x => { if (extra[x]) parts[x] = null; }); let fitted = false;
    const show = () => {
      if (this.cat !== k || ctl.signal.aborted) return;
      const pending = Object.keys(parts).some(x => !x.endsWith('Err') && parts[x] === null);
      this.list = mergePlaces([parts.g || [], parts.tt || [], parts.h || [], parts.f || [], parts.osm || []], center, true).slice(0, 40);
      if (!this.list.length) {
        if (!pending) {
          box.innerHTML = '<div class="msg" data-ni="-1">' + (parts.ttErr && parts.osmErr ? '找不到：' + (navigator.onLine === false ? '没有网络' : '服务器忙，稍后再试') : '附近 8 公里内没找到' + c.n) + '</div>';
          MapView.setPois(null);
        }
        return;
      }
      box.innerHTML = this.list.map((x, i) => '<div class="it" data-ni="' + i + '"><b><button class="hidex" data-hn="' + i + '" aria-label="已经没了">✕</button><span class="dist">' + fmtDist(x.d) + '</span>' + srcTags(x) + esc(x.name) + '</b>' + (x.sub ? '<span>' + esc(x.sub) + '</span>' : '') + '</div>').join('')
        + (pending ? '<div class="msg ld" data-ni="-1">还在找更多…</div>' : '');
      MapView.setPois(this.list.map(x => ({ ll: x.ll, label: x.name, evi: c.k })), c.ico, i => this.pick(i));
      if (!fitted) { fitted = true; MapView.fit(this.list.slice(0, 12).map(x => x.ll).concat([center]), 90); }
    };
    const run = (key, fn) => fn().then(r => { parts[key] = r; }, e => { parts[key] = []; parts[key + 'Err'] = e; }).then(show);
    await Promise.all([run('tt', fromTT), run('osm', fromOSM)].concat(Object.keys(extra).filter(x => extra[x]).map(x => run(x, extra[x]))));
  },
  pick(i) { const x = this.list[i]; if (!x) return; $('results').classList.remove('show'); Nav.preview(x.name, x.ll, x.sub, x.info); }
};
$('cats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) Nearby.open(b.dataset.cat); });

/* 语音说地方：先停在路线预览给你看，「开始导航」按钮里倒数 7 秒（进度条跟着走）；
   点开始 = 马上走；点取消 / 说「取消」= 不去；碰了预览上别的东西 = 停止倒数，等你自己按 */
const GoCount = {
  n: 0, t: null, wait: null,
  busy() { return !!(this.t || this.wait); },
  btns() { return [$('rpGo'), $('pvGo')]; },
  arm(sec) {
    this.stop(); let k = 0;
    this.wait = setInterval(() => {
      if (++k > 60 || Nav.state !== 'preview') { this.stop(); return; }          // 18 秒还没规划好：不倒数了，等你按
      if (!$('rpGo').classList.contains('dis')) { clearInterval(this.wait); this.wait = null; this.run(sec || 7); }
    }, 300);
  },
  run(sec) {
    this.n = sec;
    this.btns().forEach(b => { b.classList.remove('cd'); void b.offsetWidth; b.style.setProperty('--cd', sec + 's'); b.classList.add('cd'); });
    this.paint();
    this.t = setInterval(() => {
      if (Nav.state !== 'preview') { this.stop(); return; }
      if (--this.n <= 0) { this.stop(); Nav.start(); return; }
      this.paint();
    }, 1000);
  },
  paint() { this.btns().forEach(b => { b.textContent = '开始导航 ' + this.n; }); },
  stop() {
    const was = !!this.t; clearInterval(this.wait); clearInterval(this.t); this.wait = this.t = null;
    if (was) this.btns().forEach(b => { b.classList.remove('cd'); b.textContent = '开始导航'; });
  }
};
document.addEventListener('pointerdown', e => {
  if (!GoCount.busy() || e.target.closest('#rpGo,#pvGo,#rpCancel,#pvCancel,#micBtn')) return;
  if (e.target.closest('#rp,#prevCard,#pg-map,#homeMapSlot,#peekTap,#results,#q')) GoCount.stop();     // 你在看 / 改：不替你出发
}, true);

const Places = {
  recent: store.get('recent', []), favs: store.get('favs', []),
  same(a, b) { return a && b && Math.abs(a.ll[0] - b.ll[0]) < 1e-4 && Math.abs(a.ll[1] - b.ll[1]) < 1e-4; },
  addRecent(p, info) {
    if (!p || !p.ll || !isFinite(p.ll[0])) return;
    this.recent = [{ name: p.name, sub: p.sub || '', ll: [+(+p.ll[0]).toFixed(6), +(+p.ll[1]).toFixed(6)] }].concat(this.recent.filter(x => !this.same(x, p))).slice(0, 20);
    store.set('recent', this.recent);
    this.bump(p, 1, !!(info && (info.src === 'here' || (info.srcs || []).includes('here'))));   // 用 HERE 找到的：永远记住
  },
  /* 常去的地方：搜过 / 导航 +1，真的开到 +2；越常去、越近期去的分数越高（60 天减半） */
  freq: (() => { const f = store.get('placeFreq', null); if (f) return f; const now = Date.now(); return store.get('recent', []).map((p, i) => ({ name: p.name, sub: p.sub || '', ll: p.ll, n: 1, t: now - i * 864e5 })); })(),
  near(a, b) { return !!(a && b && a.ll && b.ll && isFinite(a.ll[0]) && isFinite(b.ll[0]) && haversine(a.ll, b.ll) < 120); },
  w(x) { return x.keep ? x.n + 1 : x.n * Math.pow(0.5, (Date.now() - x.t) / (60 * 864e5)); },   // 永远记住的不随时间变淡
  /* 排序后只留 150 个；「永远记住」的（HERE 找到的）不占这 150 个，最多另外 300 个 */
  trim() {
    this.freq.sort((a, b) => this.w(b) - this.w(a));
    const keep = this.freq.filter(x => x.keep).slice(0, 300), rest = this.freq.filter(x => !x.keep).slice(0, 150);
    this.freq = keep.concat(rest).sort((a, b) => this.w(b) - this.w(a));
  },
  /* 学起来：你打这几个字、选了这个地方 → 记住「这几个字 = 这个地方」，下次打同样的字它直接出现（最多记 6 种打法） */
  learn(p, q) {
    if (!p || !p.ll || !isFinite(p.ll[0])) return;
    const nq = this.norm(q); if (nq.length < 2) return;
    const x = this.freq.find(y => this.near(y, p)); if (!x) return;
    x.al = (x.al || []).filter(a => a !== nq); x.al.unshift(nq); x.al.length = Math.min(x.al.length, 6);
    store.set('placeFreq', this.freq);
  },
  bump(p, k, keep) {
    if (!p || !p.ll || !isFinite(p.ll[0])) return;
    let x = this.freq.find(y => this.near(y, p));
    if (!x) { x = { name: p.name, sub: p.sub || '', ll: [+(+p.ll[0]).toFixed(6), +(+p.ll[1]).toFixed(6)], n: 0, t: 0 }; this.freq.push(x); }
    else if (p.name) { x.name = p.name; if (p.sub) x.sub = p.sub; }
    x.n = Math.min(500, x.n + k); x.t = Date.now(); if (keep) x.keep = 1;
    this.trim();
    store.set('placeFreq', this.freq);
  },
  forget(p) {
    this.freq = this.freq.filter(x => !this.near(x, p)); store.set('placeFreq', this.freq);
    if (p && p.ll) { const g = store.get('freqGone', []); g.push({ la: +p.ll[0], ln: +p.ll[1], t: Date.now() }); store.set('freqGone', g.slice(-100)); if (window.Phone && Phone.sync) Phone.sync(); }   // 记下来，同步时手机也删
  },
  norm(x) { return (window.CnName ? CnName.t2s(String(x || '')) : String(x || '')).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim(); },
  /* 打字时：名字 / 地址对得上的收藏和常去地点（本机就有，不用等网络），最多 4 个 */
  mine(q) {
    const nq = this.norm(q); if (!nq) return [];
    const ws = nq.split(' ').filter(Boolean);
    const hit = p => { const n = this.norm(p.name) + ' ' + this.norm(p.sub) + ' ' + (p.al || []).join(' '); return ws.every(w => n.includes(w)); };
    const out = [];
    this.favs.filter(hit).forEach(p => out.push({ name: p.name, sub: p.sub || '', ll: p.ll, info: { src: 'fav' }, _w: 1e6 }));
    this.freq.filter(hit).forEach(p => { if (!out.some(o => this.near(o, p))) out.push({ name: p.name, sub: p.sub || '', ll: p.ll, info: { src: 'mine' }, _w: this.w(p) }); });
    return out.sort((a, b) => b._w - a._w).slice(0, 4);
  },
  /* 网上的结果：常去的放最前面，同一个地方不重复 */
  withMine(q, list) {
    const mine = this.mine(q);
    return mine.concat((list || []).filter(p => !p.ll || !mine.some(m => this.near(m, p))));
  },
  /* 排序加分：去过的地方（120 米内）按次数加分 */
  bonus(p) { if (!p || !p.ll || !this.freq.length) return 0; const x = this.freq.find(y => this.near(y, p)); return x ? Math.min(1.5, 0.4 + 0.3 * Math.log2(1 + this.w(x))) : 0; },
  isFav(p) { return this.favs.some(x => this.same(x, p)); },
  /* 车机上删掉的收藏：记下它在云端的编号，同步时手机那边也删掉 */
  favGone(p) { if (p && p.rid) { const d = store.get('favDel', []); d.push(p.rid); store.set('favDel', d); } },
  toggleFav(p) {
    if (!p) return;
    if (this.isFav(p)) { this.favs.filter(x => this.same(x, p)).forEach(x => this.favGone(x)); this.favs = this.favs.filter(x => !this.same(x, p)); toast('已取消收藏'); }
    else { this.favs.unshift({ name: p.name, sub: p.sub || '', ll: p.ll }); toast('已收藏 ' + p.name); }
    store.set('favs', this.favs); this.renderFav(); if (window.Phone && Phone.sync) Phone.sync();
  },
  renderFav() { const on = !!(Nav.dest && this.isFav(Nav.dest)); $('rpFav').classList.toggle('on', on); },
  row(p, key, icon) {
    return '<div class="pit" data-pk="' + key + '"><span class="pic">' + icon + '</span><div class="m"><b>' + esc(p.name) + '</b>' + (p.sub ? '<span>' + esc(p.sub) + '</span>' : '') + '</div><button class="pdel" data-pdel="' + key + '" aria-label="删除">✕</button></div>';
  },
  showPanel() {
    const box = $('results'), clock = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>', star = '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9z"/></svg>';
    const q = k => { const p = CFG[k]; return '<button class="qp-b" data-qp="' + k + '"><svg viewBox="0 0 24 24">' + ICONS[k] + '</svg><span><b>' + PLACE_NAME[k] + '</b><small>' + esc(p ? (p.addr || '已设置') : '点此设置') + '</small></span></button>'; };
    let h = '<div class="qp">' + q('home') + q('work') + '</div>';
    if (this.favs.length) h += '<div class="psec">收藏</div>' + this.favs.map((p, i) => this.row(p, 'f' + i, star)).join('');
    h += '<div class="psec">最近' + (this.recent.length ? '<button class="pclr" data-pclr="1">清除</button>' : '') + '</div>';
    h += this.recent.length ? this.recent.map((p, i) => this.row(p, 'r' + i, clock)).join('') : '<div class="msg">还没有记录。搜索过、导航过的地点会出现在这里</div>';
    box.innerHTML = h; box.classList.add('show');
  },
  /* 列表里的点击：返回 true 表示已处理 */
  onClick(e) {
    const del = e.target.closest('[data-pdel]');
    if (del) { const k = del.dataset.pdel, i = +k.slice(1); if (k[0] === 'f') { this.favGone(this.favs[i]); this.favs.splice(i, 1); store.set('favs', this.favs); if (window.Phone && Phone.sync) Phone.sync(); } else { const r = this.recent.splice(i, 1)[0]; store.set('recent', this.recent); if (r) this.forget(r); } this.showPanel(); return true; }
    if (e.target.closest('[data-pclr]')) { this.recent = []; store.set('recent', []); this.freq = []; store.set('placeFreq', []); store.set('freqClr', Date.now()); if (window.Phone && Phone.sync) Phone.sync(); this.showPanel(); return true; }
    const qp = e.target.closest('[data-qp]');
    if (qp) { const k = qp.dataset.qp; $('results').classList.remove('show'); $('q').blur(); if (PlacePick.kind || !CFG[k]) PlacePick.start(k); else goPlace(k); return true; }
    const it = e.target.closest('[data-pk]');
    if (it) {
      const k = it.dataset.pk, p = (k[0] === 'f' ? this.favs : this.recent)[+k.slice(1)]; if (!p) return true;
      $('results').classList.remove('show'); $('q').blur();
      if (PlacePick.kind) PlacePick.jump(p.name, p.ll); else Nav.preview(p.name, p.ll, p.sub);
      return true;
    }
    return false;
  }
};
$('rpFav').addEventListener('click', () => Places.toggleFav(Nav.dest));
$('rpGo').addEventListener('click', () => Nav.start());
$('rpFrom').addEventListener('click', () => Nav.pickFrom());

/* ---------- 主页「偷看」小地图 + 目的地卡 ---------- */
var Peek = {
  on: false,
  update() {
    // 地图收起时，左上角永远有一块渐变淡出的小地图（以前只有路线预览时才有）
    const want = Pages.cur === 'home' && $('pg-home').classList.contains('mapoff') && !document.body.classList.contains('embedded');
    const mode = want ? Nav.state : null;
    if (want === this.on && mode === this.mode) return;
    const was = this.on; this.on = want; this.mode = mode;
    $('pg-home').classList.toggle('peek', want);
    clearTimeout(this.t); this.t = setTimeout(() => {
      if (!MapView) return;
      MapView.resize();
      if (!this.on) { if (was && MapView.setInset) MapView.setInset(null); return; }
      if (Nav.state === 'preview') { if (MapView.setInset) MapView.setInset(null); this.fit(); }
      else this.follow();
    }, 80);
  },
  follow() {                                              // 没导航 / 导航中：车放在清楚的左上那块，跟着车走
    const r = $('homeMapSlot').getBoundingClientRect();
    if (MapView.setInset) MapView.setInset({ right: Math.round(r.width * 0.42), bottom: Math.round(r.height * 0.42) });
    MapView.follow(true);
  },
  pts() {
    const pts = [].concat(...(Nav.routes || []).map(r => r.pts));
    if (Nav.dest) pts.push(Nav.dest.ll); if (GPSS.fix) pts.push([GPSS.fix.lat, GPSS.fix.lng]);
    return pts;
  },
  fit() {                                                 // 右边、下边是淡出区，路线放在左上清楚的那块
    const p = this.pts(); if (!p.length) return;
    const r = $('homeMapSlot').getBoundingClientRect();
    MapView.follow(false);
    MapView.fit(p, MapView.engine === 'gl' ? { top: 50, left: 64, right: Math.round(r.width * 0.36), bottom: Math.round(r.height * 0.36) } : 40);
  },
  expand() {                                              // 点小地图 / 目的地卡：地图展开到 70%，路线放大显示
    if (Pages.cur !== 'home') return;
    Split.set(Split.MAX);
    if (Nav.state !== 'preview') return;                  // 没在预览：展开后照常跟着车
    setTimeout(() => { const p = this.pts(); if (p.length) MapView.fit(p, 110); }, 420);
  }
};
$('peekTap').addEventListener('click', () => Peek.expand());
/* 点地图上的店名：没导航 = 出地点卡（照片、营业时间）+ 去这里；导航中 = 问要不要加进行程 */
if (MapView && MapView.onPoiTap) MapView.onPoiTap(p => {
  if (PlacePick.kind) return;
  const x = { name: p.name, ll: p.ll, sub: '' };
  if (Nav.state === 'active') StopAsk.ask(x); else Nav.preview(x.name, x.ll, '', null);
});
$('prevCard').addEventListener('click', e => { if (!e.target.closest('button')) Peek.expand(); });
$('pvGo').addEventListener('click', e => { e.stopPropagation(); $('rpGo').click(); });
$('pvCancel').addEventListener('click', e => { e.stopPropagation(); Nav.end(true); });
// 目的地卡的路线信息和地图上的路线卡同步（同一份文字）
new MutationObserver(() => { $('pvSum').textContent = $('rpSum').textContent; $('pvGo').classList.toggle('dis', $('rpGo').classList.contains('dis')); })
  .observe($('rp'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
$('rpOpts').addEventListener('click', e => {
  const b = e.target.closest('[data-ro]'); if (!b) return;
  if (b.dataset.ro === 'avoid') { CFG.avoidToll = !CFG.avoidToll; saveCfg(); toast(CFG.avoidToll ? '避开收费站' : '不避开收费站'); Nav.plan(false); return; }
  Nav.choose(+b.dataset.ro);
});
$('rpAvoid').addEventListener('click', () => { CFG.avoidToll = !CFG.avoidToll; saveCfg(); toast(CFG.avoidToll ? '避开收费站' : '不避开收费站'); Nav.plan(false); });
function externalNav(app) {
  if (!Nav.dest) return;
  const ll = Nav.dest.ll, b = BRIDGE();
  if (b && b.navigateExternal) {
    let ok = false; try { ok = b.navigateExternal(app, ll[0], ll[1]); } catch (e) {}
    if (!ok) toast((app === 'waze' ? 'Waze' : 'Google 地图') + ' 没有安装或打不开');
  } else window.open(app === 'waze' ? 'https://waze.com/ul?ll=' + ll[0] + ',' + ll[1] + '&navigate=yes' : 'https://www.google.com/maps/dir/?api=1&destination=' + ll[0] + ',' + ll[1] + '&travelmode=driving', '_blank');
}
$('rpWaze').addEventListener('click', () => externalNav('waze'));
$('rpGmap').addEventListener('click', () => externalNav('google'));
$('rpCancel').addEventListener('click', () => Nav.end(true));
$('navEnd').addEventListener('click', () => Nav.end());
$('tcEnd').addEventListener('click', e => { e.stopPropagation(); Nav.end(); });
$('tripCard').addEventListener('click', e => { if (!e.target.closest('button')) Split.set(Split.MAX); });   // 点行程卡 = 展开地图回到导航画面

/* 导航菜单：行程卡和地图到达卡的「⋯」共用。各功能用 NavMenu.add() 往里加项目 */
var NavMenu = {
  items: [],
  add(fn) { this.items.push(fn); },            // fn() 返回 null（不显示）或 { label, sub, run, sep }
  open(btn) {
    const m = $('navMenu'), list = this.items.map(f => { try { return f(); } catch (e) { return null; } }).filter(Boolean);
    m.innerHTML = list.map((it, i) => (it.sep ? '<hr>' : '') + '<button data-i="' + i + '">' + esc(it.label) + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</button>').join('');
    m._list = list; m.classList.add('show');
    const r = btn.getBoundingClientRect(), mr = m.getBoundingClientRect();
    const x = Math.max(8, Math.min(innerWidth - mr.width - 8, r.right - mr.width)), y = r.top - mr.height - 8 > 8 ? r.top - mr.height - 8 : Math.min(innerHeight - mr.height - 8, r.bottom + 8);
    m.style.left = x + 'px'; m.style.top = y + 'px';
  },
  close() { $('navMenu').classList.remove('show'); }
};
$('navMenu').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const it = $('navMenu')._list[+b.dataset.i]; NavMenu.close(); if (it && it.run) it.run(); });
document.addEventListener('pointerdown', e => { if ($('navMenu').classList.contains('show') && !e.target.closest('#navMenu,#navMore,#tcMore')) NavMenu.close(); }, true);
$('navMore').addEventListener('click', e => { e.stopPropagation(); $('navMenu').classList.contains('show') ? NavMenu.close() : NavMenu.open(e.currentTarget); });
$('tcMore').addEventListener('click', e => { e.stopPropagation(); $('navMenu').classList.contains('show') ? NavMenu.close() : NavMenu.open(e.currentTarget); });
NavMenu.add(() => ({ label: '全程路线', run() {
  if (!Nav.pts) return;
  if (Pages.cur === 'home' && Split.get() < 0.3) Split.set(Split.MAX);
  setTimeout(() => { MapView.follow(false); MapView.fit(Nav.pts, 90); }, 380);              // 5 秒没动手会自动回到跟随
} }));
NavMenu.add(() => Nav.pts ? { label: '转弯列表', run() { NavSheet.steps(); } } : null);
NavMenu.add(() => Nav.state === 'active' ? { label: '分享到达时间', sub: CFG.shareTo ? '发给 ' + CFG.shareTo : 'WhatsApp 小窗，选人后按发送', run() { NavPlus.share(); } } : null);
NavMenu.add(() => Nav.pts ? { label: '途中加一站', sub: Nav.via ? '已加：' + Nav.via.name : '油站、餐厅…', run() { NavSheet.stop(); } } : null);
NavMenu.add(() => Nav.via ? { label: '取消途经点', sub: Nav.via.name, run() { Nav.via = null; Nav.paintStops(); toast('已取消途经点'); Nav.reroute(true); } } : null);
NavMenu.add(() => Nav.next ? { label: '取消下一站', sub: '到达后再去 ' + Nav.next.name, run() { Nav.next = null; Nav.paintStops(); toast('已取消下一站'); } } : null);
NavMenu.add(() => Nav.dest ? { label: '目的地附近停车场', run() { Park.near(Nav.dest.ll, false); } } : null);
NavMenu.add(() => GPS.driving() ? { sep: true, label: '模拟速度', sub: GPS.mult() + '×', run() { const m = GPS.driveMult(); toast('模拟速度 ' + m + '×'); } } : null);
NavMenu.add(() => GPS.driving() ? { label: '模拟开错路', sub: '测试重新规划', run() { GPS.wrongTurn(); } } : null);
/* =====================================================================
   导航提示方式：说话 / 提示音 / 静音（地图右边按钮，点一下换一种）
   · voice 说话：转弯、到达、重新规划用语音念（原来「语音播报」打开时的样子）
   · chime 提示音：不说话，离路口 400 米轻轻一声、120 米再一声，到达有提示音（原来「语音播报」关闭时的样子）
   · mute 静音：转弯、到达的说话和提示音都关掉，只看画面
   超速、测速照相、车门这些安全提示不受影响（它们在设置 → 提示声里各自开关）
   ===================================================================== */
const NavSnd = {
  ORDER: ['voice', 'chime', 'mute'],
  mode() { return this.ORDER.includes(CFG.navMode) ? CFG.navMode : (CFG.voice ? 'voice' : 'chime'); },
  chimes() { return this.mode() !== 'mute'; },
  set(m, quiet) {
    CFG.navMode = m; CFG.voice = m === 'voice'; saveCfg(); this.paint();
    if (quiet) return;
    toast({ voice: '导航提示：语音播报', chime: '导航提示：提示音', mute: '导航提示：静音' }[m], 2000);
    if (m === 'voice') sayNow('语音播报'); else if (m === 'chime') chime('turn'); else shutUp();
  },
  next() { this.set(this.ORDER[(this.ORDER.indexOf(this.mode()) + 1) % 3]); },
  ICO: {
    voice: ICONS.beep,
    chime: '<path d="M6 17h12l-1.5-2.2V10a4.5 4.5 0 0 0-9 0v4.8z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    mute: '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'
  },
  paint() {
    const b = $('sndBtn'); if (!b) return; const m = this.mode();
    b.innerHTML = '<svg class="ico" viewBox="0 0 24 24">' + this.ICO[m] + '</svg>';
    b.classList.toggle('act', m === 'voice'); b.classList.toggle('off', m === 'mute');
    b.setAttribute('aria-label', { voice: '导航提示：语音', chime: '导航提示：提示音', mute: '导航提示：静音' }[m]);
  }
};
NavSnd.paint();
if ($('sndBtn')) $('sndBtn').addEventListener('click', () => NavSnd.next());
NavMenu.add(() => ({ label: '导航提示', sub: { voice: '语音播报', chime: '提示音', mute: '静音' }[NavSnd.mode()], run() { NavSnd.next(); } }));
$('ncSearch').addEventListener('click', () => { Pages.go('map'); setTimeout(() => $('q').focus(), 350); });
$('mapBack').addEventListener('click', () => { if (PlacePick.kind) PlacePick.exit(); if (window.Drives && Drives.viewing) { Drives.back(); return; } Pages.go('home'); });   // 正在看某趟路线：回行程页
/* =====================================================================
   设置住宅 / 公司：输入地址（边打边出联想）或拖动地图把大头针对准，再点「确定」
   ===================================================================== */
const PLACE_NAME = { home: '住宅', work: '公司', start: '起点' };
const PlacePick = {
  kind: null, label: '',
  start(kind) {
    this.kind = kind; this.label = '';
    if (Pages.cur !== 'map') Pages.go('map');
    // 设起点：先记住目的地，选好起点再回来规划
    this.keepDest = kind === 'start' && Nav.dest ? Object.assign({}, Nav.dest) : null;
    if (Nav.state !== 'idle') { this.keepNav = kind === 'start'; Nav.end(true); this.keepNav = false; }
    document.body.dataset.pick = kind;
    $('pickTitle').textContent = '设置' + PLACE_NAME[kind];
    $('pickSub').textContent = '输入地址，或拖动地图把大头针对准';
    $('q').value = ''; $('q').placeholder = '输入' + PLACE_NAME[kind] + '地址'; $('results').classList.remove('show');
    const cur = CFG[kind], f = GPSS.fix;
    MapView.follow(false);
    setTimeout(() => { if (cur) MapView.fit([cur.ll]); else if (f) MapView.fit([[f.lat, f.lng]]); }, 400);
    setTimeout(() => $('q').focus(), 450);
  },
  /* 从搜索结果选了地址：地图跳过去，大头针对准，可以再微调 */
  jump(name, ll) { this.label = name; $('pickSub').textContent = name; $('results').classList.remove('show'); $('q').blur(); MapView.fit([ll]); },
  async confirm() {
    const kind = this.kind; if (!kind) return;
    const v = MapView.view, ll = [+v.lat.toFixed(6), +v.lng.toFixed(6)];
    let label = this.label;
    if (!label) {                                  // 没选搜索结果：查一下大头针位置的地址，显示用
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 6000);
        const r = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=zh-CN,en&lat=' + ll[0] + '&lon=' + ll[1], { signal: ctl.signal }); clearTimeout(to);
        const j = await r.json(); if (j && j.display_name) label = j.display_name.split(',').slice(0, 2).join(',').trim();
      } catch (e) {}
    }
    if (kind === 'start') { const d = this.keepDest; Nav.origin = { name: label || '地图上选的地点', ll }; this.keepDest = null; this.exit(); if (d) Nav.preview(d.name, d.ll, d.sub, d.info); else toast('起点已设置：' + Nav.origin.name + '，再搜目的地', 3000); return; }
    CFG[kind] = { name: PLACE_NAME[kind], addr: label || '', ll }; saveCfg(); updatePlaces();
    toast(PLACE_NAME[kind] + '已设置' + (label ? '：' + label : ''), 2400);
    this.exit();
  },
  exit() {
    const back = this.kind === 'start' && this.keepDest; this.keepDest = null;
    if (back) setTimeout(() => Nav.preview(back.name, back.ll, back.sub, back.info), 50);   // 取消设起点：回到原来的路线
    this.kind = null; delete document.body.dataset.pick; $('q').placeholder = '搜索地点，或贴上 Google 地图链接'; $('q').value = ''; $('results').classList.remove('show'); }
};
$('pickOk').addEventListener('click', () => PlacePick.confirm());
$('pickCancel').addEventListener('click', () => PlacePick.exit());
function goPlace(kind) {
  const p = CFG[kind];
  if (!p) { PlacePick.start(kind); return; }
  Nav.preview(p.name, p.ll);
}
function updatePlaces() { $('ncHomeS').textContent = CFG.home ? '' : '未设置'; $('ncWorkS').textContent = CFG.work ? '' : '未设置'; }
/* 点：去那里（没设置就进入设置）；长按：重新设置 */
function placeButton(el, kind) {
  let t = null, long = false;
  el.addEventListener('pointerdown', () => { long = false; clearTimeout(t); t = setTimeout(() => { long = true; PlacePick.start(kind); }, 600); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => el.addEventListener(ev, () => clearTimeout(t)));
  el.addEventListener('click', () => { if (!long) goPlace(kind); });
  el.addEventListener('contextmenu', e => e.preventDefault());
}
placeButton($('ncHome'), 'home'); placeButton($('ncWork'), 'work');

/* =====================================================================
   页面切换、底栏、应用、主题、摄像头、设置页
   ===================================================================== */
const Pages = {
  cur: 'home', prev: 'home',
  go(p, sub) {
    if (p === this.cur && !sub) return;
    if (p !== 'cam') this.prev = this.cur === 'cam' ? this.prev : this.cur;
    if (p !== 'map' && typeof PlacePick !== 'undefined' && PlacePick.kind) PlacePick.exit();   // 离开地图页 = 不设置了
    this.cur = p; document.body.dataset.page = p;
    if (p !== 'map' && window.Drives && Drives.viewing) { Drives.viewing = false; document.body.classList.remove('dvview'); MapView.setTrail(null); MapView.setPois(null); }   // 看完某趟行程的路线，离开地图就清掉
    document.querySelectorAll('.page').forEach(el => el.classList.toggle('on', el.id === 'pg-' + p));
    // 地图在小地图 / 全屏地图之间搬家
    const slot = p === 'map' ? $('fullMapSlot') : $('homeMapSlot');
    if (p === 'home' || p === 'map') { if ($('mapEl').parentNode !== slot) slot.appendChild($('mapEl')); $('mapEl').style.display = ''; setTimeout(() => MapView.resize(), 60); setTimeout(() => MapView.resize(), 420); }
    else $('mapEl').style.display = 'none';
    if (p === 'hub') this.sub(sub || store.get('sub', 'ctl'));
    if (p === 'cam') Cam.open();
    document.querySelectorAll('button[data-page]').forEach(b => b.classList.toggle('cur', b.dataset.page === p));
    if (p === 'home') setTimeout(() => Car3D.resize(), 60);
    placeNavcard(); if (window.Peek) Peek.update();
    if (window.Lyrics) Lyrics.place();
  },
  sub(k) {
    if (k === 'trip' && window.Drives) setTimeout(() => Drives.render(), 30);
    store.set('sub', k);
    document.querySelectorAll('#hubSide button').forEach(b => b.classList.toggle('on', b.dataset.sub === k));
    document.querySelectorAll('.sub').forEach(el => el.classList.toggle('on', el.id === 'sub-' + k));
    if (k === 'trip') Trip.renderStats();
    if (k === 'set') Settings.refresh();
    if (window.Disp) Disp.render();
  }
};
document.body.dataset.page = 'home';
document.querySelectorAll('button[data-page]').forEach(b => b.addEventListener('click', () => {
  const p = b.dataset.page;
  if (p === 'map' && Pages.cur === 'map' && window.Drives && Drives.viewing) { Drives.back(); return; }   // 看某趟路线时再点地图 = 回行程页
  if (p === 'hub' || p === 'apps' || p === 'map') Pages.go(Pages.cur === p ? 'home' : p);
  else Pages.go(p);
}));
$('hubSide').addEventListener('click', e => { const b = e.target.closest('button'); if (b) Pages.sub(b.dataset.sub); });
$('clock').addEventListener('click', () => Pages.go('home'));
$('gpsPill').addEventListener('click', () => { Pages.go('hub', 'set'); });

/* ---------- 控制按钮 ---------- */
document.querySelectorAll('[data-cmd]').forEach(b => b.addEventListener('click', () => { if (b._lp) return; if (b.dataset.cmd) sendCommand(b.dataset.cmd); }));
/* =====================================================================
   底栏 6 个按键：长按 → 选别的功能换上去（会记住）
   ===================================================================== */
var DockKeys = {
  DEF: ['lock', 'unlock', 'lights', 'fan', 'trunk', 'beep'],
  cat(k) { const c = CATS.find(x => x.k === k); return c ? c.ico : ''; },
  ALL() {
    const pg = (sub) => () => { Pages.go('hub'); setTimeout(() => Pages.sub(sub), 60); };
    return [
      { g: '车子', k: 'lock', n: '锁车', i: ICONS.lock, cmd: 'lock' }, { g: '车子', k: 'unlock', n: '开锁', i: ICONS.unlock, cmd: 'unlock' },
      { g: '车子', k: 'lights', n: '车内灯', i: ICONS.lights, cmd: 'lights' }, { g: '车子', k: 'fan', n: '风扇', i: ICONS.fan, cmd: 'fan' },
      { g: '车子', k: 'trunk', n: '尾箱', i: ICONS.trunk, cmd: 'trunk' }, { g: '车子', k: 'beep', n: '找车', i: ICONS.beep, cmd: 'beep' },
      { g: '地图 / 导航', k: 'home', n: '回家', i: ICONS.home, run: () => goPlace('home') }, { g: '地图 / 导航', k: 'work', n: '去公司', i: ICONS.work, run: () => goPlace('work') },
      { g: '地图 / 导航', k: 'fuel', n: '附近油站', i: this.cat('fuel'), run: () => { Pages.go('map'); setTimeout(() => { if (Nearby.cat !== 'fuel') Nearby.open('fuel'); }, 300); } },
      { g: '地图 / 导航', k: 'parking', n: '附近停车场', i: this.cat('parking'), run: () => { Pages.go('map'); setTimeout(() => { if (Nearby.cat !== 'parking') Nearby.open('parking'); }, 300); } },
      { g: '地图 / 导航', k: 'traffic', n: '路况', i: ICONS.jamico || ICONS.warn, run: () => { Pages.go('map'); setTimeout(() => $('trafBtn').click(), 300); } },
      { g: '地图 / 导航', k: 'rain', n: '雨云', i: ICONS.rain, run: () => { Pages.go('map'); setTimeout(() => $('radarBtn').click(), 300); } },
      { g: '其他', k: 'cam', n: '摄像头', i: ICONS.camera, run: pg('cam') }, { g: '其他', k: 'dash', n: '仪表', i: ICONS.grid, run: pg('disp') },
      { g: '其他', k: 'trip', n: '行程', i: ICONS.trip, run: pg('trip') }, { g: '其他', k: 'lyrics', n: '歌词', i: ICONS.music, run: () => { if (MEDIA.has) Lyrics.open(); else toast('现在没有在放歌'); } },
      { g: '其他', k: 'parked', n: '停车位置', i: ICONS.car, run: () => { if (Parked.d) Parked.tap(); else toast('还没有停车记录'); } },
      { g: '其他', k: 'settings', n: '设置', i: ICONS.gear, run: pg('set') }
    ];
  },
  keys() { const k = Array.isArray(CFG.dockKeys) && CFG.dockKeys.length === 6 ? CFG.dockKeys : this.DEF; return k; },
  render() {
    const all = this.ALL(), K = this.keys();
    document.querySelectorAll('.dkslot').forEach(b => {
      const it = all.find(x => x.k === K[+b.dataset.slot]) || all[+b.dataset.slot];
      b.querySelector('svg').innerHTML = it.i || ''; b.querySelector('small').textContent = it.n;
      if (it.cmd) b.dataset.cmd = it.cmd; else delete b.dataset.cmd;
      b.dataset.dk = it.k;
      b.id = it.k === 'lights' ? 'dk-lights' : it.k === 'fan' ? 'dk-fan' : '';
    });
    ['dk-lights', 'dk-fan'].forEach(id => { if (!$(id)) { const x = document.createElement('i'); x.id = id; x.hidden = true; document.body.appendChild(x); } });   // 换掉了也留一个看不见的，免得别的地方找不到
  },
  pick(slot) {
    const all = this.ALL(), cur = this.keys()[slot];
    NavSheet.open('dkpick', '换成什么功能？');
    const groups = [...new Set(all.map(x => x.g))];
    $('nsBody').innerHTML = '<div id="dkPick">' + groups.map(g => '<div class="dkg">' + g + '</div><div class="dkl">' + all.filter(x => x.g === g).map(x => '<button data-dkp="' + x.k + '" class="' + (x.k === cur ? 'on' : '') + '"><svg viewBox="0 0 24 24">' + (x.i || '') + '</svg>' + x.n + '</button>').join('') + '</div>').join('')
      + '<div class="row" style="margin-top:1.6vh"><button class="pbtn" data-dkreset="1">底栏全部恢复原来的</button></div></div>';
    this.slot = slot;
  },
  set(k) {
    const K = this.keys().slice(); K[this.slot] = k; CFG.dockKeys = K; saveCfg(); this.render(); NavSheet.close();
    toast('已换成「' + (this.ALL().find(x => x.k === k) || {}).n + '」', 1800); try { render(); } catch (e) {}
  }
};
DockKeys.render();
document.querySelectorAll('.dkslot').forEach(b => {
  let t = 0;
  const cancel = () => { clearTimeout(t); b.classList.remove('pressing'); };
  b.addEventListener('pointerdown', () => { b.classList.add('pressing'); t = setTimeout(() => { b._lp = true; b.classList.remove('pressing'); DockKeys.pick(+b.dataset.slot); }, 650); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, cancel));
  b.addEventListener('click', () => { if (b._lp) { b._lp = false; return; } if (!b.dataset.cmd) { const it = DockKeys.ALL().find(x => x.k === b.dataset.dk); if (it && it.run) it.run(); } });
  b.addEventListener('contextmenu', e => e.preventDefault());
});
document.addEventListener('click', e => {
  const p = e.target.closest('[data-dkp]'); if (p) { DockKeys.set(p.dataset.dkp); return; }
  if (e.target.id === 'navTestBtn') { NavTest.start(); return; }
  if (e.target.id === 'puckBtn') { PuckPick.open(e.target); return; }
  if (e.target.id === 'offDl') { Offline.download(); return; }
  if (e.target.id === 'offTest') { Offline.test(); return; }
  if (e.target.id === 'offDel') { Offline.del(); return; }
  if (e.target.id === 'navLogBtn') { NavLog.open(); return; }
  if (e.target.id === 'wzTest') {
    if (!String(CFG.wazeKey || '').trim()) { toast('先填 OpenWeb Ninja 密钥', 2500); return; }
    const bt = e.target;
    if (!bt._arm) { bt._arm = true; bt.textContent = '再按一次（用 1 次）'; toast('测试会用掉 1 次（这个月还剩 ' + Waze.left() + ' 次），查你附近约 3 公里', 3500); setTimeout(() => { bt._arm = false; bt.textContent = '测试一次'; }, 5000); return; }
    bt._arm = false; bt.textContent = '测试一次';
    toast('正在问 Waze…', 1500);
    Waze.query('test', true).then(r => toast(!r ? 'Waze：' + (Waze.last || '没有查') : r.err ? 'Waze：' + r.err : 'Waze 能用：附近找到 ' + r.n + ' 个路况' + (r.pol ? '，其中警察 ' + r.pol + ' 个' : ''), 4500));
  }
  if (e.target.closest('[data-dkreset]')) { CFG.dockKeys = null; saveCfg(); DockKeys.render(); NavSheet.close(); toast('底栏恢复原来的', 1800); }
});
document.querySelectorAll('[data-media]').forEach(b => b.addEventListener('click', () => mediaCmd(b.dataset.media)));
$('coLock').addEventListener('click', () => sendCommand(S.locked === true ? 'unlock' : 'lock'));
$('coTrunk').addEventListener('click', () => sendCommand('trunk'));
$('conn').addEventListener('click', () => { CFG.demo = !CFG.demo; saveCfg(); applyMode(); toast(CFG.demo ? '已切换：演示模式' : '已切换：真实连接'); Settings.refresh(); });
document.querySelectorAll('.door').forEach(d => d.addEventListener('click', () => { if (!CFG.demo) return; const k = d.dataset.k; S.doors[k] = !S.doors[k]; render(); }));
$('gear').addEventListener('click', () => { if (!CFG.demo) return; const g = ['P', 'R', 'N', 'D']; S.gear = g[(g.indexOf(S.gear) + 1) % 4]; if (S.gear === 'P' || S.gear === 'N') S.speed = 0; render(); });
$('volUp').addEventListener('click', () => setVol(volume + 10));
$('volDn').addEventListener('click', () => setVol(volume - 10));
/* 亮度键：按住太阳左右拖 = 调亮度（拖 30vh ≈ 5→100），拖了就锁住这个亮度（自适应会关掉）；轻点一下只显示现在的亮度 */
(() => {
  const ic = $('briIc'); let d = null, hideT = 0;
  const show = v => {
    const bub = $('briBub'); if (bub.parentNode !== document.body) document.body.appendChild(bub);
    const r = ic.getBoundingClientRect(); bub.style.left = Math.max(8, r.left - innerHeight * 0.17) + 'px'; bub.style.top = (r.top - innerHeight * 0.045) + 'px';
    $('briTxt').textContent = v == null ? (Dim.mode() === 'auto' ? '自动' : '系统') : v + '%'; $('briFill').style.width = (v == null ? 0 : v) + '%';
    bub.classList.add('show'); clearTimeout(hideT); hideT = setTimeout(() => bub.classList.remove('show'), 1500);
  };
  const set = v => { CFG.manualBright = v; CFG.brightMode = 'manual'; Dim.apply(true); show(v); };
  ic.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    d = { x: e.clientX, v: +CFG.manualBright || 60, moved: false, id: e.pointerId, sent: 0 };
    try { ic.setPointerCapture(e.pointerId); } catch (_) {}
    ic.classList.add('hold'); e.preventDefault();
  });
  ic.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x; if (!d.moved && Math.abs(dx) < innerHeight * 0.012) return;
    d.moved = true;
    const v = clamp(Math.round(d.v + dx / (innerHeight * 0.3) * 100), 5, 100), now = performance.now();
    if (now - d.sent > 50) { d.sent = now; set(v); } else { CFG.manualBright = v; show(v); }
  });
  const up = e => {
    if (!d) return; const was = d; d = null; ic.classList.remove('hold');
    if (was.moved) { set(+CFG.manualBright || 60); saveCfg(); if (Settings.refresh) try { Settings.refresh(); } catch (_) {} return; }
    show(Dim.mode() === 'manual' ? +CFG.manualBright || 60 : null);
  };
  ic.addEventListener('pointerup', up); ic.addEventListener('pointercancel', up);
})();
/* 特斯拉式音量：按住喇叭不放，左右拖 = 调音量（拖 30vh ≈ 0→100）；轻点一下 = 静音 / 恢复 */
(() => {
  const ic = $('volIc'); let d = null;
  ic.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    d = { x: e.clientX, v: volume, moved: false, sent: 0, id: e.pointerId };
    try { ic.setPointerCapture(e.pointerId); } catch (_) {}
    ic.classList.add('hold'); e.preventDefault();
  });
  ic.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x; if (!d.moved && Math.abs(dx) < innerHeight * 0.012) return;
    d.moved = true;
    const v = clamp(Math.round(d.v + dx / (innerHeight * 0.3) * 100), 0, 100);
    if (v === volume) return;
    const now = performance.now();
    if (now - d.sent > 60) { d.sent = now; setVol(v, true); } else { volume = v; volShow(); clearTimeout(d.t); d.t = setTimeout(() => setVol(volume, true), 80); }
  });
  const up = e => {
    if (!d) return; const was = d; d = null; ic.classList.remove('hold');
    if (e.type === 'pointercancel') return;
    clearTimeout(was.t);
    if (was.moved) { setVol(volume, true); return; }
    if (volume > 0) { preMute = volume; setVol(0); } else setVol(preMute || 40);
  };
  ic.addEventListener('pointerup', up); ic.addEventListener('pointercancel', up);
})();
$('sentryTog').addEventListener('click', () => { if ($('sentryTog').classList.contains('dis')) return; sendCommand('sentry', { on: !S.sentry.armed }); });
/* ---------- 应用 ---------- */
function appIcon(a, cls) {
  if (a.icon) return '<div class="appic img"><img src="' + a.icon + '" alt="" draggable="false"></div>';
  return '<div class="appic" style="background:' + esc(a.color || '#555') + '">' + esc((a.name || '?').trim().charAt(0).toUpperCase()) + '</div>';
}
function openApp(a, uri) {
  const b = BRIDGE();
  // 音乐 app（和 CoMaps）永远嵌在左边打开：以前它的「嵌入」设定可能被关掉了（例如在「添加应用」里删掉又加回来，新加的没带嵌入），点音乐卡 / 底栏按钮就会变全屏
  if (a && (a.pkg === (CFG.musicPkg || YTM_PKG) || EMBED_DEFAULT_PKGS.includes(a.pkg)) && !a.embed) a = Object.assign({}, a, { embed: true });
  // 其它 app：默认用平板自带的分屏打开（不会整个盖住本 app）；设置里每个 app 可以改成「全屏」
  if (a && !a.embed && !uri && (a.open || 'split') === 'split' && b && b.openAppSplit) { try { b.openAppSplit(a.pkg); } catch (e) { b.openApp(a.pkg); } return; }
  if (!b || !b.openApp) { toast('打开 ' + a.name + ' 需要 APK 桥接（包名 ' + a.pkg + '）', 2600); return; }
  try {
    if (a.embed && b.openAppEmbedded) {
      const mode = Embed.sysMode();
      if (mode === 'overlay') {
        if (!uri && Embed.on && Embed.mode === 'overlay' && Embed.pkg === a.pkg) { Embed.close(false); return; }   // 再点一次 = 收起
        if (!Embed.on) Embed.onMapPage = Pages.cur === 'map';      // 在全屏地图页打开：YT 直接盖在地图上，地图页留着
        if (!Embed.onMapPage) {
          if (Pages.cur !== 'home') Pages.go('home');
          const need = Embed.mapForOverlay();
          if (!Embed.on) Embed.prevSplit = Split.get();             // 记住打开前地图开多大，收起 YT 时还原（没开地图就还是不开）
          // 原本没开地图：只把车子挤到右边让出位置，YT 后面不显示地图（不然地图会从 YT 旁边露出来）
          if (Embed.prevSplit < 0.05) $('pg-home').classList.add('ytonly');
          if (Split.get() < need) Split.temp(need);
        }
        const o = Embed.overlayBounds();
        if (b.setOverlayBounds) b.setOverlayBounds(o.w, o.h);
        Embed.placeFrame(o); Embed.placeCatch(o);
        Embed.pkg = a.pkg; Perf.quiet(900);
        if (uri && b.openAppEmbeddedUri) b.openAppEmbeddedUri(a.pkg, uri); else b.openAppEmbedded(a.pkg);
        return;
      }
      if (b.setEmbedLeftShare && !Embed.on) b.setEmbedLeftShare(Embed.startShare());
      Embed.pkg = a.pkg;
      if (!(uri && b.openAppEmbeddedUri ? b.openAppEmbeddedUri(a.pkg, uri) : b.openAppEmbedded(a.pkg))) toast('这台设备不支持嵌入，已用普通方式打开 ' + a.name, 2400);
    } else b.openApp(a.pkg);
  } catch (e) { toast('打不开 ' + a.name + '，检查包名'); }
}
/* 嵌入状态（APK 回调）：左边有嵌入应用时，顶栏显示「收起」 */
/* =====================================================================
   嵌入应用（YT Music / CoMaps 盖在左边地图的位置）
   · 打开时宽度 = 当前地图的宽度（地图没开就用设置里的默认宽度）
   · 嵌入期间本界面只显示车（地图区让给嵌入的应用），拖左边的分隔线实时改嵌入应用的宽度
   · 左上角窄条：「地图」= 关掉嵌入应用并打开地图；「✕」= 关掉嵌入应用，回到原来的样子
   ===================================================================== */
/* 系统动画（覆盖层弹出 / 收起）期间暂停背景粒子等不必要的绘制，把性能留给动画 */
const Perf = { until: 0, quiet(ms) { this.until = Math.max(this.until, Date.now() + ms); }, isQuiet() { return Date.now() < this.until; } };
const Embed = {
  on: false, prevSplit: 0, wantMap: false, mode: 'split', pkg: '',
  /* 平板支持哪种嵌入：overlay = 盖在地图上（特斯拉式）；split = 左右分屏；none = 普通打开 */
  sysMode() { const b = BRIDGE(); try { if (b && b.embedMode) return String(b.embedMode()); } catch (e) {} return b && b.openAppEmbedded ? 'split' : 'none'; },
  /* 覆盖层的位置：固定占左边 70% 屏幕宽；系统只支持「贴左边、上下居中」。
     上面留：一条地图 + 面板标题栏（把手、✕）；下面对称留空，不压到底栏 */
  OV_W: 0.70,
  /* 覆盖层父容器（本应用的窗口）和网页在里面的偏移；分屏 / 有状态栏时两者不一样大 */
  geom() {
    const b = BRIDGE();
    try { if (b && b.overlayGeom) { const g = JSON.parse(b.overlayGeom() || 'null'); if (g && g.pw > 50 && g.ph > 50) return g; } } catch (e) {}
    return { pw: innerWidth, ph: innerHeight, ox: 0, oy: 0 };
  },
  overlayBounds() {
    const g = this.geom(), H = innerHeight, W = innerWidth, vh = H / 100;
    const head = 0;                                                            // 不要标题栏了：往左划收起
    // 系统把 YT Music 在「窗口」里上下居中：上边对齐地图的上边；下边对称，可以伸进底栏上方的空白，但不盖到底栏的按钮
    const dk = document.querySelector('.dock'); let btnTop = dk.getBoundingClientRect().top;
    const bs = [...dk.querySelectorAll('button,.di')].map(b => b.getBoundingClientRect()).filter(r => r.height > 0);
    if (bs.length) btnTop = Math.min(...bs.map(r => r.top));
    const mapTop = document.querySelector('.stage').getBoundingClientRect().top;
    const topP = Math.max(mapTop + g.oy, g.ph - (btnTop + g.oy) + 0.4 * vh);
    const h = clamp(1 - 2 * topP / g.ph, 0.35, 0.98);
    const rightP = this.OV_W * W + g.ox, w = clamp(rightP / g.pw, 0.2, 0.95);
    const top = topP - g.oy;                                                   // 换回网页坐标画框
    return { w, h, top, bottom: top + h * g.ph, right: w * g.pw - g.ox, head, ox: g.ox };
  },
  /* 让地图拉到至少盖住 70% 的位置，YT Music 后面一直是地图 */
  mapForOverlay() {
    const pg = $('pg-home').getBoundingClientRect(), usable = Math.max(1, pg.width - $('splitter').getBoundingClientRect().width);
    return clamp((this.OV_W * innerWidth + innerWidth * 0.012 - pg.left) / usable, 0.2, 0.95);
  },
  /* 在 YT Music 后面画面板框：圆角、阴影、顶部标题栏，看起来 YT Music 嵌在面板里 */
  placeFrame(o) {
    o = o || this.overlayBounds();
    const f = $('ovFrame'), pad = innerHeight * 0.008;
    f.style.left = Math.min(0, -(o.ox || 0)) + 'px'; f.style.top = (o.top - o.head) + 'px';
    f.style.width = (o.right + pad) + 'px'; f.style.height = (o.bottom - o.top + o.head + pad) + 'px';
    $('ovHead').style.height = o.head + 'px';
  },
  /* 6：YT 盖着时，YT 右边那一块（车子 / 地图露出来的部分）放一层透明的「挡板」：后面的东西点不到、拖不到；往左划 = 收起 YT */
  placeCatch(o) {
    o = o || this.overlayBounds();
    const c = $('ytCatch'), st = document.querySelector('.stage').getBoundingClientRect(), dk = document.querySelector('.dock').getBoundingClientRect();
    c.style.left = Math.max(0, o.right) + 'px'; c.style.top = st.top + 'px'; c.style.height = Math.max(0, dk.top - st.top) + 'px';
  },
  _sw: 0,
  screenW() {                                    // 整块屏幕宽度：优先问 APK（分屏时网页的 screen.width 不一定准），记住最大值
    const b = BRIDGE(); let w = 0;
    try { if (b && b.screenWidthCss) w = +b.screenWidthCss(); } catch (e) {}
    if (!(w > 0)) w = Math.max((window.screen && screen.width) || 0, innerWidth);
    this._sw = Math.max(this._sw, w); return this._sw;
  },
  startShare() {
    const ms = $('homeMapSlot').getBoundingClientRect().width;
    const v = Pages.cur === 'home' && Split.get() > 0.05 && ms > 0 ? (ms + $('splitter').getBoundingClientRect().width / 2) / innerWidth : (CFG.embedShare || 50) / 100;
    return clamp(v, 0.3, 0.7);
  },
  close(toMap) {
    this.wantMap = !!toMap; const b = BRIDGE(); if (b && b.closeEmbedded) try { b.closeEmbedded(); } catch (e) {}
    // 不等系统回报（要半秒以上）：网页这边马上当它收起了，挡板拿掉、地图复原，可以马上点下一样东西
    if (this.on && this.mode === 'overlay') window.onEmbedState(false, 'overlay');
  }
};
window.onEmbedState = (on, mode) => {
  on = !!on; if (on === Embed.on) return; Embed.on = on;
  Perf.quiet(900); document.body.classList.add('ovanim'); clearTimeout(Embed._at); Embed._at = setTimeout(() => document.body.classList.remove('ovanim'), 650);                                 // 系统弹出 / 收起动画期间，网页这边先别做重活
  if (on) Embed.mode = mode === 'overlay' ? 'overlay' : 'split';
  const ovl = on && Embed.mode === 'overlay';
  document.body.classList.toggle('embedded', on && !ovl);       // 分屏：本界面变窄，地图让出去
  document.body.classList.toggle('overlaid', ovl);               // 覆盖层：地图留着，YT Music 盖在上面
  if (ovl) { Embed.placeFrame(); Embed.placeCatch(); return; }
  if (on) { Embed.screenW(); Embed.onMapPage = Pages.cur === 'map'; if (!Embed.onMapPage) { Embed.prevSplit = Split.get(); if (Pages.cur !== 'home') Pages.go('home'); Split.temp(0); } }
  else if (Embed.onMapPage) { Embed.onMapPage = false; }                                   // 全屏地图页：什么都不用动
  else { $('pg-home').classList.remove('ytonly'); Split.temp(Embed.wantMap ? Math.max(Embed.prevSplit, 0.55) : Embed.prevSplit); }   // 收起：地图回到打开 YT 之前的样子
  Embed.wantMap = false; Embed.pkg = '';
  setTimeout(() => { MapView.resize(); Car3D.resize(); }, 150);
};
/* 面板标题栏：往下拉收起 YT Music（拉的时候面板框跟着手指往下走一点），点 ✕ 也收起 */
(function () {
  const h = $('ovHead'), f = $('ovFrame'); let d = null;
  h.addEventListener('pointerdown', e => { if (e.target.closest('#ovClose')) return; d = { y: e.clientY, id: e.pointerId, dy: 0 }; try { h.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); });
  h.addEventListener('pointermove', e => { if (!d || e.pointerId !== d.id) return; d.dy = Math.max(0, e.clientY - d.y); f.style.transform = 'translateY(' + Math.min(60, d.dy * 0.5).toFixed(1) + 'px)'; });
  const end = e => { if (!d || e.pointerId !== d.id) return; const pulled = d.dy; d = null; f.style.transform = ''; if (pulled > 24) Embed.close(false); };
  h.addEventListener('pointerup', end); h.addEventListener('pointercancel', e => { d = null; f.style.transform = ''; });
  $('ovClose').addEventListener('click', () => Embed.close(false));
})();
(function () {
  const c = $('ytCatch'), h = c.firstElementChild; let d = null;
  c.addEventListener('pointerdown', e => { if (d) return; d = { x: e.clientX, y: e.clientY, id: e.pointerId, on: false }; try { c.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); });
  c.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.on) { if (dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.3) { d.on = true; c.classList.add('drag'); } else return; }
    h.style.transform = 'translateX(' + Math.min(0, dx).toFixed(1) + 'px)';
  });
  const end = e => {
    if (!d || (e && e.pointerId !== d.id)) return;
    const was = d; d = null; c.classList.remove('drag'); h.style.transform = '';
    if (was.on && e && e.type === 'pointerup' && e.clientX - was.x < -innerWidth * 0.04) { Embed.close(false); return; }   // 往左划 = 只收起 YT
    // 挡板盖着音乐卡：点到封面那块 = 再点一次封面 → 收起 YT
    if (!was.on && e && e.type === 'pointerup' && Math.hypot(e.clientX - was.x, e.clientY - was.y) < 14) {
      const r = $('media').querySelector('.art').getBoundingClientRect(), p = innerHeight * 0.01;
      if (r.width > 0 && e.clientX >= r.left - p && e.clientX <= r.right + p && e.clientY >= r.top - p && e.clientY <= r.bottom + p) { Embed._tapClose = Date.now(); Embed.close(false); }
    }
  };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end); c.addEventListener('lostpointercapture', end);
  addEventListener('resize', () => { if (document.body.classList.contains('overlaid')) Embed.placeCatch(); });
})();
$('ebMap').addEventListener('click', () => Embed.close(true));
$('ebClose').addEventListener('click', () => Embed.close(false));
function renderApps() {
  $('dkApps').innerHTML = CFG.apps.slice(0, 4).map((a, i) => '<button class="di" data-app="' + i + '">' + appIcon(a) + '<small>' + esc(a.name.length > 7 ? a.name.slice(0, 7) + '…' : a.name) + '</small></button>').join('');
  const ed = AppEdit.on;
  $('appgrid').classList.toggle('edit', ed);
  $('appgrid').innerHTML = CFG.apps.map((a, i) => '<div class="a" data-ai="' + i + '"' + (ed ? '' : ' data-app="' + i + '"') + '>' + (ed ? '<b class="x" data-del="' + i + '">✕</b>' : '') + appIcon(a) + '<span>' + esc(a.name) + '</span></div>').join('')
    + (ed ? '' : '<div class="a add" id="appAddTile"><div class="appic plus">+</div><span>添加</span></div>');
  $('appDone').style.display = ed ? '' : 'none';
  $('appNote').textContent = ed ? '拖动图标调整顺序，点 ✕ 移除，点空白处或「完成」退出。' : '长按图标进入编辑。底栏显示前 4 个应用。';
}
/* ---- 应用抽屉：长按编辑 / 拖动排序 / 选择器 ---- */
const AppEdit = { on: false, drag: null, timer: null, justEnded: 0 };
AppEdit.enter = () => { if (AppEdit.on) return; AppEdit.on = true; renderApps(); };
AppEdit.exit = () => { if (!AppEdit.on) return; AppEdit.on = false; AppEdit.drag = null; saveCfg(); renderApps(); };
(function () {
  const g = $('appgrid');
  g.addEventListener('pointerdown', e => {
    const it = e.target.closest('.a[data-ai]'); if (e.target.closest('[data-del]')) return;
    if (!AppEdit.on) {
      if (!it) return;
      clearTimeout(AppEdit.timer);
      AppEdit.timer = setTimeout(() => { AppEdit.timer = null; AppEdit.justEnded = Date.now(); AppEdit.enter(); }, 520);
      AppEdit.sx = e.clientX; AppEdit.sy = e.clientY; return;
    }
    if (!it) return;
    AppEdit.drag = { i: +it.dataset.ai, id: e.pointerId, x: e.clientX, y: e.clientY, on: false, el: it, ghost: null };
  });
  g.addEventListener('pointermove', e => {
    if (AppEdit.timer && Math.hypot(e.clientX - AppEdit.sx, e.clientY - AppEdit.sy) > 12) { clearTimeout(AppEdit.timer); AppEdit.timer = null; }
    const d = AppEdit.drag; if (!d || d.id !== e.pointerId) return;
    if (!d.on) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) return;
      d.on = true; d.el.classList.add('lift');
      try { g.setPointerCapture(e.pointerId); } catch (_) {}
    }
    d.el.style.transform = 'translate(' + (e.clientX - d.x) + 'px,' + (e.clientY - d.y) + 'px) scale(1.12)';
    const els = [...g.querySelectorAll('.a[data-ai]')].filter(x => x !== d.el);
    let best = null, bd = 1e9;
    for (const x of els) { const r = x.getBoundingClientRect(), dd = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)); if (dd < bd) { bd = dd; best = x; } }
    d.target = best && bd < 90 ? +best.dataset.ai : null;
    e.preventDefault();
  });
  const end = e => {
    clearTimeout(AppEdit.timer); AppEdit.timer = null;
    const d = AppEdit.drag; if (!d || (e && d.id !== e.pointerId)) return; AppEdit.drag = null;
    if (!d.on) return;
    AppEdit.justEnded = Date.now();
    if (d.target != null && d.target !== d.i) { const [m] = CFG.apps.splice(d.i, 1); CFG.apps.splice(d.target, 0, m); saveCfg(); }
    renderApps();
  };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  g.addEventListener('contextmenu', e => e.preventDefault());
  g.addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) { CFG.apps.splice(+del.dataset.del, 1); saveCfg(); renderApps(); return; }
    if (e.target.closest('#appAddTile')) { AppPicker.open(); return; }
    if (AppEdit.on && !e.target.closest('.a') && Date.now() - AppEdit.justEnded > 300) AppEdit.exit();
  });
  $('pg-apps').addEventListener('click', e => { if (AppEdit.on && e.target === $('pg-apps') || e.target.closest('#appDone')) AppEdit.exit(); });
})();
const AppPicker = {
  list: null, wait: false,
  open() {
    $('appPicker').classList.add('show'); $('apq').value = '';
    const b = BRIDGE();
    if (!b || !b.requestInstalledApps) { const seen = new Set(); this.list = DEFAULT_APPS.concat(APP_PRESETS || []).filter(a => !seen.has(a.pkg) && seen.add(a.pkg)).map(a => ({ n: a.name, p: a.pkg, i: '' })); this.render(); $('apHint').textContent = '浏览器预览：只能看到预设。装成 APK 后这里会列出平板上的所有应用。'; return; }
    if (this.list) { this.render(); return; }
    $('apList').innerHTML = '<div class="aphint">正在读取应用…</div>';
    try { b.requestInstalledApps(); } catch (e) { $('apList').innerHTML = '<div class="aphint">读取失败</div>'; }
  },
  close() { $('appPicker').classList.remove('show'); },
  render() {
    const q = ($('apq').value || '').trim().toLowerCase(), have = new Set(CFG.apps.map(a => a.pkg));
    const rows = (this.list || []).filter(a => !q || a.n.toLowerCase().includes(q) || a.p.toLowerCase().includes(q));
    $('apList').innerHTML = rows.map(a => '<button class="ap' + (have.has(a.p) ? ' got' : '') + '" data-pk="' + esc(a.p) + '">'
      + (a.i ? '<div class="appic img"><img src="' + a.i + '" alt="" draggable="false"></div>' : '<div class="appic" style="background:#556">' + esc(a.n.charAt(0).toUpperCase()) + '</div>')
      + '<span>' + esc(a.n) + '</span>' + (have.has(a.p) ? '<i>✓</i>' : '') + '</button>').join('') || '<div class="aphint">没有匹配的应用</div>';
  },
  pick(pk) {
    const a = (this.list || []).find(x => x.p === pk); if (!a) return;
    const k = CFG.apps.findIndex(x => x.pkg === pk);
    if (k >= 0) CFG.apps.splice(k, 1); else CFG.apps.push({ name: a.n, pkg: a.p, color: '#556', icon: a.i || '', embed: EMBED_DEFAULT_PKGS.includes(a.p) || a.p === (CFG.musicPkg || YTM_PKG) });
    saveCfg(); renderApps(); this.render();
  }
};
$('apClose').addEventListener('click', () => AppPicker.close());
$('appPicker').addEventListener('click', e => { if (e.target === $('appPicker')) AppPicker.close(); });
$('apq').addEventListener('input', () => AppPicker.render());
$('apList').addEventListener('click', e => { const b = e.target.closest('[data-pk]'); if (b) AppPicker.pick(b.dataset.pk); });
/* 应用列表：APK 先秒回名字，图标随后分批送来（以前要等全部图标画完才显示，很慢）；图标存起来，下次直接用 */
AppPicker.icons = store.get('appIcons', {});
window.onInstalledApps = js => {
  try { AppPicker.list = JSON.parse(js); } catch (e) { AppPicker.list = []; }
  AppPicker.list.forEach(a => { if (!a.i && AppPicker.icons[a.p]) a.i = AppPicker.icons[a.p]; });
  if ($('appPicker').classList.contains('show')) AppPicker.render();
};
window.onAppIcons = js => {
  let m = {}; try { m = typeof js === 'string' ? JSON.parse(js) : js; } catch (e) { return; }
  Object.assign(AppPicker.icons, m);
  (AppPicker.list || []).forEach(a => { if (m[a.p]) a.i = m[a.p]; });
  for (const pk in m) {                                             // 只换掉那几个图标，不整个重画
    const btn = document.querySelector('#apList [data-pk="' + CSS.escape(pk) + '"] .appic');
    if (btn && !btn.querySelector('img')) { btn.classList.add('img'); btn.style.background = ''; btn.innerHTML = '<img src="' + m[pk] + '" alt="" draggable="false">'; }
  }
  clearTimeout(window.onAppIcons.t); window.onAppIcons.t = setTimeout(() => { try { store.set('appIcons', AppPicker.icons); } catch (e) {} }, 2000);
};
setTimeout(() => { const b = BRIDGE(); if (b && b.requestInstalledApps && !AppPicker.list) { AppPicker.wait = true; try { b.requestInstalledApps(); } catch (e) {} } }, 25000);   // 闲时先读好，点「添加应用」就秒开
document.addEventListener('click', e => { if (AppEdit.on || Date.now() - AppEdit.justEnded < 350) return; const b = e.target.closest('[data-app]'); if (b) { const a = CFG.apps[+b.dataset.app]; if (a) openApp(a); } });


/* 导航卡只有一份：全屏车图时放到车图下方（和音乐卡并排），其余时候放回地图左下角 */
function placeNavcard() {
  const off = $('pg-home').classList.contains('mapoff') && Pages.cur === 'home';
  const target = off ? $('hcNav') : $('mapEl');
  if ($('navcard').parentNode !== target) target.appendChild($('navcard'));
}

/* ---------- 主页：特斯拉式拖动分栏（默认只显示车，手指拖开才出现地图） ---------- */
const Split = (function () {
  const pg = $('pg-home'), sp = $('splitter'), cp = $('carPanel');
  const MAX = 0.70;                                                     // 特斯拉式：地图最多占 70%，车区永远留 30%
  let mw = Math.min(MAX, +store.get('split', 0) || 0), drag = null, fixPx = 0, unfixT = 0, raf = 0;
  /* 地图画布宽度先固定住（只被外框裁切），等动画 / 拉动结束再一次性调整成真正大小：不用每一帧都重画地图 */
  function fix(px) {
    px = Math.round(px); if (pg.classList.contains('fixmap') && fixPx >= px) return;
    fixPx = px; pg.style.setProperty('--mapw', px + 'px'); pg.classList.add('fixmap');
  }
  function unfixLater(ms) { clearTimeout(unfixT); unfixT = setTimeout(() => { if (drag && drag.on) return; pg.classList.remove('fixmap'); fixPx = 0; }, ms); }
  function paint() {
    raf = 0; pg.style.setProperty('--mw', mw.toFixed(4)); pg.classList.toggle('mapoff', mw < 0.02); placeNavcard();
    if (drag && drag.cp) { const c = drag.cp, W = c.W0 - (mw - drag.mw) * drag.w; pg.style.setProperty('--cs', (Math.max(0.2, Math.min(c.Hl, 1.12 * W, 1.22 * c.H)) / c.Hl).toFixed(4)); }
  }
  const clamp = v => Math.max(0, Math.min(MAX, v));
  /* 拖过上限：像橡皮筋一样越拉越紧（最多多出 4%），放手弹回 70% */
  const rubber = v => v <= MAX ? Math.max(0, v) : MAX + 0.04 * (1 - Math.exp(-(v - MAX) / 0.06));
  function apply(v, save) {
    const to = clamp(v);
    if (Math.abs(to - mw) > 0.01 || pg.classList.contains('fixmap')) { if (to > 0.02) fix(Math.max(to, mw) * usable()); unfixLater(380); }
    if (save) pg.classList.remove('ytonly');                          // 自己要开地图（按钮 / 语音）：照样显示
    mw = to; pg.style.setProperty('--mw', mw);
    pg.classList.toggle('mapoff', mw < 0.02);
    placeNavcard(); if (window.Peek) Peek.update();
    if (save) store.set('split', +mw.toFixed(3));
    clearTimeout(apply.t); apply.t = setTimeout(() => { MapView.resize(); Callouts.schedule(); }, 420);   // 车图缩放动画结束后再对一次标注
  }
  function usable() { const r = pg.getBoundingClientRect(), h = sp.getBoundingClientRect().width; return Math.max(1, r.width - h); }
  function down(e, fromCar) {
    if (e.button > 0) return;
    if (drag) return;                                               // 已经有一只手指在拉：第二只手指不理（以前会把第一只的记录盖掉，卡在拉动中）
    if (fromCar && e.target.id !== 'peekTap' && e.target.closest('button,a,.co,.media,.navcard,.trip,.pvc,input')) return;
    if (document.body.classList.contains('overlaid')) {          // YT Music 盖着：往左划 = 只收起 YT（最上面那层），地图保持原样
      drag = { x: e.clientX, y: e.clientY, yt: true, on: false, id: e.pointerId, el: e.currentTarget };
      return;
    }
    drag = { x: e.clientX, y: e.clientY, mw, on: !fromCar, car: fromCar, moved: false, id: e.pointerId, el: e.currentTarget, embed: Embed.on && Embed.mode === 'split' };
    if (!fromCar) { try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {} }   // 按住分隔线就锁定手指，拖快了也不会丢
  }
  /* 嵌入中拖动：手指在整块屏幕上的位置 = 网页里的位置 + 左边嵌入应用的宽度（屏幕宽 - 本窗口宽） */
  let lastSent = 0;
  function embedMove(e, final) {
    const b = BRIDGE(); if (!b || !b.setEmbedLeftShare) return;
    if (!drag.checked) {
      drag.checked = true; let ok = false; try { ok = !b.embedLiveResize || b.embedLiveResize(); } catch (_) {}
      drag.ok = ok; if (!ok) toast('这台平板不支持拖动改宽度，可在 设置 → 嵌入应用 改默认宽度', 2800);
    }
    if (!drag.ok) return;
    const sw = Embed.screenW(), share = clamp((e.clientX + (sw - innerWidth)) / sw, 0.25, 0.75);
    if (final || Date.now() - lastSent > 60) { lastSent = Date.now(); try { b.setEmbedLeftShare(share); } catch (_) {} }
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (drag.yt) {
      if (!drag.on) { if (dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.3) { drag.on = true; pg.classList.add('ytdrag'); try { drag.el.setPointerCapture(e.pointerId); } catch (_) {} } else return; }
      sp.style.transform = 'translateX(' + Math.min(0, dx).toFixed(1) + 'px)';   // 把手跟着手指走
      e.preventDefault(); return;
    }
    if (drag.embed) {
      if (!drag.on) { if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.4) { drag.on = true; try { drag.el.setPointerCapture(e.pointerId); } catch (_) {} } else return; }
      embedMove(e, false); e.preventDefault(); return;
    }
    if (!drag.on) {
      if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.4) { drag.on = true; drag.x = e.clientX; try { drag.el.setPointerCapture(e.pointerId); } catch (_) {} }
      else return;
    }
    drag.moved = drag.moved || Math.abs(e.clientX - drag.x) > 6;
    if (!pg.classList.contains('dragging')) {
      // 车图的大小原本跟着车区宽度算（每帧都要重新缩放大图）：拉动中先固定成现在的大小，只移动位置
      // 拉动中把车图的版面大小固定住，改用显卡缩放（scale）来变大变小，效果一样但轻很多
      const ph = pg.querySelector('.carphoto'), im = ph && ph.querySelector('img:not([style*="display: none"])');
      if (ph && im) {
        const r = ph.getBoundingClientRect(), Hl = parseFloat(getComputedStyle(im).height) || 0;
        if (Hl > 0) { drag.cp = { W0: r.width, H: r.height, Hl }; ph.querySelectorAll('img').forEach(x => { x.style.height = Hl + 'px'; }); }
      }
      pg.classList.add('dragging'); drag.w = usable();
      // 收起时左上角那块「偷看」小地图是固定的：一开始拉就换回正常地图，地图才会跟着手指出来
      if (pg.classList.contains('peek')) { pg.classList.remove('peek'); if (window.Peek) { Peek.on = false; Peek.mode = null; } if (MapView.setInset) MapView.setInset(null); }
      fix(MAX * drag.w * 1.04);                                     // 画布一次撑到最大，拉动中不再重画
    }
    mw = rubber(drag.mw + (e.clientX - drag.x) / drag.w);
    if (!raf) raf = requestAnimationFrame(paint);                   // 一帧只排版一次
    if (drag.car === false) { try { drag.el.setPointerCapture(e.pointerId); } catch (_) {} }
    e.preventDefault();
  }
  function up(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag; drag = null; pg.classList.remove('dragging');
    pg.querySelectorAll('.carphoto img').forEach(im => { im.style.height = ''; }); pg.style.removeProperty('--cs');
    if (d.on) Split.dragEnd = Date.now();
    if (d.yt) {
      pg.classList.remove('ytdrag'); sp.style.transform = '';
      if (d.on && e && e.clientX - d.x < -innerWidth * 0.05) Embed.close(false);   // 往左划超过一点就收起 YT
      return;
    }
    if (raf) { cancelAnimationFrame(raf); raf = 0; paint(); }
    if (!d.on) return;
    if (d.embed) { if (d.ok && e) { drag = d; embedMove(e, true); drag = null; } return; }
    if (!d.moved && !d.car) { apply(mw < 0.02 ? MAX : 0, true); return; }   // 点一下把手：直接全开 70% / 收起
    apply(mw < 0.1 ? 0 : mw, true);

  }
  sp.addEventListener('pointerdown', e => down(e, false));
  cp.addEventListener('pointerdown', e => down(e, true));
  const pk = $('peekTap');                                           // 左上角小地图上往右拉，也能直接把地图拉出来（跟手）
  pk.addEventListener('pointerdown', e => down(e, true));
  pk.addEventListener('click', e => { if (Date.now() - (Split.dragEnd || 0) < 400) e.stopImmediatePropagation(); }, true);
  // 手指在别的地方放开、或被系统中断：也要正常收尾
  addEventListener('pointerup', e => { if (drag && e.pointerId === drag.id) up(e); }, true);
  addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) up(e); }, true);
  for (const el of [sp, cp, pk]) { el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); }
  apply(mw, false);
  return { set: v => apply(v, true), temp: v => apply(v, false), get: () => mw, MAX };
})();

/* ---------- 日夜主题 ---------- */
/* 日夜模式：light 白天 / dark 夜间 / system 跟随系统 / time 自定义时间 */
const Theme = {
  lux: null, luxAt: 0, sysDark: null,
  systemDark() {
    if (this.sysDark != null) return this.sysDark;
    const b = BRIDGE(); try { if (b && b.isSystemDark) return !!b.isSystemDark(); } catch (e) {}
    try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return true; }
  },
  isNight() {
    const d = new Date(), m = d.getHours() * 60 + d.getMinutes(), p = s => { const a = (s || '00:00').split(':'); return (+a[0]) * 60 + (+a[1]); };
    const day = p(CFG.dayStart), night = p(CFG.nightStart);
    return day <= night ? (m < day || m >= night) : !(m >= night && m < day);
  },
  apply() {
    const night = CFG.theme === 'time' ? this.isNight() : CFG.theme === 'system' ? this.systemDark() : CFG.theme === 'dark';
    const t = night ? 'dark' : 'light';
    if (document.documentElement.dataset.theme !== t) { document.documentElement.dataset.theme = t; MapView.theme(); }   // 同一个瓦片源只换滤镜，不用重新下载
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = night ? '#06080b' : '#dfe4ea';
  }
};
window.setLight = lux => { Theme.lux = +lux; Theme.luxAt = Date.now(); };          // 保留给 ESP32 光线传感器用（暂不参与切换）
window.setSystemDark = on => { Theme.sysDark = !!on; if (CFG.theme === 'system') Theme.apply(); };
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => { if (!BRIDGE()) { Theme.sysDark = e.matches; if (CFG.theme === 'system') Theme.apply(); } }); } catch (e) {}
setInterval(() => { Theme.apply(); Dim.apply(); }, 30000);

/* ---------- 晚上自动调暗：只调本应用窗口亮度（不用系统权限），白天交还系统 ---------- */
/* 屏幕亮度三种：auto = 按平板的环境光传感器自动调（Java 里做，反应快）；night = 晚上调暗；system = 交给系统 */
var Dim = {
  cur: null, auto: null,
  mode() { return CFG.brightMode || (CFG.nightDim ? 'night' : 'system'); },
  apply(force) {
    const b = BRIDGE(), m = this.mode(), auto = m === 'auto';
    try { $('briIc').classList.toggle('man', m === 'manual'); } catch (e) {}
    if (m === 'manual') {                                             // 底栏亮度键拖过：锁住这个亮度，直到再拖或在设置里改回去
      if (this.auto !== false || force) { this.auto = false; if (b && b.setAutoBrightness) { try { b.setAutoBrightness(false, 0); } catch (e) {} } }
      const want = clamp((+CFG.manualBright || 60) / 100, 0.05, 1);
      if (want === this.cur && !force) return; this.cur = want;
      if (b && b.setBrightness) { try { b.setBrightness(want); } catch (e) {} }
      return;
    }
    if (auto !== this.auto || force) { this.auto = auto; if (b && b.setAutoBrightness) { try { b.setAutoBrightness(auto, (+CFG.brightBias || 0) / 100); } catch (e) {} } if (auto) { this.cur = null; return; } }
    if (auto) return;
    const want = m === 'night' && Theme.isNight() ? clamp((+CFG.dimLevel || 40) / 100, 0.1, 0.9) : -1;
    if (want === this.cur && !force) return; this.cur = want;
    if (b && b.setBrightness) { try { b.setBrightness(want); } catch (e) {} }
  }
};

/* ---------- 开车时锁定设置页 ---------- */
var DriveLock = {
  passUntil: 0,
  v: 0,
  check(v) { this.v = v || 0; document.body.classList.toggle('drivelock', !!CFG.driveLock && (v || 0) > 15 && Date.now() > this.passUntil); }
};

/* =====================================================================
   App 内更新（像特斯拉 OTA）：看 GitHub 上最新的正式构建，比本机新就在顶栏提示
   · 版本号 = GitHub 构建编号；下载后交给系统安装（第一次要允许「安装未知应用」）
   · 车在动时不让装
   ===================================================================== */
var Update = {
  REPO: 'AlanChuaDev/Bezza-Dash', info: null, avail: false, busy: false, pct: null, err: '',
  my() { const b = BRIDGE(); try { return b && b.appVersionCode ? +b.appVersionCode() : 0; } catch (e) { return 0; } },
  async check(manual) {
    if (this.busy) return; this.busy = true; if (manual) { this.err = ''; this.renderInfo('正在检查…'); }
    let why = '';
    try {
      // ① GitHub API（资料最齐）。手机热点的网络很多人共用同一个 IP，GitHub 每个 IP 每小时只给 60 次，常常被限流（HTTP 403）
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
        const r = await fetch('https://api.github.com/repos/' + this.REPO + '/releases/latest', { signal: ctl.signal, headers: { Accept: 'application/vnd.github+json' } }); clearTimeout(to);
        if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? 'GitHub 限流（这个网络查太多次）' : 'HTTP ' + r.status);
        const j = await r.json(), m = String(j.tag_name || '').match(/(\d+)/), a = (j.assets || []).find(x => /\.apk$/i.test(x.name));
        this.info = m && a ? { n: +m[1], url: a.browser_download_url, size: a.size, at: j.published_at, notes: String(j.body || '').slice(0, 800) } : null;
      } catch (e1) {
        why = e1.name === 'AbortError' ? 'GitHub 太久没回应' : (e1.message || 'API 失败');
        // ② 备用：发布页的 RSS（不算 API 次数），APK 用固定的下载网址
        const r2 = await xfetch('https://github.com/' + this.REPO + '/releases.atom', { ms: 15000, headers: { Accept: 'application/atom+xml,text/xml,*/*' } });
        if (!r2.ok) throw new Error(why + '；备用也失败 HTTP ' + r2.status);
        const xml = r2.text(), m2 = xml.match(/releases\/tag\/build-(\d+)/), d = xml.match(/<updated>([^<]+)<\/updated>/);
        if (!m2) throw new Error(why + '；备用读不到版本');
        this.info = { n: +m2[1], url: 'https://github.com/' + this.REPO + '/releases/download/build-' + m2[1] + '/BezzaDash.apk', size: 0, at: d ? d[1] : '', notes: '' };
      }
      const my = this.my();
      this.avail = !!(this.info && my > 2 && this.info.n > my);
      this.err = '';
      store.set('updChecked', Date.now());
    } catch (e) { this.err = navigator.onLine === false ? '没有网络' : '连不上 GitHub（' + (e.message || why || '网络错误') + '）'; }
    finally { this.busy = false; }
    $('updPill').style.display = this.avail ? '' : 'none';
    this.renderInfo();
    if (manual) this.open();
  },
  renderInfo(txt) {
    const el = $('updInfo'); if (!el) return;
    const my = this.my();
    el.textContent = txt || ((my > 2 ? '本机：构建 ' + my : my ? '本机：旧版本（没有构建编号）' : '浏览器预览') + (this.info ? ' · 最新：构建 ' + this.info.n : '') + (this.err ? ' · ' + this.err : ''));
  },
  open() {
    NavSheet.open('upd', '软件更新'); $('nsChips').classList.remove('show');
    const my = this.my(), i = this.info, b = BRIDGE();
    let html = '<div class="upd">';
    if (!i) html += '<span>' + (this.err || '还没有找到可以安装的版本') + '</span>';
    else {
      html += '<b>' + (this.avail ? '有新版本：构建 ' + i.n : my > 2 && i.n <= my ? '已经是最新（构建 ' + my + '）' : '最新版本：构建 ' + i.n) + '</b>';
      html += '<span>' + (i.at ? new Date(i.at).toLocaleString('zh-CN', { hour12: false }) : '') + (i.size ? ' · ' + (i.size / 1048576).toFixed(1) + ' MB' : '') + '</span>';
      if (i.notes) html += '<pre>' + esc(i.notes) + '</pre>';
      html += '<div class="bar"><i id="updBar"></i></div><span id="updMsg">' + (b && b.downloadUpdate ? '' : '浏览器预览不能安装，要在平板 APK 里用') + '</span>';
      html += '<div class="row"><button class="pbtn pri" id="updGo">' + (this.avail || my <= 2 ? '下载并安装' : '重新安装这个版本') + '</button><button class="pbtn" id="updInstall" style="display:none">安装</button></div>';
    }
    $('nsBody').innerHTML = html + '</div>';
  },
  go() {
    const b = BRIDGE(); if (!b || !b.downloadUpdate || !this.info) return;
    if ((currentSpeed().v || 0) > 5) { $('updMsg').textContent = '车在动，停车后再更新'; return; }
    $('updMsg').textContent = '正在下载…'; $('updGo').disabled = true;
    try { b.downloadUpdate(this.info.url); } catch (e) { $('updMsg').textContent = '下载失败'; }
  }
};
window.onUpdateProgress = (pct, st) => {
  const bar = $('updBar'), msg = $('updMsg');
  if (pct >= 0 && bar) bar.style.width = pct + '%';
  if (!msg) { if (st === 'perm') toast('请在系统里允许 Bezza Dash「安装未知应用」，再回来点「安装」', 4000); return; }
  if (pct < 0) { msg.textContent = '失败：' + (st || '未知错误'); if ($('updGo')) $('updGo').disabled = false; return; }
  if (st === 'done') msg.textContent = '下载好了，正在打开安装…（设置会保留）';
  else if (st === 'perm') { msg.textContent = '第一次要在系统里允许「安装未知应用」，允许后回来点「安装」'; if ($('updInstall')) $('updInstall').style.display = ''; }
  else msg.textContent = '正在下载… ' + pct + '%';
};
$('updPill').addEventListener('click', () => Update.open());
document.addEventListener('click', e => {
  if (e.target.id === 'updGo') Update.go();
  else if (e.target.id === 'updInstall') { const b = BRIDGE(); if (b && b.installUpdate) try { b.installUpdate(); } catch (_) {} }
  else if (e.target.id === 'updCheck') Update.check(true);
  else if (e.target.id === 'myCamList') MyCams.manage();
  else if (e.target.id === 'scList') Shortcuts.manage();
  else if (e.target.id === 'svcOil') Service.oilDone();
  else if (e.target.id === 'hzList') Hazards.manage();
  else if (e.target.id === 'pkShow') Parked.show();
  else if (e.target.id === 'pkSend') Parked.send();
  else if (e.target.id === 'svcFill') Service.fillDone();
  else if (e.target.id === 'bgGo') { const b = BRIDGE(); if (b && b.openAccessibilitySettings) b.openAccessibilitySettings(); toast('找「已下载的应用」→「Bezza Dash 防全屏」→ 打开', 4000); }
  else if (e.target.id === 'bgInfo') { const b = BRIDGE(); if (b && b.openAppInfo) b.openAppInfo(); toast('自己装的 app 要先解锁：右上角 ⋮ →「允许受限制的设置」，再回去打开无障碍', 6000); }
  else if (e.target.id === 'vcTry') Voice.start();
  else if (e.target.closest('[data-play]')) { const k = e.target.closest('[data-play]').dataset.play; if (k === 'voice') sayNow('前方 300 米左转，进入 Jalan Loke Yew'); else chime(k); }
  else if (e.target.id === 'dlockPass') { DriveLock.passUntil = Date.now() + 300000; DriveLock.check(0); toast('已解锁 5 分钟'); }
});
setTimeout(() => { Dim.apply(); const b = BRIDGE(); if (b && b.setDuckMusic) try { b.setDuckMusic(CFG.duckMusic !== false); } catch (e) {} }, 1500);
setTimeout(() => { if (BRIDGE() && Date.now() - (store.get('updChecked', 0) || 0) > 6 * 3600e3) Update.check(false); }, 30000);
setInterval(() => { if (BRIDGE()) Update.check(false); }, 6 * 3600e3);

/* ---------- 屏幕常亮 ---------- */
let wakeLock = null;
async function applyKeepAwake() {
  const b = BRIDGE();
  if (b && b.keepScreenOn) { try { b.keepScreenOn(!!CFG.keepAwake); } catch (e) {} }
  try {
    if (CFG.keepAwake && 'wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.onrelease = () => { wakeLock = null; }; }
    else if (!CFG.keepAwake && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') applyKeepAwake(); });

/* ---------- 倒车摄像头 ---------- */
const Cam = {
  open() {
    const img = $('camImg');
    if (!CFG.camUrl) { img.classList.remove('live'); img.removeAttribute('src'); $('camMsg').style.display = ''; $('camMsg').innerHTML = '摄像头未设置<small>到 设置 → 摄像头 填入 MJPEG 视频流地址</small>'; $('camGuide').classList.remove('show'); return; }
    $('camMsg').style.display = ''; $('camMsg').innerHTML = '正在连接摄像头…<small>' + esc(CFG.camUrl) + '</small>';
    img.onload = () => { img.classList.add('live'); $('camMsg').style.display = 'none'; $('camGuide').classList.add('show'); };
    img.onerror = () => { img.classList.remove('live'); $('camMsg').style.display = ''; $('camMsg').innerHTML = '连不上摄像头<small>检查地址和 ESP32-CAM 是否通电</small>'; $('camGuide').classList.remove('show'); };
    img.src = CFG.camUrl + (CFG.camUrl.includes('?') ? '&' : '?') + 't=' + Date.now();
  },
  close() { const img = $('camImg'); img.removeAttribute('src'); img.classList.remove('live'); Pages.go(Pages.prev === 'cam' ? 'home' : Pages.prev); }
};
$('camOpen').addEventListener('click', () => Pages.go('cam'));
$('camClose').addEventListener('click', () => Cam.close());
function onGearChange(from, to) {
  if (!CFG.camAuto || !CFG.camUrl) return;
  if (to === 'R' && Pages.cur !== 'cam') { Pages.go('cam'); }
  else if (from === 'R' && to !== 'R' && Pages.cur === 'cam') { Cam.close(); }
}

/* =====================================================================
   开机动画：5 款极简风格，设置里可以预览、选择
   · 全部只动 transform / opacity（显卡负责），后台在忙也不容易卡
   ===================================================================== */
var BootFx = {
  STYLES: [['line', '字幕扫光'], ['lamp', '车身亮起'], ['beam', '光线展开'], ['gauge', '仪表扫针'], ['fade', '淡入']],
  tpl: '',
  brands: [
    ['BEZZA', 'Bezza'], ['PERODUA', 'Perodua'], ['PROTON', 'Proton'], ['TOYOTA', 'Toyota'], ['HONDA', 'Honda'],
    ['NISSAN', 'Nissan'], ['MAZDA', 'Mazda'], ['MITSUBISHI', 'Mitsubishi'], ['SUZUKI', 'Suzuki'], ['ISUZU', 'Isuzu'],
    ['SUBARU', 'Subaru'], ['HYUNDAI', 'Hyundai'], ['KIA', 'Kia'], ['MERCEDES-BENZ', 'Mercedes-Benz'], ['BMW', 'BMW'],
    ['VOLKSWAGEN', 'Volkswagen'], ['AUDI', 'Audi'], ['LEXUS', 'Lexus'], ['BYD', 'BYD'], ['TESLA', 'Tesla'], ['VOLVO', 'Volvo']
  ],
  brandName() {
    return CFG.bootBrand === 'custom' ? (String(CFG.bootBrandCustom || '').trim() || 'BEZZA') : (CFG.bootBrand || 'BEZZA');
  },
  applyBrand(root) {
    (root || document).querySelectorAll('.boot-brand').forEach(el => { el.textContent = this.brandName(); });
  },
  settingsHtml() {
    return '<div class="sline"><div class="lb">样式<small>点一下就预览；开 app 时用选好的那款</small></div><div class="seg" data-seg="bootStyle">'
      + this.STYLES.map(s => '<button data-v="' + s[0] + '">' + s[1] + '</button>').join('') + '</div></div>'
      + '<div class="sline"><div class="lb">开机品牌<small>选择品牌名称；也可以输入自定义名称</small></div><select data-in="bootBrand" id="bootBrandSelect">'
      + this.brands.map(b => '<option value="' + b[0] + '">' + b[1] + '</option>').join('')
      + '<option value="custom">自定义…</option></select></div>'
      + '<div class="sline bootBrandCustom"><div class="lb">自定义名称<small>最多 18 个字母或汉字；会显示在开机动画中</small></div><input type="text" data-in="bootBrandCustom" maxlength="18" placeholder="输入品牌或车型" autocomplete="off"></div>'
      + '<div class="sline"><div class="lb">再看一次</div><button class="pbtn" id="bootPrev">预览</button></div>';
  },
  preview(style) {
    if (!this.tpl) return;
    const old = document.querySelector('.bootfx.preview'); if (old) old.remove();
    const el = document.createElement('div');
    el.className = 'bootfx preview'; el.dataset.s = style || CFG.bootStyle || 'line'; el.innerHTML = this.tpl;
    this.applyBrand(el); if (window.UI_LANG) UI_LANG.apply(el);
    document.body.appendChild(el);
    const close = () => { el.classList.add('hide'); setTimeout(() => el.remove(), 900); };
    el.addEventListener('click', close);
    setTimeout(close, 2900);
  }
};

/* =====================================================================
   过热省电：平板温度到设定的度数 → 停背景动画、地图降到 30 帧、（可选）地图画粗一点
   · 不会调暗屏幕；降 3°C 后自动恢复；每次都记下来（设置 → 显示 → 过热省电）
   ===================================================================== */
var Heat = {
  on: false, since: 0, max: 0, log: store.get('heatLog', []),
  settingsHtml(sw, sl, nm) {
    return sw('heatSave', '过热自动省电', '平板到下面的温度：停掉背景动画、地图降到 30 帧、待机工作放慢；降到「恢复」的温度就回到满血。不会调暗屏幕')
      + sw('heatRes', '过热时也降低地图清晰度', '温度高时地图画得稍微粗一点（大约 3/4），显卡负担小很多；降温后马上恢复清晰')
      + sl('heatAt', '多少度开始省电（电池温度）', [['35', '35°C（建议）'], ['36', '36°C'], ['38', '38°C'], ['40', '40°C'], ['42', '42°C'], ['44', '44°C'], ['c', '自定义']])
      + '<div id="heatAtCRow">' + nm('heatAtC', '自定义：开始省电温度（°C）', '', 0.5) + '</div>'
      + sl('heatBack', '降到多少度回到满血', [['auto', '比开始温度低 3°C'], ['32', '32°C'], ['33', '33°C'], ['34', '34°C'], ['35', '35°C'], ['36', '36°C'], ['38', '38°C'], ['c', '自定义']])
      + '<div id="heatBackCRow">' + nm('heatBackC', '自定义：回到满血温度（°C）', '要比开始温度低，不然会自动改成低 1°C', 0.5) + '</div>'
      + sw('heatThermal', '也看系统温控等级', '安卓自己判断「有点热、要降速」时（三星说平板过烫就是看这个）也开始省电，比只看电池温度早一点反应')
      + '<div class="sline"><div class="lb">现在<small id="heatNow">—</small></div><button class="pbtn" id="heatClr">清除记录</button></div>'
      + '<div class="hlog" id="heatLog"></div>';
  },
  thermal: null, headroom: null,
  TL: ['正常', '轻微', '中等', '严重', '危急', '紧急', '要关机'],
  thr() { const v = CFG.heatAt === 'c' ? +CFG.heatAtC : +CFG.heatAt; return isFinite(v) && v > 20 ? v : 35; },
  back() {
    const t = this.thr(), b = CFG.heatBack === 'c' ? +CFG.heatBackC : CFG.heatBack && CFG.heatBack !== 'auto' ? +CFG.heatBack : t - 3;
    return isFinite(b) && b < t ? b : t - 1;                            // 恢复温度不比开始低：自动改成低 1°C，免得一直来回切
  },
  sysHot() { return CFG.heatThermal !== false && this.thermal != null && this.thermal >= 1; },
  onTemp(t) {
    if (!isFinite(t)) return;
    if (!this.on && CFG.heatSave !== false && (t >= this.thr() || this.sysHot())) this.enter(t);
    else if (this.on) { this.max = Math.max(this.max, t); if ((t <= this.back() && !this.sysHot()) || CFG.heatSave === false) this.exit(); }
    this.paint();
  },
  enter(t) {
    this.on = true; this.since = Date.now(); this.max = t;
    document.body.classList.add('heatsave');
    this.res(true);
    toast((t < this.thr() && this.sysHot() ? '系统说平板有点热（电池 ' + Math.round(t) + '°C）' : '平板 ' + Math.round(t) + '°C') + '，先省电：背景动画停、地图降到 30 帧' + (CFG.heatRes !== false ? '、清晰度降一点' : ''), 4000);
  },
  exit() {
    this.on = false; document.body.classList.remove('heatsave'); this.res(false);
    this.log.unshift({ at: this.since, end: Date.now(), max: Math.round(this.max * 10) / 10, res: CFG.heatRes !== false });
    this.log = this.log.slice(0, 30); store.set('heatLog', this.log);
    this.paint();
  },
  res(lower) {
    try { if (MapView && MapView.setPixelRatio) MapView.setPixelRatio(lower && CFG.heatRes !== false ? Math.max(1, (window.devicePixelRatio || 1) * 0.75) : null); } catch (e) {}
  },
  paint() {
    const n = $('heatNow'); if (!n) return;
    const t = Battery.temp;
    const pr = $('heatAtCRow'), pb = $('heatBackCRow'); if (pr) pr.style.display = CFG.heatAt === 'c' ? '' : 'none'; if (pb) pb.style.display = CFG.heatBack === 'c' ? '' : 'none';
    n.textContent = (t != null ? '电池 ' + Math.round(t) + '°C · ' : '') + (this.thermal != null ? '系统温控：' + (this.TL[this.thermal] || this.thermal) + (this.headroom != null ? '（离降速还有 ' + Math.max(0, Math.round((1 - this.headroom) * 100)) + '%）' : '') + ' · ' : '')
      + this.thr() + '°C 开始省电、' + this.back() + '°C 恢复 · ' + (this.on ? '省电中（' + new Date(this.since).toTimeString().slice(0, 5) + ' 开始，最高 ' + Math.round(this.max) + '°C）' : '正常');
    const L = $('heatLog'); if (!L) return;
    const cur = this.on ? [{ at: this.since, end: 0, max: this.max }] : [];
    const rows = cur.concat(this.log);
    L.innerHTML = rows.length ? rows.map(r => {
      const d = new Date(r.at), mins = Math.max(1, Math.round(((r.end || Date.now()) - r.at) / 60000));
      return '<div class="hrow"><span>' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.toTimeString().slice(0, 5) + '</span><span>最高 ' + Math.round(r.max) + '°C</span><span>' + (r.end ? mins + ' 分钟' : '进行中 ' + mins + ' 分钟') + '</span></div>';
    }).join('') : '<div class="hrow dim">还没有过热过</div>';
  }
};

/* =====================================================================
   待机时少做事：2 分钟没碰屏幕、车没在动、没导航 → 背景动画停、路况事件不刷新
   ===================================================================== */
var Idle = {
  last: Date.now(),
  get on() { return Date.now() - this.last > 120e3 && Nav.state !== 'active' && !((currentSpeed().v || 0) > 3); }
};
addEventListener('pointerdown', () => { Idle.last = Date.now(); }, { passive: true });

/* =====================================================================
   离线地图：看过的地图存在平板里（APK 负责存），开始导航时先把沿路的图块抓下来
   ===================================================================== */
var OfflineTiles = {
  settingsHtml(sw, sl) {
    return sw('tileCache', '离线地图（记住看过的地图）', '看过的地图存在平板里，没网（山路、隧道、热点断了）也照样显示；开始导航时先把整条路线沿途的地图抓下来')
      + sl('tileCacheMb', '最多用多少空间', [['200', '200 MB'], ['500', '500 MB（建议）'], ['1000', '1 GB'], ['2000', '2 GB']])
      + '<div class="sline"><div class="lb">已存<small id="tcInfo">—</small></div><button class="pbtn dng" id="tcClear">清除</button></div>';
  },
  sync() { const b = BRIDGE(); if (b && b.tileCacheSet) try { b.tileCacheSet(CFG.tileCache !== false, +CFG.tileCacheMb || 500); } catch (e) {} },
  info() { const b = BRIDGE(); try { return b && b.tileCacheInfo ? JSON.parse(b.tileCacheInfo()) : null; } catch (e) { return null; } },
  paint() {
    const el = $('tcInfo'); if (!el) return;
    const i = this.info();
    if (!i) { el.textContent = '要在平板 APK 里才有'; return; }
    const mb = v => v >= 1073741824 ? (v / 1073741824).toFixed(1) + ' GB' : Math.round(v / 1048576) + ' MB';
    el.textContent = mb(i.size) + ' / ' + mb(i.limit) + (i.prefetch ? ' · 正在抓沿路地图（还有 ' + i.prefetch + ' 块）' : '') + (i.offline ? ' · 没网时用了 ' + i.offline + ' 次' : '');
  },
  /* 地图停下来 1.5 秒后：把「缩小 1~4 级」会看到的图块先抓到平板里（已经有的跳过），缩小时就不用等网络
     同一个地方、同一个远近只抓一次；没网、关了离线缓存就不做 */
  _viewKey: '',
  prefetchView() {
    const b = BRIDGE(); if (!b || !b.tilePrefetch || CFG.tileCache === false || !MapView || !MapView.tileUrlsView || navigator.onLine === false || document.hidden) return;
    const v = MapView.view; if (!v) return;
    const key = Math.floor(v.z) + '|' + v.lat.toFixed(2) + '|' + v.lng.toFixed(2);              // 大约 1 公里内、同一级：不重抓
    if (key === this._viewKey) return; this._viewKey = key;
    const urls = MapView.tileUrlsView(4);
    if (urls.length) try { b.tilePrefetch(JSON.stringify(urls)); } catch (e) {}
  },
  prefetchRoute(pts) {
    const b = BRIDGE(); if (!b || !b.tilePrefetch || CFG.tileCache === false || !pts || pts.length < 2 || !MapView.tileUrls) return;
    const sm = []; let last = null;                                          // 沿路每 300 米取一个点
    for (const p of pts) if (!last || haversine(last, p) > 300) { sm.push(p); last = p; }
    sm.push(pts[pts.length - 1]);
    const urls = MapView.tileUrls(sm, 10, 14);
    if (urls.length) try { b.tilePrefetch(JSON.stringify(urls)); } catch (e) {}
  }
};
/* 地图停下来 1.5 秒 / 开车跟车时每 20 秒：先抓缩小会用到的图块 */
{ let t = 0; const go = () => { clearTimeout(t); t = setTimeout(() => { try { OfflineTiles.prefetchView(); } catch (e) {} }, 1500); };
  try { if (MapView && MapView.map && MapView.tileUrlsView) MapView.map.on('moveend', go); } catch (e) {}
  setInterval(() => { try { OfflineTiles.prefetchView(); } catch (e) {} }, 20000); }

/* =====================================================================
   测速相机资料（补齐）：
   1. OpenStreetMap 全马来西亚的测速相机 / 区间测速 / 红灯相机：第一次有网时整个国家抓一次，30 天更新
   2. 工程部公布的 PLUS 大道 AwAS 名单（只有「第几公里」）：用 OpenStreetMap 上的公里牌换成坐标，
      找不到公里牌（差超过 600 米）就不用，宁可不响也不乱响
   ===================================================================== */
var CamData = {
  osm: store.get('camOsm', null), km: store.get('camKm', null), busy: false,
  settingsHtml() {
    return '<div class="sline"><div class="lb">相机资料<small id="camDataInfo">—</small></div><button class="pbtn" id="camDataUpd">现在更新</button></div>';
  },
  list(here) {
    const near = c => !here || (Math.abs(c.ll[0] - here[0]) < 0.6 && Math.abs(c.ll[1] - here[1]) < 0.6);
    return ((this.osm && this.osm.list) || []).filter(near).concat(((this.km && this.km.list) || []).filter(near));
  },
  label() {
    const o = this.osm && this.osm.list ? this.osm.list.length : 0, k = this.km && this.km.list ? this.km.list.length : 0, tot = (window.JPJ_KM || []).length;
    if (!this.osm && !this.km) return '还没下载（有网时自动下载）';
    return 'OpenStreetMap ' + o + ' 个 · 工程部 PLUS 名单 ' + k + '/' + tot + ' 个对上坐标' + (this.osm ? ' · ' + new Date(this.osm.at).toLocaleDateString() + ' 更新' : '');
  },
  paint() { const el = $('camDataInfo'); if (el) el.textContent = this.busy ? '正在下载…' : this.label(); },
  due() { return !this.osm || Date.now() - this.osm.at > 30 * 864e5 || !this.km || this.km.v !== (window.JPJ_KM_V || 1); },
  async update(force) {
    if (this.busy || (!force && !this.due()) || navigator.onLine === false) return;
    this.busy = true; this.paint();
    try {
      const els = await overpassQ('area["ISO3166-1"="MY"][admin_level=2]->.a;(node(area.a)["highway"="speed_camera"];relation(area.a)["type"="enforcement"]["enforcement"~"^(maxspeed|average_speed|traffic_signals)$"];);out center tags;', 90000, 80);
      const list = [];
      for (const e of els) {
        const lat = e.lat != null ? e.lat : e.center && e.center.lat, lon = e.lon != null ? e.lon : e.center && e.center.lon;
        if (!isFinite(lat) || !isFinite(lon)) continue;
        const t = e.tags || {}, kind = t.enforcement === 'traffic_signals' ? 'red' : t.enforcement === 'average_speed' ? 'avg' : 'speed';
        const dir = parseFloat(t.direction || t['camera:direction']);
        list.push({ id: 'om' + e.id, ll: [lat, lon], max: SpeedLimit.parse(t.maxspeed), src: 'osm', kind, hdg: isFinite(dir) ? dir : null, name: t.name || '' });
      }
      this.osm = { at: Date.now(), list }; store.set('camOsm', this.osm);
    } catch (e) {}
    try { await this.resolveKm(); } catch (e) {}
    this.busy = false; this.paint();
    if (typeof Cams !== 'undefined') Cams.forRoute = null;
  },
  /* 工程部名单：按公里牌换坐标 */
  async resolveKm() {
    const L = window.JPJ_KM || []; if (!L.length) return;
    const q = '(' + L.map(c => 'node(around:22000,' + c.near[0] + ',' + c.near[1] + ')["highway"="milestone"];').join('') + ');out;';
    const ms = (await overpassQ(q, 60000, 50)).map(e => ({ ll: [e.lat, e.lon], d: parseFloat(((String((e.tags || {}).distance || (e.tags || {}).name || '').replace(',', '.')).match(/\d+(\.\d+)?/) || [''])[0]) })).filter(m => isFinite(m.d) && isFinite(m.ll[0]));
    const out = [];
    for (const c of L) {
      const cand = ms.filter(m => haversine(m.ll, c.near) < 22000);
      let best = null; for (const m of cand) if (!best || Math.abs(m.d - c.km) < Math.abs(best.d - c.km)) best = m;
      if (!best || Math.abs(best.d - c.km) > 0.6) continue;                   // 对不上就不用
      // 方向：找前后 1–3 公里的公里牌，算出「公里数增加」是往哪个方向
      let hdg = null;
      const nb = cand.filter(m => m !== best && Math.abs(m.d - best.d) >= 0.8 && Math.abs(m.d - best.d) <= 3 && haversine(m.ll, best.ll) < 4000);
      if (nb.length) {
        const o = nb[0], up = o.d > best.d ? bearing(best.ll, o.ll) : bearing(o.ll, best.ll);   // 公里数增加的方向
        const northUp = Math.cos(up * Math.PI / 180) > 0;
        hdg = c.dir === 'N' ? (northUp ? up : (up + 180) % 360) : c.dir === 'S' ? (northUp ? (up + 180) % 360 : up) : null;
      }
      // 不刚好在公里牌上：往公里增加的方向挪一点
      let ll = best.ll;
      if (nb.length && Math.abs(best.d - c.km) > 0.05) {
        const o = nb[0], f = (c.km - best.d) / (o.d - best.d);
        ll = [best.ll[0] + (o.ll[0] - best.ll[0]) * f, best.ll[1] + (o.ll[1] - best.ll[1]) * f];
      }
      out.push({ id: 'km' + c.road + c.km + c.dir, ll, max: c.max || null, src: 'jpj', kind: 'speed', hdg, name: c.name + ' KM ' + c.km });
    }
    this.km = { at: Date.now(), v: window.JPJ_KM_V || 1, list: out }; store.set('camKm', this.km);
  }
};

/* =====================================================================
   出门提醒：设置里填几点、去哪里、哪几天；到时间（之后 30 分钟内）提醒现在过去要多久、比平常多多少
   · 正在导航就不提醒；正在弹其它卡片时等它关掉
   ===================================================================== */
var DepRemind = {
  settingsHtml(sw) {
    return sw('depOn', '出门提醒', '到你设的时间，用实时路况算现在过去要多久、比平常多几分钟。正在导航时不提醒')
      + '<div id="depList"></div><div class="row" style="margin-top:1vh"><button class="pbtn" id="depAdd">添加提醒</button></div>';
  },
  DAYS: [['work', '周一至五'], ['all', '每天'], ['wkend', '周末']],
  list() { return Array.isArray(CFG.depList) ? CFG.depList : (CFG.depList = []); },
  paint() {
    const el = $('depList'); if (!el) return;
    const L = this.list();
    el.innerHTML = L.length ? L.map((r, i) => '<div class="sline deprow"><div class="lb">提醒 ' + (i + 1) + '</div><div class="row" style="flex-wrap:nowrap">'
      + '<input type="time" data-dep="' + i + '.time" value="' + esc(r.time || '08:00') + '">'
      + '<select data-dep="' + i + '.days">' + this.DAYS.map(d => '<option value="' + d[0] + '"' + (r.days === d[0] ? ' selected' : '') + '>' + d[1] + '</option>').join('') + '</select>'
      + '<select data-dep="' + i + '.to"><option value="work"' + (r.to === 'work' ? ' selected' : '') + '>去公司</option><option value="home"' + (r.to === 'home' ? ' selected' : '') + '>回家</option></select>'
      + '<button class="pbtn dng" data-depdel="' + i + '">删除</button></div></div>').join('') : '<p class="note" style="margin-top:0">还没有提醒。按「添加提醒」，例如周一至五 08:00 去公司。</p>';
  },
  dayOk(r, d) { const w = d.getDay(); return r.days === 'all' || (r.days === 'wkend' ? (w === 0 || w === 6) : (w >= 1 && w <= 5)); },
  async check() {
    if (CFG.depOn === false || Nav.state === 'active' || !GPSS.fix) return;
    if ($('askBox').classList.contains('show') || $('voiceBox').classList.contains('show')) return;   // 正在弹别的：等一下
    const now = new Date(), today = Drives.dayKey(Date.now()), done = store.get('depDone', {});
    for (let i = 0; i < this.list().length; i++) {
      const r = this.list()[i], dest = r.to === 'home' ? CFG.home : CFG.work; if (!dest || !this.dayOk(r, now)) continue;
      const [h, m] = String(r.time || '08:00').split(':').map(Number), t0 = new Date(now); t0.setHours(h, m || 0, 0, 0);
      const k = i + '|' + r.time + '|' + r.to;
      if (now < t0 || now - t0 > 30 * 60e3 || done[k] === today) continue;
      const f = GPSS.fix; if (haversine([f.lat, f.lng], dest.ll) < 1500) { done[k] = today; store.set('depDone', done); continue; }   // 已经在那里了
      done[k] = today; store.set('depDone', done);
      try {
        const rt = (await Routing.plan([f.lat, f.lng], dest.ll, { avoidToll: !!CFG.avoidToll }))[0]; if (!rt) return;
        const name = r.to === 'home' ? '回家' : '去公司', extra = Math.round((rt.delay || 0) / 60);
        const line = '现在' + name + '要 ' + fmtDur(rt.duration) + (extra >= 3 ? '，比平常多 ' + extra + ' 分钟' : '，路况正常');
        if (Nav.state === 'active') return;
        Ask.show('出门提醒 · ' + r.time, line, [{ t: '导航' + name, pri: true, run: () => Nav.preview(r.to === 'home' ? '住宅' : '公司', dest.ll, dest.sub || '', null) }, { t: '知道了' }]);
        if (CFG.voice !== false) sayNow(line.replace(/\s/g, ''));
      } catch (e) {}
      return;
    }
  }
};
setInterval(() => { try { DepRemind.check(); } catch (e) {} }, 30000);

/* =====================================================================
   聊天消息卡片：WhatsApp / 微信 收到消息 → 先弹卡片问要不要念（不会直接念，旁边有人也不尴尬）
   → 念完问要不要回复（快速回复 / 用说的 / 不用）。卡片出现时语音自动听 30 秒，可以直接说「念」「不用」「回复」
   ===================================================================== */
/* =====================================================================
   WhatsApp 语音 / 图片（APK 从 WhatsApp 存在平板的资料夹拿，要「所有文件访问权限」）
   · 语音：卡片 / 聊天框按 ▶ 播放，音乐先暂停，听完继续
   · 图片：卡片里显示；车在动（> 15 km/h）只显示小图，停下来点一下看大图
   ===================================================================== */
var ChatM = {
  cur: null, _cb: null,
  can() { const b = BRIDGE(); return !!(b && b.chatMediaInfo); },
  info(id) { const b = BRIDGE(); try { return JSON.parse(b.chatMediaInfo(id) || '{}'); } catch (e) { return {}; } },
  noPerm() { toast('要先允许「所有文件访问权限」才能看 WhatsApp 的照片、听语音', 4000); if (typeof Perm !== 'undefined') { Perm.later = false; Perm.render(true); } },
  /* 图片：最多等 20 秒（WhatsApp 还在下载）；拿到就回调 data: 网址 */
  image(o, cb) {
    let n = 0; const go = () => {
      const r = this.info(o.id);
      if (r.perm === false) return;                                   // 没权限：卡片照样只显示文字
      if (r.ready && r.img) { cb(r.img); return; }
      if (++n < 14) setTimeout(go, 1500);
    }; go();
  },
  big(src) { if (!src) return; if (DriveLock.v > 15) { toast('车在动：停下来再看大图', 2500); return; } $('photoBig').src = src; $('photoSrc').textContent = 'WhatsApp'; $('photoBox').classList.add('show'); },
  /* 语音：没下载好就每 1.5 秒再试（最多 15 秒）；cb('wait' | 'play' | 'end' | 错误说明) */
  play(o, cb) {
    const b = BRIDGE(); if (!b || !b.chatVoicePlay) return;
    this.stop(); this._cb = cb; let n = 0;
    const go = () => {
      const r = this.info(o.id);
      if (r.perm === false) { this._cb = null; cb('没有「所有文件访问权限」'); this.noPerm(); return; }
      if (!r.ready) { if (++n > 10) { this._cb = null; cb('找不到这条语音（WhatsApp 可能还没下载）'); return; } if (n === 1) cb('wait'); this._pt = setTimeout(go, 1500); return; }
      let ok = false; try { ok = !!b.chatVoicePlay(o.id); } catch (e) {}
      if (ok) this.cur = o.id; else { this._cb = null; cb('播不了这条语音'); }
    }; go();
  },
  stop() { clearTimeout(this._pt); const b = BRIDGE(); if (this.cur && b && b.chatVoiceStop) try { b.chatVoiceStop(); } catch (e) {} this.cur = null; const cb = this._cb; this._cb = null; if (cb) try { cb('end'); } catch (e) {} }
};
window.onChatVoice = (id, st) => {
  if (id !== ChatM.cur) return;
  const cb = ChatM._cb;
  if (/^play/.test(st)) { if (cb) cb('play'); return; }
  ChatM.cur = null; ChatM._cb = null;
  if (cb) cb(st === 'end' ? 'end' : '播放出错');
  if (ChatBox.open) ChatBox.render();
};
$('askImg').addEventListener('click', e => ChatM.big(e.target.src));

var ChatMsg = {
  q: [], cur: null, stage: '', draft: '',
  settingsHtml(sw, tx) {
    return sw('msgCards', '收到消息先弹卡片', 'WhatsApp / 微信 收到消息时只弹卡片显示「谁发来消息」，按「念出来」才读；念完问要不要回复。每一步 5 秒没操作自动选蓝色那个。要先给本 app「通知使用权」')
      + sw('msgGroups', '群组消息也弹', '关掉 = 只弹私聊');
  },
  APP: { 'com.whatsapp': 'WhatsApp', 'com.whatsapp.w4b': 'WhatsApp', 'com.tencent.mm': '微信' },
  CD: 5000,
  sync() { const b = BRIDGE(); if (b && b.setChatMsgs) try { b.setChatMsgs(CFG.msgCards !== false); } catch (e) {} },
  onMsg(o) {
    if (CFG.msgCards === false || !o || !o.text) return;
    if (o.group && CFG.msgGroups !== true) return;
    if (/^\d+\s*(条新消息|new messages?)/i.test(o.text)) return;
    if (ChatBox.take(o)) return;                                       // 连续来很多条：改用聊天框一起看
    this.q.push(o); if (this.q.length > 5) this.q.shift();
    if (!this.cur) this.next();
  },
  next() {
    const o = this.q.shift(); this.cur = o || null; this.stage = ''; if (!o) return;
    if ($('askBox').classList.contains('show')) { this.q.unshift(o); this.cur = null; clearTimeout(this.waitT); this.waitT = setTimeout(() => { if (!this.cur) this.next(); }, 4000); return; }   // 别的卡片在：等它关掉
    this.ask1();
  },
  app(o) { return this.APP[o.app] || 'WhatsApp'; },
  who(o) { return (o.from || '有人') + (o.group ? '（' + o.group + '）' : ''); },
  more() { return this.q.length ? '后面还有 ' + this.q.length + ' 条' : ''; },
  /* 语音消息：通知里只有「🎤 语音消息 (0:12)」，拿不到声音 */
  voiceLen(t) {
    if (!/🎤|🎙|语音消息|語音訊息|语音通话|\[语音]|\[語音]|voice message|audio/i.test(t)) return null;
    const m = t.match(/(\d{1,2}:\d{2})/); return m ? m[1] : '';
  },
  show(t, sub, btns, opt) {
    Ask.show(t, sub, btns);
    $('askBox').classList.toggle('big', !!(opt && opt.big));
    if (opt && opt.stay) clearTimeout(Ask.t);                      // 念的时候 / 在听的时候：卡片不要自己关
    Ask.onHide = () => { if (this._keep) { this._keep = false; return; } this.end(); };
  },
  swap(t, sub, btns, opt) { this._keep = true; Ask.hide(); this.show(t, sub, btns, opt); },
  end() { this.stopListen(); this.stage = ''; setTimeout(() => { this.cur = null; this.next(); }, 600); },
  ask1() {
    const o = this.cur, vl = this.voiceLen(o.text); this.stage = 'ask';
    try { chime('turn'); } catch (e) {}
    if (vl != null || o.media === 'voice') {
      if (ChatM.can() && o.media === 'voice') {
        this.show(this.who(o) + ' 发来一条语音' + (vl ? '（' + vl + '）' : ''), this.more(), [
          { t: '▶ 播放', keep: true, run: () => this.playVoice() }, { t: '打开 ' + this.app(o), run: () => openChat(o) }, { t: '不用', pri: true, auto: this.CD }]);
        return;
      }
      this.show(this.who(o) + ' 发来一条语音' + (vl ? '（' + vl + '）' : ''), '语音只能在 ' + this.app(o) + ' 里听' + (this.more() ? ' · ' + this.more() : ''), [
        { t: '打开 ' + this.app(o) + ' 听', run: () => openChat(o) }, { t: '不用', pri: true, auto: this.CD }]);
      return;
    }
    if (o.media === 'image' && ChatM.can()) {
      const cap = o.text.replace(/^\s*(📷|🖼)\s*/u, '').replace(/^(photo|照片|图片|圖片|相片|gambar|foto)$/i, '');
      this.show(this.who(o) + ' 发来一张照片', (cap ? '「' + cap.slice(0, 60) + '」' : '') + (this.more() ? (cap ? ' · ' : '') + this.more() : ''), [
        { t: '打开 ' + this.app(o), run: () => openChat(o) }, { t: '不用', pri: true, auto: 8000 }]);
      ChatM.image(o, src => { if (this.cur !== o || this.stage !== 'ask') return; const im = $('askImg'); im.src = src; im.style.display = 'block'; im.classList.toggle('mv', DriveLock.v > 15); });
      return;
    }
    this.show(this.app(o) + ' · ' + this.who(o) + ' 发来消息', this.more(), [
      { t: '念出来', keep: true, run: () => this.read() }, { t: '不用', pri: true, auto: this.CD }]);
  },
  /* 播语音：在卡片上播，播完问要不要回复（跟「念出来」一样） */
  playVoice() {
    const o = this.cur; if (!o) return;
    this.stage = 'reading';
    this.swap('正在播放 · ' + this.who(o) + ' 的语音', '准备中…', [{ t: '停止', keep: true, run: () => { ChatM.stop(); this.afterRead(); } }], { stay: true });
    ChatM.play(o, st => {
      if (this.cur !== o || this.stage !== 'reading') return;
      if (st === 'play') $('askS').textContent = '播放中（音乐先暂停，听完继续）';
      else if (st === 'wait') $('askS').textContent = '语音还在下载，等一下…';
      else if (st === 'end') this.afterRead();
      else { $('askS').textContent = st; setTimeout(() => { if (this.cur === o && this.stage === 'reading') this.afterRead(); }, 3000); }
    });
  },
  read() {
    const o = this.cur; if (!o) return;
    this.stage = 'reading';
    const b = BRIDGE(), txt = this.who(o) + '说：' + o.text;
    this.swap('正在念 · ' + this.who(o), o.text.length > 160 ? o.text.slice(0, 160) + '…' : o.text, [{ t: '取消念', keep: true, run: () => { shutUp(); this.afterRead(); } }], { stay: true });
    if (b && b.speakMsg) { try { b.speakMsg(txt); } catch (e) { this.afterRead(); } }
    else { sayNow(txt); clearTimeout(this._rt); this._rt = setTimeout(() => this.afterRead(), Math.min(30000, 1500 + txt.length * 260)); }
  },
  afterRead() {
    const o = this.cur; if (!o || this.stage !== 'reading') return;
    clearTimeout(this._rt); this.stage = 'reply';
    const btns = [];
    if (o.reply) btns.push({ t: '语音回复', keep: true, run: () => this.dictate() });
    btns.push({ t: '打开 ' + this.app(o) + ' 回复', run: () => openChat(o) });
    btns.push({ t: '不回复', pri: true, auto: this.CD });
    this.swap('要回复 ' + (o.from || '') + ' 吗？', this.more(), btns);
  },
  dictate() {
    const o = this.cur; if (!o) return;
    this.stage = 'dictate'; this.draft = '';
    this.swap('请说你要回 ' + (o.from || '') + ' 的话…', '说完会让你确认再发送', [{ t: '取消' }], { stay: true });
    this.listen();
  },
  confirmSend(text) {
    this.stage = 'confirm'; this.draft = text;
    this.swap('要发给 ' + ((this.cur && this.cur.from) || '') + ' 吗？', '「' + text + '」', [
      { t: '重说', keep: true, run: () => this.dictate() }, { t: '发送', pri: true, auto: this.CD, run: () => this.send(text) }], { big: true });
  },
  send(text) {
    const o = this.cur, b = BRIDGE(); let ok = false;
    try { ok = !!(o && b && b.chatReply && b.chatReply(o.id, text)); } catch (e) {}
    toast(ok ? '已回复 ' + (o.from || '') + '：' + text : '回复失败（可能通知已经被清掉了），用「打开 ' + this.app(o || {}) + ' 回复」', 3500);
  },
  /* ---- 只有「语音回复」这一步才听 ---- */
  listen() {
    const b = BRIDGE(); if (!b || !b.voiceStart) { toast('语音要在平板 APK 里才能用'); return; }
    this.until = Date.now() + 20000;
    clearTimeout(this._lt); this._lt = setTimeout(() => { if (this.stage === 'dictate') { this.stopListen(); toast('没听到，先不回复', 2500); Ask.hide(); } }, 21000);
    Voice.hook = t => this.heard(t);
    this.rec();
  },
  rec() { if (!Voice.hook || Date.now() > this.until || this.stage !== 'dictate') { this.stopListen(); return; } shutUp(); try { BRIDGE().voiceStart(); } catch (e) {} },
  stopListen() { if (!Voice.hook) return; Voice.hook = null; this.until = 0; const b = BRIDGE(); try { if (b && b.voiceStop) b.voiceStop(); } catch (e) {} },
  heard(t) {
    if (this.stage !== 'dictate') { this.stopListen(); return; }
    if (t && t.trim()) { clearTimeout(this._lt); this.stopListen(); this.confirmSend(t.trim()); } else this.rec();   // 没听到：继续听（20 秒内）
  }
};
window.onChatMsg = j => { try { ChatMsg.onMsg(typeof j === 'string' ? JSON.parse(j) : j); } catch (e) {} };
window.onTtsDone = () => {
  // AI 回答分几句排队念：还没念完（或还在收）就先不当作念完
  if (window.CarAsk && CarAsk.ttsPend > 0 && Date.now() - CarAsk.ttsAt < 90000) { CarAsk.ttsPend--; if (CarAsk.ttsPend > 0 || CarAsk.streaming) return; }
  try { AIGlow.speakDone(); } catch (e) {} try { Voice.onTtsDone(); } catch (e) {}
};
window.onSpeakDone = id => { if (id !== 'msg') return; if (ChatBox.reading) setTimeout(() => ChatBox.readNext(), 250); else setTimeout(() => ChatMsg.afterRead(), 300); };

/* =====================================================================
   聊天框：30 秒内连续来 3 条或以上（同一个人或好几个人），不再一张张弹卡片，改成一个像 WhatsApp 的对话框，全部消息一起看
   · 新消息直接加在下面   · 全部念出来（可以停） / 语音回复（回最后那个人） / 打开 WhatsApp / 关闭
   · 最后一条进来后 20 秒没人碰就自己关
   ===================================================================== */
var ChatBox = {
  recent: [], msgs: [], open: false, reading: false, ri: 0,
  N: 3, WIN: 30000, IDLE: 20000,
  take(o) {
    const now = Date.now();
    if (o.id && this.recent.some(x => x.o.id === o.id)) return this.open;
    this.recent = this.recent.filter(x => now - x.t < this.WIN).concat([{ o, t: now }]);
    if (this.open) { this.add(o); return true; }
    if (this.recent.length < this.N) return false;
    // 第 3 条来了：之前那两条（卡片在弹 / 在排队）一起搬进聊天框
    this.msgs = []; this.recent.forEach(x => this.msgs.push(x.o));
    this.msgs.forEach(m => { if (m.media === 'image' && !m._img) ChatM.image(m, src => { m._img = src; if (this.open) this.render(); }); });
    ChatMsg.q = [];
    if (ChatMsg.cur && ChatMsg.stage === 'ask') { ChatMsg._keep = true; Ask.hide(); ChatMsg.cur = null; ChatMsg.stage = ''; }
    this.show(); return true;
  },
  APP: { 'com.whatsapp': 'WhatsApp', 'com.whatsapp.w4b': 'WhatsApp', 'com.tencent.mm': '微信' },
  last() { return this.msgs[this.msgs.length - 1] || null; },
  lastReply() { for (let i = this.msgs.length - 1; i >= 0; i--) if (this.msgs[i].reply && !this.msgs[i].place) return this.msgs[i]; return null; },
  show() {
    this.open = true;
    // 导航中：地图拉到 70%，聊天框贴在右边（盖住车子那块），不挡路线；不在导航就照原来放中间
    const side = Nav.state === 'active' && document.body.dataset.page !== 'map';
    $('chatBox').classList.toggle('side', side);
    this._prevSplit = null;
    if (side && !document.body.classList.contains('embedded') && Split.get() < Split.MAX) { this._prevSplit = Split.get(); Split.temp(Split.MAX); }
    this.render();
    $('chatBox').classList.add('show');
    try { chime('turn'); } catch (e) {}
    this.idle();
  },
  close() {
    this.open = false; this.stopRead(); clearTimeout(this._it); if (ChatM.cur) ChatM.stop();
    $('chatBox').classList.remove('show'); this.msgs = []; this.recent = [];
    if (this._prevSplit != null && Nav.state === 'active') { const v = this._prevSplit; this._prevSplit = null; setTimeout(() => Split.temp(v), 250); }   // 关掉后地图回到原来的宽度
  },
  idle() { clearTimeout(this._it); this._it = setTimeout(() => { if (!this.reading && !ChatMsg.cur) this.close(); else this.idle(); }, this.IDLE); },
  add(o) { this.msgs.push(o); if (this.msgs.length > 60) this.msgs.shift(); if (o.media === 'image') ChatM.image(o, src => { o._img = src; if (this.open) this.render(); }); this.render(); this.idle(); try { chime('turn'); } catch (e) {} },
  render() {
    const L = this.msgs, o = this.last();
    $('cbT').textContent = (o ? (this.APP[o.app] || 'WhatsApp') : '') + ' · ' + L.length + ' 条新消息';
    const who = new Set(L.map(m => m.from || '有人'));
    $('cbList').innerHTML = L.map((m, i) => {
      const vl = ChatMsg.voiceLen(m.text || ''), t = new Date(m.at || Date.now());
      const body = m.place ? '<span class="cbpl">📍 ' + esc(String(m.text).slice(0, 140)) + '</span><button class="pbtn pri" data-cbgo="' + i + '">看路线</button>'
        : (vl != null || m.media === 'voice') && m.media === 'voice' && ChatM.can() ? '<span class="cbv">🎤 语音' + (vl ? ' ' + vl : '') + '</span><button class="pbtn pri" data-cbplay="' + i + '">' + (ChatM.cur === m.id ? '■ 停止' : '▶ 播放') + '</button>'
        : vl != null ? '<span class="cbv">🎤 语音' + (vl ? ' ' + vl : '') + '</span><button class="pbtn" data-cbopen="' + i + '">打开听</button>'
        : m.media === 'image' && ChatM.can() ? (m._img ? '<img class="cbimg" data-cbimg="' + i + '" src="' + m._img + '">' : '<span class="cbv">📷 照片（载入中…）</span>') + (String(m.text).replace(/^\s*(📷|🖼)\s*(photo|照片|图片|圖片|相片)?\s*/iu, '') ? '<span>' + esc(String(m.text).replace(/^\s*(📷|🖼)\s*/u, '')) + '</span>' : '')
        : '<span>' + esc(String(m.text)) + '</span>';
      return '<div class="cbm' + (this.reading && this.ri - 1 === i ? ' rd' : '') + '"><div class="cbh"><b>' + esc(m.from || '有人') + (m.group ? '（' + esc(m.group) + '）' : '') + '</b><i>' + pad2(t.getHours()) + ':' + pad2(t.getMinutes()) + '</i></div><div class="cbb">' + body + '</div></div>';
    }).join('');
    $('cbList').scrollTop = 1e6;
    $('cbRead').textContent = this.reading ? '停止念' : '全部念出来';
    $('cbReply').style.display = this.lastReply() ? '' : 'none';
    $('cbReply').textContent = '语音回复' + (who.size > 1 && this.lastReply() ? ' ' + (this.lastReply().from || '') : '');
    $('cbOpen').textContent = '打开 ' + ((o && this.APP[o.app]) || 'WhatsApp');
  },
  /* 全部念出来：一条一条念，念完一条接下一条 */
  read() {
    if (this.reading) { this.stopRead(); this.render(); return; }
    this.reading = true; this.ri = 0; this.readNext();
  },
  readNext() {
    if (!this.reading) return;
    while (this.ri < this.msgs.length && (this.msgs[this.ri].place || ChatMsg.voiceLen(this.msgs[this.ri].text || '') != null)) this.ri++;   // 地点、语音跳过
    if (this.ri >= this.msgs.length) { this.reading = false; this.render(); this.idle(); return; }
    const m = this.msgs[this.ri++], prev = this.ri >= 2 ? this.msgs[this.ri - 2] : null;
    const txt = (prev && prev.from === m.from ? '' : (m.from || '有人') + '说：') + m.text;
    this.render();
    const b = BRIDGE();
    if (b && b.speakMsg) { try { b.speakMsg(txt); } catch (e) { this.reading = false; } }
    else { sayNow(txt); clearTimeout(this._rt); this._rt = setTimeout(() => this.readNext(), Math.min(20000, 1200 + txt.length * 260)); }
  },
  stopRead() { if (!this.reading) return; this.reading = false; clearTimeout(this._rt); shutUp(); },
  reply() {
    const o = this.lastReply(); if (!o) return;
    this.stopRead(); this.render();
    ChatMsg.cur = o; ChatMsg.dictate();
  }
};
$('cbClose').addEventListener('click', () => ChatBox.close());
$('cbRead').addEventListener('click', () => ChatBox.read());
$('cbReply').addEventListener('click', () => ChatBox.reply());
$('cbOpen').addEventListener('click', () => { const o = ChatBox.lastReply() || ChatBox.last(); ChatBox.close(); if (o) openChat(o); });
$('chatBox').addEventListener('pointerdown', () => ChatBox.idle());
$('cbList').addEventListener('click', e => {
  const g = e.target.closest('[data-cbgo]'), op = e.target.closest('[data-cbopen]');
  if (g) { const m = ChatBox.msgs[+g.dataset.cbgo]; ChatBox.close(); if (m) Share.fromText(m.text); }
  else if (op) { const m = ChatBox.msgs[+op.dataset.cbopen]; ChatBox.close(); if (m) openChat(m); }
  const pl = e.target.closest('[data-cbplay]'), im = e.target.closest('[data-cbimg]');
  if (pl) { const m = ChatBox.msgs[+pl.dataset.cbplay]; if (!m) return; if (ChatM.cur === m.id) ChatM.stop(); else { ChatBox.stopRead(); ChatM.play(m, st => { if (st === 'wait') toast('语音还在下载，等一下…', 2000); else if (st !== 'play' && st !== 'end') toast(st, 3500); ChatBox.render(); }); } ChatBox.render(); }
  if (im) ChatM.big(im.src);
});

/* =====================================================================
   设置备份 / 还原：存成「下载/BezzaDash」里的文件（含密钥，只在平板上，不上传）
   ===================================================================== */
var Backup = {
  SKIP: /cache|Cache|wxData|lyr|tile|camOsm|camKm|errLog/,
  settingsHtml() {
    return '<div class="sline"><div class="lb">导出备份<small>设置、密钥、住宅公司、快捷应用、隐藏地点、自己标的测速、行程记录…存到「下载/BezzaDash」</small></div><button class="pbtn pri" id="bakSave">导出</button></div>'
      + '<div class="sline"><div class="lb">还原备份<small>选之前导出的文件；现在的设置会被换掉</small></div><button class="pbtn" id="bakLoad">选文件还原</button></div>'
      + '<p class="note">备份文件里有你的 TomTom、Foursquare、Gemini 等密钥：不要传给别人、不要发到群里。</p>';
  },
  save() {
    const b = BRIDGE(); if (!b || !b.saveBackup) { toast('要在平板 APK 里才能导出'); return; }
    const data = {};
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k || !k.startsWith('bezzaDash.v4.')) continue; const v = localStorage.getItem(k); if (this.SKIP.test(k.slice(13)) || v.length > 2e6) continue; data[k] = v; } } catch (e) {}
    const r = b.saveBackup(JSON.stringify({ app: 'BezzaDash', v: 1, at: Date.now(), ver: VERSION, data }));
    toast(/^错误/.test(r) ? '导出失败：' + r.replace(/^错误：/, '') : '已导出到 ' + r, 5000);
  },
  load() { const b = BRIDGE(); if (!b || !b.pickBackup) { toast('要在平板 APK 里才能还原'); return; } b.pickBackup(); },
  picked(json, err) {
    if (!json) { if (err && err !== '没有选文件') toast('读不到文件：' + err, 4000); return; }
    let o; try { o = JSON.parse(json); } catch (e) { toast('这不是 Bezza Dash 的备份文件', 3500); return; }
    if (!o || o.app !== 'BezzaDash' || !o.data) { toast('这不是 Bezza Dash 的备份文件', 3500); return; }
    if (!confirm('还原 ' + new Date(o.at).toLocaleString() + ' 的备份？现在的设置会被换掉，app 会重新打开。')) return;
    try { for (const k in o.data) if (k.startsWith('bezzaDash.v4.')) localStorage.setItem(k, o.data[k]); } catch (e) { toast('还原失败：' + e.message, 4000); return; }
    location.reload();
  }
};
window.onBackupPicked = (j, e) => Backup.picked(j, e);

/* ---------- 错误记录（设置 → 系统）：出问题时截图这里 ---------- */
var ErrLogUI = {
  settingsHtml() {
    return '<div class="sline"><div class="lb">最近的错误<small>app 出问题时把这里截图给我；会自动记录，最多 50 条</small></div><div class="row"><button class="pbtn" id="errRef">刷新</button><button class="pbtn dng" id="errClr">清除</button></div></div>'
      + '<pre class="errlog" id="errBox"></pre>';
  },
  paint() {
    const el = $('errBox'); if (!el) return;
    const L = ErrLog.list(), b = BRIDGE(); let j = '';
    try { j = b && b.javaErrors ? b.javaErrors() : ''; } catch (e) {}
    const web = L.map(e => { const d = new Date(e.t); return (d.getMonth() + 1) + '-' + d.getDate() + ' ' + d.toTimeString().slice(0, 8) + (e.n > 1 ? ' ×' + e.n : '') + '  ' + e.m; }).join('\n');
    el.textContent = (web ? '【网页】\n' + web : '') + (j ? (web ? '\n\n' : '') + '【APK】\n' + j.trim().split('\n').slice(-60).join('\n') : '') || '没有错误 ✓';
  },
  clear() { ErrLog.clear(); const b = BRIDGE(); try { if (b && b.clearJavaErrors) b.clearJavaErrors(); } catch (e) {} this.paint(); }
};

/* ---------- 设置页 ---------- */
/* 设置页的「保存」：打字填的栏位（数字、文字、日期、时间）先放着，按「保存」才真的存；开关、选项、滑块照旧立刻生效 */
var SaveBar = {
  dirty: new Map(),
  staged(i) { return i.tagName === 'INPUT' && ['text', 'number', 'date', 'time', 'password', 'search', 'email', 'url'].includes(i.type) && i.dataset.in !== 'bootBrandCustom'; },
  el() {
    let b = document.getElementById('saveBar');
    if (!b) {
      b = document.createElement('div'); b.id = 'saveBar';
      b.innerHTML = '<span id="saveBarT"></span><button type="button" id="saveBarNo">放弃</button><button type="button" id="saveBarYes" class="pri">保存</button>';
      ($('sub-set') || document.body).appendChild(b);
      $('saveBarYes').addEventListener('click', () => this.save());
      $('saveBarNo').addEventListener('click', () => this.discard());
    }
    return b;
  },
  mark(i) { this.dirty.set(i.dataset.in, i); this.paint(); },
  paint() { const b = this.el(); b.classList.toggle('show', this.dirty.size > 0); $('saveBarT').textContent = '有 ' + this.dirty.size + ' 项修改还没保存'; },
  save() {
    let n = 0, auto = false;
    this.dirty.forEach(i => {
      if (i.dataset.in === 'fuelCons' && CFG.fuelAuto !== false) { CFG.fuelAuto = false; auto = true; }
      if (Settings.commit(i)) n++;
    });
    this.dirty.clear(); this.paint(); Settings.refresh();
    toast(auto ? '已保存。同时关了「油耗用 OBD 自动算」，不然开车后又会被自动改回去' : '已保存 ' + n + ' 项', auto ? 4200 : 1800);
  },
  discard() { this.dirty.clear(); this.paint(); Settings.refresh(); toast('已放弃修改'); }
};
const Settings = {
  /* 设置分类：左边竖排分类，右边一栏卡片 */
  tab(t) {
    const el = $('sub-set'); t = { about: 'sys' }[t] || t; if (!el.querySelector('[data-stab="' + t + '"]')) t = 'fav';
    store.set('stab', t); this.cur = t;
    const q = $('sSearch'); if (q && q.value) q.value = '';
    el.querySelectorAll('[data-stab]').forEach(b => b.classList.toggle('on', b.dataset.stab === t));
    el.querySelectorAll('.cardx[data-tab]').forEach(c => { c.hidden = c.dataset.tab !== t || (c.classList.contains('st-more') && !this.open[t]); });
    this.foldPaint(t);
    el.querySelectorAll('.sline[hidden]').forEach(l => { l.hidden = false; });
    el.querySelectorAll('.srch-off').forEach(x => x.classList.remove('srch-off'));
    $('sEmpty').hidden = true;
    const g = el.querySelector('.sgrid'); if (g) g.scrollTop = 0;
    this.markCut();
  },
  /* 说明文字只显示一行；太长的在标题旁边出现「?」，点一下展开 */
  markCut() {
    requestAnimationFrame(() => $('sub-set').querySelectorAll('.sgrid .cardx:not([hidden]) .lb').forEach(lb => {
      const sm = lb.querySelector('small:not([id])'); if (!sm || lb.classList.contains('open')) return;
      lb.classList.toggle('cut', sm.scrollHeight > sm.clientHeight + 2 || sm.scrollWidth > sm.clientWidth + 2);
    }));
  },
  /* 搜索：所有分类一起找，只留下有这个字的设置 */
  search(q) {
    const el = $('sub-set'); q = (q || '').trim().toLowerCase();
    if (!q) { this.tab(this.cur || 'fav'); return; }
    el.querySelectorAll('[data-stab]').forEach(b => b.classList.remove('on'));
    $('stFav').hidden = true; $('stMore').hidden = true; el.querySelector('.sgrid').classList.add('stfav-q');   // 搜索时折叠的设置也一起找
    let any = false;
    el.querySelectorAll('.cardx[data-tab]').forEach(c => {
      const h = (c.querySelector('h3') || {}).textContent || '', hit = h.toLowerCase().includes(q);
      let n = 0;
      c.querySelectorAll('.sline').forEach(l => { const ok = hit || l.textContent.toLowerCase().includes(q); l.hidden = !ok; if (ok) n++; });
      c.querySelectorAll(':scope > p.note, :scope > .chips, :scope > .row, :scope > #appEdit, :scope > div:not(.sline)').forEach(x => { x.classList.toggle('srch-off', !hit); });
      c.hidden = !(hit || n);
      if (!c.hidden) any = true;
    });
    $('sEmpty').hidden = any;
    this.markCut();
  },
  /* ---------- 分页：★常用首页 + 「更多设置」折叠（不碰卡片里面的内容，按卡片标题归类） ---------- */
  MORE: {
    disp: ['语言', '开机动画', '过热省电'],
    map: ['离线地图', '地图资料和密钥', '找位置的方法', '中文地名', '离线路线', '测试和记录', 'Waze 警察提醒'],
    nav: ['开车助手', '出门提醒'],
    apps: ['嵌入应用'],
    msg: ['朋友发地点', '手机分享到平板'],
    car: ['OBD 引擎资料', '胎压传感器', 'ESP32 连接', '摄像头', '警告阈值'],
    log: ['问车子'],
    sys: ['错误记录', '关于']
  },
  open: {},                                                // 这次打开期间，哪些分页的折叠区是展开的
  norm(s) { return String(s || '').replace(/[（(].*$/, '').replace(/\s+/g, ''); },
  isMore(c) { const L = this.MORE[c.dataset.tab]; if (!L) return false; const h = this.norm((c.querySelector('h3') || {}).textContent); return L.some(n => this.norm(n) === h); },
  fold() {
    const el = $('sub-set'), cnt = {};
    el.querySelectorAll('.cardx[data-tab]').forEach(c => { if (this.isMore(c)) { c.classList.add('st-more'); cnt[c.dataset.tab] = (cnt[c.dataset.tab] || 0) + 1; } });
    this.moreN = cnt;
    el.querySelectorAll('.stabs button').forEach(b => { b.classList.add('stfav-tb'); const n = cnt[b.dataset.stab]; if (n) b.insertAdjacentHTML('beforeend', '<small class="stfav-n">折叠 ' + n + '</small>'); });
    const P = {
      moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
      vol: '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14"/>',
      turn: '<path d="m15 14 5-5-5-5"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/>',
      cam: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/>',
      bt: '<path d="m7 7 10 10-5 5V2l5 5L7 17"/>',
      tb: '<rect x="3" y="3" width="18" height="7" rx="1.5"/><rect x="3" y="14" width="9" height="7" rx="1.5"/><rect x="16" y="14" width="5" height="7" rx="1.5"/>',
      wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/>',
      dl: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>'
    };
    const T = [['theme', '外观', '#6366f1', 'moon', ''], ['bright', '亮度', '#f59e0b', 'sun', ''], ['vol', '提示音量', '#22c55e', 'vol', 'step'], ['voice', '导航语音', '#3b82f6', 'turn', 'sw'], ['cam', '测速相机提醒', '#ef4444', 'cam', 'sw'],
      ['carbt', '上车蓝牙', '#0ea5e9', 'bt', 'sw'], ['tb', '顶栏', '#a855f7', 'tb', ''], ['maint', '保养', '#f97316', 'wrench', ''], ['upd', '软件更新', '#14b8a6', 'dl', '']];
    $('stFav').innerHTML = T.map(t => '<div class="card stfav-t" data-fav="' + t[0] + '" role="button" tabindex="0"><div class="stfav-top"><span class="stfav-ic" style="background:linear-gradient(135deg,' + t[2] + ',' + t[2] + 'b8)"><svg viewBox="0 0 24 24">' + P[t[3]] + '</svg></span>'
      + (t[4] === 'sw' ? '<i class="stfav-sw"></i>' : t[4] === 'step' ? '<span class="stfav-step"><button data-fav="vol-" aria-label="小声">−</button><button data-fav="vol+" aria-label="大声">+</button></span>' : '<i class="stfav-go">›</i>')
      + '</div><b class="stfav-h">' + t[1] + '</b><span class="stfav-v">--</span></div>').join('');
    el.addEventListener('click', e => {
      if (e.target.closest('#stMore')) { const t = this.cur; this.open[t] = !this.open[t]; this.tab(t); return; }
      const f = e.target.closest('[data-fav]'); if (f) { e.stopPropagation(); this.favTap(f.dataset.fav); }
    });
  },
  /* 当前分页：显示 / 隐藏 常用页、折叠按钮 */
  foldPaint(t) {
    const g = $('sub-set').querySelector('.sgrid'), n = (this.moreN || {})[t] || 0;
    if (g) g.classList.remove('stfav-q');
    $('stFav').hidden = t !== 'fav';
    const b = $('stMore'); b.hidden = !n; b.classList.toggle('on', !!this.open[t]);
    b.textContent = this.open[t] ? '收起更多设置 ▴' : '更多设置 · ' + n + ' 项 ▾';
    if (t === 'fav') this.favPaint();
  },
  /* 跳到某张卡片并闪一下（折叠着的会自动展开） */
  goCard(name) {
    const el = $('sub-set'), want = this.norm(name), c = [...el.querySelectorAll('.cardx[data-tab]')].find(x => this.norm((x.querySelector('h3') || {}).textContent) === want); if (!c) return;
    const t = c.dataset.tab; if (c.classList.contains('st-more')) this.open[t] = true;
    this.tab(t); this.refresh();
    c.classList.remove('stfav-flash'); void c.offsetWidth; c.classList.add('stfav-flash');
    try { c.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { c.scrollIntoView(); }
    setTimeout(() => c.classList.remove('stfav-flash'), 2200);
  },
  favTap(id) {
    const flip = k => { CFG[k] = !CFG[k]; saveCfg(); this.apply(k); this.refresh(); };
    if (id === 'theme') { const night = document.documentElement.dataset.theme === 'dark'; CFG.theme = night ? 'light' : 'dark'; saveCfg(); this.apply('theme'); this.refresh(); }
    else if (id === 'bright') { const L = ['auto', 'night', 'system', 'manual']; CFG.brightMode = L[(L.indexOf(Dim.mode()) + 1) % L.length]; saveCfg(); this.apply('brightMode'); this.refresh(); }
    else if (id === 'vol-') setVol(volume - 10);
    else if (id === 'vol+') setVol(volume + 10);
    else if (id === 'vol') { if (volume > 0) { preMute = volume; setVol(0); } else setVol(preMute || 40); }
    else if (id === 'voice') flip('voice');
    else if (id === 'cam') flip('camAlert');
    else if (id === 'carbt') { if (!CFG.carBtOn && !CFG.carBtAddr) { toast('先选一个蓝牙设备'); this.goCard('上车蓝牙'); return; } flip('carBtOn'); }
    else if (id === 'tb') { if (confirm('顶栏恢复成默认布局？')) { store.set('topbar', {}); location.reload(); } }
    else if (id === 'maint') this.goCard('保养和路税');
    else if (id === 'upd') { if (Update.avail) Update.open(); else Update.check(true).then(() => this.favPaint()); }
    this.favPaint();
  },
  favPaint() {
    const p = $('stFav'); if (!p || !p.firstChild) return;
    const set = (id, v, on, warn) => { const t = p.querySelector('.stfav-t[data-fav="' + id + '"]'); if (!t) return; t.querySelector('.stfav-v').textContent = v; t.classList.toggle('on', !!on); t.classList.toggle('warn', !!warn); };
    const night = document.documentElement.dataset.theme === 'dark';
    set('theme', (night ? '夜间' : '白天') + ({ system: ' · 跟随系统', time: ' · 定时' }[CFG.theme] || ''), false);
    const bm = Dim.mode(); set('bright', { auto: '自适应', night: '晚上调暗 ' + (CFG.dimLevel || 40) + '%', system: '跟随系统', manual: '手动 ' + (CFG.manualBright || 60) + '%' }[bm] || '自适应', false);
    set('vol', volume > 0 ? volume + '%' : '静音', volume > 0);
    set('voice', CFG.voice ? '开' : '关', CFG.voice);
    set('cam', CFG.camAlert ? '开' : '关', CFG.camAlert);
    set('carbt', CFG.carBtOn ? (CFG.carBtName || '开') : (CFG.carBtAddr ? '关' : '还没选设备'), CFG.carBtOn);
    set('tb', '恢复默认', false);
    let m = '--', warn = false;
    try { const km = window.Service ? Service.kmSinceOil() : null, left = (+CFG.oilEveryKm || 10000) - km; m = km == null ? '还没设置' : '还剩 ' + Math.max(0, Math.round(left)).toLocaleString() + ' km'; warn = km != null && left <= 500; } catch (e) {}
    set('maint', m, false, warn);
    let u = '点一下检查'; try { u = Update.busy ? '检查中…' : Update.avail ? '有新版本 · 点一下看' : Update.info ? '已是最新' : '点一下检查'; } catch (e) {}
    set('upd', u, false, (window.Update || {}).avail);
  },
  build() {
    const el = $('sub-set');
    const sw = (id, label, sub) => '<div class="sline"><div class="lb">' + label + (sub ? '<small>' + sub + '</small>' : '') + '</div><div class="tog" data-tog="' + id + '"></div></div>';
    const tx = (id, label, sub, ph) => '<div class="sline"><div class="lb">' + label + (sub ? '<small>' + sub + '</small>' : '') + '</div><input type="text" data-in="' + id + '" placeholder="' + (ph || '') + '" autocomplete="off" spellcheck="false">'
      + (KeyCheck.has(id) ? '<button class="pbtn" style="white-space:nowrap" data-kchk="' + id + '">检查</button>' : '') + '</div>' + (KeyCheck.has(id) ? '<div class="note kres" id="kres-' + id + '" style="display:none"></div>' : '');
    const nm = (id, label, sub, step) => '<div class="sline"><div class="lb">' + label + (sub ? '<small>' + sub + '</small>' : '') + '</div><input type="number" data-in="' + id + '" step="' + (step || 1) + '"></div>';
    const sl = (id, label, opts) => '<div class="sline"><div class="lb">' + label + '</div><select data-in="' + id + '">' + opts.map(o => '<option value="' + o[0] + '">' + o[1] + '</option>').join('') + '</select></div>';
    const TABS = [['fav', '★ 常用'], ['disp', '显示'], ['map', '地图'], ['nav', '导航与驾驶'], ['snd', '声音与语音'], ['music', '音乐'], ['msg', '消息与分享'], ['apps', '应用'], ['car', '车辆连接'], ['log', '用车记录'], ['sys', '系统']];
    const snd = (id, label, sub, plays) => '<div class="sline"><div class="lb">' + label + (sub ? '<small>' + sub + '</small>' : '') + '</div><div class="sndr">'
      + plays.map(k => '<button class="play" data-play="' + k + '" aria-label="试听"><svg class="ico" viewBox="0 0 24 24">' + ICONS.play2 + '</svg></button>').join('') + (id ? '<div class="tog" data-tog="' + id + '"></div>' : '') + '</div></div>';
    el.innerHTML =
      '<div class="snav"><div class="ssearch"><svg class="ico" viewBox="0 0 24 24">' + ICONS.search + '</svg><input type="search" id="sSearch" placeholder="搜索设置" autocomplete="off" spellcheck="false"></div><div class="stabs">' + TABS.map(t => '<button data-stab="' + t[0] + '">' + t[1] + '</button>').join('') + '</div></div><div class="sgrid"><div class="sempty" id="sEmpty" hidden>找不到这个设置</div><div class="stfav" id="stFav" hidden></div><button class="stfav-more" id="stMore" hidden></button>'
      + '<div class="cardx card" data-tab="disp"><h3>语言</h3>'
      + '<div class="sline"><div class="lb">界面语言<small>更改菜单、设置和状态提示语言；语音指令短语不变</small></div><select data-in="uiLang"><option value="zh">简体中文</option><option value="en">English</option><option value="ms">Bahasa Melayu</option></select></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="disp"><h3>外观</h3>'
      + '<div class="sline"><div class="lb">日夜模式</div><div class="seg" data-seg="theme"><button data-v="light">白天</button><button data-v="dark">夜间</button><button data-v="system">跟随系统</button><button data-v="time">自定义时间</button></div></div>'
      + '<div class="sline"><div class="lb">车速显示大小<small>车速数字、KM/H、P R N D 一起放大缩小</small></div><div class="row" style="flex-wrap:nowrap"><input type="range" min="70" max="150" step="10" data-in="spdScale" style="width:22vh;accent-color:var(--accent)"><span class="badge" id="spdScaleV"></span></div></div>'
      + '<div class="sline themetime"><div class="lb">白天开始</div><input type="time" data-in="dayStart"></div>'
      + '<div class="sline themetime"><div class="lb">夜晚开始</div><input type="time" data-in="nightStart"></div>'
      + sw('clock12', '12 小时制', '时间显示成「3:15 下午」；关闭 = 24 小时制「15:15」（到达时间、天气卡一起改）')
      + '</div>'
      + '<div class="cardx card" data-tab="disp"><h3>屏幕</h3>'
      + '<div class="sline"><div class="lb">屏幕亮度<small>自适应：按环境光自动调</small></div><div class="seg" data-seg="brightMode"><button data-v="auto">自适应</button><button data-v="night">晚上调暗</button><button data-v="system">跟随系统</button><button data-v="manual">手动</button></div></div>'
      + '<div class="sline bm-manual"><div class="lb">手动亮度<small>底栏太阳键按住左右拖也是调这个；拖过就锁住，要自动就在上面选回「自适应」</small></div><div class="row" style="flex-wrap:nowrap"><input type="range" min="5" max="100" step="5" data-in="manualBright" style="width:22vh;accent-color:var(--accent)"></div></div>'
      + '<div class="sline bm-auto"><div class="lb">自适应偏亮 / 偏暗<small>觉得整体太暗或太亮就调这里</small></div><div class="row" style="flex-wrap:nowrap"><input type="range" min="-30" max="30" step="5" data-in="brightBias" style="width:22vh;accent-color:var(--accent)"><span class="badge" id="brightBiasV"></span></div></div>'
      + '<div class="sline bm-night"><div class="lb">晚上亮度<small>按「外观」里的夜晚开始时间；越小越暗</small></div><div class="row" style="flex-wrap:nowrap"><input type="range" min="10" max="90" step="5" data-in="dimLevel" style="width:22vh;accent-color:var(--accent)"><span class="badge" id="dimLevelV"></span></div></div>'
      + sw('keepAwake', '屏幕常亮')
      + '</div>'
      + '<div class="cardx card" data-tab="disp"><h3>开机动画</h3>'
      + sw('boot', '开机动画')
      + BootFx.settingsHtml()
      + '</div>'
      + '<div class="cardx card" data-tab="disp"><h3>过热省电</h3>'
      + Heat.settingsHtml(sw, sl, nm)
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>地图</h3>'
      + '<div class="sline"><div class="lb">地图引擎<small>3D 更清楚、能倾斜；有问题可换回旧地图</small></div><div class="seg" data-seg="mapEngine"><button data-v="gl">3D 矢量地图</button><button data-v="classic">旧地图</button></div></div>'
      + sw('followDrive', '开车时地图跟着车', '不导航时也让车固定在下方、地图跟着转；拖开、放大或缩小地图 5 秒后自动回到跟车和原本的远近（只对 3D 地图有效）')
      + sw('autoZoom', '自动调远近', '开得快时拉远、快到路口时拉近；用手指缩放后 5 秒没碰就回到这个远近')
      + sl('mapFps', '地图流畅度', [['auto', '自动（卡了自动降到 30 帧）'], ['60', '60 帧'], ['30', '30 帧（省电、少发热）']])
      + sw('showFps', '显示帧数', '在地图右下角显示每秒多少帧，开车时看看顺不顺')
      + sw('navTilt', '导航时 3D 视角', '开始导航后地图自动倾斜，车在下方，前方看得更远（只对 3D 地图有效）')
      + sl('mapBase', '地图底图', [['ofm', 'OpenFreeMap（免费，OpenStreetMap 资料）'], ['tomtom', 'TomTom（用你的 TomTom 密钥，店铺比较齐全）']])
      + sl('poiDense', '地图上的店名', [['less', '少（只有大地方）'], ['mid', '中'], ['more', '多（放大后全部显示）']])
      + sw('poiDrive', '开车时只显示重要的店', '车速超过 20 km/h 时，地图上只留油站、停车场、餐厅、咖啡、医院，停下来再全部显示（只对 OpenFreeMap 底图有效）')
      + sl('mapProvider', '旧地图样式', [['osm', 'OpenStreetMap（夜间自动变深色）'], ['custom', '自定义瓦片地址']])
      + tx('customTiles', '自定义瓦片地址', '例如 MapTiler：https://api.maptiler.com/maps/streets-v2-dark/{z}/{x}/{y}.png?key=你的KEY', 'https://…/{z}/{x}/{y}.png')
      + sw('headingUp', '车头朝上', '关闭则固定北向朝上')
      + '<div class="sline"><div class="lb">车标样式<small>地图上代表你的车的图案，6 种可以选；在地图上长按车标也能换</small></div><button class="pbtn" id="puckBtn">选择</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>定位 (GPS)</h3>'
      + '<div class="row"><button class="pbtn pri" id="gpsCheck">检测定位</button></div><div id="gpsOut"></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>离线地图</h3>'
      + OfflineTiles.settingsHtml(sw, sl)
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>地图资料和密钥</h3>'
      + tx('tomtomKey', 'TomTom 密钥（路况）', '填了之后：地图上可以开「路况」，路线规划也会算进实时路况。免费注册：developer.tomtom.com → 登录 → Dashboard → Keys → 复制 API Key', '粘贴 TomTom API Key')
      + tx('mapillaryToken', 'Mapillary 街景（可选）', '地点卡里没照片时显示附近街景。免费注册 mapillary.com → Developers → 复制 Client Token', '粘贴 Client Token')
      + '<p class="note" style="margin-top:0">填了密钥才会用：搜索和附近会和 TomTom、OpenStreetMap 一起查，重复的合并，旁边标出来源。没填就照旧。</p>'
      + tx('googleKey', 'Google 地点密钥（要绑卡，每天最多用 150 次）', '搜不到的店再问 Google。console.cloud.google.com → 建项目 → 绑付款方式 → 启用 Places API (New) → 凭据 → 创建 API 密钥。不想绑卡就不填，用「贴 Google 地图分享链接」', '粘贴 Google API Key（AIza…）')
      + tx('hereKey', 'HERE 密钥', '搜地方、附近的店、路上的事故都会用。免费：developer.here.com → 注册 → 建 Project → Credentials → API Keys → Create API key（免费方案有每天或每月次数上限，用完就停）', '粘贴 HERE API Key')
      + sl('hereCap', 'HERE 每天最多问几次<small id="hereUse"></small>', [['30', '30 次'], ['60', '60 次'], ['100', '100 次'], ['150', '150 次']])
      + sl('hereCapM', 'HERE 每个月最多问几次（HERE 免费搜索是每月 5000 次）', [['1000', '1000 次'], ['2500', '2500 次（建议）'], ['4000', '4000 次']])
      + sw('hereSuggest', '打字时也问 HERE（次数用得很快）', '默认关：只在按「搜索」时才问 HERE。打开后每打一个字都问一次')
      + sl('googleCap', 'Google 每天最多问几次', [['50', '50 次'], ['100', '100 次'], ['150', '150 次（一个月约 4500）'], ['200', '200 次']])
      + tx('fsqKey', 'Foursquare 密钥', '餐厅、咖啡馆、店铺很多。foursquare.com/developers → 建 Project → Service API Key', '粘贴 Foursquare Service API Key')
      + '<div class="sline"><div class="lb">最近一次分享<small>分享来的地点放错位置时，按「查看」截图给我</small></div><button class="pbtn" id="lastShareBtn">查看</button></div>'
      + '<div class="sline"><div class="lb">搜索诊断<small>搜不到某个地方时：先在搜索框打好名字，再按「测试」，看每个来源有没有找到</small></div><button class="pbtn" id="srchDiag">测试</button></div><div id="srchDiagOut" class="note"></div>'
      + '<div class="sline"><div class="lb">隐藏的地方<small id="hidN">搜索结果按 ✕ 隐藏已经没了的地方，这里可以还原</small></div><button class="pbtn" id="hidList">查看</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>找位置的方法（朋友发地点）</h3>'
      + '<p class="note" style="margin-top:0">勾了的才用。照下面的顺序：Google 网页拿到坐标就直接出路线；拿不到才按地名去后面几个查（朋友直接打地址也一样，先拿去 Google 地图搜）；都找不到就打开搜索让你自己选。「最近一次分享」里看得到每一步。</p>'
      + sw('findGweb', '① Google 地图网页（最准）', '在后台把朋友发的 Google 链接跑一遍，等它给出地点坐标，最多 20 秒')
      + sw('findTt', '② TomTom 按地名查（比较准）', '要填 TomTom 密钥')
      + sw('findFsq', '③ Foursquare 按地名查', '要在上面填 Foursquare 密钥')
      + sw('findOsm', '④ OpenStreetMap 按地名查', '免费，不用密钥')
      + sl('country', '搜索的国家<small>搜地方只显示这个国家的；去别的国家玩的时候换一下</small>', Object.keys(SEARCH_LAND).map(k => [k, SEARCH_LAND[k].n]))
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>中文地名</h3>'
      + '<p class="note" style="margin-top:0">地图资料库里马来西亚的地方几乎只有英文 / 马来文名。用中文搜（或朋友发来中文地名）时，先换成英文名再查，结果显示「中文（英文）」；你选过的会记住，下次一打就有、没网也行。</p>'
      + sw('cnDict', '内置常用地名对照表', '吉隆坡、八打灵、蕉赖、谷中城、双威伟乐城、麦当劳…几百个常用地名和店名')
      + sw('cnAI', '对照表没有的问 Gemini', '用「问车子」那里填的 Gemini 密钥，问这个中文名在地图上叫什么（会把搜索的字传给 Google Gemini）')
      + '<div class="sline"><div class="lb">记住的中文地名<small id="cnN">—</small></div><button class="pbtn dng" id="cnClr">清除</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>测速相机</h3>'
      + sw('camAlert', '测速摄像头提醒', '前方有测速照相时在车速下面提醒（OpenStreetMap、JPJ 名单和自己标记的）')
      + '<div class="sline"><div class="lb">自己标记的测速<small id="myCamN">经过测速照相时，点地图右边的相机按钮标记</small></div><div class="row"><button class="pbtn" id="myCamList">管理</button></div></div>'
      + CamData.settingsHtml()
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>离线路线（西马）</h3>'
      + '<div class="sline"><div class="lb">西马路网<small id="offInfo">—</small></div><div class="row"><button class="pbtn" id="offDl">下载 / 停止</button><button class="pbtn" id="offTest">试算</button><button class="pbtn dng" id="offDel">删除</button></div></div>'
      + '<div class="sline"><div class="lb"><small>没网或路线服务器连不上时，平板自己算路线（开错路也能重新规划）。离线路线没有路名、实时路况和过路费，只有转弯指引。资料来自 OpenStreetMap（BRouter），大约每月更新一次就够</small></div></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>测试和记录</h3>'
      + '<div class="sline"><div class="lb">测试导航<small>在你旁边生成一条模拟路线，车自己开一趟（约 3 分钟），把收费站、测速、警察、更快路线、开错路、隧道、环岛、到达全部跑一遍，最后列出哪些正常、哪些不行。不上网、不用 Waze 次数</small></div><button class="pbtn" id="navTestBtn">开始测试</button></div>'
      + '<div class="sline"><div class="lb">行车记录<small>每次导航自动记下来（念了什么、重新规划、收费站、GPS 断掉、出错），最近 8 趟；有问题就分享给我</small></div><button class="pbtn" id="navLogBtn">查看</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>Waze 警察提醒</h3>'
      + tx('wazeKey', 'OpenWeb Ninja 密钥', '免费方案每月 50 次，用完就停、不会扣钱。导航时才查：开始查 1 次，40 分钟以上的长途开到一半再查 1 次，全程不到 10 分钟不查。路线上有人报警察，约 1 公里前一定念出来。app.openwebninja.com → Waze API → Start for free；密钥在 Account 页面', '')
      + sw('wazeOn', '导航时查 Waze', '关掉就不查、不用次数')
      + '<div class="sline"><div class="lb">次数<small id="wzInfo">—</small></div><button class="pbtn" id="wzTest">测试一次</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="nav"><h3>导航</h3>'
      + tx('shareTo', '分享到达时间给谁', '导航中 ⋯ → 分享到达时间（或说「分享到达时间」）：WhatsApp 小窗口打开、内容写好，你按发送。填 WhatsApp 号码（带国家码，例如 60123456789）；空着就每次自己选人', '60…')
      + sw('showLimit', '显示限速', '车速旁边显示当前路段限速，超速时车速变红。数据来自 TomTom（导航时）或 OpenStreetMap，小路可能没有')
      + '<div class="sline"><div class="lb">我的捷径<small id="scN">' + Shortcuts.label() + '</small></div><div class="row"><button class="pbtn" id="scList">管理</button></div></div>'
      + '<div class="sline"><div class="lb">住宅 / 公司<small>输入地址或在地图上放大头针；导航卡上长按也能改</small></div><div class="row"><button class="pbtn" id="setHome">设置住宅</button><button class="pbtn" id="setWork">设置公司</button><button class="pbtn" id="clrHome">清除住宅</button><button class="pbtn" id="clrWork">清除公司</button></div></div>'
      + '<p class="note">Google 地图的瓦片和导航不能直接放进自己的 app（服务条款不允许）。想用 Google 地图，把它加到「快捷应用」，一点就切过去。</p>'
      + sw('showInc', '地图上显示路况事件', '施工、封路、车道封闭、车祸、淹水…（要 TomTom 密钥）；导航时前方 1 公里和 300 米会提醒，前方封路自动改道')
      + sw('showFuel', '地图上显示油站', '导航时显示整条路线经过的油站；不导航时显示附近 3 公里（没有就 8、15 公里）；点红圈可加为途经点')
      + '</div>'
      + '<div class="cardx card" data-tab="nav"><h3>开车助手</h3>'
      + sl('fatigueH', '疲劳提醒：连续开车多久提醒休息', [['0', '关'], ['1.5', '1.5 小时'], ['2', '2 小时'], ['2.5', '2.5 小时'], ['3', '3 小时'], ['4', '4 小时']])
      + sw('morningCard', '早上出门卡', '早上 5–11 点第一次上车：今天天气、会不会下雨、去公司要多久')
      + sw('morningVoice', '早上出门卡要读出来', '')
      + sw('arrivePhoto', '快到目的地时显示街景', '剩 300 米弹出目的地前面那段路的照片（和车头同方向拍的），比较好认路口和门口；要填 Mapillary Token')
      + sl('arrivePhotoM', '街景提前多少米弹出', [['200', '200 米'], ['300', '300 米'], ['500', '500 米']])
      + sw('showHw', '大道上显示前方 R&R / 油站 / 出口', '导航中开在大道上时，地图左下角列出前面几个，写还有多远')
      + sw('showTolls', '地图上显示收费站', '蓝色收费站图标（OpenStreetMap）')
      + '<div class="sline"><div class="lb">我记录的路况<small id="hzN">' + (window.Hazards ? Hazards.label() : '') + '</small></div><div class="row"><button class="pbtn" id="hzList">管理</button></div></div>'
      + sw('parkNotify', '停车后把位置发到手机', '停超过 10 分钟就记下车子位置；开了「手机转发」（ntfy）会自动发到频道「你的频道名-car」，手机 ntfy app 订阅它就收得到')
      + sw('habitSuggest', '常去地点建议', '按你平常的习惯，主页上问「去公司？约 25 分钟」，点「出发」直接导航')
      + '</div>'
      + '<div class="cardx card" data-tab="nav"><h3>出门提醒</h3>'
      + DepRemind.settingsHtml(sw)
      + '</div>'
      + '<div class="cardx card" data-tab="nav"><h3>驾驶</h3>'
      + sw('driveLock', '开车时锁定设置页', '车速超过 15 km/h 时设置页暂时不能改（乘客可以点「我是乘客」解锁 5 分钟）')
      + '</div>'
      + '<div class="cardx card" data-tab="snd"><h3>提示声</h3>'
      + snd('overBeep', '超速提示', '超过限速 5 km/h 时（每 30 秒最多一次）', ['over'])
      + snd('camSound', 'AES / 测速照相', '左：约 500 米前；右：快到了（150 米）', ['cam1', 'cam2'])
      + snd('doorBeep', '车门 / 尾箱没关好', '行驶中有门没关时（要接上 ESP32 才知道车门状态）', ['door'])
      + snd('turnChime', '快到路口', '离转弯约 120 米时轻轻一声', ['turn'])
      + snd('arriveChime', '到达目的地', '', ['arrive'])
      + sw('speedVol', '按车速调音量', '开得越快音乐自动大声一点，盖过风噪路噪；慢下来再降回去（不会改你设定的音量）')
      + '<div class="sline"><div class="lb">车速调音量的幅度</div><div class="seg" data-seg="speedVolAmtS"><button data-v="1">小</button><button data-v="2">中</button><button data-v="3">大</button></div></div>'
      + sw('duckMusic', '提示时调低音乐', '提示声和语音播报响的时候，音乐先渐渐变小，播完再渐渐恢复（不会暂停音乐）')
      + '<p class="note">提示声是照特斯拉的风格自己合成的（短、柔和的「叮」），不是特斯拉的原版音效文件。</p>'
      + '</div>'
      + '<div class="cardx card" data-tab="snd"><h3>语音</h3>'
      + snd('voice', '语音播报', '转弯、测速照相、到达时用说的；点 ▶ 听听音色和音量', ['voice'])
      + sw('aiGlow', 'AI 顶部光效', '听你说话、AI 思考、回答的时候，屏幕最顶边有彩色光带（思考时左右摆动）')
      + '<div class="sline"><div class="lb">语音指令<small>点底栏左边的麦克风说话：「导航去 Pavilion」「回家」「附近油站」「下一首」「音量大一点」「打开雨云」「取消导航」</small></div><div class="sndr"><button class="pbtn" id="vcTry">试一下</button></div></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="music"><h3>音乐</h3>'
      + tx('musicPkg', '音乐卡连接的应用', '音乐卡只显示和控制这个应用（填包名），空白时点 ▶ 会打开它播放', YTM_PKG)
      + '<div class="sline"><div class="lb">后台预热<small>本 app 打开时在后台连上音乐 app，第一次点 ▶ 就马上播；真的播不了才会打开它的页面</small></div><span class="badge" id="warmSt">--</span></div>'
      + '<div class="sline"><div class="lb">歌词样式<small>自动 = 主页车子上方大字，切到别的页放顶栏。长按任何歌词也能换；点歌词：停车全屏、开车小窗</small></div><div class="seg" data-seg="lyrMode">'
      + Lyrics.MODES.map(m => '<button data-v="' + m[0] + '">' + m[1].replace('只要', '').replace('只在', '').replace('关掉歌词', '关') + '</button>').join('') + '</div></div>'
      + sw('lyrAuto', '歌词自动对拍（听歌声）', '一边放一边听人声什么时候开始唱，自动把歌词对准；对好了记住这首。要允许「麦克风」权限（只听响度，不录音）。你手动对过拍的歌不会被改')
      + sw('backGuard', '音乐 app 一全屏就自动返回', 'YT Music 变成全屏时马上替你按「返回」（嵌在左边时不动它）。同一个无障碍服务也负责打开 Maps、Waze 时自动进入平板分屏。要在系统「无障碍」里打开「Bezza Dash 防全屏」')
      + '<div class="sline"><div class="lb">无障碍服务「Bezza Dash 防全屏」<small id="bgState">—</small></div><div class="row"><button class="pbtn" id="bgGo">去打开</button><button class="pbtn" id="bgInfo">打不开？</button></div></div>'
      + '<div class="sline"><div class="lb">我的歌单<small>加几个 YT Music 歌单链接（歌单页面「分享」→ 复制链接）。语音说「播放 歌单名」「放我的歌单 xx」「play playlist xx」就直接放；没有这个名字才会当歌名去搜</small></div></div><div id="plEdit"></div><div class="row"><button class="pbtn" id="plAdd">添加歌单</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="msg"><h3>聊天消息卡片</h3>'
      + ChatMsg.settingsHtml(sw, tx)
      + '</div>'
      + '<div class="cardx card" data-tab="msg"><h3>朋友发地点（WhatsApp / 微信）</h3>'
      + sw('chatPlaces', '朋友在 WhatsApp / 微信发地点就弹出路线', '朋友在 Google 地图或 Waze 按「分享」→ WhatsApp / 微信 → 选你。平板要登录同一个 WhatsApp（关联设备）或微信，并给本 app「通知使用权」。只看这两个 app 里带地图链接、坐标或📍位置的消息，不存、不上传')
      + '<div class="sline"><div class="lb">检查<small id="chatDbg" style="white-space:pre-line">—</small></div><button class="pbtn" id="chatDbgBtn">刷新</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="msg"><h3>手机分享到平板（ntfy，后备）</h3>'
      + sw('relayOn', '接收手机发来的地点', '手机 Google 地图「分享」→ ntfy → 下面这个频道，平板就会显示路线')
      + '<div class="sline"><div class="lb">频道名<small>相当于密码，只告诉自己的手机</small></div><div class="row" style="flex-wrap:nowrap"><input type="text" data-in="relayTopic" spellcheck="false" autocomplete="off"><button class="pbtn" id="relayNew">换一个</button></div></div>'
      + tx('relayServer', '服务器', '默认 ntfy.sh；自己架了 ntfy 就填自己的地址', 'https://ntfy.sh')
      + '<div class="sline"><div class="lb">状态</div><span class="badge" id="relayState">--</span></div>'
      + '<p class="note">手机设置一次：① 装 ntfy（Play 商店）② 打开 ntfy 点「+」，频道名填上面这串，服务器用默认 → 订阅 ③ 以后在 Google 地图点地点 → 分享 → ntfy → 选这个频道 → 发送。</p>'
      + '</div>'
      + '<div class="cardx card" data-tab="apps"><h3>快捷应用</h3><small style="display:block;font-size:1.3vh;color:var(--dim);margin:-.4vh 0 1vh">每个 app 后面的按钮切换打开方式：嵌入（在 app 里面）→ 分屏（平板自带分屏，两边并排）→ 全屏</small><div id="appEdit"></div>'
      + sw('navSplit', '用 Waze / Google 地图导航时也分屏', '路线卡的「Waze」「Google」按钮：开在平板自带分屏的另一边，本 app 不会被盖住')
      + '<div class="row"><button class="pbtn" id="appAdd">添加空白</button></div>'
      + '<div class="chips" id="appPresets"></div>'
      + '<p class="note">「嵌入」打开的应用会出现在左边（需要该应用允许被嵌入，你改过的 YT Music / CoMaps 才行）。CoMaps 的包名 app.comaps 是按官方版填的，改过的 APK 如果不同请改掉。包名要和手机上安装的版本一致。不确定时：在手机上长按应用图标 → 应用信息，或在 Play 商店网址里看 id= 后面那串。</p>'
      + '</div>'
      + '<div class="cardx card" data-tab="apps"><h3>嵌入应用（左右分屏）</h3>'
      + '<div class="sline"><div class="lb">系统支持<small>快捷应用里打开「嵌入」的应用会盖在地图上（系统支持时），不支持就左右分屏</small></div><span class="badge" id="embedSup"></span></div>'
      + sl('embedShare', '左侧应用宽度', [['40', '40%'], ['50', '50%'], ['60', '60%']])
      + '</div>'
      + '<div class="cardx card" data-tab="car"><h3>顶栏</h3>'
      + sw('tbAutoNext', '导航时自动显示下一步', '长按顶栏任意一块可以换成别的内容。默认关闭，你选什么就显示什么。打开后，导航中如果顶栏上没有「下一步」，中间右边那块会自动换成下一步指示')
      + '<div class="sline"><div class="lb">顶栏布局<small>恢复成：天气 · 时间 | 续航 · 登录 · 路牌 | 平板温度 · 电量</small></div><button class="pbtn" id="tbReset">恢复默认</button></div></div>'
      + '<div class="cardx card" data-tab="car"><h3>上车蓝牙（自动判断上下车）</h3>'
      + sw('carBtOn', '用蓝牙判断上下车', '选一个每次上车都会连上的蓝牙（车上音响）。连着 = 在车上；断开 45 秒 = 下车：自动结束行程和导航，并记下停车位置。没连着的时候不记行程。app 关着也有效')
      + '<div class="sline"><div class="lb">蓝牙设备<small id="cbDev">还没选</small></div><div class="row"><button class="pbtn" id="cbPick">选择</button><button class="pbtn" id="cbClr">清除</button></div></div>'
      + '<div class="sline"><div class="lb">现在<small id="cbWhy"></small></div><span class="badge" id="cbState">--</span></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="car"><h3>OBD 引擎资料（蓝牙插头）</h3>'
      + sw('obdOn', '使用 OBD 蓝牙插头', '插在司机座仪表台下方的 OBD 口（例如 Vgate iCar 2 蓝牙版）。经典蓝牙的插头要先在平板蓝牙设置里配对，密码 1234 或 0000')
      + '<div class="sline"><div class="lb">插头<small id="obdDev">还没选</small></div><div class="row"><button class="pbtn" id="obdPick">选择插头</button><button class="pbtn" id="obdBt">蓝牙设置</button></div></div>'
      + '<div class="sline"><div class="lb">状态<small id="obdWhy"></small></div><span class="badge" id="obdState">--</span></div>'
      + '<div class="obdlive" id="obdLive"></div>'
      + sw('obdSpeed', '车速用 OBD 的', '比 GPS 准，隧道和高楼旁边也有')
      + sw('obdShowCar', '车辆页显示引擎资料', '转速、水温、油耗、引擎负荷')
      + sw('obdWarnHot', '水温过高警告', '超过下面的温度就大字 + 语音提醒，要马上靠边熄火')
      + sl('obdHotC', '水温警告线', [['100', '100°C'], ['105', '105°C（建议）'], ['110', '110°C']])
      + sw('obdWarnCharge', '电压 / 充电异常警告', '熄火、发动那一下、引擎开着分开判断，持续一段时间才算，也会记住你车子平常的电压。数字在「仪表」页长按电压卡片改')
      + '<div class="sline"><div class="lb">故障码<small id="obdDtc">按「读取」看引擎故障灯为什么亮</small></div><div class="row"><button class="pbtn" id="obdRead">读取</button><button class="pbtn" id="obdClear">清除</button></div></div>'
      + '<p class="note">油量和排挡（P/R/N/D）不是每台车都会给，接上后上面灰色的就是你的车没提供。电压是插头自己量的（没熄火 13.5–14.5 V 正常）。</p>'
      + '</div>'
      + '<div class="cardx card" data-tab="car"><h3>胎压传感器（蓝牙）</h3>'
      + sw('tpmsOn', '接收蓝牙胎压传感器', '气嘴帽式蓝牙传感器（配 TPMSII / SYTPMS app 那种），不用配对，平板直接收。显示在音乐卡第 3 页')
      + sl('tireLow', '胎压低于多少提醒', [['28', '28 psi'], ['30', '30 psi（建议）'], ['32', '32 psi']])
      + '<div class="sline"><div class="lb">传感器<small>收到的会列在下面；按「左前 / 右前 / 左后 / 右后」指定是哪个轮子</small></div><span class="badge" id="tpmsState">--</span></div>'
      + '<div id="tpmsList"></div>'
      + '<div class="sline"><div class="lb">侦测工具<small>收不到你的传感器时打开，靠近轮胎、把下面的原始讯号截图给我</small></div><button class="pbtn" id="tpmsDiag">开始侦测</button></div>'
      + '<div class="rawlog" id="tpmsRaw"></div>'
      + '<p class="note">你的标准胎压是 36 psi（前后一样）。传感器停着时大约每几分钟才送一次，车子开起来就会常常送。打气前要先把传感器拧下来。</p>'
      + '</div>'
      + '<div class="cardx card" data-tab="car"><h3>ESP32 连接</h3>'
      + tx('wsUrl', 'WebSocket 地址', '格式 ws://地址/ws', 'ws://192.168.4.1/ws')
      + tx('token', '配对密钥', '连上后先发送 {"auth":"密钥"}，ESP32 校验通过才接受指令；留空则不发送')
      + sw('demo', '演示模式', '用假数据预览全部界面，不连接 ESP32')
      + '</div>'
      + '<div class="cardx card" data-tab="car"><h3>摄像头</h3>'
      + tx('camUrl', 'MJPEG 视频流地址', '例如 ESP32-CAM：http://192.168.4.2:81/stream', 'http://…/stream')
      + sw('camAuto', '挂 R 挡自动打开', '需要 ESP32 发送挡位')
      + '</div>'
      + '<div class="cardx card" data-tab="car"><h3>警告阈值</h3>'
      + nm('warnVolt', '车电池电压低于（V）', '建议 11.8', 0.1)
      + nm('warnTemp', '车内温度高于（°C）', '建议 45', 1)
      + '</div>'
      + '<div class="cardx card" data-tab="log"><h3>保养和路税</h3>'
      + '<div class="sline"><div class="lb">现在状况<small id="svcState">—</small></div><div class="row"><button class="pbtn" id="svcOil">刚换了机油</button></div></div>'
      + nm('oilEveryKm', '每多少公里换机油', 'Bezza 一般 10000（半合成 5000）', 500)
      + nm('oilEveryMon', '或每几个月换', '一般 6', 1)
      + '<div class="sline"><div class="lb">上次换机油日期<small>第一次用：填上次换的日期，和下面「换机油后已开」</small></div><input type="date" data-in="oilDate"></div>'
      + nm('oilSince', '换机油后已开（公里）', '看仪表板或上次的贴纸算一下；以后 app 会自己累计', 100)
      + '<div class="sline"><div class="lb">路税到期日<small>到期前 30 天开始提醒</small></div><input type="date" data-in="roadTax"></div>'
      + '<div class="sline"><div class="lb">保险到期日</div><input type="date" data-in="insurance"></div>'
      + '<div class="sline"><div class="lb">驾照到期日<small>只记录，和手机同步</small></div><input type="date" data-in="license"></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="log"><h3>油耗和油钱</h3>'
      + '<div class="sline"><div class="lb">油价<small id="fpState">—</small></div><div class="seg" data-seg="fuelType"><button data-v="ron95">RON95</button><button data-v="ron97">RON97</button><button data-v="diesel">柴油</button></div></div>'
      + nm('fuelPrice', '自己的油价（RM / 升）', '填 0 = 用官方价；有补贴（例如 BUDI95）就填你付的价钱', 0.01)
      + sw('fuelAuto', '油耗用 OBD 自动算', '接了 OBD 插头：按引擎实际用的油，算最近约 300 公里的平均，自动更新下面的油耗（开满 30 公里后才开始更新）')
      + '<div class="sline"><div class="lb">OBD 算出来的平均油耗<small id="fuelAvgInfo">—</small></div></div>'
      + nm('fuelCons', '油耗（升 / 100 公里）', '仪表板 AVG 是 km/L 的话：100 ÷ 那个数字 = 这里的数字；开了「自动算」会自己更新', 0.1)
      + nm('tankL', '油箱多少升', 'Bezza 36', 1)
      + '<div class="sline"><div class="lb">现在还能跑多少公里<small id="fillState">看仪表板上的剩余里程，填进来按「设定」</small></div><div class="row"><input type="number" id="fsRange" inputmode="numeric" min="0" max="1000" step="1" placeholder="公里" style="width:14vh"><button class="pbtn" id="fsSet">设定</button></div></div>'
      + nm('fuelWarn1', '第一次提醒（续航剩多少公里）', '续航低于这个数，响一次提醒；默认 100', 1)
      + nm('fuelWarn2', '第二次提醒（续航剩多少公里）', '再低到这个数，再提醒一次；默认 50', 1)
      + '<div class="sline"><div class="lb">加满油了<small>加满时点一下，续航从满箱重新算</small></div><div class="row"><button class="pbtn" id="svcFill">刚加满油</button></div></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="log"><h3>问车子（AI + 小百科）</h3>'
      + '<div class="sline"><div class="lb">车子小百科<small>从车主手册整理：保险丝、警告灯、保养、胎压、机油…不用网络。语音说「请问 冷气不冷怎么办」也会来这里找</small></div><div class="row"><button class="pbtn" id="kbOpen">打开</button></div></div>'
      + sw('voiceFollow', 'AI 答完继续听', 'AI 回答完自动再听几秒，可以直接追问；放歌、导航这些指令之后不会；正在放歌时也不会')
      + tx('geminiKey', 'Google Gemini 免费密钥', '填了就用 AI 回答（参考你的车主手册），没网或额度用完自动改用小百科。到 aistudio.google.com 用 Google 账号免费申请', 'AIza…')
      + tx('groqKey', 'Groq 密钥（备用 AI）', 'Gemini 额度用完、太忙或出错时自动改问 Groq，你不会感觉到切换。console.groq.com → API Keys → Create', 'gsk_…')
      + tx('ghKey', 'GitHub token（备用 AI，免费）', 'Gemini 3 秒还没开始回答、额度用完或出错时，自动改问 GitHub 的 AI，你不会感觉到切换。不用绑卡；每天有次数上限，用完当天就不用。github.com/settings/personal-access-tokens/new → Account permissions → Models 选 Read-only', 'github_pat_…')
      + '</div>'
      + '<div class="cardx card" data-tab="sys"><h3>软件更新</h3>'
      + '<div class="sline"><div class="lb">软件更新<small id="updInfo">--</small></div><div class="row"><button class="pbtn" id="updCheck">检查更新</button></div></div>'
      + '<p class="note">新版本会在顶栏出现「有新版本」。车在动时不会安装。</p>'
      + '</div>'
      + '<div class="cardx card" data-tab="sys"><h3>备份和还原</h3>'
      + Backup.settingsHtml()
      + '</div>'
      + '<div class="cardx card" data-tab="sys"><h3>错误记录</h3>'
      + ErrLogUI.settingsHtml()
      + '</div>'
      + '<div class="cardx card" data-tab="sys"><h3>关于</h3>'
      + '<div class="sline"><div class="lb">版本</div><span class="badge">Bezza Dash ' + VERSION + '</span></div>'
      + '<div class="sline"><div class="lb">APK 桥接</div><span class="badge" id="aboutBridge"></span></div>'
      + '<div class="sline"><div class="lb">读取正在播放<small>让音乐条显示歌名，也用来接收 WhatsApp / 微信 里朋友发的地点。需要在系统里给本应用「通知使用权」；其它通知不看</small></div><div class="row"><span class="badge" id="aboutNotif"></span><button class="pbtn" id="notifBtn">去授权</button></div></div>'
      + '<div class="row" style="margin-top:1vh"><button class="pbtn" id="replayBoot">重播开机动画</button><button class="pbtn dng" id="resetCfg">恢复默认设置</button></div>'
      + '<p class="note">地图数据 © OpenStreetMap 贡献者（ODbL）；3D 地图 OpenFreeMap、MapLibre GL（BSD）；搜索 Nominatim / Photon（komoot）；路线 OSRM；附近地点 Overpass（OpenStreetMap）；天气 Open-Meteo.com（CC BY 4.0）；路况和路况路线 TomTom（需自己的密钥）；手机转发 ntfy.sh。</p>'

      + '</div>'
      + '</div>';
    const SW = ['#c9ced6', '#e5e7eb', '#8b95a5', '#d6483f', '#2f6fd6', '#1f2933'];
    $('appPresets').innerHTML = APP_PRESETS.map((a, i) => '<button class="chip" data-preset="' + i + '">+ ' + esc(a.name) + '</button>').join('');

    this.fold();
    this.tab(store.get('stab', 'fav'));
    $('sSearch').addEventListener('input', e => this.search(e.target.value));
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const id = b.id;
      if (id === 'bootPrev') BootFx.preview(CFG.bootStyle);
      else if (id === 'heatClr') { Heat.log = []; store.set('heatLog', []); Heat.paint(); }
      else if (id === 'tcClear') { if (confirm('清除离线地图？之后要重新上网下载。')) { const br = BRIDGE(); try { br && br.tileCacheClear && br.tileCacheClear(); } catch (_) {} setTimeout(() => OfflineTiles.paint(), 800); toast('已清除离线地图'); } }
      else if (id === 'camDataUpd') CamData.update(true);
      else if (id === 'cnClr') { if (confirm('清除记住的中文地名？')) { CnName.learnt = {}; CnName.aiCache = {}; store.set('cnLearn', {}); store.set('cnAI', {}); this.refresh(); } }
      else if (id === 'depAdd') { DepRemind.list().push({ time: '08:00', days: 'work', to: 'work' }); saveCfg(); DepRemind.paint(); if (!CFG.work) toast('还没设公司地址：在「导航」卡片设置住宅 / 公司', 3500); }
      else if (b.dataset.depdel != null) { DepRemind.list().splice(+b.dataset.depdel, 1); saveCfg(); DepRemind.paint(); }
      else if (id === 'bakSave') Backup.save();
      else if (id === 'bakLoad') Backup.load();
      else if (id === 'errRef') ErrLogUI.paint();
      else if (id === 'errClr') ErrLogUI.clear();
    });
    el.addEventListener('change', e => {
      const d = e.target.closest('[data-dep]'); if (!d) return;
      const [i, f] = d.dataset.dep.split('.'), r = DepRemind.list()[+i]; if (!r) return;
      r[f] = d.value; saveCfg();
    });
    el.addEventListener('click', e => {
      const st = e.target.closest('[data-stab]'); if (st) { this.tab(st.dataset.stab); return; }
      const lb = e.target.closest('.lb.cut, .lb.open'); if (lb && !e.target.closest('button,input,select,a')) { lb.classList.toggle('open'); lb.classList.toggle('cut', !lb.classList.contains('open')); return; }
      const sg = e.target.closest('.seg [data-v]'); if (sg) { const k = sg.parentNode.dataset.seg; if (CFG[k] === sg.dataset.v) return; CFG[k] = sg.dataset.v; saveCfg(); this.apply(k); this.refresh(); return; }
      const t = e.target.closest('[data-tog]'); if (t) { const k = t.dataset.tog; CFG[k] = !CFG[k]; saveCfg(); this.apply(k); this.refresh(); return; }
      const p = e.target.closest('[data-preset]'); if (p) { CFG.apps.push(Object.assign({}, APP_PRESETS[+p.dataset.preset])); saveCfg(); renderApps(); this.refresh(); return; }
      const d = e.target.closest('[data-appdel]'); if (d) { CFG.apps.splice(+d.dataset.appdel, 1); saveCfg(); renderApps(); this.refresh(); return; }
      const em = e.target.closest('[data-appemb]'); if (em) {
        const a = CFG.apps[+em.dataset.appemb], fixed = EMBED_DEFAULT_PKGS.includes(a.pkg) || a.pkg === (CFG.musicPkg || YTM_PKG);
        if (fixed) { toast(a.name + ' 一直嵌在 app 里打开'); return; }
        const cur = a.embed ? 'embed' : (a.open || 'split'), nx = { embed: 'split', split: 'full', full: 'embed' }[cur];
        a.embed = nx === 'embed'; a.open = nx === 'embed' ? 'split' : nx; saveCfg(); this.refresh();
        toast(a.name + { embed: ' 嵌在 app 里打开（有的 app 不支持，会变全屏）', split: ' 用平板自带分屏打开', full: ' 全屏打开' }[nx], 2500); return;
      }
      const u = e.target.closest('[data-appup]'); if (u) { const i = +u.dataset.appup; if (i > 0) { const a = CFG.apps; [a[i - 1], a[i]] = [a[i], a[i - 1]]; saveCfg(); renderApps(); this.refresh(); } return; }
    });
    el.addEventListener('input', e => {
      const si = e.target.closest && e.target.closest('[data-in]'); if (si && SaveBar.staged(si)) SaveBar.mark(si);
      if (e.target.dataset && e.target.dataset.in === 'bootBrandCustom') { CFG.bootBrandCustom = e.target.value; BootFx.applyBrand(); }
      if (e.target.dataset && e.target.dataset.in === 'spdScale') { CFG.spdScale = +e.target.value; applySpdScale(); }
      if (e.target.dataset && e.target.dataset.in === 'dimLevel') { CFG.dimLevel = +e.target.value; $('dimLevelV').textContent = CFG.dimLevel + '%'; Dim.apply(true); }
      if (e.target.dataset && e.target.dataset.in === 'manualBright') { CFG.manualBright = +e.target.value; Dim.apply(true); }
      if (e.target.dataset && e.target.dataset.in === 'brightBias') { CFG.brightBias = +e.target.value; $('brightBiasV').textContent = (CFG.brightBias > 0 ? '+' : '') + CFG.brightBias; Dim.apply(true); }
    });   // 拖滑块时即时看到效果
    el.addEventListener('change', e => {
      const i = e.target.closest('[data-in]'); if (i) {
        if (SaveBar.staged(i)) { SaveBar.mark(i); return; }
        this.commit(i); return;
      }
      const a = e.target.closest('[data-appf]'); if (a) { const [idx, f] = a.dataset.appf.split('.'); CFG.apps[+idx][f] = a.value.trim(); saveCfg(); renderApps(); }
    });
    $('appAdd').addEventListener('click', () => { CFG.apps.push({ name: '新应用', pkg: 'com.example.app', color: '#6b7280' }); saveCfg(); renderApps(); this.refresh(); });
    if (window.PlayList) PlayList.bind();
    $('setHome').addEventListener('click', () => PlacePick.start('home'));
    $('setWork').addEventListener('click', () => PlacePick.start('work'));
    $('clrHome').addEventListener('click', () => { CFG.home = null; saveCfg(); updatePlaces(); toast('已清除住宅'); });
    $('clrWork').addEventListener('click', () => { CFG.work = null; saveCfg(); updatePlaces(); toast('已清除公司'); });
    $('replayBoot').addEventListener('click', () => { store.set('replayBoot', 1); location.reload(); });
    $('resetCfg').addEventListener('click', () => { if (confirm('恢复默认设置？行程记录会保留。')) { try { localStorage.removeItem('bezzaDash.v4.settings'); } catch (e) {} location.reload(); } });
    $('gpsCheck').addEventListener('click', () => this.checkGps());
    el.addEventListener('click', e => { const b = e.target.closest('[data-kchk]'); if (b) KeyCheck.run(b.dataset.kchk, el); });
    $('srchDiag').addEventListener('click', () => Nav.diagSearch(String($('q').value || '').trim() || 'Mama Love'));
    $('relayNew').addEventListener('click', () => { if (!confirm('换一个新频道名？手机上也要改成新的。')) return; CFG.relayTopic = newRelayTopic(); saveCfg(); this.refresh(); Relay.connect(); });
    $('chatDbgBtn').addEventListener('click', () => this.chatDbg());
    $('lastShareBtn').addEventListener('click', () => {
      const x = store.get('lastShare', null); if (!x) { toast('还没有收到过分享的链接'); return; }
      Ask.show('最近一次分享（' + new Date(x.at).toLocaleString() + '）', '文字：' + x.text + '\n\n链接：\n' + x.urls.join('\n') + '\n\n结果：' + (x.ll ? x.ll.map(v => (+v).toFixed(5)).join(', ') : '没有坐标，按「' + (x.query || x.name) + '」查') + (x.body ? '\n网页 ' + x.body + ' 字' : '') + (x.snip ? '\n\n' + x.snip : ''), [{ t: '知道了', pri: true }]);
      if (x.steps && x.steps.length) $('askS').textContent += '\n\n步骤：\n' + x.steps.join('\n');
      $('askS').style.whiteSpace = 'pre-line'; $('askS').style.wordBreak = 'break-all';
    });
    $('hidList').addEventListener('click', () => {
      if (!Hidden.list.length) { toast('还没有隐藏任何地方'); return; }
      const L = Hidden.list.slice(-8).reverse();
      Ask.show('隐藏的地方', '按一下就还原（显示最近 8 个）', L.map(h => ({ t: h.name, sub: (SRC_LBL[h.src] || h.src) + ' · 按一下还原', run: () => { Hidden.restore(h.k); toast('已还原「' + h.name + '」'); this.refresh(); } })).concat([{ t: '关闭' }]));
    });
    $('cbPick').addEventListener('click', () => CarBt.pick());
    $('cbClr').addEventListener('click', () => CarBt.clear());
    $('tbReset').addEventListener('click', () => { store.set('topbar', {}); location.reload(); });
    $('obdPick').addEventListener('click', () => Obd.pick());
    $('obdBt').addEventListener('click', () => { const b = BRIDGE(); if (b && b.btSettings) b.btSettings(); else toast('只有安装 APK 后才能用'); });
    $('obdRead').addEventListener('click', () => Obd.job('dtc'));
    $('obdClear').addEventListener('click', () => { if (confirm('清除故障码会把引擎故障灯关掉，但问题没修好的话还会再亮。确定清除？')) Obd.job('clear'); });
    $('tpmsDiag').addEventListener('click', () => Tpms.toggleDiag());
    $('tpmsList').addEventListener('click', e => { const b = e.target.closest('[data-tw]'); if (b) Tpms.assign(b.dataset.id, b.dataset.tw); });
    $('notifBtn').addEventListener('click', () => { const b = BRIDGE(); if (b && b.openNotificationAccess) b.openNotificationAccess(); else toast('只有安装 APK 后才需要这一步'); });
  },
  commit(i) {
    const k = i.dataset.in; let v = i.value;
    if (i.type === 'number' || i.type === 'range' || k === 'embedShare') { v = parseFloat(v); if (!isFinite(v)) return false; }
    CFG[k] = v; saveCfg(); this.apply(k); return true;
  },
  apply(k) {
    if (k === 'lyrMode' || k === 'lyrAuto') { if (k === 'lyrAuto' && CFG.lyrAuto) { LyrSync.st = ''; LyrSync.done = {}; } Lyrics.paint(true); LyrSync.tick(); }
    else if (k === 'demo') { applyMode(); }
    else if (k === 'wsUrl' || k === 'token') { if (!CFG.demo) applyMode(); }
    else if (['theme', 'dayStart', 'nightStart'].includes(k)) Theme.apply();
    else if (k === 'tomtomKey') {
      let v = String(CFG.tomtomKey || '').trim();
      const m = v.match(/[?&]key=([A-Za-z0-9_-]{10,})/);                // 贴了整条网址：自动取出 key= 后面那段
      if (m) { v = m[1]; toast('已从网址里取出密钥', 2200); }
      else if (/YOUR-API-KEY/i.test(v)) { v = ''; toast('这是示范网址，里面没有你的密钥。到 TomTom 后台 Keys 页面复制', 3600); }
      CFG.tomtomKey = v.replace(/\s+/g, ''); CFG.keysAt = Date.now(); saveCfg(); if (window.Phone && Phone.sync) Phone.sync();
      const inp = document.querySelector('[data-in="tomtomKey"]'); if (inp && inp.value !== CFG.tomtomKey) inp.value = CFG.tomtomKey; if (CFG.tomtomKey && CFG.traffic == null) CFG.traffic = true; applyTraffic(); }
    else if (k === 'spdScale') applySpdScale();
    else if (k === 'dimLevel' || k === 'nightDim' || k === 'brightMode' || k === 'brightBias' || k === 'manualBright') Dim.apply(true);
    else if (k === 'showFuel') FuelMap.refresh(true);
    else if (k === 'showTolls') { Tolls.lastQ = 0; Tolls.at = null; Tolls.paint(); Tolls.refresh(); }
    else if (k === 'arrivePhotoM') { CFG.arrivePhotoM = +CFG.arrivePhotoM || 300; saveCfg(); }
    else if (k === 'oilSince') { CFG.oilGps = Math.round(Drives.odo - (+CFG.oilSince || 0) * 1000); if (!CFG.oilDate) CFG.oilDate = Drives.dayKey(Date.now()); CFG.oilSince = null; saveCfg(); this.refresh(); }
    else if (k === 'speedVolAmtS') { CFG.speedVolAmt = +CFG.speedVolAmtS || 2; saveCfg(); }
    else if (k === 'fuelType' || k === 'fuelPrice' || k === 'fuelCons') { if (k === 'fuelPrice' && !(CFG.fuelPrice > 0)) { CFG.fuelPrice = null; saveCfg(); } this.refresh(); }
    else if (k === 'clock12') { tick(); if (Nav.state === 'active') Nav.update(); if (WxPop.isOpen()) WxPop.render(); }
    else if (k === 'voice') NavSnd.set(CFG.voice ? 'voice' : (NavSnd.mode() === 'mute' ? 'mute' : 'chime'), true);
    else if (k === 'showInc') Incidents.refresh(true);
    else if (k === 'duckMusic') { const b = BRIDGE(); if (b && b.setDuckMusic) try { b.setDuckMusic(CFG.duckMusic !== false); } catch (e) {} }
    else if (k === 'showFps') $('fpsM').style.display = CFG.showFps ? '' : 'none';
    else if (k === 'mapEngine') { toast('正在切换地图…'); setTimeout(() => location.reload(), 500); }
    else if (k === 'mapProvider' || k === 'customTiles') MapView.redraw();
    else if (k === 'bootStyle') BootFx.preview(CFG.bootStyle);
    else if (['heatSave', 'heatRes', 'heatAt', 'heatAtC', 'heatBack', 'heatBackC', 'heatThermal'].includes(k)) { if (Heat.on) { if (CFG.heatSave === false) Heat.exit(); else Heat.res(true); } if (Battery.temp != null) Heat.onTemp(Battery.temp); }
    else if (k === 'tileCache' || k === 'tileCacheMb') OfflineTiles.sync();
    else if (k === 'msgCards') ChatMsg.sync();
    else if (k === 'mapBase') { if (CFG.mapBase === 'tomtom' && !CFG.tomtomKey) { toast('要先在上面填 TomTom 密钥', 3000); CFG.mapBase = 'ofm'; } saveCfg(); if (MapView.setBase) MapView.setBase(CFG.mapBase); }
    else if (k === 'poiDense' || k === 'poiDrive') { saveCfg(); if (MapView.setPoiMode) MapView.setPoiMode({ dense: CFG.poiDense, drive: CFG.poiDrive !== false && (currentSpeed().v || 0) > 20 }); }
    else if (k === 'headingUp') MapView.setHeadingUp(CFG.headingUp);
    else if (k === 'keepAwake') applyKeepAwake();
    else if (k === 'relayOn' || k === 'relayServer' || k === 'relayTopic') { if (k === 'relayTopic') CFG.relayTopic = String(CFG.relayTopic || '').trim().replace(/[^-_A-Za-z0-9]/g, '') || newRelayTopic(); saveCfg(); Relay.connect(); }
    else if (k === 'navSplit' || k === 'chatPlaces') syncMusicPkg();
    else if (k === 'obdOn') { saveCfg(); Obd.start(); if (CFG.obdOn && !CFG.obdAddr) setTimeout(() => Obd.pick(), 300); }
    else if (k === 'obdShowCar' || k === 'obdHotC') { saveCfg(); Obd.paint(); }
    else if (k === 'tpmsOn') { saveCfg(); Tpms.start(); Tires.render(); }
    else if (k === 'country') { CFG.countryAt = Date.now(); saveCfg(); if (window.Phone && Phone.sync) Phone.sync(); }
    else if (k === 'googleKey' || k === 'fsqKey' || k === 'hereKey') { CFG[k] = String(CFG[k] || '').trim(); if (k === 'hereKey') CFG.keysAt = Date.now(); saveCfg(); if (k === 'hereKey' && window.Phone && Phone.sync) Phone.sync(); if (k === 'hereKey') Incidents.refresh(true); }
    else if (k === 'tireLow') { saveCfg(); Tires.render(); }
    else if (k === 'musicPkg' || k === 'backGuard') { syncMusicPkg(); renderMedia(); if (k === 'backGuard' && CFG.backGuard !== false && !BackGuard.on()) toast('还要在系统「无障碍」里打开「Bezza Dash 防全屏」，点下面的「去打开」', 3500); }
    else if (k === 'camUrl') $('camUrlShow').textContent = CFG.camUrl || '未设置';
    else if (k === 'uiLang') { if (window.UI_LANG) UI_LANG.set(CFG.uiLang); }
    else if (k === 'bootBrand' || k === 'bootBrandCustom') {
      BootFx.applyBrand();
      const row = document.querySelector('.bootBrandCustom'); if (row && k === 'bootBrand') row.hidden = CFG.bootBrand !== 'custom';
    }
    render();
  },
  chatDbg() { const b = BRIDGE(), el = $('chatDbg'); if (!el) return; let t = '只有安装 APK 后才能用'; try { if (b && b.chatDebug) t = b.chatDebug(); } catch (e) {} el.textContent = t; },
  refresh() {
    if ($('fuelAvgInfo')) $('fuelAvgInfo').textContent = FuelAvg.label();
    if ($('wzInfo')) $('wzInfo').textContent = Waze.label();
    try { Offline.paint(); } catch (e) {}
    try { Heat.paint(); OfflineTiles.paint(); CamData.paint(); DepRemind.paint(); ErrLogUI.paint(); } catch (e) {}
    if ($('cnN')) $('cnN').textContent = Object.keys(CnName.learnt).length ? '已记住 ' + Object.keys(CnName.learnt).length + ' 个' : '还没有';
    const el = $('sub-set'); if (!el.firstChild) return;
    this.chatDbg();
    if (window.Obd) Obd.paint(); if (window.Tpms) Tpms.paint();
    if ($('hidN')) $('hidN').textContent = Hidden.list.length ? '已隐藏 ' + Hidden.list.length + ' 笔；按「查看」可以还原' : '搜索结果按 ✕ 隐藏已经没了的地方，这里可以还原';
    { const b = BRIDGE(), w = $('warmSt'); if (w) { let t = '没有 APK 桥接'; try { if (b && b.musicWarmState) t = b.musicWarmState(); } catch (e) {} w.textContent = t; } }
    BackGuard.paint(); if ($('hzN') && window.Hazards) $('hzN').textContent = Hazards.label();
    CFG.speedVolAmtS = String(CFG.speedVolAmt || 2);
    if ($('hereUse')) $('hereUse').textContent = '今天已经问了 ' + HERE.use().n + ' 次，这个月 ' + HERE.useM().n + ' 次';
    if ($('svcState') && window.Service && window.FuelPrice) { $('svcState').textContent = Service.status(); $('fpState').textContent = FuelPrice.label() + ' · 现在算的是 RM ' + FuelPrice.price().toFixed(2) + ' / 升';
      const rl = Service.rangeLeft(); $('fillState').textContent = window.FuelState ? FuelState.label() : rl == null ? '加满时点一下，回家路上油不多会提醒' : '加满后已开 ' + Math.round((Drives.odo - CFG.fillGps) / 1000) + ' 公里，估计还能开 ' + Math.max(0, Math.round(rl)) + ' 公里'; }
    el.querySelectorAll('[data-tog]').forEach(t => t.classList.toggle('on', !!CFG[t.dataset.tog]));
    el.querySelectorAll('.seg').forEach(g => g.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', (CFG[g.dataset.seg] || '') === b.dataset.v)));
    el.querySelectorAll('.themetime').forEach(r => r.style.display = CFG.theme === 'time' ? '' : 'none');
    el.querySelectorAll('[data-in]').forEach(i => { if (document.activeElement !== i && !SaveBar.dirty.has(i.dataset.in)) i.value = CFG[i.dataset.in] == null ? '' : CFG[i.dataset.in]; });
    const brandCustom = CFG.bootBrand === 'custom';
    el.querySelectorAll('.bootBrandCustom').forEach(row => { row.hidden = !brandCustom; });
    BootFx.applyBrand();
    $('appEdit').innerHTML = CFG.apps.map((a, i) => '<div class="approw"><input data-appf="' + i + '.name" value="' + esc(a.name) + '" placeholder="名称"><input data-appf="' + i + '.pkg" value="' + esc(a.pkg) + '" placeholder="包名" spellcheck="false"><div class="row" style="gap:.5vh;flex-wrap:nowrap"><button class="embtn' + (a.embed || (a.open || 'split') === 'split' ? ' on' : '') + '" data-appemb="' + i + '">' + (a.embed || EMBED_DEFAULT_PKGS.includes(a.pkg) || a.pkg === (CFG.musicPkg || YTM_PKG) ? '嵌入' : (a.open || 'split') === 'split' ? '分屏' : '全屏') + '</button><button data-appup="' + i + '" style="color:var(--dim)">↑</button><button data-appdel="' + i + '">×</button></div></div>').join('');
    if (window.PlayList) PlayList.render();
    $('aboutBridge').textContent = BRIDGE() ? '已连接' : '未检测到（浏览器预览）';
    { const b = BRIDGE(); let ok = null; try { if (b && b.hasNotificationAccess) ok = b.hasNotificationAccess(); } catch (e) {} $('aboutNotif').textContent = ok === null ? '仅 APK' : ok ? '已授权' : '未授权'; }
    $('camUrlShow').textContent = CFG.camUrl || '未设置';
    Relay.setState(Relay.state);
    $('spdScaleV').textContent = (CFG.spdScale || 100) + '%';
    if ($('dimLevelV')) $('dimLevelV').textContent = (CFG.dimLevel || 40) + '%';
    if ($('brightBiasV')) $('brightBiasV').textContent = ((+CFG.brightBias || 0) > 0 ? '+' : '') + (+CFG.brightBias || 0);
    $('sub-set').dataset.bm = Dim.mode();
    if ($('updInfo')) Update.renderInfo();
    this.favPaint();
    if ($('myCamN')) MyCams.save();
    { const b = BRIDGE(); let lv = ''; try { if (b && b.windowExtensionLevel) lv = ' · 扩展 ' + b.windowExtensionLevel() + ' 级'; } catch (e) {}
      $('embedSup').textContent = !b ? '仅 APK' : ({ overlay: '盖在地图上（特斯拉式）', split: '左右分屏', none: '不支持（普通打开）' }[Embed.sysMode()] || '') + lv; }
  },
  checkGps() {
    const out = $('gpsOut'); out.textContent = '检测中…';
    const lines = [];
    lines.push('浏览器定位接口：' + ('geolocation' in navigator ? '可用' : '不可用'));
    lines.push('安全环境：' + (window.isSecureContext ? '是' : '否（http 页面在手机浏览器里会被拒绝；APK 内不受影响）'));
    const done = () => { out.innerHTML = lines.map(esc).join('<br>'); };
    const perm = navigator.permissions ? navigator.permissions.query({ name: 'geolocation' }).then(p => { lines.push('权限：' + ({ granted: '已允许', denied: '被拒绝', prompt: '尚未询问' }[p.state] || p.state)); }).catch(() => {}) : Promise.resolve();
    perm.then(() => {
      if (!('geolocation' in navigator)) return done();
      navigator.geolocation.getCurrentPosition(p => {
        lines.push('定位成功，精度 ±' + Math.round(p.coords.accuracy) + ' 米');
        lines.push('GPS 速度：' + (p.coords.speed == null ? '暂无（停车时通常为空）' : (p.coords.speed * 3.6).toFixed(1) + ' km/h'));
        lines.push('坐标：' + p.coords.latitude.toFixed(5) + ', ' + p.coords.longitude.toFixed(5)); done();
      }, e => { lines.push('定位失败：' + ({ 1: '权限被拒绝', 2: '位置不可用', 3: '超时' }[e.code] || e.message)); done(); }, { enableHighAccuracy: true, timeout: 10000 });
    });
  }
};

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
  icon(code, day) {
    if (code == null) return 'cloud';
    if (code <= 1) return day ? 'sun' : 'moon';
    if (code === 2) return 'pcloud';
    if (code >= 95) return 'storm';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 86) || (code >= 71 && code <= 77)) return 'rain';
    return 'cloud';
  },
  render() {
    const w = this.last, fresh = w && Date.now() - w.at < 3 * 3600e3;
    $('wxT').textContent = fresh ? Math.round(w.t) + '°C' : '--°C';
    $('wxIc').innerHTML = ICONS[this.icon(fresh ? w.code : null, fresh ? w.day : 1)];
  },
  async update(force) {
    const f = GPSS.fix; if (!f || this.busy) return;
    const w = this.last, moved = w && w.ll ? haversine(w.ll, [f.lat, f.lng]) : 1e9;
    if (!force && w && Date.now() - w.at < 15 * 60e3 && moved < 10000) return;      // 15 分钟或移动 10 公里才更新
    this.busy = true;
    try {
      const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + f.lat.toFixed(3) + '&longitude=' + f.lng.toFixed(3) + '&current=temperature_2m,apparent_temperature,weather_code,is_day&timezone=auto';
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
      const r = await fetch(url, { signal: ctl.signal }); clearTimeout(to);
      const j = await r.json(), c = j && j.current;
      if (c && isFinite(c.temperature_2m)) { this.last = { t: c.temperature_2m, fl: c.apparent_temperature, code: c.weather_code, day: c.is_day, at: Date.now(), ll: [f.lat, f.lng] }; store.set('wx', this.last); }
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
        + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day'
        + '&hourly=temperature_2m,weather_code,precipitation_probability,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunset&timezone=auto&forecast_days=7';
      const j = await TT.get(url, 12000);
      if (j && j.current && j.daily) {
        this.data = { j, at: Date.now() }; store.set('wxPop', this.data);
        const c = j.current; Weather.last = { t: c.temperature_2m, fl: c.apparent_temperature, code: c.weather_code, day: c.is_day, at: Date.now(), ll: [f.lat, f.lng] }; store.set('wx', Weather.last); Weather.render();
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
  ico(code, day) { return ICONS[Weather.icon(code, day)] || ICONS.cloud; },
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
    box.innerHTML = '<div class="hd"><svg viewBox="0 0 24 24">' + this.ico(c.weather_code, c.is_day) + '</svg><div class="t">' + R(c.temperature_2m) + '°</div>'
      + '<div class="m"><b>' + esc((this.TXT[c.weather_code] || '') + (this.place ? ' · ' + this.place : '')) + '</b>'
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
document.addEventListener('pointerdown', e => { if (WxPop.isOpen() && !e.target.closest('#wxPop') && !e.target.closest('#wx')) WxPop.close(); }, true);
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
OfflineTiles.sync(); ChatMsg.sync(); setTimeout(() => { try { CamData.update(false); } catch (e) {} }, 60000);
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
  GK: ['coolant', 'iat', 'volt', 'rpm', 'spd', 'fuel', 'throttle', 'load'],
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
      gs('coolant', o.coolant); gs('iat', o.iat); gs('volt', o.volt); if (eng) gs('rpm', o.rpm); gs('fuel', o.fuel); gs('throttle', o.throttle); gs('load', o.load);
      if (o.fuel != null) { if (c.f0 == null) c.f0 = o.fuel; c.f1 = o.fuel; }
      if (o.lph != null && isFinite(o.lph)) { c.L = (c.L || 0) + o.lph * t / 3600; c.Ls = (c.Ls || 0) + t; }
      const hot = +CFG.obdHotC || 105;
      if (o.coolant != null) { if (o.coolant >= hot && !c._hot) { c._hot = 1; this.ev(c, 'hot', '水温过高 ' + o.coolant + '°C' + (st === 'I' ? '（怠速中）' : ''), L, v); } else if (o.coolant < hot - 3) c._hot = 0; }
      if (o.throttle != null) { if (o.throttle >= 75 && !c._th) { c._th = 1; c.hardT = (c.hardT || 0) + 1; } else if (o.throttle < 50) c._th = 0; }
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
      c.ser.push([sec, Math.round(v), o && o.coolant != null ? Math.round(o.coolant) : null]);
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
      ['fuel', '⛽ 油量', '%', 0], ['throttle', '🦶 油门', '%', 0], ['load', '🔧 引擎负荷', '%', 0]];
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
  /* 车速（蓝）+ 水温（红虚线）曲线 */
  chart(c, tot) {
    const s = c.ser || []; if (s.length < 2) return '';
    const W = 600, H = 60, vm = Math.max(60, ...s.map(p => p[1])), X = t => (t / tot * W).toFixed(1);
    const sp = s.map(p => X(p[0]) + ',' + (H - 2 - p[1] / vm * (H - 6)).toFixed(1)).join(' ');
    const cs = s.filter(p => p[2] != null), cl = cs.length > 1 ? '<polyline fill="none" stroke="#ff5a5f" stroke-width="1.6" stroke-dasharray="4 3" points="' + cs.map(p => X(p[0]) + ',' + (H - 2 - Math.max(0, Math.min(1, (p[2] - 30) / 90)) * (H - 6)).toFixed(1)).join(' ') + '"/>' : '';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" style="display:block;width:100%;height:6vh;margin-bottom:.4vh"><polyline fill="none" stroke="#4aa3ff" stroke-width="2" points="' + sp + '"/>' + cl + '</svg>';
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

/* =====================================================================
   收费站改价（行程页）：改了以后经过这个站都用你的价格（Toll.chk，和经过时的弹窗共用）
   可以顺便改正之前记录里这个站的价格；长途按距离收的站标起来，以后不当固定价
   ===================================================================== */
var TollEd = {
  d: null, i: 0,
  open(id, i) {
    const c = Drives.get(id), x = c && c.tolls && c.tolls[i]; if (!x) return;
    this.d = c; this.i = i;
    const others = Drives.list.concat(Drives.cur ? [Drives.cur] : []).filter(o => o !== c && (o.tolls || []).some(t => t.id === x.id)).length;
    const cur = x.p != null ? x.p : x.b != null ? x.b : 0;
    $('teN').textContent = (x.p == null ? '填价：' : '改价：') + x.n;
    $('teS').textContent = [x.b != null ? '资料库写 RM ' + (+x.b).toFixed(2) : '资料库没有这个站的价格', Toll.chk[x.id] && Toll.chk[x.id].p != null ? '你上次改成 RM ' + Toll.chk[x.id].p.toFixed(2) : '', x.r].filter(Boolean).join(' · ');
    $('teIn').value = (+cur).toFixed(2);
    const q = [...new Set([x.b, x.p, 0.5, 1, 1.1, 1.3, 1.6, 2].filter(v => v != null && v > 0).map(v => (+v).toFixed(2)))].slice(0, 5).sort((a, b) => a - b);
    $('teQ').innerHTML = q.map(v => '<button data-teq="' + v + '">' + v + '</button>').join('');
    $('teAll').checked = !!others; $('teAll').disabled = !others; $('teO2').textContent = others ? '也改正之前记录里这个站的价格（另外 ' + others + ' 趟）' : '之前的记录没有经过这个站';
    $('teFar').checked = !!x.far;
    $('teBg').classList.add('show'); $('tollEd').classList.add('show');
    setTimeout(() => { try { $('teIn').focus(); $('teIn').select(); } catch (e) {} }, 60);
  },
  close() { $('teBg').classList.remove('show'); $('tollEd').classList.remove('show'); this.d = null; },
  save() {
    const c = this.d, x = c && c.tolls[this.i]; if (!x) return;
    const v = Math.round(parseFloat($('teIn').value) * 100) / 100;
    if (!isFinite(v) || v < 0 || v > 99) { toast('价格不对，请输入 0 到 99'); return; }
    const far = $('teFar').checked, all = $('teAll').checked && !$('teAll').disabled;
    Toll.chk[x.id] = far ? { ok: 1, far: 1 } : { ok: 1, p: v }; Toll.saveChk();
    let n = 0;
    const fix = t => { t.p = v; t.me = far ? 0 : 1; t.far = far ? 1 : 0; };
    fix(x);
    if (all) Drives.list.concat(Drives.cur ? [Drives.cur] : []).forEach(o => (o.tolls || []).forEach(t => { if (t !== x && t.id === x.id) { fix(t); n++; } }));
    Drives.save(); if (Drives.cur) store.set('driveCur', Drives.cur);
    this.close(); Drives.render();
    toast((far ? '记住了：' + x.n + ' 是长途按距离收费；这次记 RM ' + v.toFixed(2) : '以后 ' + x.n + ' 都用 RM ' + v.toFixed(2)) + (n ? '，也改了之前 ' + n + ' 次' : ''), 3500);
  }
};
$('teCancel').addEventListener('click', () => TollEd.close());
$('teBg').addEventListener('click', () => TollEd.close());
$('teSave').addEventListener('click', () => TollEd.save());
$('teDel').addEventListener('click', () => { const d = $('teIn').value.replace(/\D/g, '').slice(0, -1); $('teIn').value = (parseInt(d || '0', 10) / 100).toFixed(2); });
$('teQ').addEventListener('click', e => { const b = e.target.closest('[data-teq]'); if (b) $('teIn').value = b.dataset.teq; });
/* 输入像提款机：只打数字，最后两位是分（打 130 = 1.30） */
$('teIn').addEventListener('input', () => { const d = $('teIn').value.replace(/\D/g, '').replace(/^0+/, '').slice(-4); $('teIn').value = (parseInt(d || '0', 10) / 100).toFixed(2); });

/* =====================================================================
   保养和路税：机油按里程（GPS 累计）和月份；路税、保险按到期日；每天最多提醒一次，开车时不弹
   ===================================================================== */
var Service = {
  kmSinceOil() { return CFG.oilGps != null ? (Drives.odo - CFG.oilGps) / 1000 : null; },
  daysTo(iso) { if (!iso) return null; const t = new Date(iso + 'T00:00'); return isFinite(t) ? Math.ceil((t - new Date(Drives.dayKey(Date.now()) + 'T00:00')) / 864e5) : null; },
  oilDaysLeft() { if (!CFG.oilDate) return null; const t = new Date(CFG.oilDate + 'T00:00'); t.setMonth(t.getMonth() + (+CFG.oilEveryMon || 6)); return this.daysTo(Drives.dayKey(t)); },
  items() {
    const out = [], km = this.kmSinceOil(), every = +CFG.oilEveryKm || 10000, od = this.oilDaysLeft();
    if ((km != null && every - km <= 500) || (od != null && od <= 14)) out.push({ k: 'oil', t: '该换机油了', s: [km != null ? '换机油后已开 ' + Math.round(km).toLocaleString() + ' 公里（每 ' + every.toLocaleString() + ' 公里换）' : '', od != null ? (od < 0 ? '已超过 ' + (-od) + ' 天' : '还有 ' + od + ' 天到 ' + (+CFG.oilEveryMon || 6) + ' 个月') : ''].filter(Boolean).join('，') });
    [['roadTax', '路税'], ['insurance', '保险']].forEach(([k, n]) => {
      const d = this.daysTo(CFG[k]); if (d == null || d > 30) return;
      out.push({ k, t: d < 0 ? n + '已经过期 ' + (-d) + ' 天' : d === 0 ? n + '今天到期' : n + '还有 ' + d + ' 天到期', s: '到期日 ' + CFG[k] + (d <= 7 ? '，记得尽快更新' : '') });
    });
    return out;
  },
  status() {
    const km = this.kmSinceOil(), every = +CFG.oilEveryKm || 10000, od = this.oilDaysLeft(), parts = [];
    parts.push(km == null ? '机油：还没设置（换完机油点「刚换了机油」）' : '机油：还可以开 ' + Math.max(0, Math.round(every - km)).toLocaleString() + ' 公里' + (od != null ? ' / ' + Math.max(0, od) + ' 天' : ''));
    const r = this.daysTo(CFG.roadTax), i = this.daysTo(CFG.insurance);
    parts.push('路税：' + (r == null ? '没填' : r < 0 ? '已过期' : '还有 ' + r + ' 天')); parts.push('保险：' + (i == null ? '没填' : i < 0 ? '已过期' : '还有 ' + i + ' 天'));
    return parts.join(' · ');
  },
  check() {
    if ((GPSS.fix && (GPSS.fix.speed || 0) * 3.6 > 5) || Nav.state === 'active') return;      // 开车时不弹
    const today = Drives.dayKey(Date.now()), told = store.get('svcTold', {});
    const list = this.items().filter(x => told[x.k] !== today); if (!list.length) return;
    list.forEach(x => told[x.k] = today); store.set('svcTold', told);
    const x = list[0];
    Ask.show(x.t, x.s + (list.length > 1 ? '\n另外：' + list.slice(1).map(y => y.t).join('、') : ''), x.k === 'oil'
      ? [{ t: '知道了', row: true }, { t: '已经换了', pri: true, row: true, run: () => this.oilDone() }] : [{ t: '知道了', pri: true }]);
    $('askS').style.whiteSpace = 'pre-line';
  },
  oilDone() { CFG.oilGps = Math.round(Drives.odo); CFG.oilDate = Drives.dayKey(Date.now()); saveCfg(); toast('已记下：今天换了机油', 2500); if ($('svcState')) Settings.refresh(); },
  fillDone() { if (window.FuelState) { if (FuelState.fill()) toast('已记下：刚加满油', 2000); return; } CFG.fillGps = Math.round(Drives.odo); saveCfg(); toast('已记下：刚加满油', 2000); if ($('svcState')) Settings.refresh(); },
  rangeLeft() { if (window.FuelState) return FuelState.rangeKm(); if (CFG.fillGps == null) return null; return (+CFG.tankL || 36) * 100 / (+CFG.fuelCons || 5.5) - (Drives.odo - CFG.fillGps) / 1000; }
};
setTimeout(() => Service.check(), 12000); setInterval(() => Service.check(), 3 * 3600e3);

/* =====================================================================
   按车速调音量：开得越快，音乐自动大声一点（盖过风噪、路噪），慢下来再降回去
   ===================================================================== */
var SpeedVol = {
  boost: 0,
  target(v) {
    const A = ({ 1: 5, 2: 9, 3: 14 })[CFG.speedVolAmt] || 9;
    return v < 45 ? 0 : v < 75 ? Math.round(A * 0.4) : v < 100 ? Math.round(A * 0.75) : A;
  },
  onFix(f) {
    const v = f.speed != null && isFinite(f.speed) ? f.speed * 3.6 : null; if (v == null) return;
    let t = CFG.speedVol && volume > 0 ? this.target(v) : 0;
    if (t < this.boost && CFG.speedVol && volume > 0) t = Math.min(this.boost, this.target(v + 8));   // 往下降时多留 8 km/h，免得在临界速度一直跳
    if (t === this.boost) return;
    this.boost = t; const b = BRIDGE(); if (b && b.setVolume) try { b.setVolume(clamp(volume + t, 0, 100)); } catch (e) {}
  }
};
GPS.onFix(f => { try { SpeedVol.onFix(f); } catch (e) {} });

/* =====================================================================
   疲劳提醒：连续开车 X 小时（设置可调，默认 3 小时；停车 15 分钟以上才算休息过）→ 提醒休息，列出附近 / 前方的休息站
   ===================================================================== */
var Fatigue = {
  c: store.get('fatigue', null), REST: 15 * 60e3,
  CAT: { k: 'rest', n: '休息站', tt: '7395', en: 'rest area', q: 'nwr["highway"~"^(services|rest_area)$"]', ico: '<path d="M4 20V10l8-6 8 6v10M9 20v-6h6v6"/>' },
  onFix(f) {
    const now = f.ts || Date.now(), v = f.speed != null && isFinite(f.speed) ? f.speed * 3.6 : 0;
    if (v > 8) {
      if (!this.c || now - this.c.lastMove > this.REST) this.c = { start: now, lastMove: now, warned: 0 };
      this.c.lastMove = now;
      if (!this._sv || now - this._sv > 60000) { this._sv = now; store.set('fatigue', this.c); }
      const H = +CFG.fatigueH || 0;
      if (H > 0 && now - this.c.start >= H * 3600e3 && now - (this.c.warned || 0) > 30 * 60e3) { this.c.warned = now; store.set('fatigue', this.c); this.warn(now - this.c.start); }
    }
  },
  async warn(ms) {
    const h = Math.floor(ms / 3600e3), m = Math.round(ms % 3600e3 / 60000), dur = h + ' 小时' + (m ? ' ' + m + ' 分' : '');
    chime('over'); sayNow('已经连续开车' + h + '个小时了，找个地方休息一下吧');
    let list = [];
    try {
      const here = TT.here();
      list = Nav.state === 'active' && Nav.pts ? (await Promise.race([Finder.along(this.CAT), new Promise(r => setTimeout(() => r([]), 9000))])).filter(x => x.ahead > 300)
        : here ? (await Promise.race([Finder.near(this.CAT, here, 30000), new Promise(r => setTimeout(() => r([]), 9000))])).map(x => Object.assign(x, { ahead: null, away: haversine(here, x.ll) })).sort((a, b) => a.away - b.away) : [];
    } catch (e) {}
    const btns = list.slice(0, 3).map(x => ({ t: x.name, sub: x.ahead != null ? '前方 ' + fmtDist(x.ahead) : '离你 ' + fmtDist(x.away), run: () => Nav.state === 'active' ? StopAsk.choose(x) : Nav.preview(x.name, x.ll, x.sub || '', x.info) }));
    Ask.show('休息一下吧', '已经连续开车 ' + dur + (btns.length ? '，附近的休息站：' : '，附近没找到休息站'), btns.concat([{ t: '知道了' }]));
  }
};
GPS.onFix(f => { try { Fatigue.onFix(f); } catch (e) {} });

/* =====================================================================
   常去地点建议：按你平常的习惯（同样是平日 / 周末、差不多的钟点、从这附近出发），主页上问「去公司？约 25 分钟」
   ===================================================================== */
var Habits = {
  shown: {}, cur: null,
  guess() {
    const here = TT.here(); if (!here) return null;
    const now = new Date(), wk = now.getDay() % 6 !== 0, hr = now.getHours() + now.getMinutes() / 60, since = Date.now() - 45 * 864e5;
    const near = Drives.list.filter(c => c.start > since && c.endLL && (new Date(c.start).getDay() % 6 !== 0) === wk && haversine(c.startLL, here) < 1500
      && Math.abs((new Date(c.start).getHours() + new Date(c.start).getMinutes() / 60) - hr) <= 1.25);
    const groups = [];
    near.forEach(c => { const g = groups.find(g => haversine(g.ll, c.endLL) < 250); if (g) g.list.push(c); else groups.push({ ll: c.endLL, list: [c] }); });
    const best = groups.filter(g => g.list.length >= 3 && haversine(g.ll, here) > 1000).sort((a, b) => b.list.length - a.list.length)[0];
    if (!best) return null;
    const name = Drives.known(best.ll) || best.list.map(c => c.endName).find(Boolean) || '常去的地方';
    const pl = name === '住宅' && CFG.home ? CFG.home : name === '公司' && CFG.work ? CFG.work : null;
    return { name, ll: pl ? pl.ll : best.ll, n: best.list.length, key: name + '|' + Drives.dayKey(Date.now()) + '|' + now.getHours() };
  },
  async check() {
    if (CFG.habitSuggest === false || Nav.state !== 'idle' || Pages.cur !== 'home' || document.body.classList.contains('embedded')) return;
    if (GPSS.fix && (GPSS.fix.speed || 0) * 3.6 > 30) return;
    const g = this.guess(); if (!g || this.shown[g.key]) return;
    this.shown[g.key] = 1; this.cur = g;
    $('sugIc').innerHTML = ICONS[g.name === '住宅' ? 'home' : g.name === '公司' ? 'work' : 'map'];
    $('sugT').textContent = '去' + g.name + '？'; $('sugS').textContent = '平常这个时间你会去（' + g.n + ' 次）· 正在算路程…';
    $('sugCard').classList.add('show'); clearTimeout(this.t); this.t = setTimeout(() => this.hide(), 45000);
    try {
      const f = GPSS.fix, r = (await Routing.plan([f.lat, f.lng], g.ll, { avoidToll: !!CFG.avoidToll }))[0];
      if (r && this.cur === g) $('sugS').textContent = '约 ' + fmtDur(r.duration) + ' · ' + fmtDist(r.distance) + (r.delay > 180 ? ' · 塞车 +' + Math.round(r.delay / 60) + ' 分' : '') + ' · 平常这个时间你会去';
    } catch (e) { if (this.cur === g) $('sugS').textContent = '平常这个时间你会去（' + g.n + ' 次）'; }
  },
  hide() { $('sugCard').classList.remove('show'); this.cur = null; },
  async go() {
    const g = this.cur; this.hide(); if (!g) return;
    await Nav.preview(g.name, g.ll, '', null);
    if (Nav.state === 'preview' && Nav.routes && Nav.routes.length) Nav.start();
  }
};
$('sugGo').addEventListener('click', () => Habits.go());
$('sugNo').addEventListener('click', () => Habits.hide());
setInterval(() => { try { Habits.check(); } catch (e) {} }, 5 * 60e3);
GPS.onFix(() => { if (!Habits.first) { Habits.first = 1; setTimeout(() => { try { Habits.check(); } catch (e) {} }, 6000); } });

/* =====================================================================
   回家路上顺路提醒：导航目的地是住宅 → 油可能不多（加满后开了多远）、到家时会不会下雨
   ===================================================================== */
var HomeHint = {
  async run() {
    if (!CFG.home || !Nav.dest || haversine(Nav.dest.ll, CFG.home.ll) > 300) return;
    const msgs = [];
    const left = Service.rangeLeft();
    if (left != null && left < Math.max(+CFG.fuelWarn1 || 100, +CFG.fuelWarn2 || 50)) msgs.push('油可能不多了（估计还能开 ' + Math.max(0, Math.round(left)) + ' 公里），路上的油站在地图上');
    try {
      if (!WxPop.data || Date.now() - WxPop.data.at > 30 * 60e3) await WxPop.load();
      const D = WxPop.data && WxPop.data.j, H = D && D.hourly;
      if (H) {
        const arr = new Date(Date.now() + (Nav.duration || 0) * 1000), key = Drives.dayKey(arr) + 'T' + pad2(arr.getHours()) + ':00', i = H.time.indexOf(key);
        if (i >= 0 && (H.precipitation_probability[i] || 0) >= 60) msgs.push('到家时（约 ' + fmtClock(arr) + '）可能会下雨');
      }
    } catch (e) {}
    if (!msgs.length) return;
    toast(msgs.join('；'), 6000); Nav.say(msgs.join('，'));
    if (left != null && left < Math.max(+CFG.fuelWarn1 || 100, +CFG.fuelWarn2 || 50) && !CFG.showFuel) FuelMap.refresh(true);
  }
};

/* =====================================================================
   早上出门卡：早上 5 点到 11 点第一次开 app（上车）时，弹一张卡并读出来：今天天气、会不会下雨、去公司要多久
   ===================================================================== */
var Morning = {
  async check() {
    if (CFG.morningCard === false) return;
    const now = new Date(), today = Drives.dayKey(Date.now());
    if (now.getHours() < 5 || now.getHours() >= 11 || store.get('morningDay', '') === today || !GPSS.fix) return;
    store.set('morningDay', today);
    try { await WxPop.load(); } catch (e) {}
    const D = WxPop.data && WxPop.data.j, parts = [], said = [];
    if (D && D.daily) {
      const lo = Math.round(D.daily.temperature_2m_min[0]), hi = Math.round(D.daily.temperature_2m_max[0]), w = WxPop.TXT[D.daily.weather_code[0]] || '';
      parts.push('今天 ' + lo + '° – ' + hi + '°' + (w ? '，' + w : '')); said.push('今天' + lo + '到' + hi + '度' + (w ? '，' + w : ''));
      const H = D.hourly, P = H.precipitation_probability || [], i0 = Math.max(0, H.time.indexOf(today + 'T' + pad2(now.getHours()) + ':00'));
      const r = P.findIndex((p, i) => i >= i0 && i < i0 + 14 && p >= 60);
      if (r >= 0) { const hh = +H.time[r].slice(11, 13); parts.push('大约 ' + fmtHour(hh) + ' 可能下雨，记得带伞'); said.push(fmtHour(hh) + '左右可能下雨，记得带伞'); }
      else { parts.push('今天应该不会下雨'); }
    }
    let goWork = false;
    if (CFG.work && now.getDay() % 6 !== 0) {
      const f = GPSS.fix;
      if (haversine([f.lat, f.lng], CFG.work.ll) > 1500) try {
        const rt = (await Routing.plan([f.lat, f.lng], CFG.work.ll, { avoidToll: !!CFG.avoidToll }))[0];
        if (rt) { goWork = true; const t = fmtDur(rt.duration); parts.push('去公司约 ' + t + (rt.delay > 180 ? '（塞车多 ' + Math.round(rt.delay / 60) + ' 分钟）' : '，路况正常')); said.push('去公司大约' + t.replace(/\s/g, '') + (rt.delay > 180 ? '，有点塞车' : '')); }
      } catch (e) {}
    }
    if (!parts.length) return;
    const hi = now.getHours() < 10 ? '早安' : '早上好';
    Ask.show(hi + ' ☀', parts.join('\n'), (goWork ? [{ t: '导航去公司', pri: true, run: () => Nav.preview('公司', CFG.work.ll, CFG.work.sub || '', null) }] : []).concat([{ t: '知道了', pri: !goWork }]));
    $('askS').style.whiteSpace = 'pre-line';
    if (CFG.morningVoice !== false) { sayNow(hi + '。' + said.join('。') + '。'); Ask.onHide = shutUp; }   // 按「知道了」/ 点旁边关掉卡片 = 马上停止播报
  }
};
GPS.onFix(() => { if (!Morning.first) { Morning.first = 1; setTimeout(() => { try { Morning.check(); } catch (e) {} }, 4000); } });

/* =====================================================================
   车子小百科：从车主手册整理出来（2017 Perodua Bezza 1.3 1NR-VE 自排、智能钥匙、无 Eco Idle）
   · 不用网络也能查   · 也是给 AI 的参考资料（AI 照这些答，不乱猜）
   ===================================================================== */
const CAR_KB = [
  { t: '我的车', k: '车型 引擎 规格 1.3 1NR 马力 扭力 排量 尺寸 重量', x: '2017 Perodua Bezza 1.3，引擎 1NR-VE：直列 4 缸、1,329 cc、70 kW / 6,000 rpm、121 Nm / 4,000 rpm。自排（AT），智能钥匙按钮发动，没有 Eco Idle 怠速熄火。全长 4,150 × 宽 1,620 × 高 1,510 mm，轴距 2,455 mm，车辆总重 1,335 kg。怠速约 700 rpm。' },
  { t: '加油 / 油箱', k: '油 汽油 油箱 加油 RON95 RON97 油量 油灯 几升', x: '用 RON95 或以上无铅汽油。油箱 36 升。仪表油灯亮 = 剩不到 6.3 升（上坡、转弯可能更早亮），大约还能开 80–100 公里，尽快加油。建议油量不要低于 1/4。' },
  { t: '机油', k: '机油 换油 机油格 滤芯 0W-20 5W-30 几升 多久换', x: '机油 API SN 或以上，0W-20 最省油，5W-30 / 10W-30 也可以。1.3 连机油格一起换要 3.5 升（不换格 3.3 升）。一般驾驶每 10,000 公里或 6 个月换；恶劣驾驶（常塞车、32 °C 以上塞车占一半时间、常短途、多灰尘）每 5,000 公里或 3 个月换。机油格换新；放油螺丝 29.5 N·m 换新垫片。' },
  { t: '保养时间表', k: '保养 服务 维修 时间表 多久 公里 换什么 下次', x: '每 10,000 km / 6 个月：换机油、机油格、放油螺丝垫片；检查轮胎、灯、喇叭、雨刷、煞车踏板、离合、电瓶、冷却液。每 20,000 km：检查皮带、悬挂、转向、煞车片 / 鼓、排气管。每 40,000 km / 24 个月：换空气滤芯、冷却液、煞车油、自排变速箱油（ATF D3-SP）；检查冷却风扇、油管、活性碳罐、车轮定位。火花塞（1.3 铱金）每 100,000 km 换。汽油滤芯每 6 年，燃油蒸发管每 8 年。' },
  { t: '胎压 / 轮胎', k: '胎压 轮胎 气 psi kPa 175/65R14 对调 磨损 换胎 爆胎', x: '轮胎 175/65R14，轮框 14 × 5J。胎压前后都是 36 psi（250 kPa，2.5 kgf/cm²），轮胎冷的时候量；标签贴在司机门边的 B 柱上。每 10,000 km 对调轮胎（前轮直接移到后面，后轮交叉移到前面），对调后重新打气。胎面磨耗记号露出来就要换。新轮胎头 160 公里慢慢开。四个轮胎要同牌子、同尺寸。' },
  { t: '电瓶', k: '电瓶 电池 没电 搭电 电压 34B19L 跳线', x: '电瓶型号 34B19L（12 V）。电瓶在引擎室右前方（司机那边）。电瓶水要在 UPPER 和 LOWER 之间，不够加蒸馏水。引擎没开时不要长时间开灯、开音响。正常电压：引擎开着约 13.5–14.5 V，熄火约 12.4–12.7 V，低于 12.2 V 偏弱。搭电尽量避免（可能弄坏警报系统）；非搭不可：先拆弱电瓶负极，负极夹子夹车身铁架。拆电瓶会清掉引擎和变速箱的学习资料、时钟、收音机设定。' },
  { t: '保险丝盒位置', k: '保险丝 保险丝盒 fuse 哪里 位置', x: '有两个保险丝盒：① 车内主保险丝盒在手套箱后面（乘客那边），要先拆手套箱：钥匙关掉，打开手套箱，往上抬、松开两边卡扣就能拿出来。② 引擎室保险丝 / 继电器盒在电瓶旁边，压卡扣打开盖子。保险丝夹子在盖子里。只能换同样安培的保险丝；换上马上又烧 = 线路有问题，去服务中心。' },
  { t: '车内保险丝（手套箱后面）', k: '保险丝 点烟器 冷气 中控锁 车门锁 雨刷 喇叭 大灯 雾灯 车窗 车内灯 煞车灯 尾灯 除雾 ACC', x: '1 后挡除雾2 5A；2 左雾灯 7.5A；3 右雾灯 7.5A；4 喷水 15A；5 中控锁 15A；6 右近光 15A；7 ECU-B 10A；8 车门锁 15A；9 POWER B 20A；10 冷气 7.5A；11 ECU IG1 7.5A；12 点火 IG1 5A；13 AM1 5A；14 点烟器 SOCKET 15A；15 BACK UP2 5A；16 前雨刷 25A；17 左近光 15A；18 方向盘锁 20A；19 AM2 7.5A；20 ACC 配件 5A；21 右远光 10A；22 车内灯 DOME 5A；23 左远光 10A；24 煞车灯 10A；25 尾灯 10A；26 喇叭 10A；27 后挡除雾 15A；28 电动车窗 30A；29–31 备用 15A / 10A / 5A。' },
  { t: '引擎室保险丝（电瓶旁边）', k: '保险丝 风扇 水箱 冷气压缩机 双闪 汽油泵 启动 方向盘助力 ABS 尾箱灯', x: '1 AM2 30A；2 电动助力转向 EPS 50A（1.3）；3 水箱风扇 30A；4 ABS 40A；5 冷气鼓风 40A；6 引擎 EG 10A；7 ECU IG2 5A；8 启动 7.5A；9 IG/BACK 5A；10 冷气压缩机离合 MGC 10A；11 电子油门 ETCS 10A；12 双闪 10A；13 ABS2 30A；14 喷油 EFI 15A；15 后座电源 15A；16 点火总电 IG MAIN 25A；17 尾箱灯 5A；18 BACK UP 15A；19 汽油泵 10A；20 整合继电器。' },
  { t: '冷气不冷', k: '冷气 不冷 空调 aircond 风扇 不转', x: '先看：① 冷气按钮灯有没有亮、风有没有出来（没风 → 查引擎室 #5 冷气鼓风 40A）。② 有风但不冷 → 查车内 #10 冷气 7.5A、引擎室 #10 冷气压缩机离合 10A、#3 水箱风扇 30A。③ 保险丝都好 → 常见是冷媒不够、压缩机离合器、皮带松、冷凝器脏或风扇坏，要去冷气店检查。皮带每 20,000 km 要检查。' },
  { t: '警告灯（红色要马上处理）', k: '警告灯 灯亮 仪表 油壶 电池灯 水温 煞车灯 ABS 引擎灯 MIL 气囊 安全带 方向盘', x: '机油壶灯 = 机油压力低，马上熄火，否则引擎会坏。电池灯 = 不充电（多半是皮带松 / 断），关电器、熄火检查皮带。水温灯闪 / 红 = 过热，停车别继续开（冷车是蓝色，正常会熄）。(!) 煞车灯 = 煞车油快到 MIN 或 EBD 故障，别继续开。ABS 灯 = ABS 故障；ABS 和煞车灯一起亮 = 煞车可能不稳，马上停到安全的地方。引擎灯（MIL）= 引擎电脑故障，尽快去服务中心。AT 灯 = 自排电脑故障，别继续开。气囊灯 ON 后 6 秒还亮 = 气囊故障。方向盘! 红 = 助力转向故障，黄 = 电压低或过热。(P) = 手煞车还拉着（车速 > 5 km/h 会响）。安全带灯 = 司机没扣（> 20 km/h 会响）。车门灯 = 有门没关好。钥匙灯 = 智能钥匙不在车内或没电。' },
  { t: '仪表上的 Eco 灯 / 显示', k: 'eco 绿叶 关掉 ODO TRIP AVG RANGE 油耗 扳手 保养灯 reset', x: 'Eco 绿叶灯：开得省油时亮（低于 15 km/h 或高于 110 km/h 不亮）。关掉方法：停车，按仪表 reset 键切到 ODO 总里程画面，按住 3 秒进入设定，显示 Eco On，再按住 1 秒变 EcoOFF，等 10 秒自动保存。reset 键轮流显示：ODO → TRIP → AVG 平均油耗 km/L → CFC 瞬间油耗 → RANGE 剩余里程 → 保养提醒。按住 1 秒清零 TRIP / AVG。扳手灯：每 10,000 km 亮，在保养画面按住 3 秒清零（显示 cLEAr）。' },
  { t: '智能钥匙 / 遥控', k: '钥匙 遥控 智能钥匙 没电 电池 CR2032 锁门 开锁 尾箱 找车 紧急', x: '智能钥匙电池 CR2032，约 2 年换（用一字螺丝刀包布撬开）。钥匙在身上：按司机门把按钮锁 / 开（开锁第一下只开司机门，5 秒内再按开全部门）；按尾箱上的按钮开尾箱（钥匙要在 80 cm 内）；按启动钮发动。免钥匙范围约 3 米。遥控：① 锁 ② 开 ③ 按住 1 秒开尾箱 ④ 紧急 / 找车（按住 1 秒喇叭响，按 ①②④ 停，否则 45 秒）。锁门时双闪 1 下、喇叭 1 声；开锁双闪 2 下、喇叭 2 声、车内灯亮 15 秒。开锁后 30 秒没开门会自动锁回。钥匙没电：拉出里面的机械钥匙开门，钥匙贴近启动钮发动。' },
  { t: '警报器', k: '警报 防盗 喇叭乱响 布防', x: '所有门、尾箱、引擎盖关好，用遥控锁门 → 布防（双闪 1 下）。布防后不用遥控开门 / 引擎盖 → 喇叭响 + 双闪 30 秒、车内灯亮。解除：关好门按遥控锁或开，或开到 ON。原厂警告：不要改装警报 / 中控系统。' },
  { t: '倒车雷达', k: '倒车 雷达 哔哔 感应器 sensor', x: '挂倒挡 0.8 秒后开始工作。距离：1.3–1.0 m 慢哔，1.0–0.5 m 快哔，0.5 m 以内长鸣（马上停）。传感器要保持干净；太细、太矮、太靠近保险杠中间上方的东西可能侦测不到。' },
  { t: '冷却液 / 煞车油 / 变速箱油', k: '水箱水 冷却液 coolant 煞车油 刹车油 DOT3 变速箱油 ATF', x: '冷却液：乙二醇防冻液 30%，用蒸馏水稀释；副水箱在 F 和 L 之间；1.3 自排容量 3.1 升；每 40,000 km 换。煞车油：DOT 3（FMVSS116），在 MAX 和 MIN 之间，开封超过 1 年不要用，每 40,000 km 换。自排变速箱油：ATF D3-SP，全量 5.6 升、可换 2.9 升，每 40,000 km 换；在油温 70–90 °C（约开 15 分钟）时看量油尺的 HOT 范围。' },
  { t: '灯泡', k: '灯泡 大灯 近光 远光 方向灯 倒车灯 车牌灯 车内灯 雾灯 坏了', x: '大灯近光 55 W、远光 60 W；位置灯 5 W；前方向灯 21 W；后方向灯 21 W；侧方向灯 5 W（后视镜 LED 款整组换）；倒车灯 16 W；前雾灯 55 W；车牌灯 5 W；车内灯 5 W；尾灯 / 煞车灯 / 高位煞车灯是 LED（坏了换整组）。大灯、方向灯从引擎室里面换（转 45 度拔出）；雾灯从轮弧内衬（拆 3 个扣）换；后组合灯打开尾箱拆 2 螺栓 2 卡扣。不要用手碰灯泡玻璃。' },
  { t: '火花塞 / 皮带 / 空气滤芯', k: '火花塞 点火 皮带 空气滤芯 风格', x: '1.3 火花塞 DENSO SC16HR11（铱金），间隙 1.1 mm，扭力 20 N·m，每 100,000 km 换（每 10,000 km 检查）。皮带（发电机、水泵、冷气）每 20,000 km 检查。空气滤芯每 10,000 km 清洁，40,000 km 换；灰尘多每 5,000 km 清。' },
  { t: '车窗 / 车门 / 引擎盖', k: '车窗 窗口 防夹 儿童锁 引擎盖 开盖 车门 锁', x: '电动窗要 ON 才能动；司机座有车窗锁开关（OFF = 只有司机窗能动）。司机窗按到底自动下，往上拉到底自动上并有防夹。后窗不能全降。后门有儿童锁（LOCK = 只能从外面开）。开引擎盖：拉司机座仪表台下方拉杆，到车头把安全扣往上推，撑杆插进盖子的孔。' },
  { t: '方向盘 / 煞车检查', k: '方向盘 松 煞车 刹车 踏板 手煞车 软 异响', x: '方向盘自由间隙应 < 10 mm。煞车踏板自由行程 0.5–2.0 mm；用力踩下离地板 ≥ 67 mm。手煞车拉 5–7 格。煞车有尖叫声 = 煞车片可能磨完了。煞车变软、踩到底、车子往一边拉 = 马上检查。' },
  { t: '按钮发动 / 熄火', k: '发动 启动 开车 熄火 按钮 start stop 打不着 发不动 ACC ON 方向盘锁 绿灯 橙灯', x: '发动：排挡在 P（或 N），踩住煞车，按钮上的灯变绿就按 ENGINE START STOP。不踩煞车按：OFF → ACC → ON 轮流切换（不在 P 时不能切到 OFF，会停在 ACC）。熄火：车完全停住、排 P、拉手煞车、按按钮，放开煞车后确认按钮灯熄了。发不动：连续发动太多次会发不动，等 10 秒再试；拆过电瓶也要等 10 秒。紧急熄火（开车中）：按住按钮 3 秒以上，或连按 3 次以上（不是紧急不要用）。按钮灯变橙色 = 系统故障，别熄火，直接去服务中心。熄火后开关司机门方向盘会锁；按钮灯绿色一直闪 30 秒 = 方向盘锁打不开，转一下方向盘再按。排挡不在 P 就熄火会停在 ACC，容易把电瓶耗光；ACC 放着约 1 小时会自动 OFF。' },
  { t: '智能钥匙没电怎么发动', k: '钥匙没电 智能钥匙 发不动 感应不到 钥匙灯', x: '智能钥匙电池弱、或感应不到时：① 排挡放 P；② 一直踩住煞车；③ 用智能钥匙去碰 ENGINE START STOP 按钮，直到蜂鸣响、按钮灯变绿；④ 4 秒内按下按钮发动。开门用钥匙里的机械钥匙。之后换 CR2032 电池。' },
  { t: '灯光 / 雨刷开关', k: '大灯 灯 开灯 远光 闪灯 方向灯 雾灯 雨刷 喷水 双闪 除雾 后挡', x: '灯光：方向灯杆末端的旋钮转第一格 = 位置灯、尾灯、车牌灯、仪表灯；第二格 = 加大灯。开大灯时把杆往前推 = 远光，拉回 = 近光；轻拉一下放开 = 闪灯（关着灯也能闪）。司机门打开、钥匙在 OFF / ACC 时灯会自动关。方向灯：杆往上 = 左，往下 = 右；轻推一半放开闪 3 下（变道用）。方向灯闪得特别快 = 有灯泡烧了。雾灯：灯光开第一或第二格时，转杆上的雾灯环到 ON。雨刷（右边杆，ON 才能用）：往上推 MIST 刷一下；往下 INT 间歇（车速越快间隔越短）→ 慢 → 快；往自己拉 = 喷水。喷水不要连续超过 20 秒，水箱空了别喷。后挡除雾：中控面板按钮（ON 才能用），清了就关。双闪：中控上方三角按钮。' },
  { t: '中控按钮 / 电源', k: '中控锁 锁门按钮 前侧雷达 前雷达 点烟器 电源 USB 充电 120W 乘客安全带', x: '中控锁按钮（中控面板）：右边按 = 全部锁，左边按 = 全部开。前侧雷达按钮（有配才有）：按一下开（绿灯、哔一声），再按关。点烟器 / 电源插座在中控下方中间：12 V、最大 120 W，要 ACC 或 ON 才有电；不用时把盖子塞回去。后座 USB 充电口（有配才有）：5 V 2 A，有些手机可能充不了。前座乘客没扣安全带、车速 > 20 km/h 会闪灯响声。' },
  { t: '自排怎么开 / 排挡', k: '排挡 自排 P R N D D4 3 2 换挡 挂挡 倒车 下坡 上坡 kick down 爬坡 排挡锁 推不动 卡住', x: '排挡：P 停车 / 发动 / 拔钥匙；R 倒车；N 空挡（也能发动，但建议用 P）；D4 平常开（1–4 档自动换）；3 下坡引擎煞车、需要加速时（1–3 档）；2 强力引擎煞车（不升过 2 档）。从 P 推出来要踩煞车 + 按排挡按钮。每个档的最高速度（1.3）：2 档 89 km/h、3 档 147 km/h，超过不要降档。冷车刚发动时变速箱油还冷，不会升到 3、4 档，开一阵子就正常。陡坡上坡油门踩到底会 kick down 降档、转速突然升高；下滑路面别突然重踩油门。车完全停住才能换 P 或 R；开车时不要放 N，倒车时不要放 D。手不要一直放在排挡上。排挡推不出 P（电瓶弱时）：踩住煞车，按排挡旁边的「排挡锁释放」按钮，同时推排挡。' },
  { t: '发动前 / 停车 / 斜坡', k: '发动前 停车 泊车 斜坡 手煞车 热车 脚垫 熄火了', x: '发动前：踩煞车、排 P、开到 ON 看警告灯都亮、再发动；冷车别猛踩油门，慢慢开到引擎热。脚垫要放好、扣好扣子，不要叠两张（会卡住油门 / 煞车）。开车中引擎熄了：排 N 再发动。停车：车完全停住 → 踩煞车 → 排 P → 拉手煞车 → 熄火。手煞车：往上拉锁住；放开要先往上提一点、按住拇指按钮再放下；手煞车没放完全、车速 > 5 km/h 会响蜂鸣，长时间拉着开会烧煞车片。斜坡停车：前轮转向路边（上坡有路边石：前轮转离路边；下坡：前轮转向路边），排 P + 拉手煞车，必要时垫轮胎。别停在干草上（排气管很烫）。' },
  { t: '煞车系统 / ABS', k: '煞车 刹车 ABS EBD 踏板震动 异响 煞车片 吱吱声 煞车变重 引擎熄火煞车', x: '双回路煞车：一边坏了另一边还能煞，但要更用力、距离更长，煞车灯会亮。煞车助力用引擎真空：引擎熄火时煞车会很重，要用力踩，排 N 慢慢靠边、开双闪、叫拖车。ABS：急煞时踏板震动、有声音是正常的；用力一直踩住，不要点煞。车速低于 10 km/h ABS 不工作。刚发动开起来时引擎室有一阵声音是 ABS 自检，正常。ABS 灯和煞车灯一起亮不熄 = 急煞时后轮可能锁死、车会不稳，避免急煞，尽快去服务中心。前煞车片磨完时会发出尖叫声（磨损警告片），要马上换煞车片。下长坡不要一直踩煞车，降到 3 或 2 档用引擎煞车。涉水后煞车会变弱：慢慢开、轻踩几次把水烘干。' },
  { t: '省油开法', k: '省油 油耗 怎么开 费油 油钱', x: '手册建议：起步和加速平顺，不要猛加速、急煞；尽量保持同样速度；不要开太快；高速时用最高档；平时做好保养；不要载太重；不要让引擎长时间空转；不需要时关冷气。下坡用 3 档引擎煞车也能省煞车片。' },
  { t: '开车注意（涉水、过热、方向盘重）', k: '涉水 水灾 积水 方向盘重 EPS 侧风 熄火 引擎过热', x: '积水比轮框下缘还深就不要过；过水要慢。侧风大、路烂要慢开。电动助力转向（EPS）只在引擎开着时有作用，熄火后方向盘会很重；EPS 有问题去服务中心。不要把脚放在煞车踏板上开车（会过热）。我的车没有 Eco Idle（怠速熄火），停红灯引擎本来就不会熄。' }
];
/* 调 Gemini（问车子、中文地名都用这个）：
   遇到 503 / 500 这类「Google 那边暂时忙不过来」，先等一下再试一次，还不行就换下一个模型；429（额度）直接换模型；404（模型名不能用）跳过；
   总共不超过 deadline 毫秒。成功 → { text }；失败 → { err, status }；没填密钥 → null */
/* 有没有可以用的 AI（Gemini 或 Groq 填了其中一个） */
function aiOn() { return !!((CFG.geminiKey || '').trim() || altAiOn()); }
function altAiOn() { return !!((CFG.groqKey || '').trim() || (CFG.ghKey || '').trim()); }
/* 备用 AI：先 Groq（有填的话），再 GitHub Models */
async function altCall(body, opt) {
  opt = opt || {}; const t0 = Date.now(), dl = opt.deadline || 15000;
  let r = null;
  if ((CFG.groqKey || '').trim()) { r = await groqCall(body, opt); if (r && r.text) return r; }
  if ((CFG.ghKey || '').trim()) { const g = await ghCall(body, Object.assign({}, opt, { deadline: Math.max(6000, dl - (Date.now() - t0)) })); if (g && g.text) return g; r = r || g; }
  return r;
}
/* Gemini 格式 → OpenAI 格式的对话 */
function oaMsgs(body) {
  const msgs = [], sys = body.systemInstruction && (body.systemInstruction.parts || []).map(x => x.text || '').join('\n');
  if (sys) msgs.push({ role: 'system', content: sys });
  (body.contents || []).forEach(c => msgs.push({ role: c.role === 'model' ? 'assistant' : 'user', content: (c.parts || []).map(x => x.text || '').join('\n') }));
  return msgs;
}
/* GitHub Models（免费，用 GitHub 的 token，不用绑卡；每天有次数上限，用完自动不用） */
async function ghCall(body, opt) {
  const key = (CFG.ghKey || '').trim(); if (!key) return null;
  const gc = body.generationConfig || {}, t0 = Date.now(), deadline = (opt && opt.deadline) || 15000;
  let last = null;
  for (const m of ['openai/gpt-4.1-mini', 'openai/gpt-4o-mini']) {
    const left = deadline - (Date.now() - t0); if (left < 1500) break;
    try {
      const r = await xfetch('https://models.github.ai/inference/chat/completions', { method: 'POST', ms: Math.min(15000, left),
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ model: m, messages: oaMsgs(body), temperature: gc.temperature != null ? gc.temperature : 0.4, max_tokens: gc.maxOutputTokens || 800 }) });
      if (r.status === 401 || r.status === 403) return { err: 'GitHub token 不对（要勾 Models 权限）', status: r.status };
      if (!r.ok) { last = { err: r.status === 429 ? 'GitHub 今天的次数用完了' : 'GitHub AI 忙不过来（' + r.status + '）', status: r.status }; continue; }
      const j = r.json(), text = String((((j.choices || [])[0] || {}).message || {}).content || '').trim();
      if (text) return { text, by: 'github' };
      last = { err: 'GitHub AI 没有回答' };
    } catch (e) { last = { err: navigator.onLine === false ? '没有网络' : 'AI 没回应' }; }
  }
  return last;
}
/* 问 AI：先问 Gemini；没填 Gemini 密钥、额度用完、太忙、出错 → 自动改问 Groq（填了 Groq 密钥才会），用的人感觉不到切换 */
async function gemCall(body, opt) {
  opt = opt || {};
  const t0 = Date.now(), r = await gemOnly(body, opt);
  if (r && r.text) return r;
  if (!altAiOn()) return r;
  const left = (opt.deadline || 25000) - (Date.now() - t0);
  const g = await altCall(body, Object.assign({}, opt, { onPart: null, deadline: Math.max(left, Math.min(opt.deadline || 25000, 12000)) }));
  return g && g.text ? g : (r || g);
}
/* Groq（OpenAI 一样的接口）：把 Gemini 格式的问题转过去 */
async function groqCall(body, opt) {
  const key = (CFG.groqKey || '').trim(); if (!key) return null;
  const msgs = [];
  const sys = body.systemInstruction && (body.systemInstruction.parts || []).map(x => x.text || '').join('\n');
  if (sys) msgs.push({ role: 'system', content: sys });
  (body.contents || []).forEach(c => msgs.push({ role: c.role === 'model' ? 'assistant' : 'user', content: (c.parts || []).map(x => x.text || '').join('\n') }));
  const gc = body.generationConfig || {}, t0 = Date.now(), deadline = (opt && opt.deadline) || 15000;
  let last = null;
  for (const m of ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']) {
    const left = deadline - (Date.now() - t0); if (left < 1500) break;
    try {
      const r = await xfetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', ms: Math.min(15000, left),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ model: m, messages: msgs, temperature: gc.temperature != null ? gc.temperature : 0.4, max_tokens: gc.maxOutputTokens || 800 }) });
      if (r.status === 401 || r.status === 403) return { err: 'Groq 密钥不对', status: r.status };
      if (!r.ok) { last = { err: r.status === 429 ? 'Groq 额度也用完了' : 'Groq 忙不过来（' + r.status + '）', status: r.status }; continue; }
      const j = r.json(), text = String((((j.choices || [])[0] || {}).message || {}).content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      if (text) return { text, by: 'groq' };
      last = { err: 'Groq 没有回答' };
    } catch (e) { last = { err: navigator.onLine === false ? '没有网络' : 'AI 没回应' }; }
  }
  return last;
}
const noThink = new Set();                                   // 不接受「关掉思考」的模型
async function gemOnly(body, opt) {
  opt = opt || {};
  const key = (CFG.geminiKey || '').trim(); if (!key) return null;
  const models = [CFG.geminiModel, 'gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'].filter((m, i, a) => m && a.indexOf(m) === i);
  const t0 = Date.now(), deadline = opt.deadline || 25000, wait = ms => new Promise(r => setTimeout(r, ms));
  let last = null;
  for (const m of models) {
    for (let k = 0; k < (opt.retryMs ? 2 : 1); k++) {
      const left = deadline - (Date.now() - t0);
      if (left < 1500) return last || { err: 'AI 没回应' };
      let r, ctl, to;
      // 关掉「先思考再回答」：车上问的问题不用深思，省 2–4 秒（这个模型不接受就不带再问一次）
      const useBody = noThink.has(m) ? body : Object.assign({}, body, { generationConfig: Object.assign({}, body.generationConfig || {}, { thinkingConfig: { thinkingBudget: 0 } }) });
      const stream = !!opt.onPart && typeof ReadableStream !== 'undefined';
      try {
        ctl = new AbortController(); to = setTimeout(() => ctl.abort(), Math.min(opt.timeout || 20000, left));
        if (opt.signal) { if (opt.signal.aborted) return { err: '取消了' }; opt.signal.addEventListener('abort', () => ctl.abort()); }
        r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(m) + (stream ? ':streamGenerateContent?alt=sse&key=' : ':generateContent?key=') + encodeURIComponent(key), {
          method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(useBody) });
        if (!stream) clearTimeout(to);
      } catch (e) {
        clearTimeout(to);
        if (opt.signal && opt.signal.aborted) return { err: '取消了' };
        if (navigator.onLine === false) return { err: '没有网络' };
        last = { err: 'AI 没回应' }; break;                                  // 超时 / 断线：换下一个模型
      }
      if (r.status === 400 && !noThink.has(m)) { clearTimeout(to); noThink.add(m); k--; continue; }   // 不接受关思考：同一个模型不带再问
      if (r.status === 404) { clearTimeout(to); break; }                      // 这个模型名不能用：换下一个
      if (stream && r.ok && r.body) {
        // 边收边交出去：第一句一到就可以开始念
        let text = '', buf = '';
        try {
          const rd = r.body.getReader(), dec = new TextDecoder();
          for (;;) {
            const { value, done } = await rd.read(); if (done) break;
            buf += dec.decode(value, { stream: true });
            let i; while ((i = buf.indexOf('\n')) >= 0) {
              const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
              if (!line.startsWith('data:')) continue;
              try { const j = JSON.parse(line.slice(5)), ps = (((j.candidates || [])[0] || {}).content || {}).parts || []; const add = ps.filter(x => !x.thought).map(x => x.text || '').join(''); if (add) { text += add; opt.onPart(text); } } catch (e) {}
            }
          }
        } catch (e) { if (opt.signal && opt.signal.aborted) return { err: '取消了' }; }
        clearTimeout(to);
        text = text.trim(); if (text) return { text };
        last = { err: 'Gemini 没有回答' }; break;
      }
      clearTimeout(to);
      if (r.status === 429 || r.status >= 500) {
        last = { err: r.status === 429 ? '今天的免费额度用完了' : 'Gemini 忙不过来（' + r.status + '）', status: r.status };
        if (r.status !== 429 && k === 0 && opt.retryMs) { await wait(opt.retryMs); continue; }   // 等一下再试一次
        break;                                                                // 换下一个模型
      }
      if (!r.ok) return { err: r.status === 400 || r.status === 403 ? 'Gemini 密钥不对' : 'Gemini 出错（' + r.status + '）', status: r.status };
      try {
        const j = await r.json(), parts = (((j.candidates || [])[0] || {}).content || {}).parts;
        const text = (parts || []).filter(x => !x.thought).map(x => x.text || '').join('').trim();
        if (text) return { text };
      } catch (e) { /* 回来的不是 JSON：当作没回答 */ }
      last = { err: 'Gemini 没有回答' }; break;
    }
  }
  return last || { err: 'Gemini 模型不可用' };
}

/* =====================================================================
   本地回答：app 自己就有的资料（时间、油、保养、今天开了多少、电压、胎压、还多久到），不问 AI，没网也行、马上答
   ===================================================================== */
var LocalAns = {
  /* 打招呼：「在吗」「你好」「喂」——不问 AI，马上回答，然后接着听你要问什么 */
  greet(t) { return /^(你|小车|车子)?(在吗|在不在|在嘛|在么|在没)$|^(喂+|你好|您好|哈喽|嗨|hello|hi|hey)(啊|呀|吗)?$/i.test(String(t || '').replace(/[，。！？、,.!?\s]/g, '')); },
  answer(raw) {
    const t = String(raw || '').replace(/[，。！？、,.!?\s]/g, '');
    if (!t) return null;
    if (this.greet(t)) return ['在，请说', '我在，你说', '在的，请讲'][Math.floor(Math.random() * 3)];
    const d = new Date(), hm = (d.getHours() < 12 ? '上午' : '下午') + ((d.getHours() % 12) || 12) + '点' + (d.getMinutes() ? d.getMinutes() + '分' : '');
    if (/^(现在)?几点了?$|现在几点|现在(是)?什么时间|现在时间/.test(t)) return '现在' + hm;
    if (/今天几号|今天(是)?几月几号|今天(是)?星期几|今天礼拜几|今天(的)?日期/.test(t)) return '今天是' + (d.getMonth() + 1) + '月' + d.getDate() + '日，星期' + '日一二三四五六'[d.getDay()];
    if (/(还)?剩(下)?多少油|油(还)?(够不够|够吗|剩多少)|还能(开|跑)多(远|少公里)|油量(多少|还有多少)?$/.test(t)) {
      let rl = null; try { rl = Service.rangeLeft(); } catch (e) {}
      const fp = Obd && Obd.fresh && Obd.fresh() && Obd.d && Obd.d.fuel != null ? Math.round(Obd.d.fuel) : null;
      if (fp != null) return '油箱大约还有百分之' + fp + (rl != null ? '，估计还能开' + Math.max(0, Math.round(rl)) + '公里' : '');
      if (rl != null) return '按开的路程算，估计还能开' + Math.max(0, Math.round(rl)) + '公里';
      return '还算不出来：在设置的「油耗和油钱」填一下现在还能跑多少公里，或加满油时按「刚加满油」，之后就能估计';
    }
    if (/(下次|什么时候|几时|还有多久).*(保养|换机油|换油|路税|保险)|(保养|换机油|换油|路税|保险).*(什么时候|几时|还有多久|到期|还剩)/.test(t)) {
      try { return '保养状况：' + Service.status().replace(/[·｜|]/g, '，'); } catch (e) { return null; }
    }
    if (/今天(开|跑|走|驾驶)了?(多少|几)(公里|km)?|今天.*(里程|路程)/.test(t)) {
      try {
        const k = Drives.dayKey(Date.now()); let m = Drives.list.filter(x => Drives.dayKey(x.start) === k).reduce((a, x) => a + (x.dist || 0), 0);
        if (Drives.cur && Drives.dayKey(Drives.cur.start) === k) m += Drives.cur.dist || 0;
        return m < 100 ? '今天还没开什么路' : '今天开了大约' + (m / 1000).toFixed(m < 10000 ? 1 : 0) + '公里';
      } catch (e) { return null; }
    }
    if (/电瓶|电池电压|电压(多少|几伏|正常吗)?$|电压多少/.test(t) && !/平板/.test(t)) {
      const v = Obd && Obd.fresh && Obd.fresh() && Obd.d && Obd.d.volt != null ? +Obd.d.volt : S.volt;
      return v != null ? '电瓶电压' + (+v).toFixed(1) + '伏' + (v < 11.8 ? '，有点低，要注意' : v > 15.2 ? '，偏高，可能是充电有问题' : '，正常') : '读不到电压：要接 OBD 插头或 ESP32 才知道';
    }
    if (/^胎压|胎压(多少|怎样|正常吗|几多)/.test(t)) {
      const T = S.tires || {}, N = { fl: '左前', fr: '右前', rl: '左后', rr: '右后' }, ks = Object.keys(N).filter(k => T[k] != null);
      return ks.length ? ks.map(k => N[k] + Math.round(T[k])).join('，') + '，标准是36' : '读不到胎压：要装蓝牙胎压传感器';
    }
    if (/(还有|还要)?多(远|少公里)才?到|还有几公里|几点(会)?到|还要多久(到)?$/.test(t) && Nav.state === 'active') return '还有' + String($('etaS').textContent).replace('·', '，大约') + '，预计' + $('etaT').textContent + '到';
    return null;
  }
};

var CarAsk = {
  norm(x) { return String(x || '').toLowerCase().replace(/\s+/g, ''); },
  /* 小百科（不用网络）：按关键字找最相关的一段 */
  local(q) {
    const t = this.norm(q); if (!t) return null;
    // 单字关键字（气、油、灯、锁…）光靠它不算：「天气」「油价」都会撞上；句子里要有明确的车词（或 档 / 挡）才算
    const strong = this.carWords.test(q) || /档|挡/.test(q);
    let best = null;
    CAR_KB.forEach(sec => {
      let sc = 0;
      sec.k.split(' ').forEach(w => { if (!w || !t.includes(w.toLowerCase())) return; if ([...w].length === 1 && !strong) return; sc += w.length >= 3 ? 3 : 2; });
      if (t.includes(this.norm(sec.t).replace(/[\/（）()]/g, ''))) sc += 3;
      if (sc > 0 && (!best || sc > best.sc)) best = { sec, sc };
    });
    return best && best.sec;
  },
  /* 长的一段（例如保险丝表）只挑跟问题有关的那几句先读 */
  snippet(q, sec) {
    const t = this.norm(q), parts = sec.x.split(/[；。]/).map(x => x.trim()).filter(Boolean);
    const words = sec.k.split(' ').filter(w => w && t.includes(w.toLowerCase()) && !/保险丝|灯|仪表|哪里|位置/.test(w));
    const hit = words.length ? parts.filter(x => words.some(w => x.includes(w))) : [];
    return hit.length && hit.length < parts.length ? hit.join('；') : '';
  },
  carWords: /车|引擎|机油|油箱|汽油|胎|轮|电瓶|电池|保险丝|冷气|空调|灯|仪表|煞车|刹车|刹|方向盘|钥匙|遥控|警报|雷达|保养|换油|水箱|冷却|变速箱|火花塞|皮带|滤芯|雨刷|车窗|车门|尾箱|引擎盖|异响|坏了|eco/i,
  isQuestion(q) { return /[吗呢？?]|怎么|为什么|什么|哪|多少|几|是不是|要不要|可以|如何|怎样|坏了|不冷|不动|没电|亮了/.test(q); },
  hist: [],                                                       // 最近几轮问答（10 分钟内），让你可以追问「那它呢」
  worth(raw) { const x = String(raw || '').replace(/[，。！？、,.!?\s]/g, ''); return x.length >= 2 && !/^(嗯|啊|哦|呃|喂|哈|哎)+$/.test(x); },   // 太短 / 只是语气词的不问 AI
  driving() { const f = GPSS.fix; return !!(f && f.speed != null && f.speed * 3.6 > 8); },
  /* 只发跟问题有关的：时间每次都给；位置 / 导航 / 天气只在问到地方、路、天气时才给；车子的资料只在问车子时才给 */
  ctx(q) {
    const out = [], d = new Date(), wantPlace = /哪里|附近|这里|这边|位置|地方|哪个|路|多远|多久|导航|到|天气|下雨|热|冷|吃|买|找|去/.test(q || ''), wantCar = this.carWords.test(q || '') || /档|挡|油|保养|电压|胎/.test(q || '');
    try {
      out.push('平板时间 ' + d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 星期' + '日一二三四五六'[d.getDay()] + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()));
      const f = GPSS.fix;
      if (f && wantPlace) { const pl = WxPop.place || ''; out.push('现在位置：' + (pl ? pl + '，' : '') + '纬度 ' + f.lat.toFixed(3) + '、经度 ' + f.lng.toFixed(3)); }
      if (wantPlace && Nav.state === 'active' && Nav.dest) out.push('正在导航去「' + Nav.dest.name + '」，预计 ' + $('etaT').textContent + ' 到，还有 ' + String($('etaS').textContent).replace('·', '，'));
      const w = Weather.last; if (w && wantPlace) out.push('室外现在 ' + Math.round(w.t) + '°C' + (WxPop.TXT[w.code] ? '，' + WxPop.TXT[w.code] : ''));
    } catch (e) {}
    if (wantCar) try {
      out.push('GPS 累计里程 ' + Math.round(Drives.odo / 1000) + ' 公里（app 开着时才记，不等于仪表 ODO）');
      out.push('保养状况：' + Service.status());
      const rl = Service.rangeLeft(); if (rl != null) out.push('估计还能开 ' + Math.max(0, Math.round(rl)) + ' 公里');
      if (GPSS.fix && GPSS.fix.speed != null) out.push('现在车速 ' + Math.round(GPSS.fix.speed * 3.6) + ' km/h');
      if (S.volt != null) out.push('电瓶电压 ' + S.volt + ' V'); if (S.temp != null) out.push('车内温度 ' + S.temp + ' °C');
      if (S.tires) out.push('胎压 psi：' + JSON.stringify(S.tires));
    } catch (e) {}
    return out.join('；');
  },
  /* 手册里跟问题最有关的几段（最多 3 段），不再整本发出去 */
  topSecs(q, n) {
    const t = this.norm(q);
    return CAR_KB.map(sec => {
      let sc = 0; sec.k.split(' ').forEach(w => { if (w && t.includes(w.toLowerCase())) sc += [...w].length >= 2 ? ([...w].length >= 3 ? 3 : 2) : 1; });
      if (t.includes(this.norm(sec.t).replace(/[\/（）()]/g, ''))) sc += 3;
      return { sec, sc };
    }).filter(x => x.sc >= 2).sort((a, b) => b.sc - a.sc).slice(0, n || 3).map(x => x.sec);
  },
  sys(q) {
    const carish = this.carWords.test(q || '') || /档|挡/.test(q || ''), secs = carish ? this.topSecs(q, 3) : [];
    return '你是车上平板 app「Bezza Dash」里的语音助手。车主一边开车一边用语音跟你说话，你的回答会被读出来。用简体中文、口语，先给结论，不要用表格、星号、井号和编号符号。'
      + (this.driving() ? '\n现在车正在开，回答最多 3 句，越短越好。' : '\n车现在停着，回答最多 8 句。')
      + '\n语音识别有时会听错字：句子不通顺时，按最可能的意思理解；实在不确定就简短地问一句。'
      + '\n你不能上网，不知道实时信息（新闻、股价、店的营业时间、路况）。被问到这类，直接说查不到，并给建议（天气可以说「今天天气」，路况可以打开地图的路况图层），不要乱编。下面【现况】是 app 读到的真实数据，可以直接用。'
      + '\n\n【如果问的是车主这台车】2017 Perodua Bezza 1.3（1NR-VE）自排、智能钥匙、无 Eco Idle，在马来西亚。优先依照下面的车主手册资料回答，引用具体数字（保险丝号码和安培、容量、胎压等）。手册没写的，可以用一般汽车常识回答，但要说「手册没写，一般来说…」。涉及安全（煞车、红色警告灯、过热、机油压力）要先叫他停到安全地方。不确定就说不确定，建议去 Perodua 服务中心或修车师傅检查。不要编造手册没有的数字。'
      + '\n【如果问的是别的日常问题】（知识、翻译、算数、生活建议、马来文 / 英文 / 华文等）直接用你的知识回答，不用提手册。'
      + (secs.length ? '\n\n【车主手册里跟这个问题有关的部分】\n' + secs.map(s => '## ' + s.t + '\n' + s.x).join('\n') : carish ? '\n\n（手册里没有直接相关的部分，用一般汽车常识回答，并说明手册没写）' : '')
      + '\n\n【你也可以直接操作车机】如果车主是要车机「做事」（放歌、切歌、音量、导航、找附近、路况、亮度、日夜模式、锁车开锁、尾箱、开 app 等），不要回答文字，只回一行：'
      + '\nCMD: 标准指令（要做两件事就用「；」隔开，例如 CMD: 回家；附近油站）'
      + '\n标准指令只能用下面这些写法（尖括号换成实际内容）：' + this.CMDS
      + '\n例子：「来点周杰伦的歌」→ CMD: 播放 周杰伦；「我想听彩虹那首」→ CMD: 播放 彩虹；「好闷，放点轻松的」→ CMD: 播放 轻松的歌；「声音太小了听不到」→ CMD: 音量大；「我要去 KLCC」→ CMD: 导航去 KLCC；「肚子饿了」→ CMD: 附近餐厅；「车快没油了」→ CMD: 附近油站；「锁一下车」→ CMD: 锁车'
      + '\n车主平常的说法（和这句最像的几条）：' + Phrases.examples(q, 12).join('；')
      + '\n只有明确要做事才用 CMD；问问题、聊天、要建议就照常用文字回答，不要加 CMD。'
      + '\n\n【现况】' + this.ctx(q);
  },
  CMDS: '播放 <歌名 歌手>｜播放｜暂停｜下一首｜上一首｜现在放的是什么歌｜音量调到 <0-100>｜音量大｜音量小｜静音｜导航去 <地点>｜回家｜去公司｜开始导航｜结束导航｜还要多久｜还有多远｜下一个路口怎么走｜全程路线｜避开收费｜走收费｜分享到达时间｜附近油站｜附近停车场｜附近餐厅｜附近咖啡｜附近酒店｜附近超市｜附近提款机｜路上加个油站｜目的地附近停车场｜我的车停在哪｜天气｜打开雨云｜关闭雨云｜打开路况｜关闭路况｜打开地图｜收起地图｜全屏地图｜放大地图｜缩小地图｜我的位置｜夜间模式｜白天模式｜屏幕亮一点｜屏幕暗一点｜回主页｜打开设置｜看行程｜倒车摄像头｜锁车｜开锁｜打开尾箱｜开灯｜风扇｜找车｜打开 <app 名字>｜记录坑洞｜记录警察｜检查更新',
  /* 免费 Gemini（填了密钥才用）；503 重试、换模型都在 gemCall 里；没网 / 没密钥 / 额度用完 → 退回小百科 */
  async ai(q, alts, onPart) {
    if (!aiOn()) return null;
    this.hist = this.hist.filter(h => Date.now() - h.at < 10 * 60e3);
    const alt = (alts || []).filter(x => x && x !== q).slice(0, 2);
    const contents = [];
    this.hist.forEach(h => { contents.push({ role: 'user', parts: [{ text: h.q }] }, { role: 'model', parts: [{ text: h.a }] }); });
    contents.push({ role: 'user', parts: [{ text: alt.length ? q + '\n（语音识别的其他可能：' + alt.join(' / ') + '）' : q }] });
    const r = await this.race({ systemInstruction: { parts: [{ text: this.sys(q) }] }, contents, generationConfig: { temperature: 0.4, maxOutputTokens: 1000 } }, onPart);
    if (r && r.text) {
      const out = r.text.replace(/\*\*/g, '').replace(/^#+\s*/gm, '');
      this.hist.push({ q, a: out.slice(0, 600), at: Date.now() }); if (this.hist.length > 4) this.hist.shift();
      return { text: out, by: r.by };
    }
    return r;
  },
  /* 先问 Gemini（边收边念）；3 秒还没开始回答、或出错 → 同时问备用的（Groq / GitHub），谁先答用谁 */
  race(body, onPart) {
    const hasGem = !!(CFG.geminiKey || '').trim(), hasAlt = altAiOn();
    if (!hasGem) return altCall(body, { deadline: 15000 });
    return new Promise(resolve => {
      let done = false, live = false, altOn = false, gemEnd = false, altEnd = false, gemR = null, altR = null, t = 0;
      const ctl = new AbortController();
      const fin = r => { if (done) return; done = true; clearTimeout(t); resolve(r); };
      const settle = () => { if (gemEnd && (!altOn || altEnd)) fin(gemR && gemR.text ? gemR : altR && altR.text ? altR : (gemR || altR)); };
      const goAlt = () => {
        if (altOn || !hasAlt || done) return; altOn = true;
        altCall(body, { deadline: 12000 }).then(r => { altEnd = true; altR = r; if (r && r.text && !live && !(gemR && gemR.text)) { ctl.abort(); fin(r); } else settle(); });
      };
      t = setTimeout(() => { if (!live) goAlt(); }, 3000);
      gemOnly(body, { deadline: 20000, timeout: 15000, retryMs: 1200, signal: ctl.signal, onPart: onPart ? (x => { if (done && !live) return; live = true; onPart(x); }) : null })
        .then(r => { gemEnd = true; gemR = r; if (r && r.text) fin(r); else { goAlt(); settle(); } });
    });
  },
  /* 边收边念：每凑够一句就念（第一句马上念，后面的排队接着念） */
  ttsPend: 0, ttsAt: 0, streaming: false,
  speaker() {
    const lim = this.driving() ? 400 : 800;
    return { said: 0, n: 0, spoken: 0, feed(full, fin) {
      const rest = String(full).slice(this.said); if (!rest) return;
      let cut = -1;
      if (fin) cut = rest.length;
      else { const m = rest.match(/^[\s\S]*?[。！？!?；;\n]/); if (m) cut = m[0].length; else if (rest.length > 60) { const c = rest.lastIndexOf('，'); if (c > 10) cut = c + 1; } }
      if (cut <= 0) return;
      let chunk = rest.slice(0, cut); this.said += cut;
      const room = lim - this.spoken; if (room <= 0) return;
      chunk = chunk.replace(/\*\*/g, '').replace(/^#+\s*/gm, '').replace(/[•*#]/g, '').trim().slice(0, room); if (!chunk) return;
      this.spoken += chunk.length; CarAsk.ttsAt = Date.now();
      if (this.n++ === 0) { CarAsk.ttsPend = 1; sayNow(chunk); } else { CarAsk.ttsPend++; sayAdd(chunk); }
    } };
  },
  async ask(q, raw, alts) {
    Voice.box('正在想…', '「' + (raw || q) + '」', false);
    AIGlow.set('think', 30000);
    const carish = this.carWords.test(q) || /档|挡/.test(q);
    const loc = this.local(q);
    const sp = this.speaker(), my = this.askN = (this.askN || 0) + 1;
    this.streaming = true; this.ttsPend = 0;
    let r;
    try {
      r = await this.ai(q, alts, txt => {
        if (this.askN !== my) return;
        const head = String(txt).trimStart();
        if (head.length < 4 && /^C?M?D?$/i.test(head)) return;              // 还看不出是不是指令：先不念
        if (/^CMD\s*[:：]/i.test(head)) return;                              // 是指令：不念出来
        if (!sp.n) { AIGlow.set('speak', 60000); Voice.box('「' + (raw || q) + '」', '正在回答… · 点答案就停', false); }
        sp.feed(txt, false);
      });
    } finally { this.streaming = false; }
    if (this.askN !== my) return;
    if (r && r.text && /^\s*CMD\s*[:：]/i.test(r.text)) { this.runCmd(r.text, raw || q); return; }   // AI 说要做事：照标准指令执行
    if (r && r.text) {
      this.show(q, r.text, (carish ? 'AI 回答（参考车主手册）' : 'AI 回答') + (r.by === 'github' ? ' · GitHub' : r.by === 'groq' ? ' · Groq' : ''), carish ? '问车子' : '问 AI');
      Voice.follow = { at: Date.now() };
      if (sp.n) { const n0 = sp.n; sp.feed(r.text, true); if (sp.n === n0 && this.ttsPend <= 0) { try { AIGlow.speakDone(); Voice.onTtsDone(); } catch (e) {} } }   // 早就念完了：直接开始听追问
      else { AIGlow.set('speak', 2500 + Math.min(r.text.length, this.driving() ? 400 : 800) * 300); this.ttsPend = 0; sayNow(r.text.replace(/\*\*/g, '').replace(/[•*#]/g, '').slice(0, this.driving() ? 400 : 800)); }
      Voice.box('「' + (raw || q) + '」', '答案在上面，已读出来 · 点答案就停', false, 3000);
      return;
    }
    if (loc) {
      const sn = this.snippet(q, loc);
      this.show(q, (sn ? sn + '\n\n— ' + loc.t + ' 全部 —\n' : '') + loc.x, '车子小百科 · ' + loc.t + (r && r.err ? '（' + r.err + '，用手册回答）' : aiOn() ? '' : '（没填 Gemini 密钥，用手册回答）'));
      AIGlow.set('speak', 6000); sayNow(sn ? loc.t + '：' + sn : loc.t + '。' + loc.x.slice(0, 260)); Voice.box('「' + (raw || q) + '」', '找到：' + (sn || loc.t).slice(0, 40), false, 3500); return;
    }
    AIGlow.set(''); Voice.box('没找到答案', (r && r.err ? r.err + '；' : '') + (carish || !r ? '手册里没有「' + (raw || q) + '」，换个说法试试' : '稍后再问一次'), false, 4000);
  },
  /* 执行 AI 回的标准指令（用和语音指令同一套，锁车 / 开锁照样要你确认） */
  runCmd(text, raw) {
    AIGlow.set('');
    const cmds = String(text).replace(/^\s*CMD\s*[:：]\s*/i, '').split(/[；;\n]+/).map(x => x.replace(/^CMD\s*[:：]\s*/i, '').trim()).filter(Boolean).slice(0, 3);
    let ok = 0;
    cmds.forEach((c, i) => setTimeout(() => { if (Voice.tryCmd(c)) ok++; else if (i === cmds.length - 1 && !ok) Voice.box('没听懂', '「' + raw + '」· 说「帮助」看能说什么', false, 3500); }, i * 900));
    try { NavLog.add('say', 'AI 指令：' + cmds.join('；')); } catch (e) {}
  },
  show(q, text, src, title) {
    NavSheet.open('carkb', title || '问车子');
    $('nsBody').innerHTML = '<div class="kbq">「' + esc(q) + '」</div><div class="kba">' + esc(text).replace(/\n/g, '<br>') + '</div><div class="kbs">' + esc(src) + '</div>'
      + '<div class="kbx"><button class="pbtn" data-kball="1">翻小百科</button></div>';
  },
  browse(open) {
    NavSheet.open('carkb', '车子小百科');
    $('nsBody').innerHTML = '<div class="kbs" style="margin:0 0 1vh">2017 Bezza 1.3 自排 · 从车主手册整理' + (aiOn() ? ' · 用语音问会先问 AI' : '') + '</div>'
      + CAR_KB.map((s, i) => '<details class="kbi"' + (open === i ? ' open' : '') + '><summary>' + esc(s.t) + '</summary><div>' + esc(s.x) + '</div></details>').join('');
  }
};
document.addEventListener('click', e => { if (e.target.closest('[data-kball]')) CarAsk.browse(); else if (e.target.id === 'kbOpen') CarAsk.browse(); else if (e.target.closest('.kba,.kbq')) { shutUp(); Voice.follow = null; try { AIGlow.set(''); } catch (_) {} } });   // 点答案：停止朗读

/* =====================================================================
   快到了：目的地前面那段路的街景（Mapillary），挑和车头同方向拍的，剩 300 米弹出
   ===================================================================== */
var ArrivePhoto = {
  key: null, list: [], shown: false, busy: false,
  async prep() {
    if ((!CFG.mapillaryToken && !GG.on()) || CFG.arrivePhoto === false || !Nav.pts || this.busy) return;
    const P = Nav.pts, C = Nav.cum, end = C[C.length - 1]; this.key = P; this.list = []; this.shown = false; this.busy = true;
    // Google 街景：目的地前 60 米、20 米，镜头朝目的地（马来西亚几乎每条路都有）
    const gl = [];
    if (GG.on()) [60, 20].forEach(back => {
      let i = P.length - 1; while (i > 0 && C[i] > end - back) i--;
      const u = GG.street(P[i], bearing(P[i], P[P.length - 1])); if (u) gl.push({ u, left: end - C[i], src: 'Google 街景' });
    });
    this.list = gl.slice();
    if (!CFG.mapillaryToken) { this.busy = false; return; }
    try {
      const seg = []; for (let i = 0; i < P.length; i++) if (C[i] >= end - 300) seg.push(i);
      if (seg.length < 2) seg.unshift(Math.max(0, P.length - 2));
      let a = 90, b = -90, c = 180, d = -180; seg.forEach(i => { a = Math.min(a, P[i][0]); b = Math.max(b, P[i][0]); c = Math.min(c, P[i][1]); d = Math.max(d, P[i][1]); });
      const pad = 0.0005, bb = [c - pad, a - pad, d + pad, b + pad].map(x => x.toFixed(6)).join(',');
      const j = await TT.get('https://graph.mapillary.com/images?access_token=' + encodeURIComponent(CFG.mapillaryToken) + '&fields=id,thumb_1024_url,compass_angle,computed_compass_angle,captured_at,geometry,computed_geometry&limit=80&bbox=' + bb, 10000);
      if (Nav.pts !== P) return;
      const segHdg = ll => { let bi = seg[0], bd = 1e9; seg.forEach(i => { const dd = haversine(P[i], ll); if (dd < bd) { bd = dd; bi = i; } }); const k = Math.min(bi, P.length - 2); return bearing(P[k], P[k + 1]); };
      const out = [];
      (j.data || []).forEach(x => {
        const g = (x.computed_geometry || x.geometry || {}).coordinates; if (!g || !x.thumb_1024_url) return;
        const ll = [g[1], g[0]], r = alongRoute(ll); if (r[1] > 25 || r[0] < end - 320) return;
        const ang = x.computed_compass_angle != null ? x.computed_compass_angle : x.compass_angle;
        if (ang == null || angDiff(ang, segHdg(ll)) > 45) return;                    // 要和车头同方向拍的
        out.push({ u: x.thumb_1024_url, left: end - r[0], at: x.captured_at, src: '街景 Mapillary' });
      });
      out.sort((p, q) => Math.abs(p.left - 70) - Math.abs(q.left - 70));
      const seen = []; this.list = gl.concat(out.filter(o => { if (seen.some(s => Math.abs(s - o.left) < 15)) return false; seen.push(o.left); return true; }).slice(0, 4).sort((p, q) => q.left - p.left));
    } catch (e) {} finally { this.busy = false; }
  },
  tick(remain, side) {
    if (CFG.arrivePhoto === false || (!CFG.mapillaryToken && !GG.on()) || Nav.next) return;
    if (remain < 3000 && this.key !== Nav.pts && !this.busy) this.prep();
    if (!this.shown && this.list.length && remain <= (+CFG.arrivePhotoM || 300) && remain > 20) this.show(side);
  },
  show(side) {
    this.shown = true;
    const yr = this.list.map(x => x.at ? new Date(x.at).getFullYear() : 0).filter(Boolean);
    $('arrT').textContent = side ? '快到了 · 目的地在' + (side === 'L' ? '左边' : '右边') : '快到了';
    $('arrS').textContent = [...new Set(this.list.map(x => x.src || '街景'))].join(' · ') + (yr.length ? ' · ' + Math.min(...yr) + (Math.max(...yr) !== Math.min(...yr) ? '–' + Math.max(...yr) : '') + ' 年拍' : '') + (this.list.length > 1 ? ' · 左右滑' : '');
    $('arrPh').innerHTML = this.list.map(x => '<img src="' + esc(x.u) + '" alt="" draggable="false" onerror="this.remove()">').join('');
    $('arrCard').classList.add('show');
  },
  hide() { $('arrCard').classList.remove('show'); this.shown = !!this.list.length; }
};
$('arrX').addEventListener('click', () => ArrivePhoto.hide());
$('arrPh').addEventListener('click', e => { const im = e.target.closest('img'); if (!im) return; $('photoBig').src = im.src; $('photoSrc').textContent = /googleapis/.test(im.src) ? 'Google 街景' : '街景 Mapillary'; $('photoBox').classList.add('show'); });

/* =====================================================================
   大道上：前方的 R&R / 服务区、油站、出口（OpenStreetMap，按整条剩下的路线查一次）
   + 收费站位置（地图上的蓝色图标；导航时沿路线，平时身边 20 公里）
   ===================================================================== */
var Highway = {
  key: null, items: [], busy: false, lastQ: 0, _r: 0,
  ROAD: /^E\s?\d|lebuhraya|expressway|highway|\bPLUS\b|\bNSE\b|\bLDP\b|DUKE|SPRINT|\bMEX\b|KESAS|\bNPE\b|SKVE|\bGCE\b|LATAR|GUTHRIE|ELITE|\bLPT\b|Karak|SUKE|DASH|AKLEH|MRR2|BESRAYA|SMART/i,
  onHighway() { const v = GPSS.fix && GPSS.fix.speed != null ? GPSS.fix.speed * 3.6 : 0; return this.ROAD.test(Nav.curRoad || '') || (SpeedLimit.cur || 0) >= 90 || v > 85; },
  async load() {
    const P = Nav.pts, C = Nav.cum; if (!P || this.busy) return;
    this.busy = true; this.key = P; this.lastQ = Date.now();
    try {
      const done = Nav.done || 0, out = []; let nx = done;
      for (let i = 0; i < P.length && out.length < 160; i++) if (C[i] >= nx && C[i] < done + 200000) { out.push(P[i]); nx = C[i] + 1500; }
      if (out.length < 2) return;
      const ps = out.map(p => p[0].toFixed(5) + ',' + p[1].toFixed(5)).join(',');
      const els = await overpassQ('(node(around:250,' + ps + ')["highway"="motorway_junction"];nwr(around:400,' + ps + ')["highway"~"^(services|rest_area)$"];node(around:150,' + ps + ')["barrier"="toll_booth"];);out center 500;', 30000);
      if (Nav.pts !== P) return;
      const items = [], tolls = [];
      els.forEach(e => {
        const t = e.tags || {}, ll = [e.lat != null ? e.lat : e.center && e.center.lat, e.lon != null ? e.lon : e.center && e.center.lon]; if (!isFinite(ll[0])) return;
        const r = alongRoute(ll); if (r[1] > 450) return;
        if (t.barrier === 'toll_booth') { tolls.push({ ll, name: t.name || '收费站', osm: e.id }); return; }
        if (t.highway === 'motorway_junction') { if (r[1] > 120) return; items.push({ k: 'ex', s: r[0], name: '出口' + (t.ref ? ' ' + t.ref : '') + (t.exit_to || t.name ? ' · ' + (t.exit_to || t.name) : '') }); return; }
        items.push({ k: 'rr', s: r[0], name: t.name || (t.highway === 'rest_area' ? 'R&R 休息区' : '服务区') });
      });
      items.sort((a, b) => a.s - b.s);
      this.items = items.filter((x, i) => !items.slice(0, i).some(y => y.k === x.k && Math.abs(y.s - x.s) < 600));
      Tolls.route = tolls; Tolls.paint();
    } catch (e) { this.lastQ = Date.now() - 50000; } finally { this.busy = false; }
  },
  tick(done) {
    if (Nav.pts && this.key !== Nav.pts && !this.busy && Date.now() - this.lastQ > 60000) this.load();
    if (Date.now() - this._r < 2000) return; this._r = Date.now();
    const show = CFG.showHw !== false && this.onHighway();
    const fuel = (FuelMap.list || []).map(x => ({ k: 'fu', s: x.ahead != null ? x.ahead + done : alongRoute(x.ll)[0], name: x.name, off: x.off }));
    const list = show ? this.items.concat(fuel.filter(x => x.off == null || x.off < 300)).map(x => Object.assign({}, x, { a: x.s - done })).filter(x => x.a > 150 && x.a < 80000).sort((a, b) => a.a - b.a) : [];
    const top = []; ['rr', 'fu', 'ex'].forEach(k => { const f = list.find(x => x.k === k); if (f) top.push(f); });
    list.forEach(x => { if (top.length < 4 && !top.includes(x)) top.push(x); }); top.sort((a, b) => a.a - b.a);
    if (!top.length) { this.hide(); return; }
    const ic = { rr: Fatigue.CAT.ico, fu: CATS.find(c => c.k === 'fuel').ico, ex: ICONS.up };
    $('hwBox').innerHTML = '<div class="h">前方</div>' + top.map(x => '<div class="it ' + x.k + '">' + EventIcons.or(x.k === 'fu' ? 'fuel' : '', ic[x.k]) + '<span>' + esc(x.name) + '</span><b>' + fmtDist(x.a) + '</b></div>').join('');
    $('hwBox').classList.add('show');
  },
  hide() { $('hwBox').classList.remove('show'); }
};
var Tolls = {
  near: [], route: [], tt: [], ttAt: null, ttQ: 0, at: null, lastQ: 0, busy: false,
  async refresh() {
    if (CFG.showTolls === false) { this.paint(); return; }
    const f = GPSS.fix; if (!f || this.busy) return;
    const here = [f.lat, f.lng];
    this.ttRefresh(here);                                            // TomTom 的自己管多久查一次
    if (this.at && haversine(here, this.at) < 8000 && Date.now() - this.lastQ < 3600e3) return;
    if (Date.now() - this.lastQ < 60000) return;
    this.busy = true; this.lastQ = Date.now(); this.at = here;
    try { const els = await overpassQ('node(around:8000,' + f.lat.toFixed(4) + ',' + f.lng.toFixed(4) + ')["barrier"="toll_booth"];out 200;', 30000, 25); this.near = els.filter(e => isFinite(e.lat)).map(e => ({ ll: [e.lat, e.lon], name: (e.tags && e.tags.name) || '收费站', osm: e.id })); this.paint(); try { NavLog.add('toll', 'OpenStreetMap：附近 8 公里收费亭 ' + this.near.length + ' 个'); } catch (x) {} }
    catch (e) { try { NavLog.add('toll', 'OpenStreetMap 收费亭资料下载失败（' + String(e && e.message || e).slice(0, 40) + '），用 TomTom 的'); } catch (x) {} } finally { this.busy = false; }
  },
  /* TomTom 查附近 10 公里的收费站（用你的 TomTom 密钥；分类「toll gate」+ 名字有 Plaza Tol 的）：移动 6 公里以上才再查 */
  async ttRefresh(here) {
    if (!TT.on() || (this.ttAt && haversine(here, this.ttAt) < 6000 && Date.now() - this.ttQ < 3 * 3600e3) || Date.now() - this.ttQ < 60000) return;
    this.ttQ = Date.now(); this.ttAt = here;
    const got = [];
    try { (await TT.category('toll gate', here, 10000, 100)).forEach(p => got.push(p)); } catch (e) {}
    try { (await TT.search('Plaza Tol', { ll: here, radius: 10000, limit: 50 })).forEach(p => got.push(p)); } catch (e) {}
    const out = [];
    got.forEach(p => { if (!/tol|toll|plaza|gate/i.test(p.name + ' ' + (p.cats || ''))) return; if (!out.some(o => haversine(o.ll, p.ll) < 60)) out.push({ ll: p.ll, name: p.name, tt: 1 }); });
    this.tt = out; this.paint();
    try { NavLog.add('toll', 'TomTom：附近 10 公里收费站 ' + out.length + ' 个' + (out.length ? '（' + out.slice(0, 3).map(x => x.name).join('、') + '）' : '')); } catch (e) {}
  },
  paint() {
    if (!MapView.setMarks) return;
    const all = CFG.showTolls === false ? [] : this.tt.filter(r => !this.near.some(n => haversine(n.ll, r.ll) < 80)).concat(this.near).concat(this.route.filter(r => !this.near.some(n => haversine(n.ll, r.ll) < 80))).slice(0, 120);
    this.list = all;
    MapView.setMarks('toll', all.map(t => ({ ll: t.ll, icon: ICONS.toll, label: t.name })), i => toast('收费站：' + (this.list[i] || {}).name, 2500));
  }
};
GPS.onFix(() => { try { Tolls.refresh(); } catch (e) {} });

/* 经过收费站弹窗核对：开到一个站（70 米内）弹出价格，你点「对」或「不对」改价；核对过的站不再弹
   · 有没有导航都弹；车速很慢（停着）不弹；同一个站 5 分钟内不重复弹；12 秒没点会自己收起来，下次经过再弹 */
var TollCheck = {
  cur: null, seen: {}, tm: null, v: 0,
  near: {},                                                        // 正在靠近的站：{ id: { min, z } }
  no: store.get('tollNo', []),                                     // 你说「不是」的地方：[[lat,lng,方向,站id]]，同一条路同方向不再问
  onFix(f) {
    const sp = f.speed != null ? f.speed * 3.6 : 99;
    const here = [f.lat, f.lng], now = Date.now();
    // 真实位置（OpenStreetMap 收费亭）优先，表里的坐标当后备。
    // 不再只看「有没有进到 70 米」：记下最接近的距离，车子开始离开时（或贴近 35 米内）判断——
    // 收费亭的点常常标在广场中间、另一边车道，演示 / 高速时一秒跳几十米也不会漏掉
    // 只用真实位置（TomTom / OpenStreetMap）判断经过哪个站；资料表只用来配价钱（表里的坐标常常差几百米）。
    // 「靠近」按位置分开记，同一个站的两个点不会互相清掉
    for (const z of Toll.osmBooths()) {
      const key = z.id + '@' + z.ll[0].toFixed(4) + ',' + z.ll[1].toFixed(4);
      if (Math.abs(z.ll[0] - here[0]) > 0.004 || Math.abs(z.ll[1] - here[1]) > 0.004) { if (this.near[key]) this.passed(key, now); continue; }
      const d = haversine(here, z.ll), n = this.near[key];
      if (d > 400) { if (n) this.passed(key, now); continue; }
      if (!n) { this.near[key] = { min: d, z, prev: here }; continue; }
      if (d < n.min) n.min = d;
      if ((n.min <= 35 || (d > n.min + 12 && n.min <= 110)) && !n.done) { n.done = 1; this.fire(z, n.min, sp, now); }
      else if (!n.done && sp >= 20) {
        // 定位偏了：看车子有没有「穿过」收费站那条横线（站在车子前面 → 变成在后面），偏离 250 米内就问一下
        const k = Math.cos(here[0] * D2R), P = n.prev, dx = (here[1] - P[1]) * 111320 * k, dy = (here[0] - P[0]) * 110540, L = Math.hypot(dx, dy);
        if (L > 3 && L < 1500) {
          const bx = (z.ll[1] - here[1]) * 111320 * k, by = (z.ll[0] - here[0]) * 110540, ux = dx / L, uy = dy / L;
          const s1 = bx * ux + by * uy, s0 = s1 + L, cross = Math.abs(bx * uy - by * ux);
          if (s0 > 0 && s1 <= 0 && cross > 110 && cross <= 250) { n.done = 1; this.maybe(z, cross, sp, now, here, Math.atan2(dx, dy) / D2R); }
        }
      }
      n.prev = here;
    }
  },
  /* 离 110–250 米穿过：不确定是不是这条路，问你；说「不是」就记住这里（同方向）以后不再问 */
  maybe(z, cross, sp, now, ll, hdg) {
    const same = this.no.find(x => x[3] === z.id && haversine([x[0], x[1]], ll) < 400 && Math.abs(((x[2] - hdg + 540) % 360) - 180) < 50);
    if (same || (this.seen[z.id] && now - this.seen[z.id] < 300000) || Toll.isFar(z)) return;
    Ask.show('好像经过了 ' + z.name + '？', '定位偏了大约 ' + Math.round(cross) + ' 米，不确定你是不是开过这个收费站', [
      { t: '是，经过了', pri: true, row: true, run: () => this.fire(z, cross, sp, Date.now()) },
      { t: '不是', row: true, run: () => { this.no.push([+ll[0].toFixed(5), +ll[1].toFixed(5), Math.round(hdg), z.id]); if (this.no.length > 60) this.no.shift(); store.set('tollNo', this.no); toast('记住了：这条路这个方向不再问 ' + z.name); } }]);
  },
  /* 开过了一个站（离开 400 米外）：没弹窗的话在行车记录写原因，方便查 */
  passed(id, now) {
    const n = this.near[id]; delete this.near[id]; if (!n || n.done) return;
    if (this.seen[n.z.id] && now - this.seen[n.z.id] < 300000) return;          // 同一个站刚弹过（另一个位置）：不用记
    try { NavLog.add('toll', '经过 ' + n.z.name + ' 没弹：最近 ' + Math.round(n.min) + ' 米' + (n.min > 110 ? '（超过 110 米，当作不是这条路）' : '')); } catch (e) {}
  },
  fire(z, min, sp, now) {
    try { Drives.toll(z); } catch (e) {}                              // 每次经过都记进这一趟（弹不弹窗都记）
    const why = Toll.chk[z.id] ? (Toll.chk[z.id].far ? '标成长途' : '已核对过') : this.seen[z.id] && now - this.seen[z.id] < 300000 ? '5 分钟内弹过' : this.cur ? '另一个弹窗还开着' : sp < 3 ? '车停着' : '';
    if (why) { try { NavLog.add('toll', '经过 ' + z.name + ' 没弹：' + why + '（最近 ' + Math.round(min) + ' 米）'); } catch (e) {} return; }
    this.seen[z.id] = now; this.show(z);
  },
  show(z) {
    this.cur = z; const p = Toll.price(z); this.v = p != null ? p : 0;
    $('tcN').textContent = '经过 ' + z.name + (z.ref ? '（' + z.ref + '）' : '');
    $('tcP').textContent = p != null ? 'RM ' + this.v.toFixed(2) : '价格不明';
    // 不知道价格（表里没有这个站）：问你是固定价的站（输入价钱）还是长途按距离收的（以后不再问）
    $('tcFar').style.display = p != null ? 'none' : ''; $('tcOk').style.display = p != null ? '' : 'none';
    $('tcNo').textContent = p != null ? '不对' : '输入价钱'; $('tollCk').querySelector('.tc1 span').textContent = p != null ? '价格准确吗？' : '这个站收多少？';
    $('tollCk').classList.remove('edit'); $('tollCk').classList.add('show');
    try { NavLog.add('toll', z.name + (p != null ? ' RM ' + p : ' 价格不明')); Arrive.toll(z.name, p); } catch (e) {}
    clearTimeout(this.tm); this.tm = setTimeout(() => { if (!$('tollCk').classList.contains('edit')) this.hide(); }, 25000);   // 25 秒才收起（开车时不一定马上看到）
    if (p == null) { clearTimeout(this.tm); this.tm = setTimeout(() => this.hide(), 25000); }
  },
  far() { const z = this.cur; if (!z) return; Toll.chk[z.id] = { ok: 1, far: 1 }; Toll.saveChk(); this.hide(); toast('记住了：' + z.name + ' 是长途（按距离收费），不再问', 2500); },
  hide() { clearTimeout(this.tm); $('tollCk').classList.remove('show', 'edit'); this.cur = null; },
  ok() { const z = this.cur; if (!z) return; Toll.chk[z.id] = { ok: 1 }; Toll.saveChk(); this.hide(); toast('已核对：' + z.name + ' RM ' + this.v.toFixed(2), 2200); },
  wrong() { $('tcIn').value = this.v.toFixed(2); $('tollCk').classList.add('edit'); clearTimeout(this.tm); setTimeout(() => { try { $('tcIn').focus(); $('tcIn').select(); } catch (e) {} }, 60); },   // 全选：直接打数字就取代
  step(d) { const x = Math.max(0, Math.round(((parseFloat($('tcIn').value) || 0) + d) * 100) / 100); $('tcIn').value = x.toFixed(2); },
  save() {
    const z = this.cur, x = parseFloat($('tcIn').value); if (!z) return;
    if (!isFinite(x) || x < 0 || x > 99) { toast('价格不对，请输入 0 到 99'); return; }
    Toll.chk[z.id] = { ok: 1, p: Math.round(x * 100) / 100 }; Toll.saveChk(); this.hide(); toast('已改成 RM ' + x.toFixed(2) + '：' + z.name, 2500);
  }
};
GPS.onFix(f => { try { TollCheck.onFix(f); } catch (e) {} });
$('tcOk').addEventListener('click', () => TollCheck.ok());
$('tcNo').addEventListener('click', () => TollCheck.wrong());
$('tcMinus').addEventListener('click', () => TollCheck.step(-0.1));
$('tcPlus').addEventListener('click', () => TollCheck.step(0.1));
$('tcSave').addEventListener('click', () => TollCheck.save());
$('tcCancel').addEventListener('click', () => TollCheck.hide());
$('tcFar').addEventListener('click', () => TollCheck.far());
/* 输入价钱像提款机：只打数字，最后两位是分 —— 打 1 = 0.01、10 = 0.10、100 = 1.00、210 = 2.10 */
$('tcIn').addEventListener('input', () => {
  const d = $('tcIn').value.replace(/\D/g, '').replace(/^0+/, '').slice(-4);
  $('tcIn').value = (parseInt(d || '0', 10) / 100).toFixed(2);
});

/* =====================================================================
   自己记录路况：地图右边的 ⚠ 按钮 → 选类型（坑洞、积水、警察路障…）→ 记在平板；以后经过前 300 米提醒
   ===================================================================== */
var Hazards = {
  list: store.get('hazards', []), warned: {},
  TYPES: [['pothole', '坑洞', 'pothole'], ['flood', '积水 / 水灾', 'drop'], ['police', '警察路障', 'police'], ['jam', '常塞车', 'jamico'], ['works', '施工', 'cone'], ['crash', '常有车祸', 'crash'], ['bump', '路面不平 / 减速墩', 'bump'], ['other', '其它危险', 'warn']],
  type(k) { return this.TYPES.find(t => t[0] === k) || this.TYPES[this.TYPES.length - 1]; },
  open() {
    const f = GPSS.fix; if (!f) { toast('还没有定位，不能记录'); return; }
    const ll = [+f.lat.toFixed(6), +f.lng.toFixed(6)], hdg = (f.speed || 0) > 3 && f.heading != null ? Math.round(f.heading) : null;
    Ask.show('记录路况', '记在你现在的位置' + (hdg != null ? '（只提醒同方向）' : '') + '，只存在这台平板', this.TYPES.map(t => ({ t: t[1], row: true, run: () => this.add(t[0], ll, hdg) })).concat([{ t: '取消' }]));
  },
  add(k, ll, hdg) {
    if (!ll) { const f = GPSS.fix; if (!f) { toast('还没有定位'); return; } ll = [+f.lat.toFixed(6), +f.lng.toFixed(6)]; hdg = (f.speed || 0) > 3 && f.heading != null ? Math.round(f.heading) : null; }
    const h = { id: 'h' + Date.now(), k, ll, hdg, at: Date.now() };
    this.list.push(h); if (this.list.length > 300) this.list.shift(); this.save(); this.warned[h.id] = Date.now();
    toast('已记录：' + this.type(k)[1] + '（设置 → 地图导航 → 我记录的路况 可以删）', 3000);
  },
  save() { store.set('hazards', this.list); this.paint(); if ($('hzN')) $('hzN').textContent = this.label(); },
  label() { return this.list.length ? '记录了 ' + this.list.length + ' 个' : '开车时点地图右边的 ⚠ 按钮记录（坑洞、积水、警察路障…）'; },
  paint() { if (MapView.setMarks) MapView.setMarks('hz', this.list.map(h => ({ ll: h.ll, emoji: h.k === 'police' ? '👮🏻‍♀️' : null, evi: EventIcons.hz(h.k), icon: ICONS[this.type(h.k)[2]] || ICONS.warn, label: this.type(h.k)[1] })), i => this.tap(this.list[i])); },
  tap(h) {
    if (!h) return;
    Ask.show(this.type(h.k)[1], '记录于 ' + new Date(h.at).toLocaleDateString('zh-CN') + ' ' + fmtClock(new Date(h.at)) + (h.hdg != null ? ' · 只提醒同方向' : ''), [{ t: '删除', row: true, run: () => { this.list = this.list.filter(x => x.id !== h.id); this.save(); toast('已删除'); } }, { t: '知道了', pri: true, row: true }]);
  },
  onFix(f) {
    if (!this.list.length || (f.speed || 0) * 3.6 < 15 || f.heading == null) return;
    const here = [f.lat, f.lng], now = Date.now();
    for (const h of this.list) {
      if (Math.abs(h.ll[0] - here[0]) > 0.004 || Math.abs(h.ll[1] - here[1]) > 0.004) continue;
      const d = haversine(here, h.ll); if (d > 300 || d < 25) continue;
      if (h.hdg != null && angDiff(h.hdg, f.heading) > 50) continue;
      if (angDiff(bearing(here, h.ll), f.heading) > 30) continue;
      if (this.warned[h.id] && now - this.warned[h.id] < 5 * 60e3) continue;
      this.warned[h.id] = now;
      const msg = '前方 ' + fmtDist(Math.round(d / 10) * 10) + '：' + this.type(h.k)[1];
      toast(msg, 3500); if (CFG.camSound !== false) chime('cam1'); Nav.say(msg.replace('：', ''));
      break;
    }
  },
  manage() {
    NavSheet.open('hz', '我记录的路况'); const here = TT.here();
    $('nsBody').innerHTML = this.list.length ? this.list.slice().reverse().map(h => '<div class="it"><div class="ar">' + EventIcons.or(EventIcons.hz(h.k), ICONS[this.type(h.k)[2]] || ICONS.warn) + '</div><div class="tx"><b>' + this.type(h.k)[1] + '</b><span>' + new Date(h.at).toLocaleDateString('zh-CN') + (here ? ' · 离你 ' + fmtDist(haversine(here, h.ll)) : '') + '</span></div><button class="pbtn" data-hzgo="' + h.id + '">看</button><button class="pbtn dng" data-hzdel="' + h.id + '">删除</button></div>').join('')
      : '<div class="msg">还没有记录。开车经过坑洞、积水、警察路障时，点地图右边的 ⚠ 按钮选类型就记下来了；也可以说「记录坑洞」。</div>';
  }
};
$('hzBtn').addEventListener('click', () => Hazards.open());
GPS.onFix(f => { try { Hazards.onFix(f); } catch (e) {} });
$('nsBody').addEventListener('click', e => {
  const d = e.target.closest('[data-hzdel]'); if (d) { Hazards.list = Hazards.list.filter(x => x.id !== d.dataset.hzdel); Hazards.save(); Hazards.manage(); return; }
  const g = e.target.closest('[data-hzgo]'); if (g) { const h = Hazards.list.find(x => x.id === g.dataset.hzgo); if (h) { NavSheet.close(); Pages.go('map'); setTimeout(() => MapView.fit([h.ll]), 400); } }
});

/* =====================================================================
   我的车停在哪：停车超过 10 分钟（自动行程结束）就记下位置，地图上蓝色车子图标；可以发到手机（ntfy）
   ===================================================================== */
var Parked = {
  d: store.get('parked', null),
  set(ll, name) { if (!ll) return; this.d = { ll, at: Date.now(), name: name || '' }; store.set('parked', this.d); this.paint(); if (CFG.parkNotify && CFG.relayOn && CFG.relayTopic) this.send(true); },
  clear() { if (!this.d) return; this.d = null; store.set('parked', null); this.paint(); },
  text() { const d = this.d; return d ? (d.name ? d.name + ' · ' : '') + fmtClock(new Date(d.at)) + ' 停的' : ''; },
  paint() {
    if (MapView.setMarks) MapView.setMarks('car', this.d ? [{ ll: this.d.ll, icon: ICONS.car, label: '我的车' }] : [], () => this.tap());
    if ($('pkLine')) { $('pkLine').style.display = this.d ? '' : 'none'; if (this.d) $('pkT').textContent = this.text(); }
  },
  tap() { if (!this.d) return; Ask.show('我的车停在这里', this.text(), [{ t: '发到手机', row: true, run: () => this.send() }, { t: '知道了', pri: true, row: true }]); },
  show() { if (!this.d) { toast('还没有记录停车位置'); return; } Pages.go('map'); setTimeout(() => { MapView.fit([this.d.ll]); this.tap(); }, 400); },
  topic() { return CFG.relayTopic ? CFG.relayTopic + '-car' : ''; },
  async send(quiet) {
    if (!this.d) return;
    if (!CFG.relayTopic) { if (!quiet) toast('要先在设置 → 车辆 开「手机转发」（ntfy）'); return; }
    const ll = this.d.ll, url = 'https://maps.google.com/?q=' + ll[0].toFixed(6) + ',' + ll[1].toFixed(6);
    try {
      const base = (CFG.relayServer || 'https://ntfy.sh').replace(/\/+$/, '');
      await fetch(base + '/' + encodeURIComponent(this.topic()) + '?title=' + encodeURIComponent('我的车停在这里') + '&click=' + encodeURIComponent(url) + '&tags=car', { method: 'POST', body: this.text() + '\n' + url });
      if (!quiet) toast('已发到手机（ntfy 频道 ' + this.topic() + '）', 3000);
    } catch (e) { if (!quiet) toast('发送失败，检查网络'); }
  }
};

renderApps(); updatePlaces(); syncMusicPkg(); renderMedia(); volInit();
setTimeout(() => { try { Hazards.paint(); Parked.paint(); Tolls.paint(); } catch (e) {} }, 1500);
Trip.renderStats(); applyKeepAwake();
const _firstTap = () => { applyKeepAwake(); removeEventListener('pointerdown', _firstTap); }; addEventListener('pointerdown', _firstTap);
applyMode(); boot();
setTimeout(() => Perm.boot(), 600);
GPS.start();
GPS.refreshMode();
$('homeMapSlot').appendChild($('mapEl')); document.body.dataset.page = 'home';
setTimeout(() => { MapView.resize(); Car3D.resize(); }, 80);


