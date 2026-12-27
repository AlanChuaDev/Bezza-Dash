/* 车机读「最新几笔」：api.recent 用 runQuery 按时间倒序取 n 笔，多个栏位合并去重；出错退回 list。
   运行：node tests/phone-recent.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const SRC = fs.readFileSync(path.join(__dirname, '../app/src/main/assets/phone.js'), 'utf8');

function boot(reply) {
  const calls = [];
  const el = () => ({ addEventListener() {}, classList: { toggle() {}, add() {}, remove() {} }, contains: () => false, set innerHTML(v) {}, set className(v) {} });
  const sb = {
    store: { get: (k, d) => k === 'phoneLink' ? { refresh: 'rt', uid: 'car1', owner: 'OWN' } : d, set() {} },
    S: {}, CFG: {}, Tpms: { sensors: {} }, GPS: { onFix() {} }, toast() {}, esc: s => s, Nav: {}, Ask: {},
    document: { getElementById: () => el(), createElement: el, body: { appendChild() {} }, addEventListener() {} },
    setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {}, crypto: { getRandomValues: a => a },
    fetch: async (url, init) => {
      init = init || {};
      if (/securetoken/.test(url)) return { ok: true, status: 200, json: async () => ({ id_token: 'T', user_id: 'car1', expires_in: '3600', refresh_token: 'rt' }) };
      const c = { url, method: init.method, body: init.body ? JSON.parse(init.body) : null }; calls.push(c);
      const r = reply(c);
      return r === 'fail' ? { ok: false, status: 500, json: async () => ({ error: { status: 'FAILED_PRECONDITION' } }) } : { ok: true, status: 200, json: async () => r };
    }
  };
  sb.window = sb; vm.createContext(sb);
  vm.runInContext(SRC + '\n;this.__Phone = Phone;', sb);
  let api; sb.__Phone.api.ready(a => { api = a; });
  return { api: () => api || sb.__Phone.api, calls };
}
const doc = (id, v) => ({ document: { name: 'projects/p/databases/(default)/documents/vehicles/OWN/fuelRecords/' + id, fields: { liters: { doubleValue: v } } } });
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };

(async () => {
  await test('按 createdAt / updatedAt 各取最新 n 笔，合并去重', async () => {
    const t = boot(c => c.body.structuredQuery.orderBy[0].field.fieldPath === 'createdAt' ? [doc('a', 10), doc('b', 20), { readTime: 'x' }] : [doc('b', 20), doc('z', 5)]);
    const r = await t.api().recent('fuelRecords', 30, ['createdAt', 'updatedAt']);
    assert.strictEqual(JSON.stringify(r.map(x => x.id).sort()), '["a","b","z"]');
    assert.strictEqual(r.find(x => x.id === 'a').liters, 10);
    assert.strictEqual(t.calls.length, 2);
    const q = t.calls[0];
    assert.strictEqual(q.method, 'POST');
    assert(q.url.endsWith('/documents/vehicles/OWN:runQuery'), q.url);
    assert.strictEqual(JSON.stringify(q.body.structuredQuery.from), '[{"collectionId":"fuelRecords"}]');
    assert.strictEqual(q.body.structuredQuery.orderBy[0].direction, 'DESCENDING');
    assert.strictEqual(q.body.structuredQuery.limit, 30);
  });
  await test('查询出错：退回旧的 list（300 笔）', async () => {
    const t = boot(c => c.method === 'POST' ? 'fail' : { documents: [doc('q', 1).document] });
    const r = await t.api().recent('fuelRecords', 30);
    assert.strictEqual(JSON.stringify(r.map(x => x.id)), '["q"]');
    assert(t.calls[1].url.includes('fuelRecords?pageSize=300'));
  });
  console.log(n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });
