/* 备选路线（像 Google 地图）：导航中地图上也留着灰色的路线 2 / 3，上面有小标签「快 / 慢几分钟 · 几公里」，点一下就换过去。
   · 预览时：标签和已有的备选一起显示（比选中的这条快 / 慢多少）
   · 导航中：开始后约 25 秒、之后每 4 分钟，从「现在的位置」重新问一次路线，把和现在这条走法不同的最多 2 条画成灰色
   · 只在设置里开着「地图上显示备选路线」时才做；没网 / 在重新规划时不问 */
var AltRoutes = {
  alts: [], _t: 0, _busy: 0, _seq: 0, LIFT: 120,
  on() { return CFG.altRoutes !== false; },
  fmt(dsec) { const m = Math.round(Math.abs(dsec) / 60); return m < 1 ? '差不多' : (dsec < 0 ? '快 ' : '慢 ') + m + ' 分'; },
  /* 标签放在「岔路口过去一小段」的备选线上（导航中镜头只拉近在车附近，放在远处会看不见）；k = 第几条备选，错开距离免得叠在一起 */
  spot(pts, base, k, far) {
    const n = pts.length; if (n < 2) return pts[0];
    const bs = base.filter((_, i) => i % 3 === 0), near = p => { let d = 1e12; for (const b of bs) { const h = haversine(p, b); if (h < d) d = h; } return d; };
    if (far) { let best = pts[n >> 1], bd = -1; for (const q of [.3, .4, .5, .6, .7]) { const p = pts[Math.min(n - 1, Math.floor(n * q))], d = near(p); if (d > bd) { bd = d; best = p; } } return best; }   // 预览（整条路线缩得很小）：放在离蓝线最远的那段，不压线、不互相叠
    let f = 0; while (f < n - 1 && near(pts[f]) < 60) f++;                  // 岔开的地方
    let acc = 0, want = 350 + (k || 0) * 450, i = f;
    while (i < n - 1 && acc < want) { acc += haversine(pts[i], pts[i + 1]); i++; }
    return pts[Math.min(n - 1, i)];
  },
  clamp(ll, pad) { try { return MapView.clampLL ? MapView.clampLL(ll, pad) : ll; } catch (e) { return ll; } },
  /* list = 路线对象（含 pts / duration / distance）；sel = 选中的；refDur = 拿来比较的时间（秒） */
  paint(list, sel, refDur, onTap, far) {
    this._draw(list, sel, refDur, onTap, far);
    if (far) { clearTimeout(this._rp); const again = () => { if (Nav.state === 'preview' && Nav.routes === list) this._draw(list, sel, refDur, onTap, far); }; this._rp = setTimeout(() => { again(); this._rp = setTimeout(again, 900); }, 900); }   // 镜头对准路线要一会儿：对准之后再摆一次标签
  },
  _draw(list, sel, refDur, onTap, far, pad) {
    if (typeof MapView === "undefined" || !MapView || !MapView.setAltLabels) return;
    if (window.Peek && Peek.on) { MapView.setAltLabels([]); return; }                // 主页左上角的小地图太小：不放时间标签
    if (!this.on() || !list || list.length < 2) { MapView.setAltLabels([]); return; }
    const base = list[sel].pts, ref = refDur != null ? refDur : list[sel].duration;
    let k = 0;
    MapView.setAltLabels(list.map((r, i) => i === sel ? null : { idx: i, ll: this.clamp(this.spot(r.pts, base, k++, far), far ? (pad || this.pad()) : { top: 90, left: 60, right: 110, bottom: 190 }), t: this.fmt(r.duration - ref), s: fmtClock(new Date(Date.now() + r.duration * 1000)) + ' 到 · ' + fmtDist(r.distance) + (r.toll ? ' · 收费' : ''), dy: (k - 1) * 62, cls: r.duration < ref - 30 ? 'fast' : r.duration > ref + 30 ? 'slow' : '' }).filter(Boolean), onTap);
  },
  /* 预览时看得见的范围 = 地图上没被路线卡 / 按钮盖住的部分（和镜头对准路线用的留白一样）再缩进一点放标签 */
  pad() {
    try {
      const m = $('mapEl').getBoundingClientRect(), p = Object.assign({}, RouteCam.pads());
      ['rp', 'prevCard'].forEach(id => { const e = $(id); if (!e) return; const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && r.top < m.bottom && r.bottom > m.top && r.width > m.width * 0.4) p.bottom = Math.max(p.bottom, Math.round(m.bottom - r.top)); });   // 路线卡盖住下半部分
      return { top: p.top + 40, left: p.left + 70, right: p.right + 70, bottom: p.bottom + 50 };
    } catch (e) { return { top: 90, left: 80, right: 110, bottom: 240 }; }
  },
  clear() { this._peek = 0; clearTimeout(this._pt); if (this._chip) this._chip.style.display = 'none'; clearTimeout(this._t); this._t = 0; this.alts = []; this._seq++; try { if (typeof MapView !== "undefined" && MapView && MapView.setAltLabels) MapView.setAltLabels([]); } catch (e) {} },
  /* ---- 导航中 ---- */
  remain() { const rt = Nav.route; return rt && Nav.total ? (rt.duration || 0) * Math.max(0, Nav.total - (Nav.done || 0)) / Nav.total : 0; },
  differs(c, pts) {
    const base = pts.filter((_, i) => i % 5 === 0); let far = 0;
    for (let k = 1; k <= 5; k++) { const p = c.pts[Math.floor(c.pts.length * k / 6)]; let d = 1e12; base.forEach(b => { const h = haversine(p, b); if (h < d) d = h; }); if (d > this.LIFT) far++; }
    return far >= 3;
  },
  begin(fresh) {
    this.clear(); if (!this.on()) return;
    if (fresh && Nav.route && Nav.routes && Nav.routes.length > 1) { this.alts = Nav.routes.filter(r => r !== Nav.route && r.pts && this.differs(r, Nav.route.pts)).slice(0, 2); if (this.alts.length) this.show(); }   // 刚从预览出发：预览里算好的备选直接用
    this._t = setTimeout(() => this.refresh(), 25000);
  },
  async refresh() {
    clearTimeout(this._t); this._t = 0;
    if (Nav.state !== 'active') return;
    this._t = setTimeout(() => this.refresh(), 240000);
    const f = GPSS.fix; if (!this.on() || !f || !Nav.dest || this._busy || navigator.onLine === false || Nav.rerouteFail || (Nav.via && Nav.legBusy)) return;
    const seq = ++this._seq; this._busy = 1;
    try {
      const list = await Routing.plan([f.lat, f.lng], Nav.dest.ll, { avoidToll: !!CFG.avoidToll, via: Nav.via ? Nav.via.ll : null });
      if (seq !== this._seq || Nav.state !== 'active') return;
      this.alts = list.filter(r => this.differs(r, Nav.pts)).slice(0, 2);
      this.show();
    } catch (e) {} finally { this._busy = 0; }
  },
  show() {
    if (Nav.state !== "active" || typeof MapView === "undefined" || !MapView) return;
    const all = [Nav.route].concat(this.alts);
    MapView.setRoutes(all.map(r => r.pts), 0, k => this.pick(k));
    this.paint(all, 0, this.remain(), k => this.pick(k));
    this.chip();
  },
  /* 地图下方的小条：「另有 2 条路线 · 最快快 2 分」，点一下 = 镜头拉远看全部备选和它们的时间，9 秒后自己回到跟车 */
  chip() {
    let c = this._chip;
    if (!this.alts.length || Nav.state !== 'active') { if (c) c.style.display = 'none'; return; }
    if (!c) { c = this._chip = document.createElement('button'); c.className = 'alt-chip'; c.onclick = e => { e.stopPropagation(); this.peek(); }; }
    const host = $('mapEl'); if (host && c.parentNode !== host) host.appendChild(c);
    const rem = this.remain(), best = Math.min(...this.alts.map(r => r.duration)), d = best - rem;
    c.innerHTML = '<b>另有 ' + this.alts.length + ' 条路线</b><span>' + (d < -30 ? '最快省 ' + Math.round(-d / 60) + ' 分' : '看时间对比') + '</span>';
    c.style.display = '';
  },
  peek() {
    if (Nav.state !== 'active' || !this.alts.length) return;
    const all = [Nav.route].concat(this.alts), pts = [].concat(...all.map(r => r.pts.filter((_, i) => i % 4 === 0)));
    this._peek = 1; clearTimeout(this._pt);
    MapView.fit(pts, { top: 150, bottom: 230, left: 80, right: 150 }); try { MapView.hold(10000); } catch (e) {}   // 拉远看全部；10 秒内不自动跳回跟车
    const draw = () => { if (this._peek) this._draw(all, 0, this.remain(), k => this.pick(k), true, { top: 150, bottom: 230, left: 80, right: 150 }); };
    setTimeout(draw, 900); setTimeout(draw, 1800);
    this._pt = setTimeout(() => this.unpeek(), 9000);
  },
  unpeek() { if (!this._peek) return; this._peek = 0; clearTimeout(this._pt); if (Nav.state === 'active') { try { MapView.follow(true); } catch (e) {} this.show(); } },
  pick(k) {
    const r = k > 0 && this.alts[k - 1]; if (!r || Nav.state !== 'active') return;
    this.unpeek(); Nav.setRoute(r); Nav.lastReroute = Date.now(); Nav.off = 0;
    this.alts = [];                                                                 // 旧的那条已经走过一段，不再当备选
    MapView.setRoutes([Nav.pts], 0); MapView.setAltLabels([]); this.chip();
    try { Nav.say('已换到另一条路线'); toast('已换路线，约 ' + Math.round((r.duration || 0) / 60) + ' 分钟', 2600); Nav.update(); } catch (e) {}
    clearTimeout(this._t); this._t = setTimeout(() => this.refresh(), 8000);        // 换了路线：马上再问一次，给新的备选
  }
};
