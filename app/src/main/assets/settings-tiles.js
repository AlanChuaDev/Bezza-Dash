/* 设置页「小卡片」样式：把每张设置卡里的一行行设置，变成像「常用」那样有图标的小卡片。
   · 只改样子，不碰里面的开关、输入框（原来的 data-tog / data-in / data-seg 照样工作）
   · 收在「更多设置」里的冷门卡片保持原来的列表样子
   · 只有开关的小卡片：点整张卡就切换；点说明文字是展开说明
   分类：
   st-sw   开关（可带 ▶ 试听）     1 格
   st-w1   下拉 / 时间 / 一个按钮  1 格
   st-w2   多选一 / 滑杆 / 多按钮  2 格
   st-full 要打字的、纯说明        整行 */
const SetTiles = {
  P: {
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/>',
    gauge: '<path d="M12 14l4-4"/><path d="M3.3 19a10 10 0 1 1 17.4 0"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    spark: '<path d="M12 3l1.9 5.8L20 10l-5 3.6L16.5 20 12 16.6 7.5 20 9 13.6 4 10l6.1-1.2Z"/>',
    power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/>',
    thermo: '<path d="M14 14.8V4a2 2 0 1 0-4 0v10.8a4 4 0 1 0 4 0Z"/>',
    map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z"/><path d="M9 4v14M15 6v14"/>',
    cube: '<path d="m12 2 9 5v10l-9 5-9-5V7l9-5Z"/><path d="m3 7 9 5 9-5M12 12v10"/>',
    pulse: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    route: '<circle cx="6" cy="19" r="3"/><circle cx="18" cy="5" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/>',
    pin: '<path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="10" r="2.5"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2"/>',
    cam: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/>',
    alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
    coffee: '<path d="M17 8h1a4 4 0 0 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V8Z"/><path d="M6 2v2M10 2v2M14 2v2"/>',
    park: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/>',
    rise: '<path d="M17 18a5 5 0 0 0-10 0M12 2v7M4.2 10.2l1.4 1.4M1 18h2M21 18h2M18.4 11.6l1.4-1.4M23 22H1M8 6l4-4 4 4"/>',
    img: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    vol: '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/>',
    wifi: '<path d="M5 12.6a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0M12 20h.01"/>',
    door: '<path d="M3 21h18M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17"/><path d="M14 12h.01"/>',
    turn: '<path d="m15 14 5-5-5-5"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/>',
    flag: '<path d="M4 22V4a1 1 0 0 1 1-1h12l-2 4 2 4H5"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.8 7L3 21l2-6.2A8 8 0 1 1 21 12Z"/>',
    bt: '<path d="m7 7 10 10-5 5V2l5 5L7 17"/>',
    car: '<path d="M5 17H3v-5l2-5h14l2 5v5h-2"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5M5 12h14"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    dl: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3M16 7l3 3M14 9l2 2"/>',
    play: '<path d="m6 3 14 9-14 9V3Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    tune: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>'
  },
  /* 名称里有这些字就用这个图标（从上往下找，先找到的算） */
  K: [
    ['语言', 'globe'], ['日夜|夜间|外观|主题', 'moon'], ['亮度|调暗', 'sun'], ['小时制|开始$|时间|多久', 'clock'],
    ['常亮', 'eye'], ['开机', 'power'], ['动画|光效|样式', 'spark'], ['温度|过热|满血|温控', 'thermo'],
    ['帧|流畅', 'pulse'], ['3D|视角|楼房', 'cube'], ['相机|摄像|测速', 'cam'], ['车速|限速|超速', 'gauge'],
    ['路况|事件|Waze|警察', 'alert'], ['疲劳|休息', 'coffee'], ['停车|停多久', 'park'], ['早上|出门', 'rise'],
    ['街景', 'img'], ['收费', 'coin'], ['油站|店|地点|地名|R&R|捷径|住宅|公司', 'pin'],
    ['手机|分享|频道|服务器', 'phone'], ['锁', 'lock'], ['WiFi', 'wifi'], ['车门|尾箱', 'door'], ['路口|转弯', 'turn'],
    ['到达', 'flag'], ['语音|播报|指令|麦克风', 'mic'], ['音量|提示|声', 'vol'], ['歌|音乐|无障碍|全屏|预热', 'music'],
    ['消息|聊天|群组|WhatsApp|微信', 'chat'], ['蓝牙', 'bt'], ['OBD|胎压|车标|车辆|车头|油耗|油', 'car'],
    ['记录|日志|诊断|资料', 'list'], ['更新|下载|离线|空间|已存', 'dl'], ['密钥|Key|key', 'key'],
    ['搜索|查', 'search'], ['路线|导航|路网', 'route'], ['地图|底图|瓦片|跟着车|远近', 'map'], ['试听|试一下|再看|重播|测试', 'play']
  ],
  C: ['#6366f1', '#f59e0b', '#22c55e', '#3b82f6', '#ef4444', '#0ea5e9', '#a855f7', '#f97316', '#14b8a6', '#ec4899'],
  icon(name) {
    const hit = this.K.find(k => new RegExp(k[0]).test(name));
    let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const c = this.C[h % this.C.length];
    return '<span class="st-ic" style="background:linear-gradient(135deg,' + c + ',' + c + 'b8)"><svg viewBox="0 0 24 24">' + this.P[hit ? hit[1] : 'tune'] + '</svg></span>';
  },
  kind(l) {
    const q = s => l.querySelector(s), btns = l.querySelectorAll('button:not(.play)').length;
    if (q('input[type=text],input[type=search],input:not([type]),textarea')) return 'st-full';
    if (q('.seg')) return l.querySelectorAll('.seg button').length > 4 ? 'st-full' : 'st-w2';
    if (q('input[type=range]') || btns > 1) return 'st-w2';
    if (q('.tog') && !q('select,input,button:not(.play)')) return 'st-sw';
    if (q('select,input[type=time],input[type=number],.badge') || btns === 1) return 'st-w1';
    return 'st-full';
  },
  apply() {
    const el = $('sub-set'); if (!el) return;
    el.querySelectorAll('.sgrid .cardx[data-tab]:not(.st-more)').forEach(c => {
      c.classList.add('st-tiles');
      c.querySelectorAll(':scope > .sline').forEach(l => {
        const k = this.kind(l); l.classList.add('st-t', k);
        if (k === 'st-full') return;
        const lb = l.querySelector('.lb'), name = lb ? (lb.firstChild || {}).textContent || '' : '';
        l.insertAdjacentHTML('afterbegin', this.icon(name.trim()));
      });
    });
    /* 只有开关的小卡片：点卡片任何地方 = 按开关（点开关本身、按钮、说明文字除外） */
    el.querySelector('.sgrid').addEventListener('click', e => {
      const t = e.target.closest('.st-sw'); if (!t || e.target.closest('.tog,button,input,select,a,small')) return;
      const tog = t.querySelector('.tog'); if (!tog || tog.classList.contains('dis')) return;
      e.stopPropagation(); tog.click();
    });
  }
};
(() => {
  if (typeof Settings === 'undefined') return;
  const fold = Settings.fold;
  Settings.fold = function () { fold.call(this); try { SetTiles.apply(); } catch (e) { console.warn('tiles', e); } };
  const css = `
#sub-set .cardx.st-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-flow:row dense;gap:1.2vh;background:none;border:0;padding:0;margin-bottom:2.6vh}
#sub-set .st-tiles>*{grid-column:1/-1}
#sub-set .st-tiles>h3{margin:0 .4vh -.2vh}
#sub-set .st-tiles>.st-t{position:relative;background:var(--card);border:1px solid var(--edge);border-radius:1.8vh;padding:1.5vh 1.7vh;transition:border-color .15s,background .15s,transform .08s}
/* 每张小卡片一样高、一样的排法：左上图标，旁边名称和一行说明；开关在右上，其它控件在下面 */
.st-tiles>.st-t.st-sw,.st-tiles>.st-t.st-w1,.st-tiles>.st-t.st-w2{display:grid;grid-template-columns:auto minmax(0,1fr) auto;grid-template-rows:auto 1fr;column-gap:1.2vh;row-gap:1vh;align-items:start;min-height:12.5vh}
#sub-set .st-tiles>.st-sw,#sub-set .st-tiles>.st-w1{grid-column:span 1}
#sub-set .st-tiles>.st-w2{grid-column:span 2}
#sub-set .st-tiles>.st-full{min-height:0;flex-direction:row;align-items:center;justify-content:space-between}
#sub-set .st-ic{grid-column:1;grid-row:1;width:4.2vh;height:4.2vh;border-radius:1.2vh;display:flex;align-items:center;justify-content:center;color:#fff}
#sub-set .st-ic svg{width:2.4vh;height:2.4vh;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#sub-set .st-t:not(.st-full)>.lb{grid-column:2/4;grid-row:1;font-weight:500;line-height:1.3;align-self:center;min-width:0}
#sub-set .st-tiles>.st-sw>.lb{grid-column:2;grid-row:1/3;align-self:start}
#sub-set .st-tiles>.st-sw>.lb small:not([id]){-webkit-line-clamp:2}
#sub-set .st-tiles>.st-sw>.lb.cut{padding-right:0}
#sub-set .st-tiles>.st-sw>.lb.cut::after{display:none}
#sub-set .st-t:not(.st-full)>.lb.cut{padding-right:3vh}
#sub-set .st-t:not(.st-full)>*:not(.st-ic):not(.lb){grid-column:1/-1;grid-row:2;align-self:end}
#sub-set .st-sw>.tog,#sub-set .st-sw>.sndr{grid-column:3!important;grid-row:1!important;align-self:start!important}
#sub-set .st-sw{cursor:pointer;-webkit-user-select:none;user-select:none}
#sub-set .st-sw:active{transform:scale(.98)}
#sub-set .st-sw:has(.tog.on){border-color:var(--accent);background:color-mix(in srgb,var(--accent) 7%,var(--card))}
#sub-set .st-sw .tog{width:5.6vh;height:3.2vh}
#sub-set .st-sw .tog::after{width:2.4vh;height:2.4vh}
#sub-set .st-sw .tog.on::after{left:2.8vh}
#sub-set .st-sw .sndr{gap:1vh}
#sub-set .st-sw .play{width:3.4vh;height:3.4vh}
#sub-set .st-w1>select,#sub-set .st-w1>input,#sub-set .st-w2>select,#sub-set .st-w2>input{width:100%}
#sub-set .st-w1>.badge,#sub-set .st-w1>.pbtn,#sub-set .st-w1>.row,#sub-set .st-w1>.sndr{justify-self:start}
#sub-set .st-w2>.seg{display:flex;width:100%}
#sub-set .st-w2>.seg button{flex:1;padding-left:.4vh;padding-right:.4vh}
#sub-set .st-w2>.row,#sub-set .st-w2>.sndr{width:100%;flex-wrap:nowrap}
#sub-set .st-w2>.row input[type=range]{flex:1;width:auto!important}
#sub-set .st-full>.st-ic{display:none}`;
  document.head.insertAdjacentHTML('beforeend', '<style id="stTilesCss">' + css + '</style>');
})();
