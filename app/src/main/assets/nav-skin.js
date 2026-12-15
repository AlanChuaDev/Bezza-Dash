/* =====================================================================
   导航画面样式（设置 → 地图 →「导航画面样式」：经典 / Waze 风，默认 Waze 风）
   · 只换外观：全部样式挂在 body.navskin 下面，而且只在导航中（body[data-nav=on]）生效；关掉 = 原来的样子
   · 转弯卡：大箭头 + 大字距离 + 路名；不到 200 米整张卡变亮蓝（#turn.soon，app.js 里加的 class）
   · 车道条：原来在转弯卡里面那一排（#turnLanes），搬到卡片下面自成一条；有车道资料才会出现
   · 左下角：圆形车速 + 圆形限速牌（#mapLim 原来在右下角）；超速时车速变红、限速牌脉动。主页分屏的地图不画这两个圆牌（右上角已经有），只在全屏地图页 / 分屏让出屏幕时画
   · 底部到达条：到达时间大字 + 剩余距离 / 时间；「＋ 加一站」「结束」「更多」还是原来那几个按钮
   · 路线：MapView.setRouteSkin（map-gl.js）= 更粗的亮蓝线 + 深蓝描边 + 白色方向箭头；车标放大加光圈
   · 颜色、版式都是自己用 CSS 画的，没有用别家的图标和素材
   ===================================================================== */
var NavSkin = {
  on() { return CFG.navSkin !== 'classic'; },
  apply() {
    const on = this.on();
    document.body.classList.toggle('navskin', on);
    try { if (MapView && MapView.setRouteSkin) MapView.setRouteSkin(on); } catch (e) {}
    this.tick();
  },
  /* 车速圆牌 + 超速（限速和超速的判断还是 SpeedLimit 原来那套，这里只是照着显示） */
  tick() {
    const el = $('wzSpd'); if (!el || !this.on() || document.body.dataset.nav !== 'on') return;
    const v = currentSpeed().v, t = v == null ? '--' : String(Math.round(v));
    if ($('wzSpdV').textContent !== t) $('wzSpdV').textContent = t;
    const over = !!SpeedLimit.over;
    el.classList.toggle('over', over); $('mapLim').classList.toggle('wz-over', over);
  }
};

