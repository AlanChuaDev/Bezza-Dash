/* app.js 拆出来的第 11 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
/* =====================================================================
   设置备份 / 还原：存成「下载/BezzaDash」里的文件（含密钥，只在平板上，不上传）
   ===================================================================== */
var Backup = {
  SKIP: /cache|Cache|wxData|lyr|tile|camOsm|camKm|errLog/,
  settingsHtml() {
    return '<div class="sline"><div class="lb">导出备份<small>设置、密钥、住宅公司、快捷应用、隐藏地点、自己标的测速、行程记录…存到「下载/BezzaDash」</small></div><button class="pbtn pri" id="bakSave">导出</button></div>'
      + '<div class="sline"><div class="lb">还原备份<small>选之前导出的文件；现在的设置会被换掉</small></div><button class="pbtn" id="bakLoad">选文件还原</button></div>'
      + '<p class="note">备份文件里有你的 TomTom、Foursquare、Gemini 等密钥：不要传给别人、不要发到群里。</p>';
  },
  save() {
    const b = BRIDGE(); if (!b || !b.saveBackup) { toast('要在平板 APK 里才能导出'); return; }
    const data = {};
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k || !k.startsWith('bezzaDash.v4.')) continue; const v = localStorage.getItem(k); if (this.SKIP.test(k.slice(13)) || v.length > 2e6) continue; data[k] = v; } } catch (e) {}
    const r = b.saveBackup(JSON.stringify({ app: 'BezzaDash', v: 1, at: Date.now(), ver: VERSION, data }));
    toast(/^错误/.test(r) ? '导出失败：' + r.replace(/^错误：/, '') : '已导出到 ' + r, 5000);
  },
  load() { const b = BRIDGE(); if (!b || !b.pickBackup) { toast('要在平板 APK 里才能还原'); return; } b.pickBackup(); },
  picked(json, err) {
    if (!json) { if (err && err !== '没有选文件') toast('读不到文件：' + err, 4000); return; }
    let o; try { o = JSON.parse(json); } catch (e) { toast('这不是 Bezza Dash 的备份文件', 3500); return; }
    if (!o || o.app !== 'BezzaDash' || !o.data) { toast('这不是 Bezza Dash 的备份文件', 3500); return; }
    if (!confirm('还原 ' + new Date(o.at).toLocaleString() + ' 的备份？现在的设置会被换掉，app 会重新打开。')) return;
    try { for (const k in o.data) if (k.startsWith('bezzaDash.v4.')) localStorage.setItem(k, o.data[k]); } catch (e) { toast('还原失败：' + e.message, 4000); return; }
    location.reload();
  }
};
window.onBackupPicked = (j, e) => Backup.picked(j, e);

/* ---------- 错误记录（设置 → 系统）：出问题时截图这里 ---------- */
var ErrLogUI = {
  settingsHtml() {
    return '<div class="sline"><div class="lb">最近的错误<small>app 出问题时把这里截图给我；会自动记录，最多 50 条</small></div><div class="row"><button class="pbtn" id="errRef">刷新</button><button class="pbtn dng" id="errClr">清除</button></div></div>'
      + '<pre class="errlog" id="errBox"></pre>';
  },
  paint() {
    const el = $('errBox'); if (!el) return;
    const L = ErrLog.list(), b = BRIDGE(); let j = '';
    try { j = b && b.javaErrors ? b.javaErrors() : ''; } catch (e) {}
    const web = L.map(e => { const d = new Date(e.t); return (d.getMonth() + 1) + '-' + d.getDate() + ' ' + d.toTimeString().slice(0, 8) + (e.n > 1 ? ' ×' + e.n : '') + '  ' + e.m; }).join('\n');
    el.textContent = (web ? '【网页】\n' + web : '') + (j ? (web ? '\n\n' : '') + '【APK】\n' + j.trim().split('\n').slice(-60).join('\n') : '') || '没有错误 ✓';
  },
  clear() { ErrLog.clear(); const b = BRIDGE(); try { if (b && b.clearJavaErrors) b.clearJavaErrors(); } catch (e) {} this.paint(); }
};

