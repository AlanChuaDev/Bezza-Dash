/* 歌手/歌名听错纠正 + 新说法库测试：在 vm 里跑真正的 voice-music.js / voice-phrases.js / app.js 里的 Phrases。
   运行：node tests/voice-music.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const A = f => f === 'app.js'   // app.js 已拆成 app-01…app-14，按编号拼回来
  ? fs.readdirSync(path.join(__dirname, '../app/src/main/assets/')).filter(n => /^app-\d+-.*\.js$/.test(n)).sort().map(n => A(n)).join('\n')
  : fs.readFileSync(path.join(__dirname, '../app/src/main/assets/', f), 'utf8');

/* 每个测试都开一个全新的沙盒（带内存版 store），互不影响 */
function boot() {
  const mem = {};
  const sb = { console, store: { get: (k, d) => mem[k] === undefined ? d : JSON.parse(mem[k]), set: (k, v) => { mem[k] = JSON.stringify(v); } } };
  sb.window = sb; vm.createContext(sb); vm.runInContext(A('voice-music.js'), sb);
  return { VM: sb.VoiceMusic, mem, sb };
}
let n = 0; const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const q = (VM, s) => { const r = VM.fixQuery(s); return r && r.q; };

/* ---------- 纠正：听错 → 改对 ---------- */
test('歌手名同音字听错 → 改对（邓子琪 光年之外 → 邓紫棋 光年之外）', () => {
  const { VM } = boot();
  assert.strictEqual(q(VM, '邓子琪 光年之外'), '邓紫棋 光年之外');
  assert.strictEqual(q(VM, '林俊洁'), '林俊杰');
  assert.strictEqual(q(VM, '张学优'), '张学友');
  assert.strictEqual(q(VM, '等紫棋'), '邓紫棋');
  assert.strictEqual(q(VM, '王非 红豆'), '王菲 红豆');
});
test('带「的」「一首」等说法也能拆对（周杰轮的稻香 → 周杰伦 稻香）', () => {
  const { VM } = boot();
  assert.strictEqual(q(VM, '周杰轮的稻香'), '周杰伦 稻香');
  assert.strictEqual(q(VM, '陈一讯 十年'), '陈奕迅 十年');
});
test('歌手对了、歌名听错 → 只改歌名', () => {
  const { VM } = boot();
  assert.strictEqual(q(VM, '邓紫棋 光年志外'), '邓紫棋 光年之外');
});
test('中英混着说：英文名保持原样，拆得对', () => {
  const { VM } = boot();
  const r = VM.fixQuery('返首 Jay Chou 嘅稻香');
  assert.strictEqual(r.q, 'Jay Chou 稻香'); assert.strictEqual(r.fixed, false);
  const r2 = VM.fixQuery('Taylor Swift 那首 Love Story');
  assert.ok(!r2 || (!r2.fixed && /^Taylor Swift Love Story$/i.test(r2.q)), JSON.stringify(r2));
  const r3 = VM.fix('我想听 Taylor Swift 那首 Love Story');
  assert.ok(!r3 || (!r3.fixed && /Taylor Swift/.test(r3.q) && /Love Story/.test(r3.q)), JSON.stringify(r3));
});

/* ---------- 不该改的就不改 ---------- */
test('已经是对的名字 → 不改', () => {
  const { VM } = boot();
  assert.strictEqual(VM.fixQuery('邓紫棋 光年之外'), null);
  assert.strictEqual(VM.fixQuery('邓紫棋'), null);
  assert.strictEqual(VM.fixQuery('Jay Chou 稻香'), null);
  assert.strictEqual(VM.fixQuery('周杰伦'), null);
});
test('没把握（太不像 / 太短 / 不是歌手）→ 不改', () => {
  const { VM } = boot();
  ['abc', '我爱你', '光年之外', '好听的', '你好吗'].forEach(s => assert.strictEqual(VM.fixQuery(s), null, s));
});
test('类别说法（轻松的歌、中文歌曲…）→ 不改', () => {
  const { VM } = boot();
  ['轻松的歌', '中文歌曲', '安静的音乐', '英文歌'].forEach(s => assert.strictEqual(VM.fixQuery(s), null, s));
});

/* ---------- 「不对？」：撤销并记住 ---------- */
test('按「不对？」之后：同样的话不再改（而且记在 store 里）', () => {
  const { VM, mem } = boot();
  const r = VM.fixQuery('邓子琪 光年之外'); assert.ok(r && r.fixed);
  VM.reject(r.seg, '邓子琪 光年之外');
  assert.strictEqual(VM.fixQuery('邓子琪 光年之外'), null);
  assert.ok(mem['musicFix'] && /ign/.test(mem['musicFix']), '要存起来');
  // 重新载入（等于重开 app）也不改
  VM._reload && VM._reload(); assert.strictEqual(VM.fixQuery('邓子琪 光年之外'), null);
});

/* ---------- 「我说的其实是…」：学起来 ---------- */
test('选了正确的歌手 → 下次直接改；换个句子也适用', () => {
  const { VM } = boot();
  assert.strictEqual(VM.fixQuery('邓子琪 光年之外') && 1, 1);
  const hits = VM.find('邓紫棋', 5); assert.ok(hits.length && /邓紫棋/.test(JSON.stringify(hits[0])), JSON.stringify(hits));
  const lf = VM.learnFrom('蛤蟆小姐 小幸运', '田馥甄');          // 词库里猜不到的听错：靠这位歌手的歌名把整句切开
  assert.deepStrictEqual([lf.seg, lf.rest], ['蛤蟆小姐', '小幸运']);
  assert.strictEqual(q(VM, '蛤蟆小姐 小幸运'), '田馥甄 小幸运');
  assert.strictEqual(q(VM, '蛤蟆小姐'), '田馥甄');
  const l2 = VM.learnFrom('哈密 十年', '陈奕迅'); assert.deepStrictEqual([l2.seg, l2.rest], ['哈密', '十年']);   // 没有读音可对：用空格切
  assert.strictEqual(q(VM, '哈密 十年'), '陈奕迅 十年');
});
test('学过的名字在 bias() 里排最前，总数不超过 300', () => {
  const { VM } = boot();
  VM.learn('蛤蟆小姐', '田馥甄');
  const b = VM.bias(['中文歌曲', '我的歌单A']);
  assert.ok(b.length <= 300 && b.length >= 100, 'len ' + b.length);
  assert.ok(b.includes('田馥甄') && b.includes('中文歌曲') && b.includes('我的歌单A'));
  assert.strictEqual(new Set(b).size, b.length, '不要重复');
  const many = VM.bias(Array.from({ length: 500 }, (_, i) => 'x' + i)); assert.ok(many.length <= 300);
});
test('词库规模（歌手 / 歌曲）', () => {
  const { VM } = boot(); const s = VM.stats();
  assert.ok(s.artists >= 400 && s.songs >= 1800, JSON.stringify(s));
});

