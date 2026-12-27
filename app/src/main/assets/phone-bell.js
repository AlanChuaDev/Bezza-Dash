/* 手机 → 车机「门铃」：省 Firebase 读取，车机不再每几秒读云端。
   · 车机自己生成一个随机频道名（CFG.bellTopic，像密码，不显示），配对后写到 vehicles/{手机账号}/status/bell {topic, server}，手机 app 读一次记住
   · 车机一直连着这个 ntfy 频道（CFG.relayServer，默认 ntfy.sh；连线本身不花 Firebase）
   · 手机改了东西 / 打开 app，就往频道发一行很短的文字（不带任何资料，只说改了哪一项）：
       "bz1 dest"    发了目的地            "bz1 fuel"   加油记录、油箱油耗、手机设续航
       "bz1 docs"    证件到期日            "bz1 maint"  保养
       "bz1 profile" 个人资料              "bz1 shared" 共享设定、常去的地方
       "bz1 open <id>" 手机打开 app：车机传一次位置、胎压、油量、续航、保养，再写 status/bellAck {id, at}，手机看到就收起「同步中…」
   · 车机收到才去读那一项（Phone.ring）。补漏：开机、车子蓝牙连上、网络恢复、频道断线重连时读一次全部（Phone.syncAll，最快 1 分钟一次） */
(function () {
  if (typeof Phone === 'undefined' || !Phone.api || typeof window === 'undefined') return;
  const PATH = 'status/bell', ACK = 'status/bellAck', ALL_GAP = 60000, OLD_S = 600;
  const server = () => String(CFG.relayServer || 'https://ntfy.sh').replace(/\/+$/, '');
  let es = null, api = null, lastAll = 0, hadErr = false, carWas = null;
  const seen = new Set();

  function topic() {
    if (!/^bzb-[a-z0-9]{24}$/.test(CFG.bellTopic || '')) {
      const a = new Uint8Array(24), ch = 'abcdefghijklmnopqrstuvwxyz0123456789';
      try { crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < 24; i++) a[i] = Math.floor(Math.random() * 256); }
      CFG.bellTopic = 'bzb-' + Array.from(a, x => ch[x % 36]).join(''); saveCfg();
    }
    return CFG.bellTopic;
  }

  function syncAll(force) {
    const t = Date.now(); if (!force && t - lastAll < ALL_GAP) return; lastAll = t;
    Phone.syncAll();
  }

  async function publish() {                                 // 把频道名告诉手机（配对的手机账号换了才重写）
    const key = (api.owner() || '') + '|' + topic() + '|' + server();
    if (store.get('bellPub', '') === key) return;
    try { await api.set(PATH, { topic: topic(), server: server(), at: new Date() }); store.set('bellPub', key); } catch (e) { /* 下次连上再写 */ }
  }

  async function handle(line) {
    const m = String(line || '').trim().split(/\s+/);
    if (m[0] !== 'bz1' || !m[1]) return;
    const kind = m[1];
    if (kind === 'open') {
      await Phone.ring('open');
      try { await api.set(ACK, { id: String(m[2] || ''), at: new Date() }); } catch (e) {}
      return;
    }
    if (/^(dest|fuel|docs|maint|profile|shared|odo|all)$/.test(kind)) await Phone.ring(kind);
  }

  function connect() {
    if (es) { try { es.close(); } catch (e) {} es = null; }
    if (typeof EventSource === 'undefined' || !api || !api.linked()) return;
    try { es = new EventSource(server() + '/' + encodeURIComponent(topic()) + '/sse'); } catch (e) { return; }
    es.onopen = () => { if (hadErr) { hadErr = false; syncAll(); } };      // 断线期间可能漏了门铃：重连后读一次全部
    es.onerror = () => { hadErr = true; };                                // EventSource 会自己重连
    es.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m || m.event !== 'message' || !m.message || seen.has(m.id)) return;
      seen.add(m.id); if (seen.size > 50) seen.delete(seen.values().next().value);
      if (m.time && Date.now() / 1000 - m.time > OLD_S) return;           // 超过 10 分钟的旧门铃不理
      handle(m.message);
    };
  }

  // 车子蓝牙从断开变成连上（上车）：读一次全部。只看本地状态，不连网
  function carTick() {
    let on = null; try { const c = typeof CarBt !== 'undefined' && CarBt.state && CarBt.state(); on = c && c.known ? !!c.on : null; } catch (e) {}
    if (on && carWas === false) syncAll();
    if (on != null) carWas = on;
  }

  Phone.api.ready(function (a) {
    if (api) return; api = a;
    publish(); connect(); syncAll(true);                     // 开机（或刚配对好）：读一次全部
    window.addEventListener('online', () => { syncAll(); if (!es || es.readyState === 2) connect(); });
    setInterval(carTick, 5000);
  });

  window.PhoneBell = { handle, topic, _syncAll: syncAll };
})();
