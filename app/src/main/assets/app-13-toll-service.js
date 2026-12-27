/* app.js 拆出来的第 13 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
/* =====================================================================
   收费站改价（行程页）：改了以后经过这个站都用你的价格（Toll.chk，和经过时的弹窗共用）
   可以顺便改正之前记录里这个站的价格；长途按距离收的站标起来，以后不当固定价
   ===================================================================== */
var TollEd = {
  d: null, i: 0,
  open(id, i) {
    const c = Drives.get(id), x = c && c.tolls && c.tolls[i]; if (!x) return;
    this.d = c; this.i = i;
    const others = Drives.list.concat(Drives.cur ? [Drives.cur] : []).filter(o => o !== c && (o.tolls || []).some(t => t.id === x.id)).length;
    const cur = x.p != null ? x.p : x.b != null ? x.b : 0;
    $('teN').textContent = (x.p == null ? '填价：' : '改价：') + x.n;
    $('teS').textContent = [x.b != null ? '资料库写 RM ' + (+x.b).toFixed(2) : '资料库没有这个站的价格', Toll.chk[x.id] && Toll.chk[x.id].p != null ? '你上次改成 RM ' + Toll.chk[x.id].p.toFixed(2) : '', x.r].filter(Boolean).join(' · ');
    $('teIn').value = (+cur).toFixed(2);
    const q = [...new Set([x.b, x.p, 0.5, 1, 1.1, 1.3, 1.6, 2].filter(v => v != null && v > 0).map(v => (+v).toFixed(2)))].slice(0, 5).sort((a, b) => a - b);
    $('teQ').innerHTML = q.map(v => '<button data-teq="' + v + '">' + v + '</button>').join('');
    $('teAll').checked = !!others; $('teAll').disabled = !others; $('teO2').textContent = others ? '也改正之前记录里这个站的价格（另外 ' + others + ' 趟）' : '之前的记录没有经过这个站';
    $('teFar').checked = !!x.far;
    $('teBg').classList.add('show'); $('tollEd').classList.add('show');
    setTimeout(() => { try { $('teIn').focus(); $('teIn').select(); } catch (e) {} }, 60);
  },
  close() { $('teBg').classList.remove('show'); $('tollEd').classList.remove('show'); this.d = null; },
  save() {
    const c = this.d, x = c && c.tolls[this.i]; if (!x) return;
    const v = Math.round(parseFloat($('teIn').value) * 100) / 100;
    if (!isFinite(v) || v < 0 || v > 99) { toast('价格不对，请输入 0 到 99'); return; }
    const far = $('teFar').checked, all = $('teAll').checked && !$('teAll').disabled;
    Toll.chk[x.id] = far ? { ok: 1, far: 1 } : { ok: 1, p: v }; Toll.saveChk();
    let n = 0;
    const fix = t => { t.p = v; t.me = far ? 0 : 1; t.far = far ? 1 : 0; };
    fix(x);
    if (all) Drives.list.concat(Drives.cur ? [Drives.cur] : []).forEach(o => (o.tolls || []).forEach(t => { if (t !== x && t.id === x.id) { fix(t); n++; } }));
    Drives.save(); if (Drives.cur) store.set('driveCur', Drives.cur);
    this.close(); Drives.render();
    toast((far ? '记住了：' + x.n + ' 是长途按距离收费；这次记 RM ' + v.toFixed(2) : '以后 ' + x.n + ' 都用 RM ' + v.toFixed(2)) + (n ? '，也改了之前 ' + n + ' 次' : ''), 3500);
  }
};
$('teCancel').addEventListener('click', () => TollEd.close());
$('teBg').addEventListener('click', () => TollEd.close());
$('teSave').addEventListener('click', () => TollEd.save());
$('teDel').addEventListener('click', () => { const d = $('teIn').value.replace(/\D/g, '').slice(0, -1); $('teIn').value = (parseInt(d || '0', 10) / 100).toFixed(2); });
$('teQ').addEventListener('click', e => { const b = e.target.closest('[data-teq]'); if (b) $('teIn').value = b.dataset.teq; });
/* 输入像提款机：只打数字，最后两位是分（打 130 = 1.30） */
$('teIn').addEventListener('input', () => { const d = $('teIn').value.replace(/\D/g, '').replace(/^0+/, '').slice(-4); $('teIn').value = (parseInt(d || '0', 10) / 100).toFixed(2); });

/* =====================================================================
   保养和路税：机油按里程（GPS 累计）和月份；路税、保险按到期日；每天最多提醒一次，开车时不弹
   ===================================================================== */
var Service = {
  kmSinceOil() {                                   // 对准过总里程就用总里程算（跟仪表对得上），不然用 GPS 累计
    const T = window.Odo ? Odo.total() : null;
    if (T != null && CFG.oilOdoKm != null) return Math.max(0, T - CFG.oilOdoKm);
    return CFG.oilGps != null ? (Drives.odo - CFG.oilGps) / 1000 : null;
  },
  /* 下次换机油的总里程（没对准过总里程回 null） */
  oilNextKm() { return window.Odo && Odo.total() != null && CFG.oilOdoKm != null ? Math.round(CFG.oilOdoKm + (+CFG.oilEveryKm || 10000)) : null; },
  daysTo(iso) { if (!iso) return null; const t = new Date(iso + 'T00:00'); return isFinite(t) ? Math.ceil((t - new Date(Drives.dayKey(Date.now()) + 'T00:00')) / 864e5) : null; },
  oilDaysLeft() { if (!CFG.oilDate) return null; const t = new Date(CFG.oilDate + 'T00:00'); t.setMonth(t.getMonth() + (+CFG.oilEveryMon || 6)); return this.daysTo(Drives.dayKey(t)); },
  items() {
    const out = [], km = this.kmSinceOil(), every = +CFG.oilEveryKm || 10000, od = this.oilDaysLeft();
    if ((km != null && every - km <= 500) || (od != null && od <= 14)) out.push({ k: 'oil', t: '该换机油了', s: [km != null ? '换机油后已开 ' + Math.round(km).toLocaleString() + ' 公里（每 ' + every.toLocaleString() + ' 公里换）' : '', od != null ? (od < 0 ? '已超过 ' + (-od) + ' 天' : '还有 ' + od + ' 天到 ' + (+CFG.oilEveryMon || 6) + ' 个月') : ''].filter(Boolean).join('，') });
    [['roadTax', '路税'], ['insurance', '保险']].forEach(([k, n]) => {
      const d = this.daysTo(CFG[k]); if (d == null || d > 30) return;
      out.push({ k, t: d < 0 ? n + '已经过期 ' + (-d) + ' 天' : d === 0 ? n + '今天到期' : n + '还有 ' + d + ' 天到期', s: '到期日 ' + CFG[k] + (d <= 7 ? '，记得尽快更新' : '') });
    });
    return out;
  },
  status() {
    const km = this.kmSinceOil(), every = +CFG.oilEveryKm || 10000, od = this.oilDaysLeft(), parts = [];
    parts.push(km == null ? '机油：还没设置（换完机油点「刚换了机油」）' : '机油：还可以开 ' + Math.max(0, Math.round(every - km)).toLocaleString() + ' 公里' + (od != null ? ' / ' + Math.max(0, od) + ' 天' : '') + (this.oilNextKm() != null ? '（下次 ' + this.oilNextKm().toLocaleString() + ' km 换）' : ''));
    const r = this.daysTo(CFG.roadTax), i = this.daysTo(CFG.insurance);
    parts.push('路税：' + (r == null ? '没填' : r < 0 ? '已过期' : '还有 ' + r + ' 天')); parts.push('保险：' + (i == null ? '没填' : i < 0 ? '已过期' : '还有 ' + i + ' 天'));
    return parts.join(' · ');
  },
  check() {
    if (CFG.svcRemind === false) return;
    if ((GPSS.fix && (GPSS.fix.speed || 0) * 3.6 > 5) || Nav.state === 'active') return;      // 开车时不弹（开始行程时改用不挡画面的小卡片，见 svc-remind.js）
    const today = Drives.dayKey(Date.now()), told = store.get('svcTold', {});
    const list = this.items().filter(x => told[x.k] !== today); if (!list.length) return;
    list.forEach(x => told[x.k] = today); store.set('svcTold', told);
    const x = list[0];
    Ask.show(x.t, x.s + (list.length > 1 ? '\n另外：' + list.slice(1).map(y => y.t).join('、') : ''), x.k === 'oil'
      ? [{ t: '知道了', row: true }, { t: '看保养', row: true, run: () => this.openPage() }, { t: '已经换了', pri: true, row: true, run: () => this.oilDone() }] : [{ t: '看保养', row: true, run: () => this.openPage() }, { t: '知道了', pri: true, row: true }]);
    $('askS').style.whiteSpace = 'pre-line';
  },
  openPage() { Pages.go('hub', 'set'); Settings.goCard('保养和路税'); },
  oilDone() { CFG.oilGps = Math.round(Drives.odo); const T = window.Odo ? Odo.total() : null; CFG.oilOdoKm = T == null ? null : Math.round(T * 10) / 10; CFG.oilDate = Drives.dayKey(Date.now()); saveCfg(); toast('已记下：今天换了机油', 2500); if ($('svcState')) Settings.refresh(); },
  fillDone() { if (window.FuelState) { if (FuelState.fill()) toast('已记下：刚加满油', 2000); return; } CFG.fillGps = Math.round(Drives.odo); saveCfg(); toast('已记下：刚加满油', 2000); if ($('svcState')) Settings.refresh(); },
  rangeLeft() { if (window.FuelState) return FuelState.rangeKm(); if (CFG.fillGps == null) return null; return (+CFG.tankL || 36) * 100 / (+CFG.fuelCons || 5.5) - (Drives.odo - CFG.fillGps) / 1000; }
};
setTimeout(() => Service.check(), 12000); setInterval(() => Service.check(), 3 * 3600e3);

/* =====================================================================
   按车速调音量：开得越快，音乐自动大声一点（盖过风噪、路噪），慢下来再降回去
   ===================================================================== */
var SpeedVol = {
  boost: 0,
  target(v) {
    const A = ({ 1: 5, 2: 9, 3: 14 })[CFG.speedVolAmt] || 9;
    return v < 45 ? 0 : v < 75 ? Math.round(A * 0.4) : v < 100 ? Math.round(A * 0.75) : A;
  },
  onFix(f) {
    const v = f.speed != null && isFinite(f.speed) ? f.speed * 3.6 : null; if (v == null) return;
    let t = CFG.speedVol && volume > 0 ? this.target(v) : 0;
    if (t < this.boost && CFG.speedVol && volume > 0) t = Math.min(this.boost, this.target(v + 8));   // 往下降时多留 8 km/h，免得在临界速度一直跳
    if (t === this.boost) return;
    this.boost = t; const b = BRIDGE(); if (b && b.setVolume) try { b.setVolume(clamp(volume + t, 0, 100)); } catch (e) {}
  }
};
GPS.onFix(f => { try { SpeedVol.onFix(f); } catch (e) {} });

/* =====================================================================
   疲劳提醒：连续开车 X 小时（设置可调，默认 3 小时；停车 15 分钟以上才算休息过）→ 提醒休息，列出附近 / 前方的休息站
   ===================================================================== */
var Fatigue = {
  c: store.get('fatigue', null), REST: 15 * 60e3,
  CAT: { k: 'rest', n: '休息站', tt: '7395', en: 'rest area', q: 'nwr["highway"~"^(services|rest_area)$"]', ico: '<path d="M4 20V10l8-6 8 6v10M9 20v-6h6v6"/>' },
  onFix(f) {
    const now = f.ts || Date.now(), v = f.speed != null && isFinite(f.speed) ? f.speed * 3.6 : 0;
    if (v > 8) {
      if (!this.c || now - this.c.lastMove > this.REST) this.c = { start: now, lastMove: now, warned: 0 };
      this.c.lastMove = now;
      if (!this._sv || now - this._sv > 60000) { this._sv = now; store.set('fatigue', this.c); }
      const H = +CFG.fatigueH || 0;
      if (H > 0 && now - this.c.start >= H * 3600e3 && now - (this.c.warned || 0) > 30 * 60e3) { this.c.warned = now; store.set('fatigue', this.c); this.warn(now - this.c.start); }
    }
  },
  async warn(ms) {
    const h = Math.floor(ms / 3600e3), m = Math.round(ms % 3600e3 / 60000), dur = h + ' 小时' + (m ? ' ' + m + ' 分' : '');
    chime('over'); sayNow('已经连续开车' + h + '个小时了，找个地方休息一下吧');
    let list = [];
    try {
      const here = TT.here();
      list = Nav.state === 'active' && Nav.pts ? (await Promise.race([Finder.along(this.CAT), new Promise(r => setTimeout(() => r([]), 9000))])).filter(x => x.ahead > 300)
        : here ? (await Promise.race([Finder.near(this.CAT, here, 30000), new Promise(r => setTimeout(() => r([]), 9000))])).map(x => Object.assign(x, { ahead: null, away: haversine(here, x.ll) })).sort((a, b) => a.away - b.away) : [];
    } catch (e) {}
    const btns = list.slice(0, 3).map(x => ({ t: x.name, sub: x.ahead != null ? '前方 ' + fmtDist(x.ahead) : '离你 ' + fmtDist(x.away), run: () => Nav.state === 'active' ? StopAsk.choose(x) : Nav.preview(x.name, x.ll, x.sub || '', x.info) }));
    Ask.show('休息一下吧', '已经连续开车 ' + dur + (btns.length ? '，附近的休息站：' : '，附近没找到休息站'), btns.concat([{ t: '知道了' }]));
  }
};
GPS.onFix(f => { try { Fatigue.onFix(f); } catch (e) {} });

/* =====================================================================
   常去地点建议：按你平常的习惯（同样是平日 / 周末、差不多的钟点、从这附近出发），主页上问「去公司？约 25 分钟」
   ===================================================================== */
var Habits = {
  shown: {}, cur: null,
  guess() {
    const here = TT.here(); if (!here) return null;
    const now = new Date(), wk = now.getDay() % 6 !== 0, hr = now.getHours() + now.getMinutes() / 60, since = Date.now() - 45 * 864e5;
    const near = Drives.list.filter(c => c.start > since && c.endLL && (new Date(c.start).getDay() % 6 !== 0) === wk && haversine(c.startLL, here) < 1500
      && Math.abs((new Date(c.start).getHours() + new Date(c.start).getMinutes() / 60) - hr) <= 1.25);
    const groups = [];
    near.forEach(c => { const g = groups.find(g => haversine(g.ll, c.endLL) < 250); if (g) g.list.push(c); else groups.push({ ll: c.endLL, list: [c] }); });
    const best = groups.filter(g => g.list.length >= 3 && haversine(g.ll, here) > 1000).sort((a, b) => b.list.length - a.list.length)[0];
    if (!best) return null;
    const name = Drives.known(best.ll) || best.list.map(c => c.endName).find(Boolean) || '常去的地方';
    const pl = name === '住宅' && CFG.home ? CFG.home : name === '公司' && CFG.work ? CFG.work : null;
    return { name, ll: pl ? pl.ll : best.ll, n: best.list.length, key: name + '|' + Drives.dayKey(Date.now()) + '|' + now.getHours() };
  },
  async check() {
    if (CFG.habitSuggest === false || Nav.state !== 'idle' || Pages.cur !== 'home' || document.body.classList.contains('embedded')) return;
    if (GPSS.fix && (GPSS.fix.speed || 0) * 3.6 > 30) return;
    const g = this.guess(); if (!g || this.shown[g.key]) return;
    this.shown[g.key] = 1; this.cur = g;
    $('sugIc').innerHTML = ICONS[g.name === '住宅' ? 'home' : g.name === '公司' ? 'work' : 'map'];
    $('sugT').textContent = '去' + g.name + '？'; $('sugS').textContent = '平常这个时间你会去（' + g.n + ' 次）· 正在算路程…';
    $('sugCard').classList.add('show'); clearTimeout(this.t); this.t = setTimeout(() => this.hide(), 45000);
    try {
      const f = GPSS.fix, r = (await Routing.plan([f.lat, f.lng], g.ll, { avoidToll: !!CFG.avoidToll }))[0];
      if (r && this.cur === g) $('sugS').textContent = '约 ' + fmtDur(r.duration) + ' · ' + fmtDist(r.distance) + (r.delay > 180 ? ' · 塞车 +' + Math.round(r.delay / 60) + ' 分' : '') + ' · 平常这个时间你会去';
    } catch (e) { if (this.cur === g) $('sugS').textContent = '平常这个时间你会去（' + g.n + ' 次）'; }
  },
  hide() { $('sugCard').classList.remove('show'); this.cur = null; },
  async go() {
    const g = this.cur; this.hide(); if (!g) return;
    await Nav.preview(g.name, g.ll, '', null);
    if (Nav.state === 'preview' && Nav.routes && Nav.routes.length) Nav.start();
  }
};
$('sugGo').addEventListener('click', () => Habits.go());
$('sugNo').addEventListener('click', () => Habits.hide());
setInterval(() => { try { Habits.check(); } catch (e) {} }, 5 * 60e3);
GPS.onFix(() => { if (!Habits.first) { Habits.first = 1; setTimeout(() => { try { Habits.check(); } catch (e) {} }, 6000); } });

/* =====================================================================
   回家路上顺路提醒：导航目的地是住宅 → 油可能不多（加满后开了多远）、到家时会不会下雨
   ===================================================================== */
var HomeHint = {
  async run() {
    if (!CFG.home || !Nav.dest || haversine(Nav.dest.ll, CFG.home.ll) > 300) return;
    const msgs = [];
    const left = Service.rangeLeft();
    if (left != null && left < Math.max(+CFG.fuelWarn1 || 100, +CFG.fuelWarn2 || 50)) msgs.push('油可能不多了（估计还能开 ' + Math.max(0, Math.round(left)) + ' 公里），路上的油站在地图上');
    try {
      if (!WxPop.data || Date.now() - WxPop.data.at > 30 * 60e3) await WxPop.load();
      const D = WxPop.data && WxPop.data.j, H = D && D.hourly;
      if (H) {
        const arr = new Date(Date.now() + (Nav.duration || 0) * 1000), key = Drives.dayKey(arr) + 'T' + pad2(arr.getHours()) + ':00', i = H.time.indexOf(key);
        if (i >= 0 && (H.precipitation_probability[i] || 0) >= 60) msgs.push('到家时（约 ' + fmtClock(arr) + '）可能会下雨');
      }
    } catch (e) {}
    if (!msgs.length) return;
    toast(msgs.join('；'), 6000); Nav.say(msgs.join('，'));
    if (left != null && left < Math.max(+CFG.fuelWarn1 || 100, +CFG.fuelWarn2 || 50) && !CFG.showFuel) FuelMap.refresh(true);
  }
};

