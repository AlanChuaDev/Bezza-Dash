/* 保养提醒 · 开始行程时那一次：app.js 的 Service.check 停着时会弹对话框，但开车中不弹。
   这里补上：开机后已经在开、或刚开始一趟行程时，用上方的小卡片（不挡画面，几秒自己收）提醒一次，点一下进「保养和路税」。
   · 资料就是车机设置里那几样（和手机同步的 status/maintenance、status/docs）：机油（里程 / 月份）、路税、保险
   · 和 Service.check 共用 svcTold：每样每天最多提醒一次；CFG.svcRemind 关掉就不提醒
   SvcRemindCore.due 是纯函数（node 测试用）。 */
(function (root) {
  'use strict';
  const Core = {
    OIL_KM: 500, OIL_DAYS: 14, DOC_DAYS: 30,                    // 和 Service.items 一样：机油剩 500 公里 / 14 天内，路税、保险 30 天内
    /* d = { kmSince 换机油后开了几公里(null=没设置), everyKm, oilDays 机油按月份还剩几天(null=没填), roadTax / insurance 还剩几天(null=没填) }
       回传快到期 / 已过期的：[{ k, text }]，过期的排前面 */
    due(d) {
      d = d || {}; const out = [], n = v => Math.round(Math.abs(v)).toLocaleString('en-US'), has = v => v != null && isFinite(v);
      const left = has(d.kmSince) ? (+d.everyKm || 10000) - d.kmSince : null, od = has(d.oilDays) ? d.oilDays : null;
      const kmDue = left != null && left <= this.OIL_KM, dayDue = od != null && od <= this.OIL_DAYS;
      if (kmDue || dayDue) {
        const over = (kmDue && left <= 0) || (dayDue && od < 0);
        const why = kmDue && left <= 0 ? '已超过 ' + n(left) + ' 公里' : dayDue && od < 0 ? '已超过 ' + n(od) + ' 天' : kmDue ? '还剩 ' + n(left) + ' 公里' : '还剩 ' + n(od) + ' 天';
        out.push({ k: 'oil', over, text: (over ? '机油该换了' : '机油快到换的时候了') + '（' + why + '）' });
      }
      [['roadTax', '路税'], ['insurance', '保险']].forEach(([k, name]) => {
        const v = has(d[k]) ? d[k] : null; if (v == null || v > this.DOC_DAYS) return;
        out.push({ k, over: v < 0, text: v < 0 ? name + '已经过期 ' + n(v) + ' 天' : v === 0 ? name + '今天到期' : name + '快到期了（还剩 ' + n(v) + ' 天）' });
      });
      return out.sort((a, b) => (b.over ? 1 : 0) - (a.over ? 1 : 0));
    },
    /* 今天还没提醒过的；会在 told 上记下今天 */
    pick(list, told, today) { const out = list.filter(x => told[x.k] !== today); out.forEach(x => { told[x.k] = today; }); return out; }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  root.SvcRemindCore = Core;
  if (typeof window === 'undefined' || typeof Service === 'undefined' || typeof GPS === 'undefined') return;

  const SvcRemind = {
    data() { return { kmSince: Service.kmSinceOil(), everyKm: +CFG.oilEveryKm || 10000, oilDays: Service.oilDaysLeft(), roadTax: Service.daysTo(CFG.roadTax), insurance: Service.daysTo(CFG.insurance) }; },
    nudge() {
      if (CFG.svcRemind === false) return false;
      const today = Drives.dayKey(Date.now()), told = store.get('svcTold', {}), list = Core.pick(Core.due(this.data()), told, today);
      if (!list.length) return false;
      store.set('svcTold', told);
      const title = list[0].text;
      Alert.show({ title, sub: (list.length > 1 ? '另外：' + list.slice(1).map(x => x.text).join('、') + ' · ' : '') + '点一下看保养', emoji: '🔧', kind: 'warn', ms: 12000 });
      const el = document.getElementById('alertBox');
      if (el) { if (this._go) el.removeEventListener('click', this._go);            // 卡片还是这一条时点了才进保养页（中途被别的警告换掉就不跳）
        this._go = () => { el.removeEventListener('click', this._go); if (el.querySelector('b').textContent === title) try { Service.openPage(); } catch (e) {} };
        el.addEventListener('click', this._go); }
      return true;
    }
  };
  root.SvcRemind = SvcRemind;
  const safe = () => { try { SvcRemind.nudge(); } catch (e) {} };
  let inTrip = !!Drives.cur;
  GPS.onFix(() => { const now = !!Drives.cur; if (now && !inTrip) setTimeout(safe, 10000); inTrip = now; });   // 刚开始一趟行程
  setTimeout(() => { if (GPSS.fix && (GPSS.fix.speed || 0) * 3.6 > 5 || Nav.state === 'active') safe(); }, 20000);   // 开机时已经在开（停着的话 Service.check 会弹对话框）
})(typeof window !== 'undefined' ? window : globalThis);
