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

  function synced(fn) {
    let busy = false;
    return async function () {
      if (!linked() || busy) return;
      busy = true;
      try { await fn.apply(null, arguments); lastOk = Date.now(); failN = 0; err = ''; mode = 'on'; }
      catch (e) { failN++; err = friendly(e); if (failN >= 3) mode = 'off'; }
      finally { busy = false; paint(); }
    };
  }

  const sendLoc = synced(async f => {
    await docs('PATCH', status('location'), { fields: { lat: num(f.lat), lng: num(f.lng), speed: num(Math.max(0, f.speed || 0)), heading: num(f.heading || 0), updatedAt: tsv(Date.now()) } });
    lastLoc = { lat: f.lat, lng: f.lng }; lastLocAt = Date.now();
  });

  function onFix(f) {
    if (!linked() || !f || !isFinite(f.lat) || !isFinite(f.lng) || mode === 'off' && Date.now() - lastLocAt < 60000) return;
    const now = Date.now(), moving = (f.speed || 0) > 1;
    const moved = lastLoc ? Math.hypot((f.lat - lastLoc.lat) * 111000, (f.lng - lastLoc.lng) * 111000 * Math.cos(f.lat * Math.PI / 180)) : 1e9;
    if (now - lastLocAt >= (moving ? 15000 : 300000) && (moving || moved > 30 || now - lastLocAt >= 300000)) sendLoc(f);
  }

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
    if (!isFinite(dest.lat) || !isFinite(dest.lng)) return;
    const go = () => Nav.preview(dest.name, [dest.lat, dest.lng], '', null);
    if (Nav.state === 'active') Ask.show('手机发来目的地', dest.name + '\n正在导航中，要改去这里吗？', [{ t: '继续现在的导航', pri: true }, { t: '改去这里', run: go }]);
    else Ask.show('手机发来目的地', dest.name, [{ t: '导航', pri: true, run: go }, { t: '忽略' }]);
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

  function paint() {
    if (!btn) return;
    if (!linked()) { btn.className = 'phbtn'; btn.innerHTML = ICON_USER + '登录'; }
    else {
      const s = stat();
      btn.className = 'phbtn in';
      btn.innerHTML = '<span class="av">' + ICON_USER + '</span><span class="tx"><b>车主</b><span><i class="dot' + (s.pulse ? ' pulse' : '') + '" style="background:' + s.c + '"></i>' + esc(s.t) + '</span></span>';
    }
    menu.classList.toggle('show', menuOpen && linked());
    if (menuOpen && linked()) {
      const s = stat();
      menu.innerHTML = '<b>车主账号</b><small>已和手机 app 配对</small><hr>'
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
    setInterval(() => { if (linked()) { poll(); tiresTick(); } }, POLL_MS);
    setInterval(paint, 20000);
    paint();
    if (linked()) fireReady();
  }

  return { start, api };
})();
Phone.start();
