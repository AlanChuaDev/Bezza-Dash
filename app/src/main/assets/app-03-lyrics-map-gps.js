/* app.js 拆出来的第 3 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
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
    fit(pts, pad, mz) {                                         // pad：数字，或 { top, bottom, left, right }；mz：最多放大到几级
      if (!pts || !pts.length) return;
      size(); let a = 90, b = -90, c = 180, d = -180;
      pts.forEach(p => { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); });
      const pd = pad || 90, P = typeof pd === 'object' ? pd : { top: pd, bottom: pd, left: pd, right: pd };
      let z = Math.min(maxZ(), mz || 17);
      for (; z > minZ(); z -= 0.25) {
        const p0 = worldPx(b, c, z), p1 = worldPx(a, d, z);
        if (Math.abs(p1[0] - p0[0]) < st.w - P.left - P.right && Math.abs(p1[1] - p0[1]) < st.h - P.top - P.bottom) break;
      }
      const m0 = worldPx(b, c, z), m1 = worldPx(a, d, z);       // 留白不对称：中心往留白多的那边挪
      const ct = unproject((m0[0] + m1[0]) / 2 + (P.right - P.left) / 2, (m0[1] + m1[1]) / 2 + (P.bottom - P.top) / 2, z);
      st.follow = false; setView(ct[0], ct[1], z, 0); updateButtons();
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
      autoZoom: () => CFG.autoZoom !== false, followDrive: () => CFG.followDrive !== false, holdCamera: () => { try { return Nav.state === 'preview'; } catch (e) { return false; } }, fpsMode: () => (window.Heat && Heat.on) ? '30' : (CFG.mapFps || 'auto'),
      onFps: n => { if (CFG.showFps) { const e = $('fpsM'); if (!onFpsT || Date.now() - onFpsT > 500) { onFpsT = Date.now(); e.textContent = n + ' 帧/秒'; e.classList.toggle('low', n < 40); } } },
      onTracking: on => document.body.classList.toggle('tracking', on),
      markOk: (ll, key) => MarkNear.ok(ll, key),
      puck: () => CFG.carPuck || 'red', onPuckPress: el => PuckPick.open(el),
      ttKey: () => CFG.tomtomKey || '', base: () => window.TTUse ? TTUse.base() : (CFG.mapBase === 'tomtom' && CFG.tomtomKey) ? 'tomtom' : 'ofm', poiDense: () => CFG.poiDense || 'more',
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
function applyTraffic() { const on = !!CFG.traffic && !!CFG.tomtomKey && !(window.TTUse && !TTUse.tilesOk()); MapView.setTraffic(on, CFG.tomtomKey); $('trafBtn').classList.toggle('act', on); }   // 今天 TomTom 图块快用完就先不显示路况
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
