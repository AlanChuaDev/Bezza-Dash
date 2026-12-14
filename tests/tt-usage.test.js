/* TomTom 用量：计数、跨日清零、80% / 90% 判定、该不该退回 OpenFreeMap。纯函数，直接 require。
   运行：node tests/tt-usage.test.js */
const assert = require('assert');
const C = require('../app/src/main/assets/tt-usage.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('网址分类：路线 / 搜索 / 路况事件算 api，地图相关算 tile，别家不算', () => {
  assert.strictEqual(C.kind('https://api.tomtom.com/routing/1/calculateRoute/3,101:3.1,101.1/json?key=k'), 'api');
  assert.strictEqual(C.kind('https://api.tomtom.com/search/2/search/cafe.json?key=k'), 'api');
  assert.strictEqual(C.kind('https://api.tomtom.com/search/2/poiDetails.json?key=k&id=1'), 'api');
  assert.strictEqual(C.kind('https://api.tomtom.com/traffic/services/5/incidentDetails?key=k'), 'api');
  assert.strictEqual(C.kind('https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?key=k'), 'api');
  assert.strictEqual(C.kind('https://api.tomtom.com/traffic/map/4/tile/flow/relative/13/1/2.pbf?key=k'), 'tile');
  assert.strictEqual(C.kind('https://api.tomtom.com/map/1/tile/basic/main/1/2/3.pbf'), 'tile');
  assert.strictEqual(C.kind('https://api.tomtom.com/maps/orbis/assets/styles/0.*/style.json?key=k'), 'tile');
  assert.strictEqual(C.kind('https://api.tomtom.com/style/1/style/*?map=basic_main'), 'tile');
  assert.strictEqual(C.kind('https://nominatim.openstreetmap.org/search?q=api.tomtom.com'), null);
  assert.strictEqual(C.kind('https://tiles.openfreemap.org/planet/1/2/3.pbf'), null);
  assert.strictEqual(C.kind(undefined), null);
});

t('当地日期', () => {
  assert.strictEqual(C.dayKey(new Date(2026, 0, 5, 23, 59, 59).getTime()), '2026-01-05');
  assert.strictEqual(C.dayKey(new Date(2026, 0, 6, 0, 0, 1).getTime()), '2026-01-06');
});

t('计数 + 同一天接着数', () => {
  let s = C.fresh(null, '2026-01-05');
  assert.deepStrictEqual([s.api, s.tile], [0, 0]);
  C.add(s, 'api'); C.add(s, 'api'); C.add(s, 'tile', 40); C.add(s, 'tile'); C.add(s, 'other');
  assert.deepStrictEqual([s.api, s.tile], [2, 41]);
  s = C.fresh(JSON.parse(JSON.stringify(s)), '2026-01-05');
  assert.deepStrictEqual([s.api, s.tile], [2, 41]);
});

t('隔天清零（连已提醒的记号也清掉），坏资料当成 0', () => {
  const old = { d: '2026-01-05', api: 2400, tile: 49000, w: { api: 1, tile: 1 }, f: { api: 1 } };
  const s = C.fresh(old, '2026-01-06');
  assert.deepStrictEqual(s, { d: '2026-01-06', api: 0, tile: 0, w: {}, f: {} });
  assert.deepStrictEqual(C.fresh('x', '2026-01-06'), { d: '2026-01-06', api: 0, tile: 0, w: {}, f: {} });
  assert.strictEqual(C.fresh({ d: '2026-01-06', api: 'abc', tile: -5 }, '2026-01-06').api, 0);
  assert.strictEqual(C.fresh({ d: '2026-01-06', api: 1, tile: -5 }, '2026-01-06').tile, 0);
});

t('上限：默认 2500 / 50000，设置里可以改', () => {
  assert.deepStrictEqual(C.caps({}), { api: 2500, tile: 50000 });
  assert.deepStrictEqual(C.caps({ ttCap: '1000', ttTileCap: '100000' }), { api: 1000, tile: 100000 });
  assert.deepStrictEqual(C.caps({ ttCap: '0', ttTileCap: 'x' }), { api: 2500, tile: 50000 });
});

