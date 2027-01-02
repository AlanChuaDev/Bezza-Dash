/* app.js 拆出来的第 9 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
/* =====================================================================
   导航提示方式：说话 / 提示音 / 静音（地图右边按钮，点一下换一种）
   · voice 说话：转弯、到达、重新规划用语音念（原来「语音播报」打开时的样子）
   · chime 提示音：不说话，离路口 400 米轻轻一声、120 米再一声，到达有提示音（原来「语音播报」关闭时的样子）
   · mute 静音：转弯、到达的说话和提示音都关掉，只看画面
   超速、测速照相、车门这些安全提示不受影响（它们在设置 → 提示声里各自开关）
   ===================================================================== */
const NavSnd = {
  ORDER: ['voice', 'chime', 'mute'],
  mode() { return this.ORDER.includes(CFG.navMode) ? CFG.navMode : (CFG.voice ? 'voice' : 'chime'); },
  chimes() { return this.mode() !== 'mute'; },
  set(m, quiet) {
    CFG.navMode = m; CFG.voice = m === 'voice'; saveCfg(); this.paint();
    if (quiet) return;
    toast({ voice: '导航提示：语音播报', chime: '导航提示：提示音', mute: '导航提示：静音' }[m], 2000);
    if (m === 'voice') sayNow('语音播报'); else if (m === 'chime') chime('turn'); else shutUp();
  },
  next() { this.set(this.ORDER[(this.ORDER.indexOf(this.mode()) + 1) % 3]); },
  ICO: {
    voice: ICONS.beep,
    chime: '<path d="M6 17h12l-1.5-2.2V10a4.5 4.5 0 0 0-9 0v4.8z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    mute: '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'
  },
  paint() {
    const b = $('sndBtn'); if (!b) return; const m = this.mode();
    b.innerHTML = '<svg class="ico" viewBox="0 0 24 24">' + this.ICO[m] + '</svg>';
    b.classList.toggle('act', m === 'voice'); b.classList.toggle('off', m === 'mute');
    b.setAttribute('aria-label', { voice: '导航提示：语音', chime: '导航提示：提示音', mute: '导航提示：静音' }[m]);
  }
};
NavSnd.paint();
if ($('sndBtn')) $('sndBtn').addEventListener('click', () => NavSnd.next());
NavMenu.add(() => ({ label: '导航提示', ico: NavSnd.mode() === 'mute' ? 'mute' : 'beep', sub: { voice: '语音播报', chime: '提示音', mute: '静音' }[NavSnd.mode()], run() { NavSnd.next(); } }));
$('ncSearch').addEventListener('click', () => { Pages.go('map'); setTimeout(() => $('q').focus(), 350); });
$('mapBack').addEventListener('click', () => { if (PlacePick.kind) PlacePick.exit(); if (window.Drives && Drives.viewing) { Drives.back(); return; } Pages.go('home'); });   // 正在看某趟路线：回行程页
/* =====================================================================
   设置住宅 / 公司：输入地址（边打边出联想）或拖动地图把大头针对准，再点「确定」
   ===================================================================== */