/* ---------- 设置页 ---------- */
/* 设置页的「保存」：打字填的栏位（数字、文字、日期、时间）先放着，按「保存」才真的存；开关、选项、滑块照旧立刻生效 */
var SaveBar = {
  dirty: new Map(),
  staged(i) { return i.tagName === 'INPUT' && ['text', 'number', 'date', 'time', 'password', 'search', 'email', 'url'].includes(i.type) && i.dataset.in !== 'bootBrandCustom'; },
  el() {
    let b = document.getElementById('saveBar');
    if (!b) {
      b = document.createElement('div'); b.id = 'saveBar';
      b.innerHTML = '<span id="saveBarT"></span><button type="button" id="saveBarNo">放弃</button><button type="button" id="saveBarYes" class="pri">保存</button>';
      ($('sub-set') || document.body).appendChild(b);
      $('saveBarYes').addEventListener('click', () => this.save());
      $('saveBarNo').addEventListener('click', () => this.discard());
    }
    return b;
  },
  mark(i) { this.dirty.set(i.dataset.in, i); this.paint(); },
  paint() { const b = this.el(); b.classList.toggle('show', this.dirty.size > 0); $('saveBarT').textContent = '有 ' + this.dirty.size + ' 项修改还没保存'; },
  save() {
    let n = 0, auto = false;
    this.dirty.forEach(i => {
      if (i.dataset.in === 'fuelCons' && CFG.fuelAuto !== false) { CFG.fuelAuto = false; auto = true; }
      if (Settings.commit(i)) n++;
    });
    this.dirty.clear(); this.paint(); Settings.refresh();
    toast(auto ? '已保存。同时关了「油耗用 OBD 自动算」，不然开车后又会被自动改回去' : '已保存 ' + n + ' 项', auto ? 4200 : 1800);
  },
  discard() { this.dirty.clear(); this.paint(); Settings.refresh(); toast('已放弃修改'); }
};
const Settings = {
  /* 设置分类：左边竖排分类，右边一栏卡片 */
  tab(t) {
    const el = $('sub-set'); t = { about: 'sys' }[t] || t; if (!el.querySelector('[data-stab="' + t + '"]')) t = 'fav';
    store.set('stab', t); this.cur = t;
    const q = $('sSearch'); if (q && q.value) q.value = '';
    el.querySelectorAll('[data-stab]').forEach(b => b.classList.toggle('on', b.dataset.stab === t));
    el.querySelectorAll('.cardx[data-tab]').forEach(c => { c.hidden = c.dataset.tab !== t || (c.classList.contains('st-more') && !this.open[t]); });
    this.foldPaint(t);
    el.querySelectorAll('.sline[hidden]').forEach(l => { l.hidden = false; });
    el.querySelectorAll('.srch-off').forEach(x => x.classList.remove('srch-off'));
    $('sEmpty').hidden = true;
    const g = el.querySelector('.sgrid'); if (g) g.scrollTop = 0;
    this.markCut();
  },
  /* 说明文字只显示一行；太长的在标题旁边出现「?」，点一下展开 */
  markCut() {
    requestAnimationFrame(() => $('sub-set').querySelectorAll('.sgrid .cardx:not([hidden]) .lb').forEach(lb => {
      const sm = lb.querySelector('small:not([id])'); if (!sm || lb.classList.contains('open')) return;
      lb.classList.toggle('cut', sm.scrollHeight > sm.clientHeight + 2 || sm.scrollWidth > sm.clientWidth + 2);
    }));
  },
  /* 搜索：所有分类一起找，只留下有这个字的设置 */
  search(q) {
    const el = $('sub-set'); q = (q || '').trim().toLowerCase();
    if (!q) { this.tab(this.cur || 'fav'); return; }
    el.querySelectorAll('[data-stab]').forEach(b => b.classList.remove('on'));
    $('stFav').hidden = true; $('stMore').hidden = true; el.querySelector('.sgrid').classList.add('stfav-q');   // 搜索时折叠的设置也一起找
    let any = false;
    el.querySelectorAll('.cardx[data-tab]').forEach(c => {
      const h = (c.querySelector('h3') || {}).textContent || '', hit = h.toLowerCase().includes(q);
      let n = 0;
      c.querySelectorAll('.sline').forEach(l => { const ok = hit || l.textContent.toLowerCase().includes(q); l.hidden = !ok; if (ok) n++; });
      c.querySelectorAll(':scope > p.note, :scope > .chips, :scope > .row, :scope > #appEdit, :scope > div:not(.sline)').forEach(x => { x.classList.toggle('srch-off', !hit); });
      c.hidden = !(hit || n);
      if (!c.hidden) any = true;
    });
    $('sEmpty').hidden = any;
    this.markCut();
  },
  /* ---------- 分页：★常用首页 + 「更多设置」折叠（不碰卡片里面的内容，按卡片标题归类） ---------- */
  MORE: {
    disp: ['语言', '开机动画', '过热省电'],
    map: ['离线地图', '地图资料和密钥', '找位置的方法', '中文地名', '离线路线', '测试和记录', 'Waze 警察提醒'],
    nav: ['开车助手', '出门提醒'],
    apps: ['嵌入应用'],
    msg: ['朋友发地点', '手机分享到平板'],
    car: ['胎压传感器', 'ESP32 连接', '摄像头', '警告阈值'],
    log: ['问车子'],
    sys: ['错误记录', '卡顿记录', '关于']
  },
  open: {},                                                // 这次打开期间，哪些分页的折叠区是展开的
  norm(s) { return String(s || '').replace(/[（(].*$/, '').replace(/\s+/g, ''); },
  isMore(c) { const L = this.MORE[c.dataset.tab]; if (!L) return false; const h = this.norm((c.querySelector('h3') || {}).textContent); return L.some(n => this.norm(n) === h); },
  fold() {
    const el = $('sub-set'), cnt = {};
    el.querySelectorAll('.cardx[data-tab]').forEach(c => { if (this.isMore(c)) { c.classList.add('st-more'); cnt[c.dataset.tab] = (cnt[c.dataset.tab] || 0) + 1; } });
    this.moreN = cnt;
    el.querySelectorAll('.stabs button').forEach(b => { b.classList.add('stfav-tb'); const n = cnt[b.dataset.stab]; if (n) b.insertAdjacentHTML('beforeend', '<small class="stfav-n">折叠 ' + n + '</small>'); });
    const P = {
      moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
      vol: '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14"/>',
      turn: '<path d="m15 14 5-5-5-5"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/>',
      cam: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/>',
      bt: '<path d="m7 7 10 10-5 5V2l5 5L7 17"/>',
      tb: '<rect x="3" y="3" width="18" height="7" rx="1.5"/><rect x="3" y="14" width="9" height="7" rx="1.5"/><rect x="16" y="14" width="5" height="7" rx="1.5"/>',
      wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/>',
      dl: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>'
    };
    const T = [['theme', '外观', '#6366f1', 'moon', ''], ['bright', '亮度', '#f59e0b', 'sun', ''], ['vol', '提示音量', '#22c55e', 'vol', 'step'], ['voice', '导航语音', '#3b82f6', 'turn', 'sw'], ['cam', '测速相机提醒', '#ef4444', 'cam', 'sw'],
      ['carbt', '上车蓝牙', '#0ea5e9', 'bt', 'sw'], ['tb', '顶栏', '#a855f7', 'tb', ''], ['maint', '保养', '#f97316', 'wrench', ''], ['upd', '软件更新', '#14b8a6', 'dl', '']];
    $('stFav').innerHTML = T.map(t => '<div class="card stfav-t" data-fav="' + t[0] + '" role="button" tabindex="0"><div class="stfav-top"><span class="stfav-ic" style="background:linear-gradient(135deg,' + t[2] + ',' + t[2] + 'b8)"><svg viewBox="0 0 24 24">' + P[t[3]] + '</svg></span>'
      + (t[4] === 'sw' ? '<i class="stfav-sw"></i>' : t[4] === 'step' ? '<span class="stfav-step"><button data-fav="vol-" aria-label="小声">−</button><button data-fav="vol+" aria-label="大声">+</button></span>' : '<i class="stfav-go">›</i>')
      + '</div><b class="stfav-h">' + t[1] + '</b><span class="stfav-v">--</span></div>').join('');
    el.addEventListener('click', e => {
      if (e.target.closest('#stMore')) { const t = this.cur; this.open[t] = !this.open[t]; this.tab(t); return; }
      const f = e.target.closest('[data-fav]'); if (f) { e.stopPropagation(); this.favTap(f.dataset.fav); }
    });
  },
  /* 当前分页：显示 / 隐藏 常用页、折叠按钮 */
  foldPaint(t) {
    const g = $('sub-set').querySelector('.sgrid'), n = (this.moreN || {})[t] || 0;
    if (g) g.classList.remove('stfav-q');
    $('stFav').hidden = t !== 'fav';
    const b = $('stMore'); b.hidden = !n; b.classList.toggle('on', !!this.open[t]);
    b.textContent = this.open[t] ? '收起更多设置 ▴' : '更多设置 · ' + n + ' 项 ▾';
    if (t === 'fav') this.favPaint();
  },
  /* 跳到某张卡片并闪一下（折叠着的会自动展开） */
  goCard(name) {
    const el = $('sub-set'), want = this.norm(name), c = [...el.querySelectorAll('.cardx[data-tab]')].find(x => this.norm((x.querySelector('h3') || {}).textContent) === want); if (!c) return;
    const t = c.dataset.tab; if (c.classList.contains('st-more')) this.open[t] = true;
    this.tab(t); this.refresh();
    c.classList.remove('stfav-flash'); void c.offsetWidth; c.classList.add('stfav-flash');
    try { c.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { c.scrollIntoView(); }
    setTimeout(() => c.classList.remove('stfav-flash'), 2200);
  },
  favTap(id) {
    const flip = k => { CFG[k] = !CFG[k]; saveCfg(); this.apply(k); this.refresh(); };
    if (id === 'theme') { const night = document.documentElement.dataset.theme === 'dark'; CFG.theme = night ? 'light' : 'dark'; saveCfg(); this.apply('theme'); this.refresh(); }
    else if (id === 'bright') { const L = ['auto', 'night', 'system', 'manual']; CFG.brightMode = L[(L.indexOf(Dim.mode()) + 1) % L.length]; saveCfg(); this.apply('brightMode'); this.refresh(); }
    else if (id === 'vol-') setVol(volume - 10);
    else if (id === 'vol+') setVol(volume + 10);
    else if (id === 'vol') { if (volume > 0) { preMute = volume; setVol(0); } else setVol(preMute || 40); }
    else if (id === 'voice') flip('voice');
    else if (id === 'cam') flip('camAlert');
    else if (id === 'carbt') { if (!CFG.carBtOn && !CFG.carBtAddr) { toast('先选一个蓝牙设备'); this.goCard('上车蓝牙'); return; } flip('carBtOn'); }
    else if (id === 'tb') { if (confirm('顶栏恢复成默认布局？')) { store.set('topbar', {}); location.reload(); } }
    else if (id === 'maint') this.goCard('保养和路税');
    else if (id === 'upd') { if (Update.avail) Update.open(); else Update.check(true).then(() => this.favPaint()); }
    this.favPaint();
  },
  favPaint() {
    const p = $('stFav'); if (!p || !p.firstChild) return;
    const set = (id, v, on, warn) => { const t = p.querySelector('.stfav-t[data-fav="' + id + '"]'); if (!t) return; t.querySelector('.stfav-v').textContent = v; t.classList.toggle('on', !!on); t.classList.toggle('warn', !!warn); };
    const night = document.documentElement.dataset.theme === 'dark';
    set('theme', (night ? '夜间' : '白天') + ({ system: ' · 跟随系统', time: ' · 定时' }[CFG.theme] || ''), false);
    const bm = Dim.mode(); set('bright', { auto: '自适应', night: '晚上调暗 ' + (CFG.dimLevel || 40) + '%', system: '跟随系统', manual: '手动 ' + (CFG.manualBright || 60) + '%' }[bm] || '自适应', false);
    set('vol', volume > 0 ? volume + '%' : '静音', volume > 0);
    set('voice', CFG.voice ? '开' : '关', CFG.voice);
    set('cam', CFG.camAlert ? '开' : '关', CFG.camAlert);
    set('carbt', CFG.carBtOn ? (CFG.carBtName || '开') : (CFG.carBtAddr ? '关' : '还没选设备'), CFG.carBtOn);
    set('tb', '恢复默认', false);
    let m = '--', warn = false;
    try { const km = window.Service ? Service.kmSinceOil() : null, left = (+CFG.oilEveryKm || 10000) - km; m = km == null ? '还没设置' : '还剩 ' + Math.max(0, Math.round(left)).toLocaleString() + ' km'; warn = km != null && left <= 500; } catch (e) {}
    set('maint', m, false, warn);
    let u = '点一下检查'; try { u = Update.busy ? '检查中…' : Update.avail ? '有新版本 · 点一下看' : Update.info ? '已是最新' : '点一下检查'; } catch (e) {}
    set('upd', u, false, (window.Update || {}).avail);
  },
  build() {
    const el = $('sub-set');
    const sw = (id, label, sub) => '<div class="sline"><div class="lb">' + label + (sub ? '<small>' + sub + '</small>' : '') + '</div><div class="tog" data-tog="' + id + '"></div></div>';
    const tx = (id, label, sub, ph) => '<div class="sline"><div class="lb">' + label + (sub ? '<small>' + sub + '</small>' : '') + '</div><input type="text" data-in="' + id + '" placeholder="' + (ph || '') + '" autocomplete="off" spellcheck="false">'
      + (KeyCheck.has(id) ? '<button class="pbtn" style="white-space:nowrap" data-kchk="' + id + '">检查</button>' : '') + '</div>' + (KeyCheck.has(id) ? '<div class="note kres" id="kres-' + id + '" style="display:none"></div>' : '');
    const nm = (id, label, sub, step) => '<div class="sline"><div class="lb">' + label + (sub ? '<small>' + sub + '</small>' : '') + '</div><input type="number" data-in="' + id + '" step="' + (step || 1) + '"></div>';
    const sl = (id, label, opts) => '<div class="sline"><div class="lb">' + label + '</div><select data-in="' + id + '">' + opts.map(o => '<option value="' + o[0] + '">' + o[1] + '</option>').join('') + '</select></div>';
    const TABS = [['fav', '★ 常用'], ['disp', '显示'], ['map', '地图'], ['nav', '导航与驾驶'], ['snd', '声音与语音'], ['music', '音乐'], ['msg', '消息与分享'], ['apps', '应用'], ['car', '车辆连接'], ['log', '用车记录'], ['sys', '系统']];
    const snd = (id, label, sub, plays) => '<div class="sline"><div class="lb">' + label + (sub ? '<small>' + sub + '</small>' : '') + '</div><div class="sndr">'
      + plays.map(k => '<button class="play" data-play="' + k + '" aria-label="试听"><svg class="ico" viewBox="0 0 24 24">' + ICONS.play2 + '</svg></button>').join('') + (id ? '<div class="tog" data-tog="' + id + '"></div>' : '') + '</div></div>';
    el.innerHTML =
      '<div class="snav"><div class="ssearch"><svg class="ico" viewBox="0 0 24 24">' + ICONS.search + '</svg><input type="search" id="sSearch" placeholder="搜索设置" autocomplete="off" spellcheck="false"></div><div class="stabs">' + TABS.map(t => '<button data-stab="' + t[0] + '">' + t[1] + '</button>').join('') + '</div></div><div class="sgrid"><div class="sempty" id="sEmpty" hidden>找不到这个设置</div><div class="stfav" id="stFav" hidden></div><button class="stfav-more" id="stMore" hidden></button>'
      + '<div class="cardx card" data-tab="disp"><h3>语言</h3>'
      + '<div class="sline"><div class="lb">界面语言<small>更改菜单、设置和状态提示语言；语音指令短语不变</small></div><select data-in="uiLang"><option value="zh">简体中文</option><option value="en">English</option><option value="ms">Bahasa Melayu</option></select></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="disp"><h3>外观</h3>'
      + '<div class="sline"><div class="lb">日夜模式</div><div class="seg" data-seg="theme"><button data-v="light">白天</button><button data-v="dark">夜间</button><button data-v="system">跟随系统</button><button data-v="time">自定义时间</button></div></div>'
      + '<div class="sline"><div class="lb">车速显示大小<small>车速数字、KM/H、P R N D 一起放大缩小</small></div><div class="row" style="flex-wrap:nowrap"><input type="range" min="70" max="150" step="10" data-in="spdScale" style="width:22vh;accent-color:var(--accent)"><span class="badge" id="spdScaleV"></span></div></div>'
      + '<div class="sline themetime"><div class="lb">白天开始</div><input type="time" data-in="dayStart"></div>'
      + '<div class="sline themetime"><div class="lb">夜晚开始</div><input type="time" data-in="nightStart"></div>'
      + sw('clock12', '12 小时制', '时间显示成「3:15 下午」；关闭 = 24 小时制「15:15」（到达时间、天气卡一起改）')
      + '</div>'
      + '<div class="cardx card" data-tab="disp"><h3>屏幕</h3>'
      + '<div class="sline"><div class="lb">屏幕亮度<small>自适应：按环境光自动调</small></div><div class="seg" data-seg="brightMode"><button data-v="auto">自适应</button><button data-v="night">晚上调暗</button><button data-v="system">跟随系统</button><button data-v="manual">手动</button></div></div>'
      + '<div class="sline bm-manual"><div class="lb">手动亮度<small>底栏太阳键按住左右拖也是调这个；拖过就锁住，要自动就在上面选回「自适应」</small></div><div class="row" style="flex-wrap:nowrap"><input type="range" min="5" max="100" step="5" data-in="manualBright" style="width:22vh;accent-color:var(--accent)"></div></div>'
      + '<div class="sline bm-auto"><div class="lb">自适应偏亮 / 偏暗<small>觉得整体太暗或太亮就调这里</small></div><div class="row" style="flex-wrap:nowrap"><input type="range" min="-30" max="30" step="5" data-in="brightBias" style="width:22vh;accent-color:var(--accent)"><span class="badge" id="brightBiasV"></span></div></div>'
      + '<div class="sline bm-night"><div class="lb">晚上亮度<small>按「外观」里的夜晚开始时间；越小越暗</small></div><div class="row" style="flex-wrap:nowrap"><input type="range" min="10" max="90" step="5" data-in="dimLevel" style="width:22vh;accent-color:var(--accent)"><span class="badge" id="dimLevelV"></span></div></div>'
      + sw('keepAwake', '屏幕常亮')
      + sw('floorAnim', '行车地板动画', '开车时首页车子脚下有光线往后流，车速越快流得越快，停车就停；过热省电时也会自动停掉')
      + '</div>'
      + '<div class="cardx card" data-tab="disp"><h3>开机动画</h3>'
      + sw('boot', '开机动画')
      + BootFx.settingsHtml()
      + '</div>'
      + '<div class="cardx card" data-tab="disp"><h3>过热省电</h3>'
      + Heat.settingsHtml(sw, sl, nm)
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>地图</h3>'
      + '<div class="sline"><div class="lb">地图引擎<small>3D 更清楚、能倾斜；有问题可换回旧地图</small></div><div class="seg" data-seg="mapEngine"><button data-v="gl">3D 矢量地图</button><button data-v="classic">旧地图</button></div></div>'
      + sw('altRoutes', '地图上显示备选路线', '导航中地图上也留着灰色的另一条路线，标出快 / 慢几分钟、几公里，点一下就换（每 4 分钟从现在的位置重新算一次）')
      + sw('followDrive', '开车时地图跟着车', '不导航时也让车固定在下方、地图跟着转；拖开、放大或缩小地图 5 秒后自动回到跟车和原本的远近（只对 3D 地图有效）')
      + sw('autoZoom', '自动调远近', '开得快时拉远、快到路口时拉近；用手指缩放后 5 秒没碰就回到这个远近')
      + sl('mapFps', '地图流畅度', [['auto', '自动（卡了自动降到 30 帧）'], ['60', '60 帧'], ['30', '30 帧（省电、少发热）']])
      + sw('showFps', '显示帧数', '在地图右下角显示每秒多少帧，开车时看看顺不顺')
      + sw('navTilt', '导航时 3D 视角', '开始导航后地图自动倾斜，车在下方，前方看得更远（只对 3D 地图有效）')
      + '<div class="sline"><div class="lb">导航画面样式<small>Waze 风：大转弯卡、圆形限速牌和车速、底部到达条、更粗的亮蓝路线；经典 = 原来的样子</small></div><div class="seg" data-seg="navSkin"><button data-v="classic">经典</button><button data-v="wz">Waze 风</button></div></div>'
      + sl('mapBase', '地图底图', [['ofm', 'OpenFreeMap（免费，OpenStreetMap 资料）'], ['tomtom', 'TomTom（用你的 TomTom 密钥，店铺比较齐全）']])
      + sl('poiDense', '地图上的店名', [['less', '少（只有大地方）'], ['mid', '中'], ['more', '多（放大后全部显示）']])
      + sw('poiDrive', '开车时只显示重要的店', '车速超过 20 km/h 时，地图上只留油站、停车场、餐厅、咖啡、医院，停下来再全部显示（只对 OpenFreeMap 底图有效）')
      + sl('mapProvider', '旧地图样式', [['osm', 'OpenStreetMap（夜间自动变深色）'], ['custom', '自定义瓦片地址']])
      + tx('customTiles', '自定义瓦片地址', '例如 MapTiler：https://api.maptiler.com/maps/streets-v2-dark/{z}/{x}/{y}.png?key=你的KEY', 'https://…/{z}/{x}/{y}.png')
      + sw('headingUp', '车头朝上', '关闭则固定北向朝上')
      + '<div class="sline"><div class="lb">车标样式<small>地图上代表你的车的图案，6 种可以选；在地图上长按车标也能换</small></div><button class="pbtn" id="puckBtn">选择</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>定位 (GPS)</h3>'
      + '<div class="row"><button class="pbtn pri" id="gpsCheck">检测定位</button></div><div id="gpsOut"></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>离线地图</h3>'
      + OfflineTiles.settingsHtml(sw, sl)
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>地图资料和密钥</h3>'
      + tx('tomtomKey', 'TomTom 密钥（路况）', '填了之后：地图上可以开「路况」，路线规划也会算进实时路况。免费注册：developer.tomtom.com → 登录 → Dashboard → Keys → 复制 API Key', '粘贴 TomTom API Key')
      + (window.TTUse ? TTUse.settingsHtml(sw, sl) : '')
      + tx('mapillaryToken', 'Mapillary 街景（可选）', '地点卡里没照片时显示附近街景。免费注册 mapillary.com → Developers → 复制 Client Token', '粘贴 Client Token')
      + '<p class="note" style="margin-top:0">填了密钥才会用：搜索和附近会和 TomTom、OpenStreetMap 一起查，重复的合并，旁边标出来源。没填就照旧。</p>'
      + tx('googleKey', 'Google 地点密钥（要绑卡，每天最多用 150 次）', '搜不到的店再问 Google。console.cloud.google.com → 建项目 → 绑付款方式 → 启用 Places API (New) → 凭据 → 创建 API 密钥。不想绑卡就不填，用「贴 Google 地图分享链接」', '粘贴 Google API Key（AIza…）')
      + tx('hereKey', 'HERE 密钥', '搜地方、附近的店、路上的事故都会用。免费：developer.here.com → 注册 → 建 Project → Credentials → API Keys → Create API key（免费方案有每天或每月次数上限，用完就停）', '粘贴 HERE API Key')
      + sl('hereCap', 'HERE 每天最多问几次<small id="hereUse"></small>', [['30', '30 次'], ['60', '60 次'], ['100', '100 次'], ['150', '150 次']])
      + sl('hereCapM', 'HERE 每个月最多问几次（HERE 免费搜索是每月 5000 次）', [['1000', '1000 次'], ['2500', '2500 次（建议）'], ['4000', '4000 次']])
      + sw('hereSuggest', '打字时也问 HERE（次数用得很快）', '默认关：只在按「搜索」时才问 HERE。打开后每打一个字都问一次')
      + sl('googleCap', 'Google 每天最多问几次', [['50', '50 次'], ['100', '100 次'], ['150', '150 次（一个月约 4500）'], ['200', '200 次']])
      + tx('fsqKey', 'Foursquare 密钥', '餐厅、咖啡馆、店铺很多。foursquare.com/developers → 建 Project → Service API Key', '粘贴 Foursquare Service API Key')
      + '<div class="sline"><div class="lb">最近一次分享<small>分享来的地点放错位置时，按「查看」截图给我</small></div><button class="pbtn" id="lastShareBtn">查看</button></div>'
      + '<div class="sline"><div class="lb">搜索诊断<small>搜不到某个地方时：先在搜索框打好名字，再按「测试」，看每个来源有没有找到</small></div><button class="pbtn" id="srchDiag">测试</button></div><div id="srchDiagOut" class="note"></div>'
      + '<div class="sline"><div class="lb">隐藏的地方<small id="hidN">搜索结果按 ✕ 隐藏已经没了的地方，这里可以还原</small></div><button class="pbtn" id="hidList">查看</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>找位置的方法（朋友发地点）</h3>'
      + '<p class="note" style="margin-top:0">勾了的才用。照下面的顺序：Google 网页拿到坐标就直接出路线；拿不到才按地名去后面几个查（朋友直接打地址也一样，先拿去 Google 地图搜）；都找不到就打开搜索让你自己选。「最近一次分享」里看得到每一步。</p>'
      + sw('findGweb', '① Google 地图网页（最准）', '在后台把朋友发的 Google 链接跑一遍，等它给出地点坐标，最多 20 秒')
      + sw('findTt', '② TomTom 按地名查（比较准）', '要填 TomTom 密钥')
      + sw('findFsq', '③ Foursquare 按地名查', '要在上面填 Foursquare 密钥')
      + sw('findOsm', '④ OpenStreetMap 按地名查', '免费，不用密钥')
      + sl('country', '搜索的国家<small>搜地方只显示这个国家的；去别的国家玩的时候换一下</small>', Object.keys(SEARCH_LAND).map(k => [k, SEARCH_LAND[k].n]))
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>中文地名</h3>'
      + '<p class="note" style="margin-top:0">地图资料库里马来西亚的地方几乎只有英文 / 马来文名。用中文搜（或朋友发来中文地名）时，先换成英文名再查，结果显示「中文（英文）」；你选过的会记住，下次一打就有、没网也行。</p>'
      + sw('cnDict', '内置常用地名对照表', '吉隆坡、八打灵、蕉赖、谷中城、双威伟乐城、麦当劳…几百个常用地名和店名')
      + sw('cnAI', '对照表没有的问 Gemini', '用「问车子」那里填的 Gemini 密钥，问这个中文名在地图上叫什么（会把搜索的字传给 Google Gemini）')
      + '<div class="sline"><div class="lb">记住的中文地名<small id="cnN">—</small></div><button class="pbtn dng" id="cnClr">清除</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>测速相机</h3>'
      + sw('camAlert', '测速摄像头提醒', '前方有测速照相时在车速下面提醒（OpenStreetMap、JPJ 名单和自己标记的）')
      + '<div class="sline"><div class="lb">自己标记的测速<small id="myCamN">经过测速照相时，点地图右边的相机按钮标记</small></div><div class="row"><button class="pbtn" id="myCamList">管理</button></div></div>'
      + '<div class="sline"><div class="lb">不再提醒的测速<small id="camHidN">—</small></div><div class="row"><button class="pbtn" id="camHidList">管理</button></div></div>'
      + CamData.settingsHtml()
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>离线路线（西马）</h3>'
      + '<div class="sline"><div class="lb">西马路网<small id="offInfo">—</small></div><div class="row"><button class="pbtn" id="offDl">下载 / 停止</button><button class="pbtn" id="offTest">试算</button><button class="pbtn dng" id="offDel">删除</button></div></div>'
      + '<div class="sline"><div class="lb"><small>没网或路线服务器连不上时，平板自己算路线（开错路也能重新规划）。离线路线没有路名、实时路况和过路费，只有转弯指引。资料来自 OpenStreetMap（BRouter），大约每月更新一次就够</small></div></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>测试和记录</h3>'
      + '<div class="sline"><div class="lb">测试导航<small>在你旁边生成一条模拟路线，车自己开一趟（约 3 分钟），把收费站、测速、警察、更快路线、开错路、隧道、环岛、到达全部跑一遍，最后列出哪些正常、哪些不行。不上网、不用 Waze 次数</small></div><button class="pbtn" id="navTestBtn">开始测试</button></div>'
      + '<div class="sline"><div class="lb">行车记录<small>每次导航自动记下来（念了什么、重新规划、收费站、GPS 断掉、出错），最近 8 趟；有问题就分享给我</small></div><button class="pbtn" id="navLogBtn">查看</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="map"><h3>Waze 警察提醒</h3>'
      + tx('wazeKey', 'OpenWeb Ninja 密钥', '免费方案每月 50 次，用完就停、不会扣钱。导航时才查：开始查 1 次，40 分钟以上的长途开到一半再查 1 次，全程不到 10 分钟不查。路线上有人报警察，约 1 公里前一定念出来。app.openwebninja.com → Waze API → Start for free；密钥在 Account 页面', '')
      + sw('wazeOn', '导航时查 Waze', '关掉就不查、不用次数')
      + '<div class="sline"><div class="lb">次数<small id="wzInfo">—</small></div><button class="pbtn" id="wzTest">测试一次</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="nav"><h3>导航</h3>'
      + tx('shareTo', '分享到达时间给谁', '导航中 ⋯ → 分享到达时间（或说「分享到达时间」）：WhatsApp 小窗口打开、内容写好，你按发送。填 WhatsApp 号码（带国家码，例如 60123456789）；空着就每次自己选人', '60…')
      + sw('showLimit', '显示限速', '车速旁边显示当前路段限速，超速时车速变红。数据来自 TomTom（导航时）或 OpenStreetMap，小路可能没有')
      + '<div class="sline"><div class="lb">我的捷径<small id="scN">' + Shortcuts.label() + '</small></div><div class="row"><button class="pbtn" id="scList">管理</button></div></div>'
      + '<div class="sline"><div class="lb">住宅 / 公司<small>输入地址或在地图上放大头针；导航卡上长按也能改</small></div><div class="row"><button class="pbtn" id="setHome">设置住宅</button><button class="pbtn" id="setWork">设置公司</button><button class="pbtn" id="clrHome">清除住宅</button><button class="pbtn" id="clrWork">清除公司</button></div></div>'
      + '<p class="note">Google 地图的瓦片和导航不能直接放进自己的 app（服务条款不允许）。想用 Google 地图，把它加到「快捷应用」，一点就切过去。</p>'
      + sw('showInc', '地图上显示路况事件', '施工、封路、车道封闭、车祸、淹水…（要 TomTom 密钥）；导航时前方 1 公里和 300 米会提醒，前方封路自动改道')
      + sw('showFuel', '地图上显示油站', '导航时显示整条路线经过的油站；不导航时显示附近 3 公里（没有就 8、15 公里）；点红圈可加为途经点')
      + '</div>'
      + '<div class="cardx card" data-tab="nav"><h3>开车助手</h3>'
      + sl('fatigueH', '疲劳提醒：连续开车多久提醒休息', [['0', '关'], ['1.5', '1.5 小时'], ['2', '2 小时'], ['2.5', '2.5 小时'], ['3', '3 小时'], ['4', '4 小时']])
      + sw('parkEnd', '停车太久自动结束导航', '导航中车子停着不动（50 米内）超过下面的时间，就自动结束导航。等红灯、塞车只要有动就重新算；没有 GPS 信号时不算')
      + sl('parkEndMin', '停多久算太久', [['15', '15 分钟'], ['30', '30 分钟'], ['60', '60 分钟']])
      + sw('morningCard', '早上出门卡', '早上 5–11 点第一次上车：今天天气、会不会下雨、去公司要多久')
      + sw('morningVoice', '早上出门卡要读出来', '')
      + sw('arrivePhoto', '快到目的地时显示街景', '剩 300 米弹出目的地前面那段路的照片（和车头同方向拍的），比较好认路口和门口；要填 Mapillary Token')
      + sl('arrivePhotoM', '街景提前多少米弹出', [['200', '200 米'], ['300', '300 米'], ['500', '500 米']])
      + sw('showHw', '大道上显示前方 R&R / 油站 / 出口', '导航中开在大道上时，地图左下角列出前面几个，写还有多远')
      + sw('showTolls', '地图上显示收费站', '蓝色收费站图标（OpenStreetMap）')
      + '<div class="sline"><div class="lb">我记录的路况<small id="hzN">' + (window.Hazards ? Hazards.label() : '') + '</small></div><div class="row"><button class="pbtn" id="hzList">管理</button></div></div>'
      + sw('parkNotify', '停车后把位置发到手机', '停超过 10 分钟就记下车子位置；开了「手机转发」（ntfy）会自动发到频道「你的频道名-car」，手机 ntfy app 订阅它就收得到')
      + sw('habitSuggest', '常去地点建议', '按你平常的习惯，主页上问「去公司？约 25 分钟」，点「出发」直接导航')
      + '</div>'
      + '<div class="cardx card" data-tab="nav"><h3>出门提醒</h3>'
      + DepRemind.settingsHtml(sw)
      + '</div>'
      + '<div class="cardx card" data-tab="nav"><h3>驾驶</h3>'
      + sw('driveLock', '开车时锁定设置页', '车速超过 15 km/h 时设置页暂时不能改（乘客可以点「我是乘客」解锁 5 分钟）')
      + '</div>'
      + '<div class="cardx card" data-tab="snd"><h3>提示声</h3>'
      + snd('overBeep', '超速提示', '超过限速 5 km/h 时（每 30 秒最多一次）', ['over'])
      + snd('camSound', 'AES / 测速照相', '左：约 500 米前；右：快到了（150 米）', ['cam1', 'cam2'])
      + sw('wifiWarn', '没连 WiFi 时弹出提醒', '开机约 15 秒后还没连上 WiFi 就弹窗，可以直接在车机上选 WiFi、输密码连接。连上后自动消失')
      + '<div class="sline"><div class="lb">试听测速语音<small>念两句：官方确认的、可能有的。声音是平板系统的「文字转语音」，要换声音到系统设置里换</small></div><button class="pbtn" id="camVoiceTest">试听</button></div>'
      + snd('doorBeep', '车门 / 尾箱没关好', '行驶中有门没关时（要接上 ESP32 才知道车门状态）', ['door'])
      + snd('turnChime', '快到路口', '离转弯约 120 米时轻轻一声', ['turn'])
      + snd('arriveChime', '到达目的地', '', ['arrive'])
      + sw('speedVol', '按车速调音量', '开得越快音乐自动大声一点，盖过风噪路噪；慢下来再降回去（不会改你设定的音量）')
      + '<div class="sline"><div class="lb">车速调音量的幅度</div><div class="seg" data-seg="speedVolAmtS"><button data-v="1">小</button><button data-v="2">中</button><button data-v="3">大</button></div></div>'
      + sw('duckMusic', '提示时调低音乐', '提示声和语音播报响的时候，音乐先渐渐变小，播完再渐渐恢复（不会暂停音乐）')
      + '<p class="note">提示声是照特斯拉的风格自己合成的（短、柔和的「叮」），不是特斯拉的原版音效文件。</p>'
      + '</div>'
      + '<div class="cardx card" data-tab="snd"><h3>语音</h3>'
      + snd('voice', '语音播报', '转弯、测速照相、到达时用说的；点 ▶ 听听音色和音量', ['voice'])
      + sw('aiGlow', 'AI 顶部光效', '听你说话、AI 思考、回答的时候，屏幕最顶边有彩色光带（思考时左右摆动）')
      + '<div class="sline"><div class="lb">语音指令<small>点底栏左边的麦克风说话：「导航去 Pavilion」「回家」「附近油站」「下一首」「音量大一点」「打开雨云」「取消导航」</small></div><div class="sndr"><button class="pbtn" id="vcTry">试一下</button></div></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="music"><h3>音乐</h3>'
      + tx('musicPkg', '音乐卡连接的应用', '音乐卡只显示和控制这个应用（填包名），空白时点 ▶ 会打开它播放', YTM_PKG)
      + '<div class="sline"><div class="lb">后台预热<small>本 app 打开时在后台连上音乐 app，第一次点 ▶ 就马上播；真的播不了才会打开它的页面</small></div><span class="badge" id="warmSt">--</span></div>'
      + '<div class="sline"><div class="lb">歌词样式<small>自动 = 主页车子上方大字，切到别的页放顶栏。长按任何歌词也能换；点歌词：停车全屏、开车小窗</small></div><div class="seg" data-seg="lyrMode">'
      + Lyrics.MODES.map(m => '<button data-v="' + m[0] + '">' + m[1].replace('只要', '').replace('只在', '').replace('关掉歌词', '关') + '</button>').join('') + '</div></div>'
      + sw('lyrAuto', '歌词自动对拍（听歌声）', '一边放一边听人声什么时候开始唱，自动把歌词对准；对好了记住这首。要允许「麦克风」权限（只听响度，不录音）。你手动对过拍的歌不会被改')
      + sw('backGuard', '音乐 app 一全屏就自动返回', 'YT Music 变成全屏时马上替你按「返回」（嵌在左边时不动它）。同一个无障碍服务也负责打开 Maps、Waze 时自动进入平板分屏。要在系统「无障碍」里打开「Bezza Dash 防全屏」')
      + '<div class="sline"><div class="lb">无障碍服务「Bezza Dash 防全屏」<small id="bgState">—</small></div><div class="row"><button class="pbtn" id="bgGo">去打开</button><button class="pbtn" id="bgInfo">打不开？</button></div></div>'
      + '<div class="sline"><div class="lb">我的歌单<small>加几个 YT Music 歌单链接（歌单页面「分享」→ 复制链接）。语音说「播放 歌单名」「放我的歌单 xx」「play playlist xx」就直接放；没有这个名字才会当歌名去搜</small></div></div><div id="plEdit"></div><div class="row"><button class="pbtn" id="plAdd">添加歌单</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="msg"><h3>聊天消息卡片</h3>'
      + ChatMsg.settingsHtml(sw, tx)
      + '</div>'
      + '<div class="cardx card" data-tab="msg"><h3>朋友发地点（WhatsApp / 微信）</h3>'
      + sw('chatPlaces', '朋友在 WhatsApp / 微信发地点就弹出路线', '朋友在 Google 地图或 Waze 按「分享」→ WhatsApp / 微信 → 选你。平板要登录同一个 WhatsApp（关联设备）或微信，并给本 app「通知使用权」。只看这两个 app 里带地图链接、坐标或📍位置的消息，不存、不上传')
      + '<div class="sline"><div class="lb">检查<small id="chatDbg" style="white-space:pre-line">—</small></div><button class="pbtn" id="chatDbgBtn">刷新</button></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="msg"><h3>手机分享到平板（ntfy，后备）</h3>'
      + sw('relayOn', '接收手机发来的地点', '手机 Google 地图「分享」→ ntfy → 下面这个频道，平板就会显示路线')
      + '<div class="sline"><div class="lb">频道名<small>相当于密码，只告诉自己的手机</small></div><div class="row" style="flex-wrap:nowrap"><input type="text" data-in="relayTopic" spellcheck="false" autocomplete="off"><button class="pbtn" id="relayNew">换一个</button></div></div>'
      + tx('relayServer', '服务器', '默认 ntfy.sh；自己架了 ntfy 就填自己的地址', 'https://ntfy.sh')
      + '<div class="sline"><div class="lb">状态</div><span class="badge" id="relayState">--</span></div>'
      + '<p class="note">手机设置一次：① 装 ntfy（Play 商店）② 打开 ntfy 点「+」，频道名填上面这串，服务器用默认 → 订阅 ③ 以后在 Google 地图点地点 → 分享 → ntfy → 选这个频道 → 发送。</p>'
      + '</div>'
      + '<div class="cardx card" data-tab="apps"><h3>快捷应用</h3><small style="display:block;font-size:1.3vh;color:var(--dim);margin:-.4vh 0 1vh">每个 app 后面的按钮切换打开方式：嵌入（在 app 里面）→ 分屏（平板自带分屏，两边并排）→ 全屏</small><div id="appEdit"></div>'
      + sw('navSplit', '用 Waze / Google 地图导航时也分屏', '路线卡的「Waze」「Google」按钮：开在平板自带分屏的另一边，本 app 不会被盖住')
      + '<div class="row"><button class="pbtn" id="appAdd">添加空白</button></div>'
      + '<div class="chips" id="appPresets"></div>'
      + '<p class="note">「嵌入」打开的应用会出现在左边（需要该应用允许被嵌入，你改过的 YT Music / CoMaps 才行）。CoMaps 的包名 app.comaps 是按官方版填的，改过的 APK 如果不同请改掉。包名要和手机上安装的版本一致。不确定时：在手机上长按应用图标 → 应用信息，或在 Play 商店网址里看 id= 后面那串。</p>'
      + '</div>'
      + '<div class="cardx card" data-tab="apps"><h3>嵌入应用（左右分屏）</h3>'
      + '<div class="sline"><div class="lb">系统支持<small>快捷应用里打开「嵌入」的应用会盖在地图上（系统支持时），不支持就左右分屏</small></div><span class="badge" id="embedSup"></span></div>'
      + sl('embedShare', '左侧应用宽度', [['40', '40%'], ['50', '50%'], ['60', '60%']])
      + '</div>'
      + '<div class="cardx card" data-tab="car"><h3>OBD 引擎资料（蓝牙插头）</h3>'
      + '<div class="sgh">① 连接</div>'
      + sw('obdOn', '使用 OBD 蓝牙插头', '插在司机座仪表台下方的 OBD 口（例如 Vgate iCar 2 蓝牙版）。经典蓝牙的插头要先在平板蓝牙设置里配对，密码 1234 或 0000')
      + '<div class="sline"><div class="lb">插头<small id="obdDev">还没选</small></div><div class="row"><button class="pbtn" id="obdPick">选择插头</button><button class="pbtn" id="obdBt">蓝牙设置</button></div></div>'
      + '<div class="sline"><div class="lb">状态<small id="obdWhy"></small></div><span class="badge" id="obdState">--</span></div>'
      + '<div class="obdlive" id="obdLive"></div>'
      + '<div class="sgh">② 用在哪里</div>'
      + sw('obdSpeed', '车速用 OBD 的', '比 GPS 准，隧道和高楼旁边也有')
      + sw('obdShowCar', '车辆页显示引擎资料', '转速、水温、油耗、引擎负荷')
      + sw('ecoLight', '显示 ECO 灯', '首页限速牌下面的 ECO 灯是按车速和转速模拟的，不是读车上真实的灯：15–110 km/h 亮，转速超过下面的上限就灭；没接 OBD 只看车速')
      + nm('ecoRpm', 'ECO 灯转速上限（rpm）', '模拟用：转速高过这个就当 ECO 灯灭，照你车上仪表 ECO 灯实际熄灭的转速改（默认 3000）', 100)
      + sw('obdPedal', '用油门踏板算「大力踩油门」', '车子给了踏板读数就用它（比油门开度更准）：踩得深又踩得快才算一次，行程记录里也会画踏板曲线。读数 D / E 上面的实时数据里看，自己会学「松脚 = 0、踩到底 = 100」')
      + '<div class="sline"><div class="lb">重新学踏板<small>踏板读数怪怪的（一直 0 或一直 100）时按一下，然后松脚一次、再踩到底一次</small></div><button class="pbtn" id="obdPedReset">重新学</button></div>'
      + '<div class="sgh">③ 警告（只提醒，不会替你做什么）</div>'
      + sw('obdWarnHot', '水温过高警告', '超过下面的温度就大字 + 语音提醒，要马上靠边熄火')
      + sl('obdHotC', '水温警告线', [['100', '100°C'], ['105', '105°C（建议）'], ['110', '110°C']])
      + sw('obdWarnCharge', '电压 / 充电异常警告', '熄火、发动那一下、引擎开着分开判断，持续一段时间才算，也会记住你车子平常的电压。数字在「仪表」页长按电压卡片改')
      + sw('obdWarnTrim', '长期燃油修正提醒', '热车后平均超过 +10% 或低于 −10%（持续几分钟）就提醒：电脑一直在多喷 / 少喷油，可能进气漏气、喷油嘴脏、空气流量计脏。每小时最多弹一次')
      + sw('obdWarnCat', '催化器过热提醒', '催化器温度太高就提醒（要车子有给这个数据）。常常超过多半是点火或喷油有问题')
      + sl('obdCatC', '催化器提醒温度', [['850', '850°C'], ['900', '900°C（建议）'], ['950', '950°C']])
      + '<div class="sgh">④ 油耗（OBD 相关）</div>'
      + sw('fuelAuto', '油耗用 OBD 自动算', '接了 OBD 插头：按引擎实际用的油，算最近约 300 公里的平均，自动更新下面的油耗（开满 30 公里后才开始更新）')
      + '<div class="sline"><div class="lb">OBD 算出来的平均油耗<small id="fuelAvgInfo">—</small></div></div>'
      + sw('fuelIdle', '按 OBD 实际耗油扣油', '接了 OBD、引擎开着时，按进气量算出的实际耗油扣（塞车、怠速、开冷气都算进去）；加满油时自动校正。关掉或没接 OBD 就按公里 × 油耗扣')
      + nm('idleLph', '怠速每小时烧多少升', 'OBD 没读到实际油耗时用这个数；Bezza 1.3 大约 0.6–1，开冷气偏高。默认 0.8', 0.1)
      + '<div class="sgh">⑤ 故障码和体检</div>'
      + '<div class="sline"><div class="lb">故障码<small id="obdDtc">按「读取」看引擎故障灯为什么亮</small></div><div class="row"><button class="pbtn" id="obdRead">读取</button><button class="pbtn" id="obdClear">清除</button></div></div>'
      + '<div class="sline"><div class="lb">清除故障码之后<small id="obdSince">接上 OBD、引擎开着才看得到（跑了多少公里、热车几次）。刚清过码、公里数很少，就是故障灯可能刚被清掉</small></div></div>'
      + '<div class="sline"><div class="lb">OBD 体检<small id="obdScanInfo">把车子肯回答的数据全问一遍，生成一份报告（只读，不改车子）。车子要发动着；约半分钟到一分钟，这期间转速表等会暂停</small></div><div class="row"><button class="pbtn" id="obdScan">开始体检</button><button class="pbtn" id="obdScanLast">上次报告</button></div></div>'
      + '<p class="note">油量和排挡（P/R/N/D）不是每台车都会给，接上后上面灰色的就是你的车没提供。电压是插头自己量的（没熄火 13.5–14.5 V 正常）。</p>'
      + '</div>'
      + '<div class="cardx card" data-tab="car"><h3>后台记录行程</h3>'
      + sw('keepBg', '被别的 app 盖住也继续记录', '开 Grab 全屏、锁屏时，行程、里程、油耗照样记，不会断。通知栏会常驻一条「正在后台记录行程」，平板也不会打盹（接着车上电源才建议开）。关掉的话，退到后台就暂停')
      + '</div>'
      + '<div class="cardx card" data-tab="car"><h3>顶栏</h3>'
      + sw('tbAutoNext', '导航时自动显示下一步', '长按顶栏任意一块可以换成别的内容。默认关闭，你选什么就显示什么。打开后，导航中如果顶栏上没有「下一步」，中间右边那块会自动换成下一步指示')
      + '<div class="sline"><div class="lb">顶栏布局<small>恢复成：天气 · 时间 | 续航 · 登录 · 路牌 | 平板温度 · 电量</small></div><button class="pbtn" id="tbReset">恢复默认</button></div></div>'
      + '<div class="cardx card" data-tab="car"><h3>上车蓝牙（自动判断上下车）</h3>'
      + sw('carBtOn', '用蓝牙判断上下车', '选一个每次上车都会连上的蓝牙（车上音响）。连着 = 在车上；断开 3 秒 = 下车：自动结束行程和导航，并记下停车位置。没连着的时候不记行程。app 关着也有效')
      + sw('carBtPlay', '蓝牙连上自动播放音乐', '车机一开机、蓝牙一连上，就自动按播放（手点常常点不到）。播过之后你自己按暂停就不会再动')
      + '<div class="sline"><div class="lb">蓝牙设备<small id="cbDev">还没选</small></div><div class="row"><button class="pbtn" id="cbPick">选择</button><button class="pbtn" id="cbClr">清除</button></div></div>'
      + '<div class="sline"><div class="lb">现在<small id="cbWhy"></small></div><span class="badge" id="cbState">--</span></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="car"><h3>胎压传感器（蓝牙）</h3>'
      + sw('tpmsOn', '接收蓝牙胎压传感器', '气嘴帽式蓝牙传感器（配 TPMSII / SYTPMS app 那种），不用配对，平板直接收。显示在音乐卡第 3 页')
      + sl('tireLow', '胎压低于多少提醒', [['28', '28 psi'], ['30', '30 psi（建议）'], ['32', '32 psi']])
      + '<div class="sline"><div class="lb">传感器<small>收到的会列在下面；按「左前 / 右前 / 左后 / 右后」指定是哪个轮子</small></div><span class="badge" id="tpmsState">--</span></div>'
      + '<div id="tpmsList"></div>'
      + '<div class="sline"><div class="lb">侦测工具<small>收不到你的传感器时打开，靠近轮胎、把下面的原始讯号截图给我</small></div><button class="pbtn" id="tpmsDiag">开始侦测</button></div>'
      + '<div class="rawlog" id="tpmsRaw"></div>'
      + '<p class="note">你的标准胎压是 36 psi（前后一样）。传感器停着时大约每几分钟才送一次，车子开起来就会常常送。打气前要先把传感器拧下来。</p>'
      + '</div>'
      + '<div class="cardx card" data-tab="car"><h3>ESP32 连接</h3>'
      + tx('wsUrl', 'WebSocket 地址', '格式 ws://地址/ws', 'ws://192.168.4.1/ws')
      + tx('token', '配对密钥', '连上后先发送 {"auth":"密钥"}，ESP32 校验通过才接受指令；留空则不发送')
      + sw('demo', '演示模式', '用假数据预览全部界面，不连接 ESP32')
      + '</div>'
      + '<div class="cardx card" data-tab="car"><h3>摄像头</h3>'
      + tx('camUrl', 'MJPEG 视频流地址', '例如 ESP32-CAM：http://192.168.4.2:81/stream', 'http://…/stream')
      + sw('camAuto', '挂 R 挡自动打开', '需要 ESP32 发送挡位')
      + '</div>'
      + '<div class="cardx card" data-tab="car"><h3>警告阈值</h3>'
      + nm('warnVolt', '车电池电压低于（V）', '建议 11.8', 0.1)
      + nm('warnTemp', '车内温度高于（°C）', '建议 45', 1)
      + '</div>'
      + '<div class="cardx card" data-tab="log"><h3>保养和路税</h3>'
      + sw('svcRemind', '保养提醒', '机油、路税、保险快到期或过期时，开机或开始行程时提醒一次（每样每天最多一次）')
      + '<div class="sline"><div class="lb">现在状况<small id="svcState">—</small></div><div class="row"><button class="pbtn" id="svcOil">刚换了机油</button></div></div>'
      + nm('oilEveryKm', '每多少公里换机油', 'Bezza 一般 10000（半合成 5000）', 500)
      + nm('oilEveryMon', '或每几个月换', '一般 6', 1)
      + '<div class="sline"><div class="lb">上次换机油日期<small>第一次用：填上次换的日期，和下面「换机油后已开」</small></div><input type="date" data-in="oilDate"></div>'
      + nm('oilSince', '换机油后已开（公里）', '看仪表板或上次的贴纸算一下；以后 app 会自己累计', 100)
      + '<div class="sline"><div class="lb">路税到期日<small>到期前 30 天开始提醒</small></div><input type="date" data-in="roadTax"></div>'
      + '<div class="sline"><div class="lb">保险到期日</div><input type="date" data-in="insurance"></div>'
      + '<div class="sline"><div class="lb">驾照到期日<small>只记录，和手机同步</small></div><input type="date" data-in="license"></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="log"><h3>油耗和油钱</h3>'
      + '<div class="sline"><div class="lb">油价<small id="fpState">—</small></div><div class="seg" data-seg="fuelType"><button data-v="ron95">RON95</button><button data-v="ron97">RON97</button><button data-v="diesel">柴油</button></div></div>'
      + nm('fuelPrice', '自己的油价（RM / 升）', '填 0 = 用官方价；有补贴（例如 BUDI95）就填你付的价钱', 0.01)
      + nm('fuelCons', '油耗（升 / 100 公里）', '仪表板 AVG 是 km/L 的话：100 ÷ 那个数字 = 这里的数字；开了「自动算」会自己更新', 0.1)
      + '<p class="note">油耗相关的 OBD 设置（自动算油耗、停着扣油）已经放到「车辆连接 → OBD」里了。</p>'
      + nm('tankL', '油箱多少升', 'Bezza 36', 1)
      + '<div class="sline"><div class="lb">对准仪表板（现在还能跑多少公里）<small id="fillState">看仪表板上的 RANGE，填进来按「对准」</small></div><div class="row"><input type="number" id="fsRange" inputmode="numeric" min="0" max="1000" step="1" placeholder="公里" style="width:14vh"><button class="pbtn" id="fsSet">对准</button></div></div>'
      + '<div class="sline"><div class="lb">学到的比例<small id="fsRatio">每次对准后，车机自己学仪表板续航减少的速度</small></div><div class="row"><button class="pbtn" id="fsRatioClr">清除</button></div></div>'
      + nm('fuelWarn1', '第一次提醒（续航剩多少公里）', '续航低于这个数，响一次提醒；默认 100', 1)
      + nm('fuelWarn2', '第二次提醒（续航剩多少公里）', '再低到这个数，再提醒一次；默认 50', 1)
      + '<div class="sline"><div class="lb">加满油了<small>加满时点一下，续航从满箱重新算</small></div><div class="row"><button class="pbtn" id="svcFill">刚加满油</button></div></div>'
      + '</div>'
      + '<div class="cardx card" data-tab="log"><h3>问车子（AI + 小百科）</h3>'
      + '<div class="sline"><div class="lb">车子小百科<small>从车主手册整理：保险丝、警告灯、保养、胎压、机油…不用网络。语音说「请问 冷气不冷怎么办」也会来这里找</small></div><div class="row"><button class="pbtn" id="kbOpen">打开</button></div></div>'
      + sw('voiceFollow', 'AI 答完继续听', 'AI 回答完自动再听几秒，可以直接追问；放歌、导航这些指令之后不会；正在放歌时也不会')
      + tx('geminiKey', 'Google Gemini 免费密钥', '填了就用 AI 回答（参考你的车主手册），没网或额度用完自动改用小百科。到 aistudio.google.com 用 Google 账号免费申请', 'AIza…')
      + tx('groqKey', 'Groq 密钥（备用 AI）', 'Gemini 额度用完、太忙或出错时自动改问 Groq，你不会感觉到切换。console.groq.com → API Keys → Create', 'gsk_…')
      + tx('ghKey', 'GitHub token（备用 AI，免费）', 'Gemini 3 秒还没开始回答、额度用完或出错时，自动改问 GitHub 的 AI，你不会感觉到切换。不用绑卡；每天有次数上限，用完当天就不用。github.com/settings/personal-access-tokens/new → Account permissions → Models 选 Read-only', 'github_pat_…')
      + '</div>'
      + '<div class="cardx card" data-tab="sys"><h3>软件更新</h3>'
      + '<div class="sline"><div class="lb">软件更新<small id="updInfo">--</small></div><div class="row"><button class="pbtn" id="updCheck">检查更新</button></div></div>'
      + '<p class="note">新版本会在顶栏出现「有新版本」。车在动时不会安装。</p>'
      + '</div>'
      + '<div class="cardx card" data-tab="sys"><h3>备份和还原</h3>'
      + Backup.settingsHtml()
      + '</div>'
      + '<div class="cardx card" data-tab="sys"><h3>错误记录</h3>'
      + ErrLogUI.settingsHtml()
      + '</div>'
      + '<div class="cardx card" data-tab="sys"><h3>卡顿记录</h3>' + JankLog.settingsHtml() + '</div>'
      + '<div class="cardx card" data-tab="sys"><h3>关于</h3>'
      + '<div class="sline"><div class="lb">版本</div><span class="badge">Bezza Dash ' + VERSION + '</span></div>'
      + '<div class="sline"><div class="lb">APK 桥接</div><span class="badge" id="aboutBridge"></span></div>'
      + '<div class="sline"><div class="lb">读取正在播放<small>让音乐条显示歌名，也用来接收 WhatsApp / 微信 里朋友发的地点。需要在系统里给本应用「通知使用权」；其它通知不看</small></div><div class="row"><span class="badge" id="aboutNotif"></span><button class="pbtn" id="notifBtn">去授权</button></div></div>'
      + '<div class="row" style="margin-top:1vh"><button class="pbtn" id="replayBoot">重播开机动画</button><button class="pbtn dng" id="resetCfg">恢复默认设置</button></div>'
      + '<p class="note">地图数据 © OpenStreetMap 贡献者（ODbL）；3D 地图 OpenFreeMap、MapLibre GL（BSD）；搜索 Nominatim / Photon（komoot）；路线 OSRM；附近地点 Overpass（OpenStreetMap）；天气 Open-Meteo.com（CC BY 4.0）；路况和路况路线 TomTom（需自己的密钥）；手机转发 ntfy.sh。</p>'

      + '</div>'
      + '</div>';
    const SW = ['#c9ced6', '#e5e7eb', '#8b95a5', '#d6483f', '#2f6fd6', '#1f2933'];
    $('appPresets').innerHTML = APP_PRESETS.map((a, i) => '<button class="chip" data-preset="' + i + '">+ ' + esc(a.name) + '</button>').join('');

    this.fold();
    this.tab(store.get('stab', 'fav'));
    $('sSearch').addEventListener('input', e => this.search(e.target.value));
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const id = b.id;
      if (id === 'bootPrev') BootFx.preview(CFG.bootStyle);
      else if (id === 'heatClr') { Heat.log = []; store.set('heatLog', []); Heat.paint(); }
      else if (id === 'tcClear') { if (confirm('清除离线地图？之后要重新上网下载。')) { const br = BRIDGE(); try { br && br.tileCacheClear && br.tileCacheClear(); } catch (_) {} setTimeout(() => OfflineTiles.paint(), 800); toast('已清除离线地图'); } }
      else if (id === 'camDataUpd') CamData.update(true);
      else if (id === 'camVoiceTest') { chime('cam1'); setTimeout(() => { sayNow('前方500米有测速，限速110'); sayAdd('前方可能有测速，800米'); }, 700); }
      else if (id === 'cnClr') { if (confirm('清除记住的中文地名？')) { CnName.learnt = {}; CnName.aiCache = {}; store.set('cnLearn', {}); store.set('cnAI', {}); this.refresh(); } }
      else if (id === 'depAdd') { DepRemind.list().push({ time: '08:00', days: 'work', to: 'work' }); saveCfg(); DepRemind.paint(); if (!CFG.work) toast('还没设公司地址：在「导航」卡片设置住宅 / 公司', 3500); }
      else if (b.dataset.depdel != null) { DepRemind.list().splice(+b.dataset.depdel, 1); saveCfg(); DepRemind.paint(); }
      else if (id === 'bakSave') Backup.save();
      else if (id === 'bakLoad') Backup.load();
      else if (id === 'errRef') ErrLogUI.paint();
      else if (id === 'errClr') ErrLogUI.clear();
      else if (id === 'jankRef') JankLog.paint();
      else if (id === 'jankCopy') JankLog.copy();
      else if (id === 'jankClr') { JankLog.clear(); JankLog.paint(); }
    });
    el.addEventListener('change', e => {
      const d = e.target.closest('[data-dep]'); if (!d) return;
      const [i, f] = d.dataset.dep.split('.'), r = DepRemind.list()[+i]; if (!r) return;
      r[f] = d.value; saveCfg();
    });
    el.addEventListener('click', e => {
      const st = e.target.closest('[data-stab]'); if (st) { this.tab(st.dataset.stab); return; }
      const lb = e.target.closest('.lb.cut, .lb.open'); if (lb && !e.target.closest('button,input,select,a')) { lb.classList.toggle('open'); lb.classList.toggle('cut', !lb.classList.contains('open')); return; }
      const sg = e.target.closest('.seg [data-v]'); if (sg) { const k = sg.parentNode.dataset.seg; if (CFG[k] === sg.dataset.v) return; CFG[k] = sg.dataset.v; saveCfg(); this.apply(k); this.refresh(); return; }
      const t = e.target.closest('[data-tog]'); if (t) { const k = t.dataset.tog; CFG[k] = !CFG[k]; saveCfg(); this.apply(k); this.refresh(); return; }
      const p = e.target.closest('[data-preset]'); if (p) { CFG.apps.push(Object.assign({}, APP_PRESETS[+p.dataset.preset])); saveCfg(); renderApps(); this.refresh(); return; }
      const d = e.target.closest('[data-appdel]'); if (d) { CFG.apps.splice(+d.dataset.appdel, 1); saveCfg(); renderApps(); this.refresh(); return; }
      const em = e.target.closest('[data-appemb]'); if (em) {
        const a = CFG.apps[+em.dataset.appemb], fixed = EMBED_DEFAULT_PKGS.includes(a.pkg) || a.pkg === (CFG.musicPkg || YTM_PKG);
        if (fixed) { toast(a.name + ' 一直嵌在 app 里打开'); return; }
        const cur = a.embed ? 'embed' : (a.open || 'split'), nx = { embed: 'split', split: 'full', full: 'embed' }[cur];
        a.embed = nx === 'embed'; a.open = nx === 'embed' ? 'split' : nx; saveCfg(); this.refresh();
        toast(a.name + { embed: ' 嵌在 app 里打开（有的 app 不支持，会变全屏）', split: ' 用平板自带分屏打开', full: ' 全屏打开' }[nx], 2500); return;
      }
      const u = e.target.closest('[data-appup]'); if (u) { const i = +u.dataset.appup; if (i > 0) { const a = CFG.apps; [a[i - 1], a[i]] = [a[i], a[i - 1]]; saveCfg(); renderApps(); this.refresh(); } return; }
    });
    el.addEventListener('input', e => {
      const si = e.target.closest && e.target.closest('[data-in]'); if (si && SaveBar.staged(si)) SaveBar.mark(si);
      if (e.target.dataset && e.target.dataset.in === 'bootBrandCustom') { CFG.bootBrandCustom = e.target.value; BootFx.applyBrand(); }
      if (e.target.dataset && e.target.dataset.in === 'spdScale') { CFG.spdScale = +e.target.value; applySpdScale(); }
      if (e.target.dataset && e.target.dataset.in === 'dimLevel') { CFG.dimLevel = +e.target.value; $('dimLevelV').textContent = CFG.dimLevel + '%'; Dim.apply(true); }
      if (e.target.dataset && e.target.dataset.in === 'manualBright') { CFG.manualBright = +e.target.value; Dim.apply(true); }
      if (e.target.dataset && e.target.dataset.in === 'brightBias') { CFG.brightBias = +e.target.value; $('brightBiasV').textContent = (CFG.brightBias > 0 ? '+' : '') + CFG.brightBias; Dim.apply(true); }
    });   // 拖滑块时即时看到效果
    el.addEventListener('change', e => {
      const i = e.target.closest('[data-in]'); if (i) {
        if (SaveBar.staged(i)) { SaveBar.mark(i); return; }
        this.commit(i); return;
      }
      const a = e.target.closest('[data-appf]'); if (a) { const [idx, f] = a.dataset.appf.split('.'); CFG.apps[+idx][f] = a.value.trim(); saveCfg(); renderApps(); }
    });
    $('appAdd').addEventListener('click', () => { CFG.apps.push({ name: '新应用', pkg: 'com.example.app', color: '#6b7280' }); saveCfg(); renderApps(); this.refresh(); });
    if (window.PlayList) PlayList.bind();
    $('setHome').addEventListener('click', () => PlacePick.start('home'));
    $('setWork').addEventListener('click', () => PlacePick.start('work'));
    $('clrHome').addEventListener('click', () => { CFG.home = null; saveCfg(); updatePlaces(); toast('已清除住宅'); });
    $('clrWork').addEventListener('click', () => { CFG.work = null; saveCfg(); updatePlaces(); toast('已清除公司'); });
    $('replayBoot').addEventListener('click', () => { store.set('replayBoot', 1); location.reload(); });
    $('resetCfg').addEventListener('click', () => { if (confirm('恢复默认设置？行程记录会保留。')) { try { localStorage.removeItem('bezzaDash.v4.settings'); } catch (e) {} location.reload(); } });
    $('gpsCheck').addEventListener('click', () => this.checkGps());
    el.addEventListener('click', e => { const b = e.target.closest('[data-kchk]'); if (b) KeyCheck.run(b.dataset.kchk, el); });
    $('srchDiag').addEventListener('click', () => Nav.diagSearch(String($('q').value || '').trim() || 'Mama Love'));
    $('relayNew').addEventListener('click', () => { if (!confirm('换一个新频道名？手机上也要改成新的。')) return; CFG.relayTopic = newRelayTopic(); saveCfg(); this.refresh(); Relay.connect(); });
    $('chatDbgBtn').addEventListener('click', () => this.chatDbg());
    $('lastShareBtn').addEventListener('click', () => {
      const x = store.get('lastShare', null); if (!x) { toast('还没有收到过分享的链接'); return; }
      Ask.show('最近一次分享（' + new Date(x.at).toLocaleString() + '）', '文字：' + x.text + '\n\n链接：\n' + x.urls.join('\n') + '\n\n结果：' + (x.ll ? x.ll.map(v => (+v).toFixed(5)).join(', ') : '没有坐标，按「' + (x.query || x.name) + '」查') + (x.body ? '\n网页 ' + x.body + ' 字' : '') + (x.snip ? '\n\n' + x.snip : ''), [{ t: '知道了', pri: true }]);
      if (x.steps && x.steps.length) $('askS').textContent += '\n\n步骤：\n' + x.steps.join('\n');
      $('askS').style.whiteSpace = 'pre-line'; $('askS').style.wordBreak = 'break-all';
    });
    $('hidList').addEventListener('click', () => {
      if (!Hidden.list.length) { toast('还没有隐藏任何地方'); return; }
      const L = Hidden.list.slice(-8).reverse();
      Ask.show('隐藏的地方', '按一下就还原（显示最近 8 个）', L.map(h => ({ t: h.name, sub: (SRC_LBL[h.src] || h.src) + ' · 按一下还原', run: () => { Hidden.restore(h.k); toast('已还原「' + h.name + '」'); this.refresh(); } })).concat([{ t: '关闭' }]));
    });
    $('cbPick').addEventListener('click', () => CarBt.pick());
    $('cbClr').addEventListener('click', () => CarBt.clear());
    $('tbReset').addEventListener('click', () => { store.set('topbar', {}); location.reload(); });
    $('obdPick').addEventListener('click', () => Obd.pick());
    $('obdBt').addEventListener('click', () => { const b = BRIDGE(); if (b && b.btSettings) b.btSettings(); else toast('只有安装 APK 后才能用'); });
    $('obdRead').addEventListener('click', () => Obd.job('dtc'));
    $('obdScan').addEventListener('click', () => Obd.scan());
    $('obdPedReset').addEventListener('click', () => Obd.pedReset());
    $('obdScanLast').addEventListener('click', () => Obd.scanLast());
    $('obdClear').addEventListener('click', () => { if (confirm('清除故障码会把引擎故障灯关掉，但问题没修好的话还会再亮。确定清除？')) Obd.job('clear'); });
    $('tpmsDiag').addEventListener('click', () => Tpms.toggleDiag());
    $('tpmsList').addEventListener('click', e => { const b = e.target.closest('[data-tw]'); if (b) Tpms.assign(b.dataset.id, b.dataset.tw); });
    $('notifBtn').addEventListener('click', () => { const b = BRIDGE(); if (b && b.openNotificationAccess) b.openNotificationAccess(); else toast('只有安装 APK 后才需要这一步'); });
  },
  commit(i) {
    const k = i.dataset.in; let v = i.value;
    if (i.type === 'number' || i.type === 'range' || k === 'embedShare') { v = parseFloat(v); if (!isFinite(v)) return false; }
    CFG[k] = v; saveCfg(); this.apply(k); return true;
  },
  apply(k) {
    if (k === 'lyrMode' || k === 'lyrAuto') { if (k === 'lyrAuto' && CFG.lyrAuto) { LyrSync.st = ''; LyrSync.done = {}; } Lyrics.paint(true); LyrSync.tick(); }
    else if (k === 'demo') { applyMode(); }
    else if (k === 'wsUrl' || k === 'token') { if (!CFG.demo) applyMode(); }
    else if (['theme', 'dayStart', 'nightStart'].includes(k)) Theme.apply();
    else if (k === 'tomtomKey') {
      let v = String(CFG.tomtomKey || '').trim();
      const m = v.match(/[?&]key=([A-Za-z0-9_-]{10,})/);                // 贴了整条网址：自动取出 key= 后面那段
      if (m) { v = m[1]; toast('已从网址里取出密钥', 2200); }
      else if (/YOUR-API-KEY/i.test(v)) { v = ''; toast('这是示范网址，里面没有你的密钥。到 TomTom 后台 Keys 页面复制', 3600); }
      CFG.tomtomKey = v.replace(/\s+/g, ''); CFG.keysAt = Date.now(); saveCfg(); if (window.Phone && Phone.sync) Phone.sync();
      const inp = document.querySelector('[data-in="tomtomKey"]'); if (inp && inp.value !== CFG.tomtomKey) inp.value = CFG.tomtomKey; if (CFG.tomtomKey && CFG.traffic == null) CFG.traffic = true; applyTraffic(); }
    else if (k === 'spdScale') applySpdScale();
    else if (k === 'dimLevel' || k === 'nightDim' || k === 'brightMode' || k === 'brightBias' || k === 'manualBright') Dim.apply(true);
    else if (k === 'showFuel') FuelMap.refresh(true);
    else if (k === 'showTolls') { Tolls.lastQ = 0; Tolls.at = null; Tolls.paint(); Tolls.refresh(); }
    else if (k === 'arrivePhotoM') { CFG.arrivePhotoM = +CFG.arrivePhotoM || 300; saveCfg(); }
    else if (k === 'oilSince') { CFG.oilGps = Math.round(Drives.odo - (+CFG.oilSince || 0) * 1000); { const T = window.Odo ? Odo.total() : null; CFG.oilOdoKm = T == null ? null : Math.round((T - (+CFG.oilSince || 0)) * 10) / 10; } if (!CFG.oilDate) CFG.oilDate = Drives.dayKey(Date.now()); CFG.oilSince = null; saveCfg(); this.refresh(); }
    else if (k === 'speedVolAmtS') { CFG.speedVolAmt = +CFG.speedVolAmtS || 2; saveCfg(); }
    else if (k === 'fuelType' || k === 'fuelPrice' || k === 'fuelCons') { if (k === 'fuelPrice' && !(CFG.fuelPrice > 0)) { CFG.fuelPrice = null; saveCfg(); } this.refresh(); }
    else if (k === 'clock12') { tick(); if (Nav.state === 'active') Nav.update(); if (WxPop.isOpen()) WxPop.render(); }
    else if (k === 'voice') NavSnd.set(CFG.voice ? 'voice' : (NavSnd.mode() === 'mute' ? 'mute' : 'chime'), true);
    else if (k === 'showInc') Incidents.refresh(true);
    else if (k === 'duckMusic') { const b = BRIDGE(); if (b && b.setDuckMusic) try { b.setDuckMusic(CFG.duckMusic !== false); } catch (e) {} }
    else if (k === 'showFps') $('fpsM').style.display = CFG.showFps ? '' : 'none';
    else if (k === 'mapEngine') { toast('正在切换地图…'); setTimeout(() => location.reload(), 500); }
    else if (k === 'mapProvider' || k === 'customTiles') MapView.redraw();
    else if (k === 'bootStyle') BootFx.preview(CFG.bootStyle);
    else if (['heatSave', 'heatRes', 'heatMapLite', 'heatAt', 'heatAtC', 'heatBack', 'heatBackC', 'heatThermal'].includes(k)) { if (Heat.on) { if (CFG.heatSave === false) Heat.exit(); else { Heat.res(true); Heat.lite(true); } } if (Battery.temp != null) Heat.onTemp(Battery.temp); }
    else if (k === 'tileCache' || k === 'tileCacheMb') OfflineTiles.sync();
    else if (k === 'jankLog') { saveCfg(); JankLog.start(); JankLog.paint(); }
    else if (k === 'keepBg') { const b = BRIDGE(); if (b && b.keepBgSet) try { b.keepBgSet(CFG.keepBg !== false); } catch (e) {} }
    else if (k === 'msgCards') ChatMsg.sync();
    else if (k === 'mapBase') { if (CFG.mapBase === 'tomtom' && !CFG.tomtomKey) { toast('要先在上面填 TomTom 密钥', 3000); CFG.mapBase = 'ofm'; } saveCfg();
      if (CFG.mapBase === 'tomtom' && window.TTUse && !TTUse.tilesOk()) toast('TomTom 地图图块今天快用完了，先用 OpenFreeMap，明天自动换成 TomTom', 5000);
      if (MapView.setBase) MapView.setBase(window.TTUse ? TTUse.base() : CFG.mapBase); }
    else if (k === 'poiDense' || k === 'poiDrive') { saveCfg(); if (MapView.setPoiMode) MapView.setPoiMode({ dense: CFG.poiDense, drive: CFG.poiDrive !== false && (currentSpeed().v || 0) > 20 }); }
    else if (k === 'headingUp') MapView.setHeadingUp(CFG.headingUp);
    else if (k === 'keepAwake') applyKeepAwake();
    else if (k === 'relayOn' || k === 'relayServer' || k === 'relayTopic') { if (k === 'relayTopic') CFG.relayTopic = String(CFG.relayTopic || '').trim().replace(/[^-_A-Za-z0-9]/g, '') || newRelayTopic(); saveCfg(); Relay.connect(); }
    else if (k === 'navSplit' || k === 'chatPlaces') syncMusicPkg();
    else if (k === 'obdOn') { saveCfg(); Obd.start(); if (CFG.obdOn && !CFG.obdAddr) setTimeout(() => Obd.pick(), 300); }
    else if (k === 'obdShowCar' || k === 'obdHotC') { saveCfg(); Obd.paint(); }
    else if (k === 'tpmsOn') { saveCfg(); Tpms.start(); Tires.render(); }
    else if (k === 'country') { CFG.countryAt = Date.now(); saveCfg(); if (window.Phone && Phone.sync) Phone.sync(); }
    else if (k === 'googleKey' || k === 'fsqKey' || k === 'hereKey') { CFG[k] = String(CFG[k] || '').trim(); if (k === 'hereKey') CFG.keysAt = Date.now(); saveCfg(); if (k === 'hereKey' && window.Phone && Phone.sync) Phone.sync(); if (k === 'hereKey') Incidents.refresh(true); }
    else if (k === 'tireLow') { saveCfg(); Tires.render(); }
    else if (k === 'musicPkg' || k === 'backGuard') { syncMusicPkg(); renderMedia(); if (k === 'backGuard' && CFG.backGuard !== false && !BackGuard.on()) toast('还要在系统「无障碍」里打开「Bezza Dash 防全屏」，点下面的「去打开」', 3500); }
    else if (k === 'camUrl') $('camUrlShow').textContent = CFG.camUrl || '未设置';
    else if (k === 'uiLang') { if (window.UI_LANG) UI_LANG.set(CFG.uiLang); }
    else if (k === 'bootBrand' || k === 'bootBrandCustom') {
      BootFx.applyBrand();
      const row = document.querySelector('.bootBrandCustom'); if (row && k === 'bootBrand') row.hidden = CFG.bootBrand !== 'custom';
    }
    render();
  },
  chatDbg() { const b = BRIDGE(), el = $('chatDbg'); if (!el) return; let t = '只有安装 APK 后才能用'; try { if (b && b.chatDebug) t = b.chatDebug(); } catch (e) {} el.textContent = t; },
  refresh() {
    if ($('fuelAvgInfo')) $('fuelAvgInfo').textContent = FuelAvg.label();
    if ($('wzInfo')) $('wzInfo').textContent = Waze.label();
    try { Offline.paint(); } catch (e) {}
    try { Heat.paint(); OfflineTiles.paint(); CamData.paint(); DepRemind.paint(); ErrLogUI.paint(); } catch (e) {}
    if ($('cnN')) $('cnN').textContent = Object.keys(CnName.learnt).length ? '已记住 ' + Object.keys(CnName.learnt).length + ' 个' : '还没有';
    const el = $('sub-set'); if (!el.firstChild) return;
    this.chatDbg();
    if (window.Obd) Obd.paint(); if (window.Tpms) Tpms.paint(); if (window.JankLog) JankLog.paint();
    if ($('hidN')) $('hidN').textContent = Hidden.list.length ? '已隐藏 ' + Hidden.list.length + ' 笔；按「查看」可以还原' : '搜索结果按 ✕ 隐藏已经没了的地方，这里可以还原';
    { const b = BRIDGE(), w = $('warmSt'); if (w) { let t = '没有 APK 桥接'; try { if (b && b.musicWarmState) t = b.musicWarmState(); } catch (e) {} w.textContent = t; } }
    BackGuard.paint(); if ($('hzN') && window.Hazards) $('hzN').textContent = Hazards.label();
    CFG.speedVolAmtS = String(CFG.speedVolAmt || 2);
    if ($('hereUse')) $('hereUse').textContent = '今天已经问了 ' + HERE.use().n + ' 次，这个月 ' + HERE.useM().n + ' 次';
    if ($('svcState') && window.Service && window.FuelPrice) { $('svcState').textContent = Service.status(); $('fpState').textContent = FuelPrice.label() + ' · 现在算的是 RM ' + FuelPrice.price().toFixed(2) + ' / 升';
      if ($('fsRatio') && window.FuelState && FuelState.ratioLabel) $('fsRatio').textContent = FuelState.ratioLabel();
      const rl = Service.rangeLeft(); $('fillState').textContent = window.FuelState ? FuelState.label() : rl == null ? '加满时点一下，回家路上油不多会提醒' : '加满后已开 ' + Math.round((Drives.odo - CFG.fillGps) / 1000) + ' 公里，估计还能开 ' + Math.max(0, Math.round(rl)) + ' 公里'; }
    el.querySelectorAll('[data-tog]').forEach(t => t.classList.toggle('on', !!CFG[t.dataset.tog]));
    el.querySelectorAll('.seg').forEach(g => g.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', (CFG[g.dataset.seg] || '') === b.dataset.v)));
    el.querySelectorAll('.themetime').forEach(r => r.style.display = CFG.theme === 'time' ? '' : 'none');
    el.querySelectorAll('[data-in]').forEach(i => { if (document.activeElement !== i && !SaveBar.dirty.has(i.dataset.in)) i.value = CFG[i.dataset.in] == null ? '' : CFG[i.dataset.in]; });
    const brandCustom = CFG.bootBrand === 'custom';
    el.querySelectorAll('.bootBrandCustom').forEach(row => { row.hidden = !brandCustom; });
    BootFx.applyBrand();
    $('appEdit').innerHTML = CFG.apps.map((a, i) => '<div class="approw"><input data-appf="' + i + '.name" value="' + esc(a.name) + '" placeholder="名称"><input data-appf="' + i + '.pkg" value="' + esc(a.pkg) + '" placeholder="包名" spellcheck="false"><div class="row" style="gap:.5vh;flex-wrap:nowrap"><button class="embtn' + (a.embed || (a.open || 'split') === 'split' ? ' on' : '') + '" data-appemb="' + i + '">' + (a.embed || EMBED_DEFAULT_PKGS.includes(a.pkg) || a.pkg === (CFG.musicPkg || YTM_PKG) ? '嵌入' : (a.open || 'split') === 'split' ? '分屏' : '全屏') + '</button><button data-appup="' + i + '" style="color:var(--dim)">↑</button><button data-appdel="' + i + '">×</button></div></div>').join('');
    if (window.PlayList) PlayList.render();
    $('aboutBridge').textContent = BRIDGE() ? '已连接' : '未检测到（浏览器预览）';
    { const b = BRIDGE(); let ok = null; try { if (b && b.hasNotificationAccess) ok = b.hasNotificationAccess(); } catch (e) {} $('aboutNotif').textContent = ok === null ? '仅 APK' : ok ? '已授权' : '未授权'; }
    $('camUrlShow').textContent = CFG.camUrl || '未设置';
    Relay.setState(Relay.state);
    $('spdScaleV').textContent = (CFG.spdScale || 100) + '%';
    if ($('dimLevelV')) $('dimLevelV').textContent = (CFG.dimLevel || 40) + '%';
    if ($('brightBiasV')) $('brightBiasV').textContent = ((+CFG.brightBias || 0) > 0 ? '+' : '') + (+CFG.brightBias || 0);
    $('sub-set').dataset.bm = Dim.mode();
    if ($('updInfo')) Update.renderInfo();
    this.favPaint();
    if ($('myCamN')) MyCams.save();
    { const b = BRIDGE(); let lv = ''; try { if (b && b.windowExtensionLevel) lv = ' · 扩展 ' + b.windowExtensionLevel() + ' 级'; } catch (e) {}
      $('embedSup').textContent = !b ? '仅 APK' : ({ overlay: '盖在地图上（特斯拉式）', split: '左右分屏', none: '不支持（普通打开）' }[Embed.sysMode()] || '') + lv; }
  },
  checkGps() {
    const out = $('gpsOut'); out.textContent = '检测中…';
    const lines = [];
    lines.push('浏览器定位接口：' + ('geolocation' in navigator ? '可用' : '不可用'));
    lines.push('安全环境：' + (window.isSecureContext ? '是' : '否（http 页面在手机浏览器里会被拒绝；APK 内不受影响）'));
    const done = () => { out.innerHTML = lines.map(esc).join('<br>'); };
    const perm = navigator.permissions ? navigator.permissions.query({ name: 'geolocation' }).then(p => { lines.push('权限：' + ({ granted: '已允许', denied: '被拒绝', prompt: '尚未询问' }[p.state] || p.state)); }).catch(() => {}) : Promise.resolve();
    perm.then(() => {
      if (!('geolocation' in navigator)) return done();
      navigator.geolocation.getCurrentPosition(p => {
        lines.push('定位成功，精度 ±' + Math.round(p.coords.accuracy) + ' 米');
        lines.push('GPS 速度：' + (p.coords.speed == null ? '暂无（停车时通常为空）' : (p.coords.speed * 3.6).toFixed(1) + ' km/h'));
        lines.push('坐标：' + p.coords.latitude.toFixed(5) + ', ' + p.coords.longitude.toFixed(5)); done();
      }, e => { lines.push('定位失败：' + ({ 1: '权限被拒绝', 2: '位置不可用', 3: '超时' }[e.code] || e.message)); done(); }, { enableHighAccuracy: true, timeout: 10000 });
    });
  }
};
