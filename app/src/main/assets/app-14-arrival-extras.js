/* app.js 拆出来的第 14 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
/* =====================================================================
   快到了：目的地前面那段路的街景（Mapillary），挑和车头同方向拍的，剩 300 米弹出
   ===================================================================== */
var ArrivePhoto = {
  key: null, list: [], shown: false, busy: false,
  async prep() {
    if ((!CFG.mapillaryToken && !GG.on()) || CFG.arrivePhoto === false || !Nav.pts || this.busy) return;
    const P = Nav.pts, C = Nav.cum, end = C[C.length - 1]; this.key = P; this.list = []; this.shown = false; this.busy = true;
    // Google 街景：目的地前 60 米、20 米，镜头朝目的地（马来西亚几乎每条路都有）
    const gl = [];
    if (GG.on()) [60, 20].forEach(back => {
      let i = P.length - 1; while (i > 0 && C[i] > end - back) i--;
      const u = GG.street(P[i], bearing(P[i], P[P.length - 1])); if (u) gl.push({ u, left: end - C[i], src: 'Google 街景' });
    });
    this.list = gl.slice();
    if (!CFG.mapillaryToken) { this.busy = false; return; }
    try {
      const seg = []; for (let i = 0; i < P.length; i++) if (C[i] >= end - 300) seg.push(i);
      if (seg.length < 2) seg.unshift(Math.max(0, P.length - 2));
      let a = 90, b = -90, c = 180, d = -180; seg.forEach(i => { a = Math.min(a, P[i][0]); b = Math.max(b, P[i][0]); c = Math.min(c, P[i][1]); d = Math.max(d, P[i][1]); });
      const pad = 0.0005, bb = [c - pad, a - pad, d + pad, b + pad].map(x => x.toFixed(6)).join(',');
      const j = await TT.get('https://graph.mapillary.com/images?access_token=' + encodeURIComponent(CFG.mapillaryToken) + '&fields=id,thumb_1024_url,compass_angle,computed_compass_angle,captured_at,geometry,computed_geometry&limit=80&bbox=' + bb, 10000);
      if (Nav.pts !== P) return;
      const segHdg = ll => { let bi = seg[0], bd = 1e9; seg.forEach(i => { const dd = haversine(P[i], ll); if (dd < bd) { bd = dd; bi = i; } }); const k = Math.min(bi, P.length - 2); return bearing(P[k], P[k + 1]); };
      const out = [];
      (j.data || []).forEach(x => {
        const g = (x.computed_geometry || x.geometry || {}).coordinates; if (!g || !x.thumb_1024_url) return;
        const ll = [g[1], g[0]], r = alongRoute(ll); if (r[1] > 25 || r[0] < end - 320) return;
        const ang = x.computed_compass_angle != null ? x.computed_compass_angle : x.compass_angle;
        if (ang == null || angDiff(ang, segHdg(ll)) > 45) return;                    // 要和车头同方向拍的
        out.push({ u: x.thumb_1024_url, left: end - r[0], at: x.captured_at, src: '街景 Mapillary' });
      });
      out.sort((p, q) => Math.abs(p.left - 70) - Math.abs(q.left - 70));
      const seen = []; this.list = gl.concat(out.filter(o => { if (seen.some(s => Math.abs(s - o.left) < 15)) return false; seen.push(o.left); return true; }).slice(0, 4).sort((p, q) => q.left - p.left));
    } catch (e) {} finally { this.busy = false; }
  },
  tick(remain, side) {
    if (CFG.arrivePhoto === false || (!CFG.mapillaryToken && !GG.on()) || Nav.next) return;
    if (remain < 3000 && this.key !== Nav.pts && !this.busy) this.prep();
    if (!this.shown && this.list.length && remain <= (+CFG.arrivePhotoM || 300) && remain > 20) this.show(side);
  },
  show(side) {
    this.shown = true;
    const yr = this.list.map(x => x.at ? new Date(x.at).getFullYear() : 0).filter(Boolean);
    $('arrT').textContent = side ? '快到了 · 目的地在' + (side === 'L' ? '左边' : '右边') : '快到了';
    $('arrS').textContent = [...new Set(this.list.map(x => x.src || '街景'))].join(' · ') + (yr.length ? ' · ' + Math.min(...yr) + (Math.max(...yr) !== Math.min(...yr) ? '–' + Math.max(...yr) : '') + ' 年拍' : '') + (this.list.length > 1 ? ' · 左右滑' : '');
    $('arrPh').innerHTML = this.list.map(x => '<img src="' + esc(x.u) + '" alt="" draggable="false" onerror="this.remove()">').join('');
    $('arrCard').classList.add('show');
  },
  hide() { $('arrCard').classList.remove('show'); this.shown = !!this.list.length; }
};
$('arrX').addEventListener('click', () => ArrivePhoto.hide());
$('arrPh').addEventListener('click', e => { const im = e.target.closest('img'); if (!im) return; $('photoBig').src = im.src; $('photoSrc').textContent = /googleapis/.test(im.src) ? 'Google 街景' : '街景 Mapillary'; $('photoBox').classList.add('show'); });