const PLACE_NAME = { home: '住宅', work: '公司', start: '起点' };
const PlacePick = {
  kind: null, label: '',
  start(kind) {
    this.kind = kind; this.label = '';
    if (Pages.cur !== 'map') Pages.go('map');
    // 设起点：先记住目的地，选好起点再回来规划
    this.keepDest = kind === 'start' && Nav.dest ? Object.assign({}, Nav.dest) : null;
    if (Nav.state !== 'idle') { this.keepNav = kind === 'start'; Nav.end(true); this.keepNav = false; }
    document.body.dataset.pick = kind;
    $('pickTitle').textContent = '设置' + PLACE_NAME[kind];
    $('pickSub').textContent = '输入地址，或拖动地图把大头针对准';
    $('q').value = ''; $('q').placeholder = '输入' + PLACE_NAME[kind] + '地址'; $('results').classList.remove('show');
    const cur = CFG[kind], f = GPSS.fix;
    MapView.follow(false);
    setTimeout(() => { if (cur) MapView.fit([cur.ll]); else if (f) MapView.fit([[f.lat, f.lng]]); }, 400);
    setTimeout(() => $('q').focus(), 450);
  },
  /* 从搜索结果选了地址：地图跳过去，大头针对准，可以再微调 */
  jump(name, ll) { this.label = name; $('pickSub').textContent = name; $('results').classList.remove('show'); $('q').blur(); MapView.fit([ll]); },
  async confirm() {
    const kind = this.kind; if (!kind) return;
    const v = MapView.view, ll = [+v.lat.toFixed(6), +v.lng.toFixed(6)];
    let label = this.label;
    if (!label) {                                  // 没选搜索结果：查一下大头针位置的地址，显示用
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 6000);
        const r = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=zh-CN,en&lat=' + ll[0] + '&lon=' + ll[1], { signal: ctl.signal }); clearTimeout(to);
        const j = await r.json(); if (j && j.display_name) label = j.display_name.split(',').slice(0, 2).join(',').trim();
      } catch (e) {}
    }
    if (kind === 'start') { const d = this.keepDest; Nav.origin = { name: label || '地图上选的地点', ll }; this.keepDest = null; this.exit(); if (d) Nav.preview(d.name, d.ll, d.sub, d.info); else toast('起点已设置：' + Nav.origin.name + '，再搜目的地', 3000); return; }
    CFG[kind] = { name: PLACE_NAME[kind], addr: label || '', ll }; saveCfg(); updatePlaces();
    toast(PLACE_NAME[kind] + '已设置' + (label ? '：' + label : ''), 2400);
    this.exit();
  },
  exit() {
    const back = this.kind === 'start' && this.keepDest; this.keepDest = null;
    if (back) setTimeout(() => Nav.preview(back.name, back.ll, back.sub, back.info), 50);   // 取消设起点：回到原来的路线
    this.kind = null; delete document.body.dataset.pick; $('q').placeholder = '搜索地点，或贴上 Google 地图链接'; $('q').value = ''; $('results').classList.remove('show'); }
};
$('pickOk').addEventListener('click', () => PlacePick.confirm());
$('pickCancel').addEventListener('click', () => PlacePick.exit());
function goPlace(kind) {
  const p = CFG[kind];
  if (!p) { PlacePick.start(kind); return; }
  Nav.preview(p.name, p.ll);
}
function updatePlaces() { $('ncHomeS').textContent = CFG.home ? '' : '未设置'; $('ncWorkS').textContent = CFG.work ? '' : '未设置'; }
/* 点：去那里（没设置就进入设置）；长按：重新设置 */
function placeButton(el, kind) {
  let t = null, long = false;
  el.addEventListener('pointerdown', () => { long = false; clearTimeout(t); t = setTimeout(() => { long = true; PlacePick.start(kind); }, 600); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => el.addEventListener(ev, () => clearTimeout(t)));
  el.addEventListener('click', () => { if (!long) goPlace(kind); });
  el.addEventListener('contextmenu', e => e.preventDefault());
}
placeButton($('ncHome'), 'home'); placeButton($('ncWork'), 'work');

/* =====================================================================
   页面切换、底栏、应用、主题、摄像头、设置页
   ===================================================================== */
const Pages = {
  cur: 'home', prev: 'home',
  go(p, sub) {
    if (p === this.cur && !sub) return;
    if (p !== 'cam') this.prev = this.cur === 'cam' ? this.prev : this.cur;
    if (p !== 'map' && typeof PlacePick !== 'undefined' && PlacePick.kind) PlacePick.exit();   // 离开地图页 = 不设置了
    this.cur = p; document.body.dataset.page = p;
    if (p !== 'map' && window.Drives && Drives.viewing) { Drives.viewing = false; document.body.classList.remove('dvview'); MapView.setTrail(null); MapView.setPois(null); }   // 看完某趟行程的路线，离开地图就清掉
    document.querySelectorAll('.page').forEach(el => el.classList.toggle('on', el.id === 'pg-' + p));
    // 地图在小地图 / 全屏地图之间搬家
    const slot = p === 'map' ? $('fullMapSlot') : $('homeMapSlot');
    if (p === 'home' || p === 'map') { if ($('mapEl').parentNode !== slot) slot.appendChild($('mapEl')); $('mapEl').style.display = ''; setTimeout(() => MapView.resize(), 60); setTimeout(() => MapView.resize(), 420); }
    else $('mapEl').style.display = 'none';
    if (p === 'hub') this.sub(sub || store.get('sub', 'ctl'));
    if (p === 'cam') Cam.open();
    document.querySelectorAll('button[data-page]').forEach(b => b.classList.toggle('cur', b.dataset.page === p));
    if (p === 'home') setTimeout(() => Car3D.resize(), 60);
    placeNavcard(); if (window.Peek) Peek.update();
    if (window.Lyrics) Lyrics.place();
  },
  sub(k) {
    if (k === 'trip' && window.Drives) setTimeout(() => Drives.render(), 30);
    store.set('sub', k);
    document.querySelectorAll('#hubSide button').forEach(b => b.classList.toggle('on', b.dataset.sub === k));
    document.querySelectorAll('.sub').forEach(el => el.classList.toggle('on', el.id === 'sub-' + k));
    if (k === 'trip') Trip.renderStats();
    if (k === 'set') Settings.refresh();
    if (window.Disp) Disp.render();
  }
};
document.body.dataset.page = 'home';
document.querySelectorAll('button[data-page]').forEach(b => b.addEventListener('click', () => {
  const p = b.dataset.page;
  if (p === 'map' && Pages.cur === 'map' && window.Drives && Drives.viewing) { Drives.back(); return; }   // 看某趟路线时再点地图 = 回行程页
  if (p === 'hub' || p === 'apps' || p === 'map') Pages.go(Pages.cur === p ? 'home' : p);
  else Pages.go(p);
}));
$('hubSide').addEventListener('click', e => { const b = e.target.closest('button'); if (b) Pages.sub(b.dataset.sub); });
$('clock').addEventListener('click', () => Pages.go('home'));
$('gpsPill').addEventListener('click', () => { Pages.go('hub', 'set'); });

/* ---------- 控制按钮 ---------- */
document.querySelectorAll('[data-cmd]').forEach(b => b.addEventListener('click', () => { if (b._lp) return; if (b.dataset.cmd) sendCommand(b.dataset.cmd); }));
/* =====================================================================
   底栏 6 个按键：长按 → 选别的功能换上去（会记住）
   ===================================================================== */
var DockKeys = {
  DEF: ['lock', 'unlock', 'lights', 'fan', 'trunk', 'beep'],
  cat(k) { const c = CATS.find(x => x.k === k); return c ? c.ico : ''; },
  ALL() {
    const pg = (sub) => () => { Pages.go('hub'); setTimeout(() => Pages.sub(sub), 60); };
    return [
      { g: '车子', k: 'lock', n: '锁车', i: ICONS.lock, cmd: 'lock' }, { g: '车子', k: 'unlock', n: '开锁', i: ICONS.unlock, cmd: 'unlock' },
      { g: '车子', k: 'lights', n: '车内灯', i: ICONS.lights, cmd: 'lights' }, { g: '车子', k: 'fan', n: '风扇', i: ICONS.fan, cmd: 'fan' },
      { g: '车子', k: 'trunk', n: '尾箱', i: ICONS.trunk, cmd: 'trunk' }, { g: '车子', k: 'beep', n: '找车', i: ICONS.beep, cmd: 'beep' },
      { g: '地图 / 导航', k: 'home', n: '回家', i: ICONS.home, run: () => goPlace('home') }, { g: '地图 / 导航', k: 'work', n: '去公司', i: ICONS.work, run: () => goPlace('work') },
      { g: '地图 / 导航', k: 'fuel', n: '附近油站', i: this.cat('fuel'), run: () => { Pages.go('map'); setTimeout(() => { if (Nearby.cat !== 'fuel') Nearby.open('fuel'); }, 300); } },
      { g: '地图 / 导航', k: 'parking', n: '附近停车场', i: this.cat('parking'), run: () => { Pages.go('map'); setTimeout(() => { if (Nearby.cat !== 'parking') Nearby.open('parking'); }, 300); } },
      { g: '地图 / 导航', k: 'traffic', n: '路况', i: ICONS.jamico || ICONS.warn, run: () => { Pages.go('map'); setTimeout(() => $('trafBtn').click(), 300); } },
      { g: '地图 / 导航', k: 'rain', n: '雨云', i: ICONS.rain, run: () => { Pages.go('map'); setTimeout(() => $('radarBtn').click(), 300); } },
      { g: '其他', k: 'cam', n: '摄像头', i: ICONS.camera, run: pg('cam') }, { g: '其他', k: 'dash', n: '仪表', i: ICONS.grid, run: pg('disp') },
      { g: '其他', k: 'trip', n: '行程', i: ICONS.trip, run: pg('trip') }, { g: '其他', k: 'lyrics', n: '歌词', i: ICONS.music, run: () => { if (MEDIA.has) Lyrics.open(); else toast('现在没有在放歌'); } },
      { g: '其他', k: 'parked', n: '停车位置', i: ICONS.car, run: () => { if (Parked.d) Parked.tap(); else toast('还没有停车记录'); } },
      { g: '其他', k: 'settings', n: '设置', i: ICONS.gear, run: pg('set') }
    ];
  },
  keys() { const k = Array.isArray(CFG.dockKeys) && CFG.dockKeys.length === 6 ? CFG.dockKeys : this.DEF; return k; },
  render() {
    const all = this.ALL(), K = this.keys();
    document.querySelectorAll('.dkslot').forEach(b => {
      const it = all.find(x => x.k === K[+b.dataset.slot]) || all[+b.dataset.slot];
      b.querySelector('svg').innerHTML = it.i || ''; b.querySelector('small').textContent = it.n;
      if (it.cmd) b.dataset.cmd = it.cmd; else delete b.dataset.cmd;
      b.dataset.dk = it.k;
      b.id = it.k === 'lights' ? 'dk-lights' : it.k === 'fan' ? 'dk-fan' : '';
    });
    ['dk-lights', 'dk-fan'].forEach(id => { if (!$(id)) { const x = document.createElement('i'); x.id = id; x.hidden = true; document.body.appendChild(x); } });   // 换掉了也留一个看不见的，免得别的地方找不到
  },
  pick(slot) {
    const all = this.ALL(), cur = this.keys()[slot];
    NavSheet.open('dkpick', '换成什么功能？');
    const groups = [...new Set(all.map(x => x.g))];
    $('nsBody').innerHTML = '<div id="dkPick">' + groups.map(g => '<div class="dkg">' + g + '</div><div class="dkl">' + all.filter(x => x.g === g).map(x => '<button data-dkp="' + x.k + '" class="' + (x.k === cur ? 'on' : '') + '"><svg viewBox="0 0 24 24">' + (x.i || '') + '</svg>' + x.n + '</button>').join('') + '</div>').join('')
      + '<div class="row" style="margin-top:1.6vh"><button class="pbtn" data-dkreset="1">底栏全部恢复原来的</button></div></div>';
    this.slot = slot;
  },
  set(k) {
    const K = this.keys().slice(); K[this.slot] = k; CFG.dockKeys = K; saveCfg(); this.render(); NavSheet.close();
    toast('已换成「' + (this.ALL().find(x => x.k === k) || {}).n + '」', 1800); try { render(); } catch (e) {}
  }
};
DockKeys.render();
document.querySelectorAll('.dkslot').forEach(b => {
  let t = 0;
  const cancel = () => { clearTimeout(t); b.classList.remove('pressing'); };
  b.addEventListener('pointerdown', () => { b.classList.add('pressing'); t = setTimeout(() => { b._lp = true; b.classList.remove('pressing'); DockKeys.pick(+b.dataset.slot); }, 650); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, cancel));
  b.addEventListener('click', () => { if (b._lp) { b._lp = false; return; } if (!b.dataset.cmd) { const it = DockKeys.ALL().find(x => x.k === b.dataset.dk); if (it && it.run) it.run(); } });
  b.addEventListener('contextmenu', e => e.preventDefault());
});
document.addEventListener('click', e => {
  const p = e.target.closest('[data-dkp]'); if (p) { DockKeys.set(p.dataset.dkp); return; }
  if (e.target.id === 'navTestBtn') { NavTest.start(); return; }
  if (e.target.id === 'puckBtn') { PuckPick.open(e.target); return; }
  if (e.target.id === 'offDl') { Offline.download(); return; }
  if (e.target.id === 'offTest') { Offline.test(); return; }
  if (e.target.id === 'offDel') { Offline.del(); return; }
  if (e.target.id === 'navLogBtn') { NavLog.open(); return; }
  if (e.target.id === 'wzTest') {
    if (!String(CFG.wazeKey || '').trim()) { toast('先填 OpenWeb Ninja 密钥', 2500); return; }
    const bt = e.target;
    if (!bt._arm) { bt._arm = true; bt.textContent = '再按一次（用 1 次）'; toast('测试会用掉 1 次（这个月还剩 ' + Waze.left() + ' 次），查你附近约 3 公里', 3500); setTimeout(() => { bt._arm = false; bt.textContent = '测试一次'; }, 5000); return; }
    bt._arm = false; bt.textContent = '测试一次';
    toast('正在问 Waze…', 1500);
    Waze.query('test', true).then(r => toast(!r ? 'Waze：' + (Waze.last || '没有查') : r.err ? 'Waze：' + r.err : 'Waze 能用：附近找到 ' + r.n + ' 个路况' + (r.pol ? '，其中警察 ' + r.pol + ' 个' : ''), 4500));
  }
  if (e.target.closest('[data-dkreset]')) { CFG.dockKeys = null; saveCfg(); DockKeys.render(); NavSheet.close(); toast('底栏恢复原来的', 1800); }
});
document.querySelectorAll('[data-media]').forEach(b => b.addEventListener('click', () => mediaCmd(b.dataset.media)));
$('coLock').addEventListener('click', () => sendCommand(S.locked === true ? 'unlock' : 'lock'));
$('coTrunk').addEventListener('click', () => sendCommand('trunk'));
$('conn').addEventListener('click', () => { CFG.demo = !CFG.demo; saveCfg(); applyMode(); toast(CFG.demo ? '已切换：演示模式' : '已切换：真实连接'); Settings.refresh(); });
document.querySelectorAll('.door').forEach(d => d.addEventListener('click', () => { if (!CFG.demo) return; const k = d.dataset.k; S.doors[k] = !S.doors[k]; render(); }));
$('gear').addEventListener('click', () => { if (!CFG.demo) return; const g = ['P', 'R', 'N', 'D']; S.gear = g[(g.indexOf(S.gear) + 1) % 4]; if (S.gear === 'P' || S.gear === 'N') S.speed = 0; render(); });
$('volUp').addEventListener('click', () => setVol(volume + 10));
$('volDn').addEventListener('click', () => setVol(volume - 10));
/* 亮度键：按住太阳左右拖 = 调亮度（拖 30vh ≈ 5→100），拖了就锁住这个亮度（自适应会关掉）；轻点一下只显示现在的亮度 */
(() => {
  const ic = $('briIc'); let d = null, hideT = 0;
  const show = v => {
    const bub = $('briBub'); if (bub.parentNode !== document.body) document.body.appendChild(bub);
    const r = ic.getBoundingClientRect(); bub.style.left = Math.max(8, r.left - innerHeight * 0.17) + 'px'; bub.style.top = (r.top - innerHeight * 0.045) + 'px';
    $('briTxt').textContent = v == null ? (Dim.mode() === 'auto' ? '自动' : '系统') : v + '%'; $('briFill').style.width = (v == null ? 0 : v) + '%';
    bub.classList.add('show'); clearTimeout(hideT); hideT = setTimeout(() => bub.classList.remove('show'), 1500);
  };
  const set = v => { CFG.manualBright = v; CFG.brightMode = 'manual'; Dim.apply(true); show(v); };
  ic.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    d = { x: e.clientX, v: +CFG.manualBright || 60, moved: false, id: e.pointerId, sent: 0 };
    try { ic.setPointerCapture(e.pointerId); } catch (_) {}
    ic.classList.add('hold'); e.preventDefault();
  });
  ic.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x; if (!d.moved && Math.abs(dx) < innerHeight * 0.012) return;
    d.moved = true;
    const v = clamp(Math.round(d.v + dx / (innerHeight * 0.3) * 100), 5, 100), now = performance.now();
    if (now - d.sent > 50) { d.sent = now; set(v); } else { CFG.manualBright = v; show(v); }
  });
  const up = e => {
    if (!d) return; const was = d; d = null; ic.classList.remove('hold');
    if (was.moved) { set(+CFG.manualBright || 60); saveCfg(); if (Settings.refresh) try { Settings.refresh(); } catch (_) {} return; }
    show(Dim.mode() === 'manual' ? +CFG.manualBright || 60 : null);
  };
  ic.addEventListener('pointerup', up); ic.addEventListener('pointercancel', up);
})();
/* 特斯拉式音量：按住喇叭不放，左右拖 = 调音量（拖 30vh ≈ 0→100）；轻点一下 = 静音 / 恢复 */
(() => {
  const ic = $('volIc'); let d = null;
  ic.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    d = { x: e.clientX, v: volume, moved: false, sent: 0, id: e.pointerId };
    try { ic.setPointerCapture(e.pointerId); } catch (_) {}
    ic.classList.add('hold'); e.preventDefault();
  });
  ic.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x; if (!d.moved && Math.abs(dx) < innerHeight * 0.012) return;
    d.moved = true;
    const v = clamp(Math.round(d.v + dx / (innerHeight * 0.3) * 100), 0, 100);
    if (v === volume) return;
    const now = performance.now();
    if (now - d.sent > 60) { d.sent = now; setVol(v, true); } else { volume = v; volShow(); clearTimeout(d.t); d.t = setTimeout(() => setVol(volume, true), 80); }
  });
  const up = e => {
    if (!d) return; const was = d; d = null; ic.classList.remove('hold');
    if (e.type === 'pointercancel') return;
    clearTimeout(was.t);
    if (was.moved) { setVol(volume, true); return; }
    if (volume > 0) { preMute = volume; setVol(0); } else setVol(preMute || 40);
  };
  ic.addEventListener('pointerup', up); ic.addEventListener('pointercancel', up);
})();
$('sentryTog').addEventListener('click', () => { if ($('sentryTog').classList.contains('dis')) return; sendCommand('sentry', { on: !S.sentry.armed }); });
/* ---------- 应用 ---------- */
function appIcon(a, cls) {
  if (a.combo && window.MusicBig) return MusicBig.comboIcon(a);          // 收藏的小窗组合（左 + 右）
  if (a.icon) return '<div class="appic img"><img src="' + a.icon + '" alt="" draggable="false"></div>';
  return '<div class="appic" style="background:' + esc(a.color || '#555') + '">' + esc((a.name || '?').trim().charAt(0).toUpperCase()) + '</div>';
}
function openApp(a, uri) {
  const b = BRIDGE();
  if (a && a.combo) { if (window.MusicBig) MusicBig.combo(a); return; }   // 小窗组合：一起打开 / 一键收回
  // 音乐 app（和 CoMaps）永远嵌在左边打开：以前它的「嵌入」设定可能被关掉了（例如在「添加应用」里删掉又加回来，新加的没带嵌入），点音乐卡 / 底栏按钮就会变全屏
  if (a && (a.pkg === (CFG.musicPkg || YTM_PKG) || EMBED_DEFAULT_PKGS.includes(a.pkg)) && !a.embed) a = Object.assign({}, a, { embed: true });
  // 其它 app：默认用平板自带的分屏打开（不会整个盖住本 app）；设置里每个 app 可以改成「全屏」
  if (a && !a.embed && !uri && (a.open || 'split') === 'split' && b && b.openAppSplit) { try { b.openAppSplit(a.pkg); } catch (e) { b.openApp(a.pkg); } return; }
  if (!b || !b.openApp) { toast('打开 ' + a.name + ' 需要 APK 桥接（包名 ' + a.pkg + '）', 2600); return; }
  try {
    if (a.embed && b.openAppEmbedded) {
      const mode = Embed.sysMode();
      if (mode === 'overlay') {
        if (!uri && Embed.on && Embed.mode === 'overlay' && Embed.pkg === a.pkg) { Embed.close(false); return; }   // 再点一次 = 收起
        if (!Embed.on) Embed.onMapPage = Pages.cur === 'map';      // 在全屏地图页打开：YT 直接盖在地图上，地图页留着
        if (!Embed.onMapPage) {
          if (Pages.cur !== 'home') Pages.go('home');
          const need = Embed.mapForOverlay();
          if (!Embed.on) Embed.prevSplit = Split.get();             // 记住打开前地图开多大，收起 YT 时还原（没开地图就还是不开）
          // 原本没开地图：只把车子挤到右边让出位置，YT 后面不显示地图（不然地图会从 YT 旁边露出来）
          if (Embed.prevSplit < 0.05) $('pg-home').classList.add('ytonly');
          if (Split.get() < need) Split.temp(need);
        }
        const o = Embed.overlayBounds();
        if (b.setOverlayBounds) b.setOverlayBounds(o.w, o.h);
        Embed.placeFrame(o); Embed.placeCatch(o);
        Embed.pkg = a.pkg; Perf.quiet(900);
        if (uri && b.openAppEmbeddedUri) b.openAppEmbeddedUri(a.pkg, uri); else b.openAppEmbedded(a.pkg);
        return;
      }
      if (b.setEmbedLeftShare && !Embed.on) b.setEmbedLeftShare(Embed.startShare());
      Embed.pkg = a.pkg;
      if (!(uri && b.openAppEmbeddedUri ? b.openAppEmbeddedUri(a.pkg, uri) : b.openAppEmbedded(a.pkg))) toast('这台设备不支持嵌入，已用普通方式打开 ' + a.name, 2400);
    } else b.openApp(a.pkg);
  } catch (e) { toast('打不开 ' + a.name + '，检查包名'); }
}
/* 嵌入状态（APK 回调）：左边有嵌入应用时，顶栏显示「收起」 */
/* =====================================================================
   嵌入应用（YT Music / CoMaps 盖在左边地图的位置）
   · 打开时宽度 = 当前地图的宽度（地图没开就用设置里的默认宽度）
   · 嵌入期间本界面只显示车（地图区让给嵌入的应用），拖左边的分隔线实时改嵌入应用的宽度
   · 左上角窄条：「地图」= 关掉嵌入应用并打开地图；「✕」= 关掉嵌入应用，回到原来的样子
   ===================================================================== */