/* =====================================================================
   早上出门卡：早上 5 点到 11 点第一次开 app（上车）时，弹一张卡并读出来：今天天气、会不会下雨、去公司要多久
   ===================================================================== */
var Morning = {
  async check() {
    if (CFG.morningCard === false) return;
    const now = new Date(), today = Drives.dayKey(Date.now());
    if (now.getHours() < 5 || now.getHours() >= 11 || store.get('morningDay', '') === today || !GPSS.fix) return;
    store.set('morningDay', today);
    try { await WxPop.load(); } catch (e) {}
    const D = WxPop.data && WxPop.data.j, parts = [], said = [];
    if (D && D.daily) {
      const lo = Math.round(D.daily.temperature_2m_min[0]), hi = Math.round(D.daily.temperature_2m_max[0]), w = WxPop.TXT[D.daily.weather_code[0]] || '';
      parts.push('今天 ' + lo + '° – ' + hi + '°' + (w ? '，' + w : '')); said.push('今天' + lo + '到' + hi + '度' + (w ? '，' + w : ''));
      const H = D.hourly, P = H.precipitation_probability || [], i0 = Math.max(0, H.time.indexOf(today + 'T' + pad2(now.getHours()) + ':00'));
      const r = P.findIndex((p, i) => i >= i0 && i < i0 + 14 && p >= 60);
      if (r >= 0) { const hh = +H.time[r].slice(11, 13); parts.push('大约 ' + fmtHour(hh) + ' 可能下雨，记得带伞'); said.push(fmtHour(hh) + '左右可能下雨，记得带伞'); }
      else { parts.push('今天应该不会下雨'); }
    }
    let goWork = false;
    if (CFG.work && now.getDay() % 6 !== 0) {
      const f = GPSS.fix;
      if (haversine([f.lat, f.lng], CFG.work.ll) > 1500) try {
        const rt = (await Routing.plan([f.lat, f.lng], CFG.work.ll, { avoidToll: !!CFG.avoidToll }))[0];
        if (rt) { goWork = true; const t = fmtDur(rt.duration); parts.push('去公司约 ' + t + (rt.delay > 180 ? '（塞车多 ' + Math.round(rt.delay / 60) + ' 分钟）' : '，路况正常')); said.push('去公司大约' + t.replace(/\s/g, '') + (rt.delay > 180 ? '，有点塞车' : '')); }
      } catch (e) {}
    }
    if (!parts.length) return;
    const hi = now.getHours() < 10 ? '早安' : '早上好';
    Ask.show(hi + ' ☀', parts.join('\n'), (goWork ? [{ t: '导航去公司', pri: true, run: () => Nav.preview('公司', CFG.work.ll, CFG.work.sub || '', null) }] : []).concat([{ t: '知道了', pri: !goWork }]));
    $('askS').style.whiteSpace = 'pre-line';
    if (CFG.morningVoice !== false) { sayNow(hi + '。' + said.join('。') + '。'); Ask.onHide = shutUp; }   // 按「知道了」/ 点旁边关掉卡片 = 马上停止播报
  }
};
GPS.onFix(() => { if (!Morning.first) { Morning.first = 1; setTimeout(() => { try { Morning.check(); } catch (e) {} }, 4000); } });

/* =====================================================================
   车子小百科：从车主手册整理出来（2017 Perodua Bezza 1.3 1NR-VE 自排、智能钥匙、无 Eco Idle）
   · 不用网络也能查   · 也是给 AI 的参考资料（AI 照这些答，不乱猜）
   ===================================================================== */