/* =====================================================================
   大道上：前方的 R&R / 服务区、油站、出口（OpenStreetMap，按整条剩下的路线查一次）
   + 收费站位置（地图上的蓝色图标；导航时沿路线，平时身边 20 公里）
   ===================================================================== */
var Highway = {
  key: null, items: [], busy: false, lastQ: 0, _r: 0,
  ROAD: /^E\s?\d|lebuhraya|expressway|highway|\bPLUS\b|\bNSE\b|\bLDP\b|DUKE|SPRINT|\bMEX\b|KESAS|\bNPE\b|SKVE|\bGCE\b|LATAR|GUTHRIE|ELITE|\bLPT\b|Karak|SUKE|DASH|AKLEH|MRR2|BESRAYA|SMART/i,
  onHighway() { const v = GPSS.fix && GPSS.fix.speed != null ? GPSS.fix.speed * 3.6 : 0; return this.ROAD.test(Nav.curRoad || '') || (SpeedLimit.cur || 0) >= 90 || v > 85; },
  async load() {
    const P = Nav.pts, C = Nav.cum; if (!P || this.busy) return;
    this.busy = true; this.key = P; this.lastQ = Date.now();
    try {
      const done = Nav.done || 0, out = []; let nx = done;
      for (let i = 0; i < P.length && out.length < 160; i++) if (C[i] >= nx && C[i] < done + 200000) { out.push(P[i]); nx = C[i] + 1500; }
      if (out.length < 2) return;
      const ps = out.map(p => p[0].toFixed(5) + ',' + p[1].toFixed(5)).join(',');
      const els = await overpassQ('(node(around:250,' + ps + ')["highway"="motorway_junction"];nwr(around:400,' + ps + ')["highway"~"^(services|rest_area)$"];node(around:150,' + ps + ')["barrier"="toll_booth"];);out center 500;', 30000);
      if (Nav.pts !== P) return;
      const items = [], tolls = [];
      els.forEach(e => {
        const t = e.tags || {}, ll = [e.lat != null ? e.lat : e.center && e.center.lat, e.lon != null ? e.lon : e.center && e.center.lon]; if (!isFinite(ll[0])) return;
        const r = alongRoute(ll); if (r[1] > 450) return;
        if (t.barrier === 'toll_booth') { tolls.push({ ll, name: t.name || '收费站', osm: e.id }); return; }
        if (t.highway === 'motorway_junction') { if (r[1] > 120) return; items.push({ k: 'ex', s: r[0], name: '出口' + (t.ref ? ' ' + t.ref : '') + (t.exit_to || t.name ? ' · ' + (t.exit_to || t.name) : '') }); return; }
        items.push({ k: 'rr', s: r[0], name: t.name || (t.highway === 'rest_area' ? 'R&R 休息区' : '服务区') });
      });
      items.sort((a, b) => a.s - b.s);
      this.items = items.filter((x, i) => !items.slice(0, i).some(y => y.k === x.k && Math.abs(y.s - x.s) < 600));
      Tolls.route = tolls; Tolls.paint();
    } catch (e) { this.lastQ = Date.now() - 50000; } finally { this.busy = false; }
  },
  tick(done) {
    if (Nav.pts && this.key !== Nav.pts && !this.busy && Date.now() - this.lastQ > 60000) this.load();
    if (Date.now() - this._r < 2000) return; this._r = Date.now();
    const show = CFG.showHw !== false && this.onHighway();
    const fuel = (FuelMap.list || []).map(x => ({ k: 'fu', s: x.ahead != null ? x.ahead + done : alongRoute(x.ll)[0], name: x.name, off: x.off }));
    const list = show ? this.items.concat(fuel.filter(x => x.off == null || x.off < 300)).map(x => Object.assign({}, x, { a: x.s - done })).filter(x => x.a > 150 && x.a < 80000).sort((a, b) => a.a - b.a) : [];
    const top = []; ['rr', 'fu', 'ex'].forEach(k => { const f = list.find(x => x.k === k); if (f) top.push(f); });
    list.forEach(x => { if (top.length < 4 && !top.includes(x)) top.push(x); }); top.sort((a, b) => a.a - b.a);
    if (!top.length) { this.hide(); return; }
    const ic = { rr: Fatigue.CAT.ico, fu: CATS.find(c => c.k === 'fuel').ico, ex: ICONS.up };
    $('hwBox').innerHTML = '<div class="h">前方</div>' + top.map(x => '<div class="it ' + x.k + '">' + EventIcons.or(x.k === 'fu' ? 'fuel' : '', ic[x.k]) + '<span>' + esc(x.name) + '</span><b>' + fmtDist(x.a) + '</b></div>').join('');
    $('hwBox').classList.add('show');
  },
  hide() { $('hwBox').classList.remove('show'); }
};
var Tolls = {
  near: [], route: [], tt: [], ttAt: null, ttQ: 0, at: null, lastQ: 0, busy: false,
  async refresh() {
    if (CFG.showTolls === false) { this.paint(); return; }
    const f = GPSS.fix; if (!f || this.busy) return;
    const here = [f.lat, f.lng];
    this.ttRefresh(here);                                            // TomTom 的自己管多久查一次
    if (this.at && haversine(here, this.at) < 8000 && Date.now() - this.lastQ < 3600e3) return;
    if (Date.now() - this.lastQ < 60000) return;
    this.busy = true; this.lastQ = Date.now(); this.at = here;
    try { const els = await overpassQ('node(around:8000,' + f.lat.toFixed(4) + ',' + f.lng.toFixed(4) + ')["barrier"="toll_booth"];out 200;', 30000, 25); this.near = els.filter(e => isFinite(e.lat)).map(e => ({ ll: [e.lat, e.lon], name: (e.tags && e.tags.name) || '收费站', osm: e.id })); this.paint(); try { NavLog.add('toll', 'OpenStreetMap：附近 8 公里收费亭 ' + this.near.length + ' 个'); } catch (x) {} }
    catch (e) { try { NavLog.add('toll', 'OpenStreetMap 收费亭资料下载失败（' + String(e && e.message || e).slice(0, 40) + '），用 TomTom 的'); } catch (x) {} } finally { this.busy = false; }
  },
  /* TomTom 查附近 10 公里的收费站（用你的 TomTom 密钥；分类「toll gate」+ 名字有 Plaza Tol 的）：移动 6 公里以上才再查 */
  async ttRefresh(here) {
    if (!TT.on() || (this.ttAt && haversine(here, this.ttAt) < 6000 && Date.now() - this.ttQ < 3 * 3600e3) || Date.now() - this.ttQ < 60000) return;
    this.ttQ = Date.now(); this.ttAt = here;
    const got = [];
    try { (await TT.category('toll gate', here, 10000, 100)).forEach(p => got.push(p)); } catch (e) {}
    try { (await TT.search('Plaza Tol', { ll: here, radius: 10000, limit: 50 })).forEach(p => got.push(p)); } catch (e) {}
    const out = [];
    got.forEach(p => { if (!/tol|toll|plaza|gate/i.test(p.name + ' ' + (p.cats || ''))) return; if (!out.some(o => haversine(o.ll, p.ll) < 60)) out.push({ ll: p.ll, name: p.name, tt: 1 }); });
    this.tt = out; this.paint();
    try { NavLog.add('toll', 'TomTom：附近 10 公里收费站 ' + out.length + ' 个' + (out.length ? '（' + out.slice(0, 3).map(x => x.name).join('、') + '）' : '')); } catch (e) {}
  },
  paint() {
    if (!MapView.setMarks) return;
    const all = CFG.showTolls === false ? [] : this.tt.filter(r => !this.near.some(n => haversine(n.ll, r.ll) < 80)).concat(this.near).concat(this.route.filter(r => !this.near.some(n => haversine(n.ll, r.ll) < 80))).slice(0, 120);
    this.list = all;
    MapView.setMarks('toll', all.map(t => ({ ll: t.ll, icon: ICONS.toll, label: t.name })), i => toast('收费站：' + (this.list[i] || {}).name, 2500));
  }
};
GPS.onFix(() => { try { Tolls.refresh(); } catch (e) {} });

