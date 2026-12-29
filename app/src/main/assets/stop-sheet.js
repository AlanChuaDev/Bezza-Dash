/* =====================================================================
   导航中「加一站」：导航条上一个大按钮 → 一个面板搞定
   · 上面打字搜店名；中间大按钮选类别；每行写「前方几公里」和「多花几分钟」
   · 每行两个按钮：「先去这里」= 途经点（StopAsk.addVia）   「之后」= 到了目的地再去（StopAsk.addNext）
   · 加了以后底下出提示条，6 秒内可以「撤销」；不再弹窗问 A / B
   · 地图上点一个店 / 油站：出同样两个按钮的小卡（StopSheet.card）
   · 「多花几分钟」：TomTom 沿路搜索自带的绕路时间优先；没有的只给最前面 6 条算（用免费的 OSRM，一条一条来，不花 TomTom 额度）
   ===================================================================== */
var StopSheet = {
  KEYS: ['fuel', 'food', 'cafe', 'rest', 'parking', 'shop', 'atm'],
  CALC: 6, UNDO: 6000,
  cat: 'fuel', sort: 'way', mode: 'cat', q: '', list: [], mine: [], rows: [], pending: false, ctl: null, calcN: 0, memo: null,
  catOf(k) { return k === 'rest' ? Fatigue.CAT : CATS.find(c => c.k === k); },
  showing() { return $('stopSheet').classList.contains('show'); },

  /* ---------- 面板 ---------- */
  open(cat) {
    if (Nav.state !== 'active' || !Nav.pts) return;
    if (cat && this.catOf(cat)) this.cat = cat;
    try { NavSheet.close(); NavMenu.close(); } catch (e) {}
    this.hideCard();
    this.q = ''; $('ssQ').value = '';
    $('stopSheet').classList.add('show');
    this.load();
  },
  close() { $('stopSheet').classList.remove('show'); this.abort(); try { $('ssQ').blur(); } catch (e) {} },
  abort() { clearTimeout(this._typeT); if (this.ctl) this.ctl.abort(); this.ctl = null; },
  paintHead() {
    const ks = this.KEYS.includes(this.cat) ? this.KEYS : this.KEYS.concat([this.cat]);
    $('ssCats').innerHTML = ks.map(k => this.catOf(k)).filter(Boolean).map(c => '<button data-sc="' + c.k + '" class="' + (this.mode === 'cat' && c.k === this.cat ? 'on' : '') + '">' + EventIcons.or(c.k, c.ico) + c.n + '</button>').join('');
    $('ssSort').innerHTML = '<span>排序</span>' + [['way', '最顺路'], ['near', '最近']].map(s => '<button data-so="' + s[0] + '" class="' + (this.sort === s[0] ? 'on' : '') + '">' + s[1] + '</button>').join('');
  },
  /* 类别：沿着剩下的整条路线找（TomTom 先回来先显示，OpenStreetMap 到了再补上） */
  async load() {
    const c = this.catOf(this.cat); if (!c) return;
    this.abort(); const ctl = this.ctl = new AbortController();
    this.mode = 'cat'; this.calcN = 0; this.list = []; this.pending = true; this.mine = this.frequent();
    this.paintHead(); this.render();
    try {
      await Finder.along(c, { signal: ctl.signal, onPart: (list, pending) => {
        if (ctl.signal.aborted) return;
        this.list = this.prep(list); this.pending = pending; this.render();
      } });
    } catch (e) {}
    if (ctl.signal.aborted) return;
    this.pending = false; this.render(); this.calc(ctl.signal);
  },
  /* 打字搜店名：路线附近的排前面。TomTom 只问一次（先问「沿路线」，没有才问一般搜索）；OpenStreetMap 两个免费的一起问 */
  /* 边打边出（像一般导航搜索）：常去 / 收藏的马上出来；停手 0.3 秒再上网查。
     打字时不问 OpenStreetMap Nominatim（规定每秒最多 1 次），按「搜索」才问；TomTom 3 个字以上才问 */
  typed(v) {
    clearTimeout(this._typeT); v = String(v || '').trim();
    if (!v) { this.abort(); this.q = ''; this.load(); return; }
    this.abort(); this.mode = 'q'; this.q = v; this.calcN = 0; this.pending = v.length >= 2;
    this.list = this.prep(rankPlaces(v, mergePlaces([Places.mine(v) || []], null, true)), true);
    this.paintHead(); this.render();
    if (v.length >= 2) this._typeT = setTimeout(() => this.find(v, true), 300);
  },
  async find(q, live) {
    clearTimeout(this._typeT);
    q = String(q || '').trim(); if (!q) { this.load(); return; }
    this.abort(); const ctl = this.ctl = new AbortController(), parts = [];
    this.mode = 'q'; this.q = q; this.calcN = 0; this.list = []; this.pending = true;
    this.paintHead(); this.render();
    const add = r => { parts.push(r || []); if (ctl.signal.aborted) return; this.list = this.prep(rankPlaces(q, mergePlaces(parts, null, true)), true); this.render(); };
    const safe = f => { try { return Promise.resolve(f()).then(add, () => add([])); } catch (e) { add([]); return Promise.resolve(); } };
    const jobs = [safe(() => Places.mine(q)), safe(() => Nav.photonSearch(q))];
    if (!live) jobs.push(safe(() => Nav.osmSearch(q)));
    if (TT.on() && (!live || q.length >= 3)) jobs.push(safe(() => this.ttAlong(q, ctl.signal).catch(() => []).then(r => r.length ? r : TT.search(q, { limit: 8, signal: ctl.signal }))));
    await Promise.all(jobs);
    if (ctl.signal.aborted || (live && $('ssQ').value.trim() !== q)) return;
    this.pending = false; this.render(); this.calc(ctl.signal);
  },
  ttAlong(q, signal) {                                    // TomTom「沿路线搜索」按名字找（不限类别），结果自带绕路时间
    const P = Nav.pts, C = Nav.cum, done = Nav.done || 0, gap = Math.max(150, (C[C.length - 1] - done) / 900), pts = []; let nx = done;
    for (let i = 0; i < P.length && pts.length < 999; i++) if (C[i] >= nx) { pts.push(P[i]); nx = C[i] + gap; }
    pts.push(P[P.length - 1]); if (pts.length < 2) return Promise.resolve([]);
    return TT.get(TT.B + 'searchAlongRoute/' + encodeURIComponent(q) + '.json?' + TT.k() + '&maxDetourTime=1200&limit=20&spreadingMode=auto&language=en-GB', 12000,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ route: { points: pts.map(p => ({ lat: +p[0].toFixed(5), lon: +p[1].toFixed(5) })) } }), signal })
      .then(j => (j.results || []).map(r => TT.place(r)).filter(p => p.name && isFinite(p.ll[0])));
  },
  /* 每个地点补上：前方多远、离路线多远、绕路时间（有的话） */
  prep(list, keepFar) {
    const done = Nav.done || 0, me = GPSS.fix ? [GPSS.fix.lat, GPSS.fix.lng] : null;
    return (list || []).map(x => {
      if (x.ahead == null || x.off == null) { const a = alongRoute(x.ll); x.ahead = a[0] - done; x.off = a[1]; }
      if (x.detour == null && x.info && x.info.detour != null) x.detour = x.info.detour;
      const m = this.memo && this.memo.key === Nav.pts ? this.memo.m[this.key(x)] : null; if (x.extra == null && m != null) x.extra = m;
      x.brand = x.info && x.info.brand && x.info.brand !== x.name ? x.info.brand : '';
      x.away = me ? haversine(me, x.ll) : null;
      x.near = x.ahead > 0 && x.off < 3000;               // 算不算「在路线附近」
      return x;
    }).filter(x => keepFar ? (!Nav.dest || haversine(x.ll, Nav.dest.ll) > 60) : x.ahead > 0).slice(0, 60);
  },
  key(x) { return x.ll[0].toFixed(4) + ',' + x.ll[1].toFixed(4); },
  /* 常去的地方（收藏 + 去过两次以上），刚好在前方路线附近的：排最上面，最多 3 个 */
  frequent() {
    try {
      const out = [], c = [].concat(Places.favs.map(p => Object.assign({ _w: 1e6 }, p)), Places.freq.filter(p => p.n >= 2).map(p => Object.assign({ _w: Places.w(p) }, p)));
      c.sort((a, b) => b._w - a._w).forEach(p => {
        if (out.length >= 3 || !p.ll || !isFinite(p.ll[0]) || out.some(o => Places.near(o, p))) return;
        if (Nav.dest && haversine(p.ll, Nav.dest.ll) < 300) return;
        const a = alongRoute(p.ll), ahead = a[0] - (Nav.done || 0); if (ahead < 300 || a[1] > 1500) return;
        out.push({ name: p.name, sub: p.sub || '', ll: p.ll, info: null, mine: true });
      });
      return this.prep(out);
    } catch (e) { return []; }
  },
  /* 「最顺路」排序用的分数：绕路不到一分半 = 顺路（0），其它按分钟；不知道绕路时间的按离路线多远粗估。
     后来才算出来的「多花几分钟」不拿来排，免得列表在手指下面跳来跳去 */
  est(x) { const s = x.detour != null ? x.detour : x.off * 2 / 8 + (x.off > 80 ? 30 : 0); return s < 90 ? 0 : Math.round(s / 60); },
  order() {
    const by = this.sort === 'near' ? (a, b) => a.ahead - b.ahead : (a, b) => this.est(a) - this.est(b) || a.ahead - b.ahead;
    let L = this.list.slice();
    if (this.mode === 'q') { const A = L.filter(x => x.near).sort(by), B = L.filter(x => !x.near).sort((a, b) => (a.away || 0) - (b.away || 0)); return A.concat(B).slice(0, 30); }
    const M = this.mine; L = L.filter(x => !M.some(m => haversine(m.ll, x.ll) < 120));
    return M.concat(L.sort(by)).slice(0, 40);
  },
  plus(x) {                                               // 右边那格：加了多花几分钟
    const s = x.detour != null ? x.detour : x.extra; if (s == null) return '';
    const m = Math.round(s / 60); return m < 1 ? '顺路' : '+' + m + ' 分钟';
  },
  where(x) {
    const a = x.ahead > 0 ? '前方 ' + fmtDist(x.ahead) : x.away != null ? '离你 ' + fmtDist(x.away) : '';
    const s = x.detour != null ? x.detour : x.extra;
    const b = !x.near && x.ahead <= 0 ? '在你后面' : s != null ? (s < 30 ? '就在路边' : '绕路约 ' + Math.max(1, Math.round(s / 60)) + ' 分钟') : x.off < 80 ? '就在路边' : '离路线 ' + fmtDist(x.off);
    return [x.mine ? '常去' : '', x.brand, a, b].filter(Boolean).map(esc).join(' · ');
  },
  render() {
    const c = this.catOf(this.cat) || {}, rows = this.rows = this.order(), what = this.mode === 'q' ? '「' + esc(this.q) + '」' : esc(c.n || '');
    const ico = this.mode === 'q' ? ICONS.search || '' : c.ico;
    let h = rows.map((x, i) => '<div class="row' + (x.mine ? ' mine' : '') + '"><div class="ic">' + (x.mine ? '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9z"/></svg>' : (this.mode === 'q' ? '<svg viewBox="0 0 24 24">' + ico + '</svg>' : EventIcons.or(c.k, c.ico))) + '</div>'
      + '<div class="tx"><b>' + esc(x.name) + '</b><span>' + this.where(x) + '</span></div><em data-pl="' + i + '">' + this.plus(x) + '</em>'
      + '<button class="pri" data-via="' + i + '">先去这里</button><button data-nx="' + i + '">之后</button></div>').join('');
    if (this.pending) h += '<div class="msg ld">' + (rows.length ? '还在找更多…' : this.mode === 'q' ? '正在找' + what + '…' : '正在沿路线找' + what + '…') + '</div>';
    else if (!rows.length) h = '<div class="msg">' + (navigator.onLine === false ? '没有网络，找不了' : this.mode === 'q' ? '找不到' + what + '，换个写法试试' : '前方路线附近没找到' + what) + '</div>';
    $('ssBody').innerHTML = h;
  },

  /* ---------- 多花几分钟（只算最前面几条，一条一条来） ---------- */
  async osrmSecs(via) {
    const f = GPSS.fix, d = Nav.dest; if (!f || !d) throw new Error('no fix');
    const ll = [[f.lat, f.lng]].concat(via ? [via] : [], [d.ll]).map(p => p[1].toFixed(5) + ',' + p[0].toFixed(5)).join(';');
    const j = await Routing.getJSON(OSRM + ll + '?overview=false', 8000);
    if (!j || j.code !== 'Ok' || !j.routes || !j.routes.length) throw new Error('no route');
    return j.routes[0].duration;
  },
  async extraOf(x) {                                      // 经过 x 比直接去多几秒；同一条路线算过的记住
    if (!this.memo || this.memo.key !== Nav.pts) this.memo = { key: Nav.pts, base: null, m: {} };
    const M = this.memo, k = this.key(x); if (M.m[k] != null) return M.m[k];
    if (M.base == null) M.base = await this.osrmSecs(null);
    const v = Math.max(0, await this.osrmSecs(x.ll) - M.base);
    if (this.memo === M) M.m[k] = v;
    return v;
  },
  async calc(signal) {
    if (navigator.onLine === false) return;
    for (const x of this.rows.slice(0, this.CALC)) {
      if (signal.aborted || this.calcN >= this.CALC) return;
      if (x.detour != null || x.extra != null) continue;
      this.calcN++;
      try { x.extra = await this.extraOf(x); } catch (e) { return; }      // 连不上就停，不要一直试
      if (signal.aborted) return;
      const i = this.rows.indexOf(x), el = i >= 0 && $('ssBody').querySelector('[data-pl="' + i + '"]');
      if (el) { el.textContent = this.plus(x); el.previousElementSibling.querySelector('span').innerHTML = this.where(x); }
    }
  },

  /* ---------- 加进行程 + 撤销 ---------- */
  left() {                                                // 现在这条路线还要开多少秒
    try { const C = Nav.cum, r = Math.max(0, C[C.length - 1] - (Nav.done || 0)); return typeof NavPlus !== 'undefined' && NavPlus.eta ? NavPlus.eta(r) : Nav.duration * r / (C[C.length - 1] || 1); } catch (e) { return null; }
  },
  via(x) {                                                // 先去这里：马上改路线，不再问
    if (Nav.state !== 'active' || !x) return;
    this.close(); this.hideCard();
    const old = { via: Nav.via, route: Nav.route, pts: Nav.pts, left: this.left() };
    const known = x.detour != null ? x.detour : x.extra, txt = s => '已加途经点 · ' + x.name + (s != null ? (s < 45 ? ' · 顺路' : ' · 多 ' + Math.max(1, Math.round(s / 60)) + ' 分钟') : '');
    const job = Promise.resolve(StopAsk.addVia(x, true)).catch(() => {}), v = Nav.via;
    const id = this.snack(txt(known), async () => {
      if (Nav.via !== v) return;                                             // 已经到了 / 又换了别的：不动
      Nav.via = old.via; Nav.paintStops();
      await job;                                                             // 新路线还在算：等它回来再换回去，免得被它盖掉
      if (Nav.state !== 'active' || Nav.via !== old.via) return;
      if (old.route && Nav.pts !== old.pts) { Nav.setRoute(old.route); MapView.setRoutes([Nav.pts], 0); } // 原来那条还留着：直接换回去，不用再问服务器
      else if (!old.route) Nav.reroute(true);
      toast('已撤销，照原来的路线走', 2500);
    });
    // 列表里没写多花几分钟的：新路线回来后，用新旧路线的时间差补上
    if (known == null) job.then(() => { if (Nav.via !== v || Nav.pts === old.pts || old.left == null) return; const now = this.left(); if (now != null) this.snackText(id, txt(Math.max(0, now - old.left))); });
  },
  next(x) {                                               // 之后：到了目的地再去
    if (Nav.state !== 'active' || !x || !Nav.dest) return;
    this.close(); this.hideCard();
    const old = Nav.next;
    StopAsk.addNext(x, true);
    const n = Nav.next;
    this.snack('到了 ' + Nav.dest.name + ' 再去 · ' + x.name, () => { if (Nav.next !== n) return; Nav.next = old; Nav.paintStops(); toast('已撤销', 2000); });
  },
  /* 底部提示条：文字 + 「撤销」，6 秒后自己收起 */
  snack(text, undo) {
    const el = $('stopSnack'), id = this._sid = (this._sid || 0) + 1;
    $('stsT').textContent = text; this._undo = undo;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');   // 重新开始倒数条
    clearTimeout(this._st); this._st = setTimeout(() => this.hideSnack(), this.UNDO);
    return id;
  },
  snackText(id, text) { if (id === this._sid && $('stopSnack').classList.contains('show')) $('stsT').textContent = text; },
  hideSnack() { clearTimeout(this._st); $('stopSnack').classList.remove('show'); this._undo = null; },
  undo() { const f = this._undo; this.hideSnack(); if (f) f(); },

  /* ---------- 地图上点一个店 / 油站：小卡，同样两个按钮 ---------- */
  card(x) {
    if (Nav.state !== 'active') { Nav.preview(x.name, x.ll, x.sub || '', x.info || null); return; }
    this.close();
    x = this.prep([Object.assign({}, x)], true)[0] || x; this._card = x;
    $('stcN').textContent = x.name; $('stcS').innerHTML = this.where(x); $('stcP').textContent = this.plus(x);
    $('stopCard').classList.add('show');
    clearTimeout(this._ct); this._ct = setTimeout(() => this.hideCard(), 15000);  // 开车中没理它：15 秒自己收起
    if (x.detour == null && x.extra == null && x.ahead > 0 && navigator.onLine !== false)
      this.extraOf(x).then(v => { x.extra = v; if (this._card === x) { $('stcS').innerHTML = this.where(x); $('stcP').textContent = this.plus(x); } }, () => {});
  },
  hideCard() { clearTimeout(this._ct); this._card = null; $('stopCard').classList.remove('show'); }
};

(function () {
  const css = document.createElement('style');
  css.textContent = [
    '#navAddStop{font-weight:600;white-space:nowrap}',
    '.trip .tc-bt.add3{grid-template-columns:1fr 1fr auto}.trip .tc-bt #tcAddStop{color:var(--accent);font-weight:600;border-left:1px solid var(--edge);white-space:nowrap}',
    '#stopSheet{position:fixed;z-index:61;left:50%;top:7vh;transform:translateX(-50%);display:none;flex-direction:column;width:min(92vh,calc(100vw - 4vh));max-height:min(82vh,calc(100vh - 9vh));border-radius:2.2vh;overflow:hidden}',
    '#stopSheet.show{display:flex}',
    '#stopSheet .hd{display:flex;align-items:center;justify-content:space-between;padding:1.6vh 1.6vh .8vh 2.2vh}#stopSheet .hd b{font-size:2.6vh;font-weight:600}',
    '#stopSheet .hd button{padding:1.1vh 1.8vh;border-radius:1.2vh;background:var(--card2);border:1px solid var(--edge);font-size:1.9vh}',
    '#stopSheet form{display:flex;align-items:center;gap:1vh;margin:.6vh 1.6vh 1.2vh;padding:.4vh .6vh .4vh 1.6vh;border-radius:1.6vh;background:var(--card2);border:1px solid var(--edge)}',
    '#stopSheet form svg{width:2.6vh;height:2.6vh;flex:none;stroke:var(--dim);fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
    '#stopSheet input{flex:1;min-width:0;background:none;border:0;outline:0;color:var(--txt);font-size:2.3vh;padding:1.3vh .4vh;font-family:inherit}',
    '#stopSheet form button{padding:1.1vh 2vh;border-radius:1.2vh;font-size:2vh;color:var(--accent);font-weight:600}',
    '#ssCats{display:flex;gap:1vh;padding:0 1.6vh 1.2vh;overflow-x:auto;scrollbar-width:none;flex:none}',
    '#ssCats button{display:flex;align-items:center;gap:.8vh;padding:1.4vh 2vh;border-radius:1.6vh;background:var(--card2);border:1px solid var(--edge);font-size:2.1vh;white-space:nowrap}',
    '#ssCats button.on{background:var(--accent);color:#fff;border-color:transparent}',
    '#ssCats svg{width:2.8vh;height:2.8vh;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
    '#ssSort{display:flex;align-items:center;gap:.8vh;padding:0 1.8vh 1vh;font-size:1.8vh;color:var(--dim);flex:none}',
    '#ssSort button{padding:.8vh 1.6vh;border-radius:99px;font-size:1.8vh;color:var(--dim);border:1px solid transparent}#ssSort button.on{color:var(--txt);font-weight:600;border-color:var(--edge);background:var(--card2)}',
    '#ssBody{overflow-y:auto;padding:0 1vh 1.2vh;min-height:0}',
    '#ssBody .row,#stopCard .row{display:flex;align-items:center;gap:1.4vh;padding:1.3vh 1.2vh;border-radius:1.4vh}',
    '#ssBody .row+.row{border-top:1px solid var(--edge);border-radius:0}#ssBody .row.mine{background:rgba(74,163,255,.08)}',
    '#stopSheet .ic{width:5.4vh;height:5.4vh;border-radius:1.3vh;background:var(--card2);display:flex;align-items:center;justify-content:center;flex:none}',
    '#stopSheet .ic svg{width:3.4vh;height:3.4vh;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}#stopSheet .mine .ic{color:var(--accent)}',
    '#stopSheet .tx,#stopCard .tx{min-width:0;flex:1}',
    '#stopSheet .tx b,#stopCard .tx b{display:block;font-size:2.3vh;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#stopSheet .tx span,#stopCard .tx span{display:block;font-size:1.8vh;color:var(--dim);margin-top:.3vh;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#stopSheet .row em,#stopCard .row em{font-style:normal;font-size:2vh;font-weight:600;color:#2f8a4e;white-space:nowrap}',
    ':root:not([data-theme=light]) #stopSheet .row em,:root:not([data-theme=light]) #stopCard .row em{color:#6fd08f}',
    '#stopSheet .row em:empty,#stopCard .row em:empty{display:none}',
    '#stopSheet .row button,#stopCard .row button{flex:none;padding:1.5vh 2vh;border-radius:1.3vh;background:var(--card2);border:1px solid var(--edge);font-size:2vh;white-space:nowrap}',
    '#stopSheet .row button.pri,#stopCard .row button.pri{background:var(--accent);color:#fff;border-color:transparent;font-weight:600}',
    '#stopSheet .msg{padding:3vh 2vh;color:var(--dim);font-size:2vh;text-align:center}',
    '#stopCard{position:fixed;z-index:60;left:50%;bottom:31vh;transform:translateX(-50%);display:none;width:min(88vh,calc(100vw - 4vh));border-radius:2vh;padding:.6vh}',
    '#stopCard.show{display:block}#stopCard .row button.x{padding:1.5vh 1.4vh;font-size:2vh}',
    '#stopSnack{position:fixed;z-index:89;left:50%;bottom:31vh;transform:translateX(-50%) translateY(2vh);display:flex;align-items:center;gap:1.6vh;max-width:calc(100vw - 4vh);padding:1vh 1vh 1vh 2.4vh;border-radius:99px;background:rgba(0,0,0,.84);color:#fff;border:1px solid var(--edge);font-size:2.1vh;opacity:0;pointer-events:none;transition:opacity .25s,transform .25s;overflow:hidden}',
    '#stopSnack.show{opacity:1;pointer-events:auto;transform:translateX(-50%)}',
    '#stopSnack span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}',
    '#stopSnack button{flex:none;padding:1.2vh 2.4vh;border-radius:99px;background:rgba(255,176,32,.2);color:#ffb020;font-size:2.1vh;font-weight:600}',
    '#stopSnack i{position:absolute;left:0;bottom:0;height:.4vh;width:100%;background:#ffb020;transform-origin:left}#stopSnack.show i{animation:ssUndo 6s linear forwards}',
    '@keyframes ssUndo{from{transform:scaleX(1)}to{transform:scaleX(0)}}'
  ].join('\n');
  document.head.appendChild(css);

  const add = (tag, id, cls, html) => { const el = document.createElement(tag); el.id = id; el.className = cls; el.innerHTML = html; document.body.appendChild(el); return el; };
  add('div', 'stopSheet', 'glass', '<div class="hd"><b>加一站</b><button id="ssClose">✕ 关闭</button></div>'
    + '<form id="ssForm"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="ssQ" type="search" enterkeyhint="search" autocomplete="off" placeholder="搜名字，例如 Petron、麦当劳"><button type="submit">搜索</button></form>'
    + '<div id="ssCats"></div><div id="ssSort"></div><div id="ssBody"></div>');
  add('div', 'stopCard', 'glass', '<div class="row"><div class="tx"><b id="stcN"></b><span id="stcS"></span></div><em id="stcP"></em><button class="pri" id="stcVia">先去这里</button><button id="stcNx">之后</button><button class="x" id="stcX" aria-label="关闭">✕</button></div>');
  add('div', 'stopSnack', '', '<span id="stsT"></span><button id="stsUndo">撤销</button><i></i>');

  // 导航条上的大按钮：地图上的到达时间卡（「结束」前面）+ 主页收起地图时的行程卡
  const b1 = document.createElement('button'); b1.id = 'navAddStop'; b1.className = 'pri'; b1.textContent = '＋ 加一站';
  $('navEnd').parentNode.insertBefore(b1, $('navEnd'));
  const b2 = document.createElement('button'); b2.id = 'tcAddStop'; b2.textContent = '＋ 加一站';
  $('tcMore').parentNode.insertBefore(b2, $('tcMore')); $('tcMore').parentNode.classList.add('add3');
  const tog = e => { e.stopPropagation(); StopSheet.showing() ? StopSheet.close() : StopSheet.open(); };
  b1.addEventListener('click', tog); b2.addEventListener('click', tog);

  $('ssClose').addEventListener('click', () => StopSheet.close());
  $('ssQ').addEventListener('input', () => StopSheet.typed($('ssQ').value));
  $('ssForm').addEventListener('submit', e => { e.preventDefault(); $('ssQ').blur(); StopSheet.find($('ssQ').value); });
  $('ssCats').addEventListener('click', e => { const b = e.target.closest('[data-sc]'); if (!b) return; StopSheet.cat = b.dataset.sc; StopSheet.q = ''; $('ssQ').value = ''; StopSheet.load(); });
  $('ssSort').addEventListener('click', e => { const b = e.target.closest('[data-so]'); if (!b) return; StopSheet.sort = b.dataset.so; StopSheet.paintHead(); StopSheet.render(); if (!StopSheet.pending && StopSheet.ctl) StopSheet.calc(StopSheet.ctl.signal); });
  $('ssBody').addEventListener('click', e => {
    const v = e.target.closest('[data-via]'); if (v) { StopSheet.via(StopSheet.rows[+v.dataset.via]); return; }
    const n = e.target.closest('[data-nx]'); if (n) StopSheet.next(StopSheet.rows[+n.dataset.nx]);
  });
  $('stcVia').addEventListener('click', () => StopSheet.via(StopSheet._card));
  $('stcNx').addEventListener('click', () => StopSheet.next(StopSheet._card));
  $('stcX').addEventListener('click', () => StopSheet.hideCard());
  $('stsUndo').addEventListener('click', () => StopSheet.undo());
  // 点面板外面：收起
  document.addEventListener('pointerdown', e => { if (StopSheet.showing() && !e.target.closest('#stopSheet,#navAddStop,#tcAddStop')) StopSheet.close(); }, true);
  // 导航结束：全部收起
  new MutationObserver(() => { if (document.body.dataset.nav !== 'on') { StopSheet.close(); StopSheet.hideCard(); StopSheet.hideSnack(); } }).observe(document.body, { attributes: true, attributeFilter: ['data-nav'] });
})();