const CAR_KB = [
  { t: '我的车', k: '车型 引擎 规格 1.3 1NR 马力 扭力 排量 尺寸 重量', x: '2017 Perodua Bezza 1.3，引擎 1NR-VE：直列 4 缸、1,329 cc、70 kW / 6,000 rpm、121 Nm / 4,000 rpm。自排（AT），智能钥匙按钮发动，没有 Eco Idle 怠速熄火。全长 4,150 × 宽 1,620 × 高 1,510 mm，轴距 2,455 mm，车辆总重 1,335 kg。怠速约 700 rpm。' },
  { t: '加油 / 油箱', k: '油 汽油 油箱 加油 RON95 RON97 油量 油灯 几升', x: '用 RON95 或以上无铅汽油。油箱 36 升。仪表油灯亮 = 剩不到 6.3 升（上坡、转弯可能更早亮），大约还能开 80–100 公里，尽快加油。建议油量不要低于 1/4。' },
  { t: '机油', k: '机油 换油 机油格 滤芯 0W-20 5W-30 几升 多久换', x: '机油 API SN 或以上，0W-20 最省油，5W-30 / 10W-30 也可以。1.3 连机油格一起换要 3.5 升（不换格 3.3 升）。一般驾驶每 10,000 公里或 6 个月换；恶劣驾驶（常塞车、32 °C 以上塞车占一半时间、常短途、多灰尘）每 5,000 公里或 3 个月换。机油格换新；放油螺丝 29.5 N·m 换新垫片。' },
  { t: '保养时间表', k: '保养 服务 维修 时间表 多久 公里 换什么 下次', x: '每 10,000 km / 6 个月：换机油、机油格、放油螺丝垫片；检查轮胎、灯、喇叭、雨刷、煞车踏板、离合、电瓶、冷却液。每 20,000 km：检查皮带、悬挂、转向、煞车片 / 鼓、排气管。每 40,000 km / 24 个月：换空气滤芯、冷却液、煞车油、自排变速箱油（ATF D3-SP）；检查冷却风扇、油管、活性碳罐、车轮定位。火花塞（1.3 铱金）每 100,000 km 换。汽油滤芯每 6 年，燃油蒸发管每 8 年。' },
  { t: '胎压 / 轮胎', k: '胎压 轮胎 气 psi kPa 175/65R14 对调 磨损 换胎 爆胎', x: '轮胎 175/65R14，轮框 14 × 5J。胎压前后都是 36 psi（250 kPa，2.5 kgf/cm²），轮胎冷的时候量；标签贴在司机门边的 B 柱上。每 10,000 km 对调轮胎（前轮直接移到后面，后轮交叉移到前面），对调后重新打气。胎面磨耗记号露出来就要换。新轮胎头 160 公里慢慢开。四个轮胎要同牌子、同尺寸。' },
  { t: '电瓶', k: '电瓶 电池 没电 搭电 电压 34B19L 跳线', x: '电瓶型号 34B19L（12 V）。电瓶在引擎室右前方（司机那边）。电瓶水要在 UPPER 和 LOWER 之间，不够加蒸馏水。引擎没开时不要长时间开灯、开音响。正常电压：引擎开着约 13.5–14.5 V，熄火约 12.4–12.7 V，低于 12.2 V 偏弱。搭电尽量避免（可能弄坏警报系统）；非搭不可：先拆弱电瓶负极，负极夹子夹车身铁架。拆电瓶会清掉引擎和变速箱的学习资料、时钟、收音机设定。' },
  { t: '保险丝盒位置', k: '保险丝 保险丝盒 fuse 哪里 位置', x: '有两个保险丝盒：① 车内主保险丝盒在手套箱后面（乘客那边），要先拆手套箱：钥匙关掉，打开手套箱，往上抬、松开两边卡扣就能拿出来。② 引擎室保险丝 / 继电器盒在电瓶旁边，压卡扣打开盖子。保险丝夹子在盖子里。只能换同样安培的保险丝；换上马上又烧 = 线路有问题，去服务中心。' },
  { t: '车内保险丝（手套箱后面）', k: '保险丝 点烟器 冷气 中控锁 车门锁 雨刷 喇叭 大灯 雾灯 车窗 车内灯 煞车灯 尾灯 除雾 ACC', x: '1 后挡除雾2 5A；2 左雾灯 7.5A；3 右雾灯 7.5A；4 喷水 15A；5 中控锁 15A；6 右近光 15A；7 ECU-B 10A；8 车门锁 15A；9 POWER B 20A；10 冷气 7.5A；11 ECU IG1 7.5A；12 点火 IG1 5A；13 AM1 5A；14 点烟器 SOCKET 15A；15 BACK UP2 5A；16 前雨刷 25A；17 左近光 15A；18 方向盘锁 20A；19 AM2 7.5A；20 ACC 配件 5A；21 右远光 10A；22 车内灯 DOME 5A；23 左远光 10A；24 煞车灯 10A；25 尾灯 10A；26 喇叭 10A；27 后挡除雾 15A；28 电动车窗 30A；29–31 备用 15A / 10A / 5A。' },
  { t: '引擎室保险丝（电瓶旁边）', k: '保险丝 风扇 水箱 冷气压缩机 双闪 汽油泵 启动 方向盘助力 ABS 尾箱灯', x: '1 AM2 30A；2 电动助力转向 EPS 50A（1.3）；3 水箱风扇 30A；4 ABS 40A；5 冷气鼓风 40A；6 引擎 EG 10A；7 ECU IG2 5A；8 启动 7.5A；9 IG/BACK 5A；10 冷气压缩机离合 MGC 10A；11 电子油门 ETCS 10A；12 双闪 10A；13 ABS2 30A；14 喷油 EFI 15A；15 后座电源 15A；16 点火总电 IG MAIN 25A；17 尾箱灯 5A；18 BACK UP 15A；19 汽油泵 10A；20 整合继电器。' },
  { t: '冷气不冷', k: '冷气 不冷 空调 aircond 风扇 不转', x: '先看：① 冷气按钮灯有没有亮、风有没有出来（没风 → 查引擎室 #5 冷气鼓风 40A）。② 有风但不冷 → 查车内 #10 冷气 7.5A、引擎室 #10 冷气压缩机离合 10A、#3 水箱风扇 30A。③ 保险丝都好 → 常见是冷媒不够、压缩机离合器、皮带松、冷凝器脏或风扇坏，要去冷气店检查。皮带每 20,000 km 要检查。' },
  { t: '警告灯（红色要马上处理）', k: '警告灯 灯亮 仪表 油壶 电池灯 水温 煞车灯 ABS 引擎灯 MIL 气囊 安全带 方向盘', x: '机油壶灯 = 机油压力低，马上熄火，否则引擎会坏。电池灯 = 不充电（多半是皮带松 / 断），关电器、熄火检查皮带。水温灯闪 / 红 = 过热，停车别继续开（冷车是蓝色，正常会熄）。(!) 煞车灯 = 煞车油快到 MIN 或 EBD 故障，别继续开。ABS 灯 = ABS 故障；ABS 和煞车灯一起亮 = 煞车可能不稳，马上停到安全的地方。引擎灯（MIL）= 引擎电脑故障，尽快去服务中心。AT 灯 = 自排电脑故障，别继续开。气囊灯 ON 后 6 秒还亮 = 气囊故障。方向盘! 红 = 助力转向故障，黄 = 电压低或过热。(P) = 手煞车还拉着（车速 > 5 km/h 会响）。安全带灯 = 司机没扣（> 20 km/h 会响）。车门灯 = 有门没关好。钥匙灯 = 智能钥匙不在车内或没电。' },
  { t: '仪表上的 Eco 灯 / 显示', k: 'eco 绿叶 关掉 ODO TRIP AVG RANGE 油耗 扳手 保养灯 reset', x: 'Eco 绿叶灯：开得省油时亮（低于 15 km/h 或高于 110 km/h 不亮）。关掉方法：停车，按仪表 reset 键切到 ODO 总里程画面，按住 3 秒进入设定，显示 Eco On，再按住 1 秒变 EcoOFF，等 10 秒自动保存。reset 键轮流显示：ODO → TRIP → AVG 平均油耗 km/L → CFC 瞬间油耗 → RANGE 剩余里程 → 保养提醒。按住 1 秒清零 TRIP / AVG。扳手灯：每 10,000 km 亮，在保养画面按住 3 秒清零（显示 cLEAr）。' },
  { t: '智能钥匙 / 遥控', k: '钥匙 遥控 智能钥匙 没电 电池 CR2032 锁门 开锁 尾箱 找车 紧急', x: '智能钥匙电池 CR2032，约 2 年换（用一字螺丝刀包布撬开）。钥匙在身上：按司机门把按钮锁 / 开（开锁第一下只开司机门，5 秒内再按开全部门）；按尾箱上的按钮开尾箱（钥匙要在 80 cm 内）；按启动钮发动。免钥匙范围约 3 米。遥控：① 锁 ② 开 ③ 按住 1 秒开尾箱 ④ 紧急 / 找车（按住 1 秒喇叭响，按 ①②④ 停，否则 45 秒）。锁门时双闪 1 下、喇叭 1 声；开锁双闪 2 下、喇叭 2 声、车内灯亮 15 秒。开锁后 30 秒没开门会自动锁回。钥匙没电：拉出里面的机械钥匙开门，钥匙贴近启动钮发动。' },
  { t: '警报器', k: '警报 防盗 喇叭乱响 布防', x: '所有门、尾箱、引擎盖关好，用遥控锁门 → 布防（双闪 1 下）。布防后不用遥控开门 / 引擎盖 → 喇叭响 + 双闪 30 秒、车内灯亮。解除：关好门按遥控锁或开，或开到 ON。原厂警告：不要改装警报 / 中控系统。' },
  { t: '倒车雷达', k: '倒车 雷达 哔哔 感应器 sensor', x: '挂倒挡 0.8 秒后开始工作。距离：1.3–1.0 m 慢哔，1.0–0.5 m 快哔，0.5 m 以内长鸣（马上停）。传感器要保持干净；太细、太矮、太靠近保险杠中间上方的东西可能侦测不到。' },
  { t: '冷却液 / 煞车油 / 变速箱油', k: '水箱水 冷却液 coolant 煞车油 刹车油 DOT3 变速箱油 ATF', x: '冷却液：乙二醇防冻液 30%，用蒸馏水稀释；副水箱在 F 和 L 之间；1.3 自排容量 3.1 升；每 40,000 km 换。煞车油：DOT 3（FMVSS116），在 MAX 和 MIN 之间，开封超过 1 年不要用，每 40,000 km 换。自排变速箱油：ATF D3-SP，全量 5.6 升、可换 2.9 升，每 40,000 km 换；在油温 70–90 °C（约开 15 分钟）时看量油尺的 HOT 范围。' },
  { t: '灯泡', k: '灯泡 大灯 近光 远光 方向灯 倒车灯 车牌灯 车内灯 雾灯 坏了', x: '大灯近光 55 W、远光 60 W；位置灯 5 W；前方向灯 21 W；后方向灯 21 W；侧方向灯 5 W（后视镜 LED 款整组换）；倒车灯 16 W；前雾灯 55 W；车牌灯 5 W；车内灯 5 W；尾灯 / 煞车灯 / 高位煞车灯是 LED（坏了换整组）。大灯、方向灯从引擎室里面换（转 45 度拔出）；雾灯从轮弧内衬（拆 3 个扣）换；后组合灯打开尾箱拆 2 螺栓 2 卡扣。不要用手碰灯泡玻璃。' },
  { t: '火花塞 / 皮带 / 空气滤芯', k: '火花塞 点火 皮带 空气滤芯 风格', x: '1.3 火花塞 DENSO SC16HR11（铱金），间隙 1.1 mm，扭力 20 N·m，每 100,000 km 换（每 10,000 km 检查）。皮带（发电机、水泵、冷气）每 20,000 km 检查。空气滤芯每 10,000 km 清洁，40,000 km 换；灰尘多每 5,000 km 清。' },
  { t: '车窗 / 车门 / 引擎盖', k: '车窗 窗口 防夹 儿童锁 引擎盖 开盖 车门 锁', x: '电动窗要 ON 才能动；司机座有车窗锁开关（OFF = 只有司机窗能动）。司机窗按到底自动下，往上拉到底自动上并有防夹。后窗不能全降。后门有儿童锁（LOCK = 只能从外面开）。开引擎盖：拉司机座仪表台下方拉杆，到车头把安全扣往上推，撑杆插进盖子的孔。' },
  { t: '方向盘 / 煞车检查', k: '方向盘 松 煞车 刹车 踏板 手煞车 软 异响', x: '方向盘自由间隙应 < 10 mm。煞车踏板自由行程 0.5–2.0 mm；用力踩下离地板 ≥ 67 mm。手煞车拉 5–7 格。煞车有尖叫声 = 煞车片可能磨完了。煞车变软、踩到底、车子往一边拉 = 马上检查。' },
  { t: '按钮发动 / 熄火', k: '发动 启动 开车 熄火 按钮 start stop 打不着 发不动 ACC ON 方向盘锁 绿灯 橙灯', x: '发动：排挡在 P（或 N），踩住煞车，按钮上的灯变绿就按 ENGINE START STOP。不踩煞车按：OFF → ACC → ON 轮流切换（不在 P 时不能切到 OFF，会停在 ACC）。熄火：车完全停住、排 P、拉手煞车、按按钮，放开煞车后确认按钮灯熄了。发不动：连续发动太多次会发不动，等 10 秒再试；拆过电瓶也要等 10 秒。紧急熄火（开车中）：按住按钮 3 秒以上，或连按 3 次以上（不是紧急不要用）。按钮灯变橙色 = 系统故障，别熄火，直接去服务中心。熄火后开关司机门方向盘会锁；按钮灯绿色一直闪 30 秒 = 方向盘锁打不开，转一下方向盘再按。排挡不在 P 就熄火会停在 ACC，容易把电瓶耗光；ACC 放着约 1 小时会自动 OFF。' },
  { t: '智能钥匙没电怎么发动', k: '钥匙没电 智能钥匙 发不动 感应不到 钥匙灯', x: '智能钥匙电池弱、或感应不到时：① 排挡放 P；② 一直踩住煞车；③ 用智能钥匙去碰 ENGINE START STOP 按钮，直到蜂鸣响、按钮灯变绿；④ 4 秒内按下按钮发动。开门用钥匙里的机械钥匙。之后换 CR2032 电池。' },
  { t: '灯光 / 雨刷开关', k: '大灯 灯 开灯 远光 闪灯 方向灯 雾灯 雨刷 喷水 双闪 除雾 后挡', x: '灯光：方向灯杆末端的旋钮转第一格 = 位置灯、尾灯、车牌灯、仪表灯；第二格 = 加大灯。开大灯时把杆往前推 = 远光，拉回 = 近光；轻拉一下放开 = 闪灯（关着灯也能闪）。司机门打开、钥匙在 OFF / ACC 时灯会自动关。方向灯：杆往上 = 左，往下 = 右；轻推一半放开闪 3 下（变道用）。方向灯闪得特别快 = 有灯泡烧了。雾灯：灯光开第一或第二格时，转杆上的雾灯环到 ON。雨刷（右边杆，ON 才能用）：往上推 MIST 刷一下；往下 INT 间歇（车速越快间隔越短）→ 慢 → 快；往自己拉 = 喷水。喷水不要连续超过 20 秒，水箱空了别喷。后挡除雾：中控面板按钮（ON 才能用），清了就关。双闪：中控上方三角按钮。' },
  { t: '中控按钮 / 电源', k: '中控锁 锁门按钮 前侧雷达 前雷达 点烟器 电源 USB 充电 120W 乘客安全带', x: '中控锁按钮（中控面板）：右边按 = 全部锁，左边按 = 全部开。前侧雷达按钮（有配才有）：按一下开（绿灯、哔一声），再按关。点烟器 / 电源插座在中控下方中间：12 V、最大 120 W，要 ACC 或 ON 才有电；不用时把盖子塞回去。后座 USB 充电口（有配才有）：5 V 2 A，有些手机可能充不了。前座乘客没扣安全带、车速 > 20 km/h 会闪灯响声。' },
  { t: '自排怎么开 / 排挡', k: '排挡 自排 P R N D D4 3 2 换挡 挂挡 倒车 下坡 上坡 kick down 爬坡 排挡锁 推不动 卡住', x: '排挡：P 停车 / 发动 / 拔钥匙；R 倒车；N 空挡（也能发动，但建议用 P）；D4 平常开（1–4 档自动换）；3 下坡引擎煞车、需要加速时（1–3 档）；2 强力引擎煞车（不升过 2 档）。从 P 推出来要踩煞车 + 按排挡按钮。每个档的最高速度（1.3）：2 档 89 km/h、3 档 147 km/h，超过不要降档。冷车刚发动时变速箱油还冷，不会升到 3、4 档，开一阵子就正常。陡坡上坡油门踩到底会 kick down 降档、转速突然升高；下滑路面别突然重踩油门。车完全停住才能换 P 或 R；开车时不要放 N，倒车时不要放 D。手不要一直放在排挡上。排挡推不出 P（电瓶弱时）：踩住煞车，按排挡旁边的「排挡锁释放」按钮，同时推排挡。' },
  { t: '发动前 / 停车 / 斜坡', k: '发动前 停车 泊车 斜坡 手煞车 热车 脚垫 熄火了', x: '发动前：踩煞车、排 P、开到 ON 看警告灯都亮、再发动；冷车别猛踩油门，慢慢开到引擎热。脚垫要放好、扣好扣子，不要叠两张（会卡住油门 / 煞车）。开车中引擎熄了：排 N 再发动。停车：车完全停住 → 踩煞车 → 排 P → 拉手煞车 → 熄火。手煞车：往上拉锁住；放开要先往上提一点、按住拇指按钮再放下；手煞车没放完全、车速 > 5 km/h 会响蜂鸣，长时间拉着开会烧煞车片。斜坡停车：前轮转向路边（上坡有路边石：前轮转离路边；下坡：前轮转向路边），排 P + 拉手煞车，必要时垫轮胎。别停在干草上（排气管很烫）。' },
  { t: '煞车系统 / ABS', k: '煞车 刹车 ABS EBD 踏板震动 异响 煞车片 吱吱声 煞车变重 引擎熄火煞车', x: '双回路煞车：一边坏了另一边还能煞，但要更用力、距离更长，煞车灯会亮。煞车助力用引擎真空：引擎熄火时煞车会很重，要用力踩，排 N 慢慢靠边、开双闪、叫拖车。ABS：急煞时踏板震动、有声音是正常的；用力一直踩住，不要点煞。车速低于 10 km/h ABS 不工作。刚发动开起来时引擎室有一阵声音是 ABS 自检，正常。ABS 灯和煞车灯一起亮不熄 = 急煞时后轮可能锁死、车会不稳，避免急煞，尽快去服务中心。前煞车片磨完时会发出尖叫声（磨损警告片），要马上换煞车片。下长坡不要一直踩煞车，降到 3 或 2 档用引擎煞车。涉水后煞车会变弱：慢慢开、轻踩几次把水烘干。' },
  { t: '省油开法', k: '省油 油耗 怎么开 费油 油钱', x: '手册建议：起步和加速平顺，不要猛加速、急煞；尽量保持同样速度；不要开太快；高速时用最高档；平时做好保养；不要载太重；不要让引擎长时间空转；不需要时关冷气。下坡用 3 档引擎煞车也能省煞车片。' },
  { t: '开车注意（涉水、过热、方向盘重）', k: '涉水 水灾 积水 方向盘重 EPS 侧风 熄火 引擎过热', x: '积水比轮框下缘还深就不要过；过水要慢。侧风大、路烂要慢开。电动助力转向（EPS）只在引擎开着时有作用，熄火后方向盘会很重；EPS 有问题去服务中心。不要把脚放在煞车踏板上开车（会过热）。我的车没有 Eco Idle（怠速熄火），停红灯引擎本来就不会熄。' }
];
/* 调 Gemini（问车子、中文地名都用这个）：
   遇到 503 / 500 这类「Google 那边暂时忙不过来」，先等一下再试一次，还不行就换下一个模型；429（额度）直接换模型；404（模型名不能用）跳过；
   总共不超过 deadline 毫秒。成功 → { text }；失败 → { err, status }；没填密钥 → null */