/* 经过收费站弹窗核对：开到一个站（70 米内）弹出价格，你点「对」或「不对」改价；核对过的站不再弹
   · 有没有导航都弹；车速很慢（停着）不弹；同一个站 5 分钟内不重复弹；12 秒没点会自己收起来，下次经过再弹 */
var TollCheck = {
  cur: null, seen: {}, tm: null, v: 0,
  near: {},                                                        // 正在靠近的站：{ id: { min, z } }
  no: store.get('tollNo', []),                                     // 你说「不是」的地方：[[lat,lng,方向,站id]]，同一条路同方向不再问
  onFix(f) {
    const sp = f.speed != null ? f.speed * 3.6 : 99;
    const here = [f.lat, f.lng], now = Date.now();
    // 真实位置（OpenStreetMap 收费亭）优先，表里的坐标当后备。
    // 不再只看「有没有进到 70 米」：记下最接近的距离，车子开始离开时（或贴近 35 米内）判断——
    // 收费亭的点常常标在广场中间、另一边车道，演示 / 高速时一秒跳几十米也不会漏掉
    // 只用真实位置（TomTom / OpenStreetMap）判断经过哪个站；资料表只用来配价钱（表里的坐标常常差几百米）。
    // 「靠近」按位置分开记，同一个站的两个点不会互相清掉
    for (const z of Toll.osmBooths()) {
      const key = z.id + '@' + z.ll[0].toFixed(4) + ',' + z.ll[1].toFixed(4);
      if (Math.abs(z.ll[0] - here[0]) > 0.004 || Math.abs(z.ll[1] - here[1]) > 0.004) { if (this.near[key]) this.passed(key, now); continue; }
      const d = haversine(here, z.ll), n = this.near[key];
      if (d > 400) { if (n) this.passed(key, now); continue; }
      if (!n) { this.near[key] = { min: d, z, prev: here }; continue; }
      if (d < n.min) n.min = d;
      if ((n.min <= 35 || (d > n.min + 12 && n.min <= 110)) && !n.done) { n.done = 1; this.fire(z, n.min, sp, now); }
      else if (!n.done && sp >= 20) {
        // 定位偏了：看车子有没有「穿过」收费站那条横线（站在车子前面 → 变成在后面），偏离 250 米内就问一下
        const k = Math.cos(here[0] * D2R), P = n.prev, dx = (here[1] - P[1]) * 111320 * k, dy = (here[0] - P[0]) * 110540, L = Math.hypot(dx, dy);
        if (L > 3 && L < 1500) {
          const bx = (z.ll[1] - here[1]) * 111320 * k, by = (z.ll[0] - here[0]) * 110540, ux = dx / L, uy = dy / L;
          const s1 = bx * ux + by * uy, s0 = s1 + L, cross = Math.abs(bx * uy - by * ux);
          if (s0 > 0 && s1 <= 0 && cross > 110 && cross <= 250) { n.done = 1; this.maybe(z, cross, sp, now, here, Math.atan2(dx, dy) / D2R); }
        }
      }
      n.prev = here;
    }
  },
  /* 离 110–250 米穿过：不确定是不是这条路，问你；说「不是」就记住这里（同方向）以后不再问 */
  maybe(z, cross, sp, now, ll, hdg) {
    const same = this.no.find(x => x[3] === z.id && haversine([x[0], x[1]], ll) < 400 && Math.abs(((x[2] - hdg + 540) % 360) - 180) < 50);
    if (same || (this.seen[z.id] && now - this.seen[z.id] < 300000) || Toll.isFar(z)) return;
    Ask.show('好像经过了 ' + z.name + '？', '定位偏了大约 ' + Math.round(cross) + ' 米，不确定你是不是开过这个收费站', [
      { t: '是，经过了', pri: true, row: true, run: () => this.fire(z, cross, sp, Date.now()) },
      { t: '不是', row: true, run: () => { this.no.push([+ll[0].toFixed(5), +ll[1].toFixed(5), Math.round(hdg), z.id]); if (this.no.length > 60) this.no.shift(); store.set('tollNo', this.no); toast('记住了：这条路这个方向不再问 ' + z.name); } }]);
  },
  /* 开过了一个站（离开 400 米外）：没弹窗的话在行车记录写原因，方便查 */
  passed(id, now) {
    const n = this.near[id]; delete this.near[id]; if (!n || n.done) return;
    if (this.seen[n.z.id] && now - this.seen[n.z.id] < 300000) return;          // 同一个站刚弹过（另一个位置）：不用记
    try { NavLog.add('toll', '经过 ' + n.z.name + ' 没弹：最近 ' + Math.round(n.min) + ' 米' + (n.min > 110 ? '（超过 110 米，当作不是这条路）' : '')); } catch (e) {}
  },
  fire(z, min, sp, now) {
    try { Drives.toll(z); } catch (e) {}                              // 每次经过都记进这一趟（弹不弹窗都记）
    const why = Toll.chk[z.id] ? (Toll.chk[z.id].far ? '标成长途' : '已核对过') : this.seen[z.id] && now - this.seen[z.id] < 300000 ? '5 分钟内弹过' : this.cur ? '另一个弹窗还开着' : sp < 3 ? '车停着' : '';
    if (why) { try { NavLog.add('toll', '经过 ' + z.name + ' 没弹：' + why + '（最近 ' + Math.round(min) + ' 米）'); } catch (e) {} return; }
    this.seen[z.id] = now; this.show(z);
  },
  show(z) {
    this.cur = z; const p = Toll.price(z); this.v = p != null ? p : 0;
    $('tcN').textContent = '经过 ' + z.name + (z.ref ? '（' + z.ref + '）' : '');
    $('tcP').textContent = p != null ? 'RM ' + this.v.toFixed(2) : '价格不明';
    // 不知道价格（表里没有这个站）：问你是固定价的站（输入价钱）还是长途按距离收的（以后不再问）
    $('tcFar').style.display = p != null ? 'none' : ''; $('tcOk').style.display = p != null ? '' : 'none';
    $('tcNo').textContent = p != null ? '不对' : '输入价钱'; $('tollCk').querySelector('.tc1 span').textContent = p != null ? '价格准确吗？' : '这个站收多少？';
    $('tollCk').classList.remove('edit'); $('tollCk').classList.add('show');
    try { NavLog.add('toll', z.name + (p != null ? ' RM ' + p : ' 价格不明')); Arrive.toll(z.name, p); } catch (e) {}
    clearTimeout(this.tm); this.tm = setTimeout(() => { if (!$('tollCk').classList.contains('edit')) this.hide(); }, 25000);   // 25 秒才收起（开车时不一定马上看到）
    if (p == null) { clearTimeout(this.tm); this.tm = setTimeout(() => this.hide(), 25000); }
  },
  far() { const z = this.cur; if (!z) return; Toll.chk[z.id] = { ok: 1, far: 1 }; Toll.saveChk(); this.hide(); toast('记住了：' + z.name + ' 是长途（按距离收费），不再问', 2500); },
  hide() { clearTimeout(this.tm); $('tollCk').classList.remove('show', 'edit'); this.cur = null; },
  ok() { const z = this.cur; if (!z) return; Toll.chk[z.id] = { ok: 1 }; Toll.saveChk(); this.hide(); toast('已核对：' + z.name + ' RM ' + this.v.toFixed(2), 2200); },
  wrong() { $('tcIn').value = this.v.toFixed(2); $('tollCk').classList.add('edit'); clearTimeout(this.tm); setTimeout(() => { try { $('tcIn').focus(); $('tcIn').select(); } catch (e) {} }, 60); },   // 全选：直接打数字就取代
  step(d) { const x = Math.max(0, Math.round(((parseFloat($('tcIn').value) || 0) + d) * 100) / 100); $('tcIn').value = x.toFixed(2); },
  save() {
    const z = this.cur, x = parseFloat($('tcIn').value); if (!z) return;
    if (!isFinite(x) || x < 0 || x > 99) { toast('价格不对，请输入 0 到 99'); return; }
    Toll.chk[z.id] = { ok: 1, p: Math.round(x * 100) / 100 }; Toll.saveChk(); this.hide(); toast('已改成 RM ' + x.toFixed(2) + '：' + z.name, 2500);
  }
};
GPS.onFix(f => { try { TollCheck.onFix(f); } catch (e) {} });
$('tcOk').addEventListener('click', () => TollCheck.ok());
$('tcNo').addEventListener('click', () => TollCheck.wrong());
$('tcMinus').addEventListener('click', () => TollCheck.step(-0.1));
$('tcPlus').addEventListener('click', () => TollCheck.step(0.1));
$('tcSave').addEventListener('click', () => TollCheck.save());
$('tcCancel').addEventListener('click', () => TollCheck.hide());
$('tcFar').addEventListener('click', () => TollCheck.far());
/* 输入价钱像提款机：只打数字，最后两位是分 —— 打 1 = 0.01、10 = 0.10、100 = 1.00、210 = 2.10 */
$('tcIn').addEventListener('input', () => {
  const d = $('tcIn').value.replace(/\D/g, '').replace(/^0+/, '').slice(-4);
  $('tcIn').value = (parseInt(d || '0', 10) / 100).toFixed(2);
});

