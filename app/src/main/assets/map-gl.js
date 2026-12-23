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
  /* ---------- 特斯拉风配色：按图层的种类直接上色（白天、夜间各一套），隐藏商店类小图标文字，画面干净 ---------- */
  const TESLA = {
    night: { bg: '#1b1d21', land: '#1e2125', park: '#1d2521', water: '#172331', building: '#25282d', minor: '#3b3f46', major: '#51565e', motorway: '#666b74', casing: '#141619', rail: '#2b2e33', boundary: '#3a3e45', text: '#9ca3ab', halo: '#15171a' },
    day: { bg: '#e8eaed', land: '#e3e6e9', park: '#d5e5cf', water: '#b4cde4', building: '#d9dce1', minor: '#ffffff', major: '#ffffff', motorway: '#fbfbfb', casing: '#c9ced5', rail: '#c3c7cd', boundary: '#b9bec6', text: '#5c636d', halo: '#ffffff' }
  };
  function teslaStyle(day, dark) {
    const P = dark ? TESLA.night : TESLA.day, s = JSON.parse(JSON.stringify(day));
    (s.layers || []).forEach(l => {
      const id = l.id.toLowerCase(), p = l.paint = l.paint || {};
      if (l.type === 'background') { p['background-color'] = P.bg; return; }
      if (l.type === 'symbol') {
        if (/poi|aeroway|housenum|transit|rail.*label/.test(id)) { (l.layout = l.layout || {}).visibility = 'none'; return; }   // 少文字：不显示商店、门牌
        if (/shield/.test(id)) {                                // 高速号码牌（E33、1…）：柔和黄底深色字，晚上更暗，不刺眼
          const L = l.layout = l.layout || {};
          L['icon-image'] = dark ? 'bz-shield-n' : 'bz-shield-d';
          L['icon-text-fit'] = 'both'; L['icon-text-fit-padding'] = [2, 4, 2, 4];
          p['text-color'] = dark ? '#1d1708' : '#3a2e0c'; p['text-halo-width'] = 0;
          return;
        }
        p['text-color'] = P.text; p['text-halo-color'] = P.halo; p['text-halo-width'] = 1.4; return;
      }
      if (l.type === 'fill') {
        p['fill-color'] = /water|ocean|lake|river/.test(id) ? P.water : /park|wood|grass|forest|cemetery|golf|pitch|green|scrub/.test(id) ? P.park
          : /building/.test(id) ? P.building : /ice|glacier/.test(id) ? P.land : P.land;
        if (/building/.test(id)) p['fill-opacity'] = dark ? 0.9 : 0.8;
        return;
      }
      if (l.type === 'line') {
        let c = P.minor;
        if (/water|river|stream|canal/.test(id)) c = P.water;
        else if (/rail|transit|subway/.test(id)) c = P.rail;
        else if (/boundary|admin/.test(id)) c = P.boundary;
        else if (/casing|outline/.test(id)) c = P.casing;
        else if (/motorway|trunk/.test(id)) c = P.motorway;
        else if (/major|primary|secondary|tertiary/.test(id)) c = P.major;
        p['line-color'] = c; return;
      }
      for (const k of Object.keys(p)) if (/color$/.test(k)) p[k] = dark ? mapColors(p[k], 'fill') : p[k];
    });
    return s;
  }

  /* ---------- 车标（我的位置）：6 种样式，长按车标换；默认红色箭头 ---------- */
  const PUCKS = [
    { id: 'red', name: '红色箭头', sub: '特斯拉风格，立体红箭头', tall: false,
      svg: '<svg viewBox="0 0 64 64"><defs><linearGradient id="$rL" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff5a5f"/><stop offset="1" stop-color="#e8262d"/></linearGradient><linearGradient id="$rR" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c41820"/><stop offset="1" stop-color="#9e0f16"/></linearGradient></defs><ellipse cx="32" cy="40" rx="20" ry="9" fill="rgba(0,0,0,.28)"/><path d="M32 4 L56 56 L32 44 L8 56 Z" fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><path d="M32 4 L32 44 L8 56 Z" fill="url(#$rL)"/><path d="M32 4 L56 56 L32 44 Z" fill="url(#$rR)"/></svg>' },
    { id: 'blue', name: '蓝色圆点', sub: '圆点 + 白箭头，大家最熟悉', tall: false,
      svg: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="29" fill="rgba(62,139,255,.18)"/><circle cx="32" cy="32" r="19" fill="#2f7bff" stroke="#fff" stroke-width="4"/><path d="M32 19 L42 42 L32 37 L22 42 Z" fill="#fff" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>' },
    { id: 'neon', name: '霓虹箭头', sub: '青紫色发光，跟你主页同色系，夜间最好看', tall: false,
      svg: '<svg viewBox="0 0 64 64"><defs><linearGradient id="$nG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7df9ff"/><stop offset="1" stop-color="#8a2be2"/></linearGradient><filter id="$nF" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><path d="M32 6 L54 54 L32 43 L10 54 Z" fill="rgba(10,14,40,.85)" stroke="url(#$nG)" stroke-width="3.5" stroke-linejoin="round" filter="url(#$nF)"/><path d="M32 18 L44 45 L32 39 L20 45 Z" fill="url(#$nG)" opacity=".9"/></svg>' },
    { id: 'white', name: '白色简约', sub: '白箭头黑边，白天看得最清楚', tall: false,
      svg: '<svg viewBox="0 0 64 64"><ellipse cx="32" cy="40" rx="19" ry="8" fill="rgba(0,0,0,.25)"/><path d="M32 5 L55 55 L32 43 L9 55 Z" fill="#fff" stroke="#1b2330" stroke-width="3.5" stroke-linejoin="round"/><path d="M32 5 L55 55 L32 43 Z" fill="#dfe5ee"/></svg>' },
    { id: 'gold', name: '金色战机', sub: '尖头双翼，比较有个性', tall: false,
      svg: '<svg viewBox="0 0 64 64"><defs><linearGradient id="$gG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#e09b16"/></linearGradient></defs><ellipse cx="32" cy="42" rx="22" ry="8" fill="rgba(0,0,0,.28)"/><path d="M32 3 L38 30 L58 46 L58 52 L37 46 L35 58 L32 55 L29 58 L27 46 L6 52 L6 46 L26 30 Z" fill="url(#$gG)" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/><path d="M32 3 L32 55 L29 58 L27 46 L6 52 L6 46 L26 30 Z" fill="rgba(255,255,255,.25)"/></svg>' },
    { id: 'car', name: 'Bezza 车', sub: '你现在用的车，加了光影和车灯', tall: true,
      svg: '<svg viewBox="0 0 40 72"><defs><linearGradient id="$cB" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5a3a31"/><stop offset=".5" stop-color="#8b6155"/><stop offset="1" stop-color="#5a3a31"/></linearGradient></defs><ellipse cx="20" cy="38" rx="18" ry="33" fill="rgba(0,0,0,.3)"/><path d="M20 3 C31 3 34 9 34.5 18 L35 54 C35 64 30 69 20 69 C10 69 5 64 5 54 L5.5 18 C6 9 9 3 20 3 Z" fill="url(#$cB)" stroke="#fff" stroke-width="1.8"/><path d="M9 22 Q20 16 31 22 L29.5 30 Q20 27 10.5 30 Z" fill="#14202c"/><path d="M11 23 Q16 20.5 20 20.5 L19 23 Z" fill="rgba(255,255,255,.35)"/><path d="M11 33 Q20 31 29 33 L29 47 Q20 49 11 47 Z" fill="#9a6f62"/><path d="M10.5 51 Q20 54 29.5 51 L30.5 57 Q20 61 9.5 57 Z" fill="#14202c"/><path d="M8 8 Q11 5 15 5 L14 8 Z M32 8 Q29 5 25 5 L26 8 Z" fill="#fff6d8"/><path d="M8 66 L13 67 L13 68.5 L8.5 67.5 Z M32 66 L27 67 L27 68.5 L31.5 67.5 Z" fill="#ff3b3b"/></svg>' }
  ];
  let puckSeq = 0;
  function puckSvg(id, cls) {                                  // 每次生成独立的渐变 id，避免同一页面里互相干扰
    const p = PUCKS.find(x => x.id === id) || PUCKS[0], u = 'pk' + (++puckSeq) + '_';
    return p.svg.replace('<svg ', '<svg class="' + (cls || '') + '" ').replace(/\$/g, u);
  }
  window.BZ_PUCKS = { list: PUCKS, svg: puckSvg };

  window.makeGLMap = function (env) {
    const ml = window.maplibregl;
    if (!ml) return null;
    try {                                                     // 没有 WebGL 就用旧地图（MapLibre 4 已经没有 supported()）
      const c = document.createElement('canvas');
      if (!(c.getContext('webgl2') || c.getContext('webgl'))) return null;
    } catch (e) { return null; }
    const { mapEl, clamp, isDark, onButtons, onFail } = env;
    env.autoZoom = env.autoZoom || (() => true); env.followDrive = env.followDrive || (() => true); env.holdCamera = env.holdCamera || (() => false); env.fpsMode = env.fpsMode || (() => 'auto');
    const holder = document.createElement('div'); holder.id = 'glmap'; holder.style.cssText = 'position:absolute;inset:0';
    mapEl.insertBefore(holder, mapEl.firstChild);

    const st = { follow: true, headingUp: true, me: null, meHdg: 0, hasFix: false, tilt: false, navTilt: false,
      routes: [], sel: 0, onSelect: null, trail: null, dest: null, traffic: { on: false, key: '' }, userMoved: 0 };
    st.base = env.base ? env.base() : 'ofm'; st.poiDense = env.poiDense ? env.poiDense() : 'more';
    let dayStyle = null, curDark = null, loaded = false, realPending = false;   // loaded = 真正的地图样式已载入（不算开头的空白底图）

    const map = new ml.Map({
      container: holder, style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': isDark() ? '#0b1118' : '#e8ecef' } }] },
      center: [101.6869, 3.139], zoom: 14, attributionControl: false, maxPitch: 62, fadeDuration: 120,
      maxTileCacheSize: 160,                                   // 内存里最多留 160 块图块，开很久也不会越吃越多（离线缓存在平板存储里，不占内存）
      renderWorldCopies: false, dragRotate: true, touchPitch: true, pitchWithRotate: true,
      localIdeographFontFamily: "'Noto Sans SC','Noto Sans CJK SC','PingFang SC',sans-serif",
      // TomTom 地图：样式里的图块、字体、图示网址都要带密钥
      transformRequest: url => {
        if (window.TTUse && /^https:\/\/api\.tomtom\.com\//.test(url)) try { TTUse.count('tile'); } catch (e) {}   // 数一下今天用了多少 TomTom 图块（见 tt-usage.js）
        return (/^https:\/\/api\.tomtom\.com\//.test(url) && !/[?&]key=/.test(url) && env.ttKey && env.ttKey()) ? { url: url + (url.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(env.ttKey()) } : { url };
      }
    });
    map.touchZoomRotate.enableRotation();
    map.on('zoomend', () => refilterSoon());

    /* ----- 标记（我的位置 / 目的地 / 附近地点）----- */
    const meEl = document.createElement('div'); meEl.className = 'me-mk gl-me';
    function paintPuck(id) {
      const p = PUCKS.find(x => x.id === id) || PUCKS[0];
      meEl.innerHTML = puckSvg(p.id, p.tall ? 'gl-car' : 'gl-car gl-arrow'); meEl.dataset.puck = p.id;
    }
    paintPuck(env.puck ? env.puck() : 'red');
    { // 长按车标 0.6 秒 → 换样式（手指移动超过 12px 就当成拖地图，不算）
      let t = null, x0 = 0, y0 = 0;
      const stop = () => { clearTimeout(t); t = null; };
      meEl.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; stop();
        t = setTimeout(() => { t = null; if (navigator.vibrate) try { navigator.vibrate(20); } catch (_) {} if (env.onPuckPress) env.onPuckPress(meEl); }, 600); });
      meEl.addEventListener('pointermove', e => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 12) stop(); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(k => meEl.addEventListener(k, stop));
      meEl.addEventListener('contextmenu', e => e.preventDefault());
    }
    const meMk = new ml.Marker({ element: meEl, rotationAlignment: 'map', pitchAlignment: 'map' });
    const destEl = document.createElement('div'); destEl.className = 'dest-mk gl-dest';
    destEl.innerHTML = '<svg viewBox="0 0 36 48"><path d="M18 46 C18 46 3 28 3 17 a15 15 0 0 1 30 0 C33 28 18 46 18 46z" fill="#ff4d4f" stroke="#fff" stroke-width="2.5"/><circle cx="18" cy="17" r="5.5" fill="#fff"/></svg>';
    const destMk = new ml.Marker({ element: destEl });
    let fuelMks = [], poiMks = [], stopMks = [], incMks = [];
    const markSets = {};
    /* 地图上的小标记（油站、路况事件、收费站、自己记录的路况）：要放大才显示，而且只显示附近的
       （不导航：离车 3 公里内；导航中：路线两边 1 公里内，由 env.markOk 判断）。搜索结果、停的车不受影响
       · 不显示的直接从地图拿掉（不是藏起来）：地图每动一帧都要重摆每个标记，标记少了拖动、跟车才顺
       · 几级才出现：导航中的路况事件 13 级（开车要知道）；其他 15 级（看得到几条街的程度） */
    const MARK_MINZ = 15, MARK_MINZ_NAV = 13, MARK_MINZ_WZ = 11;          // Waze 警察 / 车祸、测速相机不多，看全程路线时也要看得到
    let mfT = 0;
    function markList() { const out = fuelMks.map(m => [m, MARK_MINZ]).concat(incMks.map(m => [m, st.navTilt ? MARK_MINZ_NAV : MARK_MINZ])); for (const k in markSets) if (k !== 'car') markSets[k].forEach(m => { m._bzKey = k; out.push([m, k === 'wz' || k === 'cam' ? MARK_MINZ_WZ : MARK_MINZ]); }); return out; }
    function refilter() {
      mfT = 0;
      const z = map.getZoom();
      for (const [m, minz] of markList()) {
        let show = z >= minz;
        if (show && env.markOk) { const ll = m.getLngLat(); try { show = env.markOk([ll.lat, ll.lng], m._bzKey); } catch (e) {} }
        if (show && !m._bzOn) { m._bzOn = true; m.addTo(map); }
        else if (!show && m._bzOn) { m._bzOn = false; m.remove(); }
      }
    }
    function refilterSoon() { if (!mfT) mfT = setTimeout(refilter, 60); }
    function dropMks(arr) { arr.forEach(m => { m._bzOn = false; m.remove(); }); }
    setInterval(refilter, 4000);                                        // 车在动：附近的范围跟着变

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
    /* TomTom 地图样式（用自己的 TomTom 密钥）：店铺资料比 OpenStreetMap 齐全；试几个官方样式网址，拿不到就退回 OpenFreeMap */
    const ttCache = {};
    async function loadTomTom(dark) {
      const k = env.ttKey && env.ttKey(); if (!k) throw new Error('没有 TomTom 密钥');
      if (ttCache[dark]) return ttCache[dark];
      const key = encodeURIComponent(k), L = dark ? 'dark' : 'light';
      const urls = [
        'https://api.tomtom.com/maps/orbis/assets/styles/0.*/style.json?apiVersion=1&key=' + key + '&map=basic_street-' + L + '&poi=poi_' + L,
        'https://api.tomtom.com/style/1/style/*?map=2/basic_street-' + L + '&poi=2/poi_' + L + '&key=' + key,
        'https://api.tomtom.com/style/1/style/*?map=basic_' + (dark ? 'night' : 'main') + '&poi=poi_main&key=' + key
      ];
      for (const u of urls) {
        try {
          const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 10000);
          if (window.TTUse) TTUse.count('tile');
          const r = await fetch(u, { signal: ctl.signal }); clearTimeout(to);
          if (!r.ok) continue;
          const j = await r.json();
          if (j && Array.isArray(j.layers) && j.sources) { ttCache[dark] = j; return j; }
        } catch (e) {}
      }
      throw new Error('TomTom 地图样式拿不到');
    }
    async function applyTheme(force) {
      const dark = !!isDark();
      if (!force && dark === curDark && loaded && st.baseApplied === st.base) return;
      curDark = dark;
      try {
        if (st.base === 'tomtom') {
          try { const t = await loadTomTom(dark); realPending = true; st.baseApplied = 'tomtom'; map.setStyle(t, { diff: false }); return; }
          catch (e) { st.base = 'ofm'; if (env.onBaseFail) env.onBaseFail(e.message); }        // 拿不到：退回 OpenFreeMap，跟你说一声
        }
        const d = await loadDay();
        realPending = true; st.baseApplied = 'ofm';
        map.setStyle(teslaStyle(d, dark), { diff: false });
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
    /* ---------- 店铺分类小图示：画在 canvas 上（彩色圆底 + 白色线条图） ---------- */
    const POI_CAT = [
      ['food', '#e8894a', ['restaurant', 'fast_food', 'food_court', 'bar', 'beer', 'pub', 'ice_cream', 'bakery'], 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2-3 5s1 4 3 4v9'],
      ['cafe', '#b07a4f', ['cafe'], 'M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16'],
      ['shop', '#5b8def', ['shop', 'grocery', 'clothing_store', 'convenience', 'supermarket', 'mall', 'department_store', 'hardware', 'furniture', 'electronics', 'mobile_phone', 'jewelry', 'optician', 'florist', 'books', 'gift', 'shoes', 'car', 'car_repair', 'bicycle', 'laundry', 'hairdresser', 'beauty'], 'M3 4h2l2.4 11h11l2-8H6.2M9 19h.01M17 19h.01'],
      ['fuel', '#e5484d', ['fuel', 'charging_station'], 'M4 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15M3 20h12M6 8h6M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3'],
      ['health', '#d6497c', ['hospital', 'doctors', 'pharmacy', 'dentist', 'clinic', 'veterinary'], 'M12 6v12M6 12h12'],
      ['hotel', '#9b6be0', ['lodging', 'hotel', 'motel', 'hostel', 'guest_house'], 'M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6M7 11h.01'],
      ['bank', '#3fa37a', ['bank', 'atm', 'money_transfer'], 'M4 10h16M5 10v8M19 10v8M9 10v8M15 10v8M3 20h18M12 4l8 4H4z'],
      ['school', '#b38b3e', ['school', 'college', 'university', 'library', 'kindergarten'], 'M3 9l9-5 9 5-9 5zM7 11v5c3 2 7 2 10 0v-5'],
      ['worship', '#8a8f98', ['place_of_worship'], 'M12 3v6M9 6h6M6 21V12l6-3 6 3v9'],
      ['parking', '#4a90c8', ['parking'], 'M9 17V7h4a3 3 0 0 1 0 6H9'],
      ['park', '#4f9d5d', ['park', 'garden', 'playground', 'sports_centre', 'stadium', 'swimming_pool', 'pitch'], 'M12 3l5 8H7zM12 11v10M8 16l4-4 4 4'],
      ['other', '#7d8691', [], 'M12 12h.01']
    ];
    function ensurePoiIcons() {
      const S = 48;
      POI_CAT.forEach(([k, col, , d]) => {
        const id = 'bz-pi-' + k; if (map.hasImage(id)) return;
        const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
        g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); g.fillStyle = col; g.fill(); g.lineWidth = 2.5; g.strokeStyle = curDark ? '#16181c' : '#ffffff'; g.stroke();
        g.save(); g.translate(S / 2 - 14.4, S / 2 - 14.4); g.scale(1.2, 1.2); g.strokeStyle = '#fff'; g.lineWidth = 2.2; g.lineCap = 'round'; g.lineJoin = 'round';
        try { g.stroke(new Path2D(d)); } catch (e) {} g.restore();
        map.addImage(id, g.getImageData(0, 0, S, S), { pixelRatio: 2 });
      });
    }
    function poiIcon() {
      const m = ['match', ['get', 'class']];
      POI_CAT.forEach(([k, , cls]) => { if (cls.length) { m.push(cls, 'bz-pi-' + k); } });
      m.push('bz-pi-other'); return m;
    }
    /* 显示多少：越放大越多；开车（st.poiDrive）时只留油站、停车场、餐厅、咖啡、医院 */
    function poiFilter() {
      const r = ['to-number', ['get', 'rank'], 99], named = ['has', 'name'];
      const dense = st.saver ? 'less' : (st.poiDense || 'more');   // 过热省电（st.saver）时一律「少」
      // [15 级, 16 级, 17 级, 18 级以上] 各显示到第几名（rank 越小越有名）：大地方先出来，小众的店要放到很大才出现
      const lim = dense === 'less' ? [3, 6, 12, 25] : dense === 'mid' ? [5, 10, 20, 45] : [6, 14, 30, 999];
      const byZoom = ['step', ['zoom'], ['<=', r, lim[0]], 16, ['<=', r, lim[1]], 17, ['<=', r, lim[2]], 18, ['<=', r, lim[3]]];
      const f = ['all', named, byZoom];
      if (st.poiDrive) f.push(['match', ['get', 'class'], ['fuel', 'charging_station', 'parking', 'restaurant', 'fast_food', 'cafe', 'hospital', 'pharmacy', 'toilets'], true, false]);
      return f;
    }
    /* TomTom 底图自带的店铺图层：一样要放大才出现；开车时（st.poiDrive）只留油站、停车场、医院这类 */
    const TT_BIG = /fuel|petrol|gas|parking|hospital|mall|shopping|airport|universit|college|school|stadium|station|toll|rest.?area|government|police|hotel/i;
    const ttOrig = new Map();                                 // 每层原本的最小缩放 / 显示（样式重新载入时清掉）
    function ttPoiLayers() { return (map.getStyle().layers || []).filter(l => l.type === 'symbol' && /poi/i.test((l['source-layer'] || '') + ' ' + l.id) && !/^bz-/.test(l.id)); }
    function applyTtPoi() {
      if (st.base !== 'tomtom' || !map.getStyle) return;
      const dense = st.saver ? 'less' : (st.poiDense || 'more'), bigZ = dense === 'less' ? 16 : 15, smallZ = dense === 'less' ? 18.5 : dense === 'mid' ? 18 : 17.5;
      for (const l of ttPoiLayers()) {
        if (!ttOrig.has(l.id)) ttOrig.set(l.id, { min: l.minzoom || 0, vis: (l.layout && l.layout.visibility) || 'visible' });
        const o = ttOrig.get(l.id);
        const big = TT_BIG.test(l.id) || TT_BIG.test(JSON.stringify(l.filter || ''));
        try {
          map.setLayerZoomRange(l.id, Math.max(o.min, big ? bigZ : smallZ), l.maxzoom != null ? l.maxzoom : 24);
          // 开车时不是大地方的整层拿掉
          map.setLayoutProperty(l.id, 'visibility', st.poiDrive && !big ? 'none' : o.vis);
        } catch (e) {}
      }
    }
    function applyPoiFilter() { if (map.getLayer && map.getLayer('bz-poi')) map.setFilter('bz-poi', poiFilter()); applyTtPoi(); }

    /* 走过的路线：灰色斜条纹图案（32×32，45° 条纹，上下左右都能接上；夜间 / 白天各一套） */
    function ensureDoneImage() {
      const id = curDark ? 'bz-done-n' : 'bz-done-d'; if (map.hasImage(id)) return;
      const S = 32, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
      g.fillStyle = curDark ? 'rgba(36,39,44,0.92)' : 'rgba(212,217,223,0.92)'; g.fillRect(0, 0, S, S);
      g.strokeStyle = curDark ? 'rgba(138,146,158,0.98)' : 'rgba(132,141,153,0.98)'; g.lineWidth = 9; g.lineCap = 'butt';
      for (const o of [-S, 0, S]) { g.beginPath(); g.moveTo(o, S); g.lineTo(o + S, 0); g.stroke(); }
      try { map.addImage(id, g.getImageData(0, 0, S, S), { pixelRatio: 2 }); } catch (e) {}
    }

    function addOverlays() {
      const before = firstSymbol();
      const src = (map.getStyle().sources || {}).openmaptiles ? 'openmaptiles' : null;
      if (src && !map.getLayer('bz-3d')) {
        map.addLayer({ id: 'bz-3d', type: 'fill-extrusion', source: src, 'source-layer': 'building', minzoom: 15,
          paint: { 'fill-extrusion-color': curDark ? '#272d35' : '#d6dbe2', 'fill-extrusion-opacity': 0.75,
            'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0] } }, before);
      }
      else if (!src && !map.getLayer('bz-3d')) {                  // TomTom 底图：图块里的建筑层叫 buildings（有 height），找到哪个数据源就用哪个
        const BL = (map.getStyle().layers || []).find(l => l.source && l['source-layer'] && /^buildings?$/i.test(l['source-layer']));
        if (BL) map.addLayer({ id: 'bz-3d', type: 'fill-extrusion', source: BL.source, 'source-layer': BL['source-layer'], minzoom: 15,
          filter: ['!=', ['get', 'underground'], true],
          paint: { 'fill-extrusion-color': curDark ? '#272d35' : '#d6dbe2', 'fill-extrusion-opacity': 0.75,
            'fill-extrusion-height': ['case', ['has', 'height'], ['to-number', ['get', 'height'], 8], ['has', 'render_height'], ['to-number', ['get', 'render_height'], 8], 8], 'fill-extrusion-base': 0 } }, before);
      }
      // 店名 / 地点名：底图本身不带，自己从地图数据里的 poi 层画出来，带分类小图示
      // 越放大显示越多：14 级起只有大地方，16 级起一般的店，17 级以上全部；开车时只留油站、停车场、餐厅这些
      if (src && !map.getLayer('bz-poi')) {
        const P = curDark ? { t: '#a9b1ba', h: '#16181c' } : { t: '#4f5864', h: '#eef0f2' };
        ensurePoiIcons();
        map.addLayer({ id: 'bz-poi', type: 'symbol', source: src, 'source-layer': 'poi', minzoom: 15, filter: poiFilter(),
          layout: { 'icon-image': poiIcon(), 'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.6, 18, 0.8], 'icon-allow-overlap': false,
            'text-field': ['step', ['zoom'], ['case', ['<=', ['to-number', ['get', 'rank'], 99], 8], ['coalesce', ['get', 'name'], ['get', 'name_en']], ''], 15.5, ['coalesce', ['get', 'name'], ['get', 'name_en']]],
            'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10, 18, 12.5],
            'text-anchor': 'top', 'text-offset': [0, 0.75], 'text-max-width': 8, 'text-optional': true, 'symbol-sort-key': ['to-number', ['get', 'rank'], 99], 'text-padding': 3 },
          paint: { 'text-color': P.t, 'text-halo-color': P.h, 'text-halo-width': 1.3 } }, before);
      }
      if (!map.getSource('bz-route')) map.addSource('bz-route', { type: 'geojson', data: empty });
      if (!map.getSource('bz-trail')) map.addSource('bz-trail', { type: 'geojson', data: empty });
      if (!map.getLayer('bz-trail')) map.addLayer({ id: 'bz-trail', type: 'line', source: 'bz-trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffb020', 'line-width': 4, 'line-opacity': 0.9 } });
      if (!map.getLayer('bz-alt-case')) map.addLayer({ id: 'bz-alt-case', type: 'line', source: 'bz-route', filter: ['==', ['get', 'sel'], false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': curDark ? '#0b1020' : '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 4.5, 15, 8, 18, 13], 'line-opacity': 0.25 } });   // 备选路线：加一圈深 / 白边，压在底图上才看得清
      if (!map.getLayer('bz-alt')) map.addLayer({ id: 'bz-alt', type: 'line', source: 'bz-route', filter: ['==', ['get', 'sel'], false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': curDark ? '#b7a6ff' : '#7a5cff', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 15, 6.5, 18, 11], 'line-opacity': 0.5 } });
      if (!map.getSource('bz-done')) map.addSource('bz-done', { type: 'geojson', data: empty });
      ensureDoneImage();
      if (!map.getLayer('bz-done')) map.addLayer({ id: 'bz-done', type: 'line', source: 'bz-done', layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-pattern': curDark ? 'bz-done-n' : 'bz-done-d', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 15, 6, 18, 11], 'line-opacity': 0.95 } });
      if (!map.getSource('bz-next')) map.addSource('bz-next', { type: 'geojson', data: empty });
      if (!map.getLayer('bz-next')) map.addLayer({ id: 'bz-next', type: 'line', source: 'bz-next', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#3e8bff', 'line-opacity': 0.38, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 15, 6, 18, 11] } });   // 「完成后再去」那段：半透明
      if (!map.getLayer('bz-case')) map.addLayer({ id: 'bz-case', type: 'line', source: 'bz-route', filter: ['==', ['get', 'sel'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': curDark ? 'rgba(10,30,60,.85)' : 'rgba(25,70,150,.55)', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 5, 15, 9.5, 18, 16] } });
      if (!map.getLayer('bz-line')) map.addLayer({ id: 'bz-line', type: 'line', source: 'bz-route', filter: ['==', ['get', 'sel'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#3e8bff', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 15, 6, 18, 11] } });
      if (!map.getSource('bz-jam')) map.addSource('bz-jam', { type: 'geojson', data: empty });
      if (!map.getLayer('bz-jam')) map.addLayer({ id: 'bz-jam', type: 'line', source: 'bz-jam', layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['case', ['get', 'closed'], '#7a1a1e', ['>=', ['get', 'mag'], 3], '#e5383b', '#ff9d2a'], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 15, 6, 18, 11] } });
      pushRoute(); pushTrail(); pushJams(); pushNext(); applyTraffic(); applyRadar(); applySkin();
    }
    /* ----- 导航画面样式（nav-skin.js 的开关）：只换路线的颜色、粗细、描边，加方向箭头；路线数据不动。关掉 = 原来的样子 ----- */
    function applySkin() {
      if (!map.getLayer || !map.getStyle || !map.getStyle() || !map.getLayer('bz-line')) return;
      const on = !!st.skin, k = on ? 1.5 : 1, W = (a, b, c) => ['interpolate', ['linear'], ['zoom'], 11, a * k, 15, b * k, 18, c * k];
      try {
        map.setPaintProperty('bz-line', 'line-color', on ? (curDark ? '#35b6ff' : '#2f8cff') : '#3e8bff');
        map.setPaintProperty('bz-case', 'line-color', on ? (curDark ? '#0d4f86' : '#0d4fa8') : (curDark ? 'rgba(10,30,60,.85)' : 'rgba(25,70,150,.55)'));
        map.setPaintProperty('bz-case', 'line-width', on ? W(4.6, 8.4, 14.6) : W(5, 9.5, 16));
        for (const id of ['bz-line', 'bz-jam', 'bz-next', 'bz-done']) if (map.getLayer(id)) map.setPaintProperty(id, 'line-width', W(3, 6, 11));
        if (!on) { if (map.getLayer('bz-dir')) map.removeLayer('bz-dir'); if (map.getLayer('bz-done') && map.getLayer('bz-next')) map.moveLayer('bz-done', 'bz-next'); return; }
        if (!map.hasImage('bz-dir')) {                             // 白色小箭头（朝右画，贴着线走时自动转向）
          const S = 32, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
          g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.moveTo(25, 16); g.lineTo(9, 6); g.lineTo(13, 16); g.lineTo(9, 26); g.closePath(); g.fill();
          map.addImage('bz-dir', g.getImageData(0, 0, S, S), { pixelRatio: 2 });
        }
        if (!map.getLayer('bz-dir')) map.addLayer({ id: 'bz-dir', type: 'symbol', source: 'bz-route', minzoom: 12, filter: ['==', ['get', 'sel'], true],
          layout: { 'symbol-placement': 'line', 'symbol-spacing': ['interpolate', ['linear'], ['zoom'], 12, 60, 18, 140], 'icon-image': 'bz-dir', 'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 15, 0.8, 18, 1.2],
            'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map' } });
        if (map.getLayer('bz-done')) { map.setPaintProperty('bz-done', 'line-width', W(4.6, 8.4, 14.6)); map.moveLayer('bz-done'); }   // 走过的那段盖在蓝线和箭头上面：整段变灰
      } catch (e) {}
    }
    /* ----- 雨云雷达（RainViewer 图块，半透明，盖在道路上、导航线下面）----- */
    function applyRadar() {
      if (!map.getStyle || !map.getStyle()) return;
      if (!st.radar) { if (map.getLayer('bz-radar')) map.removeLayer('bz-radar'); if (map.getSource('bz-radar')) map.removeSource('bz-radar'); return; }
      const src = map.getSource('bz-radar');
      if (src) { if (src.tiles && src.tiles[0] !== st.radar && src.setTiles) src.setTiles([st.radar]); return; }
      map.addSource('bz-radar', { type: 'raster', tiles: [st.radar], tileSize: 256, maxzoom: 7 });   // 免费雷达只到 7 级，再放大就拉伸（看大范围够用）
      map.addLayer({ id: 'bz-radar', type: 'raster', source: 'bz-radar', paint: { 'raster-opacity': 0.62, 'raster-fade-duration': 250, 'raster-resampling': 'linear' } }, map.getLayer('bz-trail') ? 'bz-trail' : firstSymbol());
    }
    map.on('style.load', () => { if (realPending) loaded = true; ttOrig.clear(); addOverlays(); applyTtPoi(); if (st.saver) try { if (map.getLayer('bz-3d')) map.setLayoutProperty('bz-3d', 'visibility', 'none'); } catch (e) {} });
    /* 号码牌底图：自己画的圆角黄牌（可拉伸，随文字长短变宽） */
    map.on('styleimagemissing', e => {
      if (!/^bz-shield-[dn]$/.test(e.id) || map.hasImage(e.id)) return;
      const night = e.id.endsWith('n'), r = 2, W = 20 * r, H = 16 * r, c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d'), rad = 4 * r, b = 1.2 * r;
      g.fillStyle = night ? '#6f5d24' : '#b9993d';
      g.beginPath(); g.roundRect ? g.roundRect(0, 0, W, H, rad) : g.rect(0, 0, W, H); g.fill();
      g.fillStyle = night ? '#a08a3c' : '#e8cc6a';
      g.beginPath(); g.roundRect ? g.roundRect(b, b, W - 2 * b, H - 2 * b, rad - b) : g.rect(b, b, W - 2 * b, H - 2 * b); g.fill();
      try { map.addImage(e.id, g.getImageData(0, 0, W, H), { pixelRatio: r, stretchX: [[rad, W - rad]], stretchY: [[rad, H - rad]], content: [rad, rad / 2, W - rad, H - rad / 2] }); } catch (_) {}
    });
    map.on('click', 'bz-alt', e => { const f = e.features && e.features[0]; if (f && st.onSelect) st.onSelect(f.properties.idx); });
    /* 点地图上的店名 / 小圆点 → 交给主程序（没导航 = 预览；导航中 = 问要不要加进行程） */
    map.on('click', e => {
      if (!st.onPoi) return;
      const p = e.point, box = [[p.x - 14, p.y - 14], [p.x + 14, p.y + 14]], has = n => !!(n && (n.name || n.name_en));
      let f = null;
      if (map.getLayer('bz-poi')) {                               // OpenFreeMap：我们自己画的 bz-poi 层
        const fs = map.queryRenderedFeatures(box, { layers: ['bz-poi'] });
        f = fs && fs.find(x => has(x.properties));
      } else {                                                    // TomTom 底图：它图块里的 poi 层（点状、有 name）
        const fs = map.queryRenderedFeatures(box);
        f = fs && fs.find(x => /^poi/i.test(x.sourceLayer || '') && has(x.properties) && x.geometry && x.geometry.type === 'Point');
      }
      if (!f) return;
      const c = f.geometry && f.geometry.coordinates; if (!c || !isFinite(c[0])) return;
      const pr = f.properties;
      st.onPoi({ name: pr.name || pr.name_en, ll: [c[1], c[0]], cls: pr.class || pr.category || '', sub: pr.subclass || pr.group || '' });
    });
    map.on('mouseenter', 'bz-alt', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('error', e => { if (!loaded && onFail && e && e.error && /style/i.test(String(e.error.message))) onFail(e.error); });

    const line = pts => ({ type: 'LineString', coordinates: (pts || []).map(p => [p[1], p[0]]) });
    function pushRoute() {
      const s = map.getSource && map.getSource('bz-route'); if (!s) return;
      s.setData({ type: 'FeatureCollection', features: st.routes.map((r, i) => ({ type: 'Feature', properties: { sel: i === st.sel, idx: i }, geometry: line(r) }))
        .sort((a, b) => (a.properties.sel ? 1 : 0) - (b.properties.sel ? 1 : 0)) });
    }
    function pushNext() { const s = map.getSource && map.getSource('bz-next'); if (s) s.setData(st.next && st.next.length > 1 ? { type: 'Feature', properties: {}, geometry: line(st.next) } : empty); }
    function pushTrail() { const s = map.getSource && map.getSource('bz-trail'); if (s) s.setData(st.trail ? { type: 'Feature', properties: {}, geometry: line(st.trail) } : empty); }

    /* ----- 路况（TomTom）-----
       · 优先用矢量路况：我们自己画线 —— 细（和马路差不多宽）、只画慢（橙）和塞（红）、压在导航线下面，放大到哪一级都清楚
       · 第一次打开先下载一块矢量图块看看里面的图层名和字段名；拿不到（密钥不支持 / 没网）就退回图片路况（放大上限提高到 17 级，不再糊）
       · 5 分钟刷新一次；地图没显示时不刷新 */
    let trafficTimer = null, tMode = null, tLayer = 'Traffic flow', tKey = 'traffic_level', probing = false;
    const T5 = () => Math.floor(Date.now() / 300000);
    function vecUrl() { return 'https://api.tomtom.com/traffic/map/4/tile/flow/relative/{z}/{x}/{y}.pbf?key=' + encodeURIComponent(st.traffic.key) + '&t=' + T5(); }
    function rasUrl() { return 'https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?key=' + encodeURIComponent(st.traffic.key) + '&tileSize=512&t=' + T5(); }
    /* 极简 protobuf 读取：只读出矢量图块里每个图层的名字和字段名 */
    function pbfLayers(buf) {
      const out = [], dec = new TextDecoder();
      function read(b, onField) {                                // 逐个字段读；长度型字段交给 onField，其余跳过
        let i = 0;
        const vint = () => { let r = 0, sh = 0, c; do { c = b[i++]; r += (c & 0x7f) * Math.pow(2, sh); sh += 7; } while ((c & 0x80) && i < b.length); return r; };
        while (i < b.length) {
          const tag = vint(), f = Math.floor(tag / 8), wt = tag & 7;
          if (wt === 0) vint(); else if (wt === 1) i += 8; else if (wt === 5) i += 4;
          else if (wt === 2) { const n = vint(); onField(f, b.subarray(i, i + n)); i += n; }
          else break;
        }
      }
      read(buf, (f, layer) => {
        if (f !== 3) return;
        const L = { name: '', keys: [] };
        read(layer, (f2, v) => { if (f2 === 1) L.name = dec.decode(v); else if (f2 === 3) L.keys.push(dec.decode(v)); });
        out.push(L);
      });
      return out;
    }
    async function probe() {
      if (tMode || probing) return; probing = true;
      try {
        const c = map.getCenter(), z = 13, n = Math.pow(2, z), la = c.lat * Math.PI / 180;
        const x = Math.floor((c.lng + 180) / 360 * n), y = Math.floor((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * n);
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
        if (window.TTUse) TTUse.count('tile');
        const r = await fetch(vecUrl().replace('{z}', z).replace('{x}', x).replace('{y}', y), { signal: ctl.signal }); clearTimeout(to);
        if (r.status === 204) { tMode = 'vector'; return; }                       // 这块没路况数据，但矢量能用
        if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { hard: r.status === 401 || r.status === 403 || r.status === 400 });
        const layers = pbfLayers(new Uint8Array(await r.arrayBuffer()));
        const L = layers.find(l => l.keys.includes('traffic_level')) || layers.find(l => /flow/i.test(l.name));
        if (!layers.length) { tMode = 'vector'; return; }                          // 空图块：按默认名字用
        if (!L || !L.keys.includes('traffic_level')) throw Object.assign(new Error('no traffic_level'), { hard: true });
        tLayer = L.name; tMode = 'vector';
      } catch (e) {
        tMode = e.hard ? 'raster' : null;                                          // 没网：下次再试；密钥/格式不对：退回图片路况
        if (!tMode) { clearTimeout(probe.t); probe.t = setTimeout(applyTraffic, 20000); }
      } finally { probing = false; if (tMode) applyTraffic(); }
    }
    function trafficPaint() {
      const L = ['to-number', ['get', tKey], 1], closed = ['==', ['get', 'road_closure'], true];
      const C = curDark ? ['#d9822b', '#d0403f', '#8e2328', '#6b1a1e'] : ['#f29a2e', '#e2403f', '#a8222a', '#7a1a1e'];
      return {
        filter: ['any', closed, ['<', L, 0.7]],
        paint: {
          'line-color': ['case', closed, C[3], ['<', L, 0.3], C[2], ['<', L, 0.5], C[1], C[0]],
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 13, 1.8, 16, 3.2, 19, 6],
          'line-offset': ['interpolate', ['linear'], ['zoom'], 12, 0, 16, ['case', ['==', ['get', 'left_hand_traffic'], true], -2.5, 2.5], 19, ['case', ['==', ['get', 'left_hand_traffic'], true], -5, 5]],
          'line-opacity': 0.92
        }
      };
    }
    function dropTraffic() { if (map.getLayer('bz-traffic')) map.removeLayer('bz-traffic'); if (map.getSource('bz-traffic')) map.removeSource('bz-traffic'); }
    function applyTraffic() {
      if (!map.isStyleLoaded || !map.getStyle()) return;
      const want = st.traffic.on && st.traffic.key;
      if (!want) { dropTraffic(); return; }
      if (!tMode) { dropTraffic(); probe(); return; }
      const before = map.getLayer('bz-trail') ? 'bz-trail' : firstSymbol();
      const src = map.getSource('bz-traffic');
      if (src && src.type !== (tMode === 'vector' ? 'vector' : 'raster')) dropTraffic();
      if (tMode === 'vector') {
        if (!map.getSource('bz-traffic')) map.addSource('bz-traffic', { type: 'vector', tiles: [vecUrl()], minzoom: 10, maxzoom: 16 });   // 16 级以上直接放大矢量（不糊、不再下载）
        if (!map.getLayer('bz-traffic')) { const tp = trafficPaint(); map.addLayer({ id: 'bz-traffic', type: 'line', source: 'bz-traffic', 'source-layer': tLayer, filter: tp.filter, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: tp.paint }, before); }
      } else {
        if (!map.getSource('bz-traffic')) map.addSource('bz-traffic', { type: 'raster', tiles: [rasUrl()], tileSize: 512, minzoom: 11, maxzoom: 17 });
        if (!map.getLayer('bz-traffic')) map.addLayer({ id: 'bz-traffic', type: 'raster', source: 'bz-traffic', paint: { 'raster-opacity': 0.85, 'raster-fade-duration': 0 } }, before);
      }
    }
    function refreshTraffic() {
      if (!holder.offsetParent) return;                         // 地图没显示（在车辆页、地图收起）就不刷新
      const s = map.getSource && map.getSource('bz-traffic'); if (s && s.setTiles) s.setTiles([tMode === 'vector' ? vecUrl() : rasUrl()]);
    }

    /* ----- 路线上的塞车段（TomTom 规划时给的），叠在蓝色导航线上面 ----- */
    function pushJams() {
      const s = map.getSource && map.getSource('bz-jam'); if (!s) return;
      s.setData({ type: 'FeatureCollection', features: (st.jams || []).map(j => ({ type: 'Feature', properties: { mag: j.mag || 0, closed: !!j.closed }, geometry: line(j.pts) })) });
    }

    /* ----- 手动拖、缩放、旋转 → 不再跟随 ----- */
    /* =================================================================
       顺滑跟随（像 Waze / Google 地图 / 特斯拉）
       · GPS 每秒一次只是「采样」：记下那一刻的位置、车速、方向
       · 每一帧（60 次/秒）推算「现在」车在哪：导航时沿路线往前走 车速×时间，没导航时沿行驶方向往前推（最多 1.6 秒）
       · 屏幕上的位置、方向、远近都平滑地追过去，所以不会一跳一跳
       · 停车、地图没显示、没在跟随时自动停下，不耗显卡
       ================================================================= */
    const D2R = Math.PI / 180, R_E = 6371000;
    const dist = (a, b) => { const dLa = (b[0] - a[0]) * D2R, dLo = (b[1] - a[1]) * D2R, x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * D2R) * Math.cos(b[0] * D2R) * Math.sin(dLo / 2) ** 2; return 2 * R_E * Math.asin(Math.min(1, Math.sqrt(x))); };
    const brg = (a, b) => { const y = Math.sin((b[1] - a[1]) * D2R) * Math.cos(b[0] * D2R), x = Math.cos(a[0] * D2R) * Math.sin(b[0] * D2R) - Math.sin(a[0] * D2R) * Math.cos(b[0] * D2R) * Math.cos((b[1] - a[1]) * D2R); return (Math.atan2(y, x) / D2R + 360) % 360; };
    const move = (p, h, m) => { const d = m / R_E, t = h * D2R, la = p[0] * D2R, lo = p[1] * D2R; const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(t)); return [la2 / D2R, (lo + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2))) / D2R]; };
    const angDiff = (a, b) => ((b - a + 540) % 360) - 180;
    const lerp = (a, b, k) => a + (b - a) * k;

    const tr = { fix: null, pos: null, hdg: 0, zoom: null, pitch: 0, raf: 0, last: 0, gest: false, nextTurn: 1e9,
      route: null, cum: null, segI: 0, sFix: null, doneAt: 0, fps: 60, frames: [], half: false, skip: false, fast: false, tracking: false };

    /* ----- 路线（导航时把车「贴」在路线上）----- */
    function setTrackRoute(pts) {
      tr.route = pts && pts.length > 1 ? pts : null; tr.segI = 0; tr.sFix = null; tr.sCur = null;   // 换路线：车的沿线位置重新算
      if (!tr.route) { tr.cum = null; return; }
      tr.cum = [0]; for (let i = 1; i < pts.length; i++) tr.cum.push(tr.cum[i - 1] + dist(pts[i - 1], pts[i]));
    }
    function snap(ll) {                                           // 投影到路线上：返回 {s 沿路线的米数, d 离路线多远}
      const R = tr.route; if (!R) return null;
      let best = null; const from = Math.max(0, tr.segI - 3), to = Math.min(R.length - 2, tr.segI + 60);
      for (let i = from; i <= to; i++) {
        const a = R[i], b = R[i + 1], k = Math.cos(a[0] * D2R);
        const bx = (b[1] - a[1]) * k, by = b[0] - a[0], px = (ll[1] - a[1]) * k, py = ll[0] - a[0];
        const L = bx * bx + by * by, t = L ? Math.max(0, Math.min(1, (px * bx + py * by) / L)) : 0;
        const q = [a[0] + by * t, a[1] + (bx * t) / (k || 1)], d = dist(ll, q);
        if (!best || d < best.d) best = { d, i, s: tr.cum[i] + dist(a, q) };
      }
      // 吸到路线上：离路线 22 米内才吸（以前 40 米，走旁边平行的小路时车标还黏在路线上）；
      // 离开过一次就先不吸，回到 12 米内才再吸（免得在边界跳来跳去）
      if (best && (best.d < 12 || (best.d < 22 && !tr.unsnap))) { tr.segI = best.i; tr.unsnap = false; return best; }
      if (best && best.d >= 22) tr.unsnap = true;
      return null;
    }
    function atS(sv) {                                            // 路线上第 s 米的位置和方向
      const R = tr.route, C = tr.cum; let i = tr.segI;
      while (i < R.length - 2 && C[i + 1] < sv) i++;
      while (i > 0 && C[i] > sv) i--;
      const seg = C[i + 1] - C[i] || 1, k = Math.max(0, Math.min(1, (sv - C[i]) / seg));
      return { ll: [lerp(R[i][0], R[i + 1][0], k), lerp(R[i][1], R[i + 1][1], k)], hdg: brg(R[i], R[i + 1]), i };
    }

    /* ----- 手势：拖动 / 旋转 / 倾斜 → 暂停跟随；缩放 → 继续跟随，只改远近 ----- */
    const userMoved = e => { if (!e || !e.originalEvent) return; if (st.follow) { st.follow = false; onButtons(st); } st.userMoved = Date.now(); };
    ['dragstart', 'rotatestart', 'pitchstart'].forEach(ev => map.on(ev, userMoved));
    map.on('zoomstart', e => { if (e && e.originalEvent) { tr.gest = true; st.userMoved = Date.now(); } });
    map.on('zoom', e => { if (e && e.originalEvent) { st.zoomWant = map.getZoom(); st.zoomWantAt = Date.now(); } });
    map.on('zoomend', () => { if (tr.gest) { tr.gest = false; tr.zoom = map.getZoom(); kick(); } });
    ['dragend', 'rotateend', 'pitchend'].forEach(ev => map.on(ev, e => { if (e && e.originalEvent) kick(); }));
    /* 手指一碰到地图：先暂停跟车（跟车每一帧都会重新对准车子，会把拖动 / 双指缩放打断，以前要连按两下才拖得动），
       放开后：有拖动就照旧 5 秒后回到跟车；只是点一下就马上继续 */
    const cont = map.getCanvasContainer();
    const holdOn = () => { tr.hold = true; };
    const holdOff = e => { if (!tr.hold || (e && e.touches && e.touches.length)) return; tr.hold = false; kick(); };
    cont.addEventListener('touchstart', holdOn, { passive: true }); cont.addEventListener('mousedown', holdOn);
    ['touchend', 'touchcancel', 'mouseup'].forEach(ev => window.addEventListener(ev, holdOff, { passive: true }));

    /* ----- 想要的远近：手动缩放过（20 秒内）就用你的；否则按车速 + 快到转弯时拉近 ----- */
    function wantZoom() {
      // 用手指 / 按钮放大缩小：5 秒不碰地图就回到默认高度（和拖开地图 5 秒回来跟车一样）
      if (st.zoomWant != null && Date.now() - Math.max(st.zoomWantAt || 0, st.userMoved || 0) < 5000) return st.zoomWant;
      st.zoomWant = null;
      if (!env.autoZoom()) return 17.2;
      const v = tr.fix ? tr.fix.v * 3.6 : 0;
      let z = v < 30 ? lerp(17.6, 17.2, v / 30) : v < 60 ? lerp(17.2, 16.6, (v - 30) / 30) : v < 90 ? lerp(16.6, 16.0, (v - 60) / 30) : Math.max(15.4, lerp(16.0, 15.5, (v - 90) / 30));
      // 快到路口：350 米起慢慢放大到看清楚路口（和 Google 一样），转完弯停 3 秒再慢慢拉回去
      const k = turnK();
      if (k > 0) z = Math.max(z, z + (18.7 - z) * k);
      return Math.min(18.8, z);
    }
    /* 离路口多近（0 = 还远，1 = 到了）；刚转完弯 3 秒内当作还在路口 */
    function turnK() {
      if (!st.navTilt) return 0;
      const d = tr.nextTurn, now = Date.now();
      if (tr.prevTurn != null && tr.prevTurn < 60 && d > tr.prevTurn + 80) tr.turnHold = now + 3000;   // 刚过路口
      tr.prevTurn = d;
      if (tr.turnHold && now < tr.turnHold) return 1;
      if (!(d < 350)) return 0;
      const t = 1 - d / 350; return t * t * (3 - 2 * t);           // 慢慢开始、慢慢到位
    }
    const wantPitch = () => { const base = (st.tilt || (st.navTilt && st.navPitch !== false)) ? 55 : 0; return base ? base - 22 * turnK() : 0; };   // 快到路口放平一点，看得到路口全貌

    /* ----- 每一帧 ----- */
    function kick() { if (!tr.raf) { tr.last = performance.now(); tr.raf = requestAnimationFrame(frame); } }
    function frame(now) {
      tr.raf = 0;
      const dt = Math.min(0.1, Math.max(0.001, (now - tr.last) / 1000)); tr.last = now;
      // 量帧数：连续 2 秒低于 45 帧 → 降到 30 帧（每两帧处理一次）；回到很顺再升回 60
      tr.frames.push(dt); if (tr.frames.length > 120) tr.frames.shift();
      const mode = env.fpsMode();
      if (tr.frames.length >= 60) {
        const avg = tr.frames.reduce((a, b) => a + b, 0) / tr.frames.length; tr.fps = Math.round(1 / avg);
        if (mode === 'auto') { if (!tr.half && avg > 1 / 45) { tr.half = true; tr.frames.length = 0; } else if (tr.half && avg < 1 / 55) { tr.half = false; tr.frames.length = 0; } }
      }
      const half = mode === '30' || (mode === 'auto' && tr.half);
      if (half && (tr.skip = !tr.skip)) { tr.raf = requestAnimationFrame(frame); return; }
      if (env.onFps) env.onFps(half ? Math.min(30, tr.fps) : tr.fps);

      // 地图没显示（在车辆页、或主页地图收起成 0 宽）：停，不浪费显卡
      const f = tr.fix; if (!f || !holder.offsetParent || holder.clientWidth < 20 || holder.clientHeight < 20) { setTracking(false); return; }
      const age = Math.min(1.6, (now - f.at) / 1000);
      let target, thdg = f.hdg;
      const kp = 1 - Math.exp(-dt / 0.35), kh = 1 - Math.exp(-dt / 0.3), kz = 1 - Math.exp(-dt / 0.8);
      const onRoute = st.navTilt && tr.route && tr.sFix != null;
      if (onRoute) {
        // 导航：车「走在路线上」—— 只沿路线前后移动，不会被 GPS 误差拉到路线两边晃；
        // GPS 稍微落后（25 米内）时不往回退，只是放慢等它，所以不会一前一后地抖
        const end = tr.cum[tr.cum.length - 1], ts = Math.min(end, tr.sFix + f.v * age);
        if (tr.sCur == null || Math.abs(ts - tr.sCur) > 80) tr.sCur = ts;                     // 第一次 / 重新规划 / 跳太远：直接到位
        else if (ts > tr.sCur) tr.sCur = lerp(tr.sCur, ts, kp);
        else if (tr.sCur - ts > 25) tr.sCur = lerp(tr.sCur, ts, kp);
        const p = atS(tr.sCur); target = p.ll; thdg = p.hdg; tr.segI = p.i;
        tr.pos = target.slice();
        if (tr.hdgInit !== tr.route) { tr.hdg = thdg; tr.hdgInit = tr.route; }
      } else {
        tr.sCur = null;
        target = f.v > 0.6 ? move(f.ll, f.hdg, f.v * age) : f.ll;                               // 没导航：沿行驶方向往前推
        if (!tr.pos) { tr.pos = target.slice(); tr.hdg = thdg; }
        tr.pos = [lerp(tr.pos[0], target[0], kp), lerp(tr.pos[1], target[1], kp)];
      }
      const turning = f.v * 3.6 > 5 || onRoute;                                                // 慢于 5 km/h 方向不动
      if (turning) tr.hdg = (tr.hdg + angDiff(tr.hdg, thdg) * kh + 360) % 360;
      st.me = tr.pos; st.meHdg = tr.hdg;
      meMk.setLngLat([tr.pos[1], tr.pos[0]]).setRotation(tr.hdg); if (!meMk._map) meMk.addTo(map);

      // 自动回到跟随：导航中，或开着「开车时跟随」且在行驶，5 秒没碰地图
      if (!st.follow && !env.holdCamera() && (st.navTilt || (env.followDrive() && f.v * 3.6 > 8)) && Date.now() - st.userMoved > 5000) {   // 路线预览中不自动回到跟车（不然车在开时镜头一直被拉回车上）
        st.follow = true; tr.zoom = map.getZoom(); tr.pitch = map.getPitch(); onButtons(st); }
      // 还要不要继续画：车在动、位置还没追上、或方向还在转（停车时方向不更新，就不算「在转」—— 以前这里会让停着的车一直每秒画 60 次）
      let moving = (f.v > 0.6 && age < 1.6) || dist(tr.pos, target) > 0.3 || (turning && Math.abs(angDiff(tr.hdg, thdg)) > 0.5);
      if (st.follow && !tr.gest && !tr.hold && Date.now() - st.userMoved > 600) {
        const h = holder.clientHeight || 600, pz = wantZoom(), pp = wantPitch();
        if (tr.zoom == null) tr.zoom = map.getZoom();
        tr.zoom = lerp(tr.zoom, pz, kz); tr.pitch = lerp(tr.pitch, pp, kz);
        const sp = tr.pitch / 55;
        map.jumpTo({ center: [tr.pos[1], tr.pos[0]], zoom: tr.zoom, pitch: tr.pitch, bearing: st.headingUp ? tr.hdg : lerp(map.getBearing(), 0, kz),
          padding: { top: h * 0.42 * sp * (st.inset ? 0.35 : 1) + (st.inset ? st.inset.top || 0 : 0), bottom: st.inset ? st.inset.bottom || 0 : 0, left: st.inset ? st.inset.left || 0 : 0, right: st.inset ? st.inset.right || 0 : 0 } });
        // 马上把这一帧的地图画出来：车图标（网页元素）和地图画面同一帧更新，车就不会相对路线抖动（以前地图慢一帧）
        try { map.redraw(); } catch (e) {}
        moving = moving || Math.abs(tr.zoom - pz) > 0.01 || Math.abs(tr.pitch - pp) > 0.2 || (!st.headingUp && Math.abs(map.getBearing()) > 0.2);
      }
      // 车速快时藏 3D 建筑（高速上看不到细节，省显卡）
      const fast = f.v * 3.6 > 60; if (fast !== tr.fast && map.getLayer('bz-3d')) { tr.fast = fast; map.setLayoutProperty('bz-3d', 'visibility', fast || st.saver ? 'none' : 'visible'); }
      if (st.navTilt && tr.route && now - tr.doneAt > 1000) { tr.doneAt = now; pushDone(); }   // 走过的路变灰：每秒更新一次就够
      setTracking(moving && st.follow);
      if (moving) tr.raf = requestAnimationFrame(frame);
    }
    function setTracking(on) { if (on !== tr.tracking) { tr.tracking = on; if (env.onTracking) env.onTracking(on); } }

    /* ----- 走过的路线变灰 ----- */
    function pushDone() {
      const s1 = map.getSource && map.getSource('bz-done'); if (!s1) return;
      if (!tr.route || !st.navTilt || !tr.pos) { tr.doneKey = null; s1.setData(empty); return; }
      if (tr.doneKey === tr.route && tr.doneI === tr.segI && tr.donePos && dist(tr.donePos, tr.pos) < 3) return;   // 几乎没动：不用重新送整条线给地图
      tr.doneKey = tr.route; tr.doneI = tr.segI; tr.donePos = tr.pos.slice();
      const pts = tr.route.slice(0, tr.segI + 1).concat([tr.pos]);
      s1.setData(pts.length > 1 ? { type: 'Feature', properties: {}, geometry: line(pts) } : empty);
    }

    function camera() { kick(); }                                // 旧接口：现在由每一帧的跟随器负责

    const api = {
      engine: 'gl', state: st, map,
      get view() { const c = map.getCenter(); return { lat: c.lat, lng: c.lng, z: map.getZoom(), rot: map.getBearing() }; },
      resize() { map.resize(); },
      redraw() { applyTheme(true); },
      theme() { applyTheme(false); },
      zoom(d) { const z = clamp((st.zoomWant != null ? st.zoomWant : map.getZoom()) + d, 3, 19); st.zoomWant = z; st.zoomWantAt = Date.now(); map.easeTo({ zoom: z, duration: 250 }); kick(); },
      setPuck(id) { paintPuck(id); },
      setRouteSkin(on) { st.skin = !!on; applySkin(); },
      setMe(ll, hdg, speedKmh) {
        st.hasFix = true;
        const v = speedKmh != null && isFinite(speedKmh) ? Math.max(0, speedKmh / 3.6) : (tr.fix ? tr.fix.v : 0);
        let h = tr.fix ? tr.fix.hdg : 0;
        if (hdg != null && isFinite(hdg) && v * 3.6 > 5) h = hdg;
        else if (tr.fix && v * 3.6 > 5 && dist(tr.fix.ll, ll) > 3) h = brg(tr.fix.ll, ll);       // 没有方向数据：用前后两点算
        tr.fix = { ll, v, hdg: h, at: performance.now() };
        if (st.navTilt && tr.route) { const sn = snap(ll); tr.sFix = sn ? sn.s : null; }
        if (!tr.pos) { st.me = ll; meMk.setLngLat([ll[1], ll[0]]).setRotation(h); if (!meMk._map) meMk.addTo(map); }
        kick();
      },
      follow(on) {
        st.follow = on;
        if (on) { st.userMoved = 0; st.zoomWant = null; tr.zoom = map.getZoom(); tr.pitch = map.getPitch(); kick(); }   // 从现在的远近、倾斜慢慢过去（路线预览是平视，不会一下跳成 3D）
        onButtons(st);
      },
      setHeadingUp(on) { st.headingUp = on; if (!on && !st.follow) map.easeTo({ bearing: 0, duration: 400 }); kick(); onButtons(st); },
      toggleHeadingUp() { api.setHeadingUp(!st.headingUp); return st.headingUp; },
      /* 3D 视角：手动开关（st.tilt）+ 导航时自动（st.navTilt） */
      setTilt(on) { st.tilt = !!on; if (st.follow && tr.fix) kick(); else map.easeTo({ pitch: on ? 55 : 0, duration: 400 }); onButtons(st); },
      setNavTilt(on, pitch) {                                    // 开始 / 结束导航：路线交给跟随器（贴路线、走过的变灰）；pitch = 导航时要不要 3D 视角
        st.navTilt = !!on; st.navPitch = pitch !== false; refilterSoon();
        setTrackRoute(on && st.routes.length ? st.routes[st.sel] : null);
        if (on) { st.follow = true; st.userMoved = 0; st.zoomWant = null; tr.zoom = map.getZoom(); tr.pitch = map.getPitch(); onButtons(st); if (tr.fix) { const sn = snap(tr.fix.ll); tr.sFix = sn ? sn.s : null; } }
        pushDone(); kick();
      },
      setNextTurn(m) { tr.nextTurn = isFinite(m) ? m : 1e9; },
      /* 滑动转弯卡看后面的路口：白色圆形标记放在蓝色路线上，镜头移过去（朝向 = 开到那里时的行驶方向，箭头才对得上） */
      peekTurn(ll, brg, arrowSvg) {
        if (!st.peekMk) { const el = document.createElement('div'); el.className = 'peek-mk gl-poi'; el.innerHTML = '<span><svg viewBox="0 0 24 24"></svg></span>'; st.peekMk = new ml.Marker({ element: el }); }
        st.peekMk.getElement().querySelector('svg').innerHTML = arrowSvg || '';
        st.peekMk.setLngLat([ll[1], ll[0]]); if (!st.peekMk._map) st.peekMk.addTo(map);
        st.follow = false; st.userMoved = Date.now(); onButtons(st);
        map.easeTo({ center: [ll[1], ll[0]], zoom: Math.max(map.getZoom(), 16.3), pitch: 0, bearing: isFinite(brg) ? brg : map.getBearing(), duration: 600 });
      },
      clearPeek() { if (st.peekMk) st.peekMk.remove(); if (st.navTilt) api.follow(true); },
      get fps() { return tr.fps; },
      setDest(ll) { st.dest = ll; if (ll) destMk.setLngLat([ll[1], ll[0]]).addTo(map); else destMk.remove(); },
      setRoute(pts) { st.routes = pts ? [pts] : []; st.sel = 0; pushRoute(); },
      setRoutes(list, sel, onSelect) { st.routes = list || []; st.sel = sel || 0; st.onSelect = onSelect || null; pushRoute(); if (st.navTilt) setTrackRoute(st.routes[st.sel] || null); },
      /* 备选路线上的小标签（比现在这条快 / 慢多少、多少公里），点一下 = 换过去 */
      /* 把一个点按在「看得见的范围」里（留白 pad = {top,left,right,bottom}，像素）：点在范围外就拉到边上，标签才不会躲在卡片后面 / 屏幕外 */
      /* 镜头自由 ms 毫秒：这段时间内不自动回到导航跟车（备选路线「看全部」用） */
      hold(ms) { st.follow = false; st.userMoved = Date.now() + (ms || 0) - 5000; onButtons(st); },
      clampLL(ll, pad) {
        try {
          const c = map.getContainer(), W = c.clientWidth, H = c.clientHeight, P = Object.assign({ top: 0, left: 0, right: 0, bottom: 0 }, pad || {}), q = map.project([ll[1], ll[0]]);
          const x = Math.max(P.left, Math.min(W - P.right, q.x)), y = Math.max(P.top, Math.min(H - P.bottom, q.y));
          if (x === q.x && y === q.y) return ll;
          const u = map.unproject([x, y]); return [u.lat, u.lng];
        } catch (e) { return ll; }
      },
      setAltLabels(list, onTap) {
        dropMks(st.altMks || []); st.altMks = [];
        (list || []).forEach(a => {
          const el = document.createElement('div'); el.className = 'alt-mk gl-poi';
          el.innerHTML = '<button class="' + (a.cls || '') + '"><b>' + a.t + '</b><small>' + a.s + '</small></button>';
          el.firstChild.addEventListener('click', ev => { ev.stopPropagation(); if (onTap) onTap(a.idx); });
          st.altMks.push(new ml.Marker({ element: el, offset: [0, a.dy || 0] }).setLngLat([a.ll[1], a.ll[0]]).addTo(map));
        });
      },
      setTrail(pts) { st.trail = pts; pushTrail(); },
      fit(pts, pad, mz) {                                       // mz：最多放大到几级（不给 = 17）
        if (!pts || !pts.length) return;
        const b = new ml.LngLatBounds(); pts.forEach(p => b.extend([p[1], p[0]]));
        st.follow = false; st.zoomWant = null; onButtons(st);
        try { map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); } catch (e) {}      // 跟车时留下的边距要先清掉，不然会和下面的留白叠在一起，路线缩得很小
        // 画布大小先和外框对齐（主页小地图刚展开、换页面时画布可能还是旧的大小，按旧大小算出来的远近会差很多）
        const c = map.getContainer(), cv = map.getCanvas(), W = c.clientWidth, H = c.clientHeight;
        if (W && H && (Math.abs(cv.clientWidth - W) > 1 || Math.abs(cv.clientHeight - H) > 1)) try { map.resize(); } catch (e) {}
        const p = pad || 90, P = typeof p === 'object' ? Object.assign({ top: 0, bottom: 0, left: 0, right: 0 }, p) : { top: p, bottom: p, left: p, right: p };   // 可以分别给上下左右留白
        // 留白最多吃掉一半：小地图上留白太大，剩下一条缝，路线会缩到跨国那么远
        [['left', 'right', W], ['top', 'bottom', H]].forEach(([a, z, L]) => { const s = P[a] + P[z]; if (L && s > L * 0.5) { const k = L * 0.5 / s; P[a] = Math.round(P[a] * k); P[z] = Math.round(P[z] * k); } });
        if (b.getNorthEast().lng === b.getSouthWest().lng && b.getNorthEast().lat === b.getSouthWest().lat) map.easeTo({ center: b.getCenter(), zoom: 17, bearing: 0, pitch: 0, padding: 0, duration: 500 });
        else map.fitBounds(b, { padding: P, maxZoom: mz || 17, bearing: 0, pitch: 0, duration: 600 });
      },
      setPois(list, icon, onTap) {
        poiMks.forEach(m => m.remove()); poiMks = [];
        (list || []).forEach((p, i) => {
          const el = document.createElement('div'); el.className = 'poi-mk gl-poi';
          el.innerHTML = '<button aria-label=""><svg viewBox="0 0 24 24">' + (icon || '') + '</svg></button>';
          el.firstChild.setAttribute('aria-label', p.label || '');
          if (window.EventIcons) EventIcons.mark(el.firstChild, p.evi);                // 自己画的事件图标（警察、车祸、油站…）
          el.firstChild.addEventListener('click', ev => { ev.stopPropagation(); if (onTap) onTap(i); });
          poiMks.push(new ml.Marker({ element: el }).setLngLat([p.ll[1], p.ll[0]]).addTo(map));
        });
      },
      /* 地图上的油站（小红圈，和搜索结果的大图钉分开） */
      setFuel(list, icon, onTap) {
        dropMks(fuelMks); fuelMks = [];
        (list || []).forEach((p, i) => {
          const el = document.createElement('div'); el.className = 'fuel-mk gl-poi';
          el.innerHTML = '<button><svg viewBox="0 0 24 24">' + (icon || '') + '</svg></button>';
          el.firstChild.setAttribute('aria-label', p.label || '油站');
          if (window.EventIcons) EventIcons.mark(el.firstChild, p.evi);                // 自己画的事件图标（警察、车祸、油站…）
          el.firstChild.addEventListener('click', ev => { ev.stopPropagation(); if (onTap) onTap(i); });
          fuelMks.push(new ml.Marker({ element: el }).setLngLat([p.ll[1], p.ll[0]]));
        });
        refilterSoon();
      },
      setJams(list) { st.jams = list || []; pushJams(); },
      onPoiTap(fn) { st.onPoi = fn || null; },
      /* 通用的小图标层（收费站、自己记录的路况、我的车…）：key 分开管理，互不影响 */
      setMarks(key, list, onTap) {
        dropMks(markSets[key] || []); markSets[key] = [];
        (list || []).forEach((p, i) => {
          const el = document.createElement('div'); el.className = 'mk mk-' + key + ' gl-poi ' + (p.cls || '');
          el.innerHTML = p.emoji ? '<button class="emo"></button>' : '<button><svg viewBox="0 0 24 24">' + (p.icon || '') + '</svg></button>';
          if (p.emoji) el.firstChild.textContent = p.emoji;                        // 表情图示（例如警察 👮🏻‍♀️）
          el.firstChild.setAttribute('aria-label', p.label || '');
          if (window.EventIcons) EventIcons.mark(el.firstChild, p.evi);                // 自己画的事件图标（警察、车祸、油站…）
          el.firstChild.addEventListener('click', ev => { ev.stopPropagation(); if (onTap) onTap(i); });
          { const mk = new ml.Marker({ element: el }).setLngLat([p.ll[1], p.ll[0]]); if (key === 'car') { mk.addTo(map); mk._bzOn = true; } markSets[key].push(mk); }
        });
        refilterSoon();
      },
      setNextLeg(pts) { st.next = pts || null; pushNext(); },
      /* 途经点（a = 先去，实心旗）/ 下一站（b = 完成后再去，半透明旗） */
      setStops(list, icon) {
        stopMks.forEach(m => m.remove()); stopMks = [];
        (list || []).forEach(p => {
          const el = document.createElement('div'); el.className = 'stop-mk gl-poi ' + (p.kind || 'a');
          el.innerHTML = '<span><svg viewBox="0 0 24 24">' + (icon || '') + '</svg></span><b></b>';
          el.lastChild.textContent = p.label || '';
          stopMks.push(new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.ll[1], p.ll[0]]).addTo(map));
        });
      },
      /* 路况事件（施工 / 封路 / 车祸 …）：小圆图标，点一下看详情 */
      setIncidents(list, onTap) {
        dropMks(incMks); incMks = [];
        (list || []).forEach((p, i) => {
          const el = document.createElement('div'); el.className = 'inc-mk gl-poi ' + (p.cls || '');
          el.innerHTML = '<button><svg viewBox="0 0 24 24">' + (p.icon || '') + '</svg></button>';
          el.firstChild.setAttribute('aria-label', p.label || '');
          if (window.EventIcons) EventIcons.mark(el.firstChild, p.evi);                // 自己画的事件图标（警察、车祸、油站…）
          el.firstChild.addEventListener('click', ev => { ev.stopPropagation(); if (onTap) onTap(i); });
          incMks.push(new ml.Marker({ element: el }).setLngLat([p.ll[1], p.ll[0]]));
        });
        refilterSoon();
      },
      setInset(o) { st.inset = o || null; kick(); },             // 主页左上角渐变小地图：车放在清楚的那块（右、下是淡出区）
      /* 地图上的店名：dense = less / mid / more；drive = 开车中（只留油站、停车场、餐厅这些） */
      /* 过热时降低地图清晰度（r = 每个 CSS 像素画几个点；不给 = 恢复原本的） */
      setPixelRatio(r) { try { map.setPixelRatio(r || window.devicePixelRatio || 1); } catch (e) {} },
      /* 路线沿途要用到的底图图块网址（给离线缓存先抓）：pts = [[lat,lng],…]，只算矢量底图，不含路况 */
      tileUrls(pts, zmin, zmax, pad) {
        const out = new Set(), tmpl = [];
        try {
          const srcs = map.getStyle().sources || {};
          for (const id in srcs) {
            const s0 = map.getSource(id);
            if (!s0 || s0.type !== 'vector' || !s0.tiles || !s0.tiles.length || /traffic|incident/i.test(id + s0.tiles[0])) continue;
            tmpl.push({ t: s0.tiles[0], max: s0.maxzoom || 14 });
          }
        } catch (e) { return []; }
        const key = env.ttKey && env.ttKey();
        const tx = (lng, z) => Math.floor((lng + 180) / 360 * (1 << z));
        const ty = (lat, z) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * (1 << z)); };
        for (const T of tmpl) for (let z = zmin; z <= Math.min(zmax, T.max); z++) {
          let last = '';
          for (const p of pts) {
            const x = tx(p[1], z), y = ty(p[0], z), k = x + '/' + y; if (k === last) continue; last = k;
            const rad = pad != null ? pad : (z >= 13 ? 1 : 0);             // 近的缩放：左右各多一块，转弯处不会缺
            for (let dx = -rad; dx <= rad; dx++) for (let dy = -rad; dy <= rad; dy++) {
              let u = T.t.replace('{z}', z).replace('{x}', x + dx).replace('{y}', y + dy);
              if (/^https:\/\/api\.tomtom\.com\//.test(u) && key && !/[?&]key=/.test(u)) u += (u.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(key);
              out.add(u);
              if (out.size >= 3000) return [...out];
            }
          }
        }
        return [...out];
      },
      /* 缩小时要用到的底图图块网址：现在画面中心往外，比现在远 1~kmax 级、每级盖住一整个画面（再多一圈），给离线缓存先抓
         这样手指一缩小，图块已经在平板里，不用等网络 */
      tileUrlsView(kmax) {
        const out = [];
        try {
          const c = map.getCenter(), z0 = Math.floor(map.getZoom()), cv = map.getCanvas();
          const w = cv.clientWidth || 800, h = cv.clientHeight || 600;
          const hx = Math.ceil(w / 2 / 512) + 1, hy = Math.ceil(h / 2 / 512) + 1;   // 矢量图块 512px：半个画面要几块，再多一圈
          const pts = [];
          for (let k = 1; k <= (kmax || 4); k++) {
            const z = z0 - k; if (z < 6) break;
            const n = 1 << z, fx = (c.lng + 180) / 360 * n, r = c.lat * Math.PI / 180, fy = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n;
            for (let dx = -hx; dx <= hx; dx++) for (let dy = -hy; dy <= hy; dy++) {
              const x = Math.floor(fx) + dx, y = Math.floor(fy) + dy; if (x < 0 || y < 0 || x >= n || y >= n) continue;
              const lng = (x + 0.5) / n * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 0.5) / n))) * 180 / Math.PI;
              pts.push([z, lat, lng]);
            }
          }
          for (const [z, lat, lng] of pts) for (const u of this.tileUrls([[lat, lng]], z, z, 0)) out.push(u);
        } catch (e) {}
        return [...new Set(out)];
      },
      /* 过热省电：3D 楼房整层不画、地图上的店名一律「少」（显卡和排字的负担都小很多）；降温后恢复 */
      setSaver(on) {
        on = !!on; if (on === !!st.saver) return; st.saver = on;
        try { if (map.getLayer('bz-3d')) map.setLayoutProperty('bz-3d', 'visibility', on || tr.fast ? 'none' : 'visible'); } catch (e) {}
        applyPoiFilter();
      },
      setPoiMode(o) { o = o || {}; let ch = false; if (o.dense && o.dense !== st.poiDense) { st.poiDense = o.dense; ch = true; } if ('drive' in o && !!o.drive !== !!st.poiDrive) { st.poiDrive = !!o.drive; ch = true; } if (ch) applyPoiFilter(); },
      /* 底图：ofm = OpenFreeMap（免费）/ tomtom = TomTom（用自己的密钥） */
      setBase(b) { b = b === 'tomtom' ? 'tomtom' : 'ofm'; if (b === st.base && st.baseApplied === b) return; st.base = b; applyTheme(true); },
      setRadar(url) { st.radar = url || null; applyRadar(); },
      setTraffic(on, key) {
        if (key !== st.traffic.key) { tMode = null; dropTraffic(); }               // 换了密钥：重新探测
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
