/* 手机 → 车机门铃：在 vm 里跑真正的 phone-bell.js，用假的 EventSource / Phone。运行：node tests/phone-bell.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const SRC = fs.readFileSync(path.join(__dirname, '../app/src/main/assets/phone-bell.js'), 'utf8');

function boot(opts) {
  opts = opts || {};
  const rings = [], sets = [], mem = {}, intervals = [], winEv = {}; let es = null, now = 1e12, all = 0;
  class ES { constructor(url) { this.url = url; this.readyState = 1; es = this; } close() { this.readyState = 2; } }
  const api = { linked: () => true, owner: () => 'OWN', ready(fn) { fn(api); },
    async set(p, o) { sets.push({ p, o }); } };
  const sb = {
    CFG: Object.assign({}, opts.cfg || {}), saveCfg() {},
    store: { get: (k, d) => mem[k] === undefined ? d : mem[k], set: (k, v) => { mem[k] = v; } },
    Phone: { api, ring: async k => { rings.push(k); return 1; }, syncAll: async () => { all++; return 1; } },
    EventSource: ES, crypto: { getRandomValues: a => { for (let i = 0; i < a.length; i++) a[i] = i * 7; return a; } },
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return 1; },
    Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } },
    console
  };
  sb.window = sb; sb.window.addEventListener = (k, fn) => { winEv[k] = fn; };
  vm.createContext(sb); vm.runInContext(SRC, sb);
  const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
  const msg = async (text, o) => { es.onmessage({ data: JSON.stringify(Object.assign({ event: 'message', id: 'm' + Math.random(), message: text, time: now / 1000 }, o || {})) }); await flush(); };
  return { sb, rings, sets, mem, intervals, winEv, msg, flush, es: () => es, all: () => all, adv: ms => { now += ms; } };
}
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };

(async () => {
  await test('开机：生成随机频道、写到 status/bell 给手机、连上 ntfy、读一次全部', async () => {
    const t = boot(); await t.flush();
    assert(/^bzb-[a-z0-9]{24}$/.test(t.sb.CFG.bellTopic));
    assert.strictEqual(t.es().url, 'https://ntfy.sh/' + t.sb.CFG.bellTopic + '/sse');
    const w = t.sets.find(s => s.p === 'status/bell'); assert(w); assert.strictEqual(w.o.topic, t.sb.CFG.bellTopic); assert.strictEqual(w.o.server, 'https://ntfy.sh');
    assert.strictEqual(t.all(), 1);
    const t2 = boot({ cfg: { bellTopic: t.sb.CFG.bellTopic, relayServer: 'https://my.ntfy/' } }); await t2.flush();
    assert.strictEqual(t2.sb.CFG.bellTopic, t.sb.CFG.bellTopic, '已有频道就不换'); assert(t2.es().url.startsWith('https://my.ntfy/bzb-'));
  });

  await test('门铃：bz1 + 种类 → 只读那一项；乱的、旧的、重复的不理', async () => {
    const t = boot(); await t.flush();
    await t.msg('bz1 dest'); await t.msg('bz1 fuel'); await t.msg('bz1 maint');
    assert.deepStrictEqual(t.rings, ['dest', 'fuel', 'maint']);
    await t.msg('hello'); await t.msg('bz1 rm -rf'); await t.msg('bz1 docs', { time: 1e12 / 1000 - 3600 });
    assert.deepStrictEqual(t.rings, ['dest', 'fuel', 'maint']);
    await t.msg('bz1 docs', { id: 'same' }); await t.msg('bz1 docs', { id: 'same' });
    assert.deepStrictEqual(t.rings.slice(3), ['docs']);
  });

  await test('手机打开 app：传一次，再写 bellAck 让手机收起「同步中…」', async () => {
    const t = boot(); await t.flush();
    await t.msg('bz1 open 12345');
    assert.deepStrictEqual(t.rings, ['open']);
    const a = t.sets.find(s => s.p === 'status/bellAck'); assert(a); assert.strictEqual(a.o.id, '12345');
  });

  await test('补漏：上车（车子蓝牙连上）、网络恢复、断线重连读一次全部，1 分钟内不重复', async () => {
    const t = boot(); await t.flush(); assert.strictEqual(t.all(), 1);
    const car = t.intervals.find(i => i.ms === 5000); let on = false; t.sb.CarBt = { state: () => ({ known: true, on }) };
    car.fn(); t.adv(70000); on = true; car.fn(); assert.strictEqual(t.all(), 2);
    t.winEv.online(); assert.strictEqual(t.all(), 2, '1 分钟内不重复');
    t.adv(70000); t.es().onerror(); t.es().onopen(); assert.strictEqual(t.all(), 3);
  });

  console.log('\n' + n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });
