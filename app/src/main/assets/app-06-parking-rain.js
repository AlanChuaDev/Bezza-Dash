/* app.js 拆出来的第 6 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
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
    return window.CamHide && CamHide.list.length ? out.filter(c => !CamHide.has(c)) : out;   // 按过「不再提醒」的（cam-hide.js）
  },
  onFix(f) {
    if (!CFG.camAlert) { this.show(null); if (this._pinSig) { this._pinSig = ''; try { MapView.setMarks('cam', []); } catch (e) {} } return; }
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
      if (c.kind === 'red') continue;                                                          // 红灯相机不提醒（只提醒测速）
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
    const sure = !!best && this.sure(best);
    this.show(best ? { d: Math.max(0, bd), max: best.max || (sure ? SpeedLimit.cur : null) || null, id: best.id, approx: best.src === 'jpj', sure, src: best.src, ll: best.ll } : null);
    try { this.pins(here); } catch (e) {}
  },
  /* 确认有的：官方名单（工程部 / JPJ）和自己标记的；OpenStreetMap 上别人标的只算「可能有」 */
  sure(c) { return c.src === 'jpj' || c.src === 'mine'; },
  /* 地图上的相机小图钉：导航 / 选路线时整条路线两边的，平时车周围约 30 公里内的（缩小地图也显示，跟 Waze 警察一样）；官方 / 自己标的 = 红圈，可能有 = 橙色虚线圈加「？」 */
  _pinAt: 0, _pinSig: '',
  pins(here) {
    if (!MapView || !MapView.setMarks || Date.now() - this._pinAt < 5000) return; this._pinAt = Date.now();
    // 导航 / 选路线时：整条路线两边 1 公里内的全部显示；平时：车周围约 30 公里内
    let bb = null; const P = Nav.state === 'active' && Nav.pts ? Nav.pts : Nav.state === 'preview' && Nav.routes && Nav.routes.length ? [].concat(...Nav.routes.map(r => r.pts)) : null;
    if (P && P.length > 1) { let s = 90, w = 180, n = -90, e = -180; for (const p of P) { s = Math.min(s, p[0]); n = Math.max(n, p[0]); w = Math.min(w, p[1]); e = Math.max(e, p[1]); } bb = [s - 0.02, w - 0.02, n + 0.02, e + 0.02]; }
    const list = this.all(null).filter(c => {
      if (c.kind === 'red') return false;
      if (bb) return c.ll[0] > bb[0] && c.ll[0] < bb[2] && c.ll[1] > bb[1] && c.ll[1] < bb[3] && MarkNear.ok(c.ll, 'cam');
      return Math.abs(c.ll[0] - here[0]) < 0.28 && Math.abs(c.ll[1] - here[1]) < 0.28;
    }).slice(0, 400);
    const sig = list.map(c => c.id + (this.sure(c) ? 's' : 'p')).join(',');
    if (sig === this._pinSig) return; this._pinSig = sig;
    MapView.setMarks('cam', list.map(c => ({ ll: c.ll, evi: 'camera', icon: ICONS.camera, label: this.sure(c) ? '测速' : '可能有测速', cls: this.sure(c) ? 'cam-sure' : 'cam-maybe' })), i => {
      const c = list[i]; if (!c) return;
      const t = this.sure(c) ? '测速照相' + (c.max ? ' · 限速 ' + c.max : '') : '可能有测速', s = this.sure(c) ? (c.src === 'jpj' ? '官方名单' : c.src === 'mine' ? '你标记的' : '') : 'OpenStreetMap 上有人标，还没确认';
      Ask.show(t, s, [{ t: '不再提醒', row: true, run: () => CamHide.hide(c) }, { t: '知道了', pri: true, row: true }]);
    });
  },
  /* 提醒卡的字：距离一路倒数 */
  title(c) { return c.d < 30 ? '测速就在这里' : c.sure ? '前方 ' + fmtDist(Math.max(10, Math.round(c.d / 10) * 10)) + ' 有测速' : '前方可能有测速 · ' + fmtDist(Math.max(10, Math.round(c.d / 10) * 10)); },
  subtitle(c) { return c.sure ? (c.max ? '限速 ' + c.max + ' km/h' : '注意车速') + (c.src === 'jpj' ? ' · AwAS 官方' : c.src === 'mine' ? ' · 你标记的' : '') : '位置不确定 · 注意车速'; },
  show(c) {
    const txt = c ? (c.sure ? '测速 ' : '可能有测速 ') + fmtDist(c.d) + (c.max ? ' · 限 ' + c.max : '') : '';
    $('spdCam').classList.toggle('show', !!c); $('spdCamT').textContent = txt;
    $('mapCam').classList.toggle('show', !!c); $('mapCamT').textContent = txt;
    const near = !!c && c.d < 160;
    $('spdCam').classList.toggle('near', near); $('mapCam').classList.toggle('near', near);
    $('mapLim').classList.toggle('on', !!c || $('mapLim').querySelector('.lim').classList.contains('show'));
    if (!c) { if (this.liveId) { this.liveId = null; if (Alert.owner === 'cam') Alert.hide(); } return; }
    const w = this.warned[c.id] || (this.warned[c.id] = { at: Date.now() });
    if (Date.now() - w.at > 600000) { w.s1 = w.s2 = false; w.at = Date.now(); }        // 10 分钟后再经过同一个，重新提醒
    if (!w.s1) {                                                                       // 第一次：约 500 米前
      w.s1 = true;
      if (CFG.camSound !== false) chime('cam1');
      // 测速照相一定要讲（导航提示就算设成静音也照讲）：确认有的「前方 X 有测速，限速 Y」，可能有的「前方可能有测速，X」；同时弹呼吸的大卡片，距离一路倒数
      const dist = fmtDist(Math.max(50, Math.round(c.d / 50) * 50));
      const say = c.sure ? '前方' + dist + '有测速' + (c.max ? '，限速' + c.max : '') : '前方可能有测速，' + dist;
      try { NavLog.add('cam', say); } catch (e) {}
      setTimeout(() => sayAdd(say), CFG.camSound !== false ? 700 : 0);   // 排在导航语音后面，不切掉正在念的
      this.liveId = c.id;
      Alert.show({ title: this.title(c), sub: this.subtitle(c), icon: ICONS.camera, evi: 'camera', kind: 'warn', ms: 15000, owner: 'cam', breathe: true, btn: c.ll && window.CamHide ? { t: '不再提醒这个', run: () => CamHide.hide(c) } : null });
    } else if (!w.s2 && near) {                                                        // 第二次：快到了
      w.s2 = true;
      if (CFG.camSound !== false) chime('cam2');
    }
    if (this.liveId === c.id) Alert.set('cam', this.title(c), this.subtitle(c), 6000);   // 倒数：每次定位更新一下卡片上的距离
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