/* =====================================================================
   自己记录路况：地图右边的 ⚠ 按钮 → 选类型（坑洞、积水、警察路障…）→ 记在平板；以后经过前 300 米提醒
   ===================================================================== */
var Hazards = {
  list: store.get('hazards', []), warned: {},
  TYPES: [['pothole', '坑洞', 'pothole'], ['flood', '积水 / 水灾', 'drop'], ['police', '警察路障', 'police'], ['jam', '常塞车', 'jamico'], ['works', '施工', 'cone'], ['crash', '常有车祸', 'crash'], ['bump', '路面不平 / 减速墩', 'bump'], ['other', '其它危险', 'warn']],
  type(k) { return this.TYPES.find(t => t[0] === k) || this.TYPES[this.TYPES.length - 1]; },
  open() {
    const f = GPSS.fix; if (!f) { toast('还没有定位，不能记录'); return; }
    const ll = [+f.lat.toFixed(6), +f.lng.toFixed(6)], hdg = (f.speed || 0) > 3 && f.heading != null ? Math.round(f.heading) : null;
    Ask.show('记录路况', '记在你现在的位置' + (hdg != null ? '（只提醒同方向）' : '') + '，只存在这台平板', this.TYPES.map(t => ({ t: t[1], row: true, run: () => this.add(t[0], ll, hdg) })).concat([{ t: '取消' }]));
  },
  add(k, ll, hdg) {
    if (!ll) { const f = GPSS.fix; if (!f) { toast('还没有定位'); return; } ll = [+f.lat.toFixed(6), +f.lng.toFixed(6)]; hdg = (f.speed || 0) > 3 && f.heading != null ? Math.round(f.heading) : null; }
    const h = { id: 'h' + Date.now(), k, ll, hdg, at: Date.now() };
    this.list.push(h); if (this.list.length > 300) this.list.shift(); this.save(); this.warned[h.id] = Date.now();
    toast('已记录：' + this.type(k)[1] + '（设置 → 地图导航 → 我记录的路况 可以删）', 3000);
  },
  save() { store.set('hazards', this.list); this.paint(); if ($('hzN')) $('hzN').textContent = this.label(); },
  label() { return this.list.length ? '记录了 ' + this.list.length + ' 个' : '开车时点地图右边的 ⚠ 按钮记录（坑洞、积水、警察路障…）'; },
  paint() { if (MapView.setMarks) MapView.setMarks('hz', this.list.map(h => ({ ll: h.ll, emoji: h.k === 'police' ? '👮🏻‍♀️' : null, evi: EventIcons.hz(h.k), icon: ICONS[this.type(h.k)[2]] || ICONS.warn, label: this.type(h.k)[1] })), i => this.tap(this.list[i])); },
  tap(h) {
    if (!h) return;
    Ask.show(this.type(h.k)[1], '记录于 ' + new Date(h.at).toLocaleDateString('zh-CN') + ' ' + fmtClock(new Date(h.at)) + (h.hdg != null ? ' · 只提醒同方向' : ''), [{ t: '删除', row: true, run: () => { this.list = this.list.filter(x => x.id !== h.id); this.save(); toast('已删除'); } }, { t: '知道了', pri: true, row: true }]);
  },
  onFix(f) {
    if (!this.list.length || (f.speed || 0) * 3.6 < 15 || f.heading == null) return;
    const here = [f.lat, f.lng], now = Date.now();
    for (const h of this.list) {
      if (Math.abs(h.ll[0] - here[0]) > 0.004 || Math.abs(h.ll[1] - here[1]) > 0.004) continue;
      const d = haversine(here, h.ll); if (d > 300 || d < 25) continue;
      if (h.hdg != null && angDiff(h.hdg, f.heading) > 50) continue;
      if (angDiff(bearing(here, h.ll), f.heading) > 30) continue;
      if (this.warned[h.id] && now - this.warned[h.id] < 5 * 60e3) continue;
      this.warned[h.id] = now;
      const msg = '前方 ' + fmtDist(Math.round(d / 10) * 10) + '：' + this.type(h.k)[1];
      toast(msg, 3500); if (CFG.camSound !== false) chime('cam1'); Nav.say(msg.replace('：', ''));
      break;
    }
  },
  manage() {
    NavSheet.open('hz', '我记录的路况'); const here = TT.here();
    $('nsBody').innerHTML = this.list.length ? this.list.slice().reverse().map(h => '<div class="it"><div class="ar">' + EventIcons.or(EventIcons.hz(h.k), ICONS[this.type(h.k)[2]] || ICONS.warn) + '</div><div class="tx"><b>' + this.type(h.k)[1] + '</b><span>' + new Date(h.at).toLocaleDateString('zh-CN') + (here ? ' · 离你 ' + fmtDist(haversine(here, h.ll)) : '') + '</span></div><button class="pbtn" data-hzgo="' + h.id + '">看</button><button class="pbtn dng" data-hzdel="' + h.id + '">删除</button></div>').join('')
      : '<div class="msg">还没有记录。开车经过坑洞、积水、警察路障时，点地图右边的 ⚠ 按钮选类型就记下来了；也可以说「记录坑洞」。</div>';
  }
};
$('hzBtn').addEventListener('click', () => Hazards.open());
GPS.onFix(f => { try { Hazards.onFix(f); } catch (e) {} });
$('nsBody').addEventListener('click', e => {
  const d = e.target.closest('[data-hzdel]'); if (d) { Hazards.list = Hazards.list.filter(x => x.id !== d.dataset.hzdel); Hazards.save(); Hazards.manage(); return; }
  const g = e.target.closest('[data-hzgo]'); if (g) { const h = Hazards.list.find(x => x.id === g.dataset.hzgo); if (h) { NavSheet.close(); Pages.go('map'); setTimeout(() => MapView.fit([h.ll]), 400); } }
});

