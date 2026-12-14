/* 停了太久自动结束导航：导航中车子停着不动，连续够久（CFG.parkEndMin 分钟，默认 30）→ 自动结束导航，说一声。
   · 「不动」= 一直在同一个点 50 米内，而且车速差不多是 0；有车速（> 3.6 km/h）或离开 50 米（等红灯、塞车慢慢挪）就重新计时
   · 只在收到新的真实定位时才累计时间：没有 GPS 信号（两次定位隔超过 30 秒）、隧道里推算出来的位置、很不准的定位都不算
   · CFG.parkEnd 关掉就不管
   ParkEndCore.step 是纯函数（node 测试用假的定位序列跑），ParkEnd 是接到页面上的部分。 */
(function (root) {
  'use strict';
  const R = 6371000, rad = x => x * Math.PI / 180;
  const Core = {
    RADIUS: 50, VMAX: 1, GAP: 30000, ACC: 100,                 // 米；米/秒（3.6 km/h）；两次定位最多隔多久还算「一直有信号」；精度差过这个就不看
    dist(a, b) { const dla = rad(b[0] - a[0]), dln = rad(b[1] - a[1]), h = Math.sin(dla / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dln / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); },
    minutes(v) { v = +v; return v === 15 || v === 60 ? v : 30; },
    /* s = 上一次的状态（null = 还没开始）{ a 停下的位置, still 已经连续停了多久(ms), last 上一次定位的时间 }
       f = 新定位 { lat, lng, speed(米/秒，可以没有), accuracy, dr }；now = 这次定位的时间(ms)；limitMs = 停多久算太久
       回传 { s 新状态, end 是不是该结束导航 } */
    step(s, f, now, limitMs) {
      if (!f || !isFinite(f.lat) || !isFinite(f.lng) || f.dr || (f.accuracy != null && f.accuracy > this.ACC)) return { s, end: false };   // 不是新的真实定位：不计时
      const ll = [+f.lat, +f.lng], moving = f.speed != null && isFinite(f.speed) && f.speed > this.VMAX;
      if (!s || moving || this.dist(s.a, ll) > this.RADIUS) return { s: { a: ll, still: 0, last: now }, end: false };
      const gap = now - s.last, still = s.still + (gap > 0 && gap <= this.GAP ? gap : 0);     // 中间断过信号的那一段不算
      return { s: { a: s.a, still, last: now }, end: still >= limitMs };
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  root.ParkEndCore = Core;
  if (typeof window === 'undefined' || typeof GPS === 'undefined' || !GPS.onFix) return;

  const ParkEnd = {
    s: null,
    onFix(f) {
      if (CFG.parkEnd === false || Nav.state !== 'active' || (window.NavTest && NavTest.on)) { this.s = null; return; }
      let fix = f;
      try { if (window.Obd && Obd.fresh() && Obd.d && Obd.d.speed > 3) fix = Object.assign({}, f, { speed: Obd.d.speed / 3.6 }); } catch (e) {}   // OBD 说车在走就是在走
      const r = Core.step(this.s, fix, Date.now(), Core.minutes(CFG.parkEndMin) * 60000);
      this.s = r.s;
      if (r.end) { this.s = null; this.finish(); }
    },
    finish() {
      const m = '停了很久，已结束导航';
      try { NavLog.end('停了 ' + Core.minutes(CFG.parkEndMin) + ' 分钟没动，自动结束'); } catch (e) {}
      Nav.end(true);
      toast(m, 6000); try { sayNow(m); } catch (e) {}
    }
  };
  root.ParkEnd = ParkEnd;
  GPS.onFix(f => { try { ParkEnd.onFix(f); } catch (e) {} });
})(typeof window !== 'undefined' ? window : globalThis);
