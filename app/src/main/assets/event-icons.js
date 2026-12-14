/* =====================================================================
   事件 / 提示图标（自己画的可爱贴纸风，不是 Waze 的图标）
   · 白天 = 贴纸风（白边、粉彩底），晚上 = 夜间深色（深色底、彩色外圈），跟着 <html data-theme> 自动换
   · EventIcons.day.police / EventIcons.night.police … = 完整的 <svg>（viewBox 0 0 80 80，不靠外部图片）
   · EventIcons.html(key)   → <svg class="evi" data-evi="key" …>（换主题时自动重画；大小由 CSS 的 .evi 管）
   · EventIcons.or(key, ico) → 有这个图标就用新的，没有就照旧画 24×24 的线条图标
   · EventIcons.mark(btn, key) → 把地图标记的按钮换成新图标（点击照旧）
   ===================================================================== */
(function () {
  'use strict';
  /* 12 个图案：{rim} 外圈 {disk} 底 {ol} 描边 {ink} 五官 {skin} 肤色 {blush} 腮红 {dark} 轮胎 / 油管 {dot} 直接画在底上的小点（后两个晚上要调亮，不然和深色底糊在一起） */
  const ART = {
    police: '<path d="M14 80Q16 60 40 60Q64 60 66 80Z" fill="#2f5fd0"/><path d="M34 60L40 68L46 60Z" fill="#ffffff"/><circle cx="52" cy="68" r="3" fill="#ffd23f"/><path d="M23 40Q19 56 28 60L31 46Z" fill="#6b3f2a"/><path d="M57 40Q61 56 52 60L49 46Z" fill="#6b3f2a"/><circle cx="40" cy="44" r="16" fill="{skin}"/><path d="M22 38Q22 14 40 14Q58 14 58 38Z" fill="#1f3a8a"/><rect x="20" y="35" width="40" height="7" rx="3.5" fill="#142a66"/><path d="M40 19l2.2 4.6 5 .6-3.7 3.4 1 5-4.5-2.5-4.5 2.5 1-5-3.7-3.4 5-.6z" fill="#ffd23f"/><circle cx="34" cy="48" r="2.2" fill="{ink}" stroke="none"/><circle cx="46" cy="48" r="2.2" fill="{ink}" stroke="none"/><path d="M36 54Q40 58 44 54" fill="none" stroke="{ink}" stroke-width="2"/><circle cx="29" cy="52" r="3" fill="{blush}" stroke="none" opacity="0.7"/><circle cx="51" cy="52" r="3" fill="{blush}" stroke="none" opacity="0.7"/>',
    accident: '<g transform="rotate(-10 24 52)"><rect x="8" y="40" width="30" height="16" rx="7" fill="#e5484d"/><rect x="14" y="31" width="18" height="12" rx="6" fill="#ff8a8f"/><circle cx="17" cy="57" r="5" fill="{dark}"/><circle cx="31" cy="57" r="5" fill="{dark}"/><path d="M15 46l4 4M19 46l-4 4M24 46l4 4M28 46l-4 4" fill="none" stroke="{ink}" stroke-width="2"/></g><g transform="rotate(10 56 52)"><rect x="42" y="40" width="30" height="16" rx="7" fill="#3b82f6"/><rect x="48" y="31" width="18" height="12" rx="6" fill="#8bb8ff"/><circle cx="51" cy="57" r="5" fill="{dark}"/><circle cx="65" cy="57" r="5" fill="{dark}"/><circle cx="52" cy="48" r="2.6" fill="none" stroke="{ink}" stroke-width="1.8"/><circle cx="62" cy="48" r="2.6" fill="none" stroke="{ink}" stroke-width="1.8"/></g><path d="M40 18L43 25L50 23L46 29L52 33L45 34L46 41L40 37L34 41L35 34L28 33L34 29L30 23L37 25Z" fill="#ffd23f"/>',
    hazard: '<path d="M40 14L67 62H13Z" fill="#ffd23f"/><path d="M40 26L58 58H22Z" fill="#fff3b0" stroke="none"/><circle cx="33" cy="46" r="2.6" fill="{ink}" stroke="none"/><circle cx="47" cy="46" r="2.6" fill="{ink}" stroke="none"/><ellipse cx="40" cy="54" rx="3.2" ry="3.6" fill="none" stroke="{ink}" stroke-width="2"/><circle cx="28" cy="51" r="3" fill="{blush}" stroke="none" opacity="0.7"/><circle cx="52" cy="51" r="3" fill="{blush}" stroke="none" opacity="0.7"/><path d="M40 30V38" stroke="#e5484d" stroke-width="4" fill="none"/>',
    jam: '<rect x="8" y="44" width="18" height="10" rx="5" fill="#e5484d"/><rect x="12" y="37" width="10" height="9" rx="4" fill="#ff8a8f"/><circle cx="13" cy="55" r="3.2" fill="{dark}"/><circle cx="22" cy="55" r="3.2" fill="{dark}"/><circle cx="14" cy="49" r="1.5" fill="{ink}" stroke="none"/><circle cx="20" cy="49" r="1.5" fill="{ink}" stroke="none"/><rect x="31" y="44" width="18" height="10" rx="5" fill="#ff8a3d"/><rect x="35" y="37" width="10" height="9" rx="4" fill="#ffc08a"/><circle cx="36" cy="55" r="3.2" fill="{dark}"/><circle cx="45" cy="55" r="3.2" fill="{dark}"/><circle cx="37" cy="49" r="1.5" fill="{ink}" stroke="none"/><circle cx="43" cy="49" r="1.5" fill="{ink}" stroke="none"/><rect x="54" y="44" width="18" height="10" rx="5" fill="#ffd23f"/><rect x="58" y="37" width="10" height="9" rx="4" fill="#fff0a8"/><circle cx="59" cy="55" r="3.2" fill="{dark}"/><circle cx="68" cy="55" r="3.2" fill="{dark}"/><circle cx="60" cy="49" r="1.5" fill="{ink}" stroke="none"/><circle cx="66" cy="49" r="1.5" fill="{ink}" stroke="none"/><circle cx="30" cy="24" r="2.6" fill="{dot}" stroke="none"/><circle cx="40" cy="22" r="2.6" fill="{dot}" stroke="none"/><circle cx="50" cy="24" r="2.6" fill="{dot}" stroke="none"/>',
    camera: '<rect x="12" y="28" width="56" height="34" rx="9" fill="#6f86a8"/><rect x="26" y="21" width="16" height="10" rx="3" fill="#6f86a8"/><circle cx="58" cy="35" r="3" fill="#ffe58a"/><circle cx="40" cy="45" r="13" fill="#ffffff"/><circle cx="40" cy="45" r="9" fill="#223256" stroke="none"/><circle cx="36" cy="41" r="3" fill="#ffffff" stroke="none"/><circle cx="44" cy="49" r="1.6" fill="#ffffff" stroke="none"/><circle cx="20" cy="53" r="3.5" fill="{blush}" stroke="none" opacity="0.8"/><circle cx="60" cy="53" r="3.5" fill="{blush}" stroke="none" opacity="0.8"/>',
    fuel: '<path d="M50 24h5a5 5 0 0 1 5 5v16a4 4 0 0 0 8 0v-6" fill="none" stroke="{dark}" stroke-width="3"/><rect x="18" y="12" width="32" height="44" rx="7" fill="#2fbf8f"/><rect x="23" y="17" width="22" height="13" rx="4" fill="#e9fff6"/><circle cx="31" cy="22" r="1.9" fill="{ink}" stroke="none"/><circle cx="37" cy="22" r="1.9" fill="{ink}" stroke="none"/><path d="M31 26Q34 29 37 26" fill="none" stroke="{ink}" stroke-width="1.8"/><rect x="23" y="36" width="22" height="5" rx="2.5" fill="#1a8f69" stroke="none"/><rect x="14" y="56" width="40" height="6" rx="3" fill="{dark}"/>',
    parking: '<rect x="37" y="56" width="6" height="14" fill="#8b95a8"/><rect x="14" y="12" width="52" height="46" rx="12" fill="#5b6ee1"/><circle cx="30" cy="24" r="2.4" fill="#ffffff" stroke="none"/><circle cx="50" cy="24" r="2.4" fill="#ffffff" stroke="none"/><path d="M35 28Q40 32 45 28" fill="none" stroke="#ffffff" stroke-width="2"/><text x="40" y="54" text-anchor="middle" font-size="24" font-weight="900" fill="#ffffff" stroke="none" font-family="system-ui,sans-serif">P</text>',
    broken: '<circle cx="60" cy="28" r="6" fill="#cfd6e4"/><circle cx="67" cy="21" r="5" fill="#cfd6e4"/><circle cx="59" cy="17" r="4" fill="#cfd6e4"/><rect x="10" y="38" width="50" height="18" rx="8" fill="#8b6cf6"/><rect x="20" y="28" width="26" height="13" rx="6" fill="#b9a6ff"/><circle cx="22" cy="58" r="6" fill="{dark}"/><circle cx="22" cy="58" r="2" fill="#ffffff" stroke="none"/><circle cx="48" cy="58" r="6" fill="{dark}"/><circle cx="48" cy="58" r="2" fill="#ffffff" stroke="none"/><circle cx="30" cy="47" r="2" fill="{ink}" stroke="none"/><circle cx="42" cy="47" r="2" fill="{ink}" stroke="none"/><path d="M26 42L33 44M46 42L39 44M32 52Q36 49 40 52" fill="none" stroke="{ink}" stroke-width="1.8"/><circle cx="57" cy="44" r="2.5" fill="#ff4d5e" stroke="none"/>',
    closed: '<rect x="16" y="42" width="6" height="24" rx="2" fill="#9aa4b5"/><rect x="58" y="42" width="6" height="24" rx="2" fill="#9aa4b5"/><rect x="8" y="30" width="64" height="14" rx="7" fill="#ffffff"/><g clip-path="url(#{id}p)" stroke="none" fill="#e5484d"><path d="M16 30h8l-8 14h-8z"/><path d="M32 30h8l-8 14h-8z"/><path d="M48 30h8l-8 14h-8z"/><path d="M64 30h8l-8 14h-8z"/></g><rect x="8" y="30" width="64" height="14" rx="7" fill="none"/><circle cx="40" cy="23" r="5" fill="#ffd23f"/><circle cx="40" cy="23" r="1.6" fill="#ffffff" stroke="none"/>',
    work: '<path d="M14 80Q16 60 40 60Q64 60 66 80Z" fill="#ff8a3d"/><rect x="30" y="62" width="4" height="18" fill="#fff8c4" stroke="none"/><rect x="46" y="62" width="4" height="18" fill="#fff8c4" stroke="none"/><circle cx="40" cy="46" r="15" fill="{skin}"/><path d="M24 44Q24 22 40 22Q56 22 56 44Z" fill="#ffd23f"/><rect x="37" y="22" width="6" height="19" rx="2" fill="#f2b705"/><rect x="20" y="41" width="40" height="6" rx="3" fill="#f2b705"/><circle cx="34" cy="51" r="2.1" fill="{ink}" stroke="none"/><circle cx="46" cy="51" r="2.1" fill="{ink}" stroke="none"/><path d="M36 56Q40 60 44 56" fill="none" stroke="{ink}" stroke-width="2"/><circle cx="29" cy="55" r="3" fill="{blush}" stroke="none" opacity="0.7"/><circle cx="51" cy="55" r="3" fill="{blush}" stroke="none" opacity="0.7"/>',
    rain: '<path d="M26 46a9 9 0 0 1 0-18a13 13 0 0 1 24-3a10 10 0 0 1 8 21Z" fill="#dbe9f5"/><circle cx="35" cy="37" r="2" fill="{ink}" stroke="none"/><circle cx="47" cy="37" r="2" fill="{ink}" stroke="none"/><path d="M38 41Q41 44 44 41" fill="none" stroke="{ink}" stroke-width="1.8"/><circle cx="30" cy="41" r="3" fill="{blush}" stroke="none" opacity="0.7"/><circle cx="52" cy="41" r="3" fill="{blush}" stroke="none" opacity="0.7"/><path d="M0 -6Q5 1 0 5Q-5 1 0 -6Z" transform="translate(30 58)" fill="#4aa8ff"/><path d="M0 -6Q5 1 0 5Q-5 1 0 -6Z" transform="translate(42 63)" fill="#4aa8ff"/><path d="M0 -6Q5 1 0 5Q-5 1 0 -6Z" transform="translate(54 58)" fill="#4aa8ff"/>',
    lane: '<rect x="18" y="10" width="44" height="60" rx="8" fill="#6b7685"/><path d="M40 14V66" fill="none" stroke="#ffffff" stroke-width="2" stroke-dasharray="5 5"/><path d="M29 52V28M23 34L29 28L35 34" fill="none" stroke="#ffffff" stroke-width="3"/><path d="M51 36L58 58H44Z" fill="#ff8a3d"/><path d="M48 46H54L55 50H47Z" fill="#ffffff" stroke="none"/><rect x="42" y="58" width="18" height="4" rx="2" fill="#d96a1a"/><circle cx="49" cy="52.5" r="1.1" fill="{ink}" stroke="none"/><circle cx="53" cy="52.5" r="1.1" fill="{ink}" stroke="none"/>'
  };
  /* 每类的粉彩底（白天）、外圈颜色（晚上）、名字 */
  const T = {
    police: ['#cfe1ff', '#2d6cdf', '警察'], accident: ['#ffd5d7', '#e5484d', '车祸'], hazard: ['#ffeab8', '#c96a00', '危险路况'], jam: ['#ffd6c9', '#c2341f', '塞车'],
    camera: ['#ffe0b8', '#c96a00', '测速照相'], fuel: ['#cdf3e6', '#0e8f6e', '油站'], parking: ['#dadffe', '#5b6ee1', '停车场'], broken: ['#e3dbff', '#7a5af8', '故障车'],
    closed: ['#ffd0d3', '#b31b25', '封路'], work: ['#ffe9b0', '#c96a00', '道路施工'], rain: ['#cdeafa', '#0f7fb8', '大雨淹水'], lane: ['#e0e5ea', '#5f6b7a', '车道封闭']
  };
  const PAL = {
    day: k => ({ rim: '#ffffff', disk: T[k][0], ol: '#3b2a4a', ink: '#3b2a4a', skin: '#ffdcc2', blush: '#ff8fa3', dark: '#2b2b3a', dot: '#3b2a4a' }),
    night: k => ({ rim: T[k][1], disk: '#1b2735', ol: '#0b0f14', ink: '#0b0f14', skin: '#ffd6b8', blush: '#ff8fa3', dark: '#5d6a85', dot: '#c7d6e8' })
  };
  let seq = 0;
  /* 每个 <svg> 的 clipPath 用自己的 id：同一页有很多个图标，id 撞了、前一个又被隐藏时会裁切失效 */
  function build(k, theme, id) {
    const c = PAL[theme](k); c.id = id;
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" role="img" aria-label="' + T[k][2] + '">'
      + '<defs><clipPath id="{id}"><circle cx="40" cy="40" r="35.5"/></clipPath>' + (k === 'closed' ? '<clipPath id="{id}p"><rect x="8" y="30" width="64" height="14" rx="7"/></clipPath>' : '') + '</defs>'
      + '<circle cx="40" cy="40" r="39" fill="{rim}"/><circle cx="40" cy="40" r="35.5" fill="{disk}"/>'
      + '<g clip-path="url(#{id})" stroke="{ol}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">' + ART[k] + '</g></svg>').replace(/\{(\w+)\}/g, (m, n) => c[n] != null ? c[n] : m);
  }
  const E = {
    day: {}, night: {}, keys: Object.keys(ART),
    name(k) { return T[k] ? T[k][2] : ''; },
    has(k) { return !!k && Object.prototype.hasOwnProperty.call(ART, k); },
    theme() { return document.documentElement.dataset.theme === 'light' ? 'day' : 'night'; },
    svg(k, theme) { return this.has(k) ? build(k, theme === 'day' || theme === 'night' ? theme : this.theme(), 'evi' + (++seq)) : ''; },
    html(k) { return this.has(k) ? this.svg(k).replace('<svg ', '<svg class="evi" data-evi="' + k + '" ') : ''; },
    or(k, ico) { return this.has(k) ? this.html(k) : '<svg viewBox="0 0 24 24">' + (ico || '') + '</svg>'; },
    mark(btn, k) { if (!btn || !this.has(k)) return false; btn.className = 'evb'; btn.innerHTML = this.html(k); return true; },
    /* TomTom / HERE 路况事件的 iconCategory → 图标（雾、结冰、大风这些没有新图标，照旧） */
    inc(cat) { return { 1: 'accident', 3: 'hazard', 4: 'rain', 6: 'jam', 7: 'lane', 8: 'closed', 9: 'work', 11: 'rain', 14: 'broken' }[cat] || null; },
    /* Waze 的 type / subtype → 图标 */
    waze(a) {
      const t = a && a.type, s = (a && a.sub) || '';
      if (t === 'POLICE') return 'police'; if (t === 'ACCIDENT') return 'accident'; if (t === 'ROAD_CLOSED') return 'closed'; if (t === 'JAM') return 'jam';
      if (t === 'HAZARD') return /CAR_STOPPED/.test(s) ? 'broken' : /CONSTRUCTION/.test(s) ? 'work' : /FLOOD/.test(s) ? 'rain' : 'hazard';
      return null;
    },
    /* 自己记录的路况（坑洞、减速墩没有新图标，照旧） */
    hz(k) { return { flood: 'rain', police: 'police', jam: 'jam', works: 'work', crash: 'accident', other: 'hazard' }[k] || null; },
    /* 换主题：画面上已经有的图标马上重画 */
    repaint() { document.querySelectorAll('svg.evi[data-evi]').forEach(el => { const s = this.html(el.getAttribute('data-evi')); if (s) el.outerHTML = s; }); }
  };
  E.keys.forEach(k => { E.day[k] = build(k, 'day', 'evd-' + k); E.night[k] = build(k, 'night', 'evn-' + k); });
  if (typeof window !== 'undefined') {
    window.EventIcons = E;
    try { new MutationObserver(() => E.repaint()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); } catch (e) {}
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
})();