(function () {
  const N = 'body.navskin[data-nav=on] ', D = 'html[data-theme=light] ' + N;
  const css = document.createElement('style');
  css.textContent = [
    // 颜色：夜间深蓝底亮字；白天转弯卡 / 车速用深蓝，到达条用白底深字
    'body.navskin{--wzCard:#0f1b2e;--wzFg:#fff;--wzSub:#aebed2;--wzSoon:#1687e0;--wzOn:#35b6ff;--wzLaneBg:rgba(15,27,46,.92);--wzLaneOff:#2b3c57;--wzLaneOffFg:#8ea3bd;--wzBar:#0f1b2e;--wzBarFg:#fff;--wzBarSub:#aebed2;--wzBtn:rgba(255,255,255,.14);--wzSh:0 .5vh 1.6vh rgba(0,0,0,.4)}',
    'html[data-theme=light] body.navskin{--wzCard:#1f3a5f;--wzSub:#c4d4e8;--wzSoon:#1f7ae6;--wzOn:#2f8cff;--wzLaneBg:rgba(31,58,95,.95);--wzLaneOff:#3a557a;--wzLaneOffFg:#b4c6dc;--wzBar:#fff;--wzBarFg:#14202b;--wzBarSub:#4a5a68;--wzBtn:#e9edf2;--wzSh:0 .5vh 1.6vh rgba(0,0,0,.28)}',

    /* ---- 转弯卡 ---- */
    N + '#turn{background:var(--wzCard)!important;color:var(--wzFg);border:0;border-radius:2.8vh;padding:1.6vh 3vh 1.6vh 1.6vh;gap:1.6vh;min-width:36vh;box-shadow:var(--wzSh);-webkit-backdrop-filter:none;backdrop-filter:none;transition:background .3s}',
    N + '#turn .ar{width:9vh;height:9vh;background:transparent;border-radius:0}',
    N + '#turn .ar svg{width:8.4vh;height:8.4vh;stroke:var(--wzFg);stroke-width:2.9}',
    N + '#turn .d{font-size:5.6vh;font-weight:800;line-height:1.05;color:var(--wzFg);letter-spacing:-.01em}',
    N + '#turn .r{font-size:2.2vh;font-weight:500;color:var(--wzSub);margin-top:.5vh;max-width:42vh}',
    N + '#turn .pk{font-size:1.8vh;color:var(--wzFg)}',
    N + '#turn .sg{font-size:1.9vh;max-width:42vh}',
    N + '#turn .ds{font-size:1.9vh;background:var(--wzOn)}',
    N + '#turn.soon{background:var(--wzSoon)!important}',
    N + '#turn.soon .r{color:#fff}',
    N + '#turn.soon .ar svg{animation:wzNudge 1s ease-in-out infinite}',
    N + '#turn.peek{background:#5c636c!important}',
    N + '#turn.peek .ar{background:transparent}',
    '@keyframes wzNudge{50%{transform:scale(1.1)}}',

    /* ---- 车道条：转弯卡下面自成一条 ---- */
    N + '#turn .lanes{position:absolute;left:0;top:calc(100% + 1vh);flex-basis:auto;margin:0;padding:.8vh;gap:.8vh;border:0;border-radius:1.7vh;background:var(--wzLaneBg);box-shadow:var(--wzSh)}',
    N + '#turn .lanes i{width:4.8vh;height:5.8vh;border-radius:1vh;background:var(--wzLaneOff);color:var(--wzLaneOffFg)}',
    N + '#turn .lanes i.go{background:var(--wzOn);color:#fff}',
    N + '#turn .lanes svg{width:3.6vh;height:3.6vh;stroke-width:2.8}',

    /* ---- 左下角：车速圆牌 + 限速牌（主页分屏的地图上也显示；经典样式只在全屏地图页才有限速牌） ---- */
    '#wzSpd{display:none}',
    N + '#wzSpd{display:flex;left:1.6vh;bottom:14vh;width:9vh;height:9vh;border-radius:50%;flex-direction:column;align-items:center;justify-content:center;background:var(--wzCard);color:var(--wzFg);box-shadow:var(--wzSh);pointer-events:none;transition:background .3s}',
    N + '#wzSpd b{font-size:3.7vh;font-weight:800;line-height:1;font-variant-numeric:tabular-nums}',
    N + '#wzSpd small{font-size:1.35vh;font-weight:600;margin-top:.2vh;opacity:.85}',
    N + '#wzSpd.over{background:#e5484d;color:#fff;animation:limPulse 1s ease-in-out infinite}',
    N + '.mo-lim.on{display:flex}',
    N + '.mo-lim{right:auto;left:11.8vh;bottom:14vh;flex-direction:row;align-items:center;gap:1.2vh}',
    N + '.mo-lim .lim{width:9vh;height:9vh;border:1.05vh solid #e5484d;font-size:3.5vh;font-weight:800;color:#111;background:#fff;box-shadow:var(--wzSh)}',
    N + '.mo-lim.wz-over .lim{animation:wzOver 1s ease-in-out infinite}',
    N + '.mo-lim .camw{font-size:1.9vh;padding:1vh 1.6vh}',
    '@keyframes wzOver{0%,100%{transform:scale(1);box-shadow:0 0 0 0 rgba(229,72,77,.7)}50%{transform:scale(1.1);box-shadow:0 0 0 1.4vh rgba(229,72,77,0)}}',
    'body.navskin.radar[data-nav=on] .mo-lim{bottom:14vh}',
    /* 主页分屏的地图：右上角已经有车速和限速牌，左下角这两个圆牌就不重复画（全屏地图页、分屏让出屏幕的时候才要）；测速提醒小条还是留着 */
    'body[data-page=home]:not(.embedded)[data-nav=on].navskin #wzSpd,body[data-page=home]:not(.embedded)[data-nav=on].navskin .mo-lim .lim{display:none!important}',
    'body[data-page=home]:not(.embedded)[data-nav=on].navskin .mo-lim{left:1.6vh}',
    'body[data-page=home]:not(.embedded)[data-nav=on].navskin .hwbox{left:1.6vh}',
    N + '.hwbox{left:22.4vh;bottom:14vh}',                       // 「前方 R&R / 油站 / 出口」那块：让到车速、限速右边
    N + '.mo-rain{bottom:14vh}',

    /* ---- 底部到达条 ---- */
    N + '.mo.eta{transform:none;left:1.6vh;right:9.6vh;bottom:1.6vh;min-height:10.8vh;gap:1.4vh;padding:1.2vh 1.6vh 1.2vh 3vh;border:0;border-radius:3.2vh;background:var(--wzBar)!important;color:var(--wzBarFg);box-shadow:var(--wzSh);-webkit-backdrop-filter:none;backdrop-filter:none;box-sizing:border-box}',
    'body.navskin.radar[data-nav=on] .mo.eta{right:calc(3.2vh + min(46vh,100% - 14vh))}',
    N + '.mo.eta>div:first-child{flex:1;min-width:0;display:flex;flex-wrap:wrap;align-items:baseline;column-gap:2.2vh;row-gap:.2vh}',
    N + '.mo.eta #etaT{font-size:5.6vh;font-weight:800;line-height:1;color:var(--wzBarFg);letter-spacing:-.01em}',
    N + '.mo.eta #etaS{margin:0;font-size:2.3vh;color:var(--wzBarSub)}',
    N + '.mo.eta #etaS strong{font-size:3.2vh;font-weight:700;color:var(--wzBarFg)}',
    N + '.mo.eta #etaStop{flex-basis:100%;margin:0;font-size:1.9vh;font-weight:500;color:var(--wzOn);max-width:100%}',
    D + '.mo.eta #etaStop{color:#1668d6}',
    N + '.mo.eta button{height:7.6vh;padding:0 2.8vh;border:0;border-radius:99px;font-size:2.5vh;font-weight:700;flex:none;background:var(--wzBtn);color:var(--wzBarFg)}',
    N + '.mo.eta #navAddStop{background:var(--wzOn);color:#fff}',
    N + '.mo.eta #navEnd{background:#e5484d;color:#fff;min-width:11vh}',
    N + '.mo.eta button.more{width:7.6vh;padding:0}',
    N + '.mo.eta .more .ico{width:3.2vh;height:3.2vh}',

    /* ---- 地图拉得很窄（主页分屏）：到达条的字和按钮缩小一号，免得挤在一起 ---- */
    N + '#mapEl.wzn .mo.eta{padding:1vh 1.2vh 1vh 2vh;gap:.9vh;min-height:9.6vh;border-radius:2.6vh}',
    N + '#mapEl.wzn .mo.eta>div:first-child{flex-direction:column;align-items:flex-start;flex-wrap:nowrap;overflow:hidden}',
    N + '#mapEl.wzn .mo.eta #etaT{font-size:4vh}',
    N + '#mapEl.wzn .mo.eta #etaS{font-size:1.7vh}',
    N + '#mapEl.wzn .mo.eta #etaS strong{font-size:2.2vh}',
    N + '#mapEl.wzn .mo.eta #etaStop{font-size:1.6vh}',
    N + '#mapEl.wzn .mo.eta button{height:6.6vh;padding:0 1.4vh;font-size:2.1vh}',
    N + '#mapEl.wzn .mo.eta #navEnd{min-width:0}',
    N + '#mapEl.wzn .mo.eta button.more{width:6.6vh;padding:0}',

    /* ---- 车标：放大 + 蓝色光圈 ---- */
    N + '.gl-me::before{content:"";position:absolute;left:-6vh;top:-6vh;width:12vh;height:12vh;border-radius:50%;background:radial-gradient(circle,rgba(53,182,255,.42) 0,rgba(53,182,255,.16) 45%,rgba(53,182,255,0) 70%);pointer-events:none}',
    N + '.gl-me .gl-car{transform:scale(1.3);filter:drop-shadow(0 0 .5vh #fff) drop-shadow(0 .4vh .8vh rgba(0,0,0,.5))}'
  ].join('\n');
  document.head.appendChild(css);

  const sp = document.createElement('div'); sp.id = 'wzSpd'; sp.className = 'mo'; sp.innerHTML = '<b id="wzSpdV">--</b><small>km/h</small>';
  $('mapEl').insertBefore(sp, $('mapLim'));

  if (CFG.navSkin == null) CFG.navSkin = 'wz';              // 默认：Waze 风（没存进设置也照这个算）
  const show0 = SpeedLimit.show; SpeedLimit.show = function (lim) { show0.call(this, lim); NavSkin.tick(); };   // 每次定位之后跟着更新
  const apply0 = Settings.apply; Settings.apply = function (k) { apply0.call(this, k); if (k === 'navSkin') NavSkin.apply(); };
  const fitW = () => { const w = $('mapEl').clientWidth; if (w) $('mapEl').classList.toggle('wzn', w < innerHeight * 0.95); };   // 地图比 0.95 个屏幕高度还窄 = 窄版
  try { new ResizeObserver(fitW).observe($('mapEl')); } catch (e) { addEventListener('resize', fitW); } fitW();
  setInterval(() => NavSkin.tick(), 1000);                   // 车速也可能来自 OBD / ESP32，不一定等定位
  new MutationObserver(() => NavSkin.tick()).observe(document.body, { attributes: true, attributeFilter: ['data-nav'] });
  new MutationObserver(() => NavSkin.apply()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });   // 日夜切换：路线颜色跟着换
  NavSkin.apply();
})();
