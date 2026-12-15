/* app.js 拆出来的第 5 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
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
  ok(ll, key) {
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
    return haversine([f.lat, f.lng], ll) <= (key === 'cam' ? 30000 : 3000);      // 测速相机图钉：不导航时车周围 30 公里内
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
  /* ----- 途中加一站：现在是「加一站」面板（stop-sheet.js）；菜单、语音「途中加个油站」还是叫这里 ----- */
  stop(cat) { if (Nav.pts) StopSheet.open(cat); }
};
$('nsClose').addEventListener('click', () => NavSheet.close());
$('nsChips').addEventListener('click', e => { const b = e.target.closest('[data-sc]'); if (b) NavSheet.stop(b.dataset.sc); });
$('nsBody').addEventListener('click', e => {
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
  on() { return CFG.showInc !== false && (TT.on() || HERE.on()); },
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
      const all = {}, boxes = TT.on() ? this.boxes() : [];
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
   导航中加一个地点：直接出「先去这里（途经点）/ 之后（到了目的地再去）」两个按钮，不再问两次（卡片在 stop-sheet.js）
   · 地图上的店名、地图上的油站、休息提醒都走这里
   ===================================================================== */
var StopAsk = {
  ask(x) {
    if (Nav.state !== 'active') { Nav.preview(x.name, x.ll, x.sub || '', x.info || null); return; }
    StopSheet.card(x);
  },
  choose(x) { StopSheet.card(x); },
  addVia(x, quiet) {                                    // quiet：不出提示（加一站面板自己有「撤销」提示条）
    Nav.via = { name: x.name, ll: x.ll }; Nav.paintStops();
    if (!quiet) toast('已加途经点：' + x.name, 2500);
    return Nav.reroute(true);
  },
  async addNext(x, quiet) {
    if (!Nav.dest) return;
    const n = Nav.next = { name: x.name, ll: x.ll, sub: x.sub || '', info: x.info || null, pts: null, rt: null }; Nav.paintStops();
    if (!quiet) toast('到达 ' + Nav.dest.name + ' 后接着去 ' + x.name, 2800);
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
    StopAsk.ask(x);                                     // 导航中：出「先去这里 / 之后」两个按钮
  }
};
GPS.onFix(() => { try { FuelMap.refresh(false); } catch (e) {} });
