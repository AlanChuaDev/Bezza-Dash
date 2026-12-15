/* 没有连 WiFi 的提醒 + 车机自己的 WiFi 列表（不用系统设置页）。
   · 只有平板 APK 有（要 Android.wifiState）；设置里 wifiWarn（默认开）可以关。
   · 开机 15 秒后还没连上、连续两次（约 6 秒）确认没连才弹，免得平板自己快连上时闪一下；
     点「知道了」10 分钟内不再弹；连上以后马上把整个窗口收掉，屏幕上不留任何列表。
   · 流程：提醒卡 →「选择 WiFi」→ 附近 WiFi 列表 → 点一个（有密码的先输密码）→ 连接中 → 连上（自动关窗）/ 连不上（重试）。
   · 实际扫描 / 连接在 WifiHelper.java（WifiNetworkSpecifier：系统可能弹一次「允许连接」）；「用系统设置」留作后备。 */
(function (root) {
  const BOOT_MS = 15000, NEED = 2, SNOOZE_MS = 10 * 60000;

  /* 纯决策：要不要弹提醒。s = { st（原生 wifiState）, now, t0（启动时间）, miss（连续没连上的次数）, snoozeUntil, busy（窗口已开）, driving } */
  function decide(s) {
    const st = s.st || {};
    if (!st.hw || st.connected) return { show: false, miss: 0, close: !!s.busy };     // 连上了：窗口一律收掉
    const miss = (s.miss || 0) + 1;
    if (s.busy || s.driving) return { show: false, miss };
    if (s.now - s.t0 < BOOT_MS || miss < NEED || s.now < (s.snoozeUntil || 0)) return { show: false, miss };
    return { show: true, miss };
  }
  root.WifiPromptCore = { decide, BOOT_MS, NEED, SNOOZE_MS };

  if (typeof document === 'undefined' || typeof BRIDGE !== 'function') return;
  const b = () => { const x = BRIDGE(); return x && x.wifiState ? x : null; };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICON = (n, slash) => '<svg width="' + n + '" height="' + n + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 8.8a15 15 0 0 1 20 0"/><path d="M5 12.5a10 10 0 0 1 14 0"/><path d="M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1.1" fill="currentColor"/>' + (slash ? '<path d="M3 3l18 18" stroke-width="2.6"/>' : '') + '</svg>';
  const LOCK = '<svg class="wl" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  const bars = n => '<span class="wb">' + [8, 12, 16, 20].map((h, i) => '<i class="' + (i < n ? 'on' : '') + '" style="height:' + h + 'px"></i>').join('') + '</span>';

  const css = document.createElement('style');
  css.textContent = '#wfBg{position:fixed;inset:0;z-index:140;background:rgba(0,0,0,.45);display:none}#wfBg.show{display:block}'
    + '#wfBox{position:fixed;left:50%;top:50%;z-index:141;transform:translate(-50%,-50%);width:min(70vh,86vw);max-height:88vh;overflow:auto;padding:3vh 3.4vh 2.6vh;border-radius:3.2vh;background:linear-gradient(160deg,rgba(24,32,46,.97),rgba(14,19,26,.97));border:1px solid rgba(255,255,255,.14);box-shadow:0 2.4vh 7vh rgba(0,0,0,.6);color:#eef1f5;display:none;text-align:center}'
    + '#wfBox.show{display:block}#wfBox svg{display:block;margin:0 auto}'
    + '#wfBox .ring{position:relative;width:14vh;height:14vh;margin:0 auto 2vh;color:#ffb020}#wfBox .ring:before,#wfBox .ring:after{content:"";position:absolute;inset:0;border-radius:50%;border:2px solid #ffb020;opacity:.5;animation:wfPulse 2.2s ease-out infinite}#wfBox .ring:after{animation-delay:1.1s}'
    + '#wfBox .ring div{position:absolute;inset:1.6vh;border-radius:50%;background:rgba(255,176,32,.14);display:flex;align-items:center;justify-content:center}'
    + '@keyframes wfPulse{0%{transform:scale(.9);opacity:.6}100%{transform:scale(1.35);opacity:0}}body.heatsave #wfBox .ring:before,body.heatsave #wfBox .ring:after{animation:none}'
    + '#wfBox h3{font-size:3.4vh;font-weight:700}#wfBox p{font-size:2.1vh;color:#9aa4b0;margin-top:1vh;line-height:1.5}'
    + '#wfBox .bt{display:flex;gap:1.4vh;margin-top:2.4vh}#wfBox .bt button{flex:1;height:6.4vh;border:0;border-radius:1.8vh;font-size:2.3vh;background:rgba(255,255,255,.08);color:#eef1f5}#wfBox .bt button.go{background:#4aa3ff;color:#06141f;font-weight:700}'
    + '#wfBox .hd{display:flex;align-items:center;gap:1.6vh;text-align:left;margin-bottom:1.4vh}#wfBox .hd .ic{width:6vh;height:6vh;border-radius:50%;background:rgba(255,176,32,.16);color:#ffb020;display:flex;align-items:center;justify-content:center;flex:none}#wfBox .hd h3{font-size:3vh;flex:1}#wfBox .hd small{display:block;font-size:1.9vh;color:#7b8592;font-weight:400}'
    + '#wfBox .rf{font-size:2vh;color:#4aa3ff;padding:1vh 1.6vh;border-radius:1.4vh;background:rgba(74,163,255,.12)}'
    + '#wfList{text-align:left;max-height:50vh;overflow:auto}#wfList .li{display:flex;align-items:center;gap:1.6vh;padding:1.6vh 1.6vh;border-radius:1.6vh;font-size:2.5vh}#wfList .li+.li{margin-top:.5vh}#wfList .li:active{background:rgba(74,163,255,.18)}#wfList .n{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#wfList small{display:block;font-size:1.6vh;color:#7b8592}#wfList .wl{color:#7b8592;flex:none}'
    + '.wb{display:inline-flex;gap:3px;align-items:flex-end;height:20px;flex:none}.wb i{width:5px;background:rgba(255,255,255,.18);border-radius:2px}.wb i.on{background:#4aa3ff}'
    + '#wfBox .ft{display:flex;justify-content:space-between;align-items:center;margin-top:1.6vh;font-size:1.9vh;color:#7b8592}#wfBox .ft u{color:#9aa4b0}'
    + '#wfBox .inp{display:flex;align-items:center;height:7vh;border-radius:1.8vh;background:rgba(255,255,255,.07);border:1.5px solid #4aa3ff;padding:0 2vh;margin-top:1vh}#wfBox .inp input{flex:1;min-width:0;background:none;border:0;outline:0;color:#eef1f5;font-size:2.8vh;letter-spacing:.3vh}#wfBox .inp span{color:#4aa3ff;font-size:2vh;padding:1vh}'
    + '#wfBox .big .r{width:11vh;height:11vh;border-radius:50%;margin:0 auto 2vh;display:flex;align-items:center;justify-content:center}'
    + '#wfBox .spin{border:5px solid rgba(74,163,255,.25);border-top-color:#4aa3ff;border-radius:50%;width:8vh;height:8vh;margin:1vh auto 2.4vh;animation:wfSpin 1s linear infinite}@keyframes wfSpin{to{transform:rotate(360deg)}}';
  document.head.appendChild(css);
  const bg = document.createElement('div'); bg.id = 'wfBg';
  const box = document.createElement('div'); box.id = 'wfBox';
  document.body.appendChild(bg); document.body.appendChild(box);

  const S = { t0: Date.now(), miss: 0, snoozeUntil: 0, view: '', pick: null, scanT: 0, list: [], shown: false };
  const st = () => { try { return JSON.parse(b().wifiState()) || {}; } catch (e) { return {}; } };

  function open(html, view) { S.view = view; S.shown = true; box.innerHTML = html; box.classList.add('show'); bg.classList.add('show'); }
  function close() {
    clearInterval(S.scanT); S.scanT = 0; S.view = ''; S.shown = false;
    box.classList.remove('show'); bg.classList.remove('show'); box.innerHTML = '';
    try { document.activeElement && document.activeElement.blur(); } catch (e) {}
  }
  const snooze = () => { S.snoozeUntil = Date.now() + SNOOZE_MS; close(); };

  function viewAlert() {
    open('<div class="ring"><div>' + ICON(62, 1) + '</div></div><h3>没有连接 WiFi</h3><p>请打开手机热点<br>没有网络时导航、音乐、天气都用不了</p>'
      + '<div class="bt"><button id="wfNo">知道了</button><button class="go" id="wfGo">选择 WiFi</button></div>', 'alert');
    box.querySelector('#wfNo').onclick = snooze;
    box.querySelector('#wfGo').onclick = viewList;
  }

  function paintList() {
    const el = document.getElementById('wfList'); if (!el || S.view !== 'list') return;
    const sub = document.getElementById('wfSub');
    if (sub) sub.textContent = S.list.length ? '附近找到 ' + S.list.length + ' 个' : '正在找附近的 WiFi…';
    el.innerHTML = S.list.length ? S.list.map((x, i) => '<div class="li" data-i="' + i + '"><div class="n">' + esc(x.ssid) + (x.secure ? '' : '<small>无密码</small>') + '</div>' + (x.secure ? LOCK : '') + bars(x.level) + '</div>').join('')
      : '<p style="text-align:center;padding:3vh 0">还没扫到。请先打开手机热点，再点「刷新」</p>';
  }
  function scan() { try { const a = JSON.parse(b().wifiScan() || '[]'); if (Array.isArray(a)) S.list = a; } catch (e) {} paintList(); }
  function viewList() {
    open('<div class="hd"><div class="ic">' + ICON(30) + '</div><h3>选择 WiFi<small id="wfSub">正在找附近的 WiFi…</small></h3><div class="rf" id="wfRf">↻ 刷新</div></div><div id="wfList"></div>'
      + '<div class="ft"><span>没看到你的？请先打开手机热点</span><u id="wfSys">用系统设置打开</u></div><div class="bt"><button id="wfBk">返回</button></div>', 'list');
    box.querySelector('#wfRf').onclick = scan;
    box.querySelector('#wfSys').onclick = () => { try { b().wifiSettings(); } catch (e) {} };
    box.querySelector('#wfBk').onclick = viewAlert;
    box.querySelector('#wfList').onclick = e => {
      const r = e.target.closest && e.target.closest('.li'); if (!r) return;
      const x = S.list[+r.getAttribute('data-i')]; if (!x) return;
      clearInterval(S.scanT); S.scanT = 0; S.pick = x;
      if (x.secure) viewPwd(); else connect(x.ssid, '');
    };
    scan(); clearInterval(S.scanT); S.scanT = setInterval(scan, 5000);
  }
  function viewPwd(err) {
    const x = S.pick;
    open('<div class="hd"><div class="ic">' + ICON(30) + '</div><h3>' + esc(x.ssid) + '<small>' + (err ? '<span style="color:#ff5a5f">' + esc(err) + '</span>' : '加密 · 请输入密码') + '</small></h3></div>'
      + '<div class="inp"><input id="wfPw" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="WiFi 密码"><span id="wfEye">显示</span></div>'
      + '<p style="text-align:left;font-size:1.8vh">密码只存在这台车机里，不会上传</p><div class="bt"><button id="wfBk">返回</button><button class="go" id="wfOk">连接</button></div>', 'pwd');
    const pw = box.querySelector('#wfPw');
    box.querySelector('#wfEye').onclick = e => { pw.type = pw.type === 'password' ? 'text' : 'password'; e.target.textContent = pw.type === 'password' ? '显示' : '隐藏'; };
    box.querySelector('#wfBk').onclick = viewList;
    const go = () => { if (pw.value.length < 8 && pw.value.length > 0) { viewPwd('WiFi 密码至少 8 位'); return; } if (!pw.value) return; connect(x.ssid, pw.value); };
    box.querySelector('#wfOk').onclick = go;
    pw.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    setTimeout(() => { try { pw.focus(); } catch (e) {} }, 200);
  }
  function connect(ssid, pwd) {
    open('<div class="big"><div class="spin"></div><h3>正在连接…</h3><p>' + esc(ssid) + '</p></div>', 'connecting');
    try { b().wifiConnect(ssid, pwd || ''); } catch (e) { fail('连不上'); }
  }
  function fail(why) {
    const x = S.pick || {};
    open('<div class="big"><div class="r" style="background:rgba(255,90,95,.16);color:#ff5a5f">' + ICON(54, 1) + '</div><h3>连不上</h3><p>' + esc(why || '密码可能不对，或信号太弱') + '</p></div>'
      + '<div class="bt"><button id="wfSys">用系统设置</button><button class="go" id="wfRe">重新输入</button></div>', 'fail');
    box.querySelector('#wfSys').onclick = () => { try { b().wifiSettings(); } catch (e) {} };
    box.querySelector('#wfRe').onclick = () => { if (x.secure) viewPwd(); else viewList(); };
  }

  /* 原生回报连接结果：连上 = 窗口马上收掉，屏幕上不留任何东西 */
  window.onWifiResult = function (r) {
    if (!r) return;
    if (r.ok) { S.miss = 0; close(); try { toast('已连接 WiFi：' + (r.ssid || ''), 2600); } catch (e) {} return; }
    if (S.view === 'connecting' || S.view === 'pwd') fail(r.err === 'unavailable' ? '密码可能不对，或信号太弱' : '');
  };

  function poll() {
    if (!b() || CFG.wifiWarn === false) { if (S.shown) close(); return; }
    const s = st(), d = decide({ st: s, now: Date.now(), t0: S.t0, miss: S.miss, snoozeUntil: S.snoozeUntil, busy: S.shown, driving: document.body.classList.contains('tracking') });
    S.miss = d.miss;
    if (d.close) close();
    if (d.show) viewAlert();
  }
  setInterval(poll, 3000);
  root.WifiPrompt = { poll, show: viewAlert, close };
})(typeof window !== 'undefined' ? window : globalThis);
