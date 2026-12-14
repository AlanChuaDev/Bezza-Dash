/* =====================================================================
   行车地板动画（首页车图脚下的光束线）
   · 开车时一条条细光线顺着车身方向往后流（车头在左前方 → 光线往右后方飞），车速越快流得越快；停车就停掉、清空
   · 白天画在车图下面（深蓝灰线），夜晚画在车图上面（亮蓝白线，车身部分用 car-night-floor.webp 挖空）
   · 用 canvas 在地面上按透视画线，不是视频：很省电。过热省电（body.heatsave）、页面不在首页、屏幕关着都不画
   · 设置 → 显示 →「行车地板动画」可以关（CFG.floorAnim）
   ===================================================================== */
(function (root) {
  'use strict';
  const LW = 18, XE = 9;                       // 光线绕一圈的长度（米）、地面往前后各画多远
  const Core = {
    LW, XE,
    /* 4 对点求透视矩阵（地面米 → 车图像素） */
    homography(src, dst) {
      const A = [], b = [];
      for (let i = 0; i < 4; i++) {
        const [x, y] = src[i], [u, v] = dst[i];
        A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
        A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
      }
      for (let i = 0; i < 8; i++) {                // 高斯消去
        let p = i; for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
        [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
        for (let r = i + 1; r < 8; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < 8; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
      }
      const h = new Array(8);
      for (let i = 7; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < 8; c++) s -= A[i][c] * h[c]; h[i] = s / A[i][i]; }
      return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
    },
    project(H, x, y) { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; },
    /* 地面往后流的速度（米/秒）：停车 0，越快越快，封顶免得闪 */
    flow(v) { return v == null || v < 3 ? 0 : Math.min(14, 4 + v * 0.12); },
    /* 一条光线现在的位置（尾巴所在的 x，米）：往 -x 方向（车尾）流，绕一圈回来 */
    pos(x0, k, dist) { return (((x0 - dist * k) % LW) + LW) % LW - XE; },
    fade(x, y) { return Math.exp(-Math.pow((x / 6.5) * (x / 6.5) + (y / 4) * (y / 4), 1.6)); },
    rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; },
    makeStreaks(n) {
      const r = Core.rng(7), out = [];
      for (let i = 0; i < n; i++) out.push({ y: (r() * 2 - 1) * 5.2, len: 1.6 + r() * 3.9, k: [0.7, 1, 1, 1.3, 1.7][Math.floor(r() * 5)], x0: r() * LW, w: 0.025 + r() * 0.025, a: 0.6 + r() * 0.6 });
      return out;
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  root.FloorCore = Core;
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof CFG === 'undefined') return;

  /* 车图上的轮胎着地点（1280×1200 的图上的像素）：右前、右后、左前；第四点按透视推出来 */
  const GROUND = [[1.23, .7], [-1.23, .7], [1.23, -.7], [-1.23, -.7]];
  const mk = (FR, RR, FL) => {
    const RL = [RR[0] - (FR[0] - FL[0]) * .82, RR[1] - (FR[1] - FL[1]) * .82];
    return Core.homography(GROUND, [FR, RR, FL, RL]);
  };
  const HD = mk([770, 782], [1100, 693], [280, 748]);      // 白天那张
  const HN = mk([745, 790], [1105, 722], [285, 760]);      // 夜晚那张
  const CW = 640, CH = 600, SC = 0.5, FPS = 24;
  const streaks = Core.makeStreaks(60);

  const Floor = {
    day: null, night: null, mask: Object.assign(new Image(), { src: 'car-night-floor.webp' }), dist: 0, v: 0, vt: null, last: 0, shown: false, speedAt: 0,
    mount() {
      if (this.day) return true;
      const box = document.getElementById('carPhoto'); if (!box) return false;
      const mkc = cls => { const c = document.createElement('canvas'); c.width = CW; c.height = CH; c.className = 'fl ' + cls; c.setAttribute('aria-hidden', 'true'); return c; };
      this.day = mkc('fd'); this.night = mkc('fn');
      box.insertBefore(this.day, box.firstChild);          // 白天：在车图下面
      box.appendChild(this.night);                          // 夜晚：在车图上面
      return true;
    },
    edge(ctx) {
      const g = ctx.createRadialGradient(CW * .5, CH * .56, CW * .26, CW * .5, CH * .56, CW * .5);
      g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); return g;
    },
    clear() { [this.day, this.night].forEach(c => { if (c) c.getContext('2d').clearRect(0, 0, CW, CH); }); this.shown = false; },
    wanted() {
      if (CFG.floorAnim === false || document.hidden) return false;
      if (document.body.classList.contains('heatsave')) return false;      // 过热省电：停
      const pg = document.getElementById('pg-home'); return !!(pg && pg.classList.contains('on'));
    },
    draw(light, H, ctx) {
      ctx.clearRect(0, 0, CW, CH);
      const rgb = light ? '30,70,120' : '165,220,255', gain = light ? 0.55 : 0.95;
      ctx.lineCap = 'round';
      for (const s of streaks) {
        const p = Core.pos(s.x0, s.k, this.dist);
        const xa = p, xb = p + s.len, xm = p + s.len / 2;
        const al = Math.min(1, s.a * Core.fade(xm, s.y) * gain * Math.min(1, this.v / 25 + .35));
        if (al < 0.02) continue;
        const A = Core.project(H, xa, s.y), B = Core.project(H, xb, s.y), L = Core.project(H, xm, s.y + 0.5), R = Core.project(H, xm, s.y - 0.5);
        const px = Math.hypot(L[0] - R[0], L[1] - R[1]) * SC;              // 这里 1 米大约多少像素（透视：近大远小）
        const ax = A[0] * SC, ay = A[1] * SC, bx = B[0] * SC, by = B[1] * SC;
        const g = ctx.createLinearGradient(ax, ay, bx, by);
        g.addColorStop(0, 'rgba(' + rgb + ',0)'); g.addColorStop(.5, 'rgba(' + rgb + ',' + al + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = Math.max(1.1, s.w * px); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        if (!light) { ctx.globalAlpha = .3; ctx.lineWidth = Math.max(2.5, s.w * px * 3.2); ctx.stroke(); ctx.globalAlpha = 1; }
      }
      ctx.globalCompositeOperation = 'destination-in';                     // 车图边缘淡出，不要一刀切
      ctx.fillStyle = this.edge(ctx); ctx.fillRect(0, 0, CW, CH);
      if (!light && this.mask.complete && this.mask.naturalWidth) ctx.drawImage(this.mask, 0, 0, CW, CH);   // 夜晚：车身部分挖空
      ctx.globalCompositeOperation = 'source-over';
    },
    frame(t) {
      requestAnimationFrame(f => this.frame(f));
      if (t - this.last < 1000 / FPS) return;
      const dt = Math.min(0.2, (t - this.last) / 1000); this.last = t;
      if (!this.mount()) return;
      if (!this.wanted()) { if (this.shown) this.clear(); return; }
      if (t - this.speedAt > 250) { this.speedAt = t; let v = null; try { v = currentSpeed().v; } catch (e) {} this.vt = v; }
      const target = Core.flow(this.vt);
      this.v += (target - this.v) * Math.min(1, dt * 3);                  // 慢慢加速、慢慢停
      if (this.v < 0.3 && target === 0) { if (this.shown) this.clear(); this.v = 0; return; }
      this.dist += this.v * dt;
      const light = document.documentElement.getAttribute('data-theme') === 'light';
      this.draw(light, light ? HD : HN, (light ? this.day : this.night).getContext('2d'));
      (light ? this.night : this.day).getContext('2d').clearRect(0, 0, CW, CH);
      this.shown = true;
    }
  };
  root.Floor = Floor;
  requestAnimationFrame(t => Floor.frame(t));
})(typeof window !== 'undefined' ? window : globalThis);
