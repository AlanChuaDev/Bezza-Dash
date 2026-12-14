/* app.js 拆出来的第 7 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
/* =====================================================================
   雨云雷达（RainViewer 免费数据，不用注册）：地图右边雨云按钮开关；右下角时间条可以拖、可以播放
   · 过去 1 小时 + 未来约 30 分钟预测（有提供才有）；5 分钟更新一次
   ===================================================================== */
const Radar = {
  on: false, frames: [], idx: 0, nowIdx: 0, host: '', at: 0, playT: null, refT: null,
  async load(force) {
    if (!force && this.frames.length && Date.now() - this.at < 300000) return;
    const j = await TT.get('https://api.rainviewer.com/public/weather-maps.json', 9000);
    const past = (j.radar && j.radar.past) || [], fc = (j.radar && j.radar.nowcast) || [];
    this.host = j.host || 'https://tilecache.rainviewer.com';
    this.frames = past.map(f => ({ t: f.time, path: f.path, fc: false })).concat(fc.map(f => ({ t: f.time, path: f.path, fc: true })));
    this.nowIdx = Math.max(0, past.length - 1); this.at = Date.now();
    $('rdSlider').max = Math.max(0, this.frames.length - 1);
  },
  url(f) { return this.host + f.path + '/256/{z}/{x}/{y}/4/1_1.png'; },     // 4 = 绿→黄→红 配色；1_1 = 平滑 + 显示雪
  async toggle(force) {
    if (!MapView.setRadar) { toast('雨云只在 3D 地图里有'); return; }
    const want = force != null ? force : !this.on;
    if (want === this.on) return;
    this.on = want; $('radarBtn').classList.toggle('act', want); document.body.classList.toggle('radar', want);
    if (!want) { this.stop(); clearInterval(this.refT); MapView.setRadar(null); return; }
    $('rdTime').textContent = '载入中…';
    try {
      await this.load();
      if (!this.frames.length) throw new Error('empty');
      this.show(this.nowIdx);
      clearInterval(this.refT); this.refT = setInterval(async () => { if (!this.on || this.playT) return; try { await this.load(true); this.show(this.nowIdx); } catch (e) {} }, 300000);
      if (Pages.cur === 'home' && Split.get() < 0.1) Split.set(Split.MAX);
      MapView.follow(false); setTimeout(() => { const v = MapView.view; if (v && v.z > 11) MapView.map && MapView.map.easeTo({ zoom: 10.5, duration: 600 }); }, 400);   // 拉远一点，看得到周围的雨
    } catch (e) { toast('雨云数据载入失败' + (navigator.onLine === false ? '：没有网络' : '，稍后再试')); this.toggle(false); }
  },
  show(i) {
    if (!this.frames.length) return;
    this.idx = clamp(i, 0, this.frames.length - 1);
    const f = this.frames[this.idx]; MapView.setRadar(this.url(f));
    $('rdSlider').value = this.idx;
    const d = Math.round((f.t * 1000 - Date.now()) / 60000);
    $('rdTime').textContent = this.idx === this.nowIdx ? '现在 ' + fmtClock(new Date(f.t * 1000)) : (f.fc ? '+' + Math.max(0, d) + ' 分 预测' : fmtClock(new Date(f.t * 1000)));
  },
  play() {
    if (this.playT) { this.stop(); return; }
    $('rdPlay').firstElementChild.innerHTML = ICONS.pause;
    let i = 0; this.show(0);
    this.playT = setInterval(() => { i++; if (i >= this.frames.length) { this.stop(); this.show(this.nowIdx); return; } this.show(i); }, 650);
  },
  stop() { clearInterval(this.playT); this.playT = null; $('rdPlay').firstElementChild.innerHTML = ICONS.play2; }
};
$('radarBtn').addEventListener('click', () => Radar.toggle());
$('rdPlay').addEventListener('click', () => Radar.play());
$('rdSlider').addEventListener('input', e => { Radar.stop(); Radar.show(+e.target.value); });
if (!window.makeGLMap || CFG.mapEngine === 'classic') $('radarBtn').style.display = 'none';

/* =====================================================================
   语音指令：点麦克风 → 安卓语音识别（免费）→ 听懂就执行
   「导航去 X」「回家」「去公司」「附近油站」「取消导航」「下一首」「暂停」「音量大一点」「打开雨云」「锁车」(会先确认)
   ===================================================================== */
/* ---------- AI 顶部光效：听你说话（蓝色呼吸）/ 思考中（颜色在顶边左右摆动，时快时慢）/ 回答中（轻轻跳动） ----------
   AIGlow.set('listen' | 'think' | 'speak' | '', 最长毫秒)：最长时间一到自动关掉，不会一直亮着 */
var AIGlow = {
  st: '', el: null, blob: null, hopT: 0, killT: 0,
  COLORS: ['#4a6bff', '#8a5cff', '#ff5fa8', '#35d0ff'],
  EASES: ['cubic-bezier(.2,.8,.2,1)', 'cubic-bezier(.65,0,.35,1)', 'cubic-bezier(.4,0,.2,1)', 'cubic-bezier(.1,.9,.3,1)', 'ease-in-out'],
  CSS: '#aiGlow{position:fixed;left:0;right:0;top:0;height:120px;z-index:99990;pointer-events:none;opacity:0;transition:opacity .45s ease}'
    + '#aiGlow.listen,#aiGlow.think,#aiGlow.speak{opacity:1}'
    + '#aiGlow i,#aiGlow b{position:absolute;top:0;pointer-events:none}'
    + '#aiGlow i{left:0;right:0;height:72px;background:linear-gradient(90deg,#2f6bff,#8a5cff,#ff5fa8,#35d0ff,#2f6bff) 0 0/100vw 100% repeat-x;-webkit-mask-image:linear-gradient(#000,transparent);mask-image:linear-gradient(#000,transparent);transition:height .6s ease}'
    + '#aiGlow.listen i{background:linear-gradient(90deg,#2f6bff,#35d0ff,#2f6bff);animation:agBr 2.2s ease-in-out infinite}'
    + '#aiGlow.speak i{background:linear-gradient(90deg,#35d0ff,#8a5cff,#35d0ff);animation:agBr 1s ease-in-out infinite}'
    + '#aiGlow.think i{height:14px;animation:agDrift 7s linear infinite}'
    + '#aiGlow b{left:0;width:36%;height:110px;opacity:0;background:#6b7cff;transform-origin:50% 0;will-change:transform;transition:opacity .4s;-webkit-mask-image:radial-gradient(ellipse 50% 100% at 50% 0,#000 0,rgba(0,0,0,.55) 45%,transparent 76%);mask-image:radial-gradient(ellipse 50% 100% at 50% 0,#000 0,rgba(0,0,0,.55) 45%,transparent 76%)}'
    + '#aiGlow.think b{opacity:1}'
    + '@keyframes agBr{0%,100%{opacity:.4}50%{opacity:1}}'
    + '@keyframes agDrift{to{background-position:-100vw 0}}',
  init() {
    if (this.el) return;
    const css = document.createElement('style'); css.textContent = this.CSS; document.head.appendChild(css);
    const el = document.createElement('div'); el.id = 'aiGlow'; el.innerHTML = '<i></i><b></b>'; document.body.appendChild(el);
    this.el = el; this.blob = el.querySelector('b');
  },
  set(st, maxMs) {
    if (typeof CFG !== 'undefined' && CFG.aiGlow === false) st = '';
    this.init();
    clearTimeout(this.killT);
    if (st === this.st) { if (st && maxMs) this.killT = setTimeout(() => this.set(''), maxMs); return; }
    this.st = st;
    clearTimeout(this.hopT);
    this.el.className = st || '';
    if (st) this.killT = setTimeout(() => this.set(''), maxMs || 30000);
    if (st === 'think') {                          // 一开始就落在顶边随便哪里，不是每次都从左边出来
      this.blob.style.transition = 'none';
      this.blob.style.transform = 'translateX(' + Math.round(Math.random() * this.el.offsetWidth * 0.8) + 'px) scale(1,1)';
      void this.blob.offsetWidth;
      this.hop();
    }
  },
  /* 摆动：每一次的目标位置、快慢、缓急、宽窄、厚薄、颜色都是随机的；有时没到就改主意，有时到了停一小会儿——所以没有规律 */
  hop() {
    if (this.st !== 'think') return;
    const W = this.el.offsetWidth || window.innerWidth, r = Math.random, bw = W * 0.36;
    const cx = (r() * 1.1 - 0.05) * W;
    const sx = 0.7 + r() * 0.7, sy = 0.65 + r() * 0.5;
    const k = r(), dur = k < 0.22 ? 260 + r() * 220 : k < 0.82 ? 600 + r() * 900 : 1700 + r() * 1700;
    this.blob.style.transition = 'transform ' + Math.round(dur) + 'ms ' + this.EASES[Math.floor(r() * this.EASES.length)] + ',background-color 1100ms linear,opacity .4s';
    this.blob.style.backgroundColor = this.COLORS[Math.floor(r() * this.COLORS.length)];
    this.blob.style.transform = 'translateX(' + Math.round(cx - bw / 2) + 'px) scale(' + sx.toFixed(2) + ',' + sy.toFixed(2) + ')';
    this.hopT = setTimeout(() => this.hop(), r() < 0.3 ? dur * (0.4 + r() * 0.4) : dur + (r() < 0.25 ? 150 + r() * 600 : 0));
  },
  speakDone() { if (this.st === 'speak') this.set(''); }
};

/* =====================================================================
   车里常说的话（voice-phrases.js，一千多条）：你说的话先跟词库比对 ——
   一模一样 → 直接用；带歌名 / 地点 / app 名的说法（「来点周杰伦的歌」「载我去 KLCC」）→ 抓出名字；
   听错一两个字也认得（相似度 82% 以上）。对上了就换成标准指令执行，不用问 AI；交给 AI 时也挑最像的几条给它当例子
   ===================================================================== */
var Phrases = {
  exact: null, tpl: null, flat: null,
  norm(x) { return String(x || '').toLowerCase().replace(/[，。！？、,.!?；;：:\s'"“”‘’（）()]/g, ''); },
  grams(s) { const g = new Set(); if (s.length < 2) g.add(s); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; },
  /* 编辑距离（超过 max 就提早停） */
  lev(a, b, max) {
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let lo = i;
      for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < lo) lo = cur[j]; }
      if (lo > max) return 99; prev = cur;
    }
    return prev[b.length];
  },
  sim(a, b) { let n = 0; a.forEach(x => { if (b.has(x)) n++; }); return 2 * n / ((a.size + b.size) || 1); },
  init() {
    if (this.exact && (this.n || !window.VOICE_PHRASES)) return;     // 说法库是晚一点才载入的（defer）：还没到就先用空的，到了再建一次
    this.n = (window.VOICE_PHRASES || []).length;
    this.exact = new Map(); this.tpl = []; this.flat = [];
    const esc = c => c.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
    for (const [p, c] of (window.VOICE_PHRASES || [])) {
      const m = p.match(/\{([span])\}/);
      if (m) {
        const [pre, post] = p.split(m[0]), lit = s => [...s].filter(ch => !/\s/.test(ch)).map(esc).join('\\s*');
        this.tpl.push({ re: new RegExp('^\\s*' + lit(pre) + '\\s*(.+?)\\s*' + lit(post) + '\\s*$', 'i'), c, slot: m[1], len: p.length });
      } else { const k = this.norm(p); if (!this.exact.has(k)) this.exact.set(k, c); this.flat.push([k, c, this.grams(k), p]); }
    }
    this.tpl.sort((a, b) => b.len - a.len);                         // 字多的模板先比（比较具体）
  },
  /* 找对应的标准指令；对不上回 null */
  match(raw) {
    this.init();
    const t = this.norm(raw); if (!t) return null;
    if (this.exact.has(t)) return this.exact.get(t);
    const lite = String(raw).replace(/[，。！？、,.!?；;：:"“”‘’]/g, ' ').replace(/\s+/g, ' ').trim();   // 保留大小写（KLCC、Mid Valley 搜得准）
    for (const T of this.tpl) {
      const m = lite.match(T.re); if (!m) continue;
      let v = m[1].trim().replace(/^(一下|一首|首|点)\s*/, '').replace(/\s*(的歌|歌曲|这首|那首|吧|好吗|一下)$/, '').trim();
      if (!v || (T.slot !== 'n' && this.norm(v).length < 2) || (T.slot === 'n' && !/^\d{1,3}$/.test(v))) continue;
      if (this.exact.has(this.norm(v))) continue;                    // 抓出来的「名字」其实是另一句指令：不算
      return T.c.replace(/\{[span]\}/, v);
    }
    if (t.length >= 4) {                                             // 听错字：差几个字（5 个字以内差 1 个、10 个字差 2 个）也算
      const allow = t.length >= 10 ? 2 : t.length >= 5 ? 1 : 0; let best = null, bd = 99;
      if (allow) for (const f of this.flat) { if (Math.abs(f[0].length - t.length) > allow || f[0].length < 4) continue; const d = this.lev(t, f[0], allow); if (d < bd) { bd = d; best = f; } }
      if (best && bd <= allow) return best[1];
    }
    return null;
  },
  /* 给 AI 的例子：和这句话最像的 n 条 */
  examples(q, n) {
    this.init();
    const g = this.grams(this.norm(q));
    return this.flat.map(f => [this.sim(g, f[2]), f]).filter(x => x[0] >= 0.25).sort((a, b) => b[0] - a[0]).slice(0, n || 12).map(x => '「' + x[1][3] + '」→ CMD: ' + x[1][1]);
  }
};
const Voice = {
  hideT: null, pending: null,
  /* AI 答完（读完）自动再听几秒，可以直接追问，不用按麦克风；没说话就安静地关掉 */
  onTtsDone() {
    const f = this.follow; this.follow = null;
    if (!f || Date.now() - f.at > 120000 || $('voiceBox').classList.contains('listen') || this.hook) return;
    if (CFG.voiceFollow === false || MEDIA.playing) return;                // 关掉了「继续听」，或正在放歌：不打断
    if ((window.ChatBox && ChatBox.open) || $('askBox').classList.contains('show')) return;
    setTimeout(() => { this.followOn = true; this.start(f.greet ? '请说…' : '继续听你说…', '直接说就可以，不用按麦克风；不说话会自己关掉'); }, 350);
  },
  start(title, hint) {
    const b = BRIDGE();
    if (!b || !b.voiceStart) { toast('语音指令要在平板 APK 里用（浏览器预览不能用）'); return; }
    if (this.hook) ChatMsg.stopListen();
    if (!title) { this.follow = null; this.followOn = false; }
    this.box(title || '正在听…', hint || '说「导航去 …」「回家」「附近油站」「下一首」…', true);
    $('micBtn').classList.add('on');
    shutUp();
    // 你说话的同时先跟 AI 连好线，说完直接发问题（省半秒左右）
    if ((CFG.geminiKey || '').trim() && Date.now() - (this.warmAt || 0) > 60000) { this.warmAt = Date.now(); try { fetch('https://generativelanguage.googleapis.com/', { mode: 'no-cors', cache: 'no-store' }).catch(() => {}); } catch (e) {} }
    try { b.voiceStart(); } catch (e) { this.box('语音识别打不开', '', false, 2500); }
  },
  box(t, x, listen, hideMs, btns) {
    clearTimeout(this.hideT);
    $('vbT').textContent = t; $('vbX').textContent = x || '';
    $('voiceBox').classList.add('show'); $('voiceBox').classList.toggle('listen', !!listen);
    $('vbBtns').innerHTML = (btns || []).map((b, i) => '<button data-vb="' + i + '" class="' + (b.pri ? 'pri' : '') + '">' + esc(b.t) + '</button>').join('');
    this._btns = btns || [];
    if (!listen) $('micBtn').classList.remove('on');
    if (hideMs) this.hideT = setTimeout(() => this.hide(), hideMs);
  },
  hide() { $('voiceBox').classList.remove('show'); $('micBtn').classList.remove('on'); },
  onEvent(e) {
    if (!e) return;
    if (this.hook) {                                            // 消息卡片在听：听到的话交给它，不弹语音框
      if (e.error != null) { if (e.error === 9 || e.error === 'perm' || e.error === 3) { ChatMsg.stopListen(); return; } clearTimeout(this._hr); this._hr = setTimeout(() => ChatMsg.rec(), 350); return; }
      if (e.rms != null || e.state || !e.final) return;
      this.hook(e.texts && e.texts[0] || '', e.texts || []); return;
    }
    if (this.followOn && (e.error != null || (e.final && !(e.texts && e.texts[0])))) { this.followOn = false; try { AIGlow.set(''); } catch (_) {} this.hide(); return; }   // 追问时没说话：安静关掉
    if (e.final) this.followOn = false;
    if (e.error != null) {
      const M = { 7: '没听清，再说一次', 6: '没听到声音', 2: '网络有问题', 1: '网络有问题', 3: '麦克风有问题', 9: '需要允许麦克风', perm: '需要允许麦克风才能用语音', unavailable: '这台平板没有语音识别（请装 Google App 或 Speech Services）', start: '语音识别打不开' };
      AIGlow.set(''); this.box(M[e.error] || '语音识别出错了', '', false, 2600); return;
    }
    if (e.rms != null) {                                         // 说话音量 → 波形跳动
      const v = Math.max(0, Math.min(1, (e.rms + 2) / 12)), bars = $('vbWave').children;
      for (let i = 0; i < bars.length; i++) bars[i].style.transform = 'scaleY(' + Math.max(0.15, v * (0.55 + 0.45 * Math.sin(Date.now() / 90 + i * 1.3) ** 2)).toFixed(2) + ')';
      return;
    }
    if (e.state === 'ready') { AIGlow.set('listen', 15000); return; }
    if (e.state === 'end') { $('voiceBox').classList.remove('listen'); if (AIGlow.st === 'listen') AIGlow.set(''); return; }
    const txt = e.texts && e.texts[0] || '';
    if (!e.final) { if (txt) this.box('正在听…', txt, true); return; }
    $('micBtn').classList.remove('on'); AIGlow.set('');
    if (!txt) { this.box('没听清，再说一次', '', false, 2600); return; }
    this.run(txt, e.texts || [txt]);
  },
  /* 把听到的话变成动作。先比对指令表（同一个功能好几种说法），没有就去画面上找写着这几个字的按钮点下去 */
  /* 去掉客气话：「帮我播放彩虹好吗」→「播放彩虹」；「播放一下彩虹」→「播放彩虹」 */
  plain(x) {
    let t = String(x || '').trim().replace(/[，。！？、,.!?]+$/g, '');
    for (let k = 0; k < 3; k++) t = t.replace(/^(请|麻烦(你)?|帮我|帮忙|你(可以|能)?(帮我)?|可以|能不能|能否|可不可以|给我|小车|嘿|喂)\s*/, '');
    for (let k = 0; k < 3; k++) t = t.replace(/\s*(吗|好吗|好不好|可以吗|行吗|一下下?|给我听|听听|谢谢|啦|吧|呗)$/, '');
    return t.replace(/^(播放|放|播)一下/, '播放').replace(/^(?!播放)(播|放)(?!大|小|一下)(.{2,})$/, (m, a, b) => '播放' + b);
  },
  run(raw, alts) {
    const pl = this.plain(raw);
    const cands = [raw].concat(pl && pl !== raw ? [pl] : [], (alts || []).filter(x => x && x !== raw)).slice(0, 4);
    // 「问一下 / 请问 / 问车子 …」开头 = 问车子的问题
    const pre = /^(请问|问一下|问问|问车子?|车子|我想问)[，,\s]*/;
    if (pre.test(raw.trim())) { const q = raw.trim().replace(pre, ''); if (q) { CarAsk.ask(q, raw); return; } }
    for (const c of cands) if (this.tryPlaylist(c)) return;            // 「播放 中文歌曲」「放我的歌单 xx」：先看用户自己的歌单
    for (const c of cands) if (this.tryCmd(c)) return;
    // 车里常说的话（词库）：对上了就换成标准指令执行
    for (const c of cands) {
      const m = Phrases.match(c); if (!m) continue;
      if (this.tryCmd(m)) { try { NavLog.add('say', '词库：「' + c + '」→ ' + m); } catch (e) {} return; }
      const la2 = LocalAns.answer(m); if (la2) { this.box('「' + raw + '」', la2, false, 7000); this.speak(la2); return; }
    }
    { const la = LocalAns.answer(raw); if (la) { if (LocalAns.greet(raw)) this.follow = { at: Date.now(), greet: true }; this.box('「' + raw + '」', la, false, LocalAns.greet(raw) ? 2500 : 7000); this.speak(la); return; } }   // app 自己有的资料：马上答，不问 AI
    for (const c of cands) if (this.tryTap(c)) return;
    // 不是指令：有 Gemini 密钥就一律问 AI（日常问题也行，车子的问题会参考手册）；没密钥只有像问题的才查小百科
    if (aiOn() && CarAsk.worth(raw)) { CarAsk.ask(raw, raw, cands.slice(1)); return; }
    if (CarAsk.carWords.test(raw) || CarAsk.isQuestion(raw)) { CarAsk.ask(raw, raw); return; }
    this.box('没听懂', '「' + raw + '」· 说「帮助」看能说什么', false, 3500);
  },
  norm(x) { return String(x || '').toLowerCase().replace(/[，。！？、,.!?\s'"“”]/g, ''); },
  rest(raw, re) { return String(raw || '').replace(/[，。！？、!?]/g, ' ').replace(re, '').replace(/\s+/g, ' ').trim(); },   // 保留原来的大小写和空格（英文歌名、地名搜得准）
  done(raw, msg, ms) { this.box('「' + raw + '」', msg, false, ms || 2600); },
  confirm(raw, name, fn) { this.box('确定要' + name + '吗？', '「' + raw + '」', false, 8000, [{ t: '取消', run: () => this.hide() }, { t: name, pri: true, run: () => { fn(); this.box(name, '已执行', false, 1600); } }]); },
  tap(sel) { const el = typeof sel === 'string' ? document.querySelector(sel) : sel; if (el) { el.click(); return true; } return false; },
  speak(t) { sayNow(t); },
  CATS: { 加油站: 'fuel', 油站: 'fuel', 汽油: 'fuel', 停车场: 'parking', 停车: 'parking', 泊车: 'parking', 餐厅: 'food', 饭店: 'food', 吃饭: 'food', 吃的: 'food', 美食: 'food', 咖啡: 'cafe', 咖啡店: 'cafe', 酒店: 'hotel', 旅馆: 'hotel', 超市: 'shop', 便利店: 'shop', 提款机: 'atm', atm: 'atm', 银行: 'atm' },
  tryCmd(raw) {
    const t = this.norm(raw), N = Nav, D = (msg, ms) => this.done(raw, msg, ms);
    let m;
    const catRe = '(加油站|油站|汽油|停车场|停车|泊车|餐厅|饭店|吃饭|吃的|美食|咖啡店|咖啡|酒店|旅馆|超市|便利店|提款机|atm|银行)';
    const R = [
      // ---- 帮助 / 关闭 ----
      [/^(帮助|你会做什么|你能做什么|能说什么|可以说什么|怎么用)/, () => { this.help(); this.hide(); }],
      [/^(取消|算了|没事|关闭|不对|不是|错了)$/, () => { if (N.state === 'preview' && GoCount.busy()) { N.end(true); D('已取消'); return; } this.hide(); NavSheet.close(); NavMenu.close(); }],
      [/^(别说了|停|停止|闭嘴|安静|不要说了|好了|没有了|没问题了|谢谢)$/, () => { shutUp(); this.follow = null; this.hide(); }],
      // ---- 导航 ----
      [/^(取消|结束|停止|退出|关闭)导航/, () => { if (N.state !== 'idle') { N.end(); D('已结束导航'); } else D('现在没有在导航'); }],
      [/(还有)?多久(到|才到|可以到)|几点到|什么时候到|还要多久/, () => { if (N.state !== 'active') { D('现在没有在导航'); return; } const s = $('etaS').textContent, e = $('etaT').textContent; this.speak('预计' + e + '到达，还有' + s.replace('·', '，')); D('预计 ' + e + ' 到 · ' + s, 4000); }],
      [/还有多远|还剩多远|多少公里/, () => { if (N.state !== 'active') { D('现在没有在导航'); return; } const s = $('etaS').textContent; this.speak('还有' + s.split('·')[0]); D('还有 ' + s, 4000); }],
      [/(下一个|下个)?(路口|转弯)(在哪|怎么走)|怎么走/, () => { if (N.state !== 'active') { D('现在没有在导航'); return; } const t2 = $('turnD').textContent + ' ' + $('turnR').textContent; this.speak(t2); D(t2, 4000); }],
      [/全程(路线)?|看(一下)?全部路线|路线总览/, () => { const it = NavMenu.items.map(f => { try { return f(); } catch (e) { return null; } }).find(x => x && x.label === '全程路线'); if (it) { it.run(); D('全程路线'); } else D('现在没有在导航'); }],
      [/转弯列表|所有转弯|路线步骤/, () => { if (N.pts) { NavSheet.steps(); this.hide(); } else D('现在没有在导航'); }],
      [/避开收费|不走收费|不要收费/, () => { if (!CFG.avoidToll) { CFG.avoidToll = true; saveCfg(); if (N.state === 'preview') N.plan(false); else if (N.state === 'active') N.reroute(true); } D('避开收费站'); }],
      [/(可以|允许)?走收费|不用避开收费/, () => { if (CFG.avoidToll) { CFG.avoidToll = false; saveCfg(); if (N.state === 'preview') N.plan(false); else if (N.state === 'active') N.reroute(true); } D('不避开收费站'); }],
      [/分享(到达|预计)?(时间)?|发(给|个)?.*到达时间/, () => { NavPlus.share(); this.hide(); }],
      [/开始导航|出发|走吧|^(开始|确定|对|没错|对的)$/, () => { if (N.state === 'preview') { N.start(); D('开始导航'); } else D(N.state === 'active' ? '已经在导航了' : '先说要去哪里'); }],
      [/回家|回住宅|去住宅|返回住宅/, () => { this.goPlace('home'); D('导航回家'); }],
      [/去公司|回公司|上班|去办公室/, () => { this.goPlace('work'); D('导航去公司'); }],
      [new RegExp('(途中|路上|顺路|沿路)(加|找|去)?(个|一个|一下)?' + catRe), () => { const k = this.CATS[t.match(new RegExp(catRe))[1]]; if (N.state === 'active') { NavSheet.stop(k); this.hide(); } else this.near(k, raw); }],
      [new RegExp('(附近|最近|周围|找)(的)?' + catRe), () => { const k = this.CATS[t.match(new RegExp(catRe))[1]]; if (N.state === 'active') { NavSheet.stop(k); this.hide(); } else this.near(k, raw); }],
      [/目的地(附近)?(的)?停车/, () => { if (N.dest) { Park.near(N.dest.ll, false); this.hide(); } else D('现在没有目的地'); }],
      [/记录(一下)?(坑洞|坑|积水|水灾|警察|路障|塞车|施工|车祸|不平|减速墩|bump|危险)/, () => { const m = t.match(/(坑|积水|水灾|警察|路障|塞车|施工|车祸|不平|减速墩|bump|危险)/); const k = { 坑: 'pothole', 积水: 'flood', 水灾: 'flood', 警察: 'police', 路障: 'police', 塞车: 'jam', 施工: 'works', 车祸: 'crash', 不平: 'bump', 减速墩: 'bump', bump: 'bump', 危险: 'other' }[m ? m[1] : '危险']; Hazards.add(k); D('已记录：' + Hazards.type(k)[1]); }],
      [/(我的)?车(子)?停在哪|找我的车|我停在哪/, () => { Parked.show(); D(Parked.d ? '车停在 ' + Parked.text() : '还没有记录停车位置'); }],
      [/取消途经|不去(那个|这)?(油站|途经)/, () => { if (N.via) { N.via = null; N.paintStops(); N.reroute(true); D('已取消途经点'); } else if (N.next) { N.next = null; N.paintStops(); D('已取消下一站'); } else D('没有途经点'); }],
      // ---- 音乐 ----
      [/全屏歌词|歌词全屏|大歌词/, () => { Lyrics.openFull(); this.hide(); }],
      [/(关闭|关掉|不要|隐藏|收起)(那个)?歌词/, () => { if (Lyrics.fullOn()) Lyrics.closeFull(true); else Lyrics.setMode('off'); D('歌词已关'); }],
      [/(打开|显示|开|看)(一下)?歌词/, () => { if (Lyrics.mode() === 'off') Lyrics.setMode(''); Lyrics.tap(); this.hide(); }],
      [/歌词(不准|对不上|太快|太慢|快了|慢了|校准|对拍)|对拍/, () => { Lyrics.startTap(); this.hide(); }],
      [/^(下一首|下一曲|切歌|换一首|换首歌|跳过)/, () => { mediaCmd('next'); D('下一首'); }],
      [/^(上一首|上一曲|前一首)/, () => { mediaCmd('prev'); D('上一首'); }],
      [/暂停|别放了|停止播放|不要放|关掉音乐|停一下/, () => { if (MEDIA.playing) mediaCmd('pause'); D('已暂停'); }],
      [/^(播放|继续播放|继续|放歌|放音乐|放首歌|开音乐)$/, () => { if (!MEDIA.playing) mediaCmd('toggle'); D('播放音乐'); }],
      [/^(播放|我想听|我要听|放一首|放首|来一首|来首)(.+)$|^(放|听)(?!大|小|一下)(.{2,})$/, () => { const q = this.rest(raw, /^\s*(请)?(帮我)?(播放|我想听|我要听|放一首|放首|来一首|来首|放|听)\s*/).replace(/\s*(的歌|歌曲)$/, ''); this.song(q, raw); }],
      [/现在(放|播)的是什么|这(首)?(是)?什么歌|歌名/, () => { const x = MEDIA.has ? MEDIA.title + (MEDIA.artist ? '，' + MEDIA.artist : '') : '现在没有在放歌'; this.speak(x); D(x, 4000); }],
      // ---- 音量 ----
      [/静音|闭嘴|安静/, () => { setVol(0); D('已静音'); }],
      [/(音量|声音)(调到|调成|设为|开到)(\d{1,3})/, () => { const n = +t.match(/(\d{1,3})/)[1]; setVol(n); D('音量 ' + volume); }],
      [/(音量|声音)(大|调大|调高|高|加大|加)|大声|听不到/, () => { setVol(volume + 15); D('音量 ' + volume); }],
      [/(音量|声音)(小|调小|调低|低|减小|减)|小声|太吵/, () => { setVol(volume - 15); D('音量 ' + volume); }],
      // ---- 天气（用 app 自己的 Open-Meteo 数据，不用 AI）----
      [/天气|气温|几度|多少度|热不热|冷不冷|带伞/, () => { this.weather(raw); }],
      // ---- 地图 ----
      [/(打开|显示|看)(一下)?(雨云|雷达|下雨)|哪里下雨|会不会下雨/, () => { Radar.toggle(true); D('打开雨云'); }],
      [/(关闭|关掉|隐藏)(雨云|雷达)/, () => { Radar.toggle(false); D('关闭雨云'); }],
      [/(打开|显示|看)(一下)?路况|哪里塞车|塞不塞车/, () => { if (!CFG.traffic) this.tap('#trafBtn'); D('打开路况'); }],
      [/(关闭|关掉|隐藏)路况/, () => { if (CFG.traffic) this.tap('#trafBtn'); D('关闭路况'); }],
      [/全屏地图|地图全屏/, () => { Pages.go('map'); D('全屏地图'); }],
      [/(打开|展开|显示)地图/, () => { if (Pages.cur !== 'home') Pages.go('home'); Split.set(Split.MAX); D('打开地图'); }],
      [/(收起|关闭|关掉|隐藏)地图/, () => { if (Pages.cur !== 'home') Pages.go('home'); Split.set(0); D('收起地图'); }],
      [/(地图)?放大|拉近/, () => { MapView.zoom(1); D('放大'); }],
      [/(地图)?缩小|拉远/, () => { MapView.zoom(-1); D('缩小'); }],
      [/(回到|显示)?我的位置|我在哪|定位/, () => { this.tap('#locBtn'); D('回到我的位置'); }],
      [/车头朝上/, () => { CFG.headingUp = true; saveCfg(); MapView.setHeadingUp(true); D('车头朝上'); }],
      [/北(向|方)?朝上|北朝上/, () => { CFG.headingUp = false; saveCfg(); MapView.setHeadingUp(false); D('北向朝上'); }],
      [/3d|立体|倾斜/, () => { this.tap('#tiltBtn'); D('切换 3D'); }],
      [/(这里|这边|前面)(有)?(测速|照相|相机|aes|awas)|标记测速/, () => { MyCams.mark(); this.hide(); }],
      // ---- 画面 ----
      [/白天模式|日间模式|亮色模式/, () => { CFG.theme = 'light'; saveCfg(); Theme.apply(); D('白天模式'); }],
      [/夜间模式|晚上模式|黑夜模式|暗色模式|深色模式/, () => { CFG.theme = 'dark'; saveCfg(); Theme.apply(); D('夜间模式'); }],
      [/自动(日夜|切换)|跟随时间/, () => { CFG.theme = 'time'; saveCfg(); Theme.apply(); D('按时间自动切换日夜'); }],
      [/(屏幕)?(亮一点|调亮|太暗|亮点)/, () => { CFG.brightMode = 'auto'; CFG.brightBias = Math.min(30, (+CFG.brightBias || 0) + 10); saveCfg(); Dim.apply(true); D('亮一点'); }],
      [/(屏幕)?(暗一点|调暗|太亮|暗点)/, () => { CFG.brightMode = 'auto'; CFG.brightBias = Math.max(-30, (+CFG.brightBias || 0) - 10); saveCfg(); Dim.apply(true); D('暗一点'); }],
      [/(回)?主页|回首页|回到车/, () => { Pages.go('home'); D('主页'); }],
      [/(打开)?设置/, () => { Pages.go('hub', 'set'); D('设置'); }],
      [/(看)?(行程|里程|开了多远)/, () => { Pages.go('hub', 'trip'); D('行程'); }],
      [/看守|哨兵/, () => { Pages.go('hub', 'sentry'); D('看守'); }],
      [/(倒车)?摄像头|倒车影像/, () => { Pages.go('hub', 'cam'); D('摄像头'); }],
      [/(车辆)?控制/, () => { Pages.go('hub', 'ctl'); D('车辆控制'); }],
      [/检查更新|有没有新版本|更新/, () => { Update.check(true); this.hide(); }],
      // ---- 车辆（要 ESP32）----
      [/锁车|上锁|锁门/, () => this.confirm(raw, '锁车', () => sendCommand('lock'))],
      [/开锁|解锁/, () => this.confirm(raw, '开锁', () => sendCommand('unlock'))],
      [/(打开|开)(尾箱|后箱|行李箱)/, () => this.confirm(raw, '打开尾箱', () => sendCommand('trunk'))],
      [/(车内灯|室内灯|开灯|关灯)/, () => { sendCommand('lights'); D('车内灯'); }],
      [/风扇/, () => { sendCommand('fan'); D('风扇'); }],
      [/找车|我的车在哪|闪灯|响喇叭/, () => { sendCommand('beep'); D('找车'); }],
      // ---- 演示 ----
      [/(模拟)?(快一点|加速|倍速)/, () => { if (GPS.driving()) { const k = GPS.driveMult(); D('模拟速度 ' + k + '×'); } else D('没有在演示开车'); }],
      [/(模拟)?开错路/, () => { if (GPS.driving()) { GPS.wrongTurn(); this.hide(); } else D('没有在演示开车'); }],
      // ---- 打开快捷应用里的 app ----
      [/^(打开|开|启动|切到|切换到)(.+)$/, () => this.openApp(t.replace(/^(打开|开|启动|切到|切换到)/, ''), raw)],
      // ---- 导航去某地（放最后：「去 / 到 X」）----
      [/^(请)?(帮我)?(导航|带我|开车|我要|我想|载我)?(去|到|前往)(.+)$|^导航(.+)$/, () => { const q = this.rest(raw, /^\s*(请)?(帮我)?(导航|带我|开车|我要|我想|载我)?\s*(去|到|前往)?\s*/); if (q) this.go(q, raw); else D('要去哪里？'); }],
      // ---- 只说分类名（「停车场」「油站」「ATM」）= 找附近的 ----
      [new RegExp('^' + catRe + '$'), () => { const k = this.CATS[t]; if (N.state === 'active') { NavSheet.stop(k); this.hide(); } else this.near(k, raw); }]
    ];
    for (const [re, fn] of R) if (re.test(t)) { const r = fn(); return r !== false; }
    return false;
  },
  near(k, raw) { Pages.go('map'); setTimeout(() => { if (Nearby.cat !== k) Nearby.open(k); }, 300); this.done(raw, '找附近的'); },
  /* 「今天天气如何」：读 app 自己的天气（Open-Meteo，15 分钟内不重查）：现在几度、天气、今天最低最高、下雨概率、几点可能下雨 */
  async weather(raw) {
    this.box('「' + raw + '」', '正在查天气…', false);
    AIGlow.set('think', 15000);
    try { if (!WxPop.data || Date.now() - WxPop.data.at > 15 * 60e3) await WxPop.load(); } catch (e) {}
    const D = WxPop.data && WxPop.data.j, c = D && D.current;
    if (!c) { AIGlow.set(''); this.done(raw, '拿不到天气（没有定位或没有网络）', 3500); this.speak('现在拿不到天气'); return; }
    const w = WxPop.TXT[c.weather_code] || '', parts = [], said = [], t0 = Math.round(c.temperature_2m);
    parts.push('现在 ' + t0 + '°' + (w ? ' ' + w : '')); said.push('现在' + t0 + '度' + (w ? '，' + w : ''));
    if (c.apparent_temperature != null && Math.abs(c.apparent_temperature - c.temperature_2m) >= 2) { const a0 = Math.round(c.apparent_temperature); parts.push('体感 ' + a0 + '°'); said.push('体感' + a0 + '度'); }
    const d = D.daily;
    if (d && d.temperature_2m_min) {
      const lo = Math.round(d.temperature_2m_min[0]), hi = Math.round(d.temperature_2m_max[0]), pm = d.precipitation_probability_max ? d.precipitation_probability_max[0] : null;
      parts.push('今天 ' + lo + '° – ' + hi + '°'); said.push('今天' + lo + '到' + hi + '度');
      if (pm != null) { parts.push('下雨概率 ' + pm + '%'); said.push('下雨概率百分之' + pm); }
    }
    try {
      const H = D.hourly, P = (H && H.precipitation_probability) || [], now = (c.time || '').slice(0, 13) + ':00', i0 = Math.max(0, H.time.indexOf(now));
      const r = P.findIndex((p, i) => i >= i0 && i < i0 + 14 && p >= 60);
      if (r >= 0) { const hh = +H.time[r].slice(11, 13); parts.push('大约 ' + fmtHour(hh) + ' 可能下雨'); said.push(fmtHour(hh) + '左右可能下雨，记得带伞'); }
    } catch (e) {}
    AIGlow.set('speak', 2500 + said.join('，').length * 300); this.speak(said.join('，')); this.done(raw, parts.join(' · '), 7000);
  },
  openApp(name, raw) {
    const n = this.norm(name); if (!n) return false;
    const alias = { 油管音乐: 'ytmusic', youtubemusic: 'ytmusic', ytmusic: 'ytmusic', 音乐: 'ytmusic', 油管: 'youtube', 谷歌地图: 'google', 地图app: 'google', 电话: '电话' };
    const want = alias[n] || n;
    const hit = CFG.apps.find(a => { const an = this.norm(a.name); return an === want || an.includes(want) || want.includes(an) || (want === 'ytmusic' && /music/.test(an)) || (want === 'google' && /google/.test(an)); });
    if (!hit) return false;                                     // 不是 app 名字：交给后面去「点按钮」
    openApp(hit); this.done(raw, '打开 ' + hit.name);
    return true;
  },
  /* 语音点歌
     · YT Music 正在运行：先叫它「按名字播放」（不跳画面），3.5 秒后看歌有没有换
     · 没换 / 没在运行：在我们 app 里弹出 YT Music（嵌入面板），直接打开这首歌的搜索结果，点第一首就播 */
  /* 语音点歌（按顺序试，尽量不跳出画面）：
     1. YT Music 有在播 / 暂停着：直接叫它「搜这首来播」（和 Android Auto 语音点歌一样，不开任何画面）
     2. YT Music 还没开：先在左边打开它，等它准备好再叫它播
     3. 7 秒后歌名没变 = 它没接受 → 退回旧办法：后台查影片编号，用「播放」链接打开 */
  song(q, raw, noFix) {
    q = q.trim(); if (!q) { mediaCmd('toggle'); this.done(raw, '播放音乐'); return; }
    // 歌星 / 歌名纠错（voice-music.js）：听成同音字的歌手名改回词库里的写法；没把握不改。语音框里有「不对？」「我说的其实是…」
    this._fix = null;
    if (window.VoiceMusic) {
      const q0 = q;
      try { const f = noFix ? null : VoiceMusic.fixQuery(q); if (f) q = f.q; this._fix = { heard: q0, to: q, names: f && f.names, seg: f ? f.seg : '', changed: !!(f && f.fixed), raw }; } catch (e) { this._fix = null; }
      if (!this._fix) this._fix = { heard: q0, to: q, names: '', seg: '', changed: false, raw };
    }
    const b = BRIDGE();
    if (!b || (!b.playSong && !b.findSong)) { this.done(raw, '点歌要在平板 APK 里用'); return; }
    this._songQ = q; clearTimeout(this._songT); clearInterval(this._songW);
    if (!b.playSong) { this.findFlow(q, raw); return; }
    let r = 'fail'; try { r = b.playSong(q); } catch (e) {}
    if (r === 'session') { this.watchSong(q, raw); return; }
    // 还没有 YT Music 的播放控制：马上在后台查歌（不再先开 YT 等它准备好，省 5~12 秒），查到就直接打开这首歌
    this.findFlow(q, raw);
  },
  watchSong(q, raw) {
    const before = MEDIA.title + '|' + MEDIA.artist;
    this.sbox('正在播放', '「' + q + '」', 3500);
    this._songT = setTimeout(() => {
      if (this._songQ !== q) return;
      if (MEDIA.has && MEDIA.playing && MEDIA.title + '|' + MEDIA.artist !== before) { this._songQ = null; this.hideAfter(q, before); return; }   // 换歌了 = 成功
      this.findFlow(q, raw);
    }, 5000);
  },
  findFlow(q, raw) {
    const b = BRIDGE();
    if (!b || !b.findSong) { this.searchPage(q, raw); return; }
    this.sbox('正在找「' + q + '」', '');
    this._songQ = q; clearTimeout(this._songT);
    try { b.findSong(q); } catch (e) { this.searchPage(q, raw); return; }
    this._songT = setTimeout(() => { if (this._songQ === q) { this._songQ = null; this.searchPage(q, raw); } }, 10000);   // 10 秒没结果：退回搜索页
  },
  onSong(r) {
    if (!r || r.q !== this._songQ) return;
    this._songQ = null; clearTimeout(this._songT);
    if (!r.id) { this.searchPage(r.q); return; }
    const title = String(r.title || '').replace(/\\"/g, '"').replace(/\\u0026/g, '&').replace(/\\\//g, '/');
    const before = MEDIA.title + '|' + MEDIA.artist;
    this.openedFor = r.q; openApp(Object.assign({}, musicApp(), { embed: true }), 'https://music.youtube.com/watch?v=' + r.id);
    this.sbox('正在播放', title || r.q, 3500);
    this.hideAfter(r.q, before);
  },
  /* 语音点歌为了播歌才打开的 YT 窗口：歌一开始播就收起来（音乐照样在背后播），不挡地图 */
  hideAfter(q, before) {
    if (this.openedFor !== q) return;
    clearInterval(this._hideW); let n = 0;
    const done = () => { clearInterval(this._hideW); this.openedFor = null; setTimeout(() => { try { Embed.close(); } catch (e) {} }, 1200); };
    if (MEDIA.has && MEDIA.playing && MEDIA.title + '|' + MEDIA.artist !== before) { done(); return; }
    this._hideW = setInterval(() => {
      if (MEDIA.has && MEDIA.playing && MEDIA.title + '|' + MEDIA.artist !== before) done();
      else if (++n > 25) { clearInterval(this._hideW); this.openedFor = null; }        // 20 秒还没播：留着窗口让你自己点
    }, 800);
  },
  searchPage(q, raw) {
    this.openedFor = null;
    const app = musicApp(), url = 'https://music.youtube.com/search?q=' + encodeURIComponent(q);
    openApp(Object.assign({}, app, { embed: true }), url);
    this.sbox('「' + q + '」', '已在 YT Music 打开搜索结果，点第一首就能播', 4000);
  },
  /* 点歌过程中的语音框：被纠正过的写 ‹已识别为：XXX›，带「不对？」（还原，之后这个听到的不再改）和「我说的其实是…」（选正确的歌手，记住，下次直接用） */
  sbox(t, x, ms) {
    const f = this._fix;
    if (!f) { this.box(t, x, false, ms); return; }
    const btns = [];
    if (f.changed) btns.push({ t: '不对？', run: () => this.fixUndo() });
    btns.push({ t: '我说的其实是…', run: () => this.fixTeach() });
    if (f.changed) this.box('已识别为：' + (f.names || f.to), '听到「' + f.heard + '」· ' + (/^正在找/.test(t) ? '正在找…' : /^正在播放/.test(t) ? '正在播放' : (x || '')), false, ms ? ms + 3000 : 0, btns);
    else this.box(t, x, false, ms ? ms + 1500 : 0, btns);
  },
  fixUndo() {
    const f = this._fix; if (!f) return;
    try { VoiceMusic.reject(f.seg, f.heard); } catch (e) {}
    toast('好，「' + (f.seg || f.heard) + '」以后不改了', 2500);
    this.song(f.heard, f.raw, true);
  },
  fixTeach() {
    const f = this._fix; if (!f || !window.VoiceMusic) return;
    NavSheet.open('mfix', '我说的其实是…');
    $('nsBody').innerHTML = '<div class="msg" style="white-space:normal">听到「' + esc(f.heard) + '」。输入或选一下正确的歌手，下次再听到就直接用</div>'
      + '<div class="approw" style="grid-template-columns:1fr auto"><input id="mfIn" type="text" placeholder="歌手名（中文、英文都行）" autocomplete="off" spellcheck="false"><button class="embtn on" id="mfGo" style="width:auto;color:#fff">找</button></div><div id="mfList"></div>';
    const list = () => {
      const v = $('mfIn').value.trim(), r = v ? VoiceMusic.find(v, 8) : []; this._mf = r;
      $('mfList').innerHTML = r.map((x, i) => '<div class="it" data-mfpick="' + i + '"><div class="tx"><b>' + esc(x.name) + '</b><span>' + esc(x.en) + '</span></div></div>').join('')
        + (v ? '<div class="it" data-mfpick="-1"><div class="tx"><b>就用「' + esc(v) + '」</b><span>词库里没有也行</span></div></div>' : '');
    };
    $('mfIn').addEventListener('input', list); $('mfGo').addEventListener('click', list);
    setTimeout(() => { try { $('mfIn').focus(); } catch (e) {} }, 250);
  },
  fixPick(i) {
    const f = this._fix, v = ($('mfIn') && $('mfIn').value.trim()) || ''; if (!f || !window.VoiceMusic) return;
    const name = i >= 0 ? (this._mf && this._mf[i] || {}).name : v; if (!name) return;
    NavSheet.close();
    let r = { seg: f.heard, rest: '' }; try { r = VoiceMusic.learnFrom(f.heard, name); } catch (e) {}
    this.syncBias();
    toast('记住了：「' + r.seg + '」= ' + name, 3000);
    this.song((name + ' ' + (r.rest || '')).trim(), f.raw, true);
  },
  /* 识别器偏向词：热门歌星 + 自学过的名字 + 我的歌单名（≤300，API 33+ 才有用；旧 APK 没有这个桥接就不做） */
  syncBias() {
    const b = BRIDGE(); if (!b || !b.voiceBias || !window.VoiceMusic) return;
    try { b.voiceBias(JSON.stringify(VoiceMusic.bias(PlayList.names()))); } catch (e) {}
  },
  /* 「播放 中文歌曲」「放我的歌单 xx」「play playlist xx」：先在自己的歌单名里找，找到就打开那个歌单；没有才按歌名去搜 */
  tryPlaylist(c) {
    const L = PlayList.list(); if (!L.length) return false;
    const m = String(c || '').trim().replace(/[，。！？、,.!?]+$/g, '').match(/^(?:请|帮我|麻烦|给我)*\s*(?:(?:播放|放|播|我想听|我要听|想听|听|来点|来一首|点播)|(?:please\s+)?(?:play|put on|start)|(?:pasang|mainkan|nak dengar))\s*(?:返|一下|下)?\s*(.*)$/i);
    if (!m) return false;
    const explicit = /歌单|播放列表|playlist|senarai/i.test(m[1]);
    const rest = m[1].replace(/(我的|我嘅|my)?\s*(歌单|播放列表|playlist|senarai\s*main|senarai)\s*/ig, ' ').trim();
    if (!rest) {
      if (!explicit) return false;
      if (L.length === 1) { this.playPlaylist(L[0], c); return true; }
      this.box('要放哪个歌单？', '', false, 9000, L.slice(0, 3).map(p => ({ t: p.n.slice(0, 10), run: () => this.playPlaylist(p, c) })).concat([{ t: '取消', run: () => this.hide() }]));
      return true;
    }
    const pl = PlayList.find(rest, explicit);
    if (!pl) return false;
    this.playPlaylist(pl, c); return true;
  },
  playPlaylist(pl, raw) {
    const b = BRIDGE(); this._fix = null; this._songQ = null; clearTimeout(this._songT); clearInterval(this._songW);
    let u = String(pl.u || '').trim();
    if (!u) { this.done(raw, '歌单「' + pl.n + '」还没有填链接', 3500); return; }
    const m = u.match(/[?&]list=([\w-]+)/);
    if (m) u = 'https://music.youtube.com/watch?list=' + m[1];       // 用「播放」链接：打开就自己从第一首开始播
    else if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    const before = MEDIA.title + '|' + MEDIA.artist;
    this.openedFor = pl.n; openApp(Object.assign({}, musicApp(), { embed: true }), u);
    this.box('正在播放歌单', pl.n, false, 3500);
    this.hideAfter(pl.n, before);
  },
  /* 画面上找写着这几个字的按钮（说「停车场」「ATM」「开始导航」「结束」都行）；找到多个就让你选 */
  tryTap(raw) {
    let t = this.norm(raw).replace(/^(请)?(帮我)?(点|按|点击|按一下|点一下|打开|开)/, '').replace(/(按钮|一下)$/, '');
    if (t.length < 2) return false;
    const vis = el => { const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return false; const st = getComputedStyle(el); return st.visibility !== 'hidden' && st.display !== 'none' && +st.opacity > 0.05; };
    const label = el => this.norm(el.getAttribute('aria-label') || el.innerText || el.textContent || '');
    const els = [...document.querySelectorAll('button,[data-cat],[data-app],[data-sub],[data-stab],[data-ro],.it,.di,[data-tog]')].filter(el => !el.closest('#voiceBox'));
    const scored = [];
    for (const el of els) {
      let l = label(el); if (!l) { const row = el.closest('.sline'); if (row && el.dataset.tog) l = this.norm(row.querySelector('.lb') && row.querySelector('.lb').firstChild && row.querySelector('.lb').firstChild.textContent); }
      if (!l || l.length < 2) continue;
      let sc = 0;
      if (l === t) sc = 3; else if (l.startsWith(t) || t.startsWith(l)) sc = 2; else if (l.includes(t) || (t.includes(l) && l.length >= 2)) sc = 1;
      if (sc && vis(el)) scored.push({ el, sc, l });
    }
    if (!scored.length) return false;
    scored.sort((a, b) => b.sc - a.sc || a.l.length - b.l.length);
    const top = scored.filter(x => x.sc === scored[0].sc);
    const uniq = []; for (const x of top) if (!uniq.some(u => u.l === x.l)) uniq.push(x);
    const press = x => { if (x.el.dataset.cmd && /lock|unlock|trunk/.test(x.el.dataset.cmd)) this.confirm(raw, x.l, () => x.el.click()); else { x.el.click(); this.done(raw, '点了「' + (x.el.innerText || x.el.getAttribute('aria-label') || '').trim().split('\n')[0] + '」'); } };
    if (uniq.length === 1 || scored[0].sc === 3) { press(uniq[0]); return true; }
    this.box('你要点哪一个？', '「' + raw + '」', false, 8000, uniq.slice(0, 3).map(x => ({ t: (x.el.innerText || x.el.getAttribute('aria-label') || x.l).trim().split('\n')[0].slice(0, 12), run: () => press(x) })).concat([{ t: '取消', run: () => this.hide() }]));
    return true;
  },
  help() {
    NavSheet.open('help', '语音指令：可以这样说');
    const G = [
      ['导航', '导航去 Pavilion · 回家 · 去公司 · 开始导航 · 取消导航 · 还有多久到 · 还有多远 · 下个路口怎么走 · 全程路线 · 转弯列表 · 避开收费'],
      ['找地方', '附近油站 / 停车场 / 餐厅 / 咖啡 / ATM · 途中加个油站 · 目的地附近停车场 · 取消途经点'],
      ['音乐', '播放周杰伦的稻香 · 我想听 Taylor Swift · 下一首 · 上一首 · 暂停 · 继续 · 这是什么歌'],
      ['音量', '音量大一点 / 小一点 · 音量调到 50 · 静音'],
      ['地图', '打开 / 收起地图 · 全屏地图 · 放大 · 缩小 · 我的位置 · 车头朝上 · 北向朝上 · 3D · 打开路况 · 打开雨云 · 这里有测速'],
      ['画面', '白天模式 · 夜间模式 · 亮一点 · 暗一点 · 回主页 · 打开设置 · 看行程 · 检查更新'],
      ['app', '打开 YT Music · 打开 Waze · 打开 Spotify（快捷应用里的都可以）'],
      ['车辆（接 ESP32 后）', '锁车 · 开锁 · 开尾箱（会先确认）· 车内灯 · 风扇 · 找车'],
      ['天气', '今天天气如何 · 现在几度 · 要不要带伞'],
      ['问 AI', '不是指令的话（车子的问题、日常小事、翻译、算数…）会交给 AI 回答，可以接着追问；说「请问…」也行'],
      ['其他', '屏幕上看得到的按钮，直接说上面的字也会点，例如「停车场」「结束」「开始导航」']
    ];
    $('nsBody').innerHTML = G.map(g => '<div class="it" style="cursor:default"><div class="tx"><b>' + esc(g[0]) + '</b><span style="white-space:normal">' + esc(g[1]) + '</span></div></div>').join('');
  },
  goPlace(kind) {
    if (!CFG[kind]) { goPlace(kind); return; }
    if (Pages.cur !== 'home' && Pages.cur !== 'map') Pages.go('home');
    goPlace(kind); this.autoStart();
  },
  async go(q, raw) {
    this.box('正在找「' + q + '」', '', false);
    let hit = null;
    try { if (TT.on()) { const r = await TT.search(q, { limit: 5 }); hit = r[0] ? { name: r[0].name, ll: r[0].ll, sub: r[0].sub, info: r[0].info } : null; } } catch (e) {}
    if (!hit) { const h = await Share.lookup(q); if (h) hit = { name: h.name, ll: h.ll, sub: '' }; }
    if (!hit) { this.box('找不到「' + q + '」', '换个说法，或者在搜索框里打字', false, 3500); return; }
    if (Pages.cur !== 'home' && Pages.cur !== 'map') Pages.go('home');
    if (Nav.state === 'active') Nav.end(true);
    Nav.preview(hit.name, hit.ll, hit.sub, hit.info);
    this.box('导航去 ' + hit.name, hit.sub || '', false, 3000);
    GoCount.arm(7);                                            // 先给你看地方：7 秒内不取消才开始
  },
  autoStart() {                                                // 语音说「导航去」：路线一出来就直接开始（像特斯拉）
    let n = 0; clearInterval(this._as);
    this._as = setInterval(() => {
      if (++n > 50 || Nav.state !== 'preview') { clearInterval(this._as); return; }
      if (!$('rpGo').classList.contains('dis')) { clearInterval(this._as); Nav.start(); }
    }, 300);
  }
};
window.onSongFound = r => { try { Voice.onSong(typeof r === 'string' ? JSON.parse(r) : r); } catch (_) {} };
window.onVoice = e => { try { Voice.onEvent(typeof e === 'string' ? JSON.parse(e) : e); } catch (_) {} };
$('micBtn').addEventListener('click', () => { if ($('micBtn').classList.contains('on')) { const b = BRIDGE(); try { b && b.voiceStop && b.voiceStop(); } catch (e) {} Voice.hide(); } else Voice.start(); });
$('vbBtns').addEventListener('click', e => { const b = e.target.closest('[data-vb]'); if (b) { const it = Voice._btns[+b.dataset.vb]; if (it && it.run) it.run(); } });
$('nsBody').addEventListener('click', e => { const p = e.target.closest('[data-mfpick]'); if (p) Voice.fixPick(+p.dataset.mfpick); });
window.addEventListener('load', () => setTimeout(() => { try { Voice.syncBias(); } catch (e) {} }, 1500));

/* 我的歌单（设置 → 音乐）：CFG.playlists = [{n: 歌单名, u: YT Music 歌单链接}]；语音说名字就打开并播放 */
var PlayList = {
  list() { return (Array.isArray(CFG.playlists) ? CFG.playlists : []).filter(p => p && String(p.n || '').trim() && String(p.u || '').trim()); },
  names() { return this.list().map(p => String(p.n).trim()); },
  /* 听到的名字 → 最像的歌单：完全一样 / 互相包含 / 同音字 / 字面相似；explicit = 说了「歌单」，门槛放低一点 */
  find(q, explicit) {
    const L = this.list(); if (!L.length) return null;
    const strip = x => x.replace(/(的)?(歌单|播放列表|歌曲|的歌|歌)$/, ''), qn = Phrases.norm(q), qs = strip(qn); let best = null;
    for (const p of L) {
      const nn = Phrases.norm(p.n), ns = strip(nn); let sc = 0;
      for (const a of [qn, qs]) for (const b of [nn, ns]) {
        if (!a || !b) continue;
        if (a === b) sc = 1; else if (Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a))) sc = Math.max(sc, 0.85);
      }
      if (sc < 0.85 && qs.length >= 2 && ns.length >= 2) {
        try {
          if (window.VoiceMusic && /[一-鿿]/.test(qs) && /[一-鿿]/.test(ns)) { const n = Math.min(qs.length, ns.length), d = VoiceMusic.pyDist(VoiceMusic.pyOf(qs), VoiceMusic.pyOf(ns)); if (d <= (n <= 2 ? 0.2 : n === 3 ? 0.5 : 0.8)) sc = Math.max(sc, 0.8); }
        } catch (e) {}
        const sm = Phrases.sim(Phrases.grams(qs), Phrases.grams(ns)); if (sm >= 0.6) sc = Math.max(sc, sm * 0.9);
      }
      if (sc && (!best || sc > best.sc)) best = { p, sc };
    }
    return best && best.sc >= (explicit ? 0.6 : 0.8) ? best.p : null;
  },
  render() {
    const el = $('plEdit'); if (!el) return;
    if (!Array.isArray(CFG.playlists)) CFG.playlists = [];
    if (el.contains(document.activeElement) && el.querySelectorAll('.approw').length === CFG.playlists.length) return;       // 正在打字：别重画
    el.innerHTML = CFG.playlists.length ? CFG.playlists.map((p, i) => '<div class="approw"><input data-plf="' + i + '.n" value="' + esc(p.n) + '" placeholder="歌单名（语音说这个）"><input data-plf="' + i + '.u" value="' + esc(p.u) + '" placeholder="YT Music 歌单链接" spellcheck="false" autocomplete="off"><button data-pldel="' + i + '" aria-label="删除">×</button></div>').join('')
      : '<small style="display:block;font-size:1.3vh;color:var(--dim);margin-bottom:1vh">还没有歌单</small>';
  },
  bind() {
    const el = $('plEdit'), add = $('plAdd'); if (!el || !add || el._bound) return; el._bound = true;
    add.addEventListener('click', () => { if (!Array.isArray(CFG.playlists)) CFG.playlists = []; CFG.playlists.push({ n: '', u: '' }); saveCfg(); this.render(); });
    el.addEventListener('change', e => { const a = e.target.closest('[data-plf]'); if (!a) return; const [i, f] = a.dataset.plf.split('.'), p = (CFG.playlists || [])[+i]; if (p) { p[f] = a.value.trim(); saveCfg(); try { Voice.syncBias(); } catch (_) {} } });
    el.addEventListener('click', e => { const d = e.target.closest('[data-pldel]'); if (d) { CFG.playlists.splice(+d.dataset.pldel, 1); saveCfg(); this.render(); try { Voice.syncBias(); } catch (_) {} } });
  }
};