/* ---------- 说法库：新增的说法要能对上正确的指令（用 app.js 里真正的 Phrases） ---------- */
function phrases() {
  const app = A('app.js'), a = app.indexOf('var Phrases = {'), b = app.indexOf('const Voice = {');
  const ctx = { window: {}, document: {}, console }; vm.createContext(ctx);
  vm.runInContext(A('voice-phrases.js'), ctx);
  vm.runInContext(app.slice(a, b) + '\n;this.Phrases = Phrases;', ctx);
  return { P: ctx.Phrases, all: ctx.window.VOICE_PHRASES };
}
test('说法库：格式正确、指令名都在原有集合内、没有重复', () => {
  const { all } = phrases();
  assert.ok(all.length >= 10000, '总数 ' + all.length);
  const cmds = new Set(all.map(x => x[1]));
  assert.strictEqual(cmds.size, 125, '指令种类不能多也不能少');
  const norm = s => String(s).toLowerCase().replace(/[，。！？、,.!?；;：:\s'"“”‘’（）()]/g, '');
  const seen = new Map(); let dup = 0;
  for (const x of all) {
    assert.ok(Array.isArray(x) && x.length === 2 && typeof x[0] === 'string' && typeof x[1] === 'string' && x[0].trim() && x[1].trim(), JSON.stringify(x));
    const k = norm(x[0]); if (seen.has(k)) { dup++; assert.strictEqual(seen.get(k)[1], x[1], '同一句对到两个指令：' + x[0]); } else seen.set(k, x);
  }
  assert.ok(dup <= 4, '重复的说法只允许原来就有的 4 条（同一个指令），现在 ' + dup);
});
test('说法库：每一条（不含模板）都能比对回自己的指令', () => {
  const { P, all } = phrases(); let bad = [];
  for (const [p, c] of all) { if (/\{[span]\}/.test(p)) continue; if (P.match(p) !== c) bad.push(p + ' → ' + P.match(p) + '（应为 ' + c + '）'); }
  assert.deepStrictEqual(bad.slice(0, 10), []);
});
test('说法库：新说法（国语 / 英语 / 粤语 / 马来语 / 混着说）对上正确指令', () => {
  const { P } = phrases();
  const cases = [
    ['有人在睡觉小声点喔', '音量小'], ['电瓶电压多少啦', '电压多少'], ['离目的地多远了', '还有多远'], ['那个不走高速啦', '避开收费'],
    ['取消取消', '取消'], ['油量还剩多少', '剩多少油'], ['马上看一下天气吧', '天气'], ['有警察查牌啦', '记录警察'], ['哪里有茶室', '附近餐厅'],
    ['今天一共开了几公里', '今天开了多少公里'], ['我要 go to work', '去公司'], ['避开 toll lah', '避开收费'], ['开 Google 地图 lah', '打开 Google Maps'],
    ['hold on 啦', '暂停'], ['YT Music 打开 lah', '打开 YT Music'], ['please open 抖音', '打开 TikTok'], ['avoid tolls lah', '避开收费'],
    ['that last one was better', '上一首'], ['no toll roads', '避开收费'], ['where\'s the nearest atm', '附近提款机'], ['voltage check', '电压多少'],
    ['ok the road is flooded lor', '记录积水'], ['take me to a petrol station', '附近油站'], ['go ahead and skip this track okay', '下一首'],
    ['关咗地图', '收起地图'], ['熄咗路况', '关闭路况'], ['呢度有大窿', '记录坑洞'], ['架车好脏啦', '导航去 car wash'], ['行收费路都得', '走收费'],
    ['好暗睇唔清', '屏幕亮一点'], ['今日天气好唔好', '天气'], ['边度塞车咩', '打开路况'], ['tak nak lalu tol', '避开收费'], ['jom buka 脸书', '打开 Facebook'],
    ['main lagu seterusnya', '下一首'], ['jem teruk', '记录塞车'], ['skrin gelap sikit lah', '屏幕暗一点'], ['lagu apa ni', '现在放的是什么歌'],
    ['lokasi saya kat mana', '我的位置'], ['bang kereta saya kat mana agaknya', '我的车停在哪'],
    // 带槽位的模板
    ['搵路去Pavilion', '导航去 Pavilion'], ['volume to 40', '音量调到 40'], ['音量调去55', '音量调到 55'], ['点去KLCC', '导航去 KLCC']
  ];
  const bad = cases.map(([s, c]) => [s, c, P.match(s)]).filter(x => x[2] !== x[1]);
  assert.deepStrictEqual(bad, []);
  assert.ok(cases.length >= 40);
});

console.log('\n' + n + ' 项测试通过');