/* 系统动画（覆盖层弹出 / 收起）期间暂停背景粒子等不必要的绘制，把性能留给动画 */
const Perf = { until: 0, quiet(ms) { this.until = Math.max(this.until, Date.now() + ms); }, isQuiet() { return Date.now() < this.until; } };
const Embed = {
  on: false, prevSplit: 0, wantMap: false, mode: 'split', pkg: '',
  /* 平板支持哪种嵌入：overlay = 盖在地图上（特斯拉式）；split = 左右分屏；none = 普通打开 */
  sysMode() { const b = BRIDGE(); try { if (b && b.embedMode) return String(b.embedMode()); } catch (e) {} return b && b.openAppEmbedded ? 'split' : 'none'; },
  /* 覆盖层的位置：固定占左边 70% 屏幕宽；系统只支持「贴左边、上下居中」。
     上面留：一条地图 + 面板标题栏（把手、✕）；下面对称留空，不压到底栏 */
  OV_W: 0.70,
  /* 覆盖层父容器（本应用的窗口）和网页在里面的偏移；分屏 / 有状态栏时两者不一样大 */
  geom() {
    const b = BRIDGE();
    try { if (b && b.overlayGeom) { const g = JSON.parse(b.overlayGeom() || 'null'); if (g && g.pw > 50 && g.ph > 50) return g; } } catch (e) {}
    return { pw: innerWidth, ph: innerHeight, ox: 0, oy: 0 };
  },
  overlayBounds() {
    const g = this.geom(), H = innerHeight, W = innerWidth, vh = H / 100;
    const head = 0;                                                            // 不要标题栏了：往左划收起
    // 系统把 YT Music 在「窗口」里上下居中：上边对齐地图的上边；下边对称，可以伸进底栏上方的空白，但不盖到底栏的按钮
    const dk = document.querySelector('.dock'); let btnTop = dk.getBoundingClientRect().top;
    const bs = [...dk.querySelectorAll('button,.di')].map(b => b.getBoundingClientRect()).filter(r => r.height > 0);
    if (bs.length) btnTop = Math.min(...bs.map(r => r.top));
    const mapTop = document.querySelector('.stage').getBoundingClientRect().top;
    const topP = Math.max(mapTop + g.oy, g.ph - (btnTop + g.oy) + 0.4 * vh);
    const h = clamp(1 - 2 * topP / g.ph, 0.35, 0.98);
    const rightP = this.OV_W * W + g.ox, w = clamp(rightP / g.pw, 0.2, 0.95);
    const top = topP - g.oy;                                                   // 换回网页坐标画框
    return { w, h, top, bottom: top + h * g.ph, right: w * g.pw - g.ox, head, ox: g.ox };
  },
  /* 让地图拉到至少盖住 70% 的位置，YT Music 后面一直是地图 */
  mapForOverlay() {
    const pg = $('pg-home').getBoundingClientRect(), usable = Math.max(1, pg.width - $('splitter').getBoundingClientRect().width);
    return clamp((this.OV_W * innerWidth + innerWidth * 0.012 - pg.left) / usable, 0.2, 0.95);
  },
  /* 在 YT Music 后面画面板框：圆角、阴影、顶部标题栏，看起来 YT Music 嵌在面板里 */
  placeFrame(o) {
    o = o || this.overlayBounds();
    const f = $('ovFrame'), pad = innerHeight * 0.008;
    f.style.left = Math.min(0, -(o.ox || 0)) + 'px'; f.style.top = (o.top - o.head) + 'px';
    f.style.width = (o.right + pad) + 'px'; f.style.height = (o.bottom - o.top + o.head + pad) + 'px';
    $('ovHead').style.height = o.head + 'px';
  },
  /* 6：YT 盖着时，YT 右边那一块（车子 / 地图露出来的部分）放一层透明的「挡板」：后面的东西点不到、拖不到；往左划 = 收起 YT */
  placeCatch(o) {
    o = o || this.overlayBounds();
    const c = $('ytCatch'), st = document.querySelector('.stage').getBoundingClientRect(), dk = document.querySelector('.dock').getBoundingClientRect();
    c.style.left = Math.max(0, o.right) + 'px'; c.style.top = st.top + 'px'; c.style.height = Math.max(0, dk.top - st.top) + 'px';
  },
  _sw: 0,
  screenW() {                                    // 整块屏幕宽度：优先问 APK（分屏时网页的 screen.width 不一定准），记住最大值
    const b = BRIDGE(); let w = 0;
    try { if (b && b.screenWidthCss) w = +b.screenWidthCss(); } catch (e) {}
    if (!(w > 0)) w = Math.max((window.screen && screen.width) || 0, innerWidth);
    this._sw = Math.max(this._sw, w); return this._sw;
  },
  startShare() {
    const ms = $('homeMapSlot').getBoundingClientRect().width;
    const v = Pages.cur === 'home' && Split.get() > 0.05 && ms > 0 ? (ms + $('splitter').getBoundingClientRect().width / 2) / innerWidth : (CFG.embedShare || 50) / 100;
    return clamp(v, 0.3, 0.7);
  },
  close(toMap) {
    this.wantMap = !!toMap; const b = BRIDGE(); if (b && b.closeEmbedded) try { b.closeEmbedded(); } catch (e) {}
    // 不等系统回报（要半秒以上）：网页这边马上当它收起了，挡板拿掉、地图复原，可以马上点下一样东西
    if (this.on && this.mode === 'overlay') window.onEmbedState(false, 'overlay');
  }
};
window.onEmbedState = (on, mode) => {
  on = !!on; if (on === Embed.on) return; Embed.on = on;
  Perf.quiet(900); document.body.classList.add('ovanim'); clearTimeout(Embed._at); Embed._at = setTimeout(() => document.body.classList.remove('ovanim'), 650);                                 // 系统弹出 / 收起动画期间，网页这边先别做重活
  if (on) Embed.mode = mode === 'overlay' ? 'overlay' : 'split';
  const ovl = on && Embed.mode === 'overlay';
  document.body.classList.toggle('embedded', on && !ovl);       // 分屏：本界面变窄，地图让出去
  document.body.classList.toggle('overlaid', ovl);               // 覆盖层：地图留着，YT Music 盖在上面
  if (ovl) { Embed.placeFrame(); Embed.placeCatch(); return; }
  if (on) { Embed.screenW(); Embed.onMapPage = Pages.cur === 'map'; if (!Embed.onMapPage) { Embed.prevSplit = Split.get(); if (Pages.cur !== 'home') Pages.go('home'); Split.temp(0); } }
  else if (Embed.onMapPage) { Embed.onMapPage = false; }                                   // 全屏地图页：什么都不用动
  else { $('pg-home').classList.remove('ytonly'); Split.temp(Embed.wantMap ? Math.max(Embed.prevSplit, 0.55) : Embed.prevSplit); }   // 收起：地图回到打开 YT 之前的样子
  Embed.wantMap = false; Embed.pkg = '';
  setTimeout(() => { MapView.resize(); Car3D.resize(); }, 150);
};
/* 面板标题栏：往下拉收起 YT Music（拉的时候面板框跟着手指往下走一点），点 ✕ 也收起 */
(function () {
  const h = $('ovHead'), f = $('ovFrame'); let d = null;
  h.addEventListener('pointerdown', e => { if (e.target.closest('#ovClose')) return; d = { y: e.clientY, id: e.pointerId, dy: 0 }; try { h.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); });
  h.addEventListener('pointermove', e => { if (!d || e.pointerId !== d.id) return; d.dy = Math.max(0, e.clientY - d.y); f.style.transform = 'translateY(' + Math.min(60, d.dy * 0.5).toFixed(1) + 'px)'; });
  const end = e => { if (!d || e.pointerId !== d.id) return; const pulled = d.dy; d = null; f.style.transform = ''; if (pulled > 24) Embed.close(false); };
  h.addEventListener('pointerup', end); h.addEventListener('pointercancel', e => { d = null; f.style.transform = ''; });
  $('ovClose').addEventListener('click', () => Embed.close(false));
})();
(function () {
  const c = $('ytCatch'), h = c.firstElementChild; let d = null;
  c.addEventListener('pointerdown', e => { if (d) return; d = { x: e.clientX, y: e.clientY, id: e.pointerId, on: false }; try { c.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); });
  c.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.on) { if (dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.3) { d.on = true; c.classList.add('drag'); } else return; }
    h.style.transform = 'translateX(' + Math.min(0, dx).toFixed(1) + 'px)';
  });
  const end = e => {
    if (!d || (e && e.pointerId !== d.id)) return;
    const was = d; d = null; c.classList.remove('drag'); h.style.transform = '';
    if (was.on && e && e.type === 'pointerup' && e.clientX - was.x < -innerWidth * 0.04) { Embed.close(false); return; }   // 往左划 = 只收起 YT
    // 挡板盖着音乐卡：点到封面那块 = 再点一次封面 → 收起 YT
    if (!was.on && e && e.type === 'pointerup' && Math.hypot(e.clientX - was.x, e.clientY - was.y) < 14) {
      const r = $('media').querySelector('.art').getBoundingClientRect(), p = innerHeight * 0.01;
      if (r.width > 0 && e.clientX >= r.left - p && e.clientX <= r.right + p && e.clientY >= r.top - p && e.clientY <= r.bottom + p) { Embed._tapClose = Date.now(); Embed.close(false); }
    }
  };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end); c.addEventListener('lostpointercapture', end);
  addEventListener('resize', () => { if (document.body.classList.contains('overlaid')) Embed.placeCatch(); });
})();
$('ebMap').addEventListener('click', () => Embed.close(true));
$('ebClose').addEventListener('click', () => Embed.close(false));
function renderApps() {
  $('dkApps').innerHTML = CFG.apps.slice(0, 4).map((a, i) => '<button class="di" data-app="' + i + '">' + appIcon(a) + '<small>' + esc(a.name.length > 7 ? a.name.slice(0, 7) + '…' : a.name) + '</small></button>').join('');
  const ed = AppEdit.on;
  $('appgrid').classList.toggle('edit', ed);
  $('appgrid').innerHTML = CFG.apps.map((a, i) => '<div class="a" data-ai="' + i + '"' + (ed ? '' : ' data-app="' + i + '"') + '>' + (ed ? '<b class="x" data-del="' + i + '">✕</b>' : '') + appIcon(a) + '<span>' + esc(a.name) + '</span></div>').join('')
    + (ed ? '' : '<div class="a add" id="appAddTile"><div class="appic plus">+</div><span>添加</span></div>');
  $('appDone').style.display = ed ? '' : 'none';
  $('appNote').textContent = ed ? '拖动图标调整顺序，点 ✕ 移除，点空白处或「完成」退出。' : '长按图标进入编辑。底栏显示前 4 个应用。';
}
/* ---- 应用抽屉：长按编辑 / 拖动排序 / 选择器 ---- */
const AppEdit = { on: false, drag: null, timer: null, justEnded: 0 };
AppEdit.enter = () => { if (AppEdit.on) return; AppEdit.on = true; renderApps(); };
AppEdit.exit = () => { if (!AppEdit.on) return; AppEdit.on = false; AppEdit.drag = null; saveCfg(); renderApps(); };
(function () {
  const g = $('appgrid');
  g.addEventListener('pointerdown', e => {
    const it = e.target.closest('.a[data-ai]'); if (e.target.closest('[data-del]')) return;
    if (!AppEdit.on) {
      if (!it) return;
      clearTimeout(AppEdit.timer);
      AppEdit.timer = setTimeout(() => { AppEdit.timer = null; AppEdit.justEnded = Date.now(); AppEdit.enter(); }, 520);
      AppEdit.sx = e.clientX; AppEdit.sy = e.clientY; return;
    }
    if (!it) return;
    AppEdit.drag = { i: +it.dataset.ai, id: e.pointerId, x: e.clientX, y: e.clientY, on: false, el: it, ghost: null };
  });
  g.addEventListener('pointermove', e => {
    if (AppEdit.timer && Math.hypot(e.clientX - AppEdit.sx, e.clientY - AppEdit.sy) > 12) { clearTimeout(AppEdit.timer); AppEdit.timer = null; }
    const d = AppEdit.drag; if (!d || d.id !== e.pointerId) return;
    if (!d.on) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) return;
      d.on = true; d.el.classList.add('lift');
      try { g.setPointerCapture(e.pointerId); } catch (_) {}
    }
    d.el.style.transform = 'translate(' + (e.clientX - d.x) + 'px,' + (e.clientY - d.y) + 'px) scale(1.12)';
    const els = [...g.querySelectorAll('.a[data-ai]')].filter(x => x !== d.el);
    let best = null, bd = 1e9;
    for (const x of els) { const r = x.getBoundingClientRect(), dd = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)); if (dd < bd) { bd = dd; best = x; } }
    d.target = best && bd < 90 ? +best.dataset.ai : null;
    e.preventDefault();
  });
  const end = e => {
    clearTimeout(AppEdit.timer); AppEdit.timer = null;
    const d = AppEdit.drag; if (!d || (e && d.id !== e.pointerId)) return; AppEdit.drag = null;
    if (!d.on) return;
    AppEdit.justEnded = Date.now();
    if (d.target != null && d.target !== d.i) { const [m] = CFG.apps.splice(d.i, 1); CFG.apps.splice(d.target, 0, m); saveCfg(); }
    renderApps();
  };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  g.addEventListener('contextmenu', e => e.preventDefault());
  g.addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) { CFG.apps.splice(+del.dataset.del, 1); saveCfg(); renderApps(); return; }
    if (e.target.closest('#appAddTile')) { AppPicker.open(); return; }
    if (AppEdit.on && !e.target.closest('.a') && Date.now() - AppEdit.justEnded > 300) AppEdit.exit();
  });
  $('pg-apps').addEventListener('click', e => { if (AppEdit.on && e.target === $('pg-apps') || e.target.closest('#appDone')) AppEdit.exit(); });
})();
const AppPicker = {
  list: null, wait: false,
  open() {
    $('appPicker').classList.add('show'); $('apq').value = '';
    const b = BRIDGE();
    if (!b || !b.requestInstalledApps) { const seen = new Set(); this.list = DEFAULT_APPS.concat(APP_PRESETS || []).filter(a => !seen.has(a.pkg) && seen.add(a.pkg)).map(a => ({ n: a.name, p: a.pkg, i: '' })); this.render(); $('apHint').textContent = '浏览器预览：只能看到预设。装成 APK 后这里会列出平板上的所有应用。'; return; }
    if (this.list) { this.render(); return; }
    $('apList').innerHTML = '<div class="aphint">正在读取应用…</div>';
    try { b.requestInstalledApps(); } catch (e) { $('apList').innerHTML = '<div class="aphint">读取失败</div>'; }
  },
  close() { $('appPicker').classList.remove('show'); },
  render() {
    const q = ($('apq').value || '').trim().toLowerCase(), have = new Set(CFG.apps.map(a => a.pkg));
    const rows = (this.list || []).filter(a => !q || a.n.toLowerCase().includes(q) || a.p.toLowerCase().includes(q));
    $('apList').innerHTML = rows.map(a => '<button class="ap' + (have.has(a.p) ? ' got' : '') + '" data-pk="' + esc(a.p) + '">'
      + (a.i ? '<div class="appic img"><img src="' + a.i + '" alt="" draggable="false"></div>' : '<div class="appic" style="background:#556">' + esc(a.n.charAt(0).toUpperCase()) + '</div>')
      + '<span>' + esc(a.n) + '</span>' + (have.has(a.p) ? '<i>✓</i>' : '') + '</button>').join('') || '<div class="aphint">没有匹配的应用</div>';
  },
  pick(pk) {
    const a = (this.list || []).find(x => x.p === pk); if (!a) return;
    const k = CFG.apps.findIndex(x => x.pkg === pk);
    if (k >= 0) CFG.apps.splice(k, 1); else CFG.apps.push({ name: a.n, pkg: a.p, color: '#556', icon: a.i || '', embed: EMBED_DEFAULT_PKGS.includes(a.p) || a.p === (CFG.musicPkg || YTM_PKG) });
    saveCfg(); renderApps(); this.render();
  }
};
$('apClose').addEventListener('click', () => AppPicker.close());
$('appPicker').addEventListener('click', e => { if (e.target === $('appPicker')) AppPicker.close(); });
$('apq').addEventListener('input', () => AppPicker.render());
$('apList').addEventListener('click', e => { const b = e.target.closest('[data-pk]'); if (b) AppPicker.pick(b.dataset.pk); });
/* 应用列表：APK 先秒回名字，图标随后分批送来（以前要等全部图标画完才显示，很慢）；图标存起来，下次直接用 */
AppPicker.icons = store.get('appIcons', {});
window.onInstalledApps = js => {
  try { AppPicker.list = JSON.parse(js); } catch (e) { AppPicker.list = []; }
  AppPicker.list.forEach(a => { if (!a.i && AppPicker.icons[a.p]) a.i = AppPicker.icons[a.p]; });
  if ($('appPicker').classList.contains('show')) AppPicker.render();
};
window.onAppIcons = js => {
  let m = {}; try { m = typeof js === 'string' ? JSON.parse(js) : js; } catch (e) { return; }
  Object.assign(AppPicker.icons, m);
  (AppPicker.list || []).forEach(a => { if (m[a.p]) a.i = m[a.p]; });
  for (const pk in m) {                                             // 只换掉那几个图标，不整个重画
    const btn = document.querySelector('#apList [data-pk="' + CSS.escape(pk) + '"] .appic');
    if (btn && !btn.querySelector('img')) { btn.classList.add('img'); btn.style.background = ''; btn.innerHTML = '<img src="' + m[pk] + '" alt="" draggable="false">'; }
  }
  clearTimeout(window.onAppIcons.t); window.onAppIcons.t = setTimeout(() => { try { store.set('appIcons', AppPicker.icons); } catch (e) {} }, 2000);
};
setTimeout(() => { const b = BRIDGE(); if (b && b.requestInstalledApps && !AppPicker.list) { AppPicker.wait = true; try { b.requestInstalledApps(); } catch (e) {} } }, 25000);   // 闲时先读好，点「添加应用」就秒开
document.addEventListener('click', e => { if (AppEdit.on || Date.now() - AppEdit.justEnded < 350) return; const b = e.target.closest('[data-app]'); if (b) { const a = CFG.apps[+b.dataset.app]; if (a) openApp(a); } });


