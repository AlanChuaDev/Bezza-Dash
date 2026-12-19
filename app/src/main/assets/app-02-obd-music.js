/* app.js 拆出来的第 2 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
/* ================= 音乐 ================= */
let lastMedia = store.get('lastMedia', null);              // 上一首（音乐 app 没开时显示，方便一键续播）
function setMedia(m) {
  m = m || {};
  MEDIA.title = m.title || ''; MEDIA.artist = m.artist || ''; MEDIA.playing = !!m.playing;
  MEDIA.position = +m.position || 0; MEDIA.duration = +m.duration || 0; MEDIA.has = !!(m.title || m.artist); MEDIA.posAt = Date.now();
  if ('art' in m) MEDIA.art = m.art || '';                 // 封面只在换歌时传
  else if (MEDIA.has && (!MEDIA.art || MEDIA.artFor !== MEDIA.title + '|' + MEDIA.artist)) {
    // 网页重新载入过、或中间丢了封面：主动向 APK 要现在这首歌的封面
    const b = BRIDGE(); try { if (b && b.mediaArt) MEDIA.art = b.mediaArt() || ''; } catch (e) {}
  }
  if (Array.isArray(m.acts)) MEDIA.acts = m.acts; if ('rating' in m) MEDIA.rating = !!m.rating;
  if (MEDIA.has) MEDIA.artFor = MEDIA.title + '|' + MEDIA.artist;   // 暂停时（没有歌曲资料）不清掉封面，换歌才换
  if (MEDIA.has && (!lastMedia || lastMedia.title !== MEDIA.title || lastMedia.artist !== MEDIA.artist)) { lastMedia = { title: MEDIA.title, artist: MEDIA.artist }; store.set('lastMedia', lastMedia); }
  renderMedia();
  if (window.Lyrics) Lyrics.onMedia();
}
window.setMedia = setMedia;
/* 封面晚一点才下载好（音乐 app 只给网址时） */
window.setMediaArt = (key, art) => { if (MEDIA.has && key === MEDIA.title + '|' + MEDIA.artist && art) { MEDIA.art = art; MEDIA.artFor = key; renderMedia(); } };
function renderMedia() {
  $('media').classList.toggle('idle', !MEDIA.has);
  const nb = BRIDGE(); let idle = '需要安装 APK 才能读取播放状态', ok = true;
  if (nb) { try { if (nb.hasNotificationAccess) ok = nb.hasNotificationAccess(); } catch (e) {} idle = ok ? '点 ▶ 打开 ' + musicApp().name + ' 播放' : '点这里授权「读取正在播放」'; }
  if (MEDIA.has) { $('mTitle').textContent = MEDIA.title || '未知曲目'; $('mArtist').textContent = MEDIA.artist || '未知歌手'; }
  else if (lastMedia && nb && ok) { $('mTitle').textContent = lastMedia.title || '上次播放'; $('mArtist').textContent = '上次播放' + (lastMedia.artist ? ' · ' + lastMedia.artist : '') + ' · 点 ▶ 继续'; }
  else { $('mTitle').textContent = '没有正在播放'; $('mArtist').textContent = idle; }
  $('mPlay').firstElementChild.innerHTML = ICONS[MEDIA.playing ? 'pause' : 'play'];
  if (!Seek.on) $('mProg').style.transform = 'scaleX(' + (MEDIA.duration > 0 ? clamp(MEDIA.position / MEDIA.duration, 0, 1) : 0).toFixed(4) + ')';
  const art = MEDIA.has && MEDIA.art ? MEDIA.art : '';
  if ($('mArt').dataset.src !== art) {
    $('mArt').dataset.src = art; if (art) $('mArt').src = art; else $('mArt').removeAttribute('src');
    $('media').style.setProperty('--art', art ? 'url("' + art + '")' : 'none');
  }
  $('media').classList.toggle('hasart', !!art);
  MediaX.paint();
}
/* 收藏 / 随机 / 循环：用音乐 app 自己提供的按钮（YT Music 给 Android Auto 的那几个），没有就提示 */
var MediaX = {
  RE: { like: /like|thumb|heart|fav|喜欢|赞|收藏/i, shuffle: /shuffle|随机/i, repeat: /repeat|loop|循环/i },
  st: store.get('mediaX', {}),
  find(k) { return (MEDIA.acts || []).find(a => this.RE[k].test(a.a + ' ' + a.n)); },
  paint() {
    const key = MEDIA.title + '|' + MEDIA.artist;
    $('mLike').classList.toggle('on', !!(this.st.like || {})[key]);
    $('mShuf').classList.toggle('on', !!this.st.shuffle);
    $('mRep').classList.toggle('on', !!this.st.repeat); $('mRep').classList.toggle('one', this.st.repeat === 2);
    ['like', 'shuffle', 'repeat'].forEach(k => $(k === 'like' ? 'mLike' : k === 'shuffle' ? 'mShuf' : 'mRep').classList.toggle('na', !!MEDIA.acts && !this.find(k) && !(k === 'like' && MEDIA.rating)));
  },
  run(k) {
    if (!MEDIA.has) { toast('先播放一首歌'); return; }
    const b = BRIDGE(), a = this.find(k); let ok = false;
    if (b && b.mediaCustom) { try { ok = b.mediaCustom(a ? a.a : '', k === 'like' && !a && !!MEDIA.rating); } catch (e) {} }
    else if (CFG.demo || !b) ok = true;                                    // 网页演示：只改按钮样子
    if (!ok) { toast(musicApp().name + ' 没有提供「' + ({ like: '收藏', shuffle: '随机播放', repeat: '循环播放' })[k] + '」按钮'); return; }
    const key = MEDIA.title + '|' + MEDIA.artist;
    if (k === 'like') { const L = this.st.like = this.st.like || {}; if (L[key]) delete L[key]; else L[key] = 1; const ks = Object.keys(L); if (ks.length > 300) delete L[ks[0]]; toast(L[key] ? '已收藏' : '已取消收藏', 1400); }
    if (k === 'shuffle') { this.st.shuffle = !this.st.shuffle; toast(this.st.shuffle ? '随机播放' : '顺序播放', 1400); }
    if (k === 'repeat') { this.st.repeat = ((this.st.repeat || 0) + 1) % 3; toast(['关闭循环', '列表循环', '单曲循环'][this.st.repeat], 1400); }
    store.set('mediaX', this.st); this.paint();
  }
};
/* 点「本次行程」（开车时的小卡 / 音乐卡第二页）→ 车辆中心的行程页 */
document.querySelector('#media .mp-trip').addEventListener('click', () => Pages.go('hub', 'trip'));
$('driveCard').addEventListener('click', () => Pages.go('hub', 'trip'));
document.querySelectorAll('[data-mx]').forEach(b => b.addEventListener('click', () => MediaX.run(b.dataset.mx)));
/* 音乐卡三页：滑动换页，小圆点跟着走，记住上次看的那页 */
var MPages = {
  cur: 0,
  init() {
    const el = $('mPages');
    el.addEventListener('scroll', () => { const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)); if (i !== this.cur) this.set(i, true); }, { passive: true });
    $('mDots').addEventListener('click', e => { const ds = [...$('mDots').children], i = ds.indexOf(e.target); if (i >= 0) this.go(i); });
    const i = store.get('mPage', 0); if (i) setTimeout(() => this.go(i, true), 300);
  },
  set(i, fromScroll) { this.cur = i; [...$('mDots').children].forEach((d, k) => d.classList.toggle('on', k === i)); store.set('mPage', i); if (i === 2) Tires.render(); },
  go(i, instant) { const el = $('mPages'); el.scrollTo({ left: i * el.clientWidth, behavior: instant ? 'auto' : 'smooth' }); this.set(i); }
};
MPages.init();
/* 胎压（第三页）：ESP32 送 tires:{fl,fr,rl,rr}（psi）；还没装硬件时显示 --，演示模式给假数据 */
var Tires = {
  get LOW() { return +CFG.tireLow || 30; }, get HIGH() { return +CFG.tireHigh || 42; },
  render() {
    let t = S.tires, demo = false;
    if (!t && CFG.demo) { t = { fl: 33, fr: 33, rl: 32, rr: 26 }; demo = true; }
    ['fl', 'fr', 'rl', 'rr'].forEach(k => {
      const v = t && isFinite(+t[k]) && t[k] !== null ? +t[k] : null, K = k.toUpperCase();
      const low = v != null && v < this.LOW, hi = v != null && v > this.HIGH;
      $('tp' + K).firstChild.textContent = v == null ? '--' : Math.round(v);
      $('tp' + K).classList.toggle('low', low); $('tp' + K).classList.toggle('hi', hi);
      $('tpw' + K).classList.toggle('low', low); $('tpw' + K).classList.toggle('hi', hi);
    });
    $('tpSub').textContent = demo ? 'PSI · 演示' : t ? 'PSI' : CFG.tpmsOn ? '等传感器讯号…（车子开一下才会送）' : '设置 → 车辆 打开胎压传感器';
  }
};
/* =====================================================================
   OBD（蓝牙插头，ELM327）：APK 连插头、一直问资料，送 window.onObd({...})
   · 车速、转速、水温、进气温度、油门、负荷、进气量、进气压力、电压、油量（有给才有）
   · 油耗：有进气量（MAF）直接算；没有就用进气压力 + 转速 + 1.3 升排量估算
   ===================================================================== */