/* =====================================================================
   我的车停在哪：停车超过 10 分钟（自动行程结束）就记下位置，地图上蓝色车子图标；可以发到手机（ntfy）
   ===================================================================== */
var Parked = {
  d: store.get('parked', null),
  set(ll, name) { if (!ll) return; this.d = { ll, at: Date.now(), name: name || '' }; store.set('parked', this.d); this.paint(); if (CFG.parkNotify && CFG.relayOn && CFG.relayTopic && !(typeof CarBt !== 'undefined' && CarBt.prompted && CarBt.prompted())) this.send(true); },   // 蓝牙断开时已经推过「已停好车？」就不再发
  clear() { if (!this.d) return; this.d = null; store.set('parked', null); this.paint(); },
  text() { const d = this.d; return d ? (d.name ? d.name + ' · ' : '') + fmtClock(new Date(d.at)) + ' 停的' : ''; },
  paint() {
    if (MapView.setMarks) MapView.setMarks('car', this.d ? [{ ll: this.d.ll, icon: ICONS.car, label: '我的车' }] : [], () => this.tap());
    if ($('pkLine')) { $('pkLine').style.display = this.d ? '' : 'none'; if (this.d) $('pkT').textContent = this.text(); }
  },
  tap() { if (!this.d) return; Ask.show('我的车停在这里', this.text(), [{ t: '发到手机', row: true, run: () => this.send() }, { t: '知道了', pri: true, row: true }]); },
  show() { if (!this.d) { toast('还没有记录停车位置'); return; } Pages.go('map'); setTimeout(() => { MapView.fit([this.d.ll]); this.tap(); }, 400); },
  topic() { return CFG.relayTopic ? CFG.relayTopic + '-car' : ''; },
  async send(quiet) {
    if (!this.d) return;
    if (!CFG.relayTopic) { if (!quiet) toast('要先在设置 → 车辆 开「手机转发」（ntfy）'); return; }
    const ll = this.d.ll, url = 'https://maps.google.com/?q=' + ll[0].toFixed(6) + ',' + ll[1].toFixed(6);
    try {
      const base = (CFG.relayServer || 'https://ntfy.sh').replace(/\/+$/, '');
      await fetch(base + '/' + encodeURIComponent(this.topic()) + '?title=' + encodeURIComponent('我的车停在这里') + '&click=' + encodeURIComponent(url) + '&tags=car', { method: 'POST', body: this.text() + '\n' + url });
      if (!quiet) toast('已发到手机（ntfy 频道 ' + this.topic() + '）', 3000);
    } catch (e) { if (!quiet) toast('发送失败，检查网络'); }
  }
};

renderApps(); updatePlaces(); syncMusicPkg(); renderMedia(); volInit();
setTimeout(() => { try { Hazards.paint(); Parked.paint(); Tolls.paint(); } catch (e) {} }, 1500);
Trip.renderStats(); applyKeepAwake();
const _firstTap = () => { applyKeepAwake(); removeEventListener('pointerdown', _firstTap); }; addEventListener('pointerdown', _firstTap);
applyMode(); boot();
setTimeout(() => Perm.boot(), 600);
GPS.start();
GPS.refreshMode();
$('homeMapSlot').appendChild($('mapEl')); document.body.dataset.page = 'home';
setTimeout(() => { MapView.resize(); Car3D.resize(); }, 80);


