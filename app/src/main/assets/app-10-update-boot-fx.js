/* app.js 拆出来的第 10 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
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
   过热省电：平板温度到设定的度数 → 停背景动画、地图降到 30 帧、（可选）地图画粗一点、不画 3D 楼房、地图上的店名一律「少」
   · 不会调暗屏幕；降 3°C 后自动恢复；每次都记下来（设置 → 显示 → 过热省电）
   ===================================================================== */
var Heat = {
  on: false, since: 0, max: 0, log: store.get('heatLog', []),
  settingsHtml(sw, sl, nm) {
    return sw('heatSave', '过热自动省电', '平板到下面的温度：停掉背景动画和行车地板动画、地图降到 30 帧、待机工作放慢；降到「恢复」的温度就回到满血。不会调暗屏幕')
      + sw('heatRes', '过热时也降低地图清晰度', '温度高时地图画得稍微粗一点（大约 3/4），显卡负担小很多；降温后马上恢复清晰')
      + sw('heatMapLite', '过热时关掉 3D 楼房、店名只留一点点', '温度高时地图不画 3D 楼房（显卡负担大），地图上的店名一律用「少」（只留附近大的地方）；降温后马上恢复')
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
    this.res(true); this.lite(true);
    toast((t < this.thr() && this.sysHot() ? '系统说平板有点热（电池 ' + Math.round(t) + '°C）' : '平板 ' + Math.round(t) + '°C') + '，先省电：背景动画停、地图降到 30 帧' + (CFG.heatRes !== false ? '、清晰度降一点' : ''), 4000);
  },
  exit() {
    this.on = false; document.body.classList.remove('heatsave'); this.res(false); this.lite(false);
    this.log.unshift({ at: this.since, end: Date.now(), max: Math.round(this.max * 10) / 10, res: CFG.heatRes !== false });
    this.log = this.log.slice(0, 30); store.set('heatLog', this.log);
    this.paint();
  },
  lite(on) {                                                  // 3D 楼房不画 + 店名一律「少」（设置里可以关掉这一项）
    try { if (MapView && MapView.setSaver) MapView.setSaver(on && CFG.heatMapLite !== false); } catch (e) {}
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