/* 有没有可以用的 AI（Gemini 或 Groq 填了其中一个） */
function aiOn() { return !!((CFG.geminiKey || '').trim() || altAiOn()); }
function altAiOn() { return !!((CFG.groqKey || '').trim() || (CFG.ghKey || '').trim()); }
/* 备用 AI：先 Groq（有填的话），再 GitHub Models */
async function altCall(body, opt) {
  opt = opt || {}; const t0 = Date.now(), dl = opt.deadline || 15000;
  let r = null;
  if ((CFG.groqKey || '').trim()) { r = await groqCall(body, opt); if (r && r.text) return r; }
  if ((CFG.ghKey || '').trim()) { const g = await ghCall(body, Object.assign({}, opt, { deadline: Math.max(6000, dl - (Date.now() - t0)) })); if (g && g.text) return g; r = r || g; }
  return r;
}
/* Gemini 格式 → OpenAI 格式的对话 */
function oaMsgs(body) {
  const msgs = [], sys = body.systemInstruction && (body.systemInstruction.parts || []).map(x => x.text || '').join('\n');
  if (sys) msgs.push({ role: 'system', content: sys });
  (body.contents || []).forEach(c => msgs.push({ role: c.role === 'model' ? 'assistant' : 'user', content: (c.parts || []).map(x => x.text || '').join('\n') }));
  return msgs;
}
/* GitHub Models（免费，用 GitHub 的 token，不用绑卡；每天有次数上限，用完自动不用） */
async function ghCall(body, opt) {
  const key = (CFG.ghKey || '').trim(); if (!key) return null;
  const gc = body.generationConfig || {}, t0 = Date.now(), deadline = (opt && opt.deadline) || 15000;
  let last = null;
  for (const m of ['openai/gpt-4.1-mini', 'openai/gpt-4o-mini']) {
    const left = deadline - (Date.now() - t0); if (left < 1500) break;
    try {
      const r = await xfetch('https://models.github.ai/inference/chat/completions', { method: 'POST', ms: Math.min(15000, left),
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ model: m, messages: oaMsgs(body), temperature: gc.temperature != null ? gc.temperature : 0.4, max_tokens: gc.maxOutputTokens || 800 }) });
      if (r.status === 401 || r.status === 403) return { err: 'GitHub token 不对（要勾 Models 权限）', status: r.status };
      if (!r.ok) { last = { err: r.status === 429 ? 'GitHub 今天的次数用完了' : 'GitHub AI 忙不过来（' + r.status + '）', status: r.status }; continue; }
      const j = r.json(), text = String((((j.choices || [])[0] || {}).message || {}).content || '').trim();
      if (text) return { text, by: 'github' };
      last = { err: 'GitHub AI 没有回答' };
    } catch (e) { last = { err: navigator.onLine === false ? '没有网络' : 'AI 没回应' }; }
  }
  return last;
}
/* 问 AI：先问 Gemini；没填 Gemini 密钥、额度用完、太忙、出错 → 自动改问 Groq（填了 Groq 密钥才会），用的人感觉不到切换 */
async function gemCall(body, opt) {
  opt = opt || {};
  const t0 = Date.now(), r = await gemOnly(body, opt);
  if (r && r.text) return r;
  if (!altAiOn()) return r;
  const left = (opt.deadline || 25000) - (Date.now() - t0);
  const g = await altCall(body, Object.assign({}, opt, { onPart: null, deadline: Math.max(left, Math.min(opt.deadline || 25000, 12000)) }));
  return g && g.text ? g : (r || g);
}
/* Groq（OpenAI 一样的接口）：把 Gemini 格式的问题转过去 */
async function groqCall(body, opt) {
  const key = (CFG.groqKey || '').trim(); if (!key) return null;
  const msgs = [];
  const sys = body.systemInstruction && (body.systemInstruction.parts || []).map(x => x.text || '').join('\n');
  if (sys) msgs.push({ role: 'system', content: sys });
  (body.contents || []).forEach(c => msgs.push({ role: c.role === 'model' ? 'assistant' : 'user', content: (c.parts || []).map(x => x.text || '').join('\n') }));
  const gc = body.generationConfig || {}, t0 = Date.now(), deadline = (opt && opt.deadline) || 15000;
  let last = null;
  for (const m of ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']) {
    const left = deadline - (Date.now() - t0); if (left < 1500) break;
    try {
      const r = await xfetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', ms: Math.min(15000, left),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ model: m, messages: msgs, temperature: gc.temperature != null ? gc.temperature : 0.4, max_tokens: gc.maxOutputTokens || 800 }) });
      if (r.status === 401 || r.status === 403) return { err: 'Groq 密钥不对', status: r.status };
      if (!r.ok) { last = { err: r.status === 429 ? 'Groq 额度也用完了' : 'Groq 忙不过来（' + r.status + '）', status: r.status }; continue; }
      const j = r.json(), text = String((((j.choices || [])[0] || {}).message || {}).content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      if (text) return { text, by: 'groq' };
      last = { err: 'Groq 没有回答' };
    } catch (e) { last = { err: navigator.onLine === false ? '没有网络' : 'AI 没回应' }; }
  }
  return last;
}
const noThink = new Set();                                   // 不接受「关掉思考」的模型
async function gemOnly(body, opt) {
  opt = opt || {};
  const key = (CFG.geminiKey || '').trim(); if (!key) return null;
  const models = [CFG.geminiModel, 'gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'].filter((m, i, a) => m && a.indexOf(m) === i);
  const t0 = Date.now(), deadline = opt.deadline || 25000, wait = ms => new Promise(r => setTimeout(r, ms));
  let last = null;
  for (const m of models) {
    for (let k = 0; k < (opt.retryMs ? 2 : 1); k++) {
      const left = deadline - (Date.now() - t0);
      if (left < 1500) return last || { err: 'AI 没回应' };
      let r, ctl, to;
      // 关掉「先思考再回答」：车上问的问题不用深思，省 2–4 秒（这个模型不接受就不带再问一次）
      const useBody = noThink.has(m) ? body : Object.assign({}, body, { generationConfig: Object.assign({}, body.generationConfig || {}, { thinkingConfig: { thinkingBudget: 0 } }) });
      const stream = !!opt.onPart && typeof ReadableStream !== 'undefined';
      try {
        ctl = new AbortController(); to = setTimeout(() => ctl.abort(), Math.min(opt.timeout || 20000, left));
        if (opt.signal) { if (opt.signal.aborted) return { err: '取消了' }; opt.signal.addEventListener('abort', () => ctl.abort()); }
        r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(m) + (stream ? ':streamGenerateContent?alt=sse&key=' : ':generateContent?key=') + encodeURIComponent(key), {
          method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(useBody) });
        if (!stream) clearTimeout(to);
      } catch (e) {
        clearTimeout(to);
        if (opt.signal && opt.signal.aborted) return { err: '取消了' };
        if (navigator.onLine === false) return { err: '没有网络' };
        last = { err: 'AI 没回应' }; break;                                  // 超时 / 断线：换下一个模型
      }
      if (r.status === 400 && !noThink.has(m)) { clearTimeout(to); noThink.add(m); k--; continue; }   // 不接受关思考：同一个模型不带再问
      if (r.status === 404) { clearTimeout(to); break; }                      // 这个模型名不能用：换下一个
      if (stream && r.ok && r.body) {
        // 边收边交出去：第一句一到就可以开始念
        let text = '', buf = '';
        try {
          const rd = r.body.getReader(), dec = new TextDecoder();
          for (;;) {
            const { value, done } = await rd.read(); if (done) break;
            buf += dec.decode(value, { stream: true });
            let i; while ((i = buf.indexOf('\n')) >= 0) {
              const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
              if (!line.startsWith('data:')) continue;
              try { const j = JSON.parse(line.slice(5)), ps = (((j.candidates || [])[0] || {}).content || {}).parts || []; const add = ps.filter(x => !x.thought).map(x => x.text || '').join(''); if (add) { text += add; opt.onPart(text); } } catch (e) {}
            }
          }
        } catch (e) { if (opt.signal && opt.signal.aborted) return { err: '取消了' }; }
        clearTimeout(to);
        text = text.trim(); if (text) return { text };
        last = { err: 'Gemini 没有回答' }; break;
      }
      clearTimeout(to);
      if (r.status === 429 || r.status >= 500) {
        last = { err: r.status === 429 ? '今天的免费额度用完了' : 'Gemini 忙不过来（' + r.status + '）', status: r.status };
        if (r.status !== 429 && k === 0 && opt.retryMs) { await wait(opt.retryMs); continue; }   // 等一下再试一次
        break;                                                                // 换下一个模型
      }
      if (!r.ok) return { err: r.status === 400 || r.status === 403 ? 'Gemini 密钥不对' : 'Gemini 出错（' + r.status + '）', status: r.status };
      try {
        const j = await r.json(), parts = (((j.candidates || [])[0] || {}).content || {}).parts;
        const text = (parts || []).filter(x => !x.thought).map(x => x.text || '').join('').trim();
        if (text) return { text };
      } catch (e) { /* 回来的不是 JSON：当作没回答 */ }
      last = { err: 'Gemini 没有回答' }; break;
    }
  }
  return last || { err: 'Gemini 模型不可用' };
}

