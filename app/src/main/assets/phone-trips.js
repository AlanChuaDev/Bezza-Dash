/* 手机伴侣 · 行程：车机把「已经跑完」的行程上传到 vehicles/{手机账号uid}/trips，手机 app 的「行程记录」页读这里。
   · 数据来源：app.js 的 Drives.list（跑完的行程；进行中的 Drives.cur 绝不上传）
   · 文件编号 = 行程自己的 id（'d' + 出发时间），重试或重复上传只会覆盖同一份，不会变两份
   · 第一次连上手机：上传最近 30 趟；之后每 60 秒看一次有没有新跑完的
   · 已上传的编号记在 store 的 phoneTripsSent（按手机账号分开记，换手机账号就重来） */
var PhoneTrips = (function () {
  const TICK_MS = 60000, FIRST_N = 30, SENT_CAP = 500, BATCH = 10, NAME_WAIT = 90000, MAX_BACKOFF = 600000;
  const KEY = 'phoneTripsSent';
  const seen = {};            // 行程 id -> 第一次在列表里看到的时间（等起点 / 终点名字查出来）
  let backoff = 0, nextAt = 0, timer = 0, started = false;

  const fin = x => typeof x === 'number' && isFinite(x);
  const r = (x, n) => { const m = Math.pow(10, n); return Math.round(x * m) / m; };

  /* 起点 / 终点名字：车机查到的名字优先（住宅、公司、收藏、反查地名），没有就用坐标 */
  function place(c, k) {
    let n = c[k + 'Name'];
    if (!n && typeof Drives !== 'undefined' && Drives.known) { try { n = Drives.known(c[k + 'LL']); } catch (e) {} }
    if (n) return String(n);
    const ll = c[k + 'LL'];
    return ll && fin(ll[0]) && fin(ll[1]) ? ll[0].toFixed(4) + ', ' + ll[1].toFixed(4) : '';
  }

  /* 行驶轨迹：Drives 每 25 米记一个点 [lat,lng]。Firestore 不收数组套数组，所以摊平成 [lat,lng,lat,lng…]，最多 300 个点 */
  function route(c) {
    const a = (c.pts || []).filter(p => p && fin(p[0]) && fin(p[1]));
    if (a.length < 2) return null;
    const step = Math.max(1, Math.ceil(a.length / 300)), out = [];
    for (let i = 0; i < a.length; i += step) out.push(r(a[i][0], 5), r(a[i][1], 5));
    const z = a[a.length - 1]; if (out[out.length - 2] !== r(z[0], 5) || out[out.length - 1] !== r(z[1], 5)) out.push(r(z[0], 5), r(z[1], 5));
    return out;
  }

  /* 一趟行程 -> 要写进云端的栏位；数据不像一趟完整的行程就回 null */
  function map(c) {
    if (!c || !c.id || !fin(c.start) || !fin(c.dist) || c.dist <= 0) return null;
    const end = fin(c.end) ? c.end : c.lastMove;
    if (!fin(end) || end < c.start) return null;
    const km = c.dist / 1000, cons = +(typeof CFG !== 'undefined' && CFG.fuelCons) || 5.5;
    const litres = fin(c.fuelL) ? c.fuelL : km / 100 * cons;
    let price = fin(c.price) && c.price > 0 ? c.price : 0;
    if (!price && typeof FuelPrice !== 'undefined') { try { price = +FuelPrice.price() || 0; } catch (e) {} }
    const cost = fin(c.cost) ? c.cost : litres * price;
    const o = {
      startAddress: place(c, 'start'), endAddress: place(c, 'end'),
      date: new Date(c.start),
      distanceKm: r(km, 2), durationMinutes: Math.max(1, Math.round((end - c.start) / 60000)),
      fuelUsedLitres: r(litres, 2), costRM: r(cost, 2)
    };
    if (fin(c.moveMs) && c.moveMs > 30000) o.avgSpeedKmh = r(km / (c.moveMs / 3600000), 1);
    if (fin(c.max) && c.max > 0) o.maxSpeedKmh = Math.round(c.max);
    const ll = (k, a, b) => { const p = c[k]; if (p && fin(p[0]) && fin(p[1])) { o[a] = p[0]; o[b] = p[1]; } };
    ll('startLL', 'startLat', 'startLng'); ll('endLL', 'endLat', 'endLng');
    o.endTime = new Date(end);
    o.fuelFromObd = !!c.fuelObd;
    if (fin(c.score)) o.driveScore = Math.round(c.score);
    const rt = route(c); if (rt) o.routePts = rt;
    return o;
  }

  function load(owner) {
    const s = store.get(KEY, null);
    if (s && !Array.isArray(s) && s.owner === owner && Array.isArray(s.ids)) return s;
    return { owner, ids: [], from: null };
  }
  const save = s => { if (s.ids.length > SENT_CAP) s.ids = s.ids.slice(-SENT_CAP); store.set(KEY, s); };

  /* 跑完、而且名字查好了（或等够久了）的行程，从旧到新 */
  function pending(st, now) {
    const list = (typeof Drives !== 'undefined' && Drives.list || []).filter(c => c && c !== Drives.cur && c.id && !(Drives.cur && Drives.cur.id === c.id) && map(c));
    list.sort((a, b) => a.start - b.start);
    if (st.from == null) {                       // 第一次：只取最近 FIRST_N 趟
      const first = list.slice(-FIRST_N);
      st.from = first.length ? first[0].start : now;
    }
    return list.filter(c => {
      if (c.start < st.from || st.ids.indexOf(c.id) >= 0) return false;
      if (!seen[c.id]) seen[c.id] = now;
      const named = c.startName && c.endName;
      return named || now - seen[c.id] >= NAME_WAIT || now - (c.end || c.start) > 15 * 60000;
    });
  }

  let api = null, failed = false, guarded = null;
  async function upload() {
    const owner = api.owner(), st = load(owner), todo = pending(st, Date.now()).slice(0, BATCH);
    if (!todo.length) { save(st); await backfill(st); return; }
    for (const c of todo) {
      try { await api.add('trips', map(c), c.id); }
      catch (e) {
        if (!/ALREADY_EXISTS/.test(String(e && e.message))) { save(st); failed = true; throw e; }   // guard 会记下连接状态；这里记失败，下一轮再试
      }
      st.ids.push(c.id); st.routed = st.routed || []; st.routed.push(c.id); save(st);              // 已经在云端 = 当作成功
    }
    await backfill(st);
  }

  /* 旧版本已经上传过、但没有轨迹的行程：每轮补 5 趟（只写 routePts 这一栏） */
  async function backfill(st) {
    st.routed = st.routed || [];
    const byId = {}; (typeof Drives !== 'undefined' && Drives.list || []).forEach(c => { if (c && c.id) byId[c.id] = c; });
    const todo = st.ids.filter(id => st.routed.indexOf(id) < 0).slice(0, 5);
    for (const id of todo) {
      const c = byId[id], rt = c && route(c);
      if (rt) { try { await api.set('trips/' + id, { routePts: rt }, ['routePts']); } catch (e) { if (!/NOT_FOUND/.test(String(e && e.message))) { failed = true; throw e; } } }
      st.routed.push(id); save(st);
    }
    if (st.routed.length > SENT_CAP) { st.routed = st.routed.slice(-SENT_CAP); save(st); }
  }

  /* 每分钟一次。失败后退避：1、2、4、8、10 分钟，不会一直敲服务器 */
  async function tick() {
    const now = Date.now();
    if (!api || !api.linked() || now < nextAt) return;
    failed = false;
    if (!guarded) guarded = api.guard(upload);
    await guarded();
    if (failed) { backoff = Math.min(MAX_BACKOFF, backoff ? backoff * 2 : TICK_MS); nextAt = now + backoff; }
    else { backoff = 0; nextAt = 0; }
  }

  function start(a) {
    api = a; if (started) return; started = true;
    tick(); timer = setInterval(tick, TICK_MS);
  }

  Phone.api.ready(start);
  return { map, route, pending, tick, _state: () => ({ backoff, nextAt, seen }) };
})();
