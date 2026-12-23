/* 备选路线（像 Google 地图）：导航中地图上也留着灰色的路线 2 / 3，上面有小标签「快 / 慢几分钟 · 几公里」，点一下就换过去。
   · 预览时：标签和已有的备选一起显示（比选中的这条快 / 慢多少）
   · 导航中：开始后约 25 秒、之后每 4 分钟，从「现在的位置」重新问一次路线，把和现在这条走法不同的最多 2 条画成灰色
   · 只在设置里开着「地图上显示备选路线」时才做；没网 / 在重新规划时不问 */
var AltRoutes = {
  alts: [], _t: 0, _busy: 0, _seq: 0, LIFT: 120,
  on() { return CFG.altRoutes !== false; },
  fmt(dsec) { const m = Math.round(Math.abs(dsec) / 60); return m < 1 ? '差不多' : (dsec < 0 ? '快 ' : '慢 ') + m + ' 分'; },
  /* 离「当前线」很远的点才放标签，避免压在蓝线上 */
  spot(pts, base) {
    const n = pts.length; if (n < 2) return pts[0];
    const bs = base.filter((_, i) => i % 6 === 0); let best = pts[n >> 1], bd = -1;
    for (let k = 3; k <= 7; k++) { const p = pts[Math.min(n - 1, Math.floor(n * k / 10))]; let d = 1e12; bs.forEach(b => { const h = haversine(p, b); if (h < d) d = h; }); if (d > bd) { bd = d; best = p; } }
    return best;
  },
  /* list = 路线对象（含 pts / duration / distance）；sel = 选中的；refDur = 拿来比较的时间（秒） */
  paint(list, sel, refDur, onTap) {
    if (typeof MapView === "undefined" || !MapView || !MapView.setAltLabels) return;
    if (!this.on() || !list || list.length < 2) { MapView.setAltLabels([]); return; }
    const base = list[sel].pts, ref = refDur != null ? refDur : list[sel].duration;
    MapView.setAltLabels(list.map((r, i) => i === sel ? null : { idx: i, ll: this.spot(r.pts, base), t: this.fmt(r.duration - ref), s: fmtDist(r.distance) + (r.toll ? ' · 收费' : ''), cls: r.duration < ref - 30 ? 'fast' : r.duration > ref + 30 ? 'slow' : '' }).filter(Boolean), onTap);
  },
  clear() { clearTimeout(this._t); this._t = 0; this.alts = []; this._seq++; try { if (typeof MapView !== "undefined" && MapView && MapView.setAltLabels) MapView.setAltLabels([]); } catch (e) {} },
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
  },
  pick(k) {
    const r = k > 0 && this.alts[k - 1]; if (!r || Nav.state !== 'active') return;
    Nav.setRoute(r); Nav.lastReroute = Date.now(); Nav.off = 0;
    this.alts = [];                                                                 // 旧的那条已经走过一段，不再当备选
    MapView.setRoutes([Nav.pts], 0); MapView.setAltLabels([]);
    try { Nav.say('已换到另一条路线'); toast('已换路线，约 ' + Math.round((r.duration || 0) / 60) + ' 分钟', 2600); Nav.update(); } catch (e) {}
    clearTimeout(this._t); this._t = setTimeout(() => this.refresh(), 8000);        // 换了路线：马上再问一次，给新的备选
  }
};