/* 导航卡只有一份：全屏车图时放到车图下方（和音乐卡并排），其余时候放回地图左下角 */
function placeNavcard() {
  const off = $('pg-home').classList.contains('mapoff') && Pages.cur === 'home';
  const target = off ? $('hcNav') : $('mapEl');
  if ($('navcard').parentNode !== target) target.appendChild($('navcard'));
}

/* ---------- 主页：特斯拉式拖动分栏（默认只显示车，手指拖开才出现地图） ---------- */
const Split = (function () {
  const pg = $('pg-home'), sp = $('splitter'), cp = $('carPanel');
  const MAX = 0.70;                                                     // 特斯拉式：地图最多占 70%，车区永远留 30%
  let mw = Math.min(MAX, +store.get('split', 0) || 0), drag = null, fixPx = 0, unfixT = 0, raf = 0;
  /* 地图画布宽度先固定住（只被外框裁切），等动画 / 拉动结束再一次性调整成真正大小：不用每一帧都重画地图 */
  function fix(px) {
    px = Math.round(px); if (pg.classList.contains('fixmap') && fixPx >= px) return;
    fixPx = px; pg.style.setProperty('--mapw', px + 'px'); pg.classList.add('fixmap');
  }
  function unfixLater(ms) { clearTimeout(unfixT); unfixT = setTimeout(() => { if (drag && drag.on) return; pg.classList.remove('fixmap'); fixPx = 0; }, ms); }
  function paint() {
    raf = 0; pg.style.setProperty('--mw', mw.toFixed(4)); pg.classList.toggle('mapoff', mw < 0.02); placeNavcard();
    if (drag && drag.cp) { const c = drag.cp, W = c.W0 - (mw - drag.mw) * drag.w; pg.style.setProperty('--cs', (Math.max(0.2, Math.min(c.Hl, 1.12 * W, 1.22 * c.H)) / c.Hl).toFixed(4)); }
  }
  const clamp = v => Math.max(0, Math.min(MAX, v));
  /* 拖过上限：像橡皮筋一样越拉越紧（最多多出 4%），放手弹回 70% */
  const rubber = v => v <= MAX ? Math.max(0, v) : MAX + 0.04 * (1 - Math.exp(-(v - MAX) / 0.06));
  function apply(v, save) {
    const to = clamp(v);
    if (Math.abs(to - mw) > 0.01 || pg.classList.contains('fixmap')) { if (to > 0.02) fix(Math.max(to, mw) * usable()); unfixLater(380); }
    if (save) pg.classList.remove('ytonly');                          // 自己要开地图（按钮 / 语音）：照样显示
    mw = to; pg.style.setProperty('--mw', mw);
    pg.classList.toggle('mapoff', mw < 0.02);
    placeNavcard(); if (window.Peek) Peek.update();
    if (save) store.set('split', +mw.toFixed(3));
    clearTimeout(apply.t); apply.t = setTimeout(() => { MapView.resize(); Callouts.schedule(); }, 420);   // 车图缩放动画结束后再对一次标注
  }
  function usable() { const r = pg.getBoundingClientRect(), h = sp.getBoundingClientRect().width; return Math.max(1, r.width - h); }
  function down(e, fromCar) {
    if (e.button > 0) return;
    if (drag) return;                                               // 已经有一只手指在拉：第二只手指不理（以前会把第一只的记录盖掉，卡在拉动中）
    if (fromCar && e.target.id !== 'peekTap' && e.target.closest('button,a,.co,.media,.navcard,.trip,.pvc,input,#musBig')) return;
    if (document.body.classList.contains('overlaid')) {          // YT Music 盖着：往左划 = 只收起 YT（最上面那层），地图保持原样
      drag = { x: e.clientX, y: e.clientY, yt: true, on: false, id: e.pointerId, el: e.currentTarget };
      return;
    }
    drag = { x: e.clientX, y: e.clientY, mw, on: !fromCar, car: fromCar, moved: false, id: e.pointerId, el: e.currentTarget, embed: Embed.on && Embed.mode === 'split' };
    if (!fromCar) { try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {} }   // 按住分隔线就锁定手指，拖快了也不会丢
  }
  /* 嵌入中拖动：手指在整块屏幕上的位置 = 网页里的位置 + 左边嵌入应用的宽度（屏幕宽 - 本窗口宽） */
  let lastSent = 0;
  function embedMove(e, final) {
    const b = BRIDGE(); if (!b || !b.setEmbedLeftShare) return;
    if (!drag.checked) {
      drag.checked = true; let ok = false; try { ok = !b.embedLiveResize || b.embedLiveResize(); } catch (_) {}
      drag.ok = ok; if (!ok) toast('这台平板不支持拖动改宽度，可在 设置 → 嵌入应用 改默认宽度', 2800);
    }
    if (!drag.ok) return;
    const sw = Embed.screenW(), share = clamp((e.clientX + (sw - innerWidth)) / sw, 0.25, 0.75);
    if (final || Date.now() - lastSent > 60) { lastSent = Date.now(); try { b.setEmbedLeftShare(share); } catch (_) {} }
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (drag.yt) {
      if (!drag.on) { if (dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.3) { drag.on = true; pg.classList.add('ytdrag'); try { drag.el.setPointerCapture(e.pointerId); } catch (_) {} } else return; }
      sp.style.transform = 'translateX(' + Math.min(0, dx).toFixed(1) + 'px)';   // 把手跟着手指走
      e.preventDefault(); return;
    }
    if (drag.embed) {
      if (!drag.on) { if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.4) { drag.on = true; try { drag.el.setPointerCapture(e.pointerId); } catch (_) {} } else return; }
      embedMove(e, false); e.preventDefault(); return;
    }
    if (!drag.on) {
      if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.4) { drag.on = true; drag.x = e.clientX; try { drag.el.setPointerCapture(e.pointerId); } catch (_) {} }
      else return;
    }
    drag.moved = drag.moved || Math.abs(e.clientX - drag.x) > 6;
    if (!pg.classList.contains('dragging')) {
      // 车图的大小原本跟着车区宽度算（每帧都要重新缩放大图）：拉动中先固定成现在的大小，只移动位置
      // 拉动中把车图的版面大小固定住，改用显卡缩放（scale）来变大变小，效果一样但轻很多
      const ph = pg.querySelector('.carphoto'), im = ph && ph.querySelector('img:not([style*="display: none"])');
      if (ph && im) {
        const r = ph.getBoundingClientRect(), Hl = parseFloat(getComputedStyle(im).height) || 0;
        if (Hl > 0) { drag.cp = { W0: r.width, H: r.height, Hl }; ph.querySelectorAll('img, canvas.fl').forEach(x => { x.style.height = Hl + 'px'; }); }
      }
      pg.classList.add('dragging'); drag.w = usable();
      // 收起时左上角那块「偷看」小地图是固定的：一开始拉就换回正常地图，地图才会跟着手指出来
      if (pg.classList.contains('peek')) { pg.classList.remove('peek'); if (window.Peek) { Peek.on = false; Peek.mode = null; } if (MapView.setInset) MapView.setInset(null); }
      fix(MAX * drag.w * 1.04);                                     // 画布一次撑到最大，拉动中不再重画
    }
    mw = rubber(drag.mw + (e.clientX - drag.x) / drag.w);
    if (!raf) raf = requestAnimationFrame(paint);                   // 一帧只排版一次
    if (drag.car === false) { try { drag.el.setPointerCapture(e.pointerId); } catch (_) {} }
    e.preventDefault();
  }
  function up(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag; drag = null; pg.classList.remove('dragging');
    pg.querySelectorAll('.carphoto img, .carphoto canvas.fl').forEach(im => { im.style.height = ''; }); pg.style.removeProperty('--cs');
    if (d.on) Split.dragEnd = Date.now();
    if (d.yt) {
      pg.classList.remove('ytdrag'); sp.style.transform = '';
      if (d.on && e && e.clientX - d.x < -innerWidth * 0.05) Embed.close(false);   // 往左划超过一点就收起 YT
      return;
    }
    if (raf) { cancelAnimationFrame(raf); raf = 0; paint(); }
    if (!d.on) return;
    if (d.embed) { if (d.ok && e) { drag = d; embedMove(e, true); drag = null; } return; }
    if (!d.moved && !d.car) { apply(mw < 0.02 ? MAX : 0, true); return; }   // 点一下把手：直接全开 70% / 收起
    apply(mw < 0.1 ? 0 : mw, true);

  }
  sp.addEventListener('pointerdown', e => down(e, false));
  cp.addEventListener('pointerdown', e => down(e, true));
  const pk = $('peekTap');                                           // 左上角小地图上往右拉，也能直接把地图拉出来（跟手）
  pk.addEventListener('pointerdown', e => down(e, true));
  pk.addEventListener('click', e => { if (Date.now() - (Split.dragEnd || 0) < 400) e.stopImmediatePropagation(); }, true);
  // 手指在别的地方放开、或被系统中断：也要正常收尾
  addEventListener('pointerup', e => { if (drag && e.pointerId === drag.id) up(e); }, true);
  addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) up(e); }, true);
  for (const el of [sp, cp, pk]) { el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); }
  apply(mw, false);
  return { set: v => apply(v, true), temp: v => apply(v, false), get: () => mw, MAX };
})();

