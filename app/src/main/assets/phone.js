/* 手机伴侣：车机 ⇄ 手机 app 同步。
   用 Firebase 的 REST 接口（不装原生套件）：邮箱密码登录 → 写位置/胎压到 Firestore → 轮询手机发来的目的地。
   资料位置：vehicles/{登录账号uid}/status/{location|tirePressure|destinationQueue}，和手机 app 的 FirestoreService 一致。 */
var Phone = (function () {
  const FS = 'https://firestore.googleapis.com/v1/';
  const AUTH = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=';
  const REFRESH = 'https://securetoken.googleapis.com/v1/token?key=';
  const POLL_MS = 8000;
  let sess = null, sigIn = '', busy = false, state = '未设置', lastLoc = null, lastLocAt = 0, lastTires = '', lastTiresAt = 0, handledSent = '', failAt = 0;

  const cfg = () => ({ key: (CFG.fbKey || '').trim(), proj: (CFG.fbProject || '').trim(), mail: (CFG.fbEmail || '').trim(), pass: CFG.fbPass || '' });
  const on = () => { const c = cfg(); return !!(CFG.fbOn && c.key && c.proj && c.mail && c.pass); };
  const setState = s => { state = s; const e = document.getElementById('phoneState'); if (e) e.textContent = s; };

  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
    return j;
  }

  async function login() {
    const c = cfg();
    const j = await post(AUTH + encodeURIComponent(c.key), { email: c.mail, password: c.pass, returnSecureToken: true });
    sess = { token: j.idToken, refresh: j.refreshToken, uid: j.localId, exp: Date.now() + (+j.expiresIn || 3600) * 1000 - 120000 };
    return sess;
  }

  async function token() {
    if (!sess) await login();
    else if (Date.now() > sess.exp) {
      try {
        const r = await fetch(REFRESH + encodeURIComponent(cfg().key), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(sess.refresh) });
        const j = await r.json();
        if (!r.ok) throw new Error('refresh');
        sess = { token: j.id_token, refresh: j.refresh_token, uid: j.user_id, exp: Date.now() + (+j.expires_in || 3600) * 1000 - 120000 };
      } catch (e) { sess = null; await login(); }
    }
    return sess;
  }

  const docUrl = name => FS + 'projects/' + encodeURIComponent(cfg().proj) + '/databases/(default)/documents/vehicles/' + sess.uid + '/status/' + name;
  const num = v => ({ doubleValue: +v });
  const ts = () => ({ timestampValue: new Date().toISOString() });

  async function api(method, name, body, mask) {
    await token();
    const url = docUrl(name) + (mask ? '?' + mask.map(m => 'updateMask.fieldPaths=' + m).join('&') : '');
    const r = await fetch(url, { method, headers: { 'Authorization': 'Bearer ' + sess.token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 404 && method === 'GET') return null;
    if (r.status === 401) sess = null;
    if (!r.ok) throw new Error('云端 ' + r.status);
    return r.json();
  }

  function guard(fn) {
    return async function () {
      if (!on() || busy) return;
      busy = true;
      try { await fn.apply(null, arguments); if (state !== '已连接') setState('已连接'); failAt = 0; }
      catch (e) { failAt = failAt || Date.now(); setState(/INVALID|EMAIL|PASSWORD|API_KEY|CREDENTIAL/i.test(e.message) ? '登录失败：邮箱、密码或 API Key 不对' : '连不上云端（' + e.message + '）'); }
      finally { busy = false; }
    };
  }

  /* ---- 位置上传 + 停车判断 ----
     只写 location 文档里属于车机的栏位（updateMask）；手机写的 note（停在几楼哪根柱）永远不会被周期性上传抹掉。
     停车后只上传一次（parked:true），然后不再上传，直到又开起来（parked:false 并清掉 note）。 */
  const LOC_MASK = ['lat', 'lng', 'speed', 'heading', 'accuracy', 'updatedAt', 'parked'];

  async function writeLoc(kind, f, parkedAt) {
    if (!on()) return false;
    try {
      const m = { lat: num(f.lat), lng: num(f.lng), speed: num(Math.max(0, f.speed || 0)), heading: num(f.heading || 0), updatedAt: ts(), parked: { booleanValue: kind === 'park' } };
      if (f.accuracy != null && isFinite(f.accuracy)) m.accuracy = num(f.accuracy);
      let mask = LOC_MASK;
      if (kind === 'park') { m.parkedAt = { timestampValue: new Date(parkedAt || Date.now()).toISOString() }; mask = LOC_MASK.concat('parkedAt'); }
      else if (kind === 'resume') mask = LOC_MASK.concat('parkedAt', 'note');    // 掩码里有、内容里没有 = 删掉这两栏
      await api('PATCH', 'location', { fields: m }, mask);
      lastLoc = { lat: f.lat, lng: f.lng }; lastLocAt = Date.now();
      if (state !== '已连接') setState('已连接');
      failAt = 0;
      return true;
    } catch (e) {
      failAt = failAt || Date.now();
      setState(/INVALID|EMAIL|PASSWORD|API_KEY|CREDENTIAL/i.test(e.message) ? '登录失败：邮箱、密码或 API Key 不对' : '连不上云端（' + e.message + '）');
      return false;
    }
  }

  /* PARK-BEGIN（纯逻辑：时间、档位、导航、存储、上传都从 env 进来，方便单元测试） */
  function makeParking(env) {
    const KMH = 1 / 3.6, V_STILL = 3 * KMH, V_FAST = 10 * KMH;
    const T_STILL = 180000, T_GEAR = 60000, T_ARRIVE = 20000, T_RESUME = 20000, ACC = 50;
    let P = env.load() || {};
    let last = null, lastAt = 0, good = null, stillGood = null, stillAny = null, stillSince = 0, gearSince = 0, fastSince = 0;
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
      if (v < V_STILL) { stillAny = x; if (okAcc(x)) stillGood = x; if (!stillSince) stillSince = now; }
      else if (v >= V_FAST) { stillSince = 0; stillGood = null; stillAny = null; }   // 3–10 km/h（走路速度）不重置：拿着平板走开也算车停在原地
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
        if (stillSince && (!navOn || nearDest) && now - stillSince >= T_STILL) at = stillSince;           // 停满 3 分钟（导航中堵车不算，除非已在目的地旁）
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
    return { onFix, tick, state: () => ({ parked: !!P.parked, sent: !!P.sent, resume: !!P.resume, parkedAt: P.parkedAt, lat: P.lat, lng: P.lng, acc: P.acc }) };
  }
  /* PARK-END */

  const parking = makeParking({
    now: () => Date.now(),
    gear: () => (typeof S !== 'undefined' ? S.gear : null),
    nav: () => (typeof Nav !== 'undefined' ? { active: Nav.state === 'active', dest: Nav.dest && Nav.dest.ll } : null),
    load: () => store.get('phonePark', null),
    save: o => store.set('phonePark', o),
    acct: () => cfg().mail + '|' + cfg().proj,
    lastAt: () => lastLocAt, lastLL: () => lastLoc,
    write: writeLoc
  });

  function onFix(f) { if (on()) parking.onFix(f); }
  setInterval(() => { if (on()) parking.tick(false); }, 5000);

  const sendTires = guard(async t => {
    const m = {};
    [['fl', 'FL'], ['fr', 'FR'], ['rl', 'RL'], ['rr', 'RR']].forEach(([k, K]) => { if (t[k] != null && isFinite(t[k])) m[K] = num(t[k]); });
    if (!Object.keys(m).length) return;
    await api('PATCH', 'tirePressure', { fields: { pressuresPsi: { mapValue: { fields: m } }, recordedAt: ts() } });
  });

  function tiresTick() {
    if (!on() || !S.tires) return;
    const sig = ['fl', 'fr', 'rl', 'rr'].map(k => S.tires[k] == null ? '' : Math.round(S.tires[k] * 10)).join(',');
    const now = Date.now();
    if (failAt && now - failAt < 60000) return;
    if ((sig !== lastTires && now - lastTiresAt > 60000) || now - lastTiresAt > 900000) { lastTires = sig; lastTiresAt = now; sendTires(S.tires); }
  }

  const poll = guard(async () => {
    const d = await api('GET', 'destinationQueue');
    if (!d || !d.fields) return;
    const f = d.fields, st = (f.status || {}).stringValue, sent = (f.sentAt || {}).timestampValue || '';
    if (st !== 'pending' || !sent || sent === handledSent) return;
    handledSent = sent;
    if (Date.now() - Date.parse(sent) > 600000) return;
    const dest = { name: (f.address || {}).stringValue || '手机发来的目的地', lat: +((f.lat || {}).doubleValue ?? (f.lat || {}).integerValue), lng: +((f.lng || {}).doubleValue ?? (f.lng || {}).integerValue) };
    api('PATCH', 'destinationQueue', { fields: { status: { stringValue: 'received' } } }, ['status']).catch(() => {});
    if (!isFinite(dest.lat) || !isFinite(dest.lng)) return;
    const go = () => Nav.preview(dest.name, [dest.lat, dest.lng], '', null);
    if (Nav.state === 'active') Ask.show('手机发来目的地', dest.name + '\n正在导航中，要改去这里吗？', [{ t: '继续现在的导航', pri: true }, { t: '改去这里', run: go }]);
    else Ask.show('手机发来目的地', dest.name, [{ t: '导航', pri: true, run: go }, { t: '忽略' }]);
  });

  function watch() {
    const c = cfg(), s = [CFG.fbOn, c.key, c.proj, c.mail, c.pass].join('|');
    if (s !== sigIn) { sigIn = s; sess = null; failAt = 0; lastLocAt = 0; lastTiresAt = 0; setState(on() ? '连接中…' : (CFG.fbOn ? '请填完下面的栏位' : '已关闭')); }
  }

  function start() {
    if (typeof GPS !== 'undefined') GPS.onFix(onFix);
    setInterval(() => { watch(); if (on()) { poll(); tiresTick(); } }, POLL_MS);
    setTimeout(watch, 500);
  }

  return { start, state: () => state };
})();
Phone.start();
