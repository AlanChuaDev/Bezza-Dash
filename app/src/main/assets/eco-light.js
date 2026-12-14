/* 模拟仪表板 ECO 灯：首页限速牌正下方的「🍃 ECO」胶囊，亮 = 绿，灭 = 灰。
   · 这是按车速 / 转速猜的，不是读车上真实的灯（Bezza 手册：低于 15 km/h 或高于 110 km/h 会灭，油门踩深、转速高也会灭）
   · 车速：和首页大数字同一个来源（currentSpeed()：ESP32 → OBD → 演示 → GPS）；演示资料 / 没车速 → 灭
   · 转速：只用新鲜的 OBD 转速（Obd.fresh()），超过 CFG.ecoRpm（默认 3000）就灭；没 OBD 只看车速
   · 防抖：已经亮着要低于 14 / 高于 111 km/h、转速高过上限 +100 才灭；灭着要 16–109 km/h、转速低于上限 −100 才亮
   · CFG.ecoLight 关掉 = 完全隐藏
   EcoCore.step 是纯函数（node 测试用），EcoLight 是接到页面上的部分。 */
(function (root) {
  'use strict';
  const Core = {
    LO: 15, HI: 110, SPD_H: 1, RPM_H: 100, RPM_DEF: 3000,
    /* 设置里填的转速上限：乱填 / 没填当 3000，太离谱的夹到 1000–8000 */
    rpmMax(v) { v = +v; if (!isFinite(v) || v <= 0) return this.RPM_DEF; return Math.min(8000, Math.max(1000, Math.round(v))); },
    /* prev = 上一次是不是亮（null = 刚开始，没有上一次，直接按规则判断）
       inp = { enabled 开关, v 车速 km/h（null = 没车速）, demo 是不是演示资料, rpm 转速（null = 没有新鲜的 OBD 转速）, rpmMax 转速上限 }
       回传 true 亮 / false 灭 */
    step(prev, inp) {
      inp = inp || {};
      if (inp.enabled === false || inp.demo) return false;
      const v = inp.v;
      if (v == null || !isFinite(v)) return false;
      const max = this.rpmMax(inp.rpmMax), rpm = inp.rpm != null && isFinite(inp.rpm) ? +inp.rpm : null;
      if (prev === true) {        // 亮着：要明显越线才灭
        if (v < this.LO - this.SPD_H || v > this.HI + this.SPD_H) return false;
        return !(rpm != null && rpm > max + this.RPM_H);
      }
      if (prev === false) {       // 灭着：要明显回到范围里才亮
        if (v < this.LO + this.SPD_H || v > this.HI - this.SPD_H) return false;
        return !(rpm != null && rpm > max - this.RPM_H);
      }
      if (v < this.LO || v > this.HI) return false;            // 刚开始：按手册规则
      return !(rpm != null && rpm > max);
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  root.EcoCore = Core;
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof CFG === 'undefined') return;

  const LEAF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19c0-9 5-14 15-14 0 10-5 15-14 15"/><path d="M5 19c3-5 6-8 10-10"/></svg>';
  const EcoLight = {
    lit: null, el: null,
    /* 现在的输入（从页面上的全局对象取） */
    input() {
      let v = null, demo = false, rpm = null;
      try { const sp = currentSpeed(); v = sp.v; demo = sp.src === '演示' || (sp.src === 'OBD' && window.Obd && Obd.st === 'demo'); } catch (e) {}
      try { if (window.Obd && Obd.fresh() && Obd.st !== 'demo' && Obd.d && Obd.d.rpm != null && isFinite(Obd.d.rpm)) rpm = +Obd.d.rpm; } catch (e) {}
      return { enabled: CFG.ecoLight !== false, v, demo, rpm, rpmMax: CFG.ecoRpm };
    },
    mount() {
      if (this.el) return this.el;
      const spd = document.querySelector('.spd'); if (!spd) return null;
      const el = document.createElement('div');
      el.className = 'eco'; el.id = 'ecoLight'; el.setAttribute('aria-label', 'ECO 灯（模拟）');
      el.innerHTML = LEAF + '<b>ECO</b>';
      const lim = document.getElementById('spdLim');
      if (lim && lim.parentNode === spd) spd.insertBefore(el, lim.nextSibling); else spd.appendChild(el);
      return (this.el = el);
    },
    update() {
      const el = this.mount(); if (!el) return;
      const inp = this.input();
      el.classList.toggle('show', inp.enabled);
      if (!inp.enabled) { this.lit = null; el.classList.remove('on'); return; }
      this.lit = Core.step(this.lit, inp);
      el.classList.toggle('on', this.lit);
      el.title = this.lit ? 'ECO 灯：亮（模拟）' : 'ECO 灯：灭（模拟）';
    }
  };
  root.EcoLight = EcoLight;
  const tick = () => { try { EcoLight.update(); } catch (e) {} };
  tick(); setInterval(tick, 500);
})(typeof window !== 'undefined' ? window : globalThis);
