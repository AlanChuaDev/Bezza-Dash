/* =====================================================================
   测速「不再提醒」：拆掉的、假的、位置不对的相机，按一下以后就不念、不弹卡、地图上也不画
   · 提醒卡右边「不再提醒这个」；地图上点相机图钉也可以；8 秒内可以撤销
   · 同一个位置 80 米内的都算同一支（官方名单 / OpenStreetMap / 自己标的一起不提醒）
   · 自己标记的：直接删掉那个标记
   · 只记在这台平板（store 'camHide'）；设置 → 测速相机「不再提醒的测速」可以一个一个还原
   ===================================================================== */
var CamHide = {
  R: 80,
  list: store.get('camHide', []),
  save() { store.set('camHide', this.list.slice(-300)); this.paintSet(); },
  has(c) { if (!c || !c.ll || !this.list.length) return false; return this.list.some(h => Math.abs(h.ll[0] - c.ll[0]) < 0.002 && Math.abs(h.ll[1] - c.ll[1]) < 0.002 && haversine(h.ll, c.ll) < this.R); },
  srcLbl(s) { return s === 'jpj' ? '官方名单' : s === 'mine' ? '你标记的' : s === 'osm' ? 'OpenStreetMap' : '测速'; },
  hide(c) {
    if (!c || !c.ll) return;
    const undo = { hid: null, mine: [] };
    // 自己标的（这个位置附近的）：直接删掉
    if (typeof MyCams !== 'undefined') { undo.mine = MyCams.list.filter(m => haversine(m.ll, c.ll) < this.R); if (undo.mine.length) { MyCams.list = MyCams.list.filter(m => !undo.mine.includes(m)); MyCams.save(); } }
    if (c.src !== 'mine') { undo.hid = { ll: [+c.ll[0].toFixed(6), +c.ll[1].toFixed(6)], max: c.max || null, src: c.src || '', at: Date.now() }; this.list.push(undo.hid); this.save(); }
    try { if (Alert.owner === 'cam') Alert.hide(); Cams.liveId = null; Cams._pinSig = ''; Cams._pinAt = 0; Cams.show(null); } catch (e) {}
    this.snack('已不再提醒这个测速' + (c.max ? ' · 限速 ' + c.max : ''), () => {
      if (undo.hid) { this.list = this.list.filter(h => h !== undo.hid); this.save(); }
      if (undo.mine.length && typeof MyCams !== 'undefined') { MyCams.list = MyCams.list.concat(undo.mine); MyCams.save(); }
      try { Cams._pinSig = ''; Cams._pinAt = 0; } catch (e) {}
      toast('已撤销，这个测速会照常提醒', 2500);
    });
  },
  restore(i) { this.list.splice(i, 1); this.save(); try { Cams._pinSig = ''; Cams._pinAt = 0; } catch (e) {} },
  snack(txt, undo) {
    let el = $('camSnack');
    if (!el) {
      el = document.createElement('div'); el.id = 'camSnack'; el.innerHTML = '<span></span><button>撤销</button>'; document.body.appendChild(el);
      el.querySelector('button').addEventListener('click', () => { el.classList.remove('show'); clearTimeout(this._st); if (this._undo) this._undo(); this._undo = null; });
    }
    el.querySelector('span').textContent = txt; this._undo = undo; el.classList.add('show');
    clearTimeout(this._st); this._st = setTimeout(() => { el.classList.remove('show'); this._undo = null; }, 8000);
  },
  paintSet() { const n = $('camHidN'); if (n) n.textContent = this.list.length ? this.list.length + ' 个（点「管理」可以还原）' : '提醒时按「不再提醒这个」，或地图上点相机图钉'; },
  manage() {
    NavSheet.open('camhide', '不再提醒的测速');
    const d = t => { const x = new Date(t); return (x.getMonth() + 1) + ' 月 ' + x.getDate() + ' 日'; };
    $('nsBody').innerHTML = this.list.length ? this.list.map((h, i) => '<div class="it"><div class="ar">' + EventIcons.or('camera') + '</div><div class="tx"><b>' + (h.max ? '限速 ' + h.max : '测速照相') + '</b><span>' + this.srcLbl(h.src) + ' · ' + d(h.at) + '</span></div><button class="pbtn" data-camhid="' + i + '">还原</button></div>').join('')
      : '<div class="msg">没有。测速提醒弹出来时按「不再提醒这个」，或者在地图上点相机图钉，就会记在这里。</div>';
  }
};
(function () {
  const st = document.createElement('style');
  st.textContent = '#alertBox .abtn{margin-left:2.4vh;padding:1.2vh 2vh;border-radius:1.4vh;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.1);color:inherit;font-size:1.9vh;white-space:nowrap;flex:none}'
    + '#camSnack{position:fixed;z-index:89;left:50%;bottom:16vh;transform:translateX(-50%) translateY(2vh);display:flex;align-items:center;gap:2vh;padding:1.1vh 1.1vh 1.1vh 2.6vh;border-radius:2vh;background:rgba(20,26,36,.96);border:1px solid rgba(255,255,255,.15);color:#e8edf6;font-size:2vh;opacity:0;pointer-events:none;transition:opacity .2s,transform .2s}'
    + '#camSnack.show{opacity:1;pointer-events:auto;transform:translateX(-50%)}#camSnack button{padding:1.1vh 2.2vh;border-radius:1.4vh;border:0;background:#4b9bff;color:#fff;font-size:1.9vh}';
  document.head.appendChild(st);
  document.addEventListener('click', e => {
    if (e.target.id === 'camHidList') { CamHide.manage(); return; }
    const r = e.target.closest('[data-camhid]'); if (r) { CamHide.restore(+r.dataset.camhid); CamHide.manage(); toast('已还原，这个测速会照常提醒', 2000); }
  });
  new MutationObserver(() => { if ($('camHidN') && !$('camHidN').dataset.p) { $('camHidN').dataset.p = 1; CamHide.paintSet(); } }).observe(document.body, { childList: true, subtree: true });
})();
