/* =====================================================================
   路线预览（点了目的地、还没按「开始导航」）
   · RouteCam：镜头只对准选中的那条路线 + 起点 + 终点；下边按路线卡真实的高度留位置；放大有上限
   · RpGhost：碰 / 拖卡片后面的地图 → 路线卡变半透明；点卡片 → 马上变回来；手离开地图 2 秒后变回来
   ===================================================================== */
var RouteCam = {
  MAXZ: 15.5,                                             // 路线很短也最多放大到这一级（大约看得到 2–3 公里）
  GAP: 24,                                                // 卡片上面多留一点
  auto: false,                                            // 上一次是镜头自己对准的、之后没人动过地图 → 卡片高度变了可以再对一次
  pts() {
    const rt = (Nav.routes || [])[Nav.sel || 0], p = rt && rt.pts ? rt.pts.slice() : (Nav.pts || []).slice();
    if (Nav.dest) p.push(Nav.dest.ll);
    if (Nav.origin) p.push(Nav.origin.ll); else if (GPSS.fix) p.push([GPSS.fix.lat, GPSS.fix.lng]);
    return p;
  },
  /* 量地图上盖着的东西：返回一组或两组留白（两组 = 卡片上面 / 卡片右边，挑放得比较大的那组） */
  pads() {
    const m = $('mapEl').getBoundingClientRect();
    if (window.Peek && Peek.on) {                         // 主页左上角的小地图：右边、下边是淡出区，没有卡片盖着
      return [{ top: 50, left: 64, right: Math.round(m.width * 0.3), bottom: Math.round(m.height * 0.3) }];
    }
    const vis = el => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > m.top && r.top < m.bottom ? r : null; };
    const card = vis($('rp')), srch = vis(document.querySelector('#mapEl .mo-search')), ctl = vis(document.querySelector('#mapEl .mo-ctl'));
    const top = srch && srch.top - m.top < m.height * 0.3 ? Math.round(srch.top - m.top + Math.min(srch.height, m.height * 0.12)) + 16 : 60;
    const right = ctl && m.right - ctl.left < m.width * 0.3 ? Math.round(m.right - ctl.left) + 16 : 60;
    if (!card) return [{ top, left: 60, right, bottom: 60 }];
    const lim = (a, b, total) => Math.max(40, Math.min(b, total - a - 140));    // 卡片几乎盖满时：至少留 140 像素给路线
    const above = { top, left: 60, right, bottom: lim(top, Math.round(m.bottom - card.top) + this.GAP, m.height) };
    const free = m.right - card.right - right;                                  // 卡片右边还空着多宽
    if (free < m.width * 0.33) return [above];
    return [above, { top, left: Math.round(card.right - m.left) + this.GAP, right, bottom: 60 }];
  },
  fit() {
    const p = this.pts(); if (!p.length || !MapView) return;
    const P = this.pads(); let pad = P[0];
    if (P.length > 1 && MapView.engine === 'gl' && MapView.map && MapView.map.cameraForBounds) {       // 宽地图：卡片只占左边，路线放右边可能大很多
      let a = 90, b = -90, c = 180, d = -180; p.forEach(x => { a = Math.min(a, x[0]); b = Math.max(b, x[0]); c = Math.min(c, x[1]); d = Math.max(d, x[1]); });
      const zoom = pd => { try { const cam = MapView.map.cameraForBounds([[c, a], [d, b]], { padding: pd, maxZoom: this.MAXZ }); return cam ? cam.zoom : -1; } catch (e) { return -1; } };
      if (zoom(P[1]) > zoom(P[0]) + 0.3) pad = P[1];
    }
    try { RpGhost.solid(); } catch (e) {}
    MapView.follow(false);
    MapView.fit(p, pad, this.MAXZ);
    this.auto = true; this.pad = pad;
  }
};

var RpGhost = {
  WAIT: 2000, n: 0, dn: null, eat: 0, t: 0,
  card() { return $('rp'); },
  on() { return this.card().classList.contains('thru'); },
  thru() { clearTimeout(this.t); this.card().classList.add('thru'); },
  solid() { clearTimeout(this.t); this.card().classList.remove('thru'); },
  later() { clearTimeout(this.t); this.t = setTimeout(() => this.solid(), this.WAIT); },
  inCard(e) { const r = this.card().getBoundingClientRect(); return r.width > 0 && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; },
  down(e) {
    if (Nav.state !== 'preview') { if (this.on()) this.solid(); return; }
    if (e.target.closest && e.target.closest('.mo')) return;                    // 按在卡片、按钮上：不是碰地图
    RouteCam.auto = false;
    this.n++;
    // 半透明时卡片不挡手指（pointer-events:none），所以按在卡片那块也会来到这里：没拖动就当作「点卡片」
    if (this.n === 1) this.dn = { x: e.clientX, y: e.clientY, card: this.on() && this.inCard(e), moved: false };
    else if (this.dn) this.dn.moved = true;
    this.thru();
  },
  move(e) { const d = this.dn; if (d && !d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) d.moved = true; },
  up() {
    if (!this.n) return;
    this.n = Math.max(0, this.n - 1); if (this.n) return;
    const d = this.dn; this.dn = null;
    if (d && d.card && !d.moved) { this.eat = Date.now(); this.solid(); }        // 点在卡片上：马上变回来，这一下不算按按钮、也不算点地图
    else this.later();
  }
};
(function () {
  const css = document.createElement('style');
  css.textContent = '#rp{transition:opacity .28s ease}#rp.thru{opacity:.4;pointer-events:none}';
  document.head.appendChild(css);
  const map = $('mapEl');
  map.addEventListener('pointerdown', e => RpGhost.down(e), true);
  window.addEventListener('pointermove', e => RpGhost.move(e), true);
  window.addEventListener('pointerup', () => RpGhost.up(), true);
  window.addEventListener('pointercancel', () => RpGhost.up(), true);
  // 触屏拖久了有的系统会先来 pointercancel：手指还在动就别让卡片弹回来
  map.addEventListener('touchmove', () => { if (RpGhost.on()) clearTimeout(RpGhost.t); }, { capture: true, passive: true });
  map.addEventListener('touchend', e => { if (RpGhost.on() && !e.touches.length && !RpGhost.n) RpGhost.later(); }, { capture: true, passive: true });
  map.addEventListener('wheel', () => { RouteCam.auto = false; }, { capture: true, passive: true });
  map.addEventListener('click', e => { if (Date.now() - RpGhost.eat < 600) { RpGhost.eat = 0; e.stopPropagation(); e.preventDefault(); } }, true);
  // 卡片后来变高 / 变矮（照片载好、多了一条路线）：没人动过地图就再对准一次
  if (window.ResizeObserver) {
    let h = 0, t = 0;
    new ResizeObserver(() => {
      const r = $('rp').getBoundingClientRect(); if (Math.abs(r.height - h) < 6) return; h = r.height;
      clearTimeout(t); t = setTimeout(() => { if (Nav.state === 'preview' && RouteCam.auto && r.height > 0) RouteCam.fit(); }, 250);
    }).observe($('rp'));
  }
})();
