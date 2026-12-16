/* 上车蓝牙：用「每次上车都会连上的蓝牙」判断上车 / 下车。
   · 连着 = 在车上；断开超过 GRACE（45 秒）= 下车：结束行程（结束时间 = 断开那一刻）、结束导航、记下停车位置。
   · 没连着这个蓝牙时，不开始新的行程（带平板坐别人的车、走路都不会被记成行程）。
   · 连上 / 断开由原生的 CarBt 接收器记下（app 关着也会收到）；这里每 3 秒问一次，并在启动时把关着期间发生的事补上。
   · 断开约 12 秒还没连回来，另外推一条「已停好车？」到手机（park-prompt.js，要开「停车后把位置发到手机」）。
   · 设置里的开关 carBtOn；设备 carBtAddr / carBtName。 */
var CarBt = (function () {
  const POLL = 1000, GRACE = 45000;
  let st = {}, timer = 0;
  const handled = () => store.get('carBtLeft', 0);

  const bridge = () => { const b = BRIDGE(); return b && b.carBtState ? b : null; };
  const active = () => !!(CFG.carBtOn && CFG.carBtAddr && bridge());
  function read() { try { return JSON.parse(bridge().carBtState()) || {}; } catch (e) { return {}; } }
  /* 蓝牙明确是断开的才拦；还不知道（刚选好、读不到）就不拦，免得读不到就记不了行程 */
  const blocked = () => active() && st.known && !st.on;

  function leave(at) {
    let did = false;
    try {
      const c = Drives.cur;
      if (c) { c.lastMove = Math.min(c.lastMove || at, at); Drives.finish(); Drives.last = null; did = true; }
    } catch (e) { console.error('CarBt.leave drive', e); }
    try { if (Nav.state !== 'idle') { Nav.end(true); did = true; } } catch (e) { console.error('CarBt.leave nav', e); }
    try { if (typeof Phone !== 'undefined' && Phone.carLeft) Phone.carLeft(at); } catch (e) {}
    if (did) toast('已下车：行程和导航已结束', 4500);
  }

  function paint() {
    const d = document.getElementById('cbDev'); if (!d) return;
    d.textContent = CFG.carBtAddr ? (CFG.carBtName || '未命名') + ' · ' + CFG.carBtAddr : '还没选';
    const s = document.getElementById('cbState'), w = document.getElementById('cbWhy');
    let t = '--', why = '';
    if (!bridge()) { t = '平板专用'; why = '只有安装 APK 的平板能用'; }
    else if (!CFG.carBtAddr) { t = '没选'; why = '先点「选择」'; }
    else if (!CFG.carBtOn) { t = '已关'; why = '打开上面的开关才会用它判断上下车'; }
    else if (!st.known) { t = '确认中'; }
    else if (st.on) { t = '在车上'; why = '蓝牙连着，会正常记录行程'; }
    else { t = '不在车上'; why = '蓝牙没连着，不记录行程'; }
    if (s) s.textContent = t; if (w) w.textContent = why;
  }

  /* 下车提醒（park-prompt.js）：一断开就推「已停好车？」到手机，和上面 45 秒的「下车」各算各的。
     除了每 1 秒的 tick，再按这次断开排一个刚好到点的计时器；连回来了就取消。 */
  let promptTimer = 0, promptFor = 0;
  function prompt() {
    if (typeof ParkPrompt === 'undefined') return;
    const off = st.known && !st.on ? +st.offAt || 0 : 0;
    if (off !== promptFor) {
      clearTimeout(promptTimer); promptTimer = 0; promptFor = off;
      const wait = off ? off + ParkPromptCore.DELAY - Date.now() : -1;
      if (wait > 0) promptTimer = setTimeout(tick, wait + 50);
    }
    if (off) ParkPrompt.check(st, () => { const n = read(); return n.known && !n.on && n.offAt === off; });
  }

  /* 蓝牙一连上（或开机时已经连着）就自动播放：车机刚开机时手点播放常常点不到。
     3 秒后还没在播就按一次播放，12 秒后再补一次；中途已经在播了 / 你自己按了暂停就不再动。开关 carBtPlay（默认开）。 */
  let prevOn = null, playT = [], seenPlaying = false;
  function autoPlay() {
    playT.forEach(clearTimeout); playT = []; seenPlaying = false;
    const go = () => {
      if (!CFG.carBtOn || CFG.carBtPlay === false || !st.on) return;
      if (typeof MEDIA !== 'undefined' && MEDIA.playing) { seenPlaying = true; return; }
      if (seenPlaying) return;                                // 播过又停了：是你按的暂停，别再动
      try { if (typeof quickPlay === 'function') quickPlay(); } catch (e) { console.error('CarBt.autoPlay', e); }
    };
    playT.push(setTimeout(go, 3000), setTimeout(go, 12000));
  }
  /* 断开 8 秒就先告诉手机「已停车」（不等 45 秒的防抖）：手机主页不会再长时间显示「驾驶中」。
     45 秒内连回来就撤销（Phone.carBack）。结束行程 / 导航仍然等 45 秒。 */
  const EARLY = 8000;
  function early() {
    if (!active() || !st.known || st.on || !st.offAt || st.offAt <= store.get('carBtEarly', 0) || Date.now() - st.offAt < EARLY) return;
    store.set('carBtEarly', st.offAt);
    try { if (typeof Phone !== 'undefined' && Phone.carLeft) Phone.carLeft(st.offAt); } catch (e) {}
  }
  function watchOn() {
    if (!active() || !st.known) return;
    if (st.on && prevOn === false) { try { if (typeof Phone !== 'undefined' && Phone.carBack) Phone.carBack(); } catch (e) {} }
    early();
    if (st.on && prevOn !== true) autoPlay();
    if (!st.on) { playT.forEach(clearTimeout); playT = []; }
    prevOn = !!st.on;
  }

  function tick() {
    const b = bridge(); if (!b) { paint(); return; }
    st = read();
    watchOn();
    if (CFG.carBtAddr && st.addr !== CFG.carBtAddr) { try { b.carBtSet(CFG.carBtAddr, CFG.carBtName || ''); } catch (e) {} st = read(); }
    if (active()) prompt();
    if (active() && st.known && !st.on && st.offAt && st.offAt > handled() && Date.now() - st.offAt >= GRACE) {
      store.set('carBtLeft', st.offAt); leave(st.offAt);
    }
    paint();
  }

  /* 选设备：已配对的蓝牙里选一个。要有蓝牙权限（和 OBD 同一个）。 */
  function pick() {
    const b = bridge();
    if (!b || !b.btDevices) { toast('只有平板 APK 能用'); return; }
    if (!Obd.perm()) { Obd.askPerm(() => pick()); return; }
    let s = {}; try { s = JSON.parse(b.btStatus()); } catch (e) {}
    if (!s.on) { toast('先打开平板的蓝牙', 2600); b.btSettings(); return; }
    let list = []; try { list = JSON.parse(b.btDevices()) || []; } catch (e) {}
    window.onBtScan = null;                       // 只要已配对的，不用扫到的
    list = list.filter(x => x.addr && !x.ble).sort((x, y) => String(x.name).localeCompare(String(y.name)));
    const btns = list.slice(0, 10).map(x => ({ t: x.name || '未命名', sub: x.addr + ' · 已配对', run: () => choose(x.addr, x.name || '') }));
    btns.push({ t: '去蓝牙设置配对', sub: '车上的蓝牙要先在平板上配对过才找得到', run: () => b.btSettings() });
    btns.push({ t: '取消' });
    Ask.show('选择上车蓝牙', list.length ? '选车上的音响 / 主机。每次上车它会自动连上；下车关车后断开' : '没找到已配对的蓝牙：先去蓝牙设置，和车子配对一次', btns);
  }

  function choose(addr, name) {
    CFG.carBtAddr = addr; CFG.carBtName = name; CFG.carBtOn = true; saveCfg();
    const b = bridge(); try { b.carBtSet(addr, name); } catch (e) {}
    try { Settings.refresh(); } catch (e) {}
    toast('已选择：' + (name || addr) + '。连着它 = 在车上', 3200);
    setTimeout(tick, 1200);
  }

  function clear() {
    CFG.carBtAddr = ''; CFG.carBtName = ''; CFG.carBtOn = false; saveCfg();
    const b = bridge(); try { if (b) b.carBtSet('', ''); } catch (e) {}
    st = {}; try { Settings.refresh(); } catch (e) {} paint(); toast('已清除');
  }

  /* 不在车上就不开始新行程 */
  const origOnFix = Drives.onFix;
  Drives.onFix = function (f) { if (blocked()) { this.last = null; return; } return origOnFix.call(this, f); };

  if (bridge()) { try { bridge().carBtRefresh(); } catch (e) {} }
  setTimeout(tick, 1500);
  timer = setInterval(tick, POLL);
  return { pick, clear, tick, leave, _auto: autoPlay, state: () => st, blocked, prompted: () => typeof ParkPrompt !== 'undefined' && ParkPrompt.recent() };
})();
