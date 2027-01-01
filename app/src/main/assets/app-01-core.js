/* app.js 拆出来的第 1 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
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
  spdScale: 100, followDrive: true, autoZoom: true, mapFps: 'auto', showFps: false, aiGlow: true, mapProvider: 'osm', customTiles: '', mapBase: 'ofm', poiDense: 'more', poiDrive: true, bootStyle: 'line', heatSave: true, heatRes: true, heatMapLite: true, heatAt: '35', heatAtC: 35, heatBack: 'auto', heatBackC: 32, heatThermal: true, fuelAuto: true, limRpm: 5700, limIat: 60, limFuel: 15, tireHigh: 42, limTireT: 75, limSpeed: 0, vRunLo: 12.4, vHi: 15.2, vOff: 12.0, vCrank: 9.6, tileCache: true, tileCacheMb: '500', depOn: true, depList: [], findGweb: true, findFsq: true, findTt: true, findOsm: true, country: 'my', countryAt: 0, keysAt: 0, cnDict: true, cnAI: true, msgCards: true, msgGroups: false, msgVoice: true, msgQuick: '', mapEngine: 'gl', carPuck: 'red', map3D: false, navTilt: true, tomtomKey: '', traffic: null, avoidToll: false, headingUp: true, voice: false, navSplit: true, geminiKey: '', groqKey: '', ghKey: '', voiceFollow: true, shareTo: '', wazeKey: '', wazeOn: true, arrivePhoto: true, arrivePhotoM: 300, showTolls: true, showHw: true, parkNotify: true, clock12: false, speedVol: true, speedVolAmt: 2, fatigueH: 3, morningCard: true, morningVoice: true, habitSuggest: true, chatPlaces: true,
  googleKey: '', googleCap: '150', fsqKey: '', hereKey: '', hereCap: '100', hereCapM: '2500', hereSuggest: false,
  tbAutoNext: false, carBtOn: false, carBtPlay: true, wifiWarn: true, carBtAddr: '', carBtName: '', obdOn: false, obdAddr: '', obdName: '', obdSpeed: true, obdShowCar: true, obdWarnHot: true, obdHotC: '105', obdWarnCharge: true, tpmsOn: false, tpmsMap: {}, tireLow: '30',
  keepBg: true, fuelIdle: true, idleLph: 0.8, obdPedal: true, obdWarnTrim: true, obdWarnCat: true, obdCatC: 900, jankLog: false, altRoutes: true, fuelType: 'ron95', fuelPrice: null, fuelCons: 5.5, tankL: 36, oilEveryKm: 10000, oilEveryMon: 6, oilDate: '', roadTax: '', insurance: '', showFuel: true, showInc: true, backGuard: true, lyrMode: '', lyrAuto: true, showLimit: true, overBeep: false, camAlert: true, camSound: true, doorBeep: true, turnChime: true, arriveChime: true, duckMusic: true, mapillaryToken: '', nightDim: true, dimLevel: 40, brightMode: 'auto', manualBright: 60, driveLock: true,
  warnVolt: 11.8, warnTemp: 45,
  ttCap: '2500', ttTileCap: '50000', ttAutoOfm: true, parkEnd: true, parkEndMin: '30', svcRemind: true, ecoLight: true, ecoRpm: 3000, floorAnim: true,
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
    el.className = 'glass show ' + (o.kind || 'warn') + (o.breathe ? ' breathe' : ''); this.owner = o.owner || null;
    el.querySelector('i').innerHTML = o.emoji ? '' : o.icon ? '<svg viewBox="0 0 24 24">' + o.icon + '</svg>' : '⚠';
    if (o.emoji) el.querySelector('i').textContent = o.emoji; el.querySelector('i').classList.toggle('emo', !!o.emoji);
    if (el.querySelector('i').classList.toggle('evb', !!(o.evi && window.EventIcons && EventIcons.has(o.evi)))) { el.querySelector('i').classList.remove('emo'); el.querySelector('i').innerHTML = EventIcons.html(o.evi); }   // 自己画的事件图标
    el.querySelector('b').textContent = o.title || ''; el.querySelector('span').textContent = o.sub || '';
    const ob = el.querySelector('.abtn'); if (ob) ob.remove();                          // 卡片右边的按钮（例如测速「不再提醒这个」）
    if (o.btn) { const bt = document.createElement('button'); bt.className = 'abtn'; bt.textContent = o.btn.t; bt.addEventListener('click', ev => { ev.stopPropagation(); this.hide(); o.btn.run(); }); el.appendChild(bt); }
    clearTimeout(this.t); this.t = setTimeout(() => this.hide(), o.ms || 8000);
  },
  /* 同一张卡片原地改字（不重新弹出）：测速的距离倒数用；卡片被点掉了就不动；ms = 之后再留多久 */
  set(owner, title, sub, ms) {
    const el = $('alertBox'); if (!el || this.owner !== owner || !el.classList.contains('show')) return;
    el.querySelector('b').textContent = title || ''; el.querySelector('span').textContent = sub || '';
    clearTimeout(this.t); this.t = setTimeout(() => this.hide(), ms || 6000);
  },
  hide() { const el = $('alertBox'); if (el) el.classList.remove('show'); clearTimeout(this.t); this.owner = null; }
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
  storm: '<path d="M7 15h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 15z"/><path d="M12.5 15l-2 3.5h3l-2 3.5"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.8" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.8" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.8" cy="18" r="1.2" fill="currentColor" stroke="none"/>',
  share: '<circle cx="6" cy="12" r="2.6"/><circle cx="17.5" cy="6" r="2.6"/><circle cx="17.5" cy="18" r="2.6"/><path d="M8.3 10.8l7-3.6M8.3 13.2l7 3.6"/>',
  park: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M10 17V7.5h3.3a3 3 0 0 1 0 6H10"/>',
  gauge: '<path d="M4.5 18a8.5 8.5 0 1 1 15 0"/><path d="M12 13.5l3.6-4.2"/><circle cx="12" cy="13.5" r="1" fill="currentColor" stroke="none"/>'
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
