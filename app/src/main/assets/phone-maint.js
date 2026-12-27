/* 手机伴侣 · 保养：机油、路税、保险 车机 ⇄ 手机双向同步。用 Phone.api（见 phone.js）读写云端，等配对好了才会执行。
   云端文件 vehicles/{手机账号}/status/maintenance，栏位：
     oilEveryKm oilEveryMon oilDate oilSinceKm roadTax insurance oilChangedAt updatedAt updatedBy('car'|'phone')
   额外：carSyncedAt（车机最后一次上传）、appliedPhoneAt（车机已套用的手机修改时间，手机用来显示「等车机同步」）。
   写入一律用栏位遮罩，不整份覆盖（别的功能可能也往同一份文件加栏位）。
   防来回覆盖：只有 updatedBy==='phone' 且 updatedAt 比上次套用的新，车机才套用；车机自己的改动写 updatedBy:'car'；
   单纯刷新「已开公里」只写 oilSinceKm + carSyncedAt，不动 updatedBy/updatedAt，所以不会盖掉手机刚改的内容。 */
(function () {
  if (typeof Phone === 'undefined' || !Phone.api) return;
  const PATH = 'status/maintenance', PUSH_MS = 600000, WATCH_MS = 5000;
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  let st = store.get('phoneMaint', null) || {};   // { applied 已套用的手机修改时间(ms), oil 已见过的 oilChangedAt(ms), sig 上次同步的设置, pushAt 上次上传(ms) }
  let kicked = 0, booted = false;

  const save = () => store.set('phoneMaint', st);
  const ms = d => d && typeof d.getTime === 'function' && isFinite(d.getTime()) ? d.getTime() : 0;
  const hasOdo = () => typeof Drives !== 'undefined' && isFinite(Drives.odo);

  // 车机现在的保养设置（和车机自己的算法一致：空值用默认）
  function mine() {
    const km = typeof Service !== 'undefined' && hasOdo() ? Service.kmSinceOil() : null;
    return {
      oilEveryKm: +CFG.oilEveryKm || 10000,
      oilEveryMon: +CFG.oilEveryMon || 6,
      oilDate: ISO.test(CFG.oilDate || '') ? CFG.oilDate : '',
      oilSinceKm: km == null || !isFinite(km) ? null : Math.round(Math.max(0, km) * 10) / 10,
      oilNextKm: typeof Service !== 'undefined' && Service.oilNextKm ? Service.oilNextKm() : null,   // 下次换机油的总里程（对准过总里程才有）
      roadTax: ISO.test(CFG.roadTax || '') ? CFG.roadTax : '',
      insurance: ISO.test(CFG.insurance || '') ? CFG.insurance : ''
    };
  }
  const CONF = ['oilEveryKm', 'oilEveryMon', 'oilDate', 'roadTax', 'insurance'];
  // 用来判断「车机上有没有人改过设置」：五个设置 + 换机油时的里程基准（不含会一直变的已开公里）
  const sigOf = m => JSON.stringify(CONF.map(k => m[k]).concat([CFG.oilGps == null ? null : Math.round(CFG.oilGps)]));

  // 手机来的值先检查再套用，不合理的忽略
  function valid(d) {
    const o = {};
    if (isFinite(d.oilEveryKm) && d.oilEveryKm >= 100 && d.oilEveryKm <= 100000) o.oilEveryKm = Math.round(d.oilEveryKm);
    if (isFinite(d.oilEveryMon) && d.oilEveryMon >= 1 && d.oilEveryMon <= 60) o.oilEveryMon = Math.round(d.oilEveryMon);
    ['oilDate', 'roadTax', 'insurance'].forEach(k => { if (typeof d[k] === 'string' && (d[k] === '' || ISO.test(d[k]))) o[k] = d[k]; });
    return o;
  }

  function refreshSettings() { try { if (typeof Settings !== 'undefined' && $('svcState')) Settings.refresh(); } catch (e) {} }

  function applyPhone(d) {
    const o = valid(d), at = ms(d.updatedAt), oilAt = ms(d.oilChangedAt);
    Object.keys(o).forEach(k => { CFG[k] = o[k]; });
    saveCfg();
    if (oilAt && oilAt !== st.oil) {                                  // 手机按了「刚换了机油」：和车机上的按钮做一样的事
      if (st.init && typeof Service !== 'undefined') Service.oilDone();   // 第一次同步时云端那笔是旧的，只记下不执行
      st.oil = oilAt;
    }
    st.init = 1; st.applied = at; st.oilGps = CFG.oilGps == null ? null : Math.round(CFG.oilGps); st.sig = sigOf(mine()); save();
    refreshSettings();
    return at;
  }

  // 只刷新已开公里 + 心跳（不动 updatedBy / updatedAt）
  function beat(extra) {
    const m = mine(), o = { oilSinceKm: m.oilSinceKm, oilNextKm: m.oilNextKm, carSyncedAt: new Date() };
    const keys = ['oilSinceKm', 'oilNextKm', 'carSyncedAt'];
    if (extra) Object.keys(extra).forEach(k => { o[k] = extra[k]; keys.push(k); });
    return Phone.api.set(PATH, o, keys);
  }

  // 车机自己改了设置：把全部栏位写上去，标记 updatedBy:'car'
  function pushAll(oilChanged) {
    const m = mine(), now = new Date(), o = Object.assign({}, m, { updatedAt: now, updatedBy: 'car', carSyncedAt: now });
    const keys = ['oilEveryKm', 'oilEveryMon', 'oilDate', 'oilSinceKm', 'oilNextKm', 'roadTax', 'insurance', 'updatedAt', 'updatedBy', 'carSyncedAt'];
    if (oilChanged) { o.oilChangedAt = now; keys.push('oilChangedAt'); st.oil = now.getTime(); }
    return Phone.api.set(PATH, o, keys).then(() => { st.init = 1; st.sig = sigOf(m); st.oilGps = CFG.oilGps == null ? null : Math.round(CFG.oilGps); st.pushAt = now.getTime(); save(); });
  }

  let tick;
  function init(api) {
    if (booted) return; booted = true;
    tick = api.guard(async function () {
      const d = await api.get(PATH), now = Date.now();
      // ① 手机改过 → 套用，然后回报「已套用」
      if (d && d.updatedBy === 'phone' && ms(d.updatedAt) > (st.applied || 0)) {
        const at = applyPhone(d);
        await beat({ appliedPhoneAt: new Date(at) }); st.pushAt = now; save();
        return;
      }
      // ② 车机上改过设置（含「刚换了机油」）→ 全部上传
      const m = mine(), sig = sigOf(m);
      const oilGps = CFG.oilGps == null ? null : Math.round(CFG.oilGps);
      if (!d || st.sig == null || sig !== st.sig) {
        // 里程基准变了而且几乎是 0 公里 = 刚换完机油（车机按钮或「换机油后已开」填 0）
        const oilChanged = st.sig != null && oilGps !== st.oilGps && m.oilSinceKm != null && m.oilSinceKm < 0.1;
        await pushAll(oilChanged); return;
      }
      // ③ 没变：至少每 10 分钟上传一次已开公里
      if (now - (st.pushAt || 0) >= PUSH_MS) { await beat(); st.pushAt = now; save(); }
    });
    // 不再定时读云端：手机改保养按「保养」门铃、手机打开 app、开机 / 上车 / 网络恢复（Phone.syncAll）才对一次
    if (Phone.onBell) Phone.onBell(['maint', 'open'], () => tick()); else tick();
    // 车机上一改设置就马上同步（只比较本地数据，不连网）
    setInterval(() => { try { if (st.sig != null && sigOf(mine()) !== st.sig && Date.now() - kicked > 20000) { kicked = Date.now(); tick(); } } catch (e) {} }, WATCH_MS);
  }

  Phone.api.ready(init);
})();
