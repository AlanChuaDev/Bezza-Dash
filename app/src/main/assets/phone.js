/* 手机伴侣：车机 ⇄ 手机 app 同步，用「配对码」连接（像电视登录）。
   车机用 Firebase 的 REST 接口（不装原生套件）：
   ① 匿名登录拿到车机自己的身份  ② 写一组 6 位配对码  ③ 手机 app 输入配对码，把车机加进自己的车辆
   ④ 之后车机把位置、胎压写到 vehicles/{手机账号uid}/status，并接收手机发来的目的地。
   Firebase API Key 不用手填：编译时由 CI 写进 firebase-config.js（window.FB_CONFIG）。 */
var Phone = (function () {
  const CONF = window.FB_CONFIG || {};
  const KEY = CONF.key || '', PROJ = CONF.project || 'bezza-dash-8514b';
  const SIGNUP = 'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + encodeURIComponent(KEY);
  const REFRESH = 'https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(KEY);
  const DOCS = 'https://firestore.googleapis.com/v1/projects/' + PROJ + '/databases/(default)/documents/';
  const POLL_MS = 8000, CODE_TTL = 300000;

  let link = store.get('phoneLink', null);        // { refresh, uid（车机自己）, owner（手机账号 uid，配对后才有）}
  let sess = null, mode = link && link.owner ? 'connecting' : 'out';
  let pair = null, pairTimer = 0, cdTimer = 0, sheetOpen = false, menuOpen = false, confirmOff = 0;
  let lastOk = 0, failN = 0, err = '';
  let lastLoc = null, lastLocAt = 0, lastTires = '', lastTiresAt = 0, handledSent = '';

  const linked = () => !!(link && link.owner);
  const save = () => store.set('phoneLink', link);
  const tsv = ms => ({ timestampValue: new Date(ms).toISOString() });
  const num = v => ({ doubleValue: +v });
  const ago = ms => { const m = Math.floor((Date.now() - ms) / 60000); return m < 1 ? '刚刚' : m < 60 ? m + ' 分钟前' : Math.floor(m / 60) + ' 小时前'; };

  function friendly(e) {
    const m = String((e && e.message) || e);
    if (/PERMISSION_DENIED/.test(m)) return '没有权限：Firestore 规则还没发布，或手机已取消配对';
    if (/ADMIN_ONLY|OPERATION_NOT_ALLOWED/.test(m)) return 'Firebase 还没打开「匿名登录」';
    if (/API_KEY|API key/i.test(m)) return 'Firebase API Key 不对';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return '没有网络';
    return m;
  }

  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
    return j;
  }

  async function token() {
    if (sess && Date.now() < sess.exp) return sess;
    if (link && link.refresh) {
      const r = await fetch(REFRESH, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(link.refresh) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { sess = { token: j.id_token, uid: j.user_id, exp: Date.now() + (+j.expires_in || 3600) * 1000 - 120000 }; link.refresh = j.refresh_token || link.refresh; save(); return sess; }
      if (r.status !== 400) throw new Error('HTTP ' + r.status);
      link = null; save(); sess = null; mode = 'out';           // 车机身份失效（账号被删等）：重新配对
    }
    const j = await post(SIGNUP, { returnSecureToken: true });
    sess = { token: j.idToken, uid: j.localId, exp: Date.now() + (+j.expiresIn || 3600) * 1000 - 120000 };
    link = { refresh: j.refreshToken, uid: j.localId, owner: null }; save();
    return sess;
  }

  async function docs(method, path, body, qs) {
    await token();
    const r = await fetch(DOCS + path + (qs || ''), { method, headers: { 'Authorization': 'Bearer ' + sess.token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 404 && method === 'GET') return null;
    if (r.status === 401) sess = null;
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error((j.error && j.error.status) || ('HTTP ' + r.status)); }
    return method === 'DELETE' ? {} : r.json();
  }

  /* ---------- 配对 ---------- */
  function stopPair() { clearInterval(pairTimer); clearInterval(cdTimer); pairTimer = cdTimer = 0; }

  async function startPairing() {
    stopPair(); err = ''; pair = { code: '', exp: 0 }; paint();
    try {
      await token();
      for (let i = 0; i < 4; i++) {
        const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)), exp = Date.now() + CODE_TTL;
        try {
          await docs('POST', 'pairings', { fields: { carUid: { stringValue: sess.uid }, status: { stringValue: 'waiting' }, createdAt: tsv(Date.now()), expiresAt: tsv(exp) } }, '?documentId=' + code);
          pair = { code, exp }; break;
        } catch (e) { if (e.message !== 'ALREADY_EXISTS' || i === 3) throw e; }
      }
      pairTimer = setInterval(pairTick, 3000); cdTimer = setInterval(paint, 1000);
    } catch (e) { pair = null; err = friendly(e); }
    paint();
  }

  async function pairTick() {
    if (!pair || !pair.code) return;
    if (Date.now() > pair.exp) { startPairing(); return; }
    try {
      const d = await docs('GET', 'pairings/' + pair.code), f = d && d.fields;
      if (!f || !f.ownerUid || (f.status || {}).stringValue !== 'claimed') return;
      link.owner = f.ownerUid.stringValue; save();
      docs('DELETE', 'pairings/' + pair.code).catch(() => {});
      stopPair(); pair = null; sheetOpen = false; mode = 'connecting'; lastOk = 0; failN = 0; err = '';
      toast('已和手机配对'); fireReady();
    } catch (e) { err = friendly(e); }
    paint();
  }

  function closeSheet() {
    if (pair && pair.code) docs('DELETE', 'pairings/' + pair.code).catch(() => {});
    stopPair(); pair = null; sheetOpen = false; err = ''; paint();
  }

  function unlink() {
    link = null; save(); sess = null; mode = 'out'; menuOpen = false; confirmOff = 0; lastLoc = null; lastLocAt = 0; lastTiresAt = 0;
    paint();
  }

  /* ---------- 同步：位置、胎压、手机发来的目的地 ---------- */
  const status = name => 'vehicles/' + link.owner + '/status/' + name;

  const OFF_MS = 30000;   // 连续失败而且超过 30 秒没有任何一次成功才算离线（塞车时信号差，偶尔失败不要一直跳「离线」）
  function failed(e) { failN++; err = friendly(e); if (failN >= 3 && Date.now() - lastOk > OFF_MS) mode = 'off'; }
  function synced(fn) {
    let busy = false;
    return async function () {
      if (!linked() || busy) return;
      busy = true;
      try { await fn.apply(null, arguments); lastOk = Date.now(); failN = 0; err = ''; mode = 'on'; }
      catch (e) { failed(e); }
      finally { busy = false; paint(); }
    };
  }

  /* ---- 位置上传 + 停车判断 ----
     只写 location 文档里属于车机的栏位（updateMask）；手机写的 note（停在几楼哪根柱）永远不会被周期性上传抹掉。
     停车后只上传一次（parked:true），然后不再上传，直到又开起来（parked:false 并清掉 note）。 */
  const LOC_MASK = ['lat', 'lng', 'speed', 'heading', 'accuracy', 'updatedAt', 'parked'];

  async function writeLoc(kind, f, parkedAt) {
    if (!linked()) return false;
    try {
      const m = { lat: num(f.lat), lng: num(f.lng), speed: num(Math.max(0, f.speed || 0)), heading: num(f.heading || 0), updatedAt: tsv(Date.now()), parked: { booleanValue: kind === 'park' } };
      if (f.accuracy != null && isFinite(f.accuracy)) m.accuracy = num(f.accuracy);
      let mask = LOC_MASK;
      if (kind === 'park') { m.parkedAt = tsv(parkedAt || Date.now()); mask = LOC_MASK.concat('parkedAt'); }
      else if (kind === 'resume') mask = LOC_MASK.concat('parkedAt', 'note');    // 掩码里有、内容里没有 = 删掉这两栏
      await docs('PATCH', status('location'), { fields: m }, '?' + mask.map(x => 'updateMask.fieldPaths=' + x).join('&'));
      lastLoc = { lat: f.lat, lng: f.lng }; lastLocAt = Date.now();
      lastOk = Date.now(); failN = 0; err = ''; mode = 'on';
      return true;
    } catch (e) {
      failed(e);
      return false;
    }
  }

  /* PARK-BEGIN（纯逻辑：时间、档位、导航、存储、上传都从 env 进来，方便单元测试） */
  function makeParking(env) {
    const KMH = 1 / 3.6, V_STILL = 3 * KMH, V_FAST = 10 * KMH;
    const T_STILL = 180000, T_GEAR = 60000, T_ARRIVE = 20000, T_RESUME = 20000, ACC = 50;
    let P = env.load() || {};
    const CREEP_M = 60;   // 塞车慢慢挪：离开开始停的地方超过 60 米就不算停着
    let last = null, lastAt = 0, good = null, stillGood = null, stillAny = null, stillFrom = null, stillSince = 0, gearSince = 0, fastSince = 0;
    let navWas = false, lastDest = null, arrivedAt = 0, busy = false, retryAt = 0;
    if (P.parked && !P.parkedAt) P.parkedAt = env.now();
    const dist = (a, b) => Math.hypot((a.lat - b.lat) * 111000, (a.lng - b.lng) * 111000 * Math.cos(a.lat * Math.PI / 180));
    const okAcc = x => x.acc == null || x.acc <= ACC;

    function onFix(f) {
      if (!f || f.dr || !isFinite(f.lat) || !isFinite(f.lng)) return;
      const now = env.now();
      let v = f.speed != null && isFinite(f.speed) ? Math.max(0, f.speed) : null;
      if (v == null) v = last && now - lastAt >= 500 ? dist(last, f) / ((now - lastAt) / 1000) : 0;   // 没有车速就用位移推
      const x = { lat: f.lat, lng: f.lng, acc: f.accuracy != null && isFinite(f.accuracy) ? +f.accuracy : null, speed: v, heading: f.heading || 0, at: now };
      last = x; lastAt = now;
      if (okAcc(x)) good = x;                                       // bestFix：最近一次精度 ≤ 50 米的定位
      if (stillSince && stillFrom && okAcc(x) && dist(stillFrom, x) > CREEP_M) { stillSince = 0; stillGood = null; stillAny = null; stillFrom = null; }
      if (v < V_STILL) { stillAny = x; if (okAcc(x)) stillGood = x; if (!stillSince) { stillSince = now; stillFrom = okAcc(x) ? x : null; } else if (!stillFrom && okAcc(x)) stillFrom = x; }
      else if (v >= V_FAST) { stillSince = 0; stillGood = null; stillAny = null; stillFrom = null; }   // 3–10 km/h（走路速度）不重置：拿着平板走开也算车停在原地
      tick(true);
    }

    function send(kind) {
      const now = env.now();
      if (busy || now < retryAt) return;
      busy = true;
      const f = kind === 'park' ? { lat: P.lat, lng: P.lng, accuracy: P.acc, heading: P.hdg, speed: 0 } : { lat: last.lat, lng: last.lng, accuracy: last.acc, heading: last.heading, speed: last.speed };
      Promise.resolve(env.write(kind, f, P.parkedAt)).then(ok => ok, () => false).then(ok => {
        busy = false;
        if (!ok) { retryAt = env.now() + (kind === 'live' ? 60000 : 20000); return; }
        if (kind === 'park' && P.parked) { P.sent = true; env.save(P); }
        else if (kind === 'resume' && !P.parked) { P.resume = false; env.save(P); }
      });
    }

    function park(now, at) {
      const p = stillGood || (good && now - good.at < 600000 ? good : null) || stillAny || last;
      P = { parked: true, parkedAt: at, lat: p.lat, lng: p.lng, acc: p.acc, hdg: p.heading, sent: false, resume: false, acct: env.acct() };
      env.save(P);
      stillSince = gearSince = fastSince = arrivedAt = 0;
      send('park');
    }

    function resume() {
      P = { parked: false, resume: true, acct: env.acct() };
      env.save(P);
      stillSince = gearSince = fastSince = arrivedAt = 0; stillGood = stillAny = null;
    }

    function tick(fromFix) {
      const now = env.now();
      if (!last) return;
      const nv = env.nav() || {}, navOn = !!nv.active;
      if (navOn && nv.dest) lastDest = { lat: nv.dest[0], lng: nv.dest[1] };
      const navStart = navOn && !navWas, navEnd = !navOn && navWas;
      navWas = navOn;
      if (navEnd && lastDest && dist(last, lastDest) < 150) arrivedAt = now;    // 导航结束时人在目的地旁边 = 到达
      if (arrivedAt && now - arrivedAt > 600000) arrivedAt = 0;
      const stale = now - lastAt > 15000;
      const v = stale && last.speed < V_FAST ? 0 : last.speed;                    // GPS 断了（地下停车场）而且断之前很慢：当作没动
      if (v < V_STILL && !stillSince) { stillSince = Math.min(now, lastAt + 15000); stillAny = stillAny || last; }

      if (P.parked) {
        if (P.acct !== env.acct()) { P.acct = env.acct(); P.sent = false; env.save(P); }     // 换了账号：重传一次
        if (!P.sent) send('park');
        if (v >= V_FAST && !stale && okAcc(last)) fastSince = fastSince || now; else fastSince = 0;
        if (navStart || (fastSince && now - fastSince >= T_RESUME)) resume(); else return;
      }

      if (!P.parked) {
        if (env.gear() === 'P' && v < V_STILL) gearSince = gearSince || now; else gearSince = 0;
        const nearDest = !!lastDest && dist(last, lastDest) < 200;
        let at = 0;
        const engine = !!(env.engine && env.engine());                                                   // OBD 说引擎开着（塞车、等红灯）= 还没停好车
        if (stillSince && !engine && (!navOn || nearDest) && now - stillSince >= T_STILL) at = stillSince;  // 停满 3 分钟（导航中堵车、引擎开着都不算，除非已在目的地旁）
        else if (gearSince && now - gearSince >= T_GEAR) at = gearSince;                                   // P 挡满 1 分钟
        else if (arrivedAt && stillSince && now - stillSince >= T_ARRIVE) at = stillSince;                // 导航到达后停稳
        if (at) { park(now, at); return; }
        if (!fromFix || stale) return;
        if (P.resume) { send('resume'); return; }
        const moving = last.speed > 1, lastLL = env.lastLL(), since = now - env.lastAt();
        const moved = lastLL ? dist(last, lastLL) : 1e9;
        if (since >= (moving ? 15000 : 300000) && (moving || moved > 30 || since >= 300000)) send('live');
      }
    }
    /* 下车（蓝牙断开）：马上按停车处理，位置用最近一次好的定位；还没有任何定位就算了 */
    function leave(at) { if (P.parked || !last) return; park(env.now(), at || env.now()); }
    /* 蓝牙很快又连回来了（抖了一下）：撤销刚才的「已停车」，回到行驶中；下一次定位 / 5 秒检查会把「行驶中」传上去 */
    function back() { if (!P.parked) return false; resume(); return true; }
    return { onFix, tick, leave, back, state: () => ({ parked: !!P.parked, sent: !!P.sent, resume: !!P.resume, parkedAt: P.parkedAt, lat: P.lat, lng: P.lng, acc: P.acc }) };
  }
  /* PARK-END */

  const parking = makeParking({
    now: () => Date.now(),
    gear: () => (typeof S !== 'undefined' ? S.gear : null),
    nav: () => (typeof Nav !== 'undefined' ? { active: Nav.state === 'active', dest: Nav.dest && Nav.dest.ll } : null),
    load: () => store.get('phonePark', null),
    save: o => store.set('phonePark', o),
    acct: () => (link && link.owner) || '',                 // 配对的手机账号：换了账号就重传一次停车位置
    lastAt: () => lastLocAt, lastLL: () => lastLoc,
    write: writeLoc,
    engine: () => { try { return typeof Obd !== 'undefined' && Obd.fresh && Obd.fresh() && Obd.st !== 'demo' && !!Obd.d && Obd.d.rpm > 300; } catch (e) { return false; } }
  });

  function onFix(f) { if (linked()) parking.onFix(f); }
  setInterval(() => { if (linked()) parking.tick(false); }, 5000);

  /* 胎压：车机 S.tires（psi，键 fl fr rl rr）→ 云端 status/tirePressure
     pressuresPsi {FL,FR,RL,RR}（psi）、temperaturesC {FL…}（有胎温才写）、lowPsi / highPsi（车机设置里的提醒线）、recordedAt */
  function tireSnap() {
    const t = S.tires; if (!t) return null;
    const p = {}, T = {}, sensors = typeof Tpms !== 'undefined' && Tpms && Tpms.sensors ? Tpms.sensors : {}, now = Date.now();
    [['fl', 'FL'], ['fr', 'FR'], ['rl', 'RL'], ['rr', 'RR']].forEach(([k, K]) => { const v = parseFloat(t[k]); if (isFinite(v) && v >= 0 && v < 200) p[K] = Math.round(v * 10) / 10; });
    if (!Object.keys(p).length) return null;
    try {                                                                  // 胎温：传感器的 c（摄氏），按轮子对上；3 小时没更新就不要
      for (const id in sensors) {
        const s = sensors[id], w = Tpms.wheel(s), K = w && w.toUpperCase();
        if (K && p[K] != null && isFinite(s.c) && now - s.at < 3 * 3600e3) T[K] = Math.round(s.c);
      }
    } catch (e) {}
    return { p, T, low: +CFG.tireLow || 30, high: +CFG.tireHigh || 42 };
  }

  const TIRE_MASK = '?' + ['pressuresPsi', 'temperaturesC', 'lowPsi', 'highPsi', 'recordedAt'].map(x => 'updateMask.fieldPaths=' + x).join('&');
  const sendTires = synced(async (snap, sig) => {
    const m = {}, c = {};
    Object.keys(snap.p).forEach(K => { m[K] = num(snap.p[K]); });
    Object.keys(snap.T).forEach(K => { c[K] = num(snap.T[K]); });
    const f = { pressuresPsi: { mapValue: { fields: m } }, lowPsi: num(snap.low), highPsi: num(snap.high), recordedAt: tsv(Date.now()) };
    if (Object.keys(c).length) f.temperaturesC = { mapValue: { fields: c } };      // 不写 = 遮罩里的 temperaturesC 会被清掉，旧胎温不会残留
    await docs('PATCH', status('tirePressure'), { fields: f }, TIRE_MASK);       // 带遮罩：不会整份覆盖，别的栏位不受影响
    lastTires = sig; lastTiresAt = Date.now();                                    // 成功才记；失败的话下一轮会再试
  });

  let tiresTry = 0;
  function tiresTick() {
    if (!linked()) return;
    const snap = tireSnap(); if (!snap) return;
    const sig = JSON.stringify(snap), now = Date.now();
    if (now - tiresTry < 30000) return;                                            // 失败后不要每 8 秒重试
    if ((sig !== lastTires && now - lastTiresAt > 60000) || now - lastTiresAt > 600000) { tiresTry = now; sendTires(snap, sig); }   // 有变化最快 1 分钟一次；没变化也每 10 分钟刷新 recordedAt
  }

  /* 手机发来的地点：路线预览一出来，「开始导航」按钮里倒数 5 秒自动出发（点取消 / 碰预览上别的东西 = 不去，和语音导航一样） */
  const autoGo = () => {
    let n = 0; const t = setInterval(() => {
      if (++n > 80 || typeof GoCount === 'undefined') { clearInterval(t); return; }
      if (n > 2 && Nav.state === 'preview') { clearInterval(t); GoCount.arm(5); }
    }, 250);
  };
  const poll = synced(async () => {
    const d = await docs('GET', status('destinationQueue'));
    if (!d || !d.fields) return;
    const f = d.fields, st = (f.status || {}).stringValue, sent = (f.sentAt || {}).timestampValue || '';
    if (st !== 'pending' || !sent || sent === handledSent) return;
    handledSent = sent;
    if (Date.now() - Date.parse(sent) > 600000) return;
    const lat = f.lat || {}, lng = f.lng || {};
    const dest = { name: (f.address || {}).stringValue || '手机发来的目的地', lat: +(lat.doubleValue != null ? lat.doubleValue : lat.integerValue), lng: +(lng.doubleValue != null ? lng.doubleValue : lng.integerValue) };
    docs('PATCH', status('destinationQueue'), { fields: { status: { stringValue: 'received' } } }, '?updateMask.fieldPaths=status').catch(() => {});
    const rawText = (f.text || {}).stringValue;
    if (rawText && !isFinite(dest.lat)) {                                          // 手机直接转来的分享文字 / 链接：交给分享解析（和 ntfy 一样）
      if (typeof Share === 'undefined') return;
      const run = () => { toast('手机发来地点', 1800); Share.fromText(rawText); autoGo(); };
      if (Nav.state === 'active') Ask.show('手机发来目的地', (dest.name !== '手机发来的目的地' ? dest.name : '新的地点') + '\n正在导航中，要改去这里吗？', [{ t: '继续现在的导航', pri: true }, { t: '改去这里', run }]);
      else run();
      return;
    }
    if (!isFinite(dest.lat) || !isFinite(dest.lng)) return;
    const go = () => { if (Pages.cur !== 'map') Pages.go('map'); Nav.preview(dest.name, [dest.lat, dest.lng], '', null); autoGo(); };
    if (Nav.state === 'active') Ask.show('手机发来目的地', dest.name + '\n正在导航中，要改去这里吗？', [{ t: '继续现在的导航', pri: true }, { t: '改去这里', run: go }]);
    else { toast('手机发来：' + dest.name, 2200); go(); }
  });


  /* ---------- 给其它功能文件（phone-trips.js、phone-fuel.js、phone-maint.js …）用的接口 ---------- */
  const readyCbs = [];
  function fireReady() { readyCbs.forEach(fn => { try { fn(api); } catch (e) { console.error('Phone.ready', e); } }); }

  // JS 值 ⇄ Firestore REST 的 fields 格式。Date ⇄ timestampValue，整数 ⇄ integerValue
  function enc(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (v instanceof Date) return { timestampValue: v.toISOString() };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === 'string') return { stringValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
    const f = {}; Object.keys(v).forEach(k => { if (v[k] !== undefined) f[k] = enc(v[k]); });
    return { mapValue: { fields: f } };
  }
  function dec(x) {
    if ('stringValue' in x) return x.stringValue;
    if ('integerValue' in x) return Number(x.integerValue);
    if ('doubleValue' in x) return x.doubleValue;
    if ('booleanValue' in x) return x.booleanValue;
    if ('timestampValue' in x) return new Date(x.timestampValue);
    if ('arrayValue' in x) return (x.arrayValue.values || []).map(dec);
    if ('mapValue' in x) return decFields(x.mapValue.fields || {});
    return null;
  }
  function decFields(f) { const o = {}; Object.keys(f).forEach(k => { o[k] = dec(f[k]); }); return o; }
  const rel = p => 'vehicles/' + link.owner + '/' + p;

  const api = {
    linked,
    owner: () => (link && link.owner) || null,
    ready(fn) { readyCbs.push(fn); if (linked()) setTimeout(() => fn(api), 0); },
    guard: synced,                                  // 包一层：记录连接状态、同一个功能不会同时发两次
    // 读一份文件（path 相对于 vehicles/{手机账号}/），没有就回 null；回传 {id, ...栏位}
    async get(path) { const d = await docs('GET', rel(path)); return d && d.fields ? Object.assign({ id: d.name.split('/').pop() }, decFields(d.fields)) : null; },
    // 写一份文件。keys 只写这几个栏位（不给就整份覆盖）
    async set(path, obj, keys) {
      const k = keys || null, o = {}; Object.keys(obj).forEach(x => { if (!k || k.includes(x)) o[x] = obj[x]; });
      await docs('PATCH', rel(path), { fields: enc(o).mapValue.fields }, k ? '?' + k.map(x => 'updateMask.fieldPaths=' + encodeURIComponent(x)).join('&') : '');
    },
    // 在集合里新增一份（id 自动产生，或自己指定）
    async add(coll, obj, id) { const r = await docs('POST', rel(coll), { fields: enc(obj).mapValue.fields }, id ? '?documentId=' + encodeURIComponent(id) : ''); return r.name.split('/').pop(); },
    // 列出集合（最多 pageSize 笔，默认 100），回传 [{id, ...栏位}]
    async list(coll, pageSize) { const r = await docs('GET', rel(coll), null, '?pageSize=' + (pageSize || 100)); return (r && r.documents || []).map(d => Object.assign({ id: d.name.split('/').pop() }, decFields(d.fields || {}))); },
    async del(path) { await docs('DELETE', rel(path)); }
  };

  /* ---------- 界面：顶栏按钮 / 胶囊、账号卡、登录窗 ---------- */
  const ICON_USER = '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>';
  const el = (id, cls) => { const d = document.createElement('div'); d.id = id; if (cls) d.className = cls; document.body.appendChild(d); return d; };
  let btn, menu, sheet;

  function stat() {
    if (mode === 'connecting') return { t: '连接中…', c: '#f5a524', pulse: true };
    if (mode === 'off') return { t: '离线' + (lastOk ? ' · ' + ago(lastOk) : ''), c: '#8a94a1' };
    return { t: '已连接', c: '#2fd07a' };
  }

  /* 个人资料：手机 app 写在 vehicles/{uid}/status/profile，车机只读（启动读一次，之后每 60 秒），失败用缓存 */
  let profile = store.get('profile', null);
  function profView() {
    const p = profile || {}, nm = Array.from(String(p.name == null ? '' : p.name).trim()).slice(0, 8).join('') || '车主';
    let img = '';
    const id = Math.round(+p.avatarId);
    if (id >= 0 && id <= 9) img = 'avatars/av' + id + '.png';
    else if (id === -1 && typeof p.avatarImg === 'string' && p.avatarImg.length > 0 && p.avatarImg.length <= 30000 && /^[A-Za-z0-9+\/=\s]+$/.test(p.avatarImg)) img = 'data:image/jpeg;base64,' + p.avatarImg.replace(/\s+/g, '');
    return { name: nm, img };
  }
  async function loadProfile() {
    if (!linked()) return;
    try {
      const d = await api.get('status/profile'); if (!d) return;
      const n = { name: d.name, avatarId: d.avatarId, avatarImg: d.avatarImg, updatedAt: d.updatedAt };
      if (JSON.stringify(n) === JSON.stringify(profile)) return;
      profile = n; store.set('profile', n); paint();
    } catch (e) { /* 失败静默，继续用缓存 */ }
  }

  /* ---------- 手机 ⇄ 车机同步的设置和常去的地方 ---------- */
  // 搜索的国家：vehicles/{uid}/status/search {country, updatedAt(毫秒)}，谁改得晚听谁的
  async function syncCountry() {
    if (!linked() || typeof SEARCH_LAND === 'undefined') return;
    try {
      const d = await api.get('status/search'), at = +CFG.countryAt || 0, ra = d ? +d.updatedAt || 0 : 0;
      if (d && ra > at && SEARCH_LAND[d.country]) { CFG.country = d.country; CFG.countryAt = ra; saveCfg(); const sel = document.querySelector('select[data-in="country"]'); if (sel) sel.value = CFG.country; }
      else if (at > ra) await api.set('status/search', { country: SEARCH_LAND[CFG.country] ? CFG.country : 'my', updatedAt: at });
    } catch (e) { /* 没网络就下次再对 */ }
  }
  // 常去的地方（收藏）：和手机的 vehicles/{uid}/places 对齐。每个收藏记着云端编号 rid：
  // 有 rid 但云端没有了 = 手机删了，这里也删；车机上删的先记在 favDel，下次同步时去云端删
  let favBusy = false;
  const sameSpot = (a, b) => Math.abs(a[0] - b[0]) < 5e-5 && Math.abs(a[1] - b[1]) < 5e-5;
  async function syncFavs() {
    if (!linked() || favBusy || typeof Places === 'undefined') return;
    favBusy = true;
    try {
      const R = await api.list('places', 100), rmap = new Map(R.filter(r => isFinite(+r.lat) && isFinite(+r.lng)).map(r => [r.id, r]));
      let dels = store.get('favDel', []); const left = [];
      for (const id of dels) { try { await api.del('places/' + id); rmap.delete(id); } catch (e) { left.push(id); } }
      if (dels.length) store.set('favDel', left);
      const gone = new Set(left);
      const favs = Places.favs; let changed = false;
      for (let i = favs.length - 1; i >= 0; i--) if (favs[i].rid && !rmap.has(favs[i].rid)) { favs.splice(i, 1); changed = true; }   // 手机上删掉的
      for (const f of favs) {
        if (f.rid) { const r = rmap.get(f.rid); if (r && r.name && r.name !== f.name) { f.name = r.name; changed = true; } continue; }
        const m = [...rmap.values()].find(r => sameSpot([+r.lat, +r.lng], f.ll));
        if (m) f.rid = m.id;
        else {
          if (rmap.size >= 50) continue;
          const id = 'c' + Date.now() + Math.floor(Math.random() * 1000);
          await api.set('places/' + id, { id, name: String(f.name || '').slice(0, 60) || '未命名地点', address: String(f.sub || '').slice(0, 120), lat: +f.ll[0], lng: +f.ll[1], createdAt: Date.now() });
          f.rid = id; rmap.set(id, { id });
        }
        changed = true;
      }
      for (const r of rmap.values()) {                                                 // 手机上新加的
        if (gone.has(r.id) || !r.name || favs.some(f => f.rid === r.id)) continue;
        favs.push({ name: String(r.name), sub: String(r.address || ''), ll: [+(+r.lat).toFixed(6), +(+r.lng).toFixed(6)], rid: r.id }); changed = true;
      }
      if (changed) { store.set('favs', favs); if (Places.renderFav) Places.renderFav(); }
    } catch (e) { /* 没网络就下次再对 */ }
    favBusy = false;
  }
  // 搜索密钥（TomTom、HERE）和 HERE 用了几次：vehicles/{uid}/status/searchkeys，手机和车机共用同一份额度
  // 密钥谁改得晚听谁的（keysAt）；HERE 的次数两边取大的，免得各算各的超出免费额度
  async function syncKeys() {
    if (!linked() || typeof HERE === 'undefined') return;
    try {
      const d = await api.get('status/searchkeys') || {}, ra = +d.updatedAt || 0, at = +CFG.keysAt || 0;
      let write = false;
      if (ra > at && (typeof d.tomtomKey === 'string' || typeof d.hereKey === 'string')) {
        CFG.tomtomKey = String(d.tomtomKey || ''); CFG.hereKey = String(d.hereKey || ''); CFG.keysAt = ra; saveCfg();
        ['tomtomKey', 'hereKey'].forEach(k => { const i = document.querySelector('[data-in="' + k + '"]'); if (i) i.value = CFG[k]; });
        if (window.applyTraffic) applyTraffic();
      } else if (at > ra || (!ra && !at && (CFG.tomtomKey || CFG.hereKey))) { if (!at) { CFG.keysAt = Date.now(); saveCfg(); } write = true; }
      const day = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10), mon = new Date().toISOString().slice(0, 7);
      const u = HERE.use(), um = HERE.useM(), dn = d.hereDay === day ? +d.hereDayN || 0 : 0, mn = d.hereMonth === mon ? +d.hereMonthN || 0 : 0;
      if (dn > u.n) { u.n = dn; store.set('hUse', u); }
      if (mn > um.n) { um.n = mn; store.set('hUseM', um); }
      if (u.n > dn || um.n > mn || d.hereDay !== day || d.hereMonth !== mon) write = true;
      if (write) await api.set('status/searchkeys', { tomtomKey: CFG.tomtomKey || '', hereKey: CFG.hereKey || '', updatedAt: +CFG.keysAt || 0, hereDay: day, hereDayN: u.n, hereMonth: mon, hereMonthN: um.n });
    } catch (e) { /* 没网络就下次再对 */ }
  }
  // 常去的地方（车机自己记的、按去的次数排）：vehicles/{uid}/status/freq {items, gone, clr}
  // 两边合并：同一个地方次数取大、时间取新；「永远记住」(k) 的（用 HERE 找到的）有一边有就算；
  // 删掉的记在 gone，清空记在 clr，免得被另一边又加回来
  let freqBusy = false;
  async function syncFreq() {
    if (!linked() || freqBusy || typeof Places === 'undefined') return;
    freqBusy = true;
    try {
      const d = await api.get('status/freq') || {}, clr = Math.max(+d.clr || 0, +store.get('freqClr', 0) || 0);
      const gone = [];
      [].concat(d.gone || [], store.get('freqGone', [])).forEach(g => { if (g && isFinite(+g.la) && isFinite(+g.ln)) { const o = gone.find(x => sameSpot([x.la, x.ln], [+g.la, +g.ln])); if (o) o.t = Math.max(o.t, +g.t || 0); else gone.push({ la: +g.la, ln: +g.ln, t: +g.t || 0 }); } });
      gone.sort((a, b) => b.t - a.t); gone.length = Math.min(gone.length, 100);
      const dead = x => x.t <= clr || gone.some(g => g.t >= x.t && sameSpot([g.la, g.ln], x.ll));
      const out = [];
      const add = x => {
        if (!x || !x.ll || !isFinite(x.ll[0]) || !isFinite(x.ll[1]) || dead(x)) return;
        const o = out.find(y => Places.near(y, x));
        if (!o) { out.push({ name: x.name, sub: x.sub || '', ll: [x.ll[0], x.ll[1]], n: x.n, t: x.t, keep: x.keep ? 1 : 0, al: (x.al || []).slice(), t0: x.t }); return; }
        if (x.t > o.t) { o.name = x.name; if (x.sub) o.sub = x.sub; o.ll = [x.ll[0], x.ll[1]]; }
        o.n = Math.max(o.n, x.n); o.t = Math.max(o.t, x.t); if (x.keep) o.keep = 1;
        o.al = (x.t > o.t0 ? (x.al || []).concat(o.al) : (o.al || []).concat(x.al || [])).filter((a, i, arr) => a && arr.indexOf(a) === i).slice(0, 6);
      };
      (d.items || []).forEach(r => add({ name: String(r.name || ''), sub: String(r.sub || ''), ll: [+r.la, +r.ln], n: Math.max(1, +r.n || 1), t: +r.t || 0, keep: +r.k ? 1 : 0, al: Array.isArray(r.a) ? r.a.map(String) : [] }));
      Places.freq.forEach(x => add({ name: x.name, sub: x.sub, ll: x.ll, n: x.n, t: x.t, keep: x.keep, al: x.al }));
      out.forEach(o => { delete o.t0; if (!o.al || !o.al.length) delete o.al; });
      Places.freq = out; Places.trim(); store.set('placeFreq', Places.freq);
      const items = Places.freq.map(x => ({ name: String(x.name || '').slice(0, 80), sub: String(x.sub || '').slice(0, 120), la: +x.ll[0], ln: +x.ll[1], n: Math.round(x.n * 100) / 100, t: Math.round(x.t), k: x.keep ? 1 : 0, a: (x.al || []).slice(0, 6) }));
      const sig = JSON.stringify([items.map(i => [i.la, i.ln, i.n, i.t, i.k, (i.a || []).join('|')]), gone.map(g => [g.la, g.ln, g.t]), clr]);
      const rsig = JSON.stringify([(d.items || []).map(i => [+i.la, +i.ln, +i.n, +i.t, +i.k ? 1 : 0, (Array.isArray(i.a) ? i.a : []).join('|')]), (d.gone || []).map(g => [+g.la, +g.ln, +g.t]), +d.clr || 0]);
      store.set('freqGone', gone.filter(g => g.t > Date.now() - 864e5 * 30));
      if (sig !== rsig) await api.set('status/freq', { items, gone, clr, updatedAt: Date.now() });
    } catch (e) { /* 没网络就下次再对 */ }
    freqBusy = false;
  }
  const syncShared = () => { syncCountry(); syncFavs(); syncKeys(); syncFreq(); };

  function paint() {
    if (!btn) return;
    if (!linked()) { btn.className = 'phbtn'; btn.innerHTML = ICON_USER + '登录'; }
    else {
      const s = stat();
      btn.className = 'phbtn in';
      const pv = profView();
      btn.innerHTML = '<span class="av">' + (pv.img ? '<img src="' + esc(pv.img) + '" alt="">' : ICON_USER) + '</span><span class="tx"><b>' + esc(pv.name) + '</b><span><i class="dot' + (s.pulse ? ' pulse' : '') + '" style="background:' + s.c + '"></i>' + esc(s.t) + '</span></span>';
    }
    menu.classList.toggle('show', menuOpen && linked());
    if (menuOpen && linked()) {
      const s = stat();
      menu.innerHTML = '<b>' + esc(profView().name) + '</b><small>已和手机 app 配对</small><hr>'
        + '<div class="r"><span>连接</span><span>' + esc(s.t) + '</span></div>'
        + '<div class="r"><span>位置上次上传</span><span>' + (lastLocAt ? ago(lastLocAt) : '--') + '</span></div>'
        + '<div class="r"><span>胎压上次上传</span><span>' + (lastTiresAt ? ago(lastTiresAt) : '--') + '</span></div>'
        + (err ? '<p class="e">' + esc(err) + '</p>' : '')
        + '<button class="off" id="phOff">' + (confirmOff ? '确定断开？再点一次' : '断开配对') + '</button>';
    }
    sheet.classList.toggle('show', sheetOpen);
    if (!sheetOpen) return;
    let body;
    if (!KEY) body = '<p class="e">这个版本没有带 Firebase 配置。到 GitHub 仓库设置 FIREBASE_API_KEY 后重新编译。</p>';
    else if (pair && pair.code) {
      const left = Math.max(0, Math.round((pair.exp - Date.now()) / 1000));
      body = '<p class="sub">在手机 app 里输入这组数字，车机就和手机连上了</p>'
        + '<div class="code">' + pair.code.slice(0, 3) + ' ' + pair.code.slice(3) + '</div>'
        + '<div class="wait"><i class="dot pulse" style="background:#f5a524"></i>等待手机确认 · ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + ' 后失效</div>'
        + '<div class="how">手机 app：「找车」页右上角 → 连接车机 → 输入配对码。<br>车机上不用输入邮箱、密码，也不用填 API Key。</div>';
    } else body = (err ? '<p class="e">' + esc(err) + '</p>' : '<p class="sub">正在生成配对码…</p>') + (err ? '<button id="phNew">再试一次</button>' : '');
    sheet.innerHTML = '<div class="card glass"><div class="hd"><b>登录 Bezza</b><button class="x" id="phClose" aria-label="关闭">×</button></div>' + body + (pair && pair.code ? '<button id="phNew">换一组</button>' : '') + '</div>';
  }

  function onBtn() {
    if (linked()) { menuOpen = !menuOpen; confirmOff = 0; paint(); return; }
    sheetOpen = true; startPairing();
  }

  function onClick(e) {
    const id = e.target.closest('[id]') && e.target.closest('[id]').id;
    if (id === 'phClose' || e.target === sheet) closeSheet();
    else if (id === 'phNew') startPairing();
    else if (id === 'phOff') {
      if (confirmOff) { unlink(); return; }
      confirmOff = setTimeout(() => { confirmOff = 0; paint(); }, 4000); paint();
    } else if (menuOpen && !menu.contains(e.target) && !btn.contains(e.target)) { menuOpen = false; paint(); }
  }

  function start() {
    btn = document.getElementById('phBtn'); if (!btn) return;
    menu = el('phMenu', 'glass'); sheet = el('phSheet');
    btn.addEventListener('click', onBtn);
    document.addEventListener('click', onClick);
    if (typeof GPS !== 'undefined') GPS.onFix(onFix);
    /* 平板连着车子的蓝牙（人在车上、用得到）时，每 2 秒看一次手机有没有发地点来，发了很快就弹出来；
       没连着（停在家里、闲置）还是每 8 秒一次，省 Firebase 的免费读取额度（一天约 5 万次） */
    const carOn = () => { try { const c = typeof CarBt !== 'undefined' && CarBt.state && CarBt.state(); return !!(c && c.known && c.on); } catch (e) { return false; } };
    setInterval(() => { if (linked() && carOn()) poll(); }, 2000);
    setInterval(() => { if (linked()) { if (!carOn()) poll(); tiresTick(); } }, POLL_MS);
    setInterval(paint, 20000);
    setInterval(loadProfile, 60000);
    setInterval(syncShared, 60000);
    paint();
    if (linked()) { fireReady(); loadProfile(); syncShared(); }
  }

  /* 车机已经用 ntfy 推过「已停好车？」（at = 那次蓝牙断开的时间，毫秒）：记在 location 的 parkPromptAt，
     手机 app 的后台兜底检查看到就不再重复提醒。只写这一栏，失败就算了（手机最多多提醒一次）。 */
  function parkPrompted(at) {
    if (!linked() || !at) return Promise.resolve(false);
    return docs('PATCH', status('location'), { fields: { parkPromptAt: { integerValue: String(Math.round(at)) } } }, '?updateMask.fieldPaths=parkPromptAt')
      .then(() => true, () => false);
  }

  return { start, api, sync: syncShared, carLeft: at => { if (linked()) parking.leave(at); }, carBack: () => { if (linked()) return parking.back(); return false; }, parkPrompted };
})();
Phone.start();