/* ---------- 日夜主题 ---------- */
/* 日夜模式：light 白天 / dark 夜间 / system 跟随系统 / time 自定义时间 */
const Theme = {
  lux: null, luxAt: 0, sysDark: null,
  systemDark() {
    if (this.sysDark != null) return this.sysDark;
    const b = BRIDGE(); try { if (b && b.isSystemDark) return !!b.isSystemDark(); } catch (e) {}
    try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return true; }
  },
  isNight() {
    const d = new Date(), m = d.getHours() * 60 + d.getMinutes(), p = s => { const a = (s || '00:00').split(':'); return (+a[0]) * 60 + (+a[1]); };
    const day = p(CFG.dayStart), night = p(CFG.nightStart);
    return day <= night ? (m < day || m >= night) : !(m >= night && m < day);
  },
  apply() {
    const night = CFG.theme === 'time' ? this.isNight() : CFG.theme === 'system' ? this.systemDark() : CFG.theme === 'dark';
    const t = night ? 'dark' : 'light';
    if (document.documentElement.dataset.theme !== t) { document.documentElement.dataset.theme = t; MapView.theme(); }   // 同一个瓦片源只换滤镜，不用重新下载
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = night ? '#06080b' : '#dfe4ea';
  }
};
window.setLight = lux => { Theme.lux = +lux; Theme.luxAt = Date.now(); };          // 保留给 ESP32 光线传感器用（暂不参与切换）
window.setSystemDark = on => { Theme.sysDark = !!on; if (CFG.theme === 'system') Theme.apply(); };
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => { if (!BRIDGE()) { Theme.sysDark = e.matches; if (CFG.theme === 'system') Theme.apply(); } }); } catch (e) {}
setInterval(() => { Theme.apply(); Dim.apply(); }, 30000);