t('阈值：80% 黄，90% 红', () => {
  assert.strictEqual(C.level(1999, 2500), 'ok');
  assert.strictEqual(C.level(2000, 2500), 'warn');
  assert.strictEqual(C.level(2249, 2500), 'warn');
  assert.strictEqual(C.level(2250, 2500), 'full');
  assert.strictEqual(C.level(9999, 2500), 'full');
  assert.strictEqual(C.color(0, 2500), '#3ddc97');
  assert.notStrictEqual(C.color(2000, 2500), C.color(2250, 2500));
});

t('该不该退回：到 90% 才退，两类各管各的，开关关掉就不退', () => {
  const s = C.fresh({ d: 'D', api: 2250, tile: 44999 }, 'D');
  assert.strictEqual(C.blocked(s, 'api', {}), true);
  assert.strictEqual(C.blocked(s, 'tile', {}), false);
  s.tile = 45000;
  assert.strictEqual(C.blocked(s, 'tile', {}), true);
  assert.strictEqual(C.blocked(s, 'tile', { ttAutoOfm: false }), false);
  assert.strictEqual(C.blocked(s, 'api', { ttAutoOfm: false }), false);
  assert.strictEqual(C.blocked(s, 'api', { ttCap: '5000' }), false);          // 上限调高就恢复
});

t('提醒：80% 一次，90% 一次，每天各只弹一次', () => {
  const s = C.fresh(null, 'D'), cfg = {};
  s.api = 1999; assert.deepStrictEqual(C.events(s, cfg), []);
  s.api = 2000; let e = C.events(s, cfg);
  assert.strictEqual(e.length, 1); assert.deepStrictEqual([e[0].type, e[0].kind, e[0].n, e[0].cap], ['warn', 'api', 2000, 2500]);
  s.api = 2100; assert.deepStrictEqual(C.events(s, cfg), []);
  s.api = 2250; e = C.events(s, cfg);
  assert.deepStrictEqual([e.length, e[0].type, e[0].kind], [1, 'full', 'api']);
  s.api = 2400; assert.deepStrictEqual(C.events(s, cfg), []);
  // 存起来再读（重开 app）也不会再弹
  const s2 = C.fresh(JSON.parse(JSON.stringify(s)), 'D'); assert.deepStrictEqual(C.events(s2, cfg), []);
  // 第二天从头来
  const s3 = C.fresh(JSON.parse(JSON.stringify(s)), 'E'); s3.tile = 40000;
  e = C.events(s3, cfg); assert.deepStrictEqual([e.length, e[0].type, e[0].kind], [1, 'warn', 'tile']);
});

t('一下子跳过 80% 直接到 90%：只弹「用完」', () => {
  const s = C.fresh(null, 'D'); s.tile = 46000;
  const e = C.events(s, {});
  assert.deepStrictEqual([e.length, e[0].type], [1, 'full']);
  assert.deepStrictEqual(C.events(s, {}), []);
});

t('自动退回关掉：只提醒 80%，不说「已改用」', () => {
  const s = C.fresh(null, 'D'); s.api = 2300;
  const e = C.events(s, { ttAutoOfm: false });
  assert.deepStrictEqual([e.length, e[0].type, e[0].auto], [1, 'warn', false]);
  assert.ok(!/会自动改用/.test(C.text(e[0])));
  assert.deepStrictEqual(C.events(s, { ttAutoOfm: false }), []);
});

t('提醒文字', () => {
  assert.strictEqual(C.text({ type: 'warn', kind: 'tile', n: 40000, cap: 50000, auto: true }), 'TomTom 今天已用 80%（40,000 / 50,000），再用下去会自动改用 OpenFreeMap，导航不受影响');
  assert.strictEqual(C.text({ type: 'full', kind: 'tile', n: 45000, cap: 50000 }), 'TomTom 今天用完了，已改用 OpenFreeMap 地图，明天自动恢复');
  assert.ok(/2,000 \/ 2,500/.test(C.text({ type: 'warn', kind: 'api', n: 2000, cap: 2500, auto: true })));
  assert.strictEqual(C.num(1234567), '1,234,567');
});
console.log(n + ' 项全部通过');
