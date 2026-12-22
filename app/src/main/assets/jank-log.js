/* 卡顿记录（设置 → 系统）：开了以后，界面「卡住」超过一瞬间就记一条：多久、在哪一页、导航 / 音乐开没开。
   用一天，再把「复制」出来的文字发给我，就知道真机上到底是哪里卡。默认关闭（开着会让屏幕每帧多做一点点检查）。
   两种：任务卡住 ≥ 120 毫秒（JS 太忙）、两帧之间隔 ≥ 160 毫秒（画面没刷出来：地图、动画、合成） */
var JankLog = {
  MAX: 120, TASK_MS: 120, FRAME_MS: 160, _l: null, _last: 0, _po: null, _raf: 0,
  list() { if (!this._l) this._l = store.get('jankLog', []); return this._l; },
  on() { return CFG.jankLog === true; },
  add(k, ms) {
    try {
      const L = this.list(), d = (typeof currentSpeed === 'function' ? currentSpeed() : {}) || {};
      L.push({ t: Date.now(), k, ms: Math.round(ms), pg: typeof Pages !== 'undefined' ? Pages.cur : '', sub: document.querySelector('.sub.on') ? document.querySelector('.sub.on').id.replace('sub-', '') : '',
        nav: typeof Nav !== 'undefined' ? Nav.state : '', mus: typeof MEDIA !== 'undefined' && MEDIA.playing ? 1 : 0, v: Math.round(d.v || 0), hid: document.hidden ? 1 : 0 });
      if (L.length > this.MAX) L.splice(0, L.length - this.MAX);
      clearTimeout(this._s); this._s = setTimeout(() => store.set('jankLog', L), 3000);
    } catch (e) {}
  },
  start() {
    this.stop();
    if (!this.on()) return;
    try {
      this._po = new PerformanceObserver(l => l.getEntries().forEach(e => { if (e.duration >= this.TASK_MS && !document.hidden) this.add('任务', e.duration); }));
      this._po.observe({ entryTypes: ['longtask'] });
    } catch (e) {}
    const tick = t => {
      if (!document.hidden && this._last && t - this._last >= this.FRAME_MS) this.add('画面', t - this._last);
      this._last = document.hidden ? 0 : t; this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  },
  stop() { try { if (this._po) this._po.disconnect(); } catch (e) {} this._po = null; cancelAnimationFrame(this._raf); this._raf = 0; this._last = 0; },
  clear() { this._l = []; store.set('jankLog', []); },
  /* 汇总 + 最近的明细（纯文字，好复制） */
  text() {
    const L = this.list(); if (!L.length) return this.on() ? '还没有卡顿记录 ✓（开着在记，用一天再来看）' : '没开。打开上面的开关，用一天再来看。';
    const by = {}; L.forEach(e => { const k = e.k + ' · ' + (e.pg || '?') + (e.sub ? '/' + e.sub : ''); const b = by[k] = by[k] || { n: 0, sum: 0, max: 0 }; b.n++; b.sum += e.ms; b.max = Math.max(b.max, e.ms); });
    const sum = Object.entries(by).sort((a, b) => b[1].sum - a[1].sum).map(([k, b]) => k + '：' + b.n + ' 次，最长 ' + b.max + ' ms，合计 ' + b.sum + ' ms').join('\n');
    const pad = n => (n < 10 ? '0' : '') + n;
    const det = L.slice(-40).map(e => { const d = new Date(e.t); return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + d.toTimeString().slice(0, 8) + '  ' + e.k + ' ' + e.ms + ' ms  页面 ' + e.pg + (e.sub ? '/' + e.sub : '') + '  导航 ' + e.nav + '  音乐 ' + (e.mus ? '开' : '关') + '  车速 ' + e.v; }).join('\n');
    return '共 ' + L.length + ' 条\n\n【按页面汇总】\n' + sum + '\n\n【最近 40 条】\n' + det;
  },
  settingsHtml() {
    return '<div class="sline"><div class="lb">记录卡顿<small>开着会让屏幕每帧多做一点点检查，只在找卡顿的那几天开。界面卡住超过一瞬间就记一条</small></div><div class="tog" data-tog="jankLog"></div></div>'
      + '<div class="sline"><div class="lb">卡顿记录<small>用一天后，按「复制」把文字发给我</small></div><div class="row"><button class="pbtn" id="jankRef">刷新</button><button class="pbtn" id="jankCopy">复制</button><button class="pbtn dng" id="jankClr">清除</button></div></div>'
      + '<pre class="errlog" id="jankBox"></pre>';
  },
  paint() { const el = $('jankBox'); if (el) el.textContent = this.text(); },
  copy() { const t = this.text(); try { navigator.clipboard.writeText(t); toast('已复制，可以贴给我', 2200); } catch (e) { toast('这里不能复制'); } }
};
JankLog.start();