/* =====================================================================
   本地回答：app 自己就有的资料（时间、油、保养、今天开了多少、电压、胎压、还多久到），不问 AI，没网也行、马上答
   ===================================================================== */
var LocalAns = {
  /* 打招呼：「在吗」「你好」「喂」——不问 AI，马上回答，然后接着听你要问什么 */
  greet(t) { return /^(你|小车|车子)?(在吗|在不在|在嘛|在么|在没)$|^(喂+|你好|您好|哈喽|嗨|hello|hi|hey)(啊|呀|吗)?$/i.test(String(t || '').replace(/[，。！？、,.!?\s]/g, '')); },
  answer(raw) {
    const t = String(raw || '').replace(/[，。！？、,.!?\s]/g, '');
    if (!t) return null;
    if (this.greet(t)) return ['在，请说', '我在，你说', '在的，请讲'][Math.floor(Math.random() * 3)];
    const d = new Date(), hm = (d.getHours() < 12 ? '上午' : '下午') + ((d.getHours() % 12) || 12) + '点' + (d.getMinutes() ? d.getMinutes() + '分' : '');
    if (/^(现在)?几点了?$|现在几点|现在(是)?什么时间|现在时间/.test(t)) return '现在' + hm;
    if (/今天几号|今天(是)?几月几号|今天(是)?星期几|今天礼拜几|今天(的)?日期/.test(t)) return '今天是' + (d.getMonth() + 1) + '月' + d.getDate() + '日，星期' + '日一二三四五六'[d.getDay()];
    if (/(还)?剩(下)?多少油|油(还)?(够不够|够吗|剩多少)|还能(开|跑)多(远|少公里)|油量(多少|还有多少)?$/.test(t)) {
      let rl = null; try { rl = Service.rangeLeft(); } catch (e) {}
      const fp = Obd && Obd.fresh && Obd.fresh() && Obd.d && Obd.d.fuel != null ? Math.round(Obd.d.fuel) : null;
      if (fp != null) return '油箱大约还有百分之' + fp + (rl != null ? '，估计还能开' + Math.max(0, Math.round(rl)) + '公里' : '');
      if (rl != null) return '按开的路程算，估计还能开' + Math.max(0, Math.round(rl)) + '公里';
      return '还算不出来：在设置的「油耗和油钱」填一下现在还能跑多少公里，或加满油时按「刚加满油」，之后就能估计';
    }
    if (/(下次|什么时候|几时|还有多久).*(保养|换机油|换油|路税|保险)|(保养|换机油|换油|路税|保险).*(什么时候|几时|还有多久|到期|还剩)/.test(t)) {
      try { return '保养状况：' + Service.status().replace(/[·｜|]/g, '，'); } catch (e) { return null; }
    }
    if (/今天(开|跑|走|驾驶)了?(多少|几)(公里|km)?|今天.*(里程|路程)/.test(t)) {
      try {
        const k = Drives.dayKey(Date.now()); let m = Drives.list.filter(x => Drives.dayKey(x.start) === k).reduce((a, x) => a + (x.dist || 0), 0);
        if (Drives.cur && Drives.dayKey(Drives.cur.start) === k) m += Drives.cur.dist || 0;
        return m < 100 ? '今天还没开什么路' : '今天开了大约' + (m / 1000).toFixed(m < 10000 ? 1 : 0) + '公里';
      } catch (e) { return null; }
    }
    if (/电瓶|电池电压|电压(多少|几伏|正常吗)?$|电压多少/.test(t) && !/平板/.test(t)) {
      const v = Obd && Obd.fresh && Obd.fresh() && Obd.d && Obd.d.volt != null ? +Obd.d.volt : S.volt;
      return v != null ? '电瓶电压' + (+v).toFixed(1) + '伏' + (v < 11.8 ? '，有点低，要注意' : v > 15.2 ? '，偏高，可能是充电有问题' : '，正常') : '读不到电压：要接 OBD 插头或 ESP32 才知道';
    }
    if (/^胎压|胎压(多少|怎样|正常吗|几多)/.test(t)) {
      const T = S.tires || {}, N = { fl: '左前', fr: '右前', rl: '左后', rr: '右后' }, ks = Object.keys(N).filter(k => T[k] != null);
      return ks.length ? ks.map(k => N[k] + Math.round(T[k])).join('，') + '，标准是36' : '读不到胎压：要装蓝牙胎压传感器';
    }
    if (/(还有|还要)?多(远|少公里)才?到|还有几公里|几点(会)?到|还要多久(到)?$/.test(t) && Nav.state === 'active') return '还有' + String($('etaS').textContent).replace('·', '，大约') + '，预计' + $('etaT').textContent + '到';
    return null;
  }
};

