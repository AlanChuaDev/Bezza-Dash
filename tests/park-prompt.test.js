/* 下车提醒（蓝牙断开约 12 秒 → ntfy「已停好车？」）：纯函数 ParkPromptCore。
   运行：node tests/park-prompt.test.js */
const assert = require('assert');
const C = require('../app/src/main/assets/park-prompt.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const T0 = 1700000000000, off = { known: true, on: false, offAt: T0 };
const due = (st, o) => C.due(st, Object.assign({ enabled: true, sent: 0, now: T0 + 13000 }, o));

t('断开不到 10 秒不发，12 秒后发', () => {
  assert.strictEqual(due(off, { now: T0 + 5000 }), false);
  assert.strictEqual(due(off, { now: T0 + 11999 }), false);
  assert.strictEqual(due(off, { now: T0 + 12000 }), true);
  assert.ok(C.DELAY >= 10000 && C.DELAY <= 15000);
});

t('又连上了 / 还不知道状态：不发', () => {
  assert.strictEqual(due({ known: true, on: true, offAt: T0 }), false);
  assert.strictEqual(due({ known: false, on: false, offAt: T0 }), false);
  assert.strictEqual(due({ known: true, on: false, offAt: 0 }), false);
  assert.strictEqual(due(null), false);
});

t('同一次断开只发一次；新的一次断开又可以发', () => {
  assert.strictEqual(due(off, { sent: T0 }), false);
  assert.strictEqual(due({ known: true, on: false, offAt: T0 + 60000 }, { sent: T0, now: T0 + 75000 }), true);
});

t('开关关着不发', () => { assert.strictEqual(due(off, { enabled: false }), false); });

t('断开太久才发现（10 分钟以上）不发', () => {
  assert.strictEqual(due(off, { now: T0 + 599000 }), true);
  assert.strictEqual(due(off, { now: T0 + 600000 }), false);
});

t('发送失败后 30 秒内不重试', () => {
  assert.strictEqual(due(off, { retryAt: T0 + 40000, now: T0 + 20000 }), false);
  assert.strictEqual(due(off, { retryAt: T0 + 40000, now: T0 + 40000 }), true);
});

t('地点：名字 > 经纬度 > 当前位置', () => {
  assert.strictEqual(C.place([3.139, 101.6869], '住宅'), '住宅');
  assert.strictEqual(C.place([3.139, 101.6869], ''), '3.13900, 101.68690');
  assert.strictEqual(C.place(null, ''), '当前位置');
});

t('请求：频道、标题、点开的链接（带这次断开的时间）、正文', () => {
  const r = C.request('https://ntfy.example/', 'abc-car', T0, [3.139, 101.6869], 'Mid Valley');
  assert.ok(r.url.startsWith('https://ntfy.example/abc-car?'), r.url);
  const q = new URL(r.url).searchParams;
  assert.strictEqual(q.get('title'), '已停好车？');
  assert.strictEqual(q.get('click'), 'bezza://parking?at=' + T0);
  assert.strictEqual(q.get('tags'), 'car');
  assert.strictEqual(r.body, '点这里记录停车位置 · Mid Valley\nhttps://maps.google.com/?q=3.139000,101.686900');
  const r2 = C.request('', 'abc-car', T0, null, '');
  assert.ok(r2.url.startsWith('https://ntfy.sh/abc-car?'));
  assert.strictEqual(r2.body, '点这里记录停车位置 · 当前位置');
});

console.log(n + ' passed');
