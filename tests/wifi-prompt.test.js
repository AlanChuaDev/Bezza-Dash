/* 没连 WiFi 提醒的决策测试。运行：node tests/wifi-prompt.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const sb = {}; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/src/main/assets/wifi-prompt.js'), 'utf8'), sb);
const C = sb.WifiPromptCore, T0 = 1000000, off = { hw: true, connected: false }, on = { hw: true, connected: true };
const run = (o) => C.decide(Object.assign({ st: off, now: T0 + 60000, t0: T0, miss: 0, snoozeUntil: 0, busy: false, driving: false }, o));
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

ok('开机 15 秒内不弹', () => assert.strictEqual(run({ now: T0 + 5000, miss: 5 }).show, false));
ok('第一次没连上只记一次，不弹；连续第二次才弹', () => { const a = run({}); assert.strictEqual(a.show, false); assert.strictEqual(a.miss, 1); assert.strictEqual(run({ miss: a.miss }).show, true); });
ok('连上了：不弹、计数清零；窗口开着就要求收掉', () => {
  let d = run({ st: on, miss: 5 }); assert.deepStrictEqual([d.show, d.miss, d.close], [false, 0, false]);
  d = run({ st: on, busy: true }); assert.strictEqual(d.close, true);
});
ok('点了「知道了」10 分钟内不弹，过后再弹', () => {
  assert.strictEqual(run({ miss: 3, snoozeUntil: T0 + 60000 + 1000 }).show, false);
  assert.strictEqual(run({ miss: 3, snoozeUntil: T0 + 60000 - 1 }).show, true);
});
ok('窗口已经开着 / 正在开车跟随：不重复弹', () => { assert.strictEqual(run({ miss: 3, busy: true }).show, false); assert.strictEqual(run({ miss: 3, driving: true }).show, false); });
ok('没有 WiFi 硬件（不是平板）：什么都不做', () => assert.strictEqual(run({ st: { hw: false }, miss: 3 }).show, false));
console.log(n + ' passed');