var CarAsk = {
  norm(x) { return String(x || '').toLowerCase().replace(/\s+/g, ''); },
  /* 小百科（不用网络）：按关键字找最相关的一段 */
  local(q) {
    const t = this.norm(q); if (!t) return null;
    // 单字关键字（气、油、灯、锁…）光靠它不算：「天气」「油价」都会撞上；句子里要有明确的车词（或 档 / 挡）才算
    const strong = this.carWords.test(q) || /档|挡/.test(q);
    let best = null;
    CAR_KB.forEach(sec => {
      let sc = 0;
      sec.k.split(' ').forEach(w => { if (!w || !t.includes(w.toLowerCase())) return; if ([...w].length === 1 && !strong) return; sc += w.length >= 3 ? 3 : 2; });
      if (t.includes(this.norm(sec.t).replace(/[\/（）()]/g, ''))) sc += 3;
      if (sc > 0 && (!best || sc > best.sc)) best = { sec, sc };
    });
    return best && best.sec;
  },
  /* 长的一段（例如保险丝表）只挑跟问题有关的那几句先读 */
  snippet(q, sec) {
    const t = this.norm(q), parts = sec.x.split(/[；。]/).map(x => x.trim()).filter(Boolean);
    const words = sec.k.split(' ').filter(w => w && t.includes(w.toLowerCase()) && !/保险丝|灯|仪表|哪里|位置/.test(w));
    const hit = words.length ? parts.filter(x => words.some(w => x.includes(w))) : [];
    return hit.length && hit.length < parts.length ? hit.join('；') : '';
  },
  carWords: /车|引擎|机油|油箱|汽油|胎|轮|电瓶|电池|保险丝|冷气|空调|灯|仪表|煞车|刹车|刹|方向盘|钥匙|遥控|警报|雷达|保养|换油|水箱|冷却|变速箱|火花塞|皮带|滤芯|雨刷|车窗|车门|尾箱|引擎盖|异响|坏了|eco/i,
  isQuestion(q) { return /[吗呢？?]|怎么|为什么|什么|哪|多少|几|是不是|要不要|可以|如何|怎样|坏了|不冷|不动|没电|亮了/.test(q); },
  hist: [],                                                       // 最近几轮问答（10 分钟内），让你可以追问「那它呢」
  worth(raw) { const x = String(raw || '').replace(/[，。！？、,.!?\s]/g, ''); return x.length >= 2 && !/^(嗯|啊|哦|呃|喂|哈|哎)+$/.test(x); },   // 太短 / 只是语气词的不问 AI
  driving() { const f = GPSS.fix; return !!(f && f.speed != null && f.speed * 3.6 > 8); },
  /* 只发跟问题有关的：时间每次都给；位置 / 导航 / 天气只在问到地方、路、天气时才给；车子的资料只在问车子时才给 */
  ctx(q) {
    const out = [], d = new Date(), wantPlace = /哪里|附近|这里|这边|位置|地方|哪个|路|多远|多久|导航|到|天气|下雨|热|冷|吃|买|找|去/.test(q || ''), wantCar = this.carWords.test(q || '') || /档|挡|油|保养|电压|胎/.test(q || '');
    try {
      out.push('平板时间 ' + d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 星期' + '日一二三四五六'[d.getDay()] + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()));
      const f = GPSS.fix;
      if (f && wantPlace) { const pl = WxPop.place || ''; out.push('现在位置：' + (pl ? pl + '，' : '') + '纬度 ' + f.lat.toFixed(3) + '、经度 ' + f.lng.toFixed(3)); }
      if (wantPlace && Nav.state === 'active' && Nav.dest) out.push('正在导航去「' + Nav.dest.name + '」，预计 ' + $('etaT').textContent + ' 到，还有 ' + String($('etaS').textContent).replace('·', '，'));
      const w = Weather.last; if (w && wantPlace) out.push('室外现在 ' + Math.round(w.t) + '°C' + (WxPop.TXT[w.code] ? '，' + WxPop.TXT[w.code] : ''));
    } catch (e) {}
    if (wantCar) try {
      out.push('GPS 累计里程 ' + Math.round(Drives.odo / 1000) + ' 公里（app 开着时才记，不等于仪表 ODO）');
      out.push('保养状况：' + Service.status());
      const rl = Service.rangeLeft(); if (rl != null) out.push('估计还能开 ' + Math.max(0, Math.round(rl)) + ' 公里');
      if (GPSS.fix && GPSS.fix.speed != null) out.push('现在车速 ' + Math.round(GPSS.fix.speed * 3.6) + ' km/h');
      if (S.volt != null) out.push('电瓶电压 ' + S.volt + ' V'); if (S.temp != null) out.push('车内温度 ' + S.temp + ' °C');
      if (S.tires) out.push('胎压 psi：' + JSON.stringify(S.tires));
    } catch (e) {}
    return out.join('；');
  },
  /* 手册里跟问题最有关的几段（最多 3 段），不再整本发出去 */
  topSecs(q, n) {
    const t = this.norm(q);
    return CAR_KB.map(sec => {
      let sc = 0; sec.k.split(' ').forEach(w => { if (w && t.includes(w.toLowerCase())) sc += [...w].length >= 2 ? ([...w].length >= 3 ? 3 : 2) : 1; });
      if (t.includes(this.norm(sec.t).replace(/[\/（）()]/g, ''))) sc += 3;
      return { sec, sc };
    }).filter(x => x.sc >= 2).sort((a, b) => b.sc - a.sc).slice(0, n || 3).map(x => x.sec);
  },
  sys(q) {
    const carish = this.carWords.test(q || '') || /档|挡/.test(q || ''), secs = carish ? this.topSecs(q, 3) : [];
    return '你是车上平板 app「Bezza Dash」里的语音助手。车主一边开车一边用语音跟你说话，你的回答会被读出来。用简体中文、口语，先给结论，不要用表格、星号、井号和编号符号。'
      + (this.driving() ? '\n现在车正在开，回答最多 3 句，越短越好。' : '\n车现在停着，回答最多 8 句。')
      + '\n语音识别有时会听错字：句子不通顺时，按最可能的意思理解；实在不确定就简短地问一句。'
      + '\n你不能上网，不知道实时信息（新闻、股价、店的营业时间、路况）。被问到这类，直接说查不到，并给建议（天气可以说「今天天气」，路况可以打开地图的路况图层），不要乱编。下面【现况】是 app 读到的真实数据，可以直接用。'
      + '\n\n【如果问的是车主这台车】2017 Perodua Bezza 1.3（1NR-VE）自排、智能钥匙、无 Eco Idle，在马来西亚。优先依照下面的车主手册资料回答，引用具体数字（保险丝号码和安培、容量、胎压等）。手册没写的，可以用一般汽车常识回答，但要说「手册没写，一般来说…」。涉及安全（煞车、红色警告灯、过热、机油压力）要先叫他停到安全地方。不确定就说不确定，建议去 Perodua 服务中心或修车师傅检查。不要编造手册没有的数字。'
      + '\n【如果问的是别的日常问题】（知识、翻译、算数、生活建议、马来文 / 英文 / 华文等）直接用你的知识回答，不用提手册。'
      + (secs.length ? '\n\n【车主手册里跟这个问题有关的部分】\n' + secs.map(s => '## ' + s.t + '\n' + s.x).join('\n') : carish ? '\n\n（手册里没有直接相关的部分，用一般汽车常识回答，并说明手册没写）' : '')
      + '\n\n【你也可以直接操作车机】如果车主是要车机「做事」（放歌、切歌、音量、导航、找附近、路况、亮度、日夜模式、锁车开锁、尾箱、开 app 等），不要回答文字，只回一行：'
      + '\nCMD: 标准指令（要做两件事就用「；」隔开，例如 CMD: 回家；附近油站）'
      + '\n标准指令只能用下面这些写法（尖括号换成实际内容）：' + this.CMDS
      + '\n例子：「来点周杰伦的歌」→ CMD: 播放 周杰伦；「我想听彩虹那首」→ CMD: 播放 彩虹；「好闷，放点轻松的」→ CMD: 播放 轻松的歌；「声音太小了听不到」→ CMD: 音量大；「我要去 KLCC」→ CMD: 导航去 KLCC；「肚子饿了」→ CMD: 附近餐厅；「车快没油了」→ CMD: 附近油站；「锁一下车」→ CMD: 锁车'
      + '\n车主平常的说法（和这句最像的几条）：' + Phrases.examples(q, 12).join('；')
      + '\n只有明确要做事才用 CMD；问问题、聊天、要建议就照常用文字回答，不要加 CMD。'
      + '\n\n【现况】' + this.ctx(q);
  },
  CMDS: '播放 <歌名 歌手>｜播放｜暂停｜下一首｜上一首｜现在放的是什么歌｜音量调到 <0-100>｜音量大｜音量小｜静音｜导航去 <地点>｜回家｜去公司｜开始导航｜结束导航｜还要多久｜还有多远｜下一个路口怎么走｜全程路线｜避开收费｜走收费｜分享到达时间｜附近油站｜附近停车场｜附近餐厅｜附近咖啡｜附近酒店｜附近超市｜附近提款机｜路上加个油站｜目的地附近停车场｜我的车停在哪｜天气｜打开雨云｜关闭雨云｜打开路况｜关闭路况｜打开地图｜收起地图｜全屏地图｜放大地图｜缩小地图｜我的位置｜夜间模式｜白天模式｜屏幕亮一点｜屏幕暗一点｜回主页｜打开设置｜看行程｜倒车摄像头｜锁车｜开锁｜打开尾箱｜开灯｜风扇｜找车｜打开 <app 名字>｜记录坑洞｜记录警察｜检查更新',
  /* 免费 Gemini（填了密钥才用）；503 重试、换模型都在 gemCall 里；没网 / 没密钥 / 额度用完 → 退回小百科 */
  async ai(q, alts, onPart) {
    if (!aiOn()) return null;
    this.hist = this.hist.filter(h => Date.now() - h.at < 10 * 60e3);
    const alt = (alts || []).filter(x => x && x !== q).slice(0, 2);
    const contents = [];
    this.hist.forEach(h => { contents.push({ role: 'user', parts: [{ text: h.q }] }, { role: 'model', parts: [{ text: h.a }] }); });
    contents.push({ role: 'user', parts: [{ text: alt.length ? q + '\n（语音识别的其他可能：' + alt.join(' / ') + '）' : q }] });
    const r = await this.race({ systemInstruction: { parts: [{ text: this.sys(q) }] }, contents, generationConfig: { temperature: 0.4, maxOutputTokens: 1000 } }, onPart);
    if (r && r.text) {
      const out = r.text.replace(/\*\*/g, '').replace(/^#+\s*/gm, '');
      this.hist.push({ q, a: out.slice(0, 600), at: Date.now() }); if (this.hist.length > 4) this.hist.shift();
      return { text: out, by: r.by };
    }
    return r;
  },
  /* 先问 Gemini（边收边念）；3 秒还没开始回答、或出错 → 同时问备用的（Groq / GitHub），谁先答用谁 */
  race(body, onPart) {
    const hasGem = !!(CFG.geminiKey || '').trim(), hasAlt = altAiOn();
    if (!hasGem) return altCall(body, { deadline: 15000 });
    return new Promise(resolve => {
      let done = false, live = false, altOn = false, gemEnd = false, altEnd = false, gemR = null, altR = null, t = 0;
      const ctl = new AbortController();
      const fin = r => { if (done) return; done = true; clearTimeout(t); resolve(r); };
      const settle = () => { if (gemEnd && (!altOn || altEnd)) fin(gemR && gemR.text ? gemR : altR && altR.text ? altR : (gemR || altR)); };
      const goAlt = () => {
        if (altOn || !hasAlt || done) return; altOn = true;
        altCall(body, { deadline: 12000 }).then(r => { altEnd = true; altR = r; if (r && r.text && !live && !(gemR && gemR.text)) { ctl.abort(); fin(r); } else settle(); });
      };
      t = setTimeout(() => { if (!live) goAlt(); }, 3000);
      gemOnly(body, { deadline: 20000, timeout: 15000, retryMs: 1200, signal: ctl.signal, onPart: onPart ? (x => { if (done && !live) return; live = true; onPart(x); }) : null })
        .then(r => { gemEnd = true; gemR = r; if (r && r.text) fin(r); else { goAlt(); settle(); } });
    });
  },
  /* 边收边念：每凑够一句就念（第一句马上念，后面的排队接着念） */
  ttsPend: 0, ttsAt: 0, streaming: false,
  speaker() {
    const lim = this.driving() ? 400 : 800;
    return { said: 0, n: 0, spoken: 0, feed(full, fin) {
      const rest = String(full).slice(this.said); if (!rest) return;
      let cut = -1;
      if (fin) cut = rest.length;
      else { const m = rest.match(/^[\s\S]*?[。！？!?；;\n]/); if (m) cut = m[0].length; else if (rest.length > 60) { const c = rest.lastIndexOf('，'); if (c > 10) cut = c + 1; } }
      if (cut <= 0) return;
      let chunk = rest.slice(0, cut); this.said += cut;
      const room = lim - this.spoken; if (room <= 0) return;
      chunk = chunk.replace(/\*\*/g, '').replace(/^#+\s*/gm, '').replace(/[•*#]/g, '').trim().slice(0, room); if (!chunk) return;
      this.spoken += chunk.length; CarAsk.ttsAt = Date.now();
      if (this.n++ === 0) { CarAsk.ttsPend = 1; sayNow(chunk); } else { CarAsk.ttsPend++; sayAdd(chunk); }
    } };
  },
  async ask(q, raw, alts) {
    Voice.box('正在想…', '「' + (raw || q) + '」', false);
    AIGlow.set('think', 30000);
    const carish = this.carWords.test(q) || /档|挡/.test(q);
    const loc = this.local(q);
    const sp = this.speaker(), my = this.askN = (this.askN || 0) + 1;
    this.streaming = true; this.ttsPend = 0;
    let r;
    try {
      r = await this.ai(q, alts, txt => {
        if (this.askN !== my) return;
        const head = String(txt).trimStart();
        if (head.length < 4 && /^C?M?D?$/i.test(head)) return;              // 还看不出是不是指令：先不念
        if (/^CMD\s*[:：]/i.test(head)) return;                              // 是指令：不念出来
        if (!sp.n) { AIGlow.set('speak', 60000); Voice.box('「' + (raw || q) + '」', '正在回答… · 点答案就停', false); }
        sp.feed(txt, false);
      });
    } finally { this.streaming = false; }
    if (this.askN !== my) return;
    if (r && r.text && /^\s*CMD\s*[:：]/i.test(r.text)) { this.runCmd(r.text, raw || q); return; }   // AI 说要做事：照标准指令执行
    if (r && r.text) {
      this.show(q, r.text, (carish ? 'AI 回答（参考车主手册）' : 'AI 回答') + (r.by === 'github' ? ' · GitHub' : r.by === 'groq' ? ' · Groq' : ''), carish ? '问车子' : '问 AI');
      Voice.follow = { at: Date.now() };
      if (sp.n) { const n0 = sp.n; sp.feed(r.text, true); if (sp.n === n0 && this.ttsPend <= 0) { try { AIGlow.speakDone(); Voice.onTtsDone(); } catch (e) {} } }   // 早就念完了：直接开始听追问
      else { AIGlow.set('speak', 2500 + Math.min(r.text.length, this.driving() ? 400 : 800) * 300); this.ttsPend = 0; sayNow(r.text.replace(/\*\*/g, '').replace(/[•*#]/g, '').slice(0, this.driving() ? 400 : 800)); }
      Voice.box('「' + (raw || q) + '」', '答案在上面，已读出来 · 点答案就停', false, 3000);
      return;
    }
    if (loc) {
      const sn = this.snippet(q, loc);
      this.show(q, (sn ? sn + '\n\n— ' + loc.t + ' 全部 —\n' : '') + loc.x, '车子小百科 · ' + loc.t + (r && r.err ? '（' + r.err + '，用手册回答）' : aiOn() ? '' : '（没填 Gemini 密钥，用手册回答）'));
      AIGlow.set('speak', 6000); sayNow(sn ? loc.t + '：' + sn : loc.t + '。' + loc.x.slice(0, 260)); Voice.box('「' + (raw || q) + '」', '找到：' + (sn || loc.t).slice(0, 40), false, 3500); return;
    }
    AIGlow.set(''); Voice.box('没找到答案', (r && r.err ? r.err + '；' : '') + (carish || !r ? '手册里没有「' + (raw || q) + '」，换个说法试试' : '稍后再问一次'), false, 4000);
  },
  /* 执行 AI 回的标准指令（用和语音指令同一套，锁车 / 开锁照样要你确认） */
  runCmd(text, raw) {
    AIGlow.set('');
    const cmds = String(text).replace(/^\s*CMD\s*[:：]\s*/i, '').split(/[；;\n]+/).map(x => x.replace(/^CMD\s*[:：]\s*/i, '').trim()).filter(Boolean).slice(0, 3);
    let ok = 0;
    cmds.forEach((c, i) => setTimeout(() => { if (Voice.tryCmd(c)) ok++; else if (i === cmds.length - 1 && !ok) Voice.box('没听懂', '「' + raw + '」· 说「帮助」看能说什么', false, 3500); }, i * 900));
    try { NavLog.add('say', 'AI 指令：' + cmds.join('；')); } catch (e) {}
  },
  show(q, text, src, title) {
    NavSheet.open('carkb', title || '问车子');
    $('nsBody').innerHTML = '<div class="kbq">「' + esc(q) + '」</div><div class="kba">' + esc(text).replace(/\n/g, '<br>') + '</div><div class="kbs">' + esc(src) + '</div>'
      + '<div class="kbx"><button class="pbtn" data-kball="1">翻小百科</button></div>';
  },
  browse(open) {
    NavSheet.open('carkb', '车子小百科');
    $('nsBody').innerHTML = '<div class="kbs" style="margin:0 0 1vh">2017 Bezza 1.3 自排 · 从车主手册整理' + (aiOn() ? ' · 用语音问会先问 AI' : '') + '</div>'
      + CAR_KB.map((s, i) => '<details class="kbi"' + (open === i ? ' open' : '') + '><summary>' + esc(s.t) + '</summary><div>' + esc(s.x) + '</div></details>').join('');
  }
};
document.addEventListener('click', e => { if (e.target.closest('[data-kball]')) CarAsk.browse(); else if (e.target.id === 'kbOpen') CarAsk.browse(); else if (e.target.closest('.kba,.kbq')) { shutUp(); Voice.follow = null; try { AIGlow.set(''); } catch (_) {} } });   // 点答案：停止朗读