var Obd = {
  st: 'off', why: '', d: {}, at: 0, pids: [], id: '', dtcTxt: '', lastSay: {},
  fresh() { return Date.now() - this.at < 3500; },
  active() { return CFG.obdOn && (!!CFG.obdAddr || CFG.demo); },
  start() {
    const b = BRIDGE();
    clearInterval(this.demoT);
    if (CFG.demo && CFG.obdOn) { this.st = 'demo'; this.demoT = setInterval(() => this.demoTick(), 1000); this.paint(); return; }
    if (!b || !b.obdConnect) { this.st = CFG.obdOn ? 'noapk' : 'off'; this.paint(); return; }
    if (!CFG.obdOn || !CFG.obdAddr) { try { b.obdStop(); } catch (e) {} this.st = 'off'; this.d = {}; this.at = 0; this.paint(); return; }
    if (!this.perm()) { this.st = 'perm'; this.paint(); return; }
    try { b.obdConnect(CFG.obdAddr); } catch (e) {}
  },
  perm() { const b = BRIDGE(); try { return !!JSON.parse(b.btStatus()).perm; } catch (e) { return false; } },
  askPerm(then) {
    const b = BRIDGE(); if (!b || !b.btRequest) return;
    window.onBtPerm = ok => { window.onBtPerm = null; if (ok) then(); else toast('没有蓝牙权限，连不了 OBD 和胎压传感器', 3000); };
    b.btRequest();
  },
  demoTick() {
    const v = currentSpeed().v || 0, d = this.d;
    Object.assign(d, { speed: Math.round(v), rpm: Math.round(750 + v * 28 + Math.random() * 60), coolant: 88, iat: 34, throttle: +(8 + v / 6).toFixed(1), load: +(22 + v / 3).toFixed(1), map: Math.round(32 + v / 2), volt: 14.1, t: Date.now() });
    this.at = Date.now(); this.derive(); this.paint();
  },
  onMsg(o) {
    if (o.state) this.st = o.state;
    if (o.why != null) this.why = o.why; else if (o.state === 'on' && !o.t) this.why = '';
    if (o.pids) this.pids = o.pids;
    if (o.id) this.id = o.id;
    if (o.t) { Object.assign(this.d, o); this.at = Date.now(); this.derive(); }
    if (o.state && o.state !== 'on') this.at = 0;
    this.paint();
  },
  derive() {
    const d = this.d;
    let maf = d.maf;
    if (maf == null && d.map != null && d.rpm != null) {                 // 进气压力法：MAF ≈ MAP × 转速/120 × 排量 × 充气效率 × 空气分子量 /(R × 温度)
      const T = (d.iat != null ? d.iat : 30) + 273.15;
      maf = d.map * 1000 * (d.rpm / 120) * 1.329e-3 * 0.85 * 0.02897 / (8.314 * T);
    }
    d.lph = maf != null ? maf * 3600 / (14.7 * 745) : null;            // 汽油：空燃比 14.7、密度 745 g/L
    d.l100 = d.lph != null && d.speed > 5 ? d.lph / d.speed * 100 : null;
    this.pedal(d);
    if (!ESP.connected && d.volt != null) S.volt = d.volt;
    try { FuelAvg.tick(d); } catch (e) {}
    this.alerts();
  },
  /* 油门踏板：D / E 两个读数自己学成 0–100（d.pedN）；车子没给踏板就没有 d.pedN，别处退回用油门开度 */
  pedCal: null,
  pedal(d) {
    if (!window.ObdX || CFG.obdPedal === false) { d.pedN = null; return; }
    const key = CFG.pedSrc === 'E' ? 'pedE' : 'pedD', raw = d[key];
    if (raw == null) { d.pedN = null; return; }
    if (!this.pedCal) this.pedCal = Object.assign({ pedD: {}, pedE: {} }, CFG.pedCal || {});
    const c = this.pedCal[key] = this.pedCal[key] || {}, lo = c.lo, hi = c.hi;
    d.pedN = ObdX.pedNorm(c, raw);
    if (d.pedN != null) { this.hs = this.hs || { h: [], on: false }; if (ObdX.hardStep(this.hs, d.pedN, Date.now())) this.hardN = (this.hardN || 0) + 1; this.pmax = Math.max(this.pmax || 0, d.pedN); }
    if (c.lo !== lo || c.hi !== hi) { CFG.pedCal = this.pedCal; if (!this._pcs || Date.now() - this._pcs > 30000) { this._pcs = Date.now(); saveCfg(); } }
  },
  pedReset() { this.pedCal = null; CFG.pedCal = null; saveCfg(); toast('踏板读数会重新学：松脚一次、再踩到底一次', 3200); },
  /* 长期燃油修正 / 催化器 / 清码后里程 */
  trim: { v: [] }, trimR: null,
  extra(d) {
    if (!window.ObdX) return;
    this.trimR = ObdX.ltftStep(this.trim, d, Date.now());
  },
  extraWarn() {
    const w = [];
    if (!window.ObdX || !this.fresh()) return w;
    if (CFG.obdWarnTrim !== false) { const t = ObdX.ltftText(this.trimR); if (t) w.push({ lvl: 'warn', text: t }); }
    if (CFG.obdWarnCat !== false) { const t = ObdX.catText(this.d.cat, +CFG.obdCatC || 900); if (t) w.push({ lvl: 'warn', text: t }); }
    return w;
  },
  /* 严重的（水温、充电）大字 + 语音，每种 10 分钟最多说一次 */
  alerts() {
    const d = this.d, say = (k, t) => { if (Date.now() - (this.lastSay[k] || 0) < 600e3) return; this.lastSay[k] = Date.now(); try { chime('over'); } catch (e) {} toast('⚠ ' + t, 6000); sayNow(t); };
    if (CFG.obdWarnHot !== false && d.coolant != null && d.coolant >= (+CFG.obdHotC || 105)) { if (Date.now() - (this.lastSay.hot || 0) >= 600e3) Alert.show({ title: '水温过高 ' + d.coolant + '°C', sub: '请马上靠边停车熄火', kind: 'danger', ms: 15000 }); say('hot', '水温过高，' + d.coolant + ' 度，请马上靠边停车熄火'); }
    try { Limits.obd(d, say); } catch (e) {}
    try {
      this.extra(d);
      const tw = (k, t) => { if (Date.now() - (this.lastSay[k] || 0) < 3600e3) return; this.lastSay[k] = Date.now(); toast('⚠ ' + t, 7000, 'warn'); };      // 只提醒：每种 1 小时最多弹一次
      this.extraWarn().forEach((x, i) => tw('x' + (x.text.slice(0, 4)) + i, x.text));
    } catch (e) {}
    if (false) say('chg', d.volt < 13 ? '充电异常，电压只有 ' + d.volt.toFixed(1) + ' 伏，发电机或皮带可能有问题' : '电压过高 ' + d.volt.toFixed(1) + ' 伏');
  },
  warnings(w) {
    if (!this.fresh()) return;
    const d = this.d;
    if (CFG.obdWarnHot !== false && d.coolant != null && d.coolant >= (+CFG.obdHotC || 105)) w.push({ lvl: 'bad', text: '水温过高 ' + d.coolant + '°C，马上靠边停车熄火' });
    if (CFG.obdWarnCharge !== false && Limits.vState) w.push({ lvl: 'bad', text: Limits.vState });
    this.extraWarn().forEach(x => w.push(x));
  },
  label() {
    return { off: CFG.obdOn ? '还没选插头' : '已关闭', connecting: '连接中…', on: this.fresh() ? '已连接' : '已连接，等资料', idle: '插头连着，引擎没开', noecu: '车子电脑没回应（引擎开了吗？）', err: '连不上，5 秒后再试', perm: '要蓝牙权限', noapk: '只有平板 APK 能用', demo: '演示资料' }[this.st] || this.st;
  },
  ITEMS: [['rpm', 0x0C, '转速', 'rpm', 0], ['speed', 0x0D, '车速', 'km/h', 0], ['coolant', 0x05, '水温', '°C', 0], ['iat', 0x0F, '进气温度', '°C', 0],
    ['throttle', 0x11, '油门', '%', 0], ['load', 0x04, '引擎负荷', '%', 0], ['volt', 0x42, '电压', 'V', 1], ['fuel', 0x2F, '油量', '%', 0],
    ['l100', 0, '即时油耗', 'L/100km', 1], ['lph', 0, '油耗（每小时）', 'L/h', 1], ['maf', 0x10, '进气量', 'g/s', 1], ['map', 0x0B, '进气压力', 'kPa', 0],
    ['pedN', 0, '油门踏板（算好的）', '%', 0], ['pedD', 0x49, '踏板读数 D', '%', 1], ['pedE', 0x4A, '踏板读数 E', '%', 1],
    ['ltft', 0x07, '长期燃油修正', '%', 1], ['stft', 0x06, '短期燃油修正', '%', 1], ['cat', 0x3C, '催化器温度', '°C', 0], ['f21', 0, '疑似油量字节（试验）', '', 0]],
  paint() {
    // 车辆页的引擎资料
    const show = CFG.obdOn && CFG.obdShowCar !== false;
    if ($('obdStats')) $('obdStats').style.display = show ? '' : 'none';
    if (show) {
      const f = this.fresh(), d = f ? this.d : {};
      setStat('s-rpm', d.rpm != null ? d.rpm : null, 0, v => v / 6500, v => v > 6000 ? 'bad' : v > 5000 ? 'warn' : '');
      setStat('s-cool', d.coolant != null ? d.coolant : null, 0, v => (v - 40) / 80, v => v >= (+CFG.obdHotC || 105) ? 'bad' : v >= (+CFG.obdHotC || 105) - 7 ? 'warn' : '');
      const useL100 = d.l100 != null;
      $('s-fuelcU').textContent = useL100 ? 'L/100km' : 'L/h';
      setStat('s-fuelc', useL100 ? d.l100 : d.lph != null ? d.lph : null, 1, v => v / (useL100 ? 15 : 3));
      setStat('s-load', d.load != null ? d.load : null, 0, v => v / 100);
    }
    // 车辆页：引擎资料下面一行小字（有的才显示）
    const ex = $('obdExtra');
    if (ex) {
      const f = this.fresh(), d = f ? this.d : {}, bits = [];
      if (show && d.pedN != null) bits.push('油门踏板 ' + Math.round(d.pedN) + '%');
      if (show && this.trimR && this.trimR.mean != null && this.trimR.n >= 5) bits.push('长期燃油修正 ' + (this.trimR.mean > 0 ? '+' : '') + this.trimR.mean.toFixed(1) + '%');
      if (show && d.cat != null) bits.push('催化器 ' + Math.round(d.cat) + '°C');
      const sc = window.ObdX ? ObdX.sinceText(this.d) : ''; if (show && sc) bits.push(sc);
      if (show && d.f21 != null && window.ObdX && CFG.obdTestRange !== false) bits.push('试验续航约 ' + ObdX.testRange(d.f21) + ' km（油量字节 ' + d.f21 + '，只供对照仪表板）');
      ex.style.display = bits.length ? '' : 'none'; ex.textContent = bits.join(' · ');
    }
    // 设置页
    const st = $('obdState'); if (!st) return;
    st.textContent = this.label();
    $('obdWhy').textContent = this.why || (this.id ? '插头：' + this.id : '');
    $('obdDev').textContent = CFG.obdAddr ? (CFG.obdName || '未命名') + ' · ' + CFG.obdAddr : '还没选';
    const f = this.fresh(), d = this.d, known = this.pids.length > 0;
    $('obdLive').innerHTML = !CFG.obdOn ? '' : this.ITEMS.map(([k, pid, n, u, dg]) => {
      const v = f ? d[k] : null, na = known && pid && !this.pids.includes(pid) && !(k === 'volt');
      return '<div class="' + (na ? 'na' : '') + '"><b>' + (v == null ? '--' : (+v).toFixed(dg)) + '</b><small>' + n + ' · ' + u + (na ? '（车子没提供）' : '') + '</small></div>';
    }).join('');
    if (this.dtcTxt) $('obdDtc').textContent = this.dtcTxt;
    if ($('obdSince') && window.ObdX) { const t = ObdX.sinceText(this.d); if (t && f) $('obdSince').textContent = t + (this.d.sinceMin != null ? ' · 引擎运转 ' + Math.round(this.d.sinceMin / 60) + ' 小时' : ''); }
  },
  /* 选插头：已配对的 + 附近扫到的，像 OBD 的排前面 */
  pick() {
    const b = BRIDGE();
    if (!b || !b.btDevices) { toast('只有平板 APK 能连 OBD'); return; }
    if (!this.perm()) { this.askPerm(() => this.pick()); return; }
    let st = {}; try { st = JSON.parse(b.btStatus()); } catch (e) {}
    if (!st.on) { toast('先打开平板的蓝牙', 2600); b.btSettings(); return; }
    let list = []; try { list = JSON.parse(b.btDevices()) || []; } catch (e) {}
    toast('正在找附近的蓝牙设备（6 秒）…', 2400);
    window.onBtScan = o => {
      if (o && o.addr && !list.some(x => x.addr === o.addr)) list.push(o);
      if (!o || !o.done) return;
      window.onBtScan = null;
      const like = x => /obd|elm|v-?link|icar|vgate|konnwei|obdlink|obdii|327/i.test(x.name || '');
      list.sort((x, y) => (like(y) - like(x)) || ((y.bonded ? 1 : 0) - (x.bonded ? 1 : 0)));
      const btns = list.slice(0, 8).map(x => ({ t: (like(x) ? '⭐ ' : '') + (x.name || '未命名'), sub: x.addr + (x.bonded ? ' · 已配对' : x.ble ? ' · BLE' : ''), run: () => { CFG.obdAddr = x.addr; CFG.obdName = x.name || ''; CFG.obdOn = true; saveCfg(); Settings.refresh(); this.start(); toast('已选 ' + (x.name || x.addr) + '，正在连接…', 2600); } }));
      btns.push({ t: '去蓝牙设置配对', sub: '经典蓝牙的插头（例如 iCar 2 蓝牙版）要先配对，密码 1234 或 0000', run: () => b.btSettings() });
      btns.push({ t: '取消' });
      Ask.show('选择 OBD 插头', list.length ? '插头要插在车上、车子开到 ACC 或发动才找得到' : '没找到蓝牙设备：插头插好、车子发动后再试，或先去蓝牙设置配对', btns);
    };
  },
  job(what) {
    const b = BRIDGE();
    if (CFG.demo && CFG.obdOn) { this.onJob(what === 'dtc' ? { dtc: ['P0171'] } : { cleared: true }); return; }
    if (!b || !b.obdJob || this.st !== 'on') { toast('OBD 还没连上', 2200); return; }
    $('obdDtc').textContent = what === 'dtc' ? '正在读取…' : '正在清除…';
    b.obdJob(what);
  },
  /* OBD 体检：APK 把车子肯回答的全问一遍（CarLink.scan），这里加个报告头、存起来、弹出来看（可复制） */
  scanning: false,
  scan() {
    const b = BRIDGE();
    if (CFG.demo && CFG.obdOn) { this.scanDone('（演示模式没有真的车）'); return; }
    if (!b || !b.obdJob || this.st !== 'on') { toast('OBD 还没连上（车要发动着）', 2600); return; }
    if (this.scanning) { toast('正在体检，等一下', 1800); return; }
    this.scanning = true;
    const i = $('obdScanInfo'); if (i) i.textContent = '体检中…约半分钟到一分钟，先别熄火';
    toast('开始 OBD 体检，约一分钟', 3000);
    b.obdJob('scan');
    clearTimeout(this._scanT); this._scanT = setTimeout(() => { if (this.scanning) { this.scanning = false; if (i) i.textContent = '体检超时：插头没回应，再试一次'; } }, 180000);
  },
  scanDone(txt) {
    this.scanning = false; clearTimeout(this._scanT);
    const d = new Date(), p2 = n => String(n).padStart(2, '0'), at = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
    const head = 'Bezza Dash · OBD 体检报告\n时间：' + at + '\n插头：' + (CFG.obdName || '') + ' ' + (CFG.obdAddr || '') + '\n连线时车子报的支持项：' + (this.pids.length ? this.pids.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' ') : '—') + '\n\n';
    const rep = head + txt;
    try { store.set('obdScan', { at, txt: rep }); } catch (e) {}
    const i = $('obdScanInfo'); if (i) i.textContent = '上次体检：' + at + '（点「上次报告」可再看、复制）';
    this.scanShow(rep);
  },
  scanLast() {
    let r = null; try { r = store.get('obdScan', null); } catch (e) {}
    if (!r || !r.txt) { toast('还没有体检过', 2000); return; }
    this.scanShow(r.txt);
  },
  scanShow(txt) {
    let bg = $('obdScanBg');
    if (!bg) {
      bg = document.createElement('div'); bg.id = 'obdScanBg';
      bg.style.cssText = 'position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
      bg.innerHTML = '<div class="glass" style="width:min(150vh,94vw);max-height:88vh;display:flex;flex-direction:column;border-radius:2vh;padding:2vh">'
        + '<b style="font-size:2.2vh;font-weight:500">OBD 体检报告</b>'
        + '<small style="color:var(--dim);font-size:1.4vh;margin:.4vh 0 1vh">点「复制」，到车机上的 WhatsApp 等 app 贴给自己，再转给 Claude；也可以直接截图（往下滑还有）</small>'
        + '<pre id="obdScanTxt" style="flex:1;min-height:0;overflow:auto;margin:0;padding:1.2vh;border-radius:1.2vh;background:var(--card2);color:var(--txt);font-size:1.5vh;line-height:1.5;white-space:pre-wrap;word-break:break-all;user-select:text"></pre>'
        + '<div style="display:grid;grid-template-columns:1fr 1fr;gap:1vh;margin-top:1.2vh"><button class="pbtn" id="obdScanCopy">复制</button><button class="pbtn" id="obdScanX">关闭</button></div></div>';
      document.body.appendChild(bg);
      $('obdScanX').addEventListener('click', () => { bg.style.display = 'none'; });
      $('obdScanCopy').addEventListener('click', () => {
        const t = $('obdScanTxt').textContent;
        try { navigator.clipboard.writeText(t).then(() => toast('已复制', 2000), () => this.scanCopyOld(t)); } catch (e) { this.scanCopyOld(t); }
      });
    }
    $('obdScanTxt').textContent = txt; bg.style.display = 'flex'; $('obdScanTxt').scrollTop = 0;
  },
  scanCopyOld(t) {
    try { const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-999px'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('已复制', 2000); }
    catch (e) { toast('这里复制不了，请直接截图', 3000); }
  },
  DTC: { P0100: '进气量传感器（MAF）线路', P0101: '进气量传感器读数不对', P0110: '进气温度传感器线路', P0115: '水温传感器线路', P0116: '水温传感器读数不对', P0118: '水温传感器讯号过高', P0120: '油门位置传感器线路',
    P0128: '引擎一直热不起来（节温器可能卡开）', P0130: '前含氧传感器线路', P0133: '前含氧传感器反应慢', P0135: '前含氧传感器加热器', P0136: '后含氧传感器线路', P0141: '后含氧传感器加热器', P0171: '混合气太稀（漏气、喷油嘴或进气量传感器）', P0172: '混合气太浓',
    P0300: '多缸失火（火花塞、点火线圈）', P0301: '第 1 缸失火', P0302: '第 2 缸失火', P0303: '第 3 缸失火', P0304: '第 4 缸失火', P0325: '爆震传感器', P0335: '曲轴位置传感器', P0340: '凸轮轴位置传感器', P0420: '三元催化器效率低',
    P0440: '油箱蒸汽回收系统', P0443: '炭罐电磁阀', P0455: '油箱蒸汽大漏（油箱盖没盖紧？）', P0500: '车速传感器', P0505: '怠速控制', P0560: '系统电压', P0562: '系统电压太低', P0563: '系统电压太高', P0600: '引擎电脑通讯', P0700: '自排变速箱有故障（另有故障码）', P0705: '排挡位置开关', P0715: '变速箱输入转速传感器', P0720: '变速箱输出转速传感器' },
  dtcName(c) {
    if (this.DTC[c]) return this.DTC[c];
    const sys = { P: '引擎 / 变速箱', C: '底盘（ABS 等）', B: '车身', U: '电脑通讯' }[c[0]] || '';
    return sys + (c[1] === '1' ? '（原厂专用码，要查 Perodua 资料）' : '');
  },
  onJob(o) {
    if (o.scan != null) { this.scanDone(o.scan); return; }
    if (o.err && this.scanning) { this.scanning = false; clearTimeout(this._scanT); const i = $('obdScanInfo'); if (i) i.textContent = '体检失败：' + o.err; toast('体检失败：' + o.err, 4000); return; }
    if (o.err) this.dtcTxt = '失败：' + o.err;
    if (o.dtc) try { Drives.dtc(o.dtc); } catch (e) {}
    else if (o.dtc) this.dtcTxt = o.dtc.length ? o.dtc.map(c => c + ' ' + this.dtcName(c)).join('；') : '没有故障码 ✓';
    else if ('cleared' in o) this.dtcTxt = o.cleared ? '已清除故障码（问题没修好的话故障灯会再亮）' : '清除失败（车子没回应）';
    this.paint();
    if (o.dtc && o.dtc.length) Ask.show('故障码', o.dtc.map(c => c + '：' + this.dtcName(c)).join('\n'), [{ t: '知道了', pri: true }]);
  }
};
window.onObd = o => { try { Obd.onMsg(typeof o === 'string' ? JSON.parse(o) : o); } catch (e) {} };
window.onObdJob = o => { try { Obd.onJob(typeof o === 'string' ? JSON.parse(o) : o); } catch (e) {} };

/* =====================================================================
   蓝牙胎压传感器：APK 只听广播，原始资料送 window.onTpms({a 地址, n 名称, r 讯号, m [厂商资料 hex], s [服务资料 hex]})
   · 甲种（TPMSII / ZEEPIN / TP630）：厂商资料 18 字节，开头 0001；第 3 字节 80–83 = 第几个轮子
   · 乙种（SYTPMS，名称「BR」）：厂商资料 7 字节：状态、电压/10、温度、绝对胎压/10 psi、校验
   ===================================================================== */
var Tpms = {
  sensors: store.get('tpmsSensors', {}), diag: false, raw: {},
  start() { const b = BRIDGE(); if (!b || !b.tpmsScan) return; if ((CFG.tpmsOn || this.diag) && !Obd.perm()) { Obd.askPerm(() => this.start()); return; } try { b.tpmsScan(!!CFG.tpmsOn || this.diag, this.diag); } catch (e) {} this.apply(); },
  toggleDiag() {
    const b = BRIDGE(); if (!b || !b.tpmsScan) { toast('只有平板 APK 能用'); return; }
    this.diag = !this.diag; this.raw = {}; $('tpmsDiag').textContent = this.diag ? '停止侦测' : '开始侦测'; this.start(); this.paint();
    if (this.diag) toast('侦测中：靠近轮胎，传感器每几分钟才送一次，转一下轮子或打一点气会马上送', 4000);
  },
  le(h, i, n) { let v = 0; for (let k = n - 1; k >= 0; k--) v = v * 256 + parseInt(h.substr((i + k) * 2, 2), 16); return v; },
  decode(o) {
    for (const m of o.m || []) {
      if (m.length === 36 && m.startsWith('0001')) {                    // 甲种
        let c = this.le(m, 12, 4); if (c > 0x7fffffff) c -= 0x100000000;
        return { id: m.substr(6, 10), kind: 'TPMSII', idx: parseInt(m.substr(4, 2), 16) - 0x80, psi: this.le(m, 8, 4) / 1000 * 0.1450377, c: c / 100, batt: parseInt(m.substr(32, 2), 16) + '%', alarm: parseInt(m.substr(34, 2), 16) };
      }
      if (m.length === 14 && (o.n === 'BR' || !o.n)) {                   // 乙种
        let c = parseInt(m.substr(4, 2), 16); if (c > 127) c -= 256;
        return { id: o.a, kind: 'SYTPMS', idx: null, psi: Math.max(0, parseInt(m.substr(6, 4), 16) / 10 - 14.5), c, batt: (parseInt(m.substr(2, 2), 16) / 10).toFixed(1) + 'V', alarm: parseInt(m.substr(0, 2), 16) & 0x80 ? 1 : 0 };
      }
    }
    return null;
  },
  onAdv(o) {
    if (this.diag) { this.raw[o.a] = o; this.paint(); }
    const s = this.decode(o); if (!s) return;
    s.at = Date.now(); s.a = o.a;
    this.sensors[s.id] = s; store.set('tpmsSensors', this.sensors);
    this.apply(); this.paint();
  },
  wheel(s) { const m = CFG.tpmsMap || {}; if (m[s.id]) return m[s.id] === 'none' ? null : m[s.id]; return s.idx >= 0 && s.idx < 4 ? ['fl', 'fr', 'rl', 'rr'][s.idx] : null; },
  assign(id, w) {
    const m = CFG.tpmsMap = Object.assign({}, CFG.tpmsMap || {});
    for (const k in m) if (m[k] === w && k !== id && w !== 'none') delete m[k];     // 一个轮子只能有一个传感器
    m[id] = w; saveCfg(); this.apply(); this.paint();
  },
  apply() {
    if (!CFG.tpmsOn) return;
    const t = { fl: null, fr: null, rl: null, rr: null }; let any = false;
    for (const id in this.sensors) {
      const s = this.sensors[id], w = this.wheel(s);
      if (!w || Date.now() - s.at > 6 * 3600e3) continue;                // 6 小时没收到就不算
      t[w] = Math.round(s.psi * 10) / 10; any = true;
    }
    S.tires = any ? t : null; Tires.render();
  },
  warnings(w) {
    if (!CFG.tpmsOn || !S.tires) return;
    const N = { fl: '左前', fr: '右前', rl: '左后', rr: '右后' }, low = +CFG.tireLow || 30;
    const bad = Object.keys(N).filter(k => S.tires[k] != null && S.tires[k] < low);
    if (bad.length) w.push({ lvl: bad.some(k => S.tires[k] < low - 6) ? 'bad' : 'warn', text: '胎压低：' + bad.map(k => N[k] + ' ' + Math.round(S.tires[k]) + ' psi').join('、') + '（标准 36 psi）' });
  },
  paint() {
    const box = $('tpmsList'); if (!box) return;
    const ids = Object.keys(this.sensors).sort((a, b) => this.sensors[b].at - this.sensors[a].at);
    $('tpmsState').textContent = !CFG.tpmsOn ? '已关闭' : ids.length ? ids.length + ' 个传感器' : '等讯号…';
    const W = [['fl', '左前'], ['fr', '右前'], ['rl', '左后'], ['rr', '右后'], ['none', '不用']];
    box.innerHTML = ids.slice(0, 8).map(id => {
      const s = this.sensors[id], w = this.wheel(s) || ((CFG.tpmsMap || {})[id] === 'none' ? 'none' : ''), age = Math.round((Date.now() - s.at) / 60000);
      return '<div class="tpmsrow"><div class="v"><b>' + s.psi.toFixed(1) + ' psi · ' + Math.round(s.c) + '°C</b><small>' + s.kind + ' · ' + esc(id) + ' · 电池 ' + s.batt + ' · ' + (age < 1 ? '刚刚' : age + ' 分钟前') + '</small></div>'
        + W.map(([k, n]) => '<button data-id="' + esc(id) + '" data-tw="' + k + '"' + (w === k ? ' class="on"' : '') + '>' + n + '</button>').join('') + '</div>';
    }).join('');
    const raw = Object.values(this.raw).sort((a, b) => b.r - a.r).slice(0, 25);
    $('tpmsRaw').textContent = this.diag ? (raw.length ? raw.map(o => (o.n || '（没名字）') + '  ' + o.a + '  ' + o.r + 'dBm\n  厂商: ' + (o.m.join(' ') || '-') + (o.s.length ? '\n  服务: ' + o.s.join(' ') : '')).join('\n') : '侦测中…（还没收到任何蓝牙广播）') : '';
  }
};
window.onTpms = o => { try { o = typeof o === 'string' ? JSON.parse(o) : o; if (o && !o.err) Tpms.onAdv(o); } catch (e) {} };
setInterval(() => { if (CFG.tpmsOn) { Tpms.apply(); } if (Obd.st === 'on' && !Obd.fresh()) Obd.paint(); }, 60e3);
/* =====================================================================
   「显示」页：所有读得到的资料放在一起看（平板、车速、引擎 OBD、胎压、车内 ESP32），每秒更新
   ===================================================================== */
var Disp = {
  on() { return Pages.cur === 'hub' && $('sub-disp').classList.contains('on'); },
  card(name, v, unit, dg, cls, lim) {
    const has = v != null && v !== '' && !(typeof v === 'number' && !isFinite(v));
    return '<div class="dv' + (has ? '' : ' na') + (cls ? ' ' + cls : '') + '"' + (lim ? ' data-lim="' + lim + '"' : '') + '><b>' + (has ? (typeof v === 'number' ? v.toFixed(dg || 0) : esc(v)) : '--') + (unit ? '<small>' + unit + '</small>' : '') + '</b><span>' + name + '</span></div>';
  },
  grp(title, src, cards) { return '<div class="cardx card dgrp"><h3>' + title + (src ? '<span class="src">' + src + '</span>' : '') + '</h3><div class="dg">' + cards.join('') + '</div></div>'; },
  render() {
    if (!this.on()) return;
    const C = this.card.bind(this), sp = currentSpeed(), f = GPSS.fix, o = Obd.fresh() ? Obd.d : {}, hot = +CFG.obdHotC || 105;
    const T = S.tires || {}, N = { fl: '左前', fr: '右前', rl: '左后', rr: '右后' }, low = +CFG.tireLow || 30;
    const tc = {}; for (const id in Tpms.sensors) { const s = Tpms.sensors[id], w = Tpms.wheel(s); if (w) tc[w] = s; }
    let html = '';
    html += this.grp('车速 / 定位', sp.src ? '来源：' + sp.src : '', [
      C('车速', sp.v != null ? Math.round(sp.v) : null, 'km/h', 0, +CFG.limSpeed > 0 && sp.v > +CFG.limSpeed ? 'bad' : '', 'speed'), C('GPS 精准度', f && f.accuracy != null ? Math.round(f.accuracy) : null, 'm'),
      C('定位', GPSS.perm === 'denied' ? '没权限' : gpsLost() ? '信号丢失' : f ? '正常' : null), C('方向', f && f.heading != null && isFinite(f.heading) ? Math.round(f.heading) : null, '°')]);
    const LK = { coolant: 'coolant', rpm: 'rpm', iat: 'iat', volt: 'volt', fuel: 'fuel' };
    html += this.grp('引擎（OBD）', CFG.obdOn ? Obd.label() : '设置 → 车辆连接 打开', Obd.ITEMS.map(([k, pid, n, u, dg]) => {
      const v = o[k] != null ? +o[k] : null, cls = v == null ? '' : Limits.cls(k, v, o);
      return C(n, v, u, dg, cls, LK[k]);
    }).concat([C('平均油耗（这趟）', FuelAvg.tripAvg(), 'L/100km', 1), C('平均油耗（最近）', FuelAvg.recentAvg(), 'L/100km', 1)]));
    html += this.grp('胎压', CFG.tpmsOn ? '标准 36 psi' : '设置 → 车辆连接 打开', ['fl', 'fr', 'rl', 'rr'].map(k => C(N[k] + '胎压', T[k] != null ? +T[k] : null, 'psi', 1, T[k] != null && (T[k] < low || T[k] > Tires.HIGH) ? (T[k] < low - 6 ? 'bad' : 'warn') : '', 'tireP'))
      .concat(['fl', 'fr', 'rl', 'rr'].map(k => C(N[k] + '温度', tc[k] ? Math.round(tc[k].c) : null, '°C', 0, tc[k] && tc[k].c >= (+CFG.limTireT || 75) ? 'bad' : '', 'tireT'))));
    html += this.grp('车内（ESP32）', ESP.connected ? '已连接' : CFG.demo ? '演示' : '还没接 ESP32', [
      C('车内温度', S.temp, '°C', 1, S.temp != null && S.temp >= CFG.warnTemp ? 'bad' : '', 'cabin'), C('湿度', S.hum, '%'), C('车电池', S.volt, 'V', 1, S.volt != null && ESP.connected && S.volt < CFG.warnVolt ? 'bad' : '', 'batt'), C('车门', DOOR_KEYS.some(k => S.doors[k] === true) ? '有门开着' : DOOR_KEYS.some(k => S.doors[k] === false) ? '全关' : null),
      C('锁', S.locked == null ? null : S.locked ? '已锁' : '没锁'), C('排挡', S.gear)]);
    html += this.grp('平板', '', [
      C('平板温度', Battery.temp, '°C', 0, Battery.temp >= Heat.thr() + 5 ? 'bad' : Battery.temp >= Heat.thr() ? 'warn' : '', 'tab'), C('电量', $('battT').textContent.replace('%', '') || null, '%'),
      C('充电', $('batt').classList.contains('chg') ? '充电中' : '没在充'), C('网络', navigator.onLine === false ? '没有网络' : '已连接')]);
    $('dispBox').innerHTML = html;
  }
};
setInterval(() => Disp.render(), 1000);

/* =====================================================================
   仪表报警值：仪表页长按卡片就能改（只有设了有意义的才能改）
   电压比较聪明：熄火、发动那一下、引擎开着分开看，持续一段时间才算，也记住你车子平常的电压
   ===================================================================== */
var Limits = {
  /* key: [标题, [[CFG 键, 说明, 默认, 步长, 单位, 最小, 最大]…]] */
  DEF: {
    coolant: ['水温', [['obdHotC', '高过多少报警（语音 + 大字）', 105, 1, '°C', 90, 125]]],
    rpm: ['转速', [['limRpm', '高过多少提醒（你的红线是 6000）', 5700, 100, 'rpm', 3000, 7000]]],
    iat: ['进气温度', [['limIat', '高过多少提醒（持续 30 秒）', 60, 1, '°C', 35, 90]]],
    fuel: ['油量', [['limFuel', '低过多少提醒加油', 15, 1, '%', 5, 40]]],
    volt: ['电压（OBD）', [['vRunLo', '引擎开着：连续 60 秒低过（发电机可能没在充电）', 12.4, 0.1, 'V', 11.5, 13.5], ['vHi', '引擎开着：连续 10 秒高过（充电电压太高）', 15.2, 0.1, 'V', 14.6, 16],
      ['vOff', '熄火 1 分钟后低过（电瓶偏弱）', 12.0, 0.1, 'V', 11.0, 12.6], ['vCrank', '发动那一下最低低过（电瓶老了）', 9.6, 0.1, 'V', 8, 11]]],
    tireP: ['胎压', [['tireLow', '低过多少提醒（标准 36）', 30, 1, 'psi', 20, 35], ['tireHigh', '高过多少提醒', 42, 1, 'psi', 37, 50]]],
    tireT: ['胎温', [['limTireT', '高过多少提醒', 75, 1, '°C', 50, 100]]],
    cabin: ['车内温度', [['warnTemp', '高过多少提醒（注意小孩、宠物）', 45, 1, '°C', 30, 70]]],
    batt: ['车电池（ESP32）', [['warnVolt', '低过多少提醒', 11.8, 0.1, 'V', 10.5, 12.6]]],
    tab: ['平板温度', [['heatAtC', '到多少度开始过热省电（和设置里同一个）', 35, 0.5, '°C', 30, 50]]],
    speed: ['车速', [['limSpeed', '超过多少提醒（0 = 不提醒；和限速提醒分开）', 0, 5, 'km/h', 0, 160]]]
  },
  get(k, dflt) { const v = +CFG[k]; return isFinite(v) && CFG[k] !== '' && CFG[k] != null ? v : dflt; },
  cls(k, v, o) {
    if (k === 'coolant') { const h = this.get('obdHotC', 105); return v >= h ? 'bad' : v >= h - 7 ? 'warn' : ''; }
    if (k === 'rpm') return v >= this.get('limRpm', 5700) ? 'bad' : '';
    if (k === 'iat') return v >= this.get('limIat', 60) ? 'warn' : '';
    if (k === 'fuel') return v <= this.get('limFuel', 15) ? 'warn' : '';
    if (k === 'volt') return this.vState ? 'bad' : '';
    return '';
  },
  /* ---- 电压（OBD） ---- */
  vState: '', run: null, low: null, hi: null, offAt: null, buf: [], crank: null, base: store.get('voltBase', null),
  obd(d, say) {
    if (CFG.obdWarnCharge === false || d.volt == null) { this.vState = ''; return; }
    const now = Date.now(), v = +d.volt, on = d.rpm != null && d.rpm > 400;
    this.buf.push({ t: now, v }); this.buf = this.buf.filter(x => now - x.t < 12000);
    if (on && !this.run) { this.run = now; this.offAt = null; this.crank = { min: Math.min(...this.buf.map(x => x.v)), until: now + 3000 }; }
    if (!on && this.run) { this.run = null; this.offAt = now; this.low = this.hi = null; }
    if (this.crank) { this.crank.min = Math.min(this.crank.min, v); if (now > this.crank.until) { const m = this.crank.min; this.crank = null; if (m < this.get('vCrank', 9.6) && m > 5) say('crank', '发动时电压掉到 ' + m.toFixed(1) + ' 伏，电瓶可能老了，找时间检查'); } }
    let st = '';
    if (on && now - this.run > 15000) {                                      // 发动 15 秒后才看
      const lo = this.get('vRunLo', 12.4), hiV = this.get('vHi', 15.2);
      this.low = v < lo ? (this.low || now) : null; this.hi = v > hiV ? (this.hi || now) : null;
      if (this.low && now - this.low > 60000) { st = '引擎开着电压一直只有 ' + v.toFixed(1) + ' V：发电机可能没在充电（皮带 / 发电机）'; say('chg', '电压一直只有 ' + v.toFixed(1) + ' 伏，发电机可能没在充电，尽快检查'); }
      if (this.hi && now - this.hi > 10000) { st = '充电电压太高 ' + v.toFixed(1) + ' V（调压器可能有问题，会伤电瓶）'; say('chgHi', '充电电压太高，' + v.toFixed(1) + ' 伏，尽快检查'); }
      // 记住平常开车时的电压；比平常低很多（低 1.2 V 以上、持续 2 分钟）也提醒
      if (v >= lo && v <= hiV) { this.base = this.base == null ? v : this.base * 0.995 + v * 0.005; if (!this._bs || now - this._bs > 60000) { this._bs = now; store.set('voltBase', Math.round(this.base * 100) / 100); } }
      if (this.base != null && v < this.base - 1.2) { this.dip = this.dip || now; if (now - this.dip > 120000 && !st) { st = '电压比平常低很多（平常约 ' + this.base.toFixed(1) + ' V，现在 ' + v.toFixed(1) + ' V）'; say('dip', '电压比平常低很多，留意一下充电系统'); } } else this.dip = null;
    }
    if (!on && this.offAt && now - this.offAt > 60000 && v < this.get('vOff', 12.0) && v > 5) { st = '熄火时电瓶只有 ' + v.toFixed(1) + ' V，偏弱'; say('weak', '电瓶电压只有 ' + v.toFixed(1) + ' 伏，偏弱，找时间检查'); }
    this.vState = st;
    // 其他（不用语音，只弹提醒）
    const tw = (k, t) => { if (now - (this.tw && this.tw[k] || 0) < 600e3) return; (this.tw = this.tw || {})[k] = now; toast(t, 6000, 'warn'); };
    if (on && d.rpm >= this.get('limRpm', 5700)) tw('rpm', '转速 ' + Math.round(d.rpm) + '，快到红线了');
    if (d.iat != null && d.iat >= this.get('limIat', 60)) { this.iatAt = this.iatAt || now; if (now - this.iatAt > 30000) tw('iat', '进气温度很高 ' + Math.round(d.iat) + '°C'); } else this.iatAt = null;
    if (d.fuel != null && d.fuel <= this.get('limFuel', 15)) tw('fuel', '油不多了：剩约 ' + Math.round(d.fuel) + '%，找油站加油');
  },
  /* 车速（不看限速，就是你自己设的上限） */
  speed(v) {
    const L = this.get('limSpeed', 0); if (!(L > 0) || v == null) return;
    if (v > L) { this.spAt = this.spAt || Date.now(); if (Date.now() - this.spAt > 3000 && Date.now() - (this.spTold || 0) > 60000) { this.spTold = Date.now(); try { chime('over'); } catch (e) {} toast('车速 ' + Math.round(v) + '，超过你设的 ' + L, 4000, 'warn'); } } else this.spAt = null;
  },
  /* 长按卡片：改报警值 */
  edit(key) {
    const D = this.DEF[key]; if (!D) { toast('这个不用设报警', 1800); return; }
    if (key === 'tab' && CFG.heatAt !== 'c') { CFG.heatAtC = Heat.thr(); }
    this.key = key;
    NavSheet.open('lim', D[0] + ' · 报警值');
    this.paintEdit();
  },
  paintEdit() {
    const D = this.DEF[this.key]; if (!D) return;
    $('nsBody').innerHTML = '<div class="limed">' + D[1].map(([k, t, df, st, u]) => {
      const v = this.get(k, df);
      return '<div class="lrow"><div class="lt">' + esc(t) + '</div><div class="lc"><button data-lim-d="' + k + '" data-s="-1">−</button><b>' + (st < 1 ? v.toFixed(1) : v) + '<small>' + u + '</small></b><button data-lim-d="' + k + '" data-s="1">+</button></div></div>';
    }).join('') + '<div class="row" style="margin-top:1.6vh"><button class="pbtn" data-lim-reset="1">恢复默认</button></div></div>';
  },
  step(k, dir) {
    const D = this.DEF[this.key], r = D && D[1].find(x => x[0] === k); if (!r) return;
    const [, , df, st, , mn, mx] = r, v = clamp(Math.round((this.get(k, df) + dir * st) / st) * st, mn, mx);
    CFG[k] = st < 1 ? Math.round(v * 10) / 10 : v;
    if (k === 'obdHotC' || k === 'tireLow') CFG[k] = String(CFG[k]);
    if (k === 'heatAtC') { CFG.heatAt = 'c'; try { Heat.onTemp(Battery.temp); } catch (e) {} }
    saveCfg(); this.paintEdit(); try { Tires.render(); Disp.render(); } catch (e) {}
  },
  reset() { const D = this.DEF[this.key]; if (!D) return; D[1].forEach(([k, , df]) => { CFG[k] = k === 'obdHotC' || k === 'tireLow' ? String(df) : df; }); if (this.key === 'tab') CFG.heatAt = '35'; saveCfg(); this.paintEdit(); }
};
(() => {
  let t = 0;
  $('dispBox').addEventListener('pointerdown', e => { const c = e.target.closest('.dv'); if (!c) return; const k = c.dataset.lim; c.classList.add('pressing'); t = setTimeout(() => { c.classList.remove('pressing'); Limits.edit(k); }, 600); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => $('dispBox').addEventListener(ev, () => { clearTimeout(t); document.querySelectorAll('.dv.pressing').forEach(x => x.classList.remove('pressing')); }));
  $('dispBox').addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-lim-d]'); if (b) { Limits.step(b.dataset.limD, +b.dataset.s); return; }
    if (e.target.closest('[data-lim-reset]')) Limits.reset();
  });
})();

/* =====================================================================
   OBD 自动算平均油耗：每次收到资料就把「这几秒用了多少油、走了多少公里」加起来
   · 一趟 = 引擎开着到熄火超过 5 分钟；最近几趟（约 300 公里内）的平均 → 自动更新设置里的油耗
   ===================================================================== */
var FuelAvg = {
  trip: store.get('fuelTrip', null), hist: store.get('fuelHist', []), last: 0, offAt: 0,
  tick(d) {
    const now = Date.now(), dt = this.last ? Math.min(5, (now - this.last) / 1000) : 0; this.last = now;
    const on = d.rpm != null && d.rpm > 400;
    if (!on) { if (!this.offAt) this.offAt = now; if (this.trip && now - this.offAt > 300000) this.close(); return; }
    this.offAt = 0;
    if (d.lph == null || d.speed == null || dt <= 0) return;
    if (!this.trip) this.trip = { at: now, L: 0, km: 0 };
    this.trip.L += d.lph * dt / 3600; this.trip.km += d.speed * dt / 3600;
    if (!this._sv || now - this._sv > 30000) { this._sv = now; store.set('fuelTrip', this.trip); this.apply(); }
  },
  close() {
    const t = this.trip; this.trip = null; store.set('fuelTrip', null);
    if (t && t.km >= 2) { this.hist.push({ at: t.at, L: Math.round(t.L * 1000) / 1000, km: Math.round(t.km * 100) / 100 }); if (this.hist.length > 40) this.hist.shift(); store.set('fuelHist', this.hist); }
    this.apply();
  },
  tripAvg() { const t = this.trip; return t && t.km >= 1 ? t.L / t.km * 100 : null; },
  recent() {
    let L = 0, km = 0; const all = this.hist.slice().reverse();
    if (this.trip && this.trip.km >= 1) { L += this.trip.L; km += this.trip.km; }
    for (const h of all) { if (km >= 300) break; L += h.L; km += h.km; }
    return { L, km };
  },
  recentAvg() { const r = this.recent(); return r.km >= 5 ? r.L / r.km * 100 : null; },
  /* 自动更新设置里的油耗（至少有 30 公里的资料、而且数字合理才用） */
  apply() {
    if (CFG.fuelAuto === false) return;
    const r = this.recent(); if (r.km < 30) return;
    const a = Math.round(r.L / r.km * 1000) / 10;
    if (a >= 2.5 && a <= 20 && Math.abs(a - (+CFG.fuelCons || 0)) >= 0.1) { CFG.fuelCons = a; saveCfg(); }
  },
  label() { const a = this.recentAvg(), r = this.recent(); return a != null ? '最近 ' + Math.round(r.km) + ' 公里平均 ' + a.toFixed(1) + ' L/100km' : '还在收集资料（开满 30 公里后自动更新）'; }
};
/* 拖动进度条换位置（特斯拉式：按住出现小圆点和时间，放手才跳） */
var Seek = {
  on: false, frac: 0,
  at(e) { const r = $('mProgBar').getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1); },
  show() {
    $('mProg').style.transform = 'scaleX(' + this.frac.toFixed(4) + ')'; $('mProgBar').style.setProperty('--f', this.frac.toFixed(4));
    const t = Math.round(this.frac * MEDIA.duration), mm = Math.floor(t / 60), ss = t % 60;
    $('mProgT').textContent = mm + ':' + pad2(ss); $('mProgT').style.left = (this.frac * 100).toFixed(2) + '%';
  }
};
$('mProgBar').addEventListener('pointerdown', e => {
  if (!MEDIA.has || !(MEDIA.duration > 0)) return;
  Seek.on = true; Seek.frac = Seek.at(e); $('mProgBar').classList.add('seek'); Seek.show();
  try { $('mProgBar').setPointerCapture(e.pointerId); } catch (_) {}
  e.preventDefault(); e.stopPropagation();
});
$('mProgBar').addEventListener('pointermove', e => { if (Seek.on) { Seek.frac = Seek.at(e); Seek.show(); } });
const seekEnd = e => {
  if (!Seek.on) return; Seek.on = false; $('mProgBar').classList.remove('seek');
  const sec = Seek.frac * MEDIA.duration; MEDIA.position = sec; MEDIA.posAt = Date.now(); if (window.Lyrics) Lyrics.paint(true);
  const b = BRIDGE(); if (b && b.mediaSeek) { try { b.mediaSeek(sec); } catch (_) {} }
  renderMedia();
};
$('mProgBar').addEventListener('pointerup', seekEnd); $('mProgBar').addEventListener('pointercancel', seekEnd);
/* 一键播放用的音乐应用：快捷应用里有同包名的就用它（带「嵌入」设置），否则按包名直接开 */
function musicApp() {
  const pkg = CFG.musicPkg || YTM_PKG;
  return CFG.apps.find(a => a.pkg === pkg) || { name: /youtube\.music/.test(pkg) ? 'YT Music' : '音乐', pkg, embed: EMBED_DEFAULT_PKGS.includes(pkg) };
}
/* 音乐卡空白时按 ▶：先发「播放」键（系统会交给上次播放的 app 续播）；2.5 秒还没开始，就打开音乐 app 再按一次播放 */
let _quickT = null;
function quickPlay() {
  const b = BRIDGE();
  if (!b || !b.mediaCommand) { toast('需要 APK 桥接才能控制音乐'); return; }
  try { b.mediaCommand('play'); } catch (e) {}
  toast('正在播放…', 1500);
  clearTimeout(_quickT);
  // 每 0.3 秒看一次：开始播了就停。音乐 app 刚被叫醒就多等一会儿（最多 7 秒），中间再按一次播放；
  // 还是没播：只提示，不自动弹出音乐 app 的页面（要看页面就点专辑封面）
  // 同时像蓝牙耳机一样直接把播放键发给音乐 app（不打开它的画面）
  MusicWake.key('play');
  // 3 秒还没播（很少见）：自动把音乐 app 打开、按播放，开始播了就收起窗口
  const t0 = Date.now();
  const tick = () => {
    if (MEDIA.playing) return;
    if (Date.now() - t0 < 3000) { _quickT = setTimeout(tick, 300); return; }
    MusicWake.run(true);
  };
  _quickT = setTimeout(tick, 300);
}
/* 叫醒音乐 app：在左边打开它的窗口 →（要播的话）等它准备好按播放 → 开始播了 / 预热完就自己收起来，音乐照样在后面播
   · play=true：按 ▶ 时用；最多等 15 秒，还没播就留着窗口让你自己点
   · 你中途自己关掉窗口、或在里面换了别的 app，就不再动它 */
