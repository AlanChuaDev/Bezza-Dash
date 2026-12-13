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

  const sendLoc = guard(async f => {
    await api('PATCH', 'location', { fields: { lat: num(f.lat), lng: num(f.lng), speed: num(Math.max(0, f.speed || 0)), heading: num(f.heading || 0), updatedAt: ts() } });
    lastLoc = { lat: f.lat, lng: f.lng }; lastLocAt = Date.now();
  });

  function onFix(f) {
    if (!on() || !f || !isFinite(f.lat) || !isFinite(f.lng)) return;
    const now = Date.now();
    if (failAt && now - failAt < 60000) return;
    const moving = (f.speed || 0) > 1;
    const moved = lastLoc ? Math.hypot((f.lat - lastLoc.lat) * 111000, (f.lng - lastLoc.lng) * 111000 * Math.cos(f.lat * Math.PI / 180)) : 1e9;
    const wait = moving ? 15000 : 300000;
    if (now - lastLocAt >= wait && (moving || moved > 30 || now - lastLocAt >= 300000)) sendLoc(f);
  }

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
