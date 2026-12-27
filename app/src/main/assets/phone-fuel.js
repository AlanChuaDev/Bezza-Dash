/* 手机伴侣 · 加油和油价：车机 ⇄ 手机双向同步。用 Phone.api（见 phone.js）读写云端，等配对好了才会执行。
   ① 油价：车机的 CFG.fuelPrice（RM/升；空或 0 = 用官方价）和云端 status/vehicleSettings.fuelPrice 双向同步，谁最后改谁说了算
   ② 加油：手机记的加油（fuelRecords，source = 'phone'）拉到车机；加满的那笔等于按了「刚加满油」，续航估计从头算 */
Phone.api.ready(function (api) {
  if (window.__phoneFuelOn) return;            // 配对多次也只启动一次
  window.__phoneFuelOn = true;

  const SETTINGS = 'status/vehicleSettings', PX_KEYS = ['fuelPrice', 'fuelPriceAt', 'fuelPriceBy'];
  const WATCH_MS = 3000, FRESH_MS = 24 * 3600e3;
  const px = v => { v = +v; return v > 0 && isFinite(v) ? Math.round(v * 100) / 100 : 0; };   // 油价：2 位小数，0 = 没设
  const cur = () => px(CFG.fuelPrice);
  const atMs = v => (v instanceof Date ? v.getTime() : +v) || 0;

  /* ---------- ① 油价同步 ---------- */
  let synced = store.get('fuelPriceSynced', null);   // 上次和云端对过的价格（null = 还没对过）
  let localAt = store.get('fuelPriceAt', 0);         // 上次对过的那次修改时间（毫秒）
  let pushing = false;

  function remember(v, at) { synced = v; localAt = at; store.set('fuelPriceSynced', v); store.set('fuelPriceAt', at); }
  function refreshUi() { try { if (document.getElementById('fpState') && typeof Settings !== 'undefined') Settings.refresh(); } catch (e) {} }

  const push = api.guard(async function () {
    if (pushing) return;
    pushing = true;
    try {
      const v = cur(), at = Date.now();
      await api.set(SETTINGS, { fuelPrice: v, fuelPriceAt: new Date(at), fuelPriceBy: 'car' }, PX_KEYS);   // 只写这三格，不动文件里别人的栏位
      remember(v, at);
    } finally { pushing = false; }
  });

  // 车机这边改了价钱（设置页「保存」之后 CFG.fuelPrice 变了）就推上云端
  function watch() {
    if (pushing || synced === null) return;
    if (Math.abs(cur() - synced) > 0.0004) push();
  }

  const pullPrice = api.guard(async function () {
    if (pushing) return;
    const d = await api.get(SETTINGS);
    if (synced !== null && Math.abs(cur() - synced) > 0.0004) { push(); return; }   // 读的这段时间车机刚改过：以车机为准
    const cloudAt = atMs(d && d.fuelPriceAt), cloudPx = px(d && d.fuelPrice);
    if (!cloudAt || !d || d.fuelPrice == null) {                                    // 云端还没有油价：车机有的话先放上去
      if (cur() > 0) push(); else if (synced === null) remember(0, 0);
      return;
    }
    if (synced === null || cloudAt !== localAt) {                                   // 云端是另一次修改（用「不同」而不是「更新」：不怕两边时钟差几分钟）
      if (cloudPx !== cur()) { CFG.fuelPrice = cloudPx > 0 ? cloudPx : null; saveCfg(); refreshUi(); }
      remember(cloudPx, cloudAt);
    }
  });

  /* ---------- ② 手机记的加油 → 车机 ---------- */
  let seen = store.get('fuelSeenAt', null);          // 处理到哪一笔（createdAt 毫秒）；null = 第一次
  let pulling = false;

  const pullFuel = api.guard(async function () {
    if (pulling) return;
    pulling = true;
    try {
      const all = (await (api.recent ? api.recent('fuelRecords', 30) : api.list('fuelRecords', 300))).filter(r => r && r.source === 'phone').map(r => Object.assign(r, { _c: atMs(r.createdAt) || atMs(r.date) })).sort((a, b) => a._c - b._c);
      if (!all.length) { if (seen === null) { seen = 0; store.set('fuelSeenAt', 0); } return; }
      const top = all[all.length - 1]._c, now = Date.now();
      const fresh = all.filter(r => seen === null ? now - r._c < FRESH_MS : r._c > seen);   // 第一次不翻旧账，只看最近一天内的
      seen = top; store.set('fuelSeenAt', top);
      if (!fresh.length) return;
      if (window.OdoFromFuel) try { OdoFromFuel(fresh); } catch (e) {}                     // 填了里程表的：顺便对准总里程（phone-odo.js）
      const fill = fresh.filter(r => r.fullTank && now - atMs(r.date) < FRESH_MS).pop();     // 补记很久以前的不算「刚加满」
      if (fill && window.Service && window.Drives) Service.fillDone();                      // 和「刚加满油」按钮一样：记下里程参考，续航估计重新算
      const last = fresh[fresh.length - 1], f1 = x => (+x || 0).toFixed(1), rm = x => (+x || 0).toFixed(2);
      toast(fresh.length > 1 ? '手机记录了 ' + fresh.length + ' 笔加油' : '手机记录了加油 · ' + (last.station ? last.station + ' · ' : '') + f1(last.liters) + ' 升 · RM ' + rm(last.total) + (last.fullTank ? ' · 加满' : ''), 4000);
    } finally { pulling = false; }
  });

  /* ---------- 什么时候读云端 ----------
     不再定时读（省 Firebase）：phone-fuelstate.js 收到「加油」门铃、或开机 / 上车 / 网络恢复（Phone.syncAll）时调 PhoneFuelTick。
     车机这边改了油价：watch 只看本地，改了才推 */
  function tick() { return pullPrice().then(() => pullFuel()); }
  window.PhoneFuelTick = tick;
  setInterval(watch, WATCH_MS);
});