/* ---------- 晚上自动调暗：只调本应用窗口亮度（不用系统权限），白天交还系统 ---------- */
/* 屏幕亮度三种：auto = 按平板的环境光传感器自动调（Java 里做，反应快）；night = 晚上调暗；system = 交给系统 */
var Dim = {
  cur: null, auto: null,
  mode() { return CFG.brightMode || (CFG.nightDim ? 'night' : 'system'); },
  apply(force) {
    const b = BRIDGE(), m = this.mode(), auto = m === 'auto';
    try { $('briIc').classList.toggle('man', m === 'manual'); } catch (e) {}
    if (m === 'manual') {                                             // 底栏亮度键拖过：锁住这个亮度，直到再拖或在设置里改回去
      if (this.auto !== false || force) { this.auto = false; if (b && b.setAutoBrightness) { try { b.setAutoBrightness(false, 0); } catch (e) {} } }
      const want = clamp((+CFG.manualBright || 60) / 100, 0.05, 1);
      if (want === this.cur && !force) return; this.cur = want;
      if (b && b.setBrightness) { try { b.setBrightness(want); } catch (e) {} }
      return;
    }
    if (auto !== this.auto || force) { this.auto = auto; if (b && b.setAutoBrightness) { try { b.setAutoBrightness(auto, (+CFG.brightBias || 0) / 100); } catch (e) {} } if (auto) { this.cur = null; return; } }
    if (auto) return;
    const want = m === 'night' && Theme.isNight() ? clamp((+CFG.dimLevel || 40) / 100, 0.1, 0.9) : -1;
    if (want === this.cur && !force) return; this.cur = want;
    if (b && b.setBrightness) { try { b.setBrightness(want); } catch (e) {} }
  }
};

/* ---------- 开车时锁定设置页 ---------- */
var DriveLock = {
  passUntil: 0,
  v: 0,
  check(v) { this.v = v || 0; document.body.classList.toggle('drivelock', !!CFG.driveLock && (v || 0) > 15 && Date.now() > this.passUntil); }
};
