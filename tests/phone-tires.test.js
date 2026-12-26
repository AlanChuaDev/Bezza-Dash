/* 车机端胎压同步测试：在 vm 里跑真正的 phone.js，用假的 S.tires / Tpms / fetch，看写到云端的内容。
   运行：node tests/phone-tires.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const SRC = fs.readFileSync(path.join(__dirname, '../app/src/main/assets/phone.js'), 'utf8');

function boot(opts) {
  opts = opts || {};
  const clock = { now: Date.parse('2026-01-01T08:00:00Z') };
  const intervals = [], calls = [];
  const el = () => ({ addEventListener() {}, classList: { toggle() {}, add() {}, remove() {} }, contains: () => false, set innerHTML(v) {}, set className(v) {} });
  const sb = {
    store: { get: (k, d) => k === 'phoneLink' ? (opts.unlinked ? null : { refresh: 'rt', uid: 'car1', owner: 'OWN' }) : d, set() {} },
    S: { tires: opts.tires === undefined ? { fl: 33, fr: 33, rl: 32, rr: 26 } : opts.tires },
    CFG: Object.assign({ tireLow: '30', tireHigh: 42 }, opts.cfg || {}),
    Tpms: opts.tpms || { sensors: {}, wheel: s => s.w },
    GPS: { onFix() {} }, toast() {}, esc: s => s, Nav: {}, Ask: {},
    document: { getElementById: () => el(), createElement: el, body: { appendChild() {} }, addEventListener() {} },
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; }, clearInterval() {}, setTimeout: (fn) => 0, clearTimeout() {},
    crypto: { getRandomValues: a => a },
    fetch: async (url, init) => {
      init = init || {};
      if (/securetoken/.test(url)) return { ok: true, status: 200, json: async () => ({ id_token: 'T', user_id: 'car1', expires_in: '3600', refresh_token: 'rt' }) };
      const rec = { url, method: init.method, body: init.body ? JSON.parse(init.body) : null, at: clock.now };
      calls.push(rec);
      if (sb.__fail) return { ok: false, status: 500, json: async () => ({ error: { status: 'UNAVAILABLE' } }) };
      return { ok: true, status: 200, json: async () => ({}) };
    }
  };
  sb.window = sb;
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }
  sb.Date = FakeDate;
  vm.createContext(sb);
  vm.runInContext(SRC + '\n;this.__Phone = Phone;', sb);
  const writes = () => calls.filter(c => c.method === 'PATCH' && /status\/tirePressure/.test(c.url));
  // 手机打开 app = 「open」门铃：车机传一次胎压
  const open = async () => { clock.now += 8000; await sb.__Phone.ring('open'); for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
  return { sb, open, writes, clock, hasLoop: intervals.some(i => i.ms === 8000) };
}
const val = f => f.doubleValue !== undefined ? f.doubleValue : Number(f.integerValue);
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };

(async () => {
  await test('键名、单位、阈值、遮罩', async () => {
    const t = boot({ tires: { fl: 33.04, fr: '33.5', rl: null, rr: 26 } });
    assert(!t.hasLoop, '不再每 8 秒轮询');
    await t.open();
    const w = t.writes(); assert.strictEqual(w.length, 1);
    const f = w[0].body.fields, p = f.pressuresPsi.mapValue.fields;
    assert.deepStrictEqual(Object.keys(p).sort(), ['FL', 'FR', 'RR']);           // 没读数的 RL 不写
    assert.strictEqual(val(p.FL), 33); assert.strictEqual(val(p.FR), 33.5); assert.strictEqual(val(p.RR), 26);
    assert.strictEqual(val(f.lowPsi), 30); assert.strictEqual(val(f.highPsi), 42);
    assert(f.recordedAt.timestampValue);
    assert(!f.temperaturesC, '没有胎温就不写 temperaturesC');
    ['pressuresPsi', 'temperaturesC', 'lowPsi', 'highPsi', 'recordedAt'].forEach(k => assert(w[0].url.includes('updateMask.fieldPaths=' + k), 'mask ' + k));
  });

  await test('胎温按轮子对上，过期传感器不算', async () => {
    const now = Date.parse('2026-01-01T08:00:00Z');
    const t = boot({ tpms: { sensors: { a: { w: 'fl', c: 31.6, at: now }, b: { w: 'rr', c: 40, at: now - 5 * 3600e3 }, c: { w: null, c: 20, at: now } }, wheel: s => s.w } });
    await t.open();
    const T = t.writes()[0].body.fields.temperaturesC.mapValue.fields;
    assert.deepStrictEqual(Object.keys(T), ['FL']); assert.strictEqual(val(T.FL), 32);
  });

  await test('不打开手机 app 就不传；每次打开传一次最新的', async () => {
    const t = boot(); assert.strictEqual(t.writes().length, 0);
    await t.open(); assert.strictEqual(t.writes().length, 1);
    t.sb.S.tires = { fl: 20, fr: 33, rl: 32, rr: 26 }; t.sb.CFG.tireLow = '28'; await t.open();
    const w = t.writes(); assert.strictEqual(w.length, 2);
    assert.strictEqual(val(w[1].body.fields.pressuresPsi.mapValue.fields.FL), 20); assert.strictEqual(val(w[1].body.fields.lowPsi), 28);
  });

  await test('上传失败不会出错，下次打开再传', async () => {
    const t = boot(); t.sb.__fail = true; await t.open(); t.sb.__fail = false; await t.open();
    assert.strictEqual(t.writes().length, 2);
  });

  await test('没有数据 / 全是空 / 没配对：什么都不写', async () => {
    for (const o of [{ tires: null }, { tires: { fl: null, fr: null, rl: null, rr: null } }, { tires: { fl: 'abc', fr: NaN } }, { unlinked: true }]) {
      const t = boot(o); await t.open(); assert.strictEqual(t.writes().length, 0, JSON.stringify(o));
    }
  });

  console.log('\n' + n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });
