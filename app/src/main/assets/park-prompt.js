/* 下车提醒：车上的蓝牙断开约 12 秒（期间没连回来）→ 用 ntfy 推一条「已停好车？」到手机，点了直接打开手机 app 的停车页。
   · 和 carbt.js 的 45 秒「下车」是两回事：45 秒那边结束行程 / 导航、写云端停车状态；这里只负责尽快提醒。
   · 只在开了「停车后把位置发到手机」（parkNotify）+「手机转发」（relayOn，有频道名）时发，频道是「频道名-car」（和 Parked.send 同一个）。
   · 同一次断开（offAt）只发一次；发过就记在 store 'carBtPrompt'，Parked.set 看到刚提醒过就不再发「我的车停在这里」。
   · 发成功后告诉云端（Phone.parkPrompted），手机 app 的后台兜底检查看到就不再重复提醒。
   ParkPromptCore 是纯逻辑（node 测试直接跑），ParkPrompt 是接到页面上的部分。 */
(function (root) {
  'use strict';
  const Core = {
    DELAY: 12000,          // 断开多久还没连回来就提醒（10–15 秒之间；carbt.js 每 3 秒看一次，实际 12–15 秒）
    STALE: 600000,         // 断开超过 10 分钟才发现（平板刚开机、app 刚打开）：太晚了，不发
    RETRY: 30000,          // 发送失败（没网络）隔多久再试
    LINK: 'bezza://parking',
    /* st = CarBt 的原生状态 { known, on, offAt }；o = { enabled, sent（发过的 offAt）, now, retryAt } */
    due(st, o) {
      if (!o || !o.enabled || !st || !st.known || st.on) return false;
      const off = +st.offAt || 0, now = +o.now;
      if (!off || off <= (+o.sent || 0)) return false;
      if (o.retryAt && now < o.retryAt) return false;
      const age = now - off;
      return age >= this.DELAY && age < this.STALE;
    },
    /* 地点：有名字用名字；没有就用经纬度；连定位都没有就说「当前位置」 */
    place(ll, name) {
      const n = String(name || '').trim();
      if (n) return n;
      if (ll && isFinite(ll[0]) && isFinite(ll[1])) return (+ll[0]).toFixed(5) + ', ' + (+ll[1]).toFixed(5);
      return '当前位置';
    },
    /* 发给 ntfy 的请求：标题 / 点开的链接 / 标签放在网址参数里（中文放不进 HTTP 头），正文是给人看的字 */
    request(base, topic, at, ll, name) {
      const click = this.LINK + '?at=' + Math.round(+at || 0);
      const hasLL = ll && isFinite(ll[0]) && isFinite(ll[1]);
      const maps = hasLL ? 'https://maps.google.com/?q=' + (+ll[0]).toFixed(6) + ',' + (+ll[1]).toFixed(6) : '';
      const title = '已停好车？';
      const body = '点这里记录停车位置 · ' + this.place(ll, name) + (maps ? '\n' + maps : '');
      const url = String(base || 'https://ntfy.sh').replace(/\/+$/, '') + '/' + encodeURIComponent(topic)
        + '?title=' + encodeURIComponent(title) + '&click=' + encodeURIComponent(click) + '&tags=car';
      return { url, title, body, click };
    }
  };
  root.ParkPromptCore = Core;
  if (typeof module !== 'undefined' && module.exports) { module.exports = Core; return; }

  const enabled = () => !!(CFG.parkNotify && CFG.relayOn && CFG.relayTopic);
  let busy = false, retryAt = 0;

  /* 停车的地方：新鲜的 GPS（10 分钟内）> 这一趟最后一个点 > 没有 */
  function where() {
    const f = GPSS.fix;
    if (f && isFinite(f.lat) && isFinite(f.lng) && Date.now() - (f.ts || GPSS.lastFix || 0) < 600000) return [f.lat, f.lng];
    try { const c = Drives.cur; if (c && c.pts && c.pts.length) return c.pts[c.pts.length - 1]; } catch (e) {}
    return null;
  }
  /* 名字：住宅 / 公司 / 收藏马上有；不是就问 OpenStreetMap，最多等 4 秒，问不到就不要名字 */
  async function nameOf(ll) {
    if (!ll) return '';
    try { const k = Drives.known(ll); if (k) return k; } catch (e) {}
    try { return await Promise.race([Drives.rev(ll), new Promise(r => setTimeout(() => r(''), 4000))]) || ''; } catch (e) { return ''; }
  }

  const ParkPrompt = {
    /* carbt.js 每次 tick 调一次。stillOff() = 现在还是断开的（查完名字再确认一次，期间连回来就不发） */
    async check(st, stillOff) {
      if (busy || !Core.due(st, { enabled: enabled(), sent: store.get('carBtPrompt', 0), now: Date.now(), retryAt })) return false;
      busy = true;
      const at = st.offAt;
      try {
        store.set('carBtPrompt', at);                       // 先记下：同一次断开不会因为下一次 tick 再发
        const ll = where(), name = await nameOf(ll);
        if (stillOff && !stillOff()) { store.set('carBtPrompt', 0); return false; }
        const r = Core.request(CFG.relayServer, Parked.topic(), at, ll, name);
        const res = await fetch(r.url, { method: 'POST', body: r.body });
        if (res && res.ok === false) throw new Error('HTTP ' + res.status);
        retryAt = 0;
        try { if (typeof Phone !== 'undefined' && Phone.parkPrompted) Phone.parkPrompted(at); } catch (e) {}
        return true;
      } catch (e) {
        store.set('carBtPrompt', 0); retryAt = Date.now() + Core.RETRY;     // 没网络：过 30 秒再试（10 分钟内）
        return false;
      } finally { busy = false; }
    },
    /* 刚提醒过（15 分钟内）：Parked.set 就不再发「我的车停在这里」 */
    recent() { const a = +store.get('carBtPrompt', 0) || 0; return a > 0 && Date.now() - a < 900000; }
  };
  root.ParkPrompt = ParkPrompt;
})(typeof window !== 'undefined' ? window : globalThis);
