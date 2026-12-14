/* 保养提醒：哪些快到期 / 已过期、文字、每天一次。纯函数 SvcRemindCore。
   运行：node tests/svc-remind.test.js */
const assert = require('assert');
const C = require('../app/src/main/assets/svc-remind.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const texts = d => C.due(d).map(x => x.text);

t('都还早 / 都没填 → 不提醒', () => {
  assert.deepStrictEqual(C.due({ kmSince: 3000, everyKm: 10000, oilDays: 90, roadTax: 200, insurance: 31 }), []);
  assert.deepStrictEqual(C.due({ kmSince: null, everyKm: 10000, oilDays: null, roadTax: null, insurance: null }), []);
  assert.deepStrictEqual(C.due(), []);
});

t('机油按里程：剩 500 公里内提醒，过了说超过多少', () => {
  assert.deepStrictEqual(texts({ kmSince: 9499, everyKm: 10000 }), []);
  assert.deepStrictEqual(texts({ kmSince: 9700, everyKm: 10000 }), ['机油快到换的时候了（还剩 300 公里）']);
  assert.deepStrictEqual(texts({ kmSince: 11250, everyKm: 10000 }), ['机油该换了（已超过 1,250 公里）']);
  assert.deepStrictEqual(texts({ kmSince: 4800, everyKm: 5000 }), ['机油快到换的时候了（还剩 200 公里）']);
});

t('机油按月份：剩 14 天内提醒', () => {
  assert.deepStrictEqual(texts({ kmSince: 2000, everyKm: 10000, oilDays: 15 }), []);
  assert.deepStrictEqual(texts({ kmSince: 2000, everyKm: 10000, oilDays: 9 }), ['机油快到换的时候了（还剩 9 天）']);
  assert.deepStrictEqual(texts({ kmSince: null, oilDays: -3 }), ['机油该换了（已超过 3 天）']);
  // 里程和日期都到：只出一条，过期的那个原因优先
  assert.deepStrictEqual(texts({ kmSince: 9800, everyKm: 10000, oilDays: -3 }), ['机油该换了（已超过 3 天）']);
  assert.deepStrictEqual(texts({ kmSince: 9800, everyKm: 10000, oilDays: 5 }), ['机油快到换的时候了（还剩 200 公里）']);
});

t('路税、保险：30 天内提醒', () => {
  assert.deepStrictEqual(texts({ roadTax: 31, insurance: 30 }), ['保险快到期了（还剩 30 天）']);
  assert.deepStrictEqual(texts({ roadTax: 0 }), ['路税今天到期']);
  assert.deepStrictEqual(texts({ insurance: -2 }), ['保险已经过期 2 天']);
});

t('过期的排前面', () => {
  const l = C.due({ kmSince: 9700, everyKm: 10000, roadTax: 10, insurance: -1 });
  assert.deepStrictEqual(l.map(x => x.k), ['insurance', 'oil', 'roadTax']);
});

t('每样每天只提醒一次，隔天再提醒', () => {
  const told = {}, list = C.due({ kmSince: 9700, everyKm: 10000, roadTax: 10 });
  assert.deepStrictEqual(C.pick(list, told, '2026-01-05').map(x => x.k), ['oil', 'roadTax']);
  assert.deepStrictEqual(C.pick(list, told, '2026-01-05'), []);
  told.insurance = '2026-01-05';
  assert.deepStrictEqual(C.pick(C.due({ kmSince: 9700, everyKm: 10000, insurance: 3 }), told, '2026-01-05'), []);
  assert.deepStrictEqual(C.pick(list, told, '2026-01-06').map(x => x.k), ['oil', 'roadTax']);
});
console.log(n + ' 项全部通过');
