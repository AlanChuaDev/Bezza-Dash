/* 顶栏自定义：左边 2 块、中间（登录按钮两侧各 1 块）、右边 2 块，每一块按住 0.6 秒都能换成别的内容。
   · 选择记在 store 'topbar'；默认：天气 + 时间 | 续航圆环 · 登录 · 绿色路牌路名 | 平板温度 + 电量
   · 天气、时间、平板温度、电量沿用原来的元素（别的程序还在更新它们），其它内容由这里每秒画一次
   · 路牌换路时有动画（6 款 + 关闭），在选择列表的「你在哪里」里选
   · 路名太长：路牌自动变宽，宽到上限再缩小字 */
var TopBar = (function () {
  const DEF = { l1: 'weather', l2: 'clock', c1: 'rangeA', c2: 'road4', r1: 'tabTemp', r2: 'batt', anim: 'A' };
  const SLOTS = ['l1', 'l2', 'c1', 'c2', 'r1', 'r2'];
  const NAME = { l1: '左边 · 第 1 块', l2: '左边 · 第 2 块', c1: '中间 · 登录按钮左边', c2: '中间 · 登录按钮右边', r1: '右边 · 第 1 块', r2: '右边 · 第 2 块' };
  const LEGACY = { weather: 'wx', clock: 'clock', tabTemp: 'tabTemp', batt: 'batt' };
  const ANIMS = [['A', '翻页', '从下往上翻'], ['B', '翻牌', '机场字母牌'], ['C', '上滑', '最简单'], ['D', '滚轮', '带回弹'], ['E', '整块翻转', '路牌翻面'], ['F', '逐字升起', '波浪感'], ['none', '不要动画', '直接换']];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let S = Object.assign({}, DEF, store.get('topbar', {}));
  const save = () => store.set('topbar', S);
  const $$ = id => document.getElementById(id);
  const z = () => Math.max(0.8, Math.min(1.7, window.innerHeight / 720));

  /* ---------- 图标 ---------- */
  const P = {
    pump: 'M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M4 20h11M14 9h2.5a1.5 1.5 0 0 1 1.5 1.5V16a1.5 1.5 0 0 0 3 0V9l-3-3M7.5 8h4',
    cloud: 'M7 18a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 8.5a4.8 4.8 0 0 1 0 9.5z', pin: 'M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
    turn: 'M8 21v-9a4 4 0 0 1 4-4h7M15 4l4 4-4 4', flag: 'M5 21V4M5 4h11l-2 4 2 4H5', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
    drop: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z', bolt: 'M13 3 5 14h6l-1 7 8-11h-6z', temp: 'M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z',
    tab: 'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2', rpm: 'M4.5 18a9 9 0 1 1 15 0M12 13l4-5', car2: 'M5 17H3v-5l2-5h14l2 5v5h-2M5 12h14M9.5 17h5M7.5 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM16.5 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'
  };
  /* 天气图标：跟着真实天气走（晴 / 夜 / 多云 / 雨 / 雷雨…），正在下雨就是雨 */
  const WIC = { sun: '#ffd166', moon: '#c9d6ff', pcloud: '#ffd166', rain: '#4aa3ff', storm: '#ffb454' };
  const wic = D => { const IC = typeof ICONS !== 'undefined' ? ICONS : {}, n = typeof Weather !== 'undefined' ? Weather.icon(D.wcode, D.wday, D.wpr) : 'cloud'; return '<svg class="tbi" viewBox="0 0 24 24" style="color:' + (WIC[n] || 'var(--dim)') + '">' + (IC[n] || '') + '</svg>'; };
  const ic = (n, c) => '<svg class="tbi" viewBox="0 0 24 24"' + (c ? ' style="color:' + c + '"' : '') + '><path d="' + P[n] + '"/></svg>';

  /* ---------- 数据（每秒取一次） ---------- */
  const NA = '--';
  const pad = n => (n < 10 ? '0' : '') + n;
  const WD = (c, pr) => c == null ? '' : pr > 0.1 && c < 60 ? '下雨' : c <= 1 ? '晴' : c === 2 ? '多云' : c === 3 ? '阴' : c < 50 ? '雾' : c < 60 ? '毛毛雨' : c < 70 ? '雨' : c < 80 ? '雪' : c < 90 ? '阵雨' : '雷雨';
  let RD = Object.assign({ name: '', area: '', at: 0, ll: null, busy: false }, store.get('tbRoad', {}));
  function data() {
    const d = new Date(), D = { now: d };
    D.hm = pad(d.getHours()) + ':' + pad(d.getMinutes()); D.h12 = (d.getHours() % 12 || 12) + ':' + pad(d.getMinutes()); D.ap = d.getHours() < 12 ? 'AM' : 'PM';
    D.date = d.getDate() + ' ' + MON[d.getMonth()] + ' · 周' + '日一二三四五六'[d.getDay()];
    const w = typeof Weather !== 'undefined' && Weather.last, wf = w && Date.now() - w.at < 3 * 3600e3;
    D.temp = wf ? Math.round(w.t) : null; D.fl = wf && w.fl != null ? Math.round(w.fl) : null; D.wd = wf ? WD(w.code, w.pr) : ''; D.wcode = wf ? w.code : null; D.wday = wf ? w.day : 1; D.wpr = wf ? w.pr : null;
    try { const s = currentSpeed().v; D.speed = s == null ? null : Math.round(s); } catch (e) { D.speed = null; }
    const navOn = Nav.state === 'active';
    try { const T = window.Odo ? Odo.total() : null; D.odo = T == null ? null : Math.round(T); } catch (e) { D.odo = null; }
    D.limit = (navOn && Nav.routeLimit) || (typeof SpeedLimit !== 'undefined' && SpeedLimit.cur) || null;
    // 油和续航
    let rl = null; try { rl = Service.rangeLeft(); } catch (e) {}
    const tank = +CFG.tankL || 36, cons = +CFG.fuelCons || 5.5, obd = typeof Obd !== 'undefined' && Obd.fresh() ? Obd.d : null;
    let pct = obd && obd.fuel != null ? Math.round(obd.fuel) : rl != null ? Math.max(0, Math.min(100, Math.round(rl / (tank * 100 / cons) * 100))) : null;
    D.pct = pct; D.fuelL = pct == null ? null : Math.round(pct * tank / 100 * 10) / 10;
    D.range = rl != null ? Math.max(0, Math.round(rl)) : pct != null ? Math.round(pct * tank / 100 * 100 / cons) : null;
    D.rc = D.range == null ? 'var(--dim)' : D.range < 80 ? 'var(--bad)' : D.range < 150 ? 'var(--warn)' : 'var(--ok)';
    // 路
    D.road = navOn && Nav.curRoad ? Nav.curRoad : RD.name; D.area = RD.area || '';
    D.roadSub = [D.area, D.limit ? '限速 ' + D.limit : ''].filter(Boolean).join(' · ');
    // 导航
    D.nav = navOn;
    if (navOn) {
      const tr = ($$('turnR') || {}).textContent || '', i = tr.indexOf(' · ');
      D.dist = ($$('turnD') || {}).textContent || ''; D.man = i < 0 ? tr : tr.slice(0, i); D.nroad = i < 0 ? '' : tr.slice(i + 3); D.arrow = ($$('turnIc') || {}).innerHTML || '';
      const rem = Math.max(0, (Nav.total || 0) - (Nav.done || 0)), sec = Nav.total ? (Nav.duration || 0) * rem / Nav.total : 0;
      D.remKm = Math.round(rem / 100) / 10; const m = Math.round(sec / 60);
      D.eta = m < 60 ? m + ' 分钟' : Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分';
      const a = new Date(Date.now() + sec * 1000); D.arr = pad(a.getHours()) + ':' + pad(a.getMinutes());
    }
    // 行程
    const c = Drives.cur;
    if (c) { D.tripMin = Math.max(0, Math.round((Date.now() - c.start) / 60000)); D.tripKm = Math.round(c.dist / 100) / 10; D.tripL = c.dist > 500 ? Math.round((c.L > 0.02 && c.Ls > c.moveMs / 1000 * 0.6 ? c.L / (c.dist / 1000) * 100 : cons) * 10) / 10 : null; }
    // OBD
    D.obd = obd; if (obd) { D.cool = obd.coolant; D.volt = obd.volt; D.rpm = obd.rpm; }
    // 平板
    D.bat = parseInt(($$('battT') || {}).textContent, 10); D.tabT = parseInt(($$('tabTemp') || {}).textContent, 10); if (!isFinite(D.bat)) D.bat = null; if (!isFinite(D.tabT)) D.tabT = null;
    return D;
  }
  const v = (x, s) => x == null || (typeof x === 'number' && !isFinite(x)) ? NA : (s ? x + s : String(x));
  const two = (b, s) => '<div class="tbtwo"><b>' + b + '</b>' + (s ? '<small>' + s + '</small>' : '') + '</div>';
  const big = (n, u) => '<div class="tbbig">' + n + (u ? '<small>' + u + '</small>' : '') + '</div>';
  const hb = (b, s, pct, col) => '<div class="tbhb"><div class="lb"><b>' + b + '</b><span>' + s + '</span></div><div class="tr"><i style="width:' + Math.max(0, Math.min(100, pct || 0)) + '%;background:' + (col || 'var(--ok)') + '"></i></div></div>';
  const ring = (p, inner, col) => '<div class="tbring" style="--p:' + (p || 0) + ';--c:' + (col || 'var(--ok)') + '"><i>' + inner + '</i></div>';
  const rn = '<span class="rnw"><span data-f="rn"></span></span>';
  const none = '<div class="tbv"><span class="d">（不显示）</span></div>';
  const OFFN = '未连接';

  /* ---------- 全部选项（id → 怎么画） ---------- */
  const OPT = {
    clock: { n: '普通', r: D => '<div class="tbv"><span class="t">' + D.hm + '</span></div>' },
    clock2: { n: '大字', r: D => big(D.hm) },
    clock3: { n: '12 小时', r: D => '<div class="tbv"><span class="t">' + D.h12 + '</span><span class="d">' + D.ap + '</span></div>' },
    clock4: { n: '圆形表盘', r: D => { const h = D.now.getHours() % 12 * 30 + D.now.getMinutes() / 2, m = D.now.getMinutes() * 6; return '<div class="tbv"><svg class="tbana" viewBox="0 0 46 46"><circle cx="23" cy="23" r="21" fill="none" stroke="var(--edge)" stroke-width="2"/><path d="M23 23V10" stroke="var(--txt)" stroke-width="3" stroke-linecap="round" transform="rotate(' + h + ' 23 23)"/><path d="M23 23V6" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" transform="rotate(' + m + ' 23 23)"/><circle cx="23" cy="23" r="2.5" fill="var(--txt)"/></svg><span class="t">' + D.hm + '</span></div>'; } },
    date: { n: '日期 + 星期', r: D => two(D.hm, D.date) },
    weather: { n: '图标 + 温度', r: D => '<div class="tbv" data-wx="1">' + wic(D) + '<span class="t">' + v(D.temp, '°C') + '</span></div>' },
    weather2: { n: '只有温度', r: D => '<div data-wx="1">' + big(v(D.temp), '°C') + '</div>' },
    weather3: { n: '带天气文字', r: D => '<div class="tbv" data-wx="1">' + wic(D) + two(v(D.temp, '°C'), D.wd || NA) + '</div>' },
    weather4: { n: '带体感温度', r: D => '<div class="tbv" data-wx="1">' + wic(D) + two(v(D.temp, '°C'), D.fl == null ? D.wd : '体感 ' + D.fl + '°') + '</div>' },
    road: { n: '两行', r: D => '<div class="tbv road">' + ic('pin', 'var(--accent)') + '<div class="tbtwo"><b>' + rn + '</b><small data-f="rs"></small></div></div>' },
    road2: { n: '一行', r: D => '<div class="tbv road">' + ic('pin', 'var(--accent)') + '<b class="tbline">' + rn + '</b></div>' },
    road3: { n: '胶囊', r: D => '<div class="tbpill">' + ic('pin', 'var(--accent)') + rn + '</div>' },
    road4: { n: '绿色路牌', r: D => '<div class="tbsign g">' + rn + '</div>' },
    road5: { n: '蓝色路牌', r: D => '<div class="tbsign b">' + rn + '</div>' },
    next: { n: '文字', r: D => D.nav ? '<div class="tbv">' + ic('turn', 'var(--accent)') + two(D.dist + '后' + D.man, D.nroad) + '</div>' : OPT.road.r(D) },
    next2: { n: '大箭头', r: D => D.nav ? '<div class="tbv"><div class="tbsq"><svg viewBox="0 0 24 24">' + D.arrow + '</svg></div>' + two('<span style="font-size:1.25em">' + D.dist + '</span>', D.man + (D.nroad ? ' · ' + D.nroad : '')) + '</div>' : OPT.road.r(D) },
    next3: { n: '一行', r: D => D.nav ? '<div class="tbv">' + ic('turn', 'var(--accent)') + '<b class="tbline">' + D.dist + '后' + D.man + '</b></div>' : OPT.road2.r(D) },
    eta: { n: '还有多久到', r: D => '<div class="tbv">' + ic('flag', 'var(--accent)') + two(D.nav ? D.eta + ' · ' + D.arr : NA, D.nav ? '还有 ' + D.remKm + ' 公里' : '没有导航') + '</div>' },
    eta2: { n: '到达时间', r: D => '<div class="tbv">' + ic('flag', 'var(--accent)') + '<span class="t">' + (D.nav ? D.arr + ' 到达' : NA) + '</span></div>' },
    eta3: { n: '剩余距离', r: D => big(D.nav ? D.remKm : NA, 'km 到目的地') },
    limit: { n: '限速 + 车速', r: D => '<div class="tbv"><span class="tbsl">' + v(D.limit) + '</span>' + two(v(D.speed, ' km/h'), '限速 ' + v(D.limit)) + '</div>' },
    limit2: { n: '只有路牌', r: D => '<span class="tbsl">' + v(D.limit) + '</span>' },
    speed: { n: '车速大数字', r: D => big(v(D.speed), 'km/h') },
    rangeA: { n: '圆环', r: D => '<div class="tbv">' + ring(D.pct, ic('pump'), D.rc) + '<b class="tbn">' + v(D.range) + '<small>km</small></b></div>' },
    rangeB: { n: '大数字', r: D => '<div class="tbb"><b>' + v(D.range) + '<small>km</small></b><em>续航</em><u><i style="width:' + (D.pct || 0) + '%;background:' + D.rc + '"></i></u></div>' },
    rangeC: { n: '油量条', r: D => '<div class="tbbar" style="--c:' + D.rc + '"><i style="width:' + (D.pct || 0) + '%"></i><div><b>' + v(D.range) + '<small>km</small></b><span>' + v(D.pct, '%') + '</span></div></div>' },
    rangeD: { n: '半圆表', r: D => '<div class="tbd"><svg viewBox="0 0 112 58"><path d="M8 52A48 48 0 0 1 104 52" fill="none" stroke="var(--edge)" stroke-width="6" stroke-linecap="round"/><path d="M8 52A48 48 0 0 1 104 52" fill="none" stroke="' + D.rc + '" stroke-width="6" stroke-linecap="round" pathLength="100" stroke-dasharray="' + (D.pct || 0) + ' 100"/></svg><b>' + v(D.range) + '<small>km</small></b><span>续航</span></div>' },
    rangeE: { n: '里程 + 油量', r: D => '<div class="tbv">' + ic('pump', D.rc) + two('<span style="font-size:1.1em">' + v(D.range, ' km') + '</span>', v(D.pct, '%') + ' · ' + v(D.fuelL, ' 升')) + '</div>' },
    rangeF: { n: '只有数字', r: D => '<div class="tbv"><span class="t" style="font-weight:600;color:' + D.rc + '">' + v(D.range) + '</span><span class="d">km</span></div>' },
    rangeG: { n: '细条', r: D => hb(v(D.range, ' km'), v(D.pct, '%'), D.pct, D.rc) },
    fuel: { n: '数字 + 升数', r: D => '<div class="tbv">' + ic('drop', D.rc) + two(v(D.pct, '%'), v(D.fuelL, ' 升')) + '</div>' },
    fuel2: { n: '油桶', r: D => '<div class="tbv"><div class="tbtank"><i style="height:' + (D.pct || 0) + '%;background:' + D.rc + '"></i></div>' + two(v(D.pct, '%'), v(D.fuelL, ' 升')) + '</div>' },
    fuel3: { n: 'E — F 格子', r: D => { const n = Math.round((D.pct || 0) / 100 * 9); let h = '<div class="tbseg"><span>E</span>'; for (let i = 0; i < 9; i++) h += '<i' + (i < n ? ' class="on"' + (D.pct < 15 ? ' style="background:var(--bad)"' : '') : '') + '></i>'; return h + '<span>F</span></div>'; } },
    fuel4: { n: '圆环百分比', r: D => ring(D.pct, '<b style="font-size:.75em">' + v(D.pct) + '</b>', D.rc) },
    fuel5: { n: '只有百分比', r: D => big(v(D.pct), '%') },
    trip: { n: '多久、多远', r: D => '<div class="tbv">' + ic('clock') + two(D.tripMin == null ? NA : D.tripMin + ' 分钟', D.tripMin == null ? '没在行驶' : D.tripKm + ' 公里') + '</div>' },
    trip2: { n: '里程大数字', r: D => big(D.tripKm == null ? NA : D.tripKm, 'km 这趟') },
    trip3: { n: '平均油耗', r: D => '<div class="tbv">' + ic('drop', 'var(--ok)') + two(D.tripL == null ? NA : D.tripL + ' L/100', '这趟平均') + '</div>' },
    coolant: { n: '图标 + 数字', r: D => '<div class="tbv">' + ic('temp', D.cool > 105 ? 'var(--bad)' : D.cool > 98 ? 'var(--warn)' : 'var(--ok)') + two(D.obd ? v(D.cool, '°C') : OFFN, '水温') + '</div>' },
    coolant2: { n: '大数字', r: D => big(D.obd ? v(D.cool) : OFFN, D.obd ? '°C 水温' : '') },
    coolant3: { n: '细条', r: D => hb(D.obd ? v(D.cool, '°C') : OFFN, '水温', (D.cool || 0) / 130 * 100, D.cool > 105 ? 'var(--bad)' : D.cool > 98 ? 'var(--warn)' : 'var(--ok)') },
    volt: { n: '图标 + 数字', r: D => '<div class="tbv">' + ic('bolt', D.volt < 12 ? 'var(--bad)' : D.volt < 12.5 ? 'var(--warn)' : 'var(--ok)') + two(D.obd ? v(D.volt, ' V') : OFFN, '电瓶') + '</div>' },
    volt2: { n: '细条', r: D => hb(D.obd ? v(D.volt, ' V') : OFFN, '电瓶', ((D.volt || 0) - 10) / 5 * 100, D.volt < 12 ? 'var(--bad)' : D.volt < 12.5 ? 'var(--warn)' : 'var(--ok)') },
    rpm: { n: '转速', r: D => '<div class="tbv">' + ic('rpm') + two(D.obd ? v(D.rpm) : OFFN, '转 / 分') + '</div>' },
    batt: { n: '图标 + 数字', r: D => '<div class="tbv"><span class="t">' + v(D.bat, '%') + '</span><span class="tbbt"><i style="width:' + (D.bat || 0) + '%"></i></span></div>' },
    batt2: { n: '圆环', r: D => ring(D.bat, '<b style="font-size:.7em">' + v(D.bat) + '</b>', D.bat < 20 ? 'var(--bad)' : 'var(--ok)') },
    batt3: { n: '只有数字', r: D => '<div class="tbv"><span class="t">' + v(D.bat, '%') + '</span></div>' },
    tabTemp: { n: '图标 + 数字', r: D => '<div class="tbv">' + ic('tab') + '<span class="t">' + v(D.tabT, '°C') + '</span></div>' },
    odo: { n: '图标 + 数字', r: D => '<div class="tbv">' + ic('car2') + two(D.odo == null ? NA : D.odo.toLocaleString() + ' km', '总里程') + '</div>' },
    odo2: { n: '大数字', r: D => big(D.odo == null ? NA : D.odo.toLocaleString(), 'km 总里程') },
    tabTemp2: { n: '只有数字', r: D => '<div class="tbv"><span class="t d">' + v(D.tabT, '°C') + '</span></div>' }
  };
  const CAT = [
    ['time', '时间', ['clock', 'clock2', 'clock3', 'clock4', 'date']], ['wx', '天气', ['weather', 'weather2', 'weather3', 'weather4']],
    ['road', '你在哪里', ['road', 'road2', 'road3', 'road4', 'road5']], ['nav', '导航', ['next', 'next2', 'next3', 'eta', 'eta2', 'eta3', 'limit', 'limit2', 'speed']],
    ['range', '续航', ['rangeA', 'rangeB', 'rangeC', 'rangeD', 'rangeE', 'rangeF', 'rangeG']], ['fuel', '油量', ['fuel', 'fuel2', 'fuel3', 'fuel4', 'fuel5']],
    ['trip', '这趟行程', ['trip', 'trip2', 'trip3']], ['obd', '车况（接 OBD）', ['coolant', 'coolant2', 'coolant3', 'volt', 'volt2', 'rpm']], ['odo', '总里程', ['odo', 'odo2']], ['tab', '平板', ['batt', 'batt2', 'batt3', 'tabTemp', 'tabTemp2']]
  ];
  const catOf = id => CAT.find(c => c[2].indexOf(id) >= 0);
  const isRoad = id => /^road/.test(id);

  /* ---------- 画面 ---------- */
  const CSS = '.tbs{display:flex;align-items:center;min-width:0;padding:.5vh 1vh;border-radius:2vh;transition:background .15s,transform .15s;-webkit-user-select:none;user-select:none}.tbs.hold{background:rgba(74,163,255,.2);transform:scale(.96)}.tbs:empty{display:none}'
    + '.top .tc{opacity:1}.top .tc .pills{opacity:.7}.tc.lyr .tbs{display:none}.top .tl{gap:.6vh}.top .tr{gap:.6vh;align-items:center}.top .tr .ttemp{margin-right:0}'
    + '.tbc{white-space:nowrap;color:var(--txt)}.tbc .tbi{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;color:var(--dim);flex:none}'
    + '.tbv{display:flex;align-items:center;gap:8px}.tbv .t{font-size:21px;font-weight:500}.tbv .d,.tbc .d{color:var(--dim)}.tbtwo{display:flex;flex-direction:column;line-height:1.15;text-align:left}.tbtwo b{font-size:19px;font-weight:600;letter-spacing:.02em}.tbtwo small{font-size:12.5px;color:var(--dim);margin-top:3px}'
    + '.tbbig{font-size:34px;font-weight:300;line-height:1}.tbbig small{font-size:15px;color:var(--dim);margin-left:3px;font-weight:500}.tbline{font-size:19px;font-weight:600;letter-spacing:.02em}.tbn{font-size:23px;font-weight:600}.tbn small,.tbb b small,.tbbar b small,.tbd b small{font-size:.62em;color:var(--dim);margin-left:3px;font-weight:500}'
    + '.tbring{width:40px;height:40px;border-radius:50%;background:conic-gradient(var(--c) calc(var(--p)*1%),var(--edge) 0);display:flex;align-items:center;justify-content:center;flex:none}.tbring i{width:32px;height:32px;border-radius:50%;background:var(--bg);display:flex;align-items:center;justify-content:center;font-style:normal;color:var(--c)}.tbring i .tbi{width:17px;height:17px;color:var(--c)}'
    + '.tbb{text-align:center;line-height:1}.tbb b{font-size:32px;font-weight:300}.tbb em{display:block;font-style:normal;font-size:11px;color:var(--dim);letter-spacing:.14em;margin-top:4px}.tbb u{display:block;height:3px;border-radius:3px;background:var(--edge);margin:6px auto 0;width:88px;overflow:hidden;text-decoration:none}.tbb u i{display:block;height:100%}'
    + '.tbbar{position:relative;width:190px;height:44px;border-radius:99px;background:var(--card2);border:1px solid var(--edge);overflow:hidden}.tbbar>i{position:absolute;left:0;top:0;bottom:0;background:var(--c);opacity:.85}.tbbar div{position:relative;height:100%;display:flex;align-items:center;justify-content:space-between;padding:0 14px;font-weight:600;color:var(--txt);text-shadow:0 1px 6px rgba(0,0,0,.35)}.tbbar b{font-size:22px}.tbbar span{font-size:13px}'
    + '.tbd{width:112px;height:50px;position:relative;text-align:center}.tbd svg{position:absolute;left:0;top:0;width:112px;height:58px}.tbd b{position:absolute;left:0;right:0;top:15px;font-size:21px;font-weight:600;line-height:1}.tbd span{position:absolute;left:0;right:0;top:38px;font-size:10px;color:var(--dim);letter-spacing:.1em}'
    + '.tbhb{width:130px}.tbhb .lb{display:flex;justify-content:space-between;align-items:baseline}.tbhb .lb b{font-size:19px}.tbhb .lb span{color:var(--dim);font-size:12px}.tbhb .tr{height:7px;border-radius:7px;background:var(--edge);margin-top:5px;overflow:hidden}.tbhb .tr i{display:block;height:100%;border-radius:7px}'
    + '.tbtank{width:18px;height:38px;border:2px solid var(--dim);border-radius:6px;position:relative;overflow:hidden}.tbtank i{position:absolute;left:0;right:0;bottom:0}.tbseg{display:flex;gap:3px;align-items:center}.tbseg i{width:9px;height:20px;border-radius:3px;background:var(--edge)}.tbseg i.on{background:var(--ok)}.tbseg span{font-size:12px;color:var(--dim);margin:0 5px;font-weight:600}'
    + '.tbsl{width:38px;height:38px;border-radius:50%;border:4px solid #e5383b;background:#fff;color:#111;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px;flex:none}.tbsq{width:42px;height:42px;border-radius:12px;background:rgba(74,163,255,.16);color:var(--accent);display:flex;align-items:center;justify-content:center;flex:none}.tbsq svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}'
    + '.tbbt{display:inline-block;width:34px;height:16px;border:2px solid var(--ok);border-radius:5px;position:relative;overflow:hidden}.tbbt i{position:absolute;left:0;top:0;bottom:0;background:var(--ok)}.tbana{width:44px;height:44px}'
    + '.rnw{position:relative;display:inline-block;text-transform:uppercase;vertical-align:middle;perspective:600px}.rnw .ly{position:absolute;left:0;right:0;top:0;bottom:0;display:flex;align-items:center;justify-content:center;white-space:nowrap}'
    + '.tbsign{position:relative;border-radius:6px;padding:3.5px 10px;font-weight:700;letter-spacing:.05em;font-size:12px;color:#fff;display:inline-block;max-width:322px;overflow:hidden;box-shadow:0 0 0 1px rgba(0,0,0,.35),0 3px 10px rgba(0,0,0,.35)}.tbsign.g{background:#0b5d3b;border:1.5px solid #e8fff4}.tbsign.b{background:#1352a6;border:1.5px solid #fff}.tbsign:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,0) 45%);pointer-events:none}'
    + '.tbpill{display:flex;align-items:center;gap:8px;border:1px solid var(--edge);background:var(--glass);border-radius:99px;padding:8px 16px;font-weight:600;font-size:16px}.tbpill .tbi{width:18px;height:18px;color:var(--accent)}'
    + '@keyframes tbAo{to{transform:rotateX(-100deg);opacity:0}}@keyframes tbAn{from{transform:rotateX(100deg);opacity:0}to{transform:rotateX(0);opacity:1}}@keyframes tbCo{to{transform:translateY(-120%);opacity:0}}@keyframes tbCn{from{transform:translateY(120%);opacity:0}to{transform:none;opacity:1}}'
    + '@keyframes tbDo{to{transform:translateY(-140%);filter:blur(3px)}}@keyframes tbDn{0%{transform:translateY(140%);filter:blur(4px)}60%{filter:blur(0)}to{transform:none}}@keyframes tbEf{0%{transform:rotateX(0)}45%{transform:rotateX(-90deg)}55%{transform:rotateX(-90deg)}100%{transform:rotateX(0)}}'
    + '@keyframes tbBf{0%{transform:rotateX(0)}50%{transform:rotateX(-90deg)}51%{transform:rotateX(90deg)}100%{transform:rotateX(0)}}@keyframes tbFo{to{transform:translateY(-130%);opacity:0}}@keyframes tbFi{from{transform:translateY(140%);opacity:0}to{transform:none;opacity:1}}'
    + '.rnw .ch{display:inline-block;white-space:pre}.rnw .ch.bx{background:rgba(0,0,0,.25);border-radius:3px;min-width:.72em;text-align:center}'
    + '.top.fh-pills .pills,.top.fh-r1 .tbs[data-k=r1],.top.fh-ph #phBtn,.top.fh-c2 .tbs[data-k=c2],.top.fh-l1 .tbs[data-k=l1],.top.fh-c1 .tbs[data-k=c1]{display:none!important}'
    + '#tbOv{position:fixed;inset:0;z-index:3000;background:rgba(0,0,0,.55);display:none;align-items:flex-end;justify-content:center}#tbOv.on{display:flex}#tbSh{width:min(960px,96vw);max-height:84vh;overflow:auto;background:var(--card);backdrop-filter:blur(30px);-webkit-backdrop-filter:blur(30px);border:1px solid var(--edge);border-radius:24px 24px 0 0;padding:16px 16px 22px;color:var(--txt)}'
    + '#tbSh .sh{display:flex;align-items:center;justify-content:space-between;margin:2px 4px 12px;gap:10px}#tbSh h3{margin:0;font-size:17px}#tbSh h3 small{display:block;color:var(--dim);font-weight:400;font-size:13px;margin-top:2px}#tbSh .bk{background:var(--card2);border:0;color:var(--txt);height:36px;padding:0 16px;border-radius:99px;font-size:14px;cursor:pointer}'
    + '#tbSh .tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px}#tbSh .tile{background:var(--card2);border:1.5px solid var(--edge);border-radius:14px;padding:10px 12px 9px;cursor:pointer;display:flex;flex-direction:column;gap:6px;min-height:100px;position:relative}#tbSh .tile.sel{border-color:var(--accent);background:rgba(74,163,255,.1)}#tbSh .tile.sel:after{content:"✓";position:absolute;right:10px;top:7px;color:var(--accent)}'
    + '#tbSh .pv{flex:1;display:flex;align-items:center;justify-content:center;min-height:52px;overflow:hidden}#tbSh .nm{font-size:14px}#tbSh .nm small{display:block;color:var(--dim);font-size:12px}#tbSh .foot{display:flex;justify-content:space-between;gap:10px;margin-top:14px;flex-wrap:wrap}#tbSh .foot button{background:var(--card2);border:1px solid var(--edge);color:var(--txt);border-radius:99px;padding:9px 18px;font-size:14px;cursor:pointer}';

  /* 把「路名」「路名小字」填进去；路名变了就播换路动画 */
  const rnState = new WeakMap();
  function fitSign(w) {                                  // 路名太长：路牌先自动变宽（上限在 CSS），再缩小字
    const sp = w.firstChild; if (!sp || sp.nodeType !== 1) return;
    const box = w.closest('.tbsign') || w.closest('.tbpill') || w.parentNode, maxW = box.classList.contains('tbsign') ? 322 - 23 : 340;
    let fs = 100; sp.style.fontSize = '';
    w.style.width = ''; w.style.height = '';
    while (sp.offsetWidth > maxW && fs > 55) { fs -= 5; sp.style.fontSize = fs + '%'; }
  }
  function setRn(el, name, anim) {
    const w = el.querySelector('.rnw'); if (!w) return;
    const sp = w.querySelector('[data-f=rn]'), st = rnState.get(w);
    name = String(name || '').toUpperCase() || NA;
    if (!st) { sp.textContent = name; rnState.set(w, { name }); fitSign(w); return; }
    if (st.name === name) return;
    const from = st.name; st.name = name;
    w._tk = (w._tk || 0) + 1; w.style.overflow = ''; sp.style.visibility = ''; w.querySelectorAll('.ly').forEach(e => e.remove());   // 上一个动画还没播完就被新路名打断
    if (!anim || anim === 'none' || document.hidden) { sp.textContent = name; fitSign(w); return; }
    play(w, sp, from, name, anim);
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  async function play(w, sp, from, to, k) {
    const sign = w.closest('.tbsign');
    const token = (w._tk = (w._tk || 0) + 1), live = () => w._tk === token;
    const finish = () => { if (!live()) return; w.style.overflow = ''; sp.style.visibility = ''; w.querySelectorAll('.ly').forEach(e => e.remove()); w.style.width = ''; w.style.height = ''; sp.textContent = to; fitSign(w); };
    const W0 = w.offsetWidth, H0 = w.offsetHeight;
    const layers = (a, b, an1, an2, d1, d2) => {
      sp.textContent = to; fitSign(w);                  // 先按新路名把宽度定下来
      const W1 = w.offsetWidth; w.style.width = Math.max(W0, W1) + 'px'; w.style.height = H0 + 'px'; sp.style.visibility = 'hidden'; w.style.overflow = 'hidden';
      w.insertAdjacentHTML('beforeend', '<span class="ly" style="animation:' + an1 + '">' + a + '</span><span class="ly" style="animation:' + an2 + '">' + b + '</span>');
    };
    try {
      if (k === 'A') { layers(from, to, 'tbAo .65s cubic-bezier(.5,0,.8,.4) forwards;transform-origin:50% 0', 'tbAn .65s cubic-bezier(.2,.6,.3,1) forwards;transform-origin:50% 100%'); await wait(680); }
      else if (k === 'C') { layers(from, to, 'tbCo .5s ease-in forwards', 'tbCn .5s ease-out forwards'); await wait(520); }
      else if (k === 'D') { layers(from, to, 'tbDo .55s cubic-bezier(.6,0,.9,.5) forwards', 'tbDn .75s cubic-bezier(.2,1.2,.4,1) forwards'); await wait(780); }
      else if (k === 'E' && sign) { sign.style.animation = 'tbEf .9s ease-in-out'; await wait(430); if (!live()) return; sp.textContent = to; fitSign(w); await wait(520); sign.style.animation = ''; return; }
      else if (k === 'B') {
        const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', L = [...to], F = [...from]; w.style.width = ''; sp.textContent = '';
        sp.innerHTML = L.map(c => c === ' ' ? '<span class="ch"> </span>' : '<span class="ch bx">' + (F[L.indexOf(c)] || ' ') + '</span>').join('');
        const cs = sp.querySelectorAll('.ch');
        cs.forEach((c, i) => { if (c.classList.contains('bx')) { c.textContent = F[i] || ' '; setTimeout(() => { if (!live()) return; c.style.animation = 'tbBf .16s linear 3'; let n = 0; const iv = setInterval(() => { n++; c.textContent = n < 3 ? abc[Math.floor(Math.random() * 26)] : L[i]; if (n >= 3 || !live()) clearInterval(iv); }, 160); }, i * 35); } });
        await wait(L.length * 35 + 640);
      } else if (k === 'F') {
        sp.innerHTML = [...from].map((c, i) => '<span class="ch" style="animation:tbFo .35s ease-in forwards;animation-delay:' + i * 22 + 'ms">' + c + '</span>').join(''); await wait(from.length * 22 + 360); if (!live()) return;
        sp.innerHTML = [...to].map((c, i) => '<span class="ch" style="animation:tbFi .45s cubic-bezier(.2,.9,.3,1.2) backwards;animation-delay:' + i * 28 + 'ms">' + c + '</span>').join(''); await wait(to.length * 28 + 480);
      }
    } catch (e) { console.error('TopBar.anim', e); }
    finish();
  }
  function fill(el, D, anim) {
    const sub = el.querySelector('[data-f=rs]'); if (sub && sub.textContent !== D.roadSub) sub.textContent = D.roadSub;
    if (el.querySelector('.rnw')) setRn(el, D.road || '', anim);
  }

  /* ---------- 槽位 ---------- */
  let hold = null; const last = {};
  const slotEl = k => document.querySelector('.tbs[data-k=' + k + ']');
  function eff(k) {                                      // 导航时中间右边自动换成「下一步」
    if (k === 'c2' && CFG.tbAutoNext === true && Nav.state === 'active' && !LEGACY[S.c2] && SLOTS.every(x => !/^next/.test(S[x]))) return 'next';
    return S[k];
  }
  function mount() {
    const top = document.querySelector('.top'); if (!top || top.dataset.tb) return false; top.dataset.tb = '1';
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    hold = document.createElement('div'); hold.id = 'tbHold'; hold.style.display = 'none'; document.body.appendChild(hold);
    Object.keys(LEGACY).forEach(id => { const n = $$(LEGACY[id]); if (n) hold.appendChild(n); });
    const mk = k => { const e = document.createElement('div'); e.className = 'tbs'; e.dataset.k = k; return e; };
    const tl = top.querySelector('.tl'), tc = top.querySelector('.tc'), tr = top.querySelector('.tr');
    tl.textContent = ''; tl.append(mk('l1'), mk('l2')); tr.textContent = ''; tr.append(mk('r1'), mk('r2'));
    const pb = $$('phBtn'); tc.insertBefore(mk('c1'), pb); tc.insertBefore(mk('c2'), pb.nextSibling);
    return true;
  }
  function clearSlot(el) { [].slice.call(el.children).forEach(c => { if (c.id && Object.values(LEGACY).indexOf(c.id) >= 0) hold.appendChild(c); }); el.textContent = ''; }
  function render(force) {
    const D = data(), Zs = z();
    SLOTS.forEach(k => {
      const el = slotEl(k); if (!el) return; const id = eff(k), key = k + ':' + id;
      if (LEGACY[id]) {
        if (last[k] !== key || force) { clearSlot(el); const n = $$(LEGACY[id]); if (n) el.appendChild(n); last[k] = key; el._tpl = null; }
        return;
      }
      let c = el.querySelector('.tbc');
      if (last[k] !== key || !c || force) { clearSlot(el); last[k] = key; c = document.createElement('div'); c.className = 'tbc'; el.appendChild(c); el._tpl = null; el._id = id; }
      c.style.zoom = Zs;
      if (id === 'none') { c.innerHTML = ''; el.style.display = 'none'; return; } else el.style.display = '';
      const o = OPT[id]; if (!o) return;
      const html = o.r(D);
      if (el._tpl !== html) { el._tpl = html; c.innerHTML = html; }
      if (isRoad(id) || /^next/.test(id)) fill(c, D, S.anim);
    });
  }

  /* 路名：没导航时每隔一会儿向 OpenStreetMap 问「我在哪条路」（只在有地方用到路名时问；移动 80 米以上、20 秒以上才问） */
  async function roadTick() {
    const need = SLOTS.some(k => /^road|^next/.test(eff(k) || S[k])) || SLOTS.some(k => /^road|^next/.test(S[k])); if (!need || RD.busy) return;
    const f = typeof GPSS !== 'undefined' && GPSS.fix; if (!f || navigator.onLine === false) return;
    const here = [f.lat, f.lng]; if (RD.ll && haversine(RD.ll, here) < 80 && RD.name) return; if (Date.now() - RD.at < 20000) return;
    RD.busy = true; RD.at = Date.now();
    try {
      const j = await TT.get('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=ms,en&lat=' + here[0].toFixed(5) + '&lon=' + here[1].toFixed(5), 8000), a = (j && j.address) || {};
      const nm = a.road || a.pedestrian || a.footway || a.neighbourhood || a.suburb || '', area = a.suburb || a.neighbourhood || a.city_district || a.town || a.city || '';
      RD.ll = here; if (nm) { RD.name = nm; RD.area = area === nm ? '' : area; store.set('tbRoad', { name: RD.name, area: RD.area, at: 0, ll: RD.ll }); }
    } catch (e) {} finally { RD.busy = false; }
  }

  /* ---------- 选择列表 ---------- */
  let ov = null, sh = null, demoTimer = 0;
  const tile = (inner, name, sub, sel, attr) => '<div class="tile' + (sel ? ' sel' : '') + '" ' + attr + '><div class="pv"><div class="tbc" style="zoom:' + (z() * 0.9) + '">' + inner + '</div></div><div class="nm">' + name + (sub ? '<small>' + sub + '</small>' : '') + '</div></div>';
  function fillTiles(root) { const D = data(); root.querySelectorAll('.tbc').forEach(c => { fill(c, D, 'none'); }); }
  function open(k) {
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'tbOv'; ov.innerHTML = '<div id="tbSh"></div>'; document.body.appendChild(ov); sh = ov.firstChild;
      ov.addEventListener('pointerdown', e => { if (e.target === ov) close(); });
    }
    ov.classList.add('on'); step0(k);
  }
  function close() { clearInterval(demoTimer); if (ov) ov.classList.remove('on'); }
  function head(title, sub, back) { return '<div class="sh"><h3>' + title + '<small>' + sub + '</small></h3><div>' + (back ? '<button class="bk" data-a="back">‹ 返回</button> ' : '') + '<button class="bk" data-a="close">关闭</button></div></div>'; }
  function step0(k) {
    const D = data(), cur = S[k], cc = catOf(cur);
    let h = head(NAME[k], '先选一类，再选样子', false) + '<div class="tiles">';
    CAT.forEach(c => { const id = c[2].indexOf(cur) >= 0 ? cur : c[2][0]; h += tile(OPT[id].r(D), c[1], c[2].length + ' 款', cc === c, 'data-c="' + c[0] + '"'); });
    h += tile(none, '空着', '这一块不显示', cur === 'none', 'data-id="none"') + '</div><div class="foot"><button data-a="reset">全部恢复默认</button></div>';
    sh.innerHTML = h; fillTiles(sh);
    sh.onclick = e => {
      const a = e.target.closest('[data-a]'), t = e.target.closest('.tile');
      if (a) { if (a.dataset.a === 'close') close(); else if (a.dataset.a === 'reset') { S = Object.assign({}, DEF); save(); render(true); close(); toast('顶栏已恢复默认'); } return; }
      if (!t) return; if (t.dataset.id) { choose(k, t.dataset.id); close(); } else step1(k, t.dataset.c);
    };
  }
  function step1(k, cid) {
    const c = CAT.find(x => x[0] === cid), D = data();
    let h = head(c[1], NAME[k], true) + '<div class="tiles">';
    c[2].forEach(id => { h += tile(OPT[id].r(D), OPT[id].n, '', S[k] === id, 'data-id="' + id + '"'); });
    h += '</div>';
    if (cid === 'road') h += '<div class="foot"><span style="color:var(--dim);align-self:center">换路动画：<b style="color:var(--txt)">' + (ANIMS.find(a => a[0] === S.anim) || ANIMS[0])[1] + '</b></span><button data-a="anim">选换路动画 ›</button></div>';
    sh.innerHTML = h; fillTiles(sh);
    sh.onclick = e => {
      const a = e.target.closest('[data-a]'), t = e.target.closest('.tile');
      if (a) { if (a.dataset.a === 'close') close(); else if (a.dataset.a === 'back') step0(k); else if (a.dataset.a === 'anim') step2(k); return; }
      if (!t) return; choose(k, t.dataset.id); if (cid === 'road') step2(k); else close();
    };
  }
  const DEMO = ['JALAN LOKE YEW', 'JALAN PUDU', 'LEBUHRAYA KESAS', 'JALAN SULTAN ISMAIL'];
  function step2(k) {
    let h = head('换路动画', '路牌换路时怎么变；点一个看效果', true) + '<div class="tiles">';
    ANIMS.forEach(a => { h += '<div class="tile' + (S.anim === a[0] ? ' sel' : '') + '" data-an="' + a[0] + '"><div class="pv"><div class="tbc" style="zoom:' + (z() * 0.9) + '"><div class="tbsign g">' + rn + '</div></div></div><div class="nm">' + a[1] + '<small>' + a[2] + '</small></div></div>'; });
    h += '</div><div class="foot"><span style="color:var(--dim);align-self:center">点一个就选中并播放；下面「完成」关闭</span><button data-a="close">完成</button></div>';
    sh.innerHTML = h; clearInterval(demoTimer);
    const idx = {}; sh.querySelectorAll('.tile').forEach(t => { const w = t.querySelector('.rnw'); idx[t.dataset.an] = 0; rnState.delete(w); w.querySelector('[data-f=rn]').textContent = DEMO[0]; rnState.set(w, { name: DEMO[0] }); fitSign(w); });
    const run = an => { const t = sh.querySelector('[data-an="' + an + '"]'); if (!t) return; const w = t.querySelector('.rnw'); idx[an] = (idx[an] + 1) % DEMO.length; setRn(t, DEMO[idx[an]], an); };
    sh.onclick = e => {
      const a = e.target.closest('[data-a]'), t = e.target.closest('.tile');
      if (a) { clearInterval(demoTimer); if (a.dataset.a === 'close') close(); else step1(k, 'road'); return; }
      if (!t) return; S.anim = t.dataset.an; save(); sh.querySelectorAll('.tile').forEach(x => x.classList.toggle('sel', x === t)); run(t.dataset.an);
    };
    demoTimer = setInterval(() => { if (!ov.classList.contains('on')) { clearInterval(demoTimer); return; } sh.querySelectorAll('.tile.sel').forEach(t => run(t.dataset.an)); }, 2600);
  }
  function choose(k, id) {
    if (LEGACY[id]) SLOTS.forEach(x => { if (x !== k && S[x] === id) S[x] = 'none'; });
    S[k] = id; save(); render(true);
  }

  /* ---------- 长按 ---------- */
  let timer = 0, sx = 0, sy = 0, swallow = false;
  function bind() {
    const top = document.querySelector('.top');
    const up = () => { clearTimeout(timer); top.querySelectorAll('.tbs.hold').forEach(e => e.classList.remove('hold')); };
    top.addEventListener('pointerdown', e => {
      const s = e.target.closest('.tbs'); swallow = false; if (!s) return; sx = e.clientX; sy = e.clientY; s.classList.add('hold');
      timer = setTimeout(() => { s.classList.remove('hold'); swallow = true; try { navigator.vibrate && navigator.vibrate(30); } catch (x) {} open(s.dataset.k); }, 600);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => top.addEventListener(n, up));
    top.addEventListener('pointermove', e => { if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 14) up(); });
    top.addEventListener('click', e => { if (swallow) { e.stopPropagation(); e.preventDefault(); swallow = false; } }, true);
    top.addEventListener('click', e => { const w = e.target.closest('[data-wx]'); if (w && typeof WxPop !== 'undefined') { e.stopPropagation(); WxPop.toggle(); } });   // 天气的几种样子，点一下都打开当天的天气报告
    top.addEventListener('contextmenu', e => { if (e.target.closest('.tbs')) e.preventDefault(); });
  }

  /* ---------- 窄屏自适应：和别的 app 分屏、窗口变窄时，顶栏放不下就一级一级缩小、再按重要性往外收（时钟和电量一直留着） ----------
     判断「放不下」= 左 / 中 / 右三块里有哪一块的内容比它的格子宽（这时它们就会叠在一起）。每次都从完整样子开始试，所以窗口拉宽后会自动恢复 */
  const FIT_ZOOM = [1, .9, .82, .76, .72, .7, .7], FIT_HIDE = [0, 0, 1, 2, 3, 4, 5], FIT_ORDER = ['pills', 'r1', 'ph', 'c2', 'l1', 'c1'];
  function fit() {
    const top = document.querySelector('.top'); if (!top || !top.dataset.tb) return;
    const cells = ['.tl', '.tc', '.tr'].map(q => top.querySelector(q)).filter(Boolean);
    const over = () => cells.some(e => e.scrollWidth > e.clientWidth + 1);
    let lv = 0;
    for (; lv < FIT_ZOOM.length; lv++) {
      top.style.zoom = FIT_ZOOM[lv] === 1 ? '' : String(FIT_ZOOM[lv]);
      FIT_ORDER.forEach((n, i) => top.classList.toggle('fh-' + n, i < FIT_HIDE[lv]));
      if (!over()) break;
    }
    top.dataset.fit = String(Math.min(lv, FIT_ZOOM.length - 1));
  }
  let fitRaf = 0;
  const fitSoon = () => { if (fitRaf) return; fitRaf = requestAnimationFrame(() => { fitRaf = 0; try { fit(); } catch (e) { console.error('TopBar.fit', e); } }); };

  if (mount()) {
    bind(); render(true); fitSoon();
    setInterval(fitSoon, 2000);
    window.addEventListener('resize', fitSoon);
    setInterval(() => { try { render(false); } catch (e) { console.error('TopBar', e); } }, 1000);
    setInterval(() => { try { roadTick(); } catch (e) {} }, 5000); setTimeout(() => { try { roadTick(); } catch (e) {} }, 3000);
    window.addEventListener('resize', () => render(true));
  }
  return { open, render, fit, state: () => S, data, road: (n, a) => { RD.name = n; RD.area = a || ''; RD.at = Date.now(); RD.ll = null; render(false); } };
})();