const MusicWake = {
  busy: false,
  /* 播放键直接发给音乐 app；返回找到几个接收器（0 = 不支持 / 旧 APK） */
  key(cmd) { const b = BRIDGE(); try { return b && b.mediaButtonTo ? +b.mediaButtonTo(musicApp().pkg, cmd || 'play') || 0 : 0; } catch (e) { return 0; } },
  run(play) {
    const b = BRIDGE(); if (!b || !b.mediaCommand || this.busy) return;
    const app = musicApp();
    if (Embed.on) { if (play) { try { b.mediaCommand('play'); } catch (e) {} } return; }      // 窗口已经开着：直接按播放
    this.busy = true; const t0 = Date.now(); let lastPlay = 0, seenOn = false;
    if (play) toast('正在启动 ' + app.name + '…', 2500);
    openApp(app);
    const done = (close, msg) => {
      clearInterval(this._t); this.busy = false;
      if (msg) toast(msg, 3500);
      if (close) setTimeout(() => { if (Embed.on && Embed.pkg === app.pkg) Embed.close(); }, play ? 1200 : 200);
    };
    this._t = setInterval(() => {
      const el = Date.now() - t0;
      if (Embed.on) seenOn = true;
      if (seenOn && (!Embed.on || Embed.pkg !== app.pkg)) { done(false); return; }                // 你自己关掉了 / 换了别的
      if (!play) { if (el > (MEDIA.has ? 2500 : 5000)) done(true); return; }
      if (MEDIA.playing) { done(true); return; }
      if (el > 1500 && Date.now() - lastPlay > 1500) { lastPlay = Date.now(); try { b.mediaCommand('play'); } catch (e) {} }
      if (el > 15000) done(false, app.name + ' 还没开始播：在窗口里点一下播放');
    }, 400);
  }
};
/* 告诉 APK 音乐卡只连这个应用 */
function syncMusicPkg() { const b = BRIDGE(); if (b && b.setMusicPackage) try { b.setMusicPackage(CFG.musicPkg || YTM_PKG); } catch (e) {} if (b && b.setExternalNavSplit) try { b.setExternalNavSplit(CFG.navSplit !== false); } catch (e) {} if (b && b.setBackGuard) try { b.setBackGuard(CFG.backGuard !== false); } catch (e) {} if (b && b.setChatPlaces) try { b.setChatPlaces(CFG.chatPlaces !== false); } catch (e) {} }
/* 防全屏（无障碍服务）的状态 */
var BackGuard = {
  on() { const b = BRIDGE(); try { return !!(b && b.backGuardOn && b.backGuardOn()); } catch (e) { return false; } },
  paint() {
    const el = $('bgState'); if (!el) return;
    const b = BRIDGE(), on = this.on(); let info = ''; try { info = b && b.backGuardInfo ? b.backGuardInfo() : ''; } catch (e) {}
    el.textContent = on ? '已打开 ✓ · ' + (info || '还没有拦过') : '还没打开：点「去打开」，在列表里找「Bezza Dash 防全屏」打开';
    $('bgGo').style.display = on ? 'none' : ''; $('bgInfo').style.display = on ? 'none' : '';
  }
};
/* 没授权「读取正在播放」时，点音乐卡文字直接去授权页 */
/* 点音乐卡（歌名 / 封面）：打开 YT Music（覆盖层从地图下面弹上来）；还没授权「读取正在播放」时先弹权限引导 */
function onMediaCardTap() {
  const b = BRIDGE(); let ok = true; try { if (b && b.hasNotificationAccess) ok = b.hasNotificationAccess(); } catch (e) {}
  if (b && !ok && typeof Perm !== 'undefined') { Perm.later = false; Perm.render(); return; }
  if (Date.now() - (Embed._tapClose || 0) < 800) return;            // 挡板刚收起 YT：挡板一消失，平板会把同一下点击再交给封面，别又打开
  if (Embed.on) { Embed.close(false); return; }                     // YT 已经弹出来：再点一次封面 = 收起
  openApp(musicApp());
}
$('media').querySelector('.tt').addEventListener('click', () => {      // 歌名：不打开音乐 app（只有专辑封面才打开）；还没授权时照样弹授权引导
  const b = BRIDGE(); let ok = true; try { if (b && b.hasNotificationAccess) ok = b.hasNotificationAccess(); } catch (e) {}
  if (b && !ok && typeof Perm !== 'undefined') { Perm.later = false; Perm.render(); }
});
$('media').querySelector('.art').addEventListener('click', onMediaCardTap);
function mediaCmd(c) {
  const b = BRIDGE();
  if (c === 'toggle' && !MEDIA.has) { quickPlay(); return; }
  if (c === 'toggle') c = MEDIA.playing ? 'pause' : 'play';
  if (b && b.mediaCommand) { try { b.mediaCommand(c); } catch (e) {} } else toast('需要 APK 桥接才能控制音乐');
}
setInterval(() => {                                               // 进度条：按真正过去的时间算（以前每秒 +1 会慢慢落后，歌词就对不上）
  if (MEDIA.playing && MEDIA.duration > 0) { const n = Date.now(); MEDIA.position = Math.min(MEDIA.duration, MEDIA.position + (n - MEDIA.posAt) / 1000); MEDIA.posAt = n; renderMedia(); }
}, 1000);
/* =====================================================================
   歌词：LRCLIB（免费、开放的歌词库，有时间轴）
   · 音乐卡歌名下面一直显示现在这一句；点一下展开整页歌词（跟着唱到哪里滚到哪里，点一句跳到那里）
   · YouTube 的歌名常带「【】《歌詞》官方 MV」之类，先清理再找；找不到就不显示
   ===================================================================== */
