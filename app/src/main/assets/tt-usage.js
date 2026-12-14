/* TomTom 用量：车机自己数今天用了多少次，快用完就自动退回免费的（OpenFreeMap 地图、OSRM 路线、OpenStreetMap 搜索）。
   · 两个数分开算：api = 路线、搜索、路况这些「问一次算一次」的；tile = 地图图块（底图、路况图块、样式、字体、图标）
   · 按车机当地日期算「今天」，隔天清零；存在 store 的 ttUse 里（{ d 日期, api, tile, w 已提醒 80%, f 已提醒用完 }）
   · 上限 CFG.ttCap（默认 2500）/ CFG.ttTileCap（默认 50000）：只是车机这边的估计，真正额度以 TomTom 官网为准
   · 用到 80% 提醒一次；用到 90%（CFG.ttAutoOfm 没关）→ 那一类当天不再用 TomTom
   · 这个文件要排在 app.js 前面（地图一建好就要问「现在用哪个底图」），所以 CFG / store / MapView 都是用到时才去拿
   TTUseCore 是纯函数（node 测试直接用），TTUse 是接到页面上的部分。 */
(function (root) {
  'use strict';
  const WARN = 0.8, FULL = 0.9;
  const Core = {
    WARN, FULL,
    /* 这个网址算哪一类：不是 TomTom → null；地图显示相关 → 'tile'；其余 → 'api' */
    kind(url) {
      const m = /^https:\/\/api\.tomtom\.com\/([^?#]*)/.exec(String(url || '')); if (!m) return null;
      return /^(maps?|style|traffic\/map)\//.test(m[1]) ? 'tile' : 'api';
    },
    dayKey(t) { const d = new Date(t), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); },
    /* 读出来的记录：不是今天的（或坏掉的）就从 0 开始 */
    fresh(saved, day) {
      const s = saved && typeof saved === 'object' && saved.d === day ? saved : null, n = v => Math.max(0, Math.floor(+v) || 0);
      return { d: day, api: s ? n(s.api) : 0, tile: s ? n(s.tile) : 0, w: Object.assign({}, s && s.w), f: Object.assign({}, s && s.f) };
    },
    add(st, kind, n) { if (kind === 'api' || kind === 'tile') st[kind] += n == null ? 1 : n; return st; },
    caps(cfg) { cfg = cfg || {}; const c = (v, d) => +v > 0 ? Math.floor(+v) : d; return { api: c(cfg.ttCap, 2500), tile: c(cfg.ttTileCap, 50000) }; },
    ratio(n, cap) { return cap > 0 ? n / cap : 0; },
    level(n, cap) { const r = this.ratio(n, cap); return r >= FULL ? 'full' : r >= WARN ? 'warn' : 'ok'; },
    auto(cfg) { return !cfg || cfg.ttAutoOfm !== false; },
    /* 这一类今天是不是该停用 TomTom 了 */
    blocked(st, kind, cfg) { return this.auto(cfg) && this.level(st[kind], this.caps(cfg)[kind]) === 'full'; },
    /* 该弹的提醒（每类每天各一次；一下子跳到 90% 就只弹「用完」）。会在 st 上记下已经提醒过 */
    events(st, cfg) {
      const out = [], caps = this.caps(cfg), auto = this.auto(cfg);
      ['api', 'tile'].forEach(k => {
        const lv = this.level(st[k], caps[k]);
        if (lv === 'full' && auto) { if (!st.f[k]) { st.f[k] = 1; st.w[k] = 1; out.push({ type: 'full', kind: k, n: st[k], cap: caps[k] }); } }
        else if (lv !== 'ok' && !st.w[k]) { st.w[k] = 1; out.push({ type: 'warn', kind: k, n: st[k], cap: caps[k], auto }); }
      });
      return out;
    },
    num(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); },
    color(n, cap) { return { ok: '#3ddc97', warn: '#ffb340', full: '#ff6b6b' }[this.level(n, cap)]; },
    text(ev) {
      const xy = '（' + this.num(ev.n) + ' / ' + this.num(ev.cap) + '）', tile = ev.kind === 'tile';
      if (ev.type === 'full') return tile ? 'TomTom 今天用完了，已改用 OpenFreeMap 地图，明天自动恢复' : 'TomTom 路线和搜索今天用完了，已改用免费的路线和搜索，明天自动恢复';
      const pct = Math.floor(this.ratio(ev.n, ev.cap) * 100) + '%';
      if (!ev.auto) return 'TomTom ' + (tile ? '地图图块' : '路线和搜索') + '今天已用 ' + pct + xy + '，自动改用 OpenFreeMap 已关掉，小心超出免费额度';
      return tile ? 'TomTom 今天已用 ' + pct + xy + '，再用下去会自动改用 OpenFreeMap，导航不受影响'
        : 'TomTom 路线和搜索今天已用 ' + pct + xy + '，再用下去会自动改用免费的路线和搜索，导航不受影响';
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  root.TTUseCore = Core;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  let st = null, loaded = false, dirty = false, was = { api: false, tile: false }, fixing = false;
  const cfg = () => { try { return CFG; } catch (e) { return {}; } };                 // app.js 还没跑到时拿不到，当成默认
  const say = (m, ms) => { try { toast(m, ms || 6000); } catch (e) {} };
  const map = () => { try { return MapView && MapView.setBase ? MapView : null; } catch (e) { return null; } };
  function state() {
    const day = Core.dayKey(Date.now());
    if (st && st.d === day && loaded) return st;
    let sv = null, ok = true; try { sv = store.get('ttUse', null); } catch (e) { ok = false; }   // app.js 还没跑到：先在内存里数，等读得到存盘再合起来
    if (st && st.d === day) { if (ok) { const f = Core.fresh(sv, day); f.api += st.api; f.tile += st.tile; st = f; loaded = true; } return st; }
    st = Core.fresh(sv, day); loaded = ok; return st;
  }
  function save() { if (!dirty || !loaded) return; dirty = false; try { store.set('ttUse', st); } catch (e) {} }
  /* 底图 / 路况图块照现在的状况重新套一次 */
  function applyMap() { setTimeout(() => { const m = map(); if (!m) return; try { m.setBase(TTUse.base()); applyTraffic(); } catch (e) {} }, 0); }
  function check() {
    const s = state(), c = cfg(), evs = Core.events(s, c);
    if (evs.length) { dirty = true; save(); evs.forEach(ev => say(Core.text(ev), 7000)); }
    const now = { api: Core.blocked(s, 'api', c), tile: Core.blocked(s, 'tile', c) };
    if (now.tile !== was.tile) applyMap();
    if (now.api !== was.api) setTimeout(() => { try { Incidents.refresh(true); } catch (e) {} }, 0);
    was = now;
  }
  const TTUse = {
    count(kind, n) { if (kind !== 'api' && kind !== 'tile') return; Core.add(state(), kind, n); dirty = true; check(); },
    onUrl(url) { const k = Core.kind(url); if (k) this.count(k); },
    use() { const s = state(); return { d: s.d, api: s.api, tile: s.tile }; },
    apiOk() { return !Core.blocked(state(), 'api', cfg()); },
    tilesOk() { return !Core.blocked(state(), 'tile', cfg()); },
    /* 现在该用哪个底图 */
    base() { const c = cfg(); return c.mapBase === 'tomtom' && c.tomtomKey && this.tilesOk() ? 'tomtom' : 'ofm'; },
    settingsHtml(sw, sl) {
      const row = (id, sub) => '<div class="sline"><div class="lb" style="flex:1"><span id="' + id + '"></span><small>' + sub + '</small>'
        + '<div style="height:.7vh;max-width:42vh;margin-top:.7vh;border-radius:1vh;background:var(--edge);overflow:hidden"><i id="' + id + 'Bar" style="display:block;height:100%;width:0;border-radius:1vh;transition:width .3s"></i></div></div></div>';
      return row('ttUseA', '路线、搜索、路况，不含地图图块') + row('ttUseT', '车机自己数的，以 TomTom 网站为准')
        + sl('ttCap', 'TomTom 每天上限：路线、搜索、路况<small>免费额度大概每天 2,500 次，可能会改，以 TomTom 官网为准</small>', [['1000', '1,000 次'], ['2500', '2,500 次'], ['5000', '5,000 次'], ['10000', '10,000 次']])
        + sl('ttTileCap', 'TomTom 每天上限：地图图块<small>免费额度大概每天 50,000 块，可能会改，以 TomTom 官网为准</small>', [['25000', '25,000 块'], ['50000', '50,000 块'], ['100000', '100,000 块']])
        + sw('ttAutoOfm', '用到 90% 自动改用 OpenFreeMap', '地图图块用到上限的 90% 就改用 OpenFreeMap 地图；路线、搜索、路况用到 90% 就改用免费的。导航不受影响，明天自动恢复');
    },
    paint() {
      const a = document.getElementById('ttUseA'); if (!a) return;
      const s = state(), c = Core.caps(cfg()), t = document.getElementById('ttUseT');
      const bar = (id, n, cap) => { const b = document.getElementById(id); if (b) { b.style.width = Math.min(100, Core.ratio(n, cap) * 100).toFixed(1) + '%'; b.style.background = Core.color(n, cap); b.dataset.lv = Core.level(n, cap); } };
      const stop = k => Core.blocked(s, k, cfg()) ? '（今天先不用了）' : '';
      a.textContent = '今天用了 ' + Core.num(s.api) + ' / ' + Core.num(c.api) + ' 次' + stop('api');
      if (t) t.textContent = '地图图块 今天 ' + Core.num(s.tile) + ' / ' + Core.num(c.tile) + stop('tile');
      bar('ttUseABar', s.api, c.api); bar('ttUseTBar', s.tile, c.tile);
    },
    /* 每 2 秒：存盘、过了半夜清零并换回 TomTom、设置里改了上限 / 开关马上生效、设置页的数字更新 */
    tick() {
      const day = st && st.d, s = state();
      if (day && day !== s.d) { dirty = true; if (was.api || was.tile) say('新的一天，TomTom 可以用了', 4000); }
      const before = was.tile; check(); save();
      const m = map();   // 今天已经不用 TomTom 底图了，却又被换成 TomTom（例如在设置里选了）→ 换回来，说一声
      if (m && before && !this.tilesOk() && m.state && m.state.base === 'tomtom' && !fixing) { fixing = true; say('TomTom 地图图块今天快用完了，先用 OpenFreeMap，明天自动恢复', 5000); applyMap(); setTimeout(() => { fixing = false; }, 3000); }
      this.paint();
    },
    _reset() { st = null; loaded = false; dirty = false; was = { api: false, tile: false }; }
  };
  root.TTUse = TTUse;

  /* 网页发出去的 TomTom 请求（路线、搜索、路况事件…）在这里数；地图图块由 map-gl.js 的 transformRequest 数，这里不重复算 */
  const rawFetch = window.fetch;
  if (rawFetch) window.fetch = function (input, init) {
    try { const u = typeof input === 'string' ? input : input && input.url; if (Core.kind(u) === 'api') TTUse.count('api'); } catch (e) {}
    return rawFetch.apply(window, arguments);
  };
  setTimeout(() => { was = { api: !TTUse.apiOk(), tile: !TTUse.tilesOk() }; }, 0);
  setInterval(() => { try { TTUse.tick(); } catch (e) {} }, 2000);
  window.addEventListener('pagehide', save);
})(typeof window !== 'undefined' ? window : globalThis);
