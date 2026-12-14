/* =====================================================================
   路线预览（点了目的地、还没按「开始导航」）
   · RouteCam：像 Google 地图 —— 选中的路线 + 起点 + 终点铺满整块地图，四周只留一点边；正北朝上、平视；放大有上限
     路线卡是半透明的（RpGhost），路线从卡片底下透出来没关系，所以不再为了躲卡片扣掉空间
     （以前扣掉卡片高度，车机上地图只有 570×430，剩下一条缝，14 公里的路线缩成半个雪兰莪）
   · RpGhost：碰 / 拖卡片后面的地图 → 路线卡变半透明；点卡片 → 马上变回来；手离开地图 2 秒后变回来
   ===================================================================== */
var RouteCam = {
  MAXZ: 15.5,                                             // 路线很短也最多放大到这一级（大约看得到 2–3 公里）
  EDGE: 0.08,                                             // 四周留的边：地图宽 / 高的 8%
  auto: false,                                            // 上一次是镜头自己对准的、之后没人动过地图 → 地图变大变小可以再对一次
  last: null,                                             // 上一次对准的是哪个目的地的哪条路线
  pts() {
    const rt = (Nav.routes || [])[Nav.sel || 0], p = rt && rt.pts ? rt.pts.slice() : (Nav.pts || []).slice();
    if (Nav.dest) p.push(Nav.dest.ll);
    if (Nav.origin) p.push(Nav.origin.ll); else if (GPSS.fix) p.push([GPSS.fix.lat, GPSS.fix.lng]);
    return p;
  },
  /* 四周留白（像素）：整块地图减一点边；只躲不透明、又真的盖在地图上的东西（右边按钮列、上面的搜索框和分类按钮） */
  pads() {
    const m = $('mapEl').getBoundingClientRect(), W = m.width, H = m.height, e = this.EDGE, vh = window.innerHeight / 100;
    const pin = Math.round(4.8 * vh) + 6, mk = Math.round(5 * vh) + 4;         // 终点图钉画在点的上面；车标最多伸出 5vh
    if (window.Peek && Peek.on) {                         // 主页左上角的小地图：右边、下边是淡出区（看得清的是左上 60% 左右）
      return { top: Math.max(Math.round(H * 0.1), pin), left: Math.round(W * 0.1), right: Math.round(W * 0.3), bottom: Math.round(H * 0.3) };
    }
    const vis = el => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > m.top && r.top < m.bottom ? r : null; };
    let top = Math.max(Math.round(H * e), pin, mk), right = Math.max(Math.round(W * e), mk);
    ['.mo-search', '.mo-cats', '.mo-back'].forEach(q => { const r = vis(document.querySelector('#mapEl ' + q)); if (r && r.bottom - m.top < H * 0.3) top = Math.max(top, Math.round(r.bottom - m.top) + mk); });
    const ctl = vis(document.querySelector('#mapEl .mo-ctl'));
    if (ctl && m.right - ctl.left < W * 0.25) right = Math.max(right, Math.round(m.right - ctl.left) + mk);
    return { top, left: Math.max(Math.round(W * e), mk), right, bottom: Math.max(Math.round(H * e), mk) };
  },
  /* 换另一条路线时：新路线已经整条在画面里、也没小得可怜 → 镜头不动（不乱跳） */
  stays(p, pad) {
    const map = MapView.map; if (MapView.engine !== 'gl' || !map) return false;
    const c = map.getContainer(), W = c.clientWidth, H = c.clientHeight; if (!W || !H) return false;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    p.forEach(q => { const s = map.project([q[1], q[0]]); x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y); });
    const bw = W - pad.left - pad.right, bh = H - pad.top - pad.bottom;
    const inside = x0 >= pad.left - 4 && x1 <= W - pad.right + 4 && y0 >= pad.top - 4 && y1 <= H - pad.bottom + 4;
    return inside && ((x1 - x0) > bw * 0.7 || (y1 - y0) > bh * 0.7);
  },
  fit() {
    const p = this.pts(); if (!p.length || !MapView) return;
    const pad = this.pads(), key = Nav.dest ? Nav.dest.ll.join() : '', sel = Nav.sel || 0;
    try { RpGhost.solid(); } catch (e) {}
    const swap = this.last && this.last.key === key && this.last.sel !== sel;
    this.last = { key, sel };
    if (swap && this.stays(p, pad)) return;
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
  // 取消路线预览（回到没导航）：镜头回到车上继续跟车，不留在整条路线的远景
  let navWas = document.body.dataset.nav || '';
  new MutationObserver(() => {
    const now = document.body.dataset.nav || '';
    if (navWas === 'preview' && now === '' && MapView && !MapView.state.follow) MapView.follow(true);
    navWas = now;
  }).observe(document.body, { attributes: true, attributeFilter: ['data-nav'] });
  // 地图变大变小（主页小地图 ↔ 展开、拉分隔线、换页面）：没人动过地图就再对准一次（卡片高低不用管了）
  if (window.ResizeObserver) {
    let w = 0, h = 0, t = 0;
    new ResizeObserver(() => {
      const r = map.getBoundingClientRect(); if (Math.abs(r.width - w) < 6 && Math.abs(r.height - h) < 6) return; w = r.width; h = r.height;
      clearTimeout(t); t = setTimeout(() => { if (Nav.state === 'preview' && RouteCam.auto && r.width > 20 && r.height > 20) { RouteCam.last = null; RouteCam.fit(); } }, 450);
    }).observe(map);
  }
})();