var Lyrics = {
  key: '', lines: null, plain: '', cur: -1, busy: false, cache: store.get('lyrCache', {}),
  off: store.get('lyrOff', {}),                                     // 每首歌自己调过的快慢（秒）——手动的最优先
  auto: store.get('lyrAuto', {}),                                   // 听歌声自动对准的结果（下次放同一首马上用）
  raw() { return MEDIA.position + (MEDIA.playing && MEDIA.posAt ? (Date.now() - MEDIA.posAt) / 1000 : 0); },
  /* 时长差：视频版比歌词库的版本长 3~25 秒，多半是 MV 前面多了一段 → 歌词整体往后挪 */
  durOff() { const d = this.info && this.info.dur; if (!d || !(MEDIA.duration > 0)) return 0; const x = MEDIA.duration - d; return x >= 3 && x <= 25 ? -Math.round(x * 10) / 10 : 0; },
  src() { return this.key in this.off ? 'hand' : this.auto[this.key] ? 'audio' : window.LyrSync && LyrSync.tmp != null && LyrSync.key === this.key ? 'tmp' : this.durOff() ? 'dur' : ''; },
  offset() { const s = this.src(); return s === 'hand' ? this.off[this.key] : s === 'audio' ? this.auto[this.key].a : s === 'tmp' ? LyrSync.tmp : s === 'dur' ? this.durOff() : 0; },
  now() { return this.raw() + this.offset(); },
  setHand(v) {
    if (!this.key) return;
    this.off[this.key] = Math.round(v * 100) / 100;
    const ks = Object.keys(this.off); if (ks.length > 80) delete this.off[ks[0]];
    store.set('lyrOff', this.off); LyrSync.stop(); this.showOff(); this.paint(true);
  },
  nudge(d) { this.setHand(this.offset() + d); },
  reAuto() { delete this.off[this.key]; delete this.auto[this.key]; store.set('lyrOff', this.off); store.set('lyrAuto', this.auto); LyrSync.reset(); LyrSync.done = {}; this.showOff(); this.paint(true); toast('重新自动对拍：听歌声对准中…'); },
  offText() {
    const s = this.src(), v = this.offset(), sec = x => (x > 0 ? '提早 ' : '延后 ') + Math.abs(x).toFixed(1) + ' 秒';
    if (s === 'hand') return '手动对拍' + (Math.abs(v) >= 0.05 ? ' · ' + sec(v) : '');
    if (s === 'audio') return '已听歌声对准' + (Math.abs(v) >= 0.05 ? ' · ' + sec(v) : '');
    if (s === 'tmp') return '听歌声对准中' + (Math.abs(v) >= 0.05 ? ' · 先' + sec(v) : '');
    if (LyrSync.running && LyrSync.st === 'on') return '正在听歌声对拍…' + (s === 'dur' ? '（先按时长调了 ' + Math.abs(v).toFixed(1) + ' 秒）' : '');
    if (s === 'dur') return '已按时长自动调 ' + Math.abs(v).toFixed(1) + ' 秒';
    return '';
  },
  showOff() {
    const v = this.offset(), el = $('lyrOffV'); if (el) el.textContent = Math.abs(v) >= 0.05 ? (v > 0 ? '提早 ' : '延后 ') + Math.abs(v).toFixed(1) + ' 秒' : '对拍';
    const b = $('lyrSync'); if (b) b.classList.toggle('adj', this.src() === 'hand');
    const t = this.offText(); if ($('lfSt')) $('lfSt').textContent = t;
    if (t !== this._ot) { this._ot = t; const a = $('lsAut'); if (a) { a.textContent = t; clearTimeout(this._otT); this._otT = setTimeout(() => { a.textContent = ''; }, 6000); } }
  },
  clean(t) {
    return String(t || '').replace(/[（(\[【《「『]?\s*(官方|官方版|完整版|高音質|高音质|動態歌詞|动态歌词|歌詞版|歌词版|歌詞|歌词|字幕|Lyrics?( Video)?|Official( Music)?( Video| MV| Audio)?|MV|HD|4K|Audio|Live|純音樂|纯音乐|Pinyin|拼音)\s*[）)\]】》」』]?/gi, ' ')
      .replace(/\s*[|｜]\s*.*$/, '').replace(/\s+/g, ' ').trim();
  },
  /* 从 YouTube 的标题 / 频道名猜出 [歌名, 歌手] 的几种组合，按顺序试 */
  guesses() {
    const T = this.clean(MEDIA.title), A = this.clean(MEDIA.artist).replace(/\s*-\s*Topic$/i, '').replace(/(VEVO|Official|官方频道|官方頻道)$/i, '').trim();
    const g = [], cjk = x => /[㐀-鿿]/.test(x) ? x.replace(/\s+[A-Za-z][A-Za-z .&']*$/, '').trim() : x;   // 「周杰倫 Jay Chou」→「周杰倫」
    const add = (t, a) => { t = cjk((t || '').trim()); a = cjk((a || '').trim()); if (t && !g.some(x => x[0] === t && x[1] === a)) g.push([t, a]); };
    const br = T.match(/[【\[《「]([^】\]》」]+)[】\]》」]/), rest = T.replace(/[【\[《「][^】\]》」]*[】\]》」]/g, ' ').replace(/\s+/g, ' ').trim();
    const dash = T.split(/\s+[-–—]\s+/);
    const realArtist = A && !/\d{3,}|lyric|music|channel|音乐|音樂|歌词|歌詞/i.test(MEDIA.artist);
    if (dash.length >= 2) { add(dash[1], dash[0]); add(dash[0], dash[1]); }
    if (br) { add(br[1].replace(/\s+[A-Za-z][A-Za-z ]*$/, ''), rest); add(rest, br[1]); }
    add(T, realArtist ? A : '');
    return g.slice(0, 4);
  },
  onMedia() {
    if (!MEDIA.has || !MEDIA.title) { this.paint(true); return; }
    const k = MEDIA.title + '|' + MEDIA.artist;
    if (k === this.key) { this.paint(); return; }
    this.key = k; this.lines = null; this.plain = ''; this.cur = -1; this.info = null; if (window.LyrSync) LyrSync.reset(); this.paint(true);
    if (this.cache[k]) { this.set(this.cache[k]); return; }
    clearTimeout(this.t); this.t = setTimeout(() => this.find(k), 600);          // 切歌很快时不要每首都查
  },
  async find(k) {
    const dur = MEDIA.duration;
    let best = null;
    for (const [t, a] of this.guesses()) {
      if (k !== this.key) return;
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 7000);
        const r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams(Object.assign({ track_name: t }, a ? { artist_name: a } : {})), { signal: ctl.signal });
        clearTimeout(to);
        const arr = await r.json();
        if (Array.isArray(arr) && arr.length) {
          const sc = x => (x.syncedLyrics ? 0 : 1000) + (dur > 0 && x.duration ? Math.abs(x.duration - dur) : 30);
          const pick = arr.filter(x => x.syncedLyrics || x.plainLyrics).sort((x, y) => sc(x) - sc(y))[0];
          if (pick && (!best || sc(pick) < sc(best))) best = pick;
          if (best && best.syncedLyrics && (!dur || Math.abs((best.duration || dur) - dur) < 3)) break;   // 够好了，不用再试
        }
      } catch (e) {}
    }
    if (k !== this.key) return;
    const d = best ? { s: best.syncedLyrics || '', p: best.plainLyrics || '', n: best.trackName || '', a: best.artistName || '', dur: best.duration || 0 } : { none: 1 };
    this.cache[k] = d; const ks = Object.keys(this.cache); if (ks.length > 40) delete this.cache[ks[0]];
    try { store.set('lyrCache', this.cache); } catch (e) {}
    this.set(d);
  },
  set(d) {
    this.info = d;
    this.lines = d.s ? d.s.split(/\n/).map(l => { const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/); return m ? { t: +m[1] * 60 + +m[2], x: m[3] } : null; }).filter(x => x && x.x) : null;
    this.plain = !this.lines && d.p ? d.p : '';
    this.cur = -1; this.showOff(); this.paint(true); if (this.isOpen()) this.renderList(); if (this.fullOn()) this.renderFull();
  },
  has() { return !!(this.lines && this.lines.length) && MEDIA.has; },
  idx() { const L = this.lines; if (!L) return -1; const t = this.now() + 0.25; let i = -1; for (let k = 0; k < L.length && L[k].t <= t; k++) i = k; return i; },
  /* 样式：''=自动（主页=中间大字，其他页=顶栏）/ top 只要顶栏 / spot 只要主页大字 / card 只在音乐卡 / off 关掉 */
  MODES: [['', '自动', '主页中间大字，切到别的页就放顶栏'], ['top', '只要顶栏', '每一页最上面一条'], ['spot', '只要主页大字', '车子上方三行'], ['card', '只在音乐卡', '音乐卡歌名下面一行'], ['ktv', 'KTV', '底部两行大字，一左一右，唱到的字变蓝'], ['full', '全屏', '停车时整个屏幕都是歌词，开车自动收起，停下来又打开'], ['off', '关掉歌词', '']],
  mode() { return CFG.lyrMode || ''; },
  /* 音乐卡右上角按钮：小屏幕图示 = 歌词出现在屏幕哪里 */
  GLYPH: { '': '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M6 8h12" opacity=".55"/><path d="M7 13h10" stroke-width="2.6"/>',
    top: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M6 8h12" stroke-width="2.6"/>',
    spot: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M6 12h12" stroke-width="2.6"/>',
    card: '<rect x="2" y="4" width="20" height="16" rx="3"/><rect x="6" y="13" width="12" height="4" rx="1.2" fill="currentColor" stroke="none"/>',
    ktv: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M5 12h9" stroke-width="2.4"/><path d="M10 16h9" stroke-width="2.4" opacity=".6"/>',
    full: '<rect x="2" y="4" width="20" height="16" rx="3" fill="currentColor" fill-opacity=".35"/><path d="M6 10h12M6 14h9" stroke-width="2.2"/>',
    off: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M3 21L21 3"/>' },
  SHORT: { '': '自动', top: '顶栏', spot: '大字', card: '卡片', ktv: 'KTV', full: '全屏', off: '关' },
  paintBtn() {
    const m = this.mode(), b = $('mLyrBtn'); if (!b || b.dataset.m === m) return;
    b.dataset.m = m; $('mLyrIc').innerHTML = this.GLYPH[m] || this.GLYPH['']; $('mLyrN').textContent = this.SHORT[m] || '自动'; b.classList.toggle('off', m === 'off');
  },
  /* 点一下：自动 → 顶栏 → 大字 → 卡片 → 关 → 自动… */
  cycle() {
    const order = this.MODES.map(x => x[0]), i = order.indexOf(this.mode()), m = order[(i + 1) % order.length];
    this.setMode(m);
    const d = this.MODES.find(x => x[0] === m);
    if (m === 'full' && !this.moving() && this.has()) this.openFull();
    toast('歌词：' + d[1] + (d[2] ? '（' + d[2] + '）' : '') + (m !== 'off' && MEDIA.has && !this.has() ? ' · 这首歌没找到歌词' : '') + ' · 再点换下一个');
  },
  setMode(m) {
    const was = this.mode(); CFG.lyrMode = m; saveCfg(); this._still = 0;
    if (was === 'ktv' && m !== 'ktv' && this.isOpen()) { this._quiet = 1; this.close(); this._quiet = 0; }
    if (was === 'full' && m !== 'full' && this.fullOn()) { this._quiet = 1; this.closeFull(); this._quiet = 0; } this.paint(true); if (window.Settings && Settings.refresh && Pages.cur === 'hub') try { Settings.refresh(); } catch (e) {} },
  place() {
    this.paintBtn();
    const has = this.has(), m0 = this.mode(), home = Pages.cur === 'home', full = this.fullOn();
    if (m0 === 'ktv' && has && !this.isOpen() && !full) { this._quiet = 1; this.open(true); this._quiet = 0; }   // KTV 模式：每一页都在底部
    if (m0 === 'full' && has && !full) {                           // 全屏模式：停下来 3 秒就打开（开车时先像「自动」那样显示）
      if (this.moving()) this._still = 0; else if (!this._still) this._still = Date.now(); else if (Date.now() - this._still > 3000) { this._still = 0; this.openFull(); return; }
    }
    const m = m0 === 'full' ? '' : m0;
    const spot = has && !full && home && (m === '' || m === 'spot'), top = has && !full && (m === 'top' || (m === '' && !home)), card = has && m === 'card';
    document.body.classList.toggle('lyspot', spot);
    $('lyrTop').parentNode.classList.toggle('lyr', top);
    $('lyrTop').classList.toggle('pause', !MEDIA.playing);
    $('media').classList.toggle('haslyr', card);
    this.vis = { spot, top, card };
    if (spot && MEDIA.playing) this.fillLoop();
  },
  paint(force) {
    this.place();
    if (!this.has()) { $('mLyr').textContent = ''; this.cur = -1; return; }
    const i = this.idx(), L = this.lines;
    if (this.fullOn()) this.fullTick();
    if (i === this.cur && !force) return;
    this.cur = i;
    const txt = i >= 0 ? L[i].x : '♪ ' + L[0].x;
    const els = [$('mLyr'), $('lyrTopL')];
    els.forEach(el => el.classList.add('fade'));
    $('lyrSpot').classList.add('fade');
    clearTimeout(this._ft); this._ft = setTimeout(() => {
      els.forEach(el => { el.textContent = txt; el.classList.remove('fade'); });
      $('lsP0').textContent = i > 0 ? L[i - 1].x : '';
      $('lsP1').textContent = txt; $('lsP1').style.setProperty('--p', '0%');
      $('lsP2').textContent = L[i + 1] ? L[i + 1].x : '';
      $('lyrSpot').classList.remove('fade');
    }, 120);
    const who = (this.info && this.info.n) || MEDIA.title, ar = (this.info && this.info.a) || MEDIA.artist;
    $('lyrTopS').textContent = who; $('lsWho').textContent = '♪ ' + who + (ar ? ' · ' + ar : '');
    const art = MEDIA.art || ''; if ($('lyrTopCv').dataset.a !== art) { $('lyrTopCv').dataset.a = art; $('lyrTopCv').style.backgroundImage = art ? 'url("' + art + '")' : ''; }
    if (this.isOpen()) this.hl();
    if (this.fullOn()) this.hlFull();
  },
  /* 唱到哪个字：从左到右慢慢变蓝（没有逐字时间，就按这一句的长短平均分） */
  prog() {
    const L = this.lines, i = this.idx(); if (!L || i < 0) return 0;
    const t0 = L[i].t, t1 = L[i + 1] ? L[i + 1].t : t0 + 5, dur = Math.max(0.6, Math.min(t1 - t0, 12) * 0.92);
    return Math.max(0, Math.min(1, (this.now() - t0) / dur));
  },
  fillLoop() {
    if (this._fl) return;
    let last = 0;
    const step = ts => {
      if (!this.vis || !this.vis.spot || !MEDIA.playing || document.hidden) { this._fl = 0; return; }
      if (ts - last > 50) { last = ts; $('lsP1').style.setProperty('--p', (this.prog() * 100).toFixed(1) + '%'); }
      this._fl = requestAnimationFrame(step);
    };
    this._fl = requestAnimationFrame(step);
  },
  /* KTV 模式：两行交替（第 1 句在上左、第 2 句在下右…），唱到的字一点一点变蓝 */
  ktvOn() { return this.isOpen() && $('lyrPop').classList.contains('ktv'); },
  setKtv(on) {
    $('lyrPop').classList.toggle('ktv', on); store.set('lyrKtv', on);
    if (this.isOpen()) $('askBg').classList.toggle('show', !on || $('askBox').classList.contains('show'));   // KTV：不盖暗色底，后面的地图照样看得到
    this.ktvKey = null; if (on) this.ktvLoop();
  },
  ktvLoop() {
    cancelAnimationFrame(this._kr);
    const step = () => { if (!this.ktvOn()) return; this.ktvPaint(); this._kr = requestAnimationFrame(step); };
    this._kr = requestAnimationFrame(step);
  },
  ktvPaint() {
    const P = $('lyrKtv').children, L = this.lines;
    if (!L || !L.length) {
      const msg = this.plain ? '这首歌只有没时间轴的歌词' : (this.info && this.info.none ? '暂无歌词' : '正在找歌词…');
      if (this.ktvKey !== msg) { this.ktvKey = msg; P[0].textContent = msg; P[1].textContent = ''; P[0].className = 'k0 wait'; P[1].className = 'k1'; }
      return;
    }
    const i = this.idx(), cur = Math.max(0, i), nx = cur + 1;
    const a = cur % 2, b = 1 - a, key = this.key + '#' + cur;
    if (this.ktvKey !== key) {
      this.ktvKey = key;
      P[a].textContent = L[cur].x; P[b].textContent = L[nx] ? L[nx].x : '';
      P[a].className = 'k' + a + ' on'; P[b].className = 'k' + b + ' wait';
    }
    P[a].style.setProperty('--p', (this.prog() * 100).toFixed(1) + '%');
  },
  isOpen() { return $('lyrPop').classList.contains('show'); },
  open(ktv) {
    if (!MEDIA.has) return;
    $('lyrT').textContent = (this.info && this.info.n) || MEDIA.title; $('lyrA').textContent = (this.info && this.info.a) || MEDIA.artist;
    this.renderList(); this.showOff(); $('lyrPop').classList.add('show'); $('askBg').classList.add('show');
    this.setKtv(ktv != null ? ktv : !!store.get('lyrKtv', false));
    this.cur = -2; this.paint(true);
  },
  close() {
    if (this.mode() === 'ktv' && !this._quiet && this.isOpen()) { CFG.lyrMode = ''; saveCfg(); toast('歌词：自动（KTV 关掉了）'); }   // 自己关掉 KTV = 不要这个模式
    $('lyrPop').classList.remove('show'); if (!$('askBox').classList.contains('show')) $('askBg').classList.remove('show'); },
  listHtml() {
    if (this.lines && this.lines.length) return this.lines.map((l, i) => '<p data-li="' + i + '">' + esc(l.x) + '</p>').join('');
    if (this.plain) return this.plain.split(/\n/).map(x => '<p>' + esc(x) + '</p>').join('');
    return '<div class="msg">' + (this.info && this.info.none ? '暂无歌词' : '正在找歌词…') + '</div>';
  },
  renderList() { $('lyrList').innerHTML = this.listHtml(); this.hl(true); },
  hl(jump) {
    const box = $('lyrList'), ps = box.querySelectorAll('p[data-li]'); if (!ps.length) return;
    ps.forEach(p => p.classList.toggle('on', +p.dataset.li === this.cur));
    const p = ps[Math.max(0, this.cur)]; if (!p) return;
    const y = p.offsetTop - box.clientHeight / 2 + p.offsetHeight / 2;
    if (jump) { box.style.scrollBehavior = 'auto'; box.scrollTop = y; box.style.scrollBehavior = ''; } else if (!this.touching) box.scrollTop = y;
  },
  seek(t) {
    const b = BRIDGE();
    if (b && b.mediaSeek) { try { b.mediaSeek(Math.max(0, t)); MEDIA.position = Math.max(0, t); MEDIA.posAt = Date.now(); LyrSync.reset(); this.paint(true); } catch (err) {} }
    else toast('需要 APK 桥接才能跳到那一句');
  },
  /* 点一句跳到那里唱：歌词时间要换回音乐 app 的时间（减掉对拍的偏移） */
  seekLine(i) { if (this.lines && this.lines[i]) this.seek(this.lines[i].t - this.offset() + 0.05); },
  /* ===== ⑤ 沉浸全屏（停车时） ===== */
  moving() { try { return (currentSpeed().v || 0) > 5; } catch (e) { return false; } },
  fullOn() { return $('lyrFull').classList.contains('show'); },
  tap() {
    if (!MEDIA.has) return;
    if (this.moving()) this.open(); else this.openFull();
  },
  openFull() {
    if (!MEDIA.has) return;
    if (this.moving()) { toast('开车中不全屏，先给你小窗歌词'); this.open(); return; }
    this.close(); $('lyrFull').classList.add('show'); this.renderFull(); this.place();
  },
  closeFull(user) {
    if (user && this.mode() === 'full') { CFG.lyrMode = ''; saveCfg(); toast('歌词：自动（全屏关掉了）'); }
    $('lyrFull').classList.remove('show'); this.place(); this.paint(true); },
  renderFull() {
    const art = MEDIA.art || '';
    $('lfT').textContent = (this.info && this.info.n) || MEDIA.title || ''; $('lfA').textContent = (this.info && this.info.a) || MEDIA.artist || '';
    ['lfArt', 'lfBg'].forEach(id => { if (art) $(id).src = art; else $(id).removeAttribute('src'); });
    $('lfList').innerHTML = this.listHtml();
    this.cur = -2; this.showOff(); this.fullTick(); this.paint(true); this.hlFull(true);
  },
  fullTick() {
    const d = MEDIA.duration || 0, p = Math.min(d, this.raw());
    $('lfProg').style.width = (d > 0 ? p / d * 100 : 0).toFixed(2) + '%';
    $('lfPos').textContent = fmtMs(p); $('lfDur').textContent = fmtMs(d);
    const pl = $('lfPlay').firstElementChild, ic = ICONS[MEDIA.playing ? 'pause' : 'play']; if (pl.dataset.i !== ic) { pl.dataset.i = ic; pl.innerHTML = ic; }
    if (this.moving()) { this.closeFull(); toast('车子开动了，歌词收起来'); }
  },
  hlFull(jump) {
    const box = $('lfList'), ps = box.querySelectorAll('p[data-li]'); if (!ps.length) return;
    ps.forEach(p => { const k = +p.dataset.li; p.classList.toggle('on', k === this.cur); p.classList.toggle('n1', k === this.cur + 1); });
    const p = ps[Math.max(0, this.cur)]; if (!p) return;
    const y = p.offsetTop - box.clientHeight * 0.4;
    if (jump) box.scrollTop = y; else if (!this.ftouch) box.scrollTo({ top: y, behavior: 'smooth' });
  },
  /* ===== 对拍：听到某一句开始唱时点一下 → 算出这首歌要提早 / 延后几秒 ===== */
  tapOn() { return $('lyrTap').classList.contains('show'); },
  startTap() {
    if (!this.has()) { toast('这首歌没有带时间轴的歌词，对不了拍'); return; }
    const L = this.lines, i = this.idx();
    let k = Math.min(L.length - 1, Math.max(0, i + 1));
    if (L[k] && L[k].t - this.now() < 1.2 && L[k + 1]) k++;            // 下一句马上就来：给多一句的时间
    this.tapK = k; $('ltNext').textContent = '「' + L[k].x + '」'; $('lyrTap').classList.add('show');
    clearTimeout(this._tapT); this._tapT = setTimeout(() => this.endTap(), 60000);
  },
  hitTap() {
    const L = this.lines; if (!L || !L[this.tapK]) return this.endTap();
    const v = L[this.tapK].t - (this.raw() - 0.08);                     // 人按下去通常慢一点点
    this.endTap(); this.setHand(v);
    toast('已对准：' + (Math.abs(v) < 0.05 ? '刚好' : (v > 0 ? '提早 ' : '延后 ') + Math.abs(v).toFixed(1) + ' 秒') + '（以后放这首都用这个）');
  },
  endTap() { clearTimeout(this._tapT); $('lyrTap').classList.remove('show'); },
  /* 长按任何歌词：选样式 / 对拍 / 全屏 */
  menu() {
    const m = this.mode(), cur = this.MODES.find(x => x[0] === m);
    const btns = this.MODES.map(x => ({ t: (x[0] === m ? '✓ ' : '') + x[1], sub: x[2], pri: x[0] === m, run: () => { this.setMode(x[0]); toast('歌词：' + x[1]); } }));
    btns.push({ t: '🎯 对拍', row: true, run: () => this.startTap() }, { t: '⛶ 全屏', row: true, run: () => this.openFull() });
    if (this.src() === 'hand') btns.push({ t: '↺ 清掉手动对拍，重新自动', run: () => this.reAuto() });
    Ask.show('歌词样式', '现在：' + (cur ? cur[1] : '自动') + (this.offText() ? ' · ' + this.offText() : ''), btns);
  }
};
function fmtMs(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + pad2(s % 60); }
/* 歌词上的点 / 长按：点 = 停车时全屏、开车时小窗；长按 = 样式选单 */
function lyrPress(el, onTap) {
  let t = null, long = false;                                       // 长按到了先变一下，放开手指才出选单（不然放开那一下会点到选单里的按钮）
  el.addEventListener('pointerdown', () => { long = false; clearTimeout(t); t = setTimeout(() => { long = true; el.classList.add('held'); try { navigator.vibrate && navigator.vibrate(15); } catch (e) {} }, 500); });
  el.addEventListener('pointerup', () => { clearTimeout(t); if (long) { el.classList.remove('held'); setTimeout(() => Lyrics.menu(), 60); } });
  ['pointerleave', 'pointercancel'].forEach(ev => el.addEventListener(ev, () => { clearTimeout(t); if (long) { long = false; el.classList.remove('held'); } }));
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('click', e => { e.stopPropagation(); if (long) { long = false; return; } onTap(); });
}
lyrPress($('mLyr'), () => Lyrics.tap());
lyrPress($('lyrTop'), () => Lyrics.tap());
lyrPress($('lyrSpot'), () => Lyrics.tap());
lyrPress($('mLyrBtn'), () => Lyrics.cycle());
$('lyrX').addEventListener('click', () => Lyrics.close());
$('lyrSync').addEventListener('click', () => $('lyrPop').classList.toggle('sync'));
$('lyrKtvBtn').addEventListener('click', () => Lyrics.setKtv(!$('lyrPop').classList.contains('ktv')));   // 右上角话筒：KTV 模式 ↔ 整页歌词
$('lyrKtv').addEventListener('click', () => Lyrics.setKtv(false));
$('lyrOffV').addEventListener('click', () => { Lyrics.close(); Lyrics.startTap(); });   // 点「对拍」字：用点一下的方式对准
$('lyrSlow').addEventListener('click', () => Lyrics.nudge(-0.5));   // 歌词跑太快：往后拉
$('lyrFast').addEventListener('click', () => Lyrics.nudge(0.5));    // 歌词跑太慢：往前推
$('askBg').addEventListener('click', () => Lyrics.close());
$('lyrList').addEventListener('click', e => { const p = e.target.closest('p[data-li]'); if (p) Lyrics.seekLine(+p.dataset.li); });   // 点一句：跳到那里唱
$('lyrList').addEventListener('pointerdown', () => { Lyrics.touching = true; clearTimeout(Lyrics.tt); });
$('lyrList').addEventListener('pointerup', () => { clearTimeout(Lyrics.tt); Lyrics.tt = setTimeout(() => { Lyrics.touching = false; }, 3000); });
$('lfList').addEventListener('click', e => { const p = e.target.closest('p[data-li]'); if (p) Lyrics.seekLine(+p.dataset.li); });
$('lfList').addEventListener('pointerdown', () => { Lyrics.ftouch = true; clearTimeout(Lyrics.ftt); });
$('lfList').addEventListener('pointerup', () => { clearTimeout(Lyrics.ftt); Lyrics.ftt = setTimeout(() => { Lyrics.ftouch = false; }, 3000); });
$('lfBar').addEventListener('click', e => { const r = $('lfBar').getBoundingClientRect(); if (MEDIA.duration > 0) Lyrics.seek((e.clientX - r.left) / r.width * MEDIA.duration); });
document.querySelectorAll('#lyrFull [data-lf]').forEach(b => b.addEventListener('click', () => { mediaCmd(b.dataset.lf); setTimeout(() => Lyrics.fullTick(), 300); }));
$('lfX').addEventListener('click', () => Lyrics.closeFull(true));
$('lfTap').addEventListener('click', () => Lyrics.startTap());
$('lfKtv').addEventListener('click', () => { Lyrics.closeFull(); Lyrics.open(true); });
lyrPress($('lfMode'), () => Lyrics.cycle());
$('ltHit').addEventListener('click', () => Lyrics.hitTap());
$('ltCancel').addEventListener('click', () => Lyrics.endTap());
setInterval(() => { if (!document.hidden && (MEDIA.playing || Lyrics.fullOn())) Lyrics.paint(); }, 250);
