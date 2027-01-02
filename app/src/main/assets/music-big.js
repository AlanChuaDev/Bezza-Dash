/* =====================================================================
   地图拉满（70%，不是全屏地图）时的音乐
   · 音乐卡（C 改）：大封面大歌名、中间三个大按钮，爱心 / 随机 / 循环 / 歌词模式缩小放右上角（纯 CSS，靠 #pg-home.mapmax）
   · 大播放画面（D）：把底栏的音乐 App 图标拖到右边车那一栏才打开
       第 1 页黑胶唱片（播放时转、暂停停下、唱臂抬起）→ 左滑第 2 页歌词 → 再左滑第 3 页满版封面
       右上角的车速（含 ECO、限速）是原本那一块，盖在上面照常显示
       收起：点「收起」、往下滑、或把地图拉小
   ===================================================================== */
var MusicBig = (function () {
  const pg = $('pg-home'), cp = $('carPanel');
  const MUSIC_PKGS = ['com.google.android.apps.youtube.music', 'app.revanced.android.apps.youtube.music', 'com.spotify.music', 'com.luna.music',
    'com.netease.cloudmusic', 'com.tencent.qqmusic', 'com.kugou.android', 'com.joox.joox', 'com.apple.android.music', 'deezer.android.app'];
  const css = `
#pg-home.mapmax .media .mp-music{position:relative}
#pg-home.mapmax .media .top2{padding:1.5vh 19vh 1vh 1.6vh;gap:1.5vh}
#pg-home.mapmax .media .art{width:7vh;height:7vh;border-radius:1.2vh}
#pg-home.mapmax .media .tt b{font-size:2.6vh;font-weight:700}
#pg-home.mapmax .media .tt span{font-size:1.75vh;margin-top:.4vh}
#pg-home.mapmax .media .tt .lyr{font-size:1.9vh}
#pg-home.mapmax .media .prog{margin:0 1.8vh}
#pg-home.mapmax .media .bt{grid-template-columns:repeat(3,1fr);padding:.8vh 2vh 1.2vh;align-items:center}
#pg-home.mapmax .media .bt .ex{position:absolute;top:1.3vh;width:3.6vh;height:3.6vh;padding:0}
#pg-home.mapmax .media .bt .ex .ico.ln{width:2.1vh;height:2.1vh}
#pg-home.mapmax .media .bt #mLike{right:16.6vh}
#pg-home.mapmax .media .bt #mShuf{right:12.8vh}
#pg-home.mapmax .media .bt #mRep{right:9vh}
#pg-home.mapmax .media .bt #mRep.one::after{top:.2vh;right:.1vh}
#pg-home.mapmax .media .lyrbtn{position:absolute;top:1.4vh;right:1.4vh;margin:0;height:3.2vh;min-width:6.8vh;padding:0 .8vh;font-size:1.2vh;justify-content:center;gap:.4vh}
#pg-home.mapmax .media .lyrbtn svg{width:1.7vh;height:1.7vh}
#pg-home.mapmax .media .bt button:not(.ex) .ico{width:3.8vh;height:3.8vh}
#pg-home.mapmax .media .bt #mPlay{justify-self:center;width:7.4vh;height:7.4vh;padding:0;border-radius:50%;background:var(--txt);color:var(--bg)}
#pg-home.mapmax .media .bt #mPlay .ico{width:3.4vh;height:3.4vh}

/* 拖音乐图标：跟着手指走的图标 + 车区上的放开框 */
body.mapmax #dkApps .di{touch-action:none}
#mbGhost{position:fixed;z-index:9999;pointer-events:none;width:9vh;height:9vh;margin:-4.5vh 0 0 -4.5vh;display:flex;align-items:center;justify-content:center;transform:scale(1.15);filter:drop-shadow(0 1.2vh 2vh #000b);transition:transform .15s}
#mbGhost .appic{width:7.5vh;height:7.5vh;font-size:3.6vh;border-radius:1.8vh;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;overflow:hidden}
#mbGhost .appic img{width:100%;height:100%;object-fit:cover}
.mbdrop{position:fixed;z-index:9990;box-sizing:border-box;border:.35vh dashed rgba(74,163,255,.55);border-radius:2.4vh;background:rgba(74,163,255,.07);display:none;align-items:center;justify-content:center;flex-direction:column;gap:1.2vh;color:#8cc4ff;font-size:2.1vh;font-weight:600;pointer-events:none;transition:background .15s,border-color .15s}
.mbdrop svg{width:6vh;height:6vh;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.mbdrop.show{display:flex}
.mbdrop.hot{background:rgba(74,163,255,.2);border-color:#4aa3ff;color:#fff}
.mbdrop.g{border-color:rgba(61,220,132,.6);background:rgba(61,220,132,.08);color:#8ff0bb}
.mbdrop.g.hot{background:rgba(61,220,132,.22);border-color:#3ddc84;color:#fff}

/* D：大播放画面（盖住车图和卡片；右上角车速那一排 z-index 3 在它上面） */
#musBig{position:absolute;inset:0;z-index:2;display:none;flex-direction:column;overflow:hidden;color:#fff;background:#07090e;touch-action:none;user-select:none}
#carPanel.mbon .lyrspot{visibility:hidden}
#carPanel.mbon .spdrow{padding-right:var(--mbr,0px)}
#pg-home .carpanel.mbon{margin-left:calc(-1 * var(--mbl,0px));margin-right:calc(-1 * var(--mbr,0px));z-index:2}
#musBig.show{display:flex;animation:mbIn .28s ease-out}
@keyframes mbIn{from{opacity:0;transform:translateY(3vh)}to{opacity:1;transform:none}}
#musBig .mb-bg{position:absolute;inset:-12%;background:var(--mbart,none) center/cover;filter:blur(36px) saturate(1.4) brightness(.55);opacity:.9;z-index:-1;transition:opacity .4s}
#musBig.p2 .mb-bg{opacity:.5}
#musBig .mb-top{height:14vh;flex:none;padding:1.6vh 1.6vh 0}
#musBig .mb-x{display:inline-flex;align-items:center;gap:.6vh;height:4.2vh;padding:0 1.6vh 0 1.2vh;border-radius:99px;background:#ffffff1f;border:1px solid #ffffff2a;color:#fff;font-size:1.7vh}
#musBig .mb-x svg{width:2vh;height:2vh;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
#musBig .mb-stage{flex:1 1 0;min-height:0;position:relative;overflow:visible}
#musBig .mb-pages{display:flex;height:100%;transition:transform .32s cubic-bezier(.2,.8,.2,1)}
#musBig .mb-pg{flex:0 0 100%;height:100%;position:relative;display:flex;align-items:center;justify-content:center}
#musBig .mb-vin{position:relative;height:100%;aspect-ratio:1;max-width:92%;margin-top:1vh}
#musBig .mb-disc{position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,#0000 20.5%,#111 21%,#0b0b0d 23%,#0000 23.5%),repeating-radial-gradient(circle,#0c0c0e 0 .18vh,#1b1b1f .18vh .3vh);box-shadow:0 2.4vh 5vh #000c,inset 0 0 0 .3vh #2a2a2e;animation:mbspin 10s linear infinite;animation-play-state:paused}
#musBig.play .mb-disc{animation-play-state:running}
@keyframes mbspin{to{transform:rotate(360deg)}}
#musBig .mb-lbl{position:absolute;left:29%;top:29%;width:42%;height:42%;border-radius:50%;overflow:hidden;background:linear-gradient(135deg,var(--accent),#7c5cff)}
#musBig .mb-lbl img,#musBig .mb-cov img{width:100%;height:100%;object-fit:cover;display:none}
#musBig.hasart .mb-lbl img,#musBig.hasart .mb-cov img{display:block}
#musBig .mb-hole{position:absolute;left:50%;top:50%;width:3.5%;height:3.5%;transform:translate(-50%,-50%);border-radius:50%;background:#ddd;box-shadow:0 0 0 .35vh #0009}
#musBig .mb-shine{position:absolute;inset:0;border-radius:50%;pointer-events:none;background:conic-gradient(from 30deg,#0000 0 6%,#ffffff26 11%,#0000 17%,#0000 50%,#ffffff1c 56%,#0000 62%,#0000)}
#musBig .mb-arm{position:absolute;right:-6%;top:4%;width:36%;height:70%;overflow:visible;transform-origin:78% 7%;transform:rotate(-24deg);transition:transform .7s cubic-bezier(.3,.7,.3,1);filter:drop-shadow(0 .8vh .8vh #000a);pointer-events:none}
#musBig.play .mb-arm{transform:rotate(0)}
#musBig .mb-lyr{position:absolute;inset:0 2.6vh;display:flex;flex-direction:column;justify-content:center;gap:1.5vh;overflow:hidden;mask-image:linear-gradient(#0000,#000 18%,#000 82%,#0000)}
#musBig .mb-lyr p{margin:0;font-size:2.1vh;color:#ffffff66;line-height:1.35;transition:all .3s}
#musBig .mb-lyr p.on{font-size:3.2vh;color:#5fd4ff;font-weight:700}
#musBig .mb-lyr .none{text-align:center;color:#ffffff88;font-size:2vh}
#musBig .mb-cov{position:absolute;inset:0;background:linear-gradient(135deg,var(--accent),#7c5cff);mask-image:linear-gradient(#000 60%,#0000)}
#musBig .mb-info{flex:none;padding:1vh 2.6vh 0}
#musBig .mb-t{font-size:3.4vh;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#musBig .mb-a{font-size:1.9vh;color:#ffffffaa;margin-top:.3vh;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#musBig .mb-l{font-size:2.4vh;font-weight:600;color:#f5c16c;margin-top:.6vh;min-height:3.2vh;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#musBig.p1 .mb-l{visibility:hidden}
#musBig .mb-bar{height:.55vh;border-radius:99px;background:#ffffff2e;margin-top:1.2vh;overflow:hidden}
#musBig .mb-bar i{display:block;height:100%;background:#fff;transform-origin:0 50%;transform:scaleX(0);transition:transform 1s linear}
#musBig .mb-tm{display:flex;justify-content:space-between;font-size:1.45vh;color:#ffffffaa;margin-top:.7vh}
#musBig .mb-ctl{display:flex;align-items:center;justify-content:space-between;padding:.4vh .4vh 0}
#musBig .mb-ctl button{width:8vh;height:8vh;display:flex;align-items:center;justify-content:center;color:#fff}
#musBig .mb-ctl .ico{width:4.4vh;height:4.4vh;fill:currentColor;stroke:none}
#musBig .mb-ctl .pp{width:9.6vh;height:9.6vh;border-radius:50%;background:#fff;color:#07090e}
#musBig .mb-sub{display:flex;align-items:center;justify-content:space-between;padding:.4vh 0 0}
#musBig .mb-sub button{height:4.4vh;min-width:5vh;display:flex;align-items:center;justify-content:center;gap:.5vh;color:#ffffffbb;font-size:1.4vh}
#musBig .mb-sub .ico{width:2.5vh;height:2.5vh;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#musBig .mb-sub .on{color:#4aa3ff}#musBig .mb-sub .na{opacity:.4}
#musBig .mb-sub [data-k=like].on{color:#ff4d6d}#musBig .mb-sub [data-k=like].on .ico{fill:currentColor}
#musBig .mb-sub [data-k=lyr]{border:1px solid #ffffff44;border-radius:99px;padding:0 1.2vh}
#musBig .mb-sub [data-k=lyr] svg{width:1.9vh;height:1.9vh;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
#musBig .mb-dots{flex:none;display:flex;justify-content:center;gap:.9vh;padding:.8vh 0 1.2vh}
#musBig .mb-dots i{width:.8vh;height:.8vh;border-radius:99px;background:#ffffff44;transition:all .25s}
#musBig .mb-dots i.on{width:2.4vh;background:#fff}
`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const ic = k => '<svg class="ico" viewBox="0 0 24 24">' + (ICONS[k] || '') + '</svg>';
  const icl = k => '<svg class="ico ln" viewBox="0 0 24 24">' + (ICONS[k] || '') + '</svg>';
  const ARM = '<svg class="mb-arm" viewBox="0 0 100 200"><circle cx="78" cy="14" r="12" fill="#2b2f36" stroke="#5a5f68" stroke-width="2"/><circle cx="78" cy="14" r="5" fill="#c9ccd2"/>'
    + '<path d="M78 14 L70 150 Q68 168 52 178" stroke="#d9dce2" stroke-width="5" fill="none" stroke-linecap="round"/><rect x="36" y="170" width="20" height="14" rx="3" fill="#9aa0a8" transform="rotate(28 46 177)"/></svg>';

  const box = document.createElement('div'); box.id = 'musBig';
  box.innerHTML = '<div class="mb-bg"></div>'
    + '<div class="mb-top"><button class="mb-x" id="mbX"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>收起</button></div>'
    + '<div class="mb-stage"><div class="mb-pages" id="mbPages">'
    + '<div class="mb-pg"><div class="mb-vin"><div class="mb-disc"><div class="mb-lbl"><img alt="" draggable="false"></div><div class="mb-hole"></div></div><div class="mb-shine"></div>' + ARM + '</div></div>'
    + '<div class="mb-pg"><div class="mb-lyr" id="mbLyr"></div></div>'
    + '<div class="mb-pg"><div class="mb-cov"><img alt="" draggable="false"></div></div>'
    + '</div></div>'
    + '<div class="mb-info"><div class="mb-t" id="mbT"></div><div class="mb-a" id="mbA"></div><div class="mb-l" id="mbL"></div>'
    + '<div class="mb-bar"><i id="mbBar"></i></div><div class="mb-tm"><span id="mbP">0:00</span><span id="mbR">-0:00</span></div>'
    + '<div class="mb-ctl"><button data-c="prev" aria-label="上一首">' + ic('prev') + '</button><button class="pp" data-c="toggle" id="mbPlay" aria-label="播放">' + ic('play') + '</button><button data-c="next" aria-label="下一首">' + ic('next') + '</button></div>'
    + '<div class="mb-sub"><button data-k="like" aria-label="收藏">' + icl('heart') + '</button><button data-k="shuffle" aria-label="随机播放">' + icl('shuffle') + '</button><button data-k="repeat" aria-label="循环播放">' + icl('repeat') + '</button><button data-k="lyr" aria-label="歌词模式"><svg viewBox="0 0 24 24"></svg><span></span></button></div></div>'
    + '<div class="mb-dots" id="mbDots"><i class="on"></i><i></i><i></i></div>';
  cp.appendChild(box);
  /* 拖图标时的两个放开框：左边 = 地图卡片，右边 = 车区 */
  const mkDrop = () => { const e = document.createElement('div'); e.className = 'mbdrop'; e.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></svg><span></span>'; document.body.appendChild(e); return e; };
  const dropL = mkDrop(), dropR = mkDrop();

  const M = {
    on: false, page: Math.max(0, Math.min(2, +store.get('musBigPage', 0) || 0)), timer: 0, lyrKey: '',
    max() { return pg.classList.contains('mapmax'); },
    isMusic(a) { return !!a && (a.pkg === (CFG.musicPkg || YTM_PKG) || a.pkg === YTM_PKG || MUSIC_PKGS.includes(a.pkg) || /music|音乐/i.test(a.name || '')); },
    open() {
      if (!this.max()) return;
      this.on = true; this.fill(); box.classList.add('show'); cp.classList.add('mbon'); this.go(this.page, true); this.render();
      clearInterval(this.timer); this.timer = setInterval(() => this.render(), 500);
    },
    close() {
      if (!this.on) return; this.on = false; box.classList.remove('show'); cp.classList.remove('mbon'); clearInterval(this.timer); this.timer = 0;
    },
    /* 占满：左边盖到地图卡片边（分隔线把手照样在上面可以拉），右边贴到屏幕边 */
    fill() {
      const ms = pg.querySelector('.mapslot'), sp = $('splitter'), r = pg.getBoundingClientRect();
      const l = ms && sp ? Math.max(0, sp.getBoundingClientRect().right - ms.getBoundingClientRect().right) : 0;
      cp.style.setProperty('--mbl', Math.round(l) + 'px'); cp.style.setProperty('--mbr', Math.max(0, Math.round(innerWidth - r.right)) + 'px');
    },
    go(i, quiet) {
      this.page = Math.max(0, Math.min(2, i)); if (!quiet) store.set('musBigPage', this.page);
      $('mbPages').style.transform = 'translateX(' + (-100 * this.page) + '%)';
      [...$('mbDots').children].forEach((d, k) => d.classList.toggle('on', k === this.page));
      box.classList.toggle('p1', this.page === 1); box.classList.toggle('p2', this.page === 2);
      this.lyrKey = ''; this.render();
    },
    render() {
      if (!this.on) return;
      const has = MEDIA.has, art = has && MEDIA.art ? MEDIA.art : '';
      box.classList.toggle('play', !!MEDIA.playing); box.classList.toggle('hasart', !!art);
      if (box.dataset.art !== art) {
        box.dataset.art = art; box.querySelectorAll('.mb-lbl img,.mb-cov img').forEach(im => { if (art) im.src = art; else im.removeAttribute('src'); });
        box.style.setProperty('--mbart', art ? 'url("' + art.replace(/"/g, '%22') + '")' : 'none');
      }
      $('mbT').textContent = has ? (MEDIA.title || '未知曲目') : '没有正在播放';
      $('mbA').textContent = has ? (MEDIA.artist || '未知歌手') : '按 ▶ 开始播放';
      const L = typeof Lyrics !== 'undefined' ? Lyrics : null, lines = L && L.lines, i = lines ? L.idx() : -1;
      $('mbL').textContent = lines && i >= 0 ? lines[i].x : '';
      const pos = has ? Math.max(0, MEDIA.position + (MEDIA.playing && MEDIA.posAt ? (Date.now() - MEDIA.posAt) / 1000 : 0)) : 0, dur = has ? MEDIA.duration : 0;
      $('mbBar').style.transform = 'scaleX(' + (dur > 0 ? Math.min(1, pos / dur) : 0).toFixed(4) + ')';
      $('mbP').textContent = fmt(Math.min(pos, dur || pos)); $('mbR').textContent = '-' + fmt(Math.max(0, dur - pos));
      const pl = $('mbPlay'), want = MEDIA.playing ? 'pause' : 'play';
      if (pl.dataset.s !== want) { pl.dataset.s = want; pl.innerHTML = ic(want); }
      box.querySelectorAll('.mb-sub [data-k]').forEach(b => {
        const src = $({ like: 'mLike', shuffle: 'mShuf', repeat: 'mRep', lyr: 'mLyrBtn' }[b.dataset.k]); if (!src) return;
        b.classList.toggle('on', src.classList.contains('on')); b.classList.toggle('na', src.classList.contains('na'));
        if (b.dataset.k === 'lyr') { const n = $('mLyrN'), g = $('mLyrIc'); if (n) b.lastChild.textContent = n.textContent; if (g && b.firstChild.innerHTML !== g.innerHTML) b.firstChild.innerHTML = g.innerHTML; b.classList.toggle('on', !src.classList.contains('off')); }
      });
      if (this.page === 1) this.paintLyr(lines, i, L);
    },
    paintLyr(lines, i, L) {
      const key = (MEDIA.title + '|' + MEDIA.artist) + '#' + i + '#' + !!lines;
      if (key === this.lyrKey) return; this.lyrKey = key;
      const el = $('mbLyr');
      if (!lines || !lines.length) { const p = L && L.plain; el.innerHTML = p ? p.split(/\n/).filter(Boolean).slice(0, 8).map(x => '<p>' + esc(x) + '</p>').join('') : '<div class="none">' + (MEDIA.has ? '这首歌没有歌词' : '没有正在播放') + '</div>'; return; }
      const a = Math.max(0, i - 2), out = [];
      for (let k = a; k < Math.min(lines.length, a + 6); k++) out.push('<p' + (k === i ? ' class="on"' : '') + '>' + esc(lines[k].x) + '</p>');
      el.innerHTML = out.join('');
    }
  };
  function fmt(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

  /* 地图是不是拉满（不是全屏地图页）：看 --mw；变小了就收起 D */
  function check() {
    const mw = parseFloat(pg.style.getPropertyValue('--mw')) || 0, on = mw >= 0.69 && !pg.classList.contains('mapoff');
    if (pg.classList.contains('mapmax') !== on) { pg.classList.toggle('mapmax', on); document.body.classList.toggle('mapmax', on); }
    if (!on) { M.close(); if (GrabPop) GrabPop.close(); }
  }
  new MutationObserver(check).observe(pg, { attributes: true, attributeFilter: ['style', 'class'] });
  check();

  /* D 里面的按钮 */
  $('mbX').addEventListener('click', () => M.close());
  box.addEventListener('click', e => {
    const c = e.target.closest('[data-c]'); if (c) { mediaCmd(c.dataset.c); setTimeout(() => M.render(), 300); return; }
    const k = e.target.closest('.mb-sub [data-k]');
    if (k) { const src = $({ like: 'mLike', shuffle: 'mShuf', repeat: 'mRep', lyr: 'mLyrBtn' }[k.dataset.k]); if (src) src.click(); setTimeout(() => M.render(), 300); }
  });
  /* 左右滑换页，往下滑收起 */
  (function () {
    let d = null;
    box.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; d = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
    box.addEventListener('pointermove', e => {
      if (!d || e.pointerId !== d.id || d.dir) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.2) d.dir = 'x'; else if (dy > 12 && dy > Math.abs(dx) * 1.2) d.dir = 'y';
    });
    const end = e => {
      if (!d || e.pointerId !== d.id) return; const s = d; d = null;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (s.dir === 'x' && Math.abs(dx) > 40) M.go(M.page + (dx < 0 ? 1 : -1));
      else if (s.dir === 'y' && dy > 60) M.close();
    };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', () => { d = null; });
  })();

  /* 小窗口（三星弹出窗口），两个固定位置：
     · 右边车区：左贴地图、右贴屏幕边、上下跟地图一样高
     · 左边地图：跟地图卡片一样的位置和大小
     地图拉小就全部收起（靠无障碍按小窗的「最小化」） */
  var GrabPop = {
    open: {},                                                          // 开着的小窗：包名 → 名字
    rect(kind) {
      const ms = pg.querySelector('.mapslot').getBoundingClientRect(), c = cp.getBoundingClientRect();
      return kind === 'gmap' ? { l: ms.left, t: ms.top, r: ms.right, b: ms.bottom } : { l: ms.right + 2, t: c.top, r: innerWidth, b: c.bottom };
    },
    top() { return this.rect('grab').t; },
    show(a, kind) {
      if (!a) return; const b = BRIDGE(); if (kind !== 'gmap') M.close();
      if (!b || !b.openAppPopup) { openApp(a); return; }
      const R = this.rect(kind), W = innerWidth, H = innerHeight;
      let ok = false; try { ok = b.openAppPopup(a.pkg, R.l / W, R.t / H, R.r / W, R.b / H); } catch (e) {}
      if (!ok) { openApp(a); return; }
      this.open[a.pkg] = { name: a.name || a.pkg, zone: kind, color: a.color || '', icon: a.icon || '' }; paintSave();
    },
    close() {
      const b = BRIDGE();
      Object.keys(this.open).forEach(pk => {
        const name = this.open[pk].name; delete this.open[pk]; let r = '';
        try { r = b && b.closeAppPopup ? String(b.closeAppPopup(pk)) : ''; } catch (e) {}
        if (r === 'fail') toast('收不起 ' + name + ' 小窗，请按小窗上的「最小化」', 3200);
        else if (r === 'noa11y') toast('要打开无障碍「Bezza Dash 防全屏」才能自动收起小窗', 3600);
      });
      paintSave();
    }
  };
  M.grab = GrabPop;

  /* 小窗组合：开着小窗时底栏出现「☆ 收藏组合」，收藏后变成「更多」里的一个 App（可以像别的 App 一样拖到底栏）。
     点组合：地图拉满，照收藏时的位置一起打开；全部开着时再点 = 一键收回，回到打开前的主页面 */
  const saveBtn = document.createElement('button'); saveBtn.className = 'di'; saveBtn.id = 'dkComboSave'; saveBtn.style.display = 'none';
  saveBtn.innerHTML = '<div class="appic" style="background:none;border:2px dashed #ffc04d;color:#ffc04d;box-sizing:border-box">☆</div><small style="color:#ffc04d">收藏组合</small>';
  const more = $('dk-apps'); if (more) more.parentNode.insertBefore(saveBtn, more);
  function curCombo() { return Object.keys(GrabPop.open).map(pk => { const o = GrabPop.open[pk]; return { pkg: pk, name: o.name, zone: o.zone, color: o.color, icon: o.icon }; }).sort((a, b) => a.zone === 'gmap' ? -1 : 1); }
  function comboKey(list) { return 'combo:' + list.map(x => x.zone + '=' + x.pkg).join('+'); }
  function paintSave() {
    const list = curCombo(), k = comboKey(list);
    saveBtn.style.display = list.length && !CFG.apps.some(a => a.pkg === k) ? '' : 'none';
  }
  saveBtn.addEventListener('click', () => {
    const list = curCombo(); if (!list.length) return;
    const k = comboKey(list); if (CFG.apps.some(a => a.pkg === k)) return;
    const short = n => String(n || '').replace(/\s*(driver|maps?)$/i, '').split(/\s+/)[0] || n;
    CFG.apps.push({ name: list.map(x => short(x.name)).join('+'), pkg: k, combo: list.map(x => ({ pkg: x.pkg, name: x.name, zone: x.zone, color: x.color, icon: x.icon })) });
    saveCfg(); renderApps(); paintSave();
    toast('已收藏到「更多」：长按图标可以拖到底栏', 3200);
  });
  M.comboIcon = a => {
    const cell = (x, f) => x ? '<i style="flex:' + f + ';display:flex;align-items:center;justify-content:center;overflow:hidden;font-style:normal;background:' + esc(x.icon ? '#fff' : (x.color || '#556')) + '">'
      + (x.icon ? '<img src="' + x.icon + '" alt="" draggable="false" style="width:100%;height:100%;object-fit:cover">' : esc((x.name || '?').trim().charAt(0).toUpperCase())) + '</i>' : '<i style="flex:' + f + ';background:#ffffff22"></i>';
    const L = a.combo.find(x => x.zone === 'gmap'), Rr = a.combo.find(x => x.zone !== 'gmap');
    return '<div class="appic" style="display:flex;gap:2px;padding:2px;box-sizing:border-box;background:#4aa3ff;overflow:hidden">' + cell(L, 7) + cell(Rr, 3) + '</div>';
  };
  let comboPrev = null;
  M.combo = a => {
    const list = a.combo || [];
    if (list.length && list.every(x => GrabPop.open[x.pkg])) {               // 全部开着 → 一键收回
      const to = comboPrev == null ? 0 : comboPrev; comboPrev = null;
      GrabPop.close(); if (Split.get() !== to) Split.set(to);
      return;
    }
    if (Pages.cur !== 'home') Pages.go('home');
    if (!list.some(x => GrabPop.open[x.pkg])) comboPrev = Split.get() >= 0.69 ? 0 : Split.get();   // 记住打开前的样子（已经拉满的话，收回就是什么都没有的主页面）
    const go = () => list.forEach((x, i) => setTimeout(() => { if (!GrabPop.open[x.pkg]) GrabPop.show({ pkg: x.pkg, name: x.name, color: x.color, icon: x.icon }, x.zone); }, i * 450));
    if (!M.max()) { Split.set(Split.MAX || 0.7); setTimeout(go, 500); } else go();
  };
  /* 底栏图标拖放（只在地图拉满时；平常点一下照样打开 App）：
     任何 App 拖到左边地图 → 小窗开在地图卡片位置、大小一样；拖到右边车区 → 小窗开在车区位置
     音乐 App 拖到右边车区 → 照旧开音乐大画面 */
  (function () {
    const dk = $('dkApps'); let d = null, ghost = null;
    const mark = () => dk.querySelectorAll('[data-app]').forEach(b => b.classList.toggle('mus', M.isMusic(CFG.apps[+b.dataset.app])));
    new MutationObserver(mark).observe(dk, { childList: true }); mark();
    const over = (x, y, R) => x >= R.l && x <= R.r && y >= R.t && y <= R.b;
    const place = (el, R, txt, green) => { Object.assign(el.style, { left: R.l + 'px', top: R.t + 'px', width: (R.r - R.l) + 'px', height: (R.b - R.t) + 'px' }); el.lastChild.textContent = txt; el.classList.toggle('g', green); el.classList.add('show'); };
    dk.addEventListener('pointerdown', e => {
      const b = e.target.closest('[data-app]'); if (!b || !M.max() || d) return;
      if ((CFG.apps[+b.dataset.app] || {}).combo) return;            // 组合不能拖（点一下就是一起打开）
      d = { x: e.clientX, y: e.clientY, id: e.pointerId, b, on: false, a: CFG.apps[+b.dataset.app], mus: b.classList.contains('mus') };
      b.classList.add('drag'); try { b.setPointerCapture(e.pointerId); } catch (_) {}
    });
    document.addEventListener('pointermove', e => {
      if (!d || e.pointerId !== d.id) return;
      if (!d.on) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 14) return;
        d.on = true; ghost = document.createElement('div'); ghost.id = 'mbGhost';
        const ap = d.b.querySelector('.appic, img, svg'); ghost.innerHTML = ap ? ap.outerHTML : ''; document.body.appendChild(ghost);
        const nm = (d.a && d.a.name) || '';
        d.L = GrabPop.rect('gmap'); d.R = GrabPop.rect('grab');
        place(dropL, d.L, '放开 = 在地图这里开 ' + nm, true);
        place(dropR, d.R, d.mus && !M.on ? '放开 = 音乐大画面' : '放开 = 在这里开 ' + nm, !(d.mus && !M.on));
        try { navigator.vibrate && navigator.vibrate(12); } catch (_) {}
      }
      ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
      dropL.classList.toggle('hot', over(e.clientX, e.clientY, d.L)); dropR.classList.toggle('hot', over(e.clientX, e.clientY, d.R));
      e.preventDefault();
    }, { passive: false });
    const end = e => {
      if (!d || e.pointerId !== d.id) return; const s = d; d = null; s.b.classList.remove('drag');
      if (!s.on) return;
      if (ghost) { ghost.remove(); ghost = null; } [dropL, dropR].forEach(x => x.classList.remove('show', 'hot'));
      if (typeof AppEdit !== 'undefined') AppEdit.justEnded = Date.now();     // 拖完不要再当成「点一下打开 App」
      if (e.type !== 'pointerup') return;
      if (over(e.clientX, e.clientY, s.L)) GrabPop.show(s.a, 'gmap');
      else if (over(e.clientX, e.clientY, s.R)) { if (s.mus && !M.on) M.open(); else GrabPop.show(s.a, 'grab'); }
    };
    document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  })();
  return M;
})();
