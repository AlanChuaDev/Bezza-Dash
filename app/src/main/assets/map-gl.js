/* =====================================================================
   Bezza Dash 3D 地图引擎（MapLibre GL + OpenFreeMap 矢量地图）
   · 对外接口和旧地图（ClassicMap）一样：view / state / setMe / follow / setHeadingUp /
     toggleHeadingUp / setDest / setRoute / setTrail / fit / setPois / zoom / resize / redraw
   · 另外：setTilt(3D 视角) / setRoutes(多条路线) / setTraffic(路况)
   · 夜间：把白天的样式逐层改成深色（不是整张反色），文字清楚、颜色自然
   · 出问题（不支持 WebGL、样式下载失败）由 index.html 退回旧地图
   ===================================================================== */
(function () {
  'use strict';
  const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
  const ATTR = '© OpenFreeMap © OpenStreetMap 贡献者';

  /* ---------- 颜色工具：把白天样式变成夜间样式 ---------- */
  function parseColor(s) {
    if (typeof s !== 'string') return null;
    let m = s.trim().match(/^#([0-9a-f]{3,8})$/i);
    if (m) {
      let h = m[1]; if (h.length === 3 || h.length === 4) h = h.split('').map(c => c + c).join('');
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
    }
    m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
    if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : +m[4] };
    m = s.match(/^hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*(?:,\s*([\d.]+)\s*)?\)$/i);
    if (m) { const c = hsl2rgb(+m[1] / 360, +m[2] / 100, +m[3] / 100); c.a = m[4] == null ? 1 : +m[4]; return c; }
    return null;
  }
  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b); let h = 0, s = 0; const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6;
    }
    return [h, s, l];
  }
  function hsl2rgb(h, s, l) {
    if (!s) { const v = Math.round(l * 255); return { r: v, g: v, b: v }; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return { r: Math.round(f(h + 1 / 3) * 255), g: Math.round(f(h) * 255), b: Math.round(f(h - 1 / 3) * 255) };
  }
  function darken(s, kind) {
    const c = parseColor(s); if (!c) return s;
    let [h, sat, l] = rgb2hsl(c.r, c.g, c.b);
    if (kind === 'text') l = 0.62 + (1 - l) * 0.3;               // 深色文字 → 浅灰文字
    else if (kind === 'halo') l = 0.07;                         // 白色描边 → 深色描边
    else if (kind === 'line') l = 0.17 + l * 0.17;              // 道路：白天越白（越大的路）→ 夜里越亮，永远比地面亮，看得清
    else l = 0.06 + (1 - l) * 0.22;                              // 地面、建筑、水面：亮的 → 深色
    sat *= 0.55;
    const o = hsl2rgb(h, sat, Math.max(0, Math.min(1, l)));
    return 'rgba(' + o.r + ',' + o.g + ',' + o.b + ',' + (+c.a.toFixed(3)) + ')';
  }
  function mapColors(v, kind) {
    if (typeof v === 'string') return darken(v, kind);
    if (Array.isArray(v)) return v.map(x => mapColors(x, kind));
    if (v && typeof v === 'object' && Array.isArray(v.stops)) return Object.assign({}, v, { stops: v.stops.map(st => [st[0], mapColors(st[1], kind)]) });
    return v;
  }
  function nightStyle(day) {
    const s = JSON.parse(JSON.stringify(day));
    (s.layers || []).forEach(l => {
      const p = l.paint || {};
      for (const k of Object.keys(p)) {
        if (!/color$/.test(k)) continue;
        p[k] = mapColors(p[k], k === 'text-color' ? 'text' : k === 'text-halo-color' ? 'halo' : l.type === 'line' ? 'line' : 'fill');
      }
      if (/water/.test(l.id) && l.type === 'fill' && p['fill-color'] !== undefined) p['fill-color'] = '#0f1c29';   // 水面：深蓝，和地面分得开
    });
    return s;
  }

  /* ---------- 引擎 ---------- */
  window.makeGLMap = function (env) {
    const ml = window.maplibregl;
    if (!ml) return null;
    try {                                                     // 没有 WebGL 就用旧地图（MapLibre 4 已经没有 supported()）
      const c = document.createElement('canvas');
      if (!(c.getContext('webgl2') || c.getContext('webgl'))) return null;
    } catch (e) { return null; }
    const { mapEl, clamp, isDark, onButtons, onFail } = env;
    const holder = document.createElement('div'); holder.id = 'glmap'; holder.style.cssText = 'position:absolute;inset:0';
    mapEl.insertBefore(holder, mapEl.firstChild);

    const st = { follow: true, headingUp: true, me: null, meHdg: 0, hasFix: false, tilt: false, navTilt: false,
      routes: [], sel: 0, onSelect: null, trail: null, dest: null, traffic: { on: false, key: '' }, userMoved: 0 };
    let dayStyle = null, curDark = null, loaded = false, realPending = false;   // loaded = 真正的地图样式已载入（不算开头的空白底图）

    const map = new ml.Map({
      container: holder, style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': isDark() ? '#0b1118' : '#e8ecef' } }] },
      center: [101.6869, 3.139], zoom: 14, attributionControl: false, maxPitch: 62, fadeDuration: 120,
      renderWorldCopies: false, dragRotate: true, touchPitch: true, pitchWithRotate: true,
      localIdeographFontFamily: "'Noto Sans SC','Noto Sans CJK SC','PingFang SC',sans-serif"
    });
    map.touchZoomRotate.enableRotation();

    /* ----- 标记（我的位置 / 目的地 / 附近地点）----- */
    const meEl = document.createElement('div'); meEl.className = 'me-mk gl-me';
    meEl.innerHTML = '<div class="pulse"></div><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="9" fill="#2b86ff" stroke="#fff" stroke-width="3"/><path d="M20 3 L27 15 L20 12 L13 15 Z" fill="#fff" stroke="#2b86ff" stroke-width="1.2" stroke-linejoin="round"/></svg>';
    const meMk = new ml.Marker({ element: meEl, rotationAlignment: 'map', pitchAlignment: 'map' });
    const destEl = document.createElement('div'); destEl.className = 'dest-mk gl-dest';
    destEl.innerHTML = '<svg viewBox="0 0 36 48"><path d="M18 46 C18 46 3 28 3 17 a15 15 0 0 1 30 0 C33 28 18 46 18 46z" fill="#ff4d4f" stroke="#fff" stroke-width="2.5"/><circle cx="18" cy="17" r="5.5" fill="#fff"/></svg>';
    const destMk = new ml.Marker({ element: destEl });
    let poiMks = [];

    /* ----- 样式：白天直接用，夜间逐层改深色 ----- */
    const CACHE_KEY = 'bezzaDash.v4.glStyle';
    async function loadDay() {
      if (dayStyle) return dayStyle;
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
        const r = await fetch(STYLE_URL, { signal: ctl.signal }); clearTimeout(to);
        if (!r.ok) throw Object.assign(new Error('style HTTP ' + r.status), { net: true });
        dayStyle = await r.json();
        if (!dayStyle || !Array.isArray(dayStyle.layers)) throw new Error('style 格式不对');
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(dayStyle)); } catch (e) {}
        return dayStyle;
      } catch (e) {
        // 没网（车上热点还没连上）：用上次存下的样式先把地图开起来，地图图块等有网自己会载入
        try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); if (c && c.layers) { dayStyle = c; return c; } } catch (_) {}
        if (e.name === 'AbortError' || e instanceof TypeError) e.net = true;
        throw e;
      }
    }
    async function applyTheme(force) {
      const dark = !!isDark();
      if (!force && dark === curDark && loaded) return;
      curDark = dark;
      try {
        const d = await loadDay();
        realPending = true;
        map.setStyle(dark ? nightStyle(d) : d, { diff: false });
      } catch (e) {
        if (loaded) return;
        if (e.net) { clearTimeout(applyTheme.retry); applyTheme.retry = setTimeout(() => applyTheme(true), 8000); }   // 没网：8 秒后再试，不换引擎
        else if (onFail) onFail(e);                                                                           // 样式坏了：退回旧地图
      }
    }
    window.addEventListener('online', () => { if (!loaded) applyTheme(true); });

    /* ----- 每次换样式后，把我们自己的图层（路线、轨迹、路况、3D 建筑）加回去 ----- */
    const empty = { type: 'FeatureCollection', features: [] };
    function firstSymbol() { const l = (map.getStyle().layers || []).find(x => x.type === 'symbol'); return l && l.id; }
    function addOverlays() {
      const before = firstSymbol();
      const src = (map.getStyle().sources || {}).openmaptiles ? 'openmaptiles' : null;
      if (src && !map.getLayer('bz-3d')) {
        map.addLayer({ id: 'bz-3d', type: 'fill-extrusion', source: src, 'source-layer': 'building', minzoom: 15,
          paint: { 'fill-extrusion-color': curDark ? '#272d35' : '#d6dbe2', 'fill-extrusion-opacity': 0.75,
            'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0] } }, before);
      }
      if (!map.getSource('bz-route')) map.addSource('bz-route', { type: 'geojson', data: empty });
      if (!map.getSource('bz-trail')) map.addSource('bz-trail', { type: 'geojson', data: empty });
      if (!map.getLayer('bz-trail')) map.addLayer({ id: 'bz-trail', type: 'line', source: 'bz-trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffb020', 'line-width': 4, 'line-opacity': 0.9 } });
      if (!map.getLayer('bz-alt')) map.addLayer({ id: 'bz-alt', type: 'line', source: 'bz-route', filter: ['==', ['get', 'sel'], false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': curDark ? '#6d7a8a' : '#8f9bab', 'line-width': 7, 'line-opacity': 0.85 } });
      if (!map.getLayer('bz-case')) map.addLayer({ id: 'bz-case', type: 'line', source: 'bz-route', filter: ['==', ['get', 'sel'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': 'rgba(0,0,0,.45)', 'line-width': 11 } });
      if (!map.getLayer('bz-line')) map.addLayer({ id: 'bz-line', type: 'line', source: 'bz-route', filter: ['==', ['get', 'sel'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#3b9bff', 'line-width': 7 } });
      pushRoute(); pushTrail(); applyTraffic();
    }
    map.on('style.load', () => { if (realPending) loaded = true; addOverlays(); });
    map.on('click', 'bz-alt', e => { const f = e.features && e.features[0]; if (f && st.onSelect) st.onSelect(f.properties.idx); });
    map.on('mouseenter', 'bz-alt', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('error', e => { if (!loaded && onFail && e && e.error && /style/i.test(String(e.error.message))) onFail(e.error); });

    const line = pts => ({ type: 'LineString', coordinates: (pts || []).map(p => [p[1], p[0]]) });
    function pushRoute() {
      const s = map.getSource && map.getSource('bz-route'); if (!s) return;
      s.setData({ type: 'FeatureCollection', features: st.routes.map((r, i) => ({ type: 'Feature', properties: { sel: i === st.sel, idx: i }, geometry: line(r) }))
        .sort((a, b) => (a.properties.sel ? 1 : 0) - (b.properties.sel ? 1 : 0)) });
    }
    function pushTrail() { const s = map.getSource && map.getSource('bz-trail'); if (s) s.setData(st.trail ? { type: 'Feature', properties: {}, geometry: line(st.trail) } : empty); }

    /* ----- 路况（TomTom 路况图块，叠在文字下面）----- */
    let trafficTimer = null;
    // 省额度：512 像素大图块（一块顶四块）、15 级以上放大旧图块不再下载、5 分钟刷新一次
    function trafficUrl() { return 'https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?key=' + encodeURIComponent(st.traffic.key) + '&tileSize=512&t=' + Math.floor(Date.now() / 300000); }
    function applyTraffic() {
      if (!map.isStyleLoaded || !map.getStyle()) return;
      const want = st.traffic.on && st.traffic.key;
      if (!want) { if (map.getLayer('bz-traffic')) map.removeLayer('bz-traffic'); if (map.getSource('bz-traffic')) map.removeSource('bz-traffic'); return; }
      if (!map.getSource('bz-traffic')) map.addSource('bz-traffic', { type: 'raster', tiles: [trafficUrl()], tileSize: 512, minzoom: 11, maxzoom: 15 });   // 11 级以下看全城时不显示路况（没意义又费额度）
      if (!map.getLayer('bz-traffic')) map.addLayer({ id: 'bz-traffic', type: 'raster', source: 'bz-traffic', paint: { 'raster-opacity': 0.9, 'raster-fade-duration': 0 } }, map.getLayer('bz-alt') ? 'bz-alt' : firstSymbol());
    }
    function refreshTraffic() {
      if (!holder.offsetParent) return;                         // 地图没显示（在车辆页、地图收起）就不刷新
      const s = map.getSource && map.getSource('bz-traffic'); if (s && s.setTiles) s.setTiles([trafficUrl()]);
    }

    /* ----- 手动拖、缩放、旋转 → 不再跟随 ----- */
    // 手指缩放：继续跟着车，只改远近；拖动、旋转、倾斜：暂停跟随（导航中 8 秒没碰就自动回来）
    const userMoved = e => { if (!e || !e.originalEvent) return; if (st.follow) { st.follow = false; onButtons(st); } st.userMoved = Date.now(); };
    ['dragstart', 'rotatestart', 'pitchstart'].forEach(ev => map.on(ev, userMoved));
    map.on('zoomstart', e => { if (e && e.originalEvent) st.userMoved = Date.now(); });
    map.on('zoom', e => { if (e && e.originalEvent) st.zoomWant = map.getZoom(); });                // 手指缩放后，跟随时保持你选的远近

    function camera(ll, hdg, extra) {
      const pitch = (st.tilt || st.navTilt) ? 55 : 0;
      const h = holder.clientHeight || 600;
      const opts = { center: [ll[1], ll[0]], pitch, bearing: st.headingUp ? (hdg != null && isFinite(hdg) ? hdg : map.getBearing()) : 0,
        padding: pitch ? { top: h * 0.42, bottom: 0, left: 0, right: 0 } : { top: 0, bottom: 0, left: 0, right: 0 } };
      // 记住想要的缩放：后面每秒一次的跟随镜头也带上它，不会把「放大到 17 级」的动画打断
      if (extra && extra.zoom != null) st.zoomWant = extra.zoom;
      if (st.zoomWant != null) opts.zoom = st.zoomWant;
      map.easeTo(Object.assign(opts, extra || {}, { zoom: opts.zoom, duration: (extra && extra.duration) || 900, easing: t => t }));
    }

    const api = {
      engine: 'gl', state: st, map,
      get view() { const c = map.getCenter(); return { lat: c.lat, lng: c.lng, z: map.getZoom(), rot: map.getBearing() }; },
      resize() { map.resize(); },
      redraw() { applyTheme(true); },
      theme() { applyTheme(false); },
      zoom(d) { const z = clamp((st.zoomWant != null ? st.zoomWant : map.getZoom()) + d, 3, 19); st.zoomWant = z; map.easeTo({ zoom: z, duration: 250 }); },
      setMe(ll, hdg, speedKmh) {
        st.me = ll; st.hasFix = true;
        if (hdg != null && isFinite(hdg) && (speedKmh == null || speedKmh > 4)) st.meHdg = hdg;
        meMk.setLngLat([ll[1], ll[0]]).setRotation(st.meHdg); if (!meMk._map) meMk.addTo(map);
        if (!st.follow && st.navTilt && Date.now() - st.userMoved > 8000) { st.follow = true; onButtons(st); }   // 导航中：8 秒没碰地图就回到跟随
        if (st.follow && Date.now() - st.userMoved > 1500) camera(ll, st.meHdg);                                    // 手指刚动过地图时先别抢镜头
      },
      follow(on) {
        st.follow = on;
        if (on && st.me) { st.userMoved = 0; camera(st.me, st.meHdg, st.zoomWant == null && map.getZoom() < 15.5 ? { zoom: 16.5, duration: 600 } : null); }
        onButtons(st);
      },
      setHeadingUp(on) { st.headingUp = on; if (!on) map.easeTo({ bearing: 0, duration: 400 }); else if (st.follow && st.me) camera(st.me, st.meHdg); onButtons(st); },
      toggleHeadingUp() { api.setHeadingUp(!st.headingUp); return st.headingUp; },
      /* 3D 视角：手动开关（st.tilt）+ 导航时自动（st.navTilt） */
      setTilt(on) { st.tilt = !!on; if (st.follow && st.me) camera(st.me, st.meHdg); else map.easeTo({ pitch: on ? 55 : 0, duration: 400 }); onButtons(st); },
      setNavTilt(on) { st.navTilt = !!on; if (on) { st.follow = true; st.userMoved = 0; onButtons(st); } if (st.me) camera(st.me, st.meHdg, on ? { zoom: 17, duration: 800 } : null); },   // 开始导航：一次放大到 17 级并跟着车
      setDest(ll) { st.dest = ll; if (ll) destMk.setLngLat([ll[1], ll[0]]).addTo(map); else destMk.remove(); },
      setRoute(pts) { st.routes = pts ? [pts] : []; st.sel = 0; pushRoute(); },
      setRoutes(list, sel, onSelect) { st.routes = list || []; st.sel = sel || 0; st.onSelect = onSelect || null; pushRoute(); },
      setTrail(pts) { st.trail = pts; pushTrail(); },
      fit(pts, pad) {
        if (!pts || !pts.length) return;
        const b = new ml.LngLatBounds(); pts.forEach(p => b.extend([p[1], p[0]]));
        st.follow = false; st.zoomWant = null; onButtons(st);
        const p = pad || 90;
        if (b.getNorthEast().lng === b.getSouthWest().lng && b.getNorthEast().lat === b.getSouthWest().lat) map.easeTo({ center: b.getCenter(), zoom: 17, bearing: 0, pitch: 0, padding: 0, duration: 500 });
        else map.fitBounds(b, { padding: { top: p, bottom: p, left: p, right: p }, maxZoom: 17, bearing: 0, pitch: 0, duration: 600 });
      },
      setPois(list, icon, onTap) {
        poiMks.forEach(m => m.remove()); poiMks = [];
        (list || []).forEach((p, i) => {
          const el = document.createElement('div'); el.className = 'poi-mk gl-poi';
          el.innerHTML = '<button aria-label=""><svg viewBox="0 0 24 24">' + (icon || '') + '</svg></button>';
          el.firstChild.setAttribute('aria-label', p.label || '');
          el.firstChild.addEventListener('click', ev => { ev.stopPropagation(); if (onTap) onTap(i); });
          poiMks.push(new ml.Marker({ element: el }).setLngLat([p.ll[1], p.ll[0]]).addTo(map));
        });
      },
      setTraffic(on, key) {
        st.traffic = { on: !!on, key: key || '' }; applyTraffic();
        clearInterval(trafficTimer); if (on && key) trafficTimer = setInterval(refreshTraffic, 300000);   // 5 分钟刷新一次
      },
      attr: ATTR
    };
    applyTheme(true);
    return api;
  };
  window.__bzNightStyle = nightStyle;      // 给测试用
})();
