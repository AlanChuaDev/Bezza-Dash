/* app.js 拆出来的第 8 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
/* =====================================================================
   开车中：主页的「本次行程」小卡 + 车图下路面光影流动
   · 车速超过 8 km/h 几秒 = 开车中；停下超过 1 分钟 = 停车（小卡变回导航卡）
   · 停车超过 5 分钟再开 = 新的一段行程
   ===================================================================== */
const Drive = {
  on: false, fastN: 0, stillAt: 0, base: null, lastEnd: 0, rs: 0,
  onFix(f) {
    const v = f.speed != null && isFinite(f.speed) ? f.speed * 3.6 : 0, now = Date.now(), c = Trip.cur;
    if (!c) return;
    if (v > 8) { this.fastN++; this.stillAt = 0; } else { this.fastN = 0; if (!this.stillAt) this.stillAt = now; }
    if (!this.on && this.fastN >= 3) {
      this.on = true;
      if (!this.base || now - this.lastEnd > 300000) this.base = { dist: c.dist, ms: c.moveMs, at: now };
      document.body.classList.add('driving');
    }
    if (this.on && this.stillAt && now - this.stillAt > 60000) { this.on = false; this.lastEnd = now; document.body.classList.remove('driving'); }
    if (this.on) {
      const rs = v < 25 ? 2.4 : v < 50 ? 1.6 : v < 80 ? 1.1 : 0.8;                        // 越快路面光影流得越快
      if (rs !== this.rs) { this.rs = rs; $('road').style.setProperty('--rs', rs + 's'); }
      $('road').querySelector('i').style.animationPlayState = v > 3 ? '' : 'paused';
    }
    if (this.base) {
      const d = Math.max(0, c.dist - this.base.dist), ms = Math.max(0, c.moveMs - this.base.ms);
      $('dvDist').textContent = $('mpDist').textContent = (d / 1000).toFixed(1);
      $('dvTime').textContent = $('mpTime').textContent = Math.round((now - this.base.at) / 60000);
      $('dvAvg').textContent = $('mpAvg').textContent = ms > 30000 ? Math.round(d / (ms / 1000) * 3.6) : '--';
      $('mpTripSub').textContent = this.on ? '行驶中' : '已停车';
    }
  }
};
GPS.onFix(f => { try { Drive.onFix(f); } catch (e) {} });

/* ---------- 自己标记测速照相：地图右边的相机按钮 → 记下位置和行驶方向（存在平板里） ---------- */
const MyCams = {
  list: store.get('myCams', []), last: null,
  save() { store.set('myCams', this.list); Settings && $('myCamN') && ($('myCamN').textContent = this.list.length ? '已标记 ' + this.list.length + ' 个' : '经过测速照相时，点地图右边的相机按钮标记'); },
  mark() {
    if (this.last && Date.now() - this.last.at < 6000) {                              // 6 秒内再按一次 = 撤销
      this.list = this.list.filter(c => c.id !== this.last.id); this.last = null; this.save(); toast('已撤销刚才的标记'); return;
    }
    const f = GPSS.fix; if (!f) { toast('还没有定位，不能标记'); return; }
    const moving = (f.speed || 0) > 3 && f.heading != null;
    const c = { id: 'm' + Date.now(), ll: [+f.lat.toFixed(6), +f.lng.toFixed(6)], hdg: moving ? Math.round(f.heading) : null, at: Date.now(), max: SpeedLimit.cur || null };
    this.list.push(c); this.last = c; this.save();
    toast('已标记测速照相' + (moving ? '（只提醒同方向）' : '') + '，6 秒内再按一次可撤销', 3000);
  },
  manage() {
    NavSheet.open('cams', '自己标记的测速');
    const here = TT.here();
    $('nsBody').innerHTML = this.list.length ? this.list.map(c => '<div class="it"><div class="ar">' + EventIcons.or('camera') + '</div><div class="tx"><b>' + (c.max ? '限速 ' + c.max : '测速照相') + (c.hdg != null ? ' · 单方向' : '') + '</b><span>' + new Date(c.at).toLocaleDateString('zh-CN') + (here ? ' · 离你 ' + fmtDist(haversine(here, c.ll)) : '') + '</span></div><button class="pbtn" data-camgo="' + c.id + '">看</button><button class="pbtn dng" data-camdel="' + c.id + '">删除</button></div>').join('')
      : '<div class="msg">还没有标记。开车经过测速照相时，点地图右边的相机按钮就会记下来。</div>';
  }
};
$('nsBody').addEventListener('click', e => {
  const d = e.target.closest('[data-camdel]'); if (d) { MyCams.list = MyCams.list.filter(c => c.id !== d.dataset.camdel); MyCams.save(); MyCams.manage(); return; }
  const sd = e.target.closest('[data-scdel]'); if (sd) { Shortcuts.list = Shortcuts.list.filter(x => x.id !== sd.dataset.scdel); Shortcuts.save(); Shortcuts.manage(); return; }
  const sg = e.target.closest('[data-scgo]'); if (sg) { const x = Shortcuts.list.find(y => y.id === sg.dataset.scgo); if (x) { NavSheet.close(); Pages.go('map'); setTimeout(() => { MapView.fit(x.pts, 120); if (MapView.setNextLeg && Nav.state !== 'active') { MapView.setNextLeg(x.pts); clearTimeout(Shortcuts.vt); Shortcuts.vt = setTimeout(() => { if (!Nav.next) MapView.setNextLeg(null); }, 15000); } }, 400); } return; }
  const g = e.target.closest('[data-camgo]'); if (g) { const c = MyCams.list.find(x => x.id === g.dataset.camgo); if (c) { NavSheet.close(); Pages.go('map'); setTimeout(() => { MapView.fit([c.ll]); MapView.setPois([{ ll: c.ll, label: '测速', evi: 'camera' }], ICONS.camera, () => {}); }, 400); } }
});

/* =====================================================================
   接收分享的地点（手机 Google 地图「分享」→ 平板 Bezza Dash）
   · APK 收到分享文字 / geo: / Google 地图链接后，在后台跟随短链接跳转，
     把 {text, urls:[跳转过程中的每个地址], body:最后页面的前一部分} 交给 window.onSharedPlace
   · 这里从中找出坐标和名称 → 显示路线预览，点「开始导航」用内置导航
   · 找不到坐标但有地名时，交给地图搜索
   ===================================================================== */
/* =====================================================================
   中文地名 → 地图资料库认得的英文 / 马来文名
   TomTom、Foursquare、OpenStreetMap 里的马来西亚地点几乎只有英文 / 马来文名，「双威伟乐城」要先变成「Sunway Velocity Mall」才查得到
   三层：① 学过的（你选过的、朋友发过的，存在平板里，没网也行） ② 内置常用地名对照表 ③ 问 Gemini（填了密钥才用）
   ===================================================================== */
var CnName = {
  /* 整个名字就是一个地点（商场、地标）：查到的结果会显示「中文（英文）」 */
  PLACES: {
    '双威伟乐城': 'Sunway Velocity Mall', '伟乐城': 'Sunway Velocity Mall', '双威金字塔': 'Sunway Pyramid', '双威金字塔购物中心': 'Sunway Pyramid', '双威泻湖': 'Sunway Lagoon', '双威大学': 'Sunway University',
    '谷中城': 'Mid Valley Megamall', '花园广场': 'The Gardens Mall', '金河广场': 'Sungei Wang Plaza', '柏威年': 'Pavilion Kuala Lumpur', '柏威年广场': 'Pavilion Kuala Lumpur',
    '时代广场': 'Berjaya Times Square', '成功时代广场': 'Berjaya Times Square', '乐天广场': 'Lot 10', '一乌达马': '1 Utama', '万达镇': 'Bandar Utama', '梳邦帝国': 'Empire Subang',
    'ioi城市广场': 'IOI City Mall', 'ioi广场': 'IOI Mall Puchong', '吉隆坡城中城': 'Suria KLCC', '城中城': 'Suria KLCC', '阳光广场': 'Suria KLCC',
    '双峰塔': 'Petronas Twin Towers', '双子塔': 'Petronas Twin Towers', '国油双峰塔': 'Petronas Twin Towers', '吉隆坡塔': 'KL Tower', '吉隆坡中央车站': 'KL Sentral', '中央车站': 'KL Sentral',
    '吉隆坡国际机场': 'KLIA', '国际机场': 'KLIA', '第二国际机场': 'KLIA2', '梳邦机场': 'Sultan Abdul Aziz Shah Airport',
    '黑风洞': 'Batu Caves', '独立广场': 'Dataran Merdeka', '国家清真寺': 'Masjid Negara', '国家皇宫': 'Istana Negara', '国家博物馆': 'Muzium Negara', '国家体育场': 'Stadium Nasional Bukit Jalil',
    '中央艺术坊': 'Central Market Kuala Lumpur', '茨厂街': 'Petaling Street', '阿罗街': 'Jalan Alor', '天后宫': 'Thean Hou Temple', '仙四师爷庙': 'Sin Sze Si Ya Temple',
    '云顶': 'Genting Highlands', '云顶高原': 'Genting Highlands', '云顶名胜世界': 'Resorts World Genting', '云顶奥特莱斯': 'Genting Highlands Premium Outlets', '金马仑': 'Cameron Highlands', '金马伦': 'Cameron Highlands',
    '福隆港': "Fraser's Hill", '波德申': 'Port Dickson', '布城': 'Putrajaya', '赛城': 'Cyberjaya', '乐高乐园': 'Legoland Malaysia',
    '马六甲红屋': 'Stadthuys', '鸡场街': 'Jonker Street', '升旗山': 'Penang Hill', '极乐寺': 'Kek Lok Si Temple', '槟城大桥': 'Penang Bridge', '第二大桥': 'Sultan Abdul Halim Muadzam Shah Bridge',
    '宜家': 'IKEA', '宜家家居': 'IKEA'
  },
  /* 地区、连锁店、常用词：出现在句子里就换掉（「蕉赖 麦当劳」→「Cheras McDonald's」） */
  WORDS: {
    '吉隆坡': 'Kuala Lumpur', '八打灵再也': 'Petaling Jaya', '八打灵': 'Petaling Jaya', '梳邦再也': 'Subang Jaya', '梳邦': 'Subang', '莎阿南': 'Shah Alam', '沙亚南': 'Shah Alam',
    '巴生港口': 'Port Klang', '巴生': 'Klang', '蕉赖': 'Cheras', '甲洞': 'Kepong', '增江': 'Jinjang', '泗岩沫': 'Segambut', '旧巴生路': 'Old Klang Road', '冼都': 'Sentul', '文良港': 'Setapak',
    '半山芭': 'Pudu', '富都': 'Pudu', '武吉免登': 'Bukit Bintang', '秋杰': 'Chow Kit', '孟沙': 'Bangsar', '满家乐': 'Mont Kiara', '大城堡': 'Sri Petaling', '武吉加里尔': 'Bukit Jalil', '敦拉萨': 'Tun Razak',
    '安邦': 'Ampang', '士拉央': 'Selayang', '加影': 'Kajang', '士毛月': 'Semenyih', '沙登': 'Serdang', '史里肯邦安': 'Seri Kembangan', '蒲种': 'Puchong', '万宜': 'Bangi', '双溪毛糯': 'Sungai Buloh',
    '万挠': 'Rawang', '瓜拉雪兰莪': 'Kuala Selangor', '适耕庄': 'Sekinchan', '吉胆岛': 'Pulau Ketam', '雪兰莪': 'Selangor', '芙蓉': 'Seremban', '森美兰': 'Negeri Sembilan', '淡边': 'Tampin',
    '马六甲': 'Melaka', '新山': 'Johor Bahru', '柔佛': 'Johor', '古来': 'Kulai', '士乃': 'Senai', '麻坡': 'Muar', '峇株巴辖': 'Batu Pahat', '居銮': 'Kluang', '居峦': 'Kluang', '哥打丁宜': 'Kota Tinggi',
    '昔加末': 'Segamat', '丰盛港': 'Mersing', '金马士': 'Gemas', '槟城': 'Penang', '乔治市': 'George Town', '北海': 'Butterworth', '大山脚': 'Bukit Mertajam', '怡保': 'Ipoh', '太平': 'Taiping',
    '金宝': 'Kampar', '红土坎': 'Lumut', '安顺': 'Teluk Intan', '霹雳': 'Perak', '亚罗士打': 'Alor Setar', '双溪大年': 'Sungai Petani', '吉打': 'Kedah', '玻璃市': 'Perlis', '关丹': 'Kuantan',
    '文冬': 'Bentong', '彭亨': 'Pahang', '瓜拉登嘉楼': 'Kuala Terengganu', '哥打巴鲁': 'Kota Bharu', '亚庇': 'Kota Kinabalu', '山打根': 'Sandakan', '斗湖': 'Tawau', '古晋': 'Kuching', '诗巫': 'Sibu', '美里': 'Miri', '民都鲁': 'Bintulu',
    '麦当劳': "McDonald's", '肯德基': 'KFC', '星巴克': 'Starbucks', '必胜客': 'Pizza Hut', '汉堡王': 'Burger King', '达美乐': "Domino's", '赛百味': 'Subway', '旧街场': 'OldTown White Coffee',
    '永旺': 'AEON', '永旺商场': 'AEON Mall', '巨人': 'Giant', '莲花': "Lotus's", '屈臣氏': 'Watsons', '国油': 'Petronas', '壳牌': 'Shell', '加德士': 'Caltex', '优衣库': 'Uniqlo', '大众书局': 'Popular Bookstore',
    '茶室': 'Kopitiam', '嘛嘛档': 'Mamak', '嘛嘛': 'Mamak', '肉骨茶': 'Bak Kut Teh', '叻沙': 'Laksa', '海南鸡饭': 'Hainanese Chicken Rice', '福建面': 'Hokkien Mee', '炒粿条': 'Char Kuey Teow', '清真寺': 'Masjid', '佛寺': 'Temple', '庙': 'Temple', '华小': 'SJK(C)', '中学': 'SMK', '小学': 'Sekolah Rendah', '邮局': 'Pejabat Pos', '银行': 'Bank', '药房': 'Pharmacy', '药店': 'Pharmacy', '洗车': 'Car Wash', '修车': 'Workshop', '汽车维修': 'Car Workshop', '轮胎店': 'Tyre Shop', '厕所': 'Toilet', '休息站': 'R&R', '服务站': 'Service Area', '收费站': 'Toll Plaza', '99速惠': '99 Speedmart', '速惠': '99 Speedmart', '便利店': 'Convenience Store', '马来亚银行': 'Maybank', '联昌银行': 'CIMB Bank', '联昌': 'CIMB', '大众银行': 'Public Bank', '兴业银行': 'RHB Bank', '丰隆银行': 'Hong Leong Bank', '安联银行': 'AmBank', '国民银行': 'Bank Rakyat', '沙巴': 'Sabah', '砂拉越': 'Sarawak', '森州': 'Negeri Sembilan', '吉兰丹': 'Kelantan', '登嘉楼': 'Terengganu', '纳闽': 'Labuan', '新加坡': 'Singapore', '兰卡威': 'Langkawi', '刁曼岛': 'Pulau Tioman', '热浪岛': 'Pulau Redang', '停泊': 'Parking', '大学城': 'University Town', '市政厅': 'City Hall', '法院': 'Court', '移民局': 'Immigration Department', '路政局': 'JPJ', '车辆检验': 'Puspakom', '教育部': 'Ministry of Education', '消防局': 'Fire Station', '购物商场': 'Shopping Mall', '电影院': 'Cinema', '戏院': 'Cinema', '游乐场': 'Playground', '海滩': 'Beach', '瀑布': 'Waterfall', '森林': 'Forest', '国家公园': 'National Park', '动物园': 'Zoo', '水族馆': 'Aquarium', '美食广场': 'Food Court', '美食中心': 'Food Court', '大排档': 'Hawker Centre', '小贩中心': 'Hawker Centre', '咖啡店': 'Coffee Shop', '咖啡馆': 'Cafe', '餐厅': 'Restaurant', '饭店': 'Restaurant', '机场': 'Airport', '火车站': 'Railway Station', '巴士站': 'Bus Terminal', '捷运站': 'MRT Station', '轻快铁站': 'LRT Station', '医院': 'Hospital', '诊所': 'Clinic', '警察局': 'Police Station', '学校': 'School',
    '大学': 'University', '商场': 'Mall', '购物中心': 'Shopping Centre', '广场': 'Plaza', '夜市': 'Night Market', '巴刹': 'Pasar', '公园': 'Park', '酒店': 'Hotel', '油站': 'Petrol Station', '加油站': 'Petrol Station', '停车场': 'Parking'
  },
  has(q) { return /[一-鿿]/.test(String(q || '')); },
  /* 繁体 → 简体（地名常用字） */
  T: '雙双偉伟樂乐場场廣广園园華华國国門门閣阁檳槟島岛臺台灣湾龍龙興兴東东寶宝豐丰號号際际機机車车蘭兰鄉乡馬马來来亞亚寧宁銀银葉叶劉刘陳陈黃黄麥麦勞劳當当書书飯饭館馆醫医診诊學学區区鎮镇縣县線线鐵铁輕轻運运會会廳厅莊庄鳳凤蘇苏錦锦紅红綠绿灣湾橋桥灘滩廟庙爾尔斯斯萊莱羅罗邊边達达頓顿擺摆賴赖曼曼盧卢濱滨塢坞霹霹靂雳檳槟蔴麻蓮莲鶴鹤藝艺術术產产業业貿贸廠厂務务夢梦麗丽體体電电視视廣广場场',
  t2s(q) { let s = String(q || ''); if (!this._tm) { this._tm = {}; for (let i = 0; i + 1 < this.T.length; i += 2) this._tm[this.T[i]] = this.T[i + 1]; } return s.replace(/[\u4e00-\u9fff]/g, c => this._tm[c] || c); },
  norm(q) { return this.t2s(String(q || '').toLowerCase()).replace(/[\s，,。·・]+/g, ''); },
  learnt: store.get('cnLearn', {}), aiCache: store.get('cnAI', {}),
  learn(zh, en, ll) {
    const k = this.norm(zh); if (!k || !en || this.has(en)) return;
    this.learnt[k] = { en, ll: ll || null, at: Date.now() };
    const ks = Object.keys(this.learnt); if (ks.length > 300) delete this.learnt[ks.sort((a, b) => this.learnt[a].at - this.learnt[b].at)[0]];
    store.set('cnLearn', this.learnt);
  },
  learned(zh) { return this.learnt[this.norm(zh)] || null; },
  /* 不用网络的部分：学过的 + 对照表 */
  local(q) {
    const out = [], k = this.norm(q), add = (en, whole, src) => { if (en && !out.some(x => x.en.toLowerCase() === en.toLowerCase())) out.push({ en, whole, src, zh: q }); };
    const L = this.learned(q); if (L) add(L.en, true, '学过的');
    if (CFG.cnDict !== false) {
      for (const z in this.PLACES) if (this.norm(z) === k) add(this.PLACES[z], true, '对照表');
      let s = this.t2s(q); const keys = Object.keys(this.PLACES).concat(Object.keys(this.WORDS)).sort((a, b) => b.length - a.length);
      for (const z of keys) if (s.includes(z)) s = s.split(z).join(' ' + (this.PLACES[z] || this.WORDS[z]) + ' ');
      s = s.replace(/\s+/g, ' ').trim();
      if (s && s !== this.t2s(q) && !this.has(s)) add(s, false, '对照表');
    }
    return out;
  },
  /* 问 Gemini：这个中文名在地图上最可能叫什么（最多 3 个） */
  async ai(q) {
    if (!aiOn() || CFG.cnAI === false) return [];
    const k = this.norm(q); if (this.aiCache[k]) return this.aiCache[k];
    const f = GPSS.fix, where = f ? '（用户现在大约在 ' + f.lat.toFixed(2) + ', ' + f.lng.toFixed(2) + ' 附近）' : '';
    const prompt = '用户在马来西亚' + where + '用中文搜索地点：「' + q + '」。\n请写出这个地点在 Google 地图 / OpenStreetMap 上最可能的英文或马来文名字，最多 3 个，最像的放第一个，每行一个，只写名字，不要编号、不要解释。'
      + '\n如果是「连锁店 + 地区」，写成「品牌 地区」（例如 McDonald\'s Cheras）。不知道就只回 ?';
    const r = await gemCall({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0, maxOutputTokens: 80 } }, { deadline: 9000, timeout: 6000 });
    if (!r || !r.text) return [];
    const t = r.text;
    const names = t.split(/\n/).map(x => x.replace(/^[\s\-*\d.、)）]+/, '').replace(/["“”]/g, '').trim()).filter(x => x && x !== '?' && !this.has(x) && x.length <= 80).slice(0, 3);
    this.aiCache[k] = names; const ks = Object.keys(this.aiCache); if (ks.length > 200) delete this.aiCache[ks[0]];
    store.set('cnAI', this.aiCache);
    return names;
  },
  /* 全部候选：学过的、对照表先（马上有），再加 Gemini 的 */
  async expand(q) {
    const out = this.local(q);
    if (!out.some(x => x.whole)) for (const en of await this.ai(q)) if (!out.some(x => x.en.toLowerCase() === en.toLowerCase())) out.push({ en, whole: true, src: 'Gemini', zh: q });
    return out.slice(0, 4);
  },
  label(zh, en) { return zh && en && this.has(zh) && !this.has(en) && this.norm(zh) !== this.norm(en) ? zh + '（' + en + '）' : (zh || en); }
};

const Share = {
  pending: null,
  ok(lat, lng) { return isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0); },
  dec(x) { let t = String(x || ''); for (let i = 0; i < 3; i++) { try { const d = decodeURIComponent(t.replace(/\+/g, ' ')); if (d === t) break; t = d; } catch (e) { break; } } return t; },
  /* 返回 { ll:[lat,lng] | null, name, query } */
  parse(p) {
    const raw = [p.text || ''].concat(p.urls || []), body = p.body || '';
    const all = raw.map(x => this.dec(x));
    const N = '(-?\\d{1,3}\\.\\d+)';
    const tries = [
      new RegExp('!3d' + N + '!4d' + N),                                              // 地点本身的坐标（最准）
      new RegExp('[?&](?:daddr|destination)=[^&#]*@' + N + '\\s*,\\s*' + N),             // Google 路线网址：终点 = 「地址 @纬度,经度」，@ 后面就是终点本身的坐标
      new RegExp('geo:' + N + ',' + N),
      new RegExp('[?&:](?:q|query|ll|daddr|destination|map|cp)=\\s*' + N + '\\s*[,~]\\s*\\+?' + N),   // 也包括 google.navigation:q=、waze://?ll=、HERE map=、Bing cp=纬~经
      new RegExp('[?&](?:m?lat|latitude)=' + N + '&(?:m?lon|lng|longitude)=' + N),               // OpenStreetMap mlat/mlon、华为 Petal 地图等 lat=&lon=
      new RegExp('#map=\\d+/' + N + '/' + N),                                                    // OpenStreetMap #map=17/纬/经
      new RegExp('here\\.com/[lp]/' + N + ',' + N),                                               // HERE WeGo
      new RegExp('/maps/(?:place|search|dir/[^/]*)/' + N + ',\\s*\\+?' + N),
      new RegExp('[?&/=]ll\\.' + N + ',\\s*' + N),                                      // Waze live-map：to=ll.3.1,101.6
      new RegExp('[?&](?:coordinate|latlng|location|to)=\\s*' + N + '\\s*,\\s*' + N),   // Apple 地图 coordinate=、其它

      new RegExp('^\\s*' + N + '\\s*,\\s*' + N + '\\s*$', 'm')                         // 纯坐标文字
    ];
    let ll = null;
    const find = (srcs, res) => { for (const re of res) for (const s of srcs) { const m = s.match(re); if (m && this.ok(+m[1], +m[2])) return [+m[1], +m[2]]; } return null; };
    ll = find(all, tries)                                              // 先看分享文字和跳转地址
      || this.dirDest(all)                                             // Google 路线网址 data=…!1d经!2d纬（最后一组是终点）
      || this.special(raw.concat(all))                                 // Waze 短链接（geohash）、Plus Code、度分秒
      || (body ? find([body], tries.slice(0, 1)) : null)              // 网页里的 !3d!4d（地点本身的坐标）
      || this.fromBody(body, all);                                     // Google 地点页：按地点编号在网页里找坐标
    // 不可靠的坐标：地图视野中心 @、sll=、center=、网页里的 lat/lng。Google 常常填的是「请求从哪里来」（平板在吉隆坡 → 一律吉隆坡），
    // 所以有地名时先按地名查，查不到才用它（以前直接用，结果每个地方都跑到吉隆坡市中心）
    const approx = ll ? null : (find(all, [new RegExp('[?&](?:sll|center)=\\s*' + N + '\\s*,\\s*' + N), new RegExp('@' + N + ',' + N)])
      || (body ? find([body], [new RegExp('center=' + N + '(?:%2C|,)' + N), new RegExp('"lat(?:itude)?"\\s*:\\s*' + N + '\\s*,\\s*"(?:lng|lon|longitude)"\\s*:\\s*' + N)]) : null));   // 最后才看网页内容
    // 名称：分享文字里第一行不是链接的内容 → /maps/place/名称/ → geo:…(名称) → q=地名
    let name = '', query = '';
    const lines = (p.text || '').split(/\n+/).map(x => x.trim()).filter(x => x && !/^(https?:|geo:)/i.test(x) && !/^-?\d+\.\d+\s*,/.test(x));
    if (lines.length) name = lines[0].replace(/https?:\/\/\S+/g, '').trim();
    if (/waze/i.test(p.text || '')) name = name.replace(/^.*?(?:drive to|navigate to|on my way to|驾车前往|开车去|导航到|导航至|前往)\s*/i, '');
    if (/\d°\s*\d|^[23456789CFGHJMPQRVWX]{4,8}\+/i.test(name) && ll) name = '';
    // WhatsApp 链接预览：「🔗 Rumah Pangsa Loke Yew Block 52 · 吉隆坡, 吉隆坡 | Google 地图」→ 名字 + 城市
    let area = '';
    name = name.replace(/^[^\p{L}\p{N}]+/u, '');
    { const cut = name.split(/\s*[|｜]\s*/)[0].split(/\s+[·•]\s+/); name = cut[0]; area = (cut[1] || '').split(/[,，]/)[0].trim(); }
    name = name.replace(/[:：]\s*$/, '').replace(/^(?:check out|看看)\s+/i, '').trim();
    for (const s of all) {
      if (!name) { const m = s.match(/\/maps\/place\/([^/@?]+)/); if (m && !/^-?\d+\.\d+,/.test(m[1])) name = m[1].trim(); }
      if (!name) { const m = s.match(/geo:[^?]*\?q=[^()]*\(([^)]+)\)/); if (m) name = m[1].trim(); }
      if (!query && !/share\.google/i.test(s)) { const m = s.match(/[?&](?:q|query|daddr|destination|address|to)=([^&#]+)/); if (m && !/^\s*-?\d+\.\d+\s*,/.test(m[1]) && !/^[A-Za-z0-9_-]{10,}$/.test(m[1].trim()) && !/^(?:place|ll)\./.test(m[1])) query = m[1].replace(/\(.*\)$/, '').trim(); }
    }
    if (!query && !ll) query = name || lines.join(' ');
    if (!ll && approx && !query) ll = approx;                          // 没有地名可查：只好用它
    return { ll, name: name.slice(0, 80), query: query.slice(0, 160), area, approx: ll ? null : approx };
  },
  /* Google 地点页（/maps/place/名字/data=…!1s0x…:0x…，网址里没有坐标）：坐标藏在网页内容里
     1) 预览图的大头针 markers=纬,经   2) 地点编号后面第一个 [null,null,纬,经]
     （不用网页的初始画面中心：那是 Google 按「平板在哪里」给的，不是地点） */
  fromBody(body, all) {
    if (!body) return null;
    const N = '(-?\\d{1,3}\\.\\d{3,})', here = TT.here();
    const okp = (a, b) => this.ok(a, b) && (!here || haversine(here, [a, b]) < 2500e3);   // 太离谱的（另一个国家）不要
    let m = body.match(new RegExp('markers=' + N + '(?:%2C|,)' + N)); if (m && okp(+m[1], +m[2])) return [+m[1], +m[2]];
    const ft = all.map(s => (s.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i) || [])[1]).find(Boolean);
    if (ft) {
      let i = body.indexOf(ft);
      while (i >= 0) {
        m = body.slice(i, i + 30000).match(new RegExp('\\[null,null,' + N + ',' + N + '\\]'));
        if (m && okp(+m[1], +m[2])) return [+m[1], +m[2]];
        i = body.indexOf(ft, i + ft.length);
      }
    }
    return null;
  },
  dirDest(all) {
    for (const s of all) { const ms = [...s.matchAll(/!1d(-?\d{1,3}\.\d+)!2d(-?\d{1,2}\.\d+)/g)]; if (ms.length) { const m = ms[ms.length - 1]; if (this.ok(+m[2], +m[1])) return [+m[2], +m[1]]; } }
    return null;
  },
  /* 没有普通坐标时再试：Waze 短链接 waze.com/ul/h + geohash、Plus Code（6PH57VP3+PR / 7VP3+PR 吉隆坡）、度分秒 3°08'51"N 101°42'45"E */
  special(all) {
    for (const s of all) {
      let m = s.match(/waze\.com\/ul\/h([0-9b-hjkmnp-z]{5,12})/i);
      if (m) { const g = this.geohash(m[1].toLowerCase()); if (g) return g; }
      m = s.match(/(\d{1,2})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]?\s*([NS])[\s,]*(\d{1,3})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]?\s*([EW])/i);
      if (m) { const la = (+m[1] + m[2] / 60 + m[3] / 3600) * (/s/i.test(m[4]) ? -1 : 1), lo = (+m[5] + m[6] / 60 + m[7] / 3600) * (/w/i.test(m[8]) ? -1 : 1); if (this.ok(la, lo)) return [la, lo]; }
      m = s.match(/(?:^|[^A-Z0-9])([23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3})(?![A-Z0-9])/i);
      if (m) { const r = this.olc(m[1].toUpperCase()); if (r && this.ok(r[0], r[1])) return r; }
    }
    return null;
  },
  geohash(h) {
    const B = '0123456789bcdefghjkmnpqrstuvwxyz'; let la = [-90, 90], lo = [-180, 180], even = true;
    for (const ch of h) { const v = B.indexOf(ch); if (v < 0) return null; for (let b = 4; b >= 0; b--) { const r = even ? lo : la, mid = (r[0] + r[1]) / 2; if ((v >> b) & 1) r[0] = mid; else r[1] = mid; even = !even; } }
    return [(la[0] + la[1]) / 2, (lo[0] + lo[1]) / 2];
  },
  olc(code) {
    const A = '23456789CFGHJMPQRVWX', R = [20, 1, 0.05, 0.0025, 0.000125], plus = code.indexOf('+');
    const dec = c => {
      c = c.replace('+', ''); let la = -90, lo = -180, rla = 20, rlo = 20;
      for (let i = 0; i < Math.min(10, c.length); i += 2) { rla = rlo = R[i / 2]; la += A.indexOf(c[i]) * rla; lo += A.indexOf(c[i + 1]) * rlo; }
      for (let i = 10; i < c.length; i++) { const d = A.indexOf(c[i]); rla /= 5; rlo /= 4; la += Math.floor(d / 4) * rla; lo += (d % 4) * rlo; }
      return [la + rla / 2, lo + rlo / 2];
    };
    if (plus === 8) return dec(code);
    if (plus < 2 || plus > 8 || plus % 2) return null;
    // 短码：用现在的位置（没有就用地图中心）补回前面几位，再取最近的那一格
    const f = GPSS.fix, ref = f ? [f.lat, f.lng] : [MapView.view.lat, MapView.view.lng];
    const pad = 8 - plus, res = Math.pow(20, 2 - pad / 2);
    let la = ref[0] + 90, lo = ref[1] + 180, pre = '';
    for (let i = 0; i < pad / 2; i++) { const a = Math.floor(la / R[i]), b = Math.floor(lo / R[i]); pre += A[a] + A[b]; la -= a * R[i]; lo -= b * R[i]; }
    const c = dec(pre + code);
    if (ref[0] + res / 2 < c[0] && c[0] - res >= -90) c[0] -= res; else if (ref[0] - res / 2 > c[0] && c[0] + res <= 90) c[0] += res;
    if (ref[1] + res / 2 < c[1]) c[1] -= res; else if (ref[1] - res / 2 > c[1]) c[1] += res;
    return c;
  },
  /* 「最近一次分享」里记下每一步（截图给我就知道卡在哪） */
  step(t) {
    this._steps = (this._steps || []).concat([new Date().toTimeString().slice(0, 8) + ' ' + t]).slice(-14);
    const x = store.get('lastShare', null); if (x) { x.steps = this._steps; store.set('lastShare', x); }
  },
  async lookup(q, near) {
    if (!q) return null;
    const L = CnName.has(q) && CnName.learned(q);
    if (L && L.ll) { this.step('学过的：「' + q + '」= ' + L.en); return { name: L.en, ll: L.ll, src: '学过的', en: L.en }; }
    const tries = [{ en: q }];
    if (CnName.has(q)) { const c = await CnName.expand(q); c.forEach(x => tries.push(x)); this.step('中文名「' + q + '」→ ' + (c.length ? c.map(x => x.en + '（' + x.src + '）').join('、') : '没有对应的英文名')); }
    for (const t of tries) {
      let hit = await this.lookup1(t.en, near);
      if (!hit && /[,，]/.test(t.en)) hit = await this.lookup1(t.en.split(/[,，]/)[0].trim(), near);   // 「Heryna Homestay, KM20, …」查不到：只用第一段再查
      this.step('按地名「' + t.en + '」查：' + (hit ? hit.src + ' 找到 ' + hit.name : '都没找到'));
      if (hit) { if (t.en !== q) hit.en = hit.name; return hit; }
    }
    return null;
  },
  /* 查到的名字要和要找的对得上（共用的字 / 词够多），不然宁可不用，免得把附近不相干的地方当成目的地 */
  same(q, name) {
    const n = x => String(x || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim();
    const a = n(q.split(/[,，]/)[0]), b = n(name); if (!a || !b) return false;
    const cjk = x => (x.match(/[\u4e00-\u9fff]/g) || []);
    const ca = cjk(a); if (ca.length >= 2) { const cb = new Set(cjk(b)); const hit = ca.filter(c => cb.has(c)).length; return hit >= Math.min(3, Math.ceil(ca.length * 0.5)); }
    const wa = a.split(' ').filter(w => w.length >= 3 && !/^(jalan|lorong|taman|the|and|sdn|bhd|kedai)$/.test(w)), wb = new Set(b.split(' '));
    if (!wa.length) return a.replace(/ /g, '') === b.replace(/ /g, '');
    // 品牌词（去掉 cafe / coffee / restaurant 这类通用词后的第一个词）必须对得上，不然「Boom Town Cafe」会对到「BB Town Cafe」
    const GEN = /^(cafe|coffee|restaurant|restoran|kopitiam|bistro|bar|shop|store|mall|hotel|food|bakery|kitchen|house|resort|homestay|stall|warung)$/;
    const brand = wa.find(w => !GEN.test(w));
    if (brand && !(wb.has(brand) || b.includes(brand))) return false;
    return wa.filter(w => wb.has(w) || b.includes(w)).length >= Math.min(2, wa.length);
  },
  async lookup1(q, near) {
    const hit = await this.lookup0(q, near);
    return hit && this.same(q, hit.name) ? hit : null;
  },
  async lookup0(q, near) {
    const f = GPSS.fix;
    // 设置 → 地图 →「找位置的方法」打勾的才用
    // TomTom 比 Foursquare 准（马来西亚的地址、店名），先问它；每个来源拿前几个，挑最像的那个
    const best = (arr, src) => { const r = rankPlaces(q, (arr || []).filter(x => this.same(q, x.name) || this.same(q, x.sub || '')))[0]; return r ? { name: r.name, ll: r.ll, src } : null; };
    if (TT.on() && CFG.findTt !== false) { try { const h = best(await TT.search(q, { limit: 5, ms: 8000 }), 'TomTom'); if (h) return h; } catch (e) {} }
    if (FSQ.on() && CFG.findFsq !== false) { try { const h = best(await FSQ.search(q), 'Foursquare'); if (h) return h; } catch (e) {} }
    if (CFG.findOsm === false) return null;
    const tries = [
      () => NOMINATIM + '?format=jsonv2&limit=1&accept-language=zh-CN,en&q=' + encodeURIComponent(q) + (f ? '&viewbox=' + [f.lng - 1.5, f.lat + 1.5, f.lng + 1.5, f.lat - 1.5].join(',') : ''),
      () => PHOTON + '?limit=1&q=' + encodeURIComponent(q) + (f ? '&lat=' + f.lat.toFixed(3) + '&lon=' + f.lng.toFixed(3) : '')
    ];
    for (const t of tries) {
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 9000);
        const r = await fetch(t(), { signal: ctl.signal, headers: { Accept: 'application/json' } }); clearTimeout(to);
        const j = await r.json();
        if (Array.isArray(j) && j[0]) return { name: (j[0].name || j[0].display_name || q).split(',')[0], ll: [+j[0].lat, +j[0].lon], src: 'OpenStreetMap' };
        const ft = j && j.features && j.features[0];
        if (ft && ft.geometry) return { name: (ft.properties || {}).name || q, ll: [ft.geometry.coordinates[1], ft.geometry.coordinates[0]], src: 'OpenStreetMap' };
      } catch (e) {}
    }
    return null;
  },
  /* 看起来像地址：马来西亚邮编 + 地名、或「Jalan / Lorong / Taman …,」、或结尾是 Malaysia */
  looksAddr(t) { t = String(t || ''); return /\b\d{5}\s+[A-Za-z]{3,}/.test(t) || /\b(Jalan|Jln|Lorong|Lrg|Persiaran|Lingkaran|Lebuhraya|Taman|Tmn|Bandar)\s+[^,\n]{2,40},\s*\S/i.test(t) || /,\s*(Malaysia|马来西亚)\s*$/i.test(t); },
  looksShared(q) { return /https?:\/\/|geo:/i.test(q) || /^\s*-?\d{1,2}\.\d+\s*,\s*-?\d{1,3}\.\d+\s*$/.test(q) || /\d°\s*\d/.test(q) || /(?:^|\s)[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}(?:\s|$)/i.test(q); },
  receive(p) {
    p = p || {};
    if (!p.webTried && !p.found) { this._steps = this._keep || []; this._keep = null; }
    const r = this.parse(p);
    if (p && (p.urls || []).length) {
      const b = p.body || '', ft = (p.urls || []).map(s => (this.dec(s).match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i) || [])[1]).find(Boolean), fi = ft ? b.indexOf(ft) : -1, ai = b.indexOf('APP_INITIALIZATION_STATE');
      const snip = [fi >= 0 ? '编号后：' + b.slice(fi, fi + 220) : (ft ? '网页里找不到地点编号' : ''), ai >= 0 ? '初始：' + b.slice(ai, ai + 90) : ''].filter(Boolean).join('\n');
      store.set('lastShare', { at: Date.now(), text: String(p.text || '').slice(0, 300), urls: (p.urls || []).slice(0, 8).map(u => String(u).slice(0, 300)), ll: r.ll, name: r.name, query: r.query, body: b.length, snip, steps: (this._steps || []).slice() });
    }
    { const fav = ((p && p.text) || '').match(/[?&]favorite=(home|work)/i); if (!r.ll && fav) { const P = fav[1].toLowerCase() === 'home' ? CFG.home : CFG.work; if (P && P.ll) { r.ll = P.ll; r.name = r.name || (fav[1].toLowerCase() === 'home' ? '住宅' : '公司'); } } }
    // Google 的链接（google.com/maps、share.google、maps.app.goo.gl…）：先让 APK 开个看不见的浏览器把 Google 地图跑完，拿地点本身的坐标（最多 20 秒）；跑不出来才用下面原来的找坐标和按地名查
    const all = (p.urls || []).concat(String(p.text || '').match(/https?:\/\/\S+/g) || []);
    const isG = u => /^https?:\/\/([a-z0-9-]+\.)*(google\.[a-z.]+\/maps|goo\.gl|share\.google|g\.co|goo\.gle|g\.page)/i.test(u);
    const gurl = all.slice().reverse().find(u => /^https:\/\/(www\.)?google\.[a-z.]+\/maps\//.test(u)) || all.find(isG);
    const b = BRIDGE(), zh0 = p.zh || (CnName.has(r.name) ? r.name : CnName.has(r.query) ? r.query : '');
    // 朋友直接打地址（「Lingkaran SV, Sunway Velocity, 55100 Kuala Lumpur」）：拿去 Google 地图搜，同样等它给坐标
    const gq = gurl || (!r.ll && r.query && this.looksAddr(r.query) ? 'https://www.google.com/maps/search/' + encodeURIComponent(r.query) : '');
    // 网址里已经有地点本身的坐标（!3d!4d、/place/纬度,经度、q=纬度,经度）就不用等隐形窗口
    const reliable = all.some(s => { const d = this.dec(s); return /!3d-?\d+\.\d+!4d-?\d+\.\d+/.test(d) || /\/maps\/place\/-?\d+\.\d+,-?\d+\.\d+/.test(d) || /[?&](?:q|query|destination|daddr)=-?\d+\.\d+(?:,|%2C)-?\d+\.\d+/i.test(d) || /[?&](?:daddr|destination)=[^&#]*@-?\d+\.\d+,-?\d+\.\d+/i.test(d); });
    // 搜索页（share.google 跳过去的是 Google 网页搜索，不是地图页）：弹出小浏览器，请你点一下地图 / 路线，
    // APK 拦住那个跳转（不让它去开 Google 地图 app），把地图链接交回来，走原来的流程
    const searchU = all.slice().reverse().find(u => /^https:\/\/(www\.)?google\.[a-z.]+\/search\?/.test(u));
    const gIsMap = !!gurl && /^https:\/\/(www\.)?google\.[a-z.]+\/maps\//.test(gurl);
    if (!p.browsed && !reliable && !gIsMap && CFG.findGweb !== false && b && b.openShareBrowser && (searchU || (gurl && /share\.google/i.test(gurl)))) {
      const id = 'b' + Date.now(), bu = searchU || gurl;
      const hasNm = !!String(p.text || '').replace(/https?:\/\/\S+/g, '').trim();
      let nm = hasNm ? String(p.text || '').replace(/https?:\/\/\S+/g, '').trim() : '';
      if (!nm && searchU) { try { nm = decodeURIComponent((searchU.match(/[?&]q=([^&]+)/) || [])[1] || '').replace(/\+/g, ' ').trim(); } catch (e) { nm = ''; } }
      this.step('小浏览器：打开搜索页，等你点地图或路线');
      toast('请在页面里点地图或「路线」', 3000);
      window.onShareBrowser = (rid, url, seen) => {
        if (rid !== id) return; window.onShareBrowser = null;
        (seen || []).slice(-6).forEach(s => this.step('小浏览器：看到 ' + String(s).slice(0, 140)));
        if (url) {
          this.step('小浏览器：拿到 ' + String(url).slice(0, 140));
          this._keep = (this._steps || []).slice();
          try { b.resolveShared((nm ? nm + '\n' : '') + url); return; } catch (e) { this._keep = null; this.step('小浏览器：交回失败 ' + e.message); }
        } else this.step('小浏览器：没点就关了，改用地名查');
        this.receive(Object.assign({}, p, { text: hasNm ? p.text : (nm ? nm + '\n' + (p.text || '') : p.text), webTried: true, browsed: true, zh: zh0 }));
      };
      try { b.openShareBrowser(id, bu); return; } catch (e) { window.onShareBrowser = null; this.step('小浏览器：打不开 ' + e.message); }
    }
    if (gq && !p.webTried && !reliable) {
      if (CFG.findGweb === false) this.step('Google 网页：设置里没勾，跳过');
      else if (!b || !b.resolveMapsWeb) this.step('Google 网页：要在平板 APK 里才能用');
      else {
        const id = 'm' + Date.now(), t0 = Date.now(), sec = () => Math.round((Date.now() - t0) / 1000);
        this.step('Google 网页：开始跑 ' + gq.slice(0, 80));
        clearInterval(this._gT); toast('正在向 Google 地图确认位置…', 1500);
        this._gT = setInterval(() => toast('正在向 Google 地图确认位置… ' + sec() + ' 秒', 1300), 1000);
        window.onMapsResolved = (rid, url) => {
          if (rid !== id) return; window.onMapsResolved = null; clearInterval(this._gT);
          this.step('Google 网页：' + (url ? sec() + ' 秒拿到坐标' : sec() + ' 秒没拿到坐标，改用地名查'));
          this.receive(Object.assign({}, p, { webTried: true, zh: zh0, urls: url ? (p.urls || []).concat([url]) : p.urls }));
        };
        try { b.resolveMapsWeb(id, gq); return; } catch (e) { clearInterval(this._gT); this.step('Google 网页：打不开 ' + e.message); }
      }
    }
    if (!r.ll && !r.query) { toast('收到的分享里没有找到地点', 2600); return; }
    if (!r.ll) {
      // 链接里没有坐标（Google 短链接常这样）：先在后台按地名查一下，查到就照样在主页显示，查不到才去地图页搜索
      this.lookup(r.query, r.approx).then(hit => {
        if (hit) this.receive({ text: (zh0 || r.name || hit.name) + '\n' + hit.ll[0] + ',' + hit.ll[1], urls: [], found: true, zh: zh0, en: hit.en || (CnName.has(hit.name) ? '' : hit.name) });
        else if (r.area && !this._area) { this._area = 1; this.lookup(r.query + ' ' + r.area).then(h2 => { this._area = 0; if (h2) this.receive({ text: (r.name || h2.name) + '\n' + h2.ll[0] + ',' + h2.ll[1], urls: [] }); else { if (Pages.cur !== 'map') Pages.go('map'); toast('没找到坐标，按地名搜索：' + r.query, 2600); $('q').value = r.query; Nav.search(r.query); } }); }
        else { if (Pages.cur !== 'map') Pages.go('map'); toast('没找到坐标，按地名搜索：' + r.query, 2600); $('q').value = r.query; Nav.search(r.query); }
      });
      return;
    }
    if (Pages.cur !== 'map') Pages.go('map');                                // 收到地点直接去地图页看路线
    if (Nav.state === 'active') Nav.end(true);
    Nav.fromShare = true;
    let name = r.name || r.query || '分享的地点';
    { const zh = p.zh || (CnName.has(name) ? name : ''), en = p.en || (!CnName.has(name) ? name : ''); if (zh && en) { name = CnName.label(zh, en); CnName.learn(zh, en, r.ll); } }   // 「双威伟乐城（Sunway Velocity Mall）」，顺便记住
    this.step('结果：' + name + ' ' + r.ll.map(v => (+v).toFixed(5)).join(','));
    toast('收到地点：' + name, 2400);
    $('results').classList.remove('show');
    if (GPSS.fix) { this.pending = null; setTimeout(() => Nav.preview(name, r.ll), 400); }
    else { this.pending = { name, ll: r.ll }; MapView.setDest(r.ll); setTimeout(() => MapView.fit([r.ll]), 400); toast('收到「' + name + '」，等定位成功后显示路线', 3000); }
  },
  /* 搜索框里贴链接 / 坐标也走这里 */
  fromText(t) {
    const b = BRIDGE();
    if (/https?:\/\//i.test(t) && b && b.resolveShared) { toast('正在解析链接…'); try { b.resolveShared(t); return; } catch (e) {} }
    this.receive({ text: t, urls: [] });
  }
};
/* =====================================================================
   手机分享 → ntfy 转发 → 平板（像特斯拉 App 的「发送到车」）
   · 手机装 ntfy，Google 地图「分享」→ ntfy → 选本机的频道；平板一直连着这个频道，收到就出路线
   · ntfy.sh 是开源的推送转发服务，免费；以后可以换成自己架的 ntfy 服务器（设置里改地址）
   ===================================================================== */
const Relay = {
  es: null, state: 'off', seen: new Set(store.get('relaySeen', [])),
  url() { return (CFG.relayServer || 'https://ntfy.sh').replace(/\/+$/, '') + '/' + encodeURIComponent(CFG.relayTopic) + '/sse'; },
  setState(s) { this.state = s; const el = document.getElementById('relayState'); if (el) el.textContent = { on: '已连接', wait: '连接中…', off: '已关闭', err: '连不上，自动重试中' }[s] || s; },
  connect() {
    this.close();
    if (!CFG.relayOn || !CFG.relayTopic || typeof EventSource === 'undefined') { this.setState('off'); return; }
    this.setState('wait');
    try { this.es = new EventSource(this.url()); } catch (e) { this.setState('err'); return; }
    this.es.onopen = () => this.setState('on');
    this.es.onerror = () => this.setState('err');                       // EventSource 会自己重连
    this.es.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m || m.event !== 'message' || !m.message || this.seen.has(m.id)) return;
      this.seen.add(m.id); store.set('relaySeen', [...this.seen].slice(-30));
      if (m.time && Date.now() / 1000 - m.time > 600) return;            // 超过 10 分钟的旧消息不处理
      const text = (m.title ? m.title + '\n' : '') + m.message;
      toast('手机发来地点', 1800);
      Share.fromText(text);
    };
  },
  close() { if (this.es) { try { this.es.close(); } catch (e) {} this.es = null; } }
};
/* =====================================================================
   WhatsApp / 微信 发来的地点：朋友照平常在 Google 地图 / Waze 按「分享」→ WhatsApp 或微信 → 选你
   · 平板登录同一个 WhatsApp（关联设备）/ 微信，收到消息时本 app 看通知，里面有地图链接、坐标、📍位置 才弹卡片
   · 按「看路线」才出路线；不存、不上传任何聊天内容
   ===================================================================== */
var Chat = {
  APPS: { 'com.whatsapp': 'WhatsApp', 'com.whatsapp.w4b': 'WhatsApp', 'com.tencent.mm': '微信' },
  got(m) {
    if (!m || !m.text || CFG.chatPlaces === false) return;
    if (m.at && Date.now() - m.at > 15 * 60e3) return;
    const app = this.APPS[m.app] || '聊天';
    let who = String(m.from || '').trim(), text = String(m.text).slice(0, 2000);
    if (!who || /^(whatsapp|whatsapp business|微信|wechat)$/i.test(who)) {                 // 汇总通知：发送人在内容前面「Mother: …」
      const g = text.match(/^([^:：\n]{1,40})[:：]\s*([\s\S]+)$/); if (g && !/^https?$/i.test(g[1].trim())) { who = g[1].trim(); text = g[2].trim(); }
    }
    who = who || '朋友';
    if (ChatBox.take(Object.assign({}, m, { from: who, text, place: true }))) return;   // 聊天框开着 / 连续来很多条：放进聊天框
    const isAddr = !/https?:\/\/|geo:/i.test(text) && Share.looksAddr(text);
    const head = '📍 ' + who + (m.group ? '（' + m.group + '）' : '') + ' 在 ' + app + ' 发来' + (isAddr ? '地址' : '地点');
    // 只有「📍 位置」没有链接：WhatsApp / 微信 自己的定位，通知里没有坐标；有店名就用店名搜
    const pin = /^(?:📍|\[位置]|\[Location])/i.test(text) && !/https?:\/\//i.test(text);
    const name = pin ? text.replace(/^(?:📍|\[位置]|\[Location])\s*/i, '').replace(/^(?:位置|Location|Live location|实时位置|共享实时位置|当前位置|Current location)$/i, '').trim() : '';
    const open = { t: '打开 ' + app + ' 看', run: () => openChat(m) };
    try { chime('turn'); } catch (e) {}
    if (pin && !name) { Ask.show(head, app + ' 自己的定位没有给坐标，要在 ' + app + ' 里看。下次请朋友在 Google 地图 / Waze 按「分享」发给你，就能直接导航。', [open, { t: '知道了' }]); return; }
    Ask.show(head, text.length > 160 ? text.slice(0, 160) + '…' : text, [
      { t: pin ? '搜索「' + name.slice(0, 24) + '」' : '看路线', pri: true, auto: 5000, run: () => Share.fromText(pin ? name : text) },
      open, { t: '不用了' }
    ]);
  }
};
/* 打开那个人的对话（通知自带的动作），不行就只打开 WhatsApp / 微信 */
function openChat(m) {
  const b = BRIDGE(); let ok = false;
  try { ok = !!(m && m.id && b && b.chatOpen && b.chatOpen(m.id)); } catch (e) {}
  if (!ok && b && b.openApp) try { b.openApp(m.app); } catch (e) {}
}
window.onChatPlace = j => { try { Chat.got(typeof j === 'string' ? JSON.parse(j) : j); } catch (e) {} };
window.onSharedPlace = p => { try { Share.receive(typeof p === 'string' ? JSON.parse(p) : p); } catch (e) { toast('分享的地点解析失败'); } };
GPS.onFix(() => { if (Share.pending && Nav.state === 'idle') { const s = Share.pending; Share.pending = null; Nav.fromShare = true; Nav.preview(s.name, s.ll); } });

/* ---- 事件 ---- */
/* 检查密钥：照输入框里现在的字，向对方服务问一次，成功、失败和原因都写在输入框下面（没按保存也能查） */
const KeyCheck = {
  has(id) { return !!this.T[id]; },
  why(r, what) {
    if (r.status === 401) return '密钥不对（复制时有没有少一段、多空格？）';
    if (r.status === 403) return '这个密钥没开' + (what || '这项服务') + '，或没有权限';
    if (r.status === 429) return '今天或这个月的次数用完了';
    if (r.status === 400) return '密钥不对或格式错';
    return '出错了（' + r.status + '）';
  },
  async one(name, url, o, what) {
    try { const r = await xfetch(url, Object.assign({ ms: 10000 }, o || {})); return r.ok ? [true, name + '：可以用'] : [false, name + '：' + this.why(r, what || name)]; }
    catch (e) { return [false, name + '：连不上（' + (e && e.message === 'timeout' ? '超时' : '网络不好或被挡住') + '）']; }
  },
  T: {
    tomtomKey: k => Promise.all([
      KeyCheck.one('搜索', 'https://api.tomtom.com/search/2/search/cafe.json?key=' + encodeURIComponent(k) + '&limit=1&countrySet=MY', 0, 'Search（搜索）'),
      KeyCheck.one('路况', 'https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point=3.1390,101.6869&key=' + encodeURIComponent(k), 0, 'Traffic（路况）'),
      KeyCheck.one('路线', 'https://api.tomtom.com/routing/1/calculateRoute/3.1390,101.6869:3.1579,101.7116/json?key=' + encodeURIComponent(k), 0, 'Routing（路线）')]),
    hereKey: k => Promise.all([KeyCheck.one('搜索', 'https://discover.search.hereapi.com/v1/discover?at=3.139,101.6869&limit=1&q=cafe&apiKey=' + encodeURIComponent(k))]),
    fsqKey: k => Promise.all([KeyCheck.one('搜索', 'https://places-api.foursquare.com/places/search?' + new URLSearchParams({ query: 'cafe', ll: '3.139,101.6869', limit: 1 }), { headers: { Authorization: 'Bearer ' + k, 'X-Places-Api-Version': '2025-06-17' } })]),
    googleKey: k => Promise.all([KeyCheck.one('地点搜索（会用掉 1 次）', 'https://places.googleapis.com/v1/places:searchText', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': k, 'X-Goog-FieldMask': 'places.id' }, body: JSON.stringify({ textQuery: 'cafe', maxResultCount: 1, regionCode: 'MY' }) }, 'Places API (New)，或还没绑结算账号')]),
    mapillaryToken: k => Promise.all([KeyCheck.one('街景', 'https://graph.mapillary.com/images?access_token=' + encodeURIComponent(k) + '&fields=id&limit=1&bbox=101.68,3.13,101.69,3.14')]),
    geminiKey: k => Promise.all([KeyCheck.one('Gemini', 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=' + encodeURIComponent(k))]),
    groqKey: k => Promise.all([KeyCheck.one('Groq', 'https://api.groq.com/openai/v1/models', { headers: { Authorization: 'Bearer ' + k } })]),
    ghKey: k => Promise.all([KeyCheck.one('GitHub AI（会用掉 1 次）', 'https://models.github.ai/inference/chat/completions', { method: 'POST', ms: 15000, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + k }, body: JSON.stringify({ model: 'openai/gpt-4.1-mini', messages: [{ role: 'user', content: 'hi' }], max_tokens: 1 }) }, 'Models 权限')]),
    wazeKey: async k => {
      if (!confirm('检查会用掉 1 次免费额度（每月 50 次），继续？')) return [[false, '没有检查']];
      const r = await KeyCheck.one('Waze 事件', (String(CFG.wazeUrl || '').trim() || Waze.URL) + '?bottom_left=3.10,101.65&top_right=3.20,101.75&max_alerts=1', { headers: { 'x-api-key': k, Accept: 'application/json' }, ms: 15000 }, '这个服务，或还没订阅免费方案');
      return [r];
    }
  },
  async run(id, root) {
    const inp = root.querySelector('[data-in="' + id + '"]'), out = $('kres-' + id), btn = root.querySelector('[data-kchk="' + id + '"]');
    const k = String(inp && inp.value || '').trim();
    out.style.display = '';
    if (!k) { out.innerHTML = '❌ 这一栏还没填'; return; }
    if (/\s/.test(k) || /[\u4e00-\u9fff]/.test(k)) { out.innerHTML = '❌ 密钥里有空格或中文，应该是一长串字母数字，请重新复制'; return; }
    out.textContent = '检查中…'; if (btn) btn.disabled = true;
    try {
      const rs = await this.T[id](k);
      out.innerHTML = rs.map(r => (r[0] ? '✅ ' : '❌ ') + esc(r[1])).join('<br>') + (rs.every(r => r[0]) ? '<br>密钥没问题。记得按保存。' : '');
    } catch (e) { out.innerHTML = '❌ 检查没成功：' + esc(e && e.message || e); }
    if (btn) btn.disabled = false;
  }
};
function doSearch() { const v = $('q').value; if (Share.looksShared(v)) Share.fromText(v); else Nav.search(v); }
$('qGo').addEventListener('click', doSearch);
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(Nav._sugT); doSearch(); } });
$('q').addEventListener('input', () => {
  clearTimeout(Nav._sugT);
  const v = $('q').value.trim();
  if (!v) { if (Nav._sugCtl) Nav._sugCtl.abort(); Places.showPanel(); return; }
  if (Share.looksShared(v)) return;
  { const mine = Places.mine(v); if (mine.length) Nav.showResults(mine, v.length >= 2); }   // 常去 / 收藏的先出来，不用等网络
  if (v.length < 2) return;
  Nav._sugT = setTimeout(() => Nav.suggest(v), 300);                                  // 停手 0.3 秒再查，不是每个字都发请求
});
$('qClr').addEventListener('click', () => { $('q').value = ''; clearTimeout(Nav._sugT); Places.showPanel(); $('q').focus(); });
$('results').addEventListener('click', e => {
  if (e.target.closest('[data-here]')) { e.stopPropagation(); if (Nav._hereRun && HERE.can()) Nav._hereRun(); return; }
  const hx = e.target.closest('[data-hx],[data-hn]');
  if (hx) {                                                        // ✕：这个地方已经没了
    e.stopPropagation();
    const near = hx.dataset.hn != null, p = near ? Nearby.list[+hx.dataset.hn] : (Nav.lastResults || [])[+hx.dataset.hx]; if (!p) return;
    const srcs = ((p.info && p.info.srcs) || [p.info && p.info.src]).filter(Boolean).map(x => SRC_LBL[x] || x).join('、');
    Ask.show('「' + p.name + '」已经没了？', '以后' + (srcs ? '从 ' + srcs + ' ' : '') + '查到的这一笔不再显示（其它来源不受影响）。设置 → 地图导航 可以还原。', [
      { t: '不再显示', pri: true, run: () => { Hidden.hide(p); hx.closest('.it').remove(); if (near) Nearby.list = Nearby.list.filter(x => x !== p); toast('已隐藏「' + p.name + '」', 2000); } },
      { t: '取消' }]);
    return;
  }
  const ni = e.target.closest('[data-ni]'); if (ni) { if (+ni.dataset.ni >= 0) Nearby.pick(+ni.dataset.ni); return; }
  if (Places.onClick(e)) return;
  const it = e.target.closest('.it'); if (it) Nav.pick(+it.dataset.i);
});
$('q').addEventListener('focus', () => { if (!$('q').value.trim()) Places.showPanel(); });

/* =====================================================================
   搜索框没打字时的列表（像 Google 地图）：住宅 / 公司、收藏、最近
   · 最近：出过路线的地点（搜索、分享、收藏都算），最新在前，最多 20 个
   · 收藏：路线预览卡上点 ☆ 收藏 / 取消
   ===================================================================== */
/* =====================================================================
   附近：点分类按钮 → 用 OpenStreetMap 的 Overpass 服务找附近 3 公里（太少就 8 公里）
   → 地图上插图钉 + 列表按距离排；点一个就出路线预览。再点同一个按钮 = 清掉
   ===================================================================== */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const CATS = [
  { k: 'fuel', n: '油站', tt: '7311', en: 'petrol station', q: 'nwr["amenity"="fuel"]', ico: '<path d="M4 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15M3 20h12M6 8h6M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3"/>' },
  { k: 'parking', n: '停车场', tt: '7369,7313', en: 'parking', q: 'nwr["amenity"="parking"]', ico: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3"/>' },
  { k: 'food', n: '餐厅', tt: '7315', en: 'restaurant', q: 'nwr["amenity"~"^(restaurant|fast_food|food_court)$"]', ico: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2-3 5s1 4 3 4v9"/>' },
  { k: 'cafe', n: '咖啡', tt: '9376', en: 'cafe', q: 'nwr["amenity"="cafe"]', ico: '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3v3M12 3v3"/>' },
  { k: 'hotel', n: '酒店', tt: '7314', en: 'hotel', q: 'nwr["tourism"~"^(hotel|motel|guest_house|hostel)$"]', ico: '<path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11" r="2"/>' },
  { k: 'shop', n: '超市', tt: '7332', en: 'supermarket', q: 'nwr["shop"~"^(supermarket|convenience)$"]', ico: '<path d="M3 4h2l2.4 11h11l2-8H6.2"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>' },
  { k: 'atm', n: 'ATM', tt: '7397', en: 'atm', q: 'nwr["amenity"="atm"];nwr["amenity"="bank"]["atm"="yes"]', ico: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M7 15h3"/>' }
];
const Nearby = {
  cat: null, list: [], ctl: null,
  render() { $('cats').innerHTML = CATS.map(c => '<button class="cat glass' + (this.cat === c.k ? ' on' : '') + '" data-cat="' + c.k + '">' + EventIcons.or(c.k, c.ico) + c.n + '</button>').join(''); },
  clear() { this.cat = null; this.list = []; if (this.ctl) this.ctl.abort(); MapView.setPois(null); this.render(); if ($('results').querySelector('[data-ni]')) $('results').classList.remove('show'); },
  async query(c, center, r) {
    const parts = c.q.split(';').map(x => x + '(around:' + r + ',' + center[0].toFixed(5) + ',' + center[1].toFixed(5) + ');').join('');
    const body = 'data=' + encodeURIComponent('[out:json][timeout:15];(' + parts + ');out center 80;');
    let last;
    const outer = this.ctl;
    for (const url of OVERPASS) {
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000), stop = () => ctl.abort();
      outer.signal.addEventListener('abort', stop);
      try {
        const res = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return (await res.json()).elements || [];
      } catch (e) { last = e; if (outer.signal.aborted) throw e; }      // 这台超时 / 忙：换下一台（以前超时就整个放弃）
      finally { clearTimeout(to); outer.signal.removeEventListener('abort', stop); }
    }
    throw last;
  },
  async open(k) {
    if (this.cat === k) { this.clear(); return; }
    const c = CATS.find(x => x.k === k); if (!c) return;
    if (this.ctl) this.ctl.abort(); const ctl = this.ctl = new AbortController();
    this.cat = k; this.render();
    const f = GPSS.fix, center = f ? [f.lat, f.lng] : [MapView.view.lat, MapView.view.lng];
    const box = $('results'); box.classList.add('show'); box.innerHTML = '<div class="msg ld" data-ni="-1">正在找附近的' + c.n + '…</div>';
    // TomTom 和 OpenStreetMap 同时查：谁先回来先显示，另一边到了再合并（TomTom 快，OpenStreetMap 全 —— 第一版只用 OpenStreetMap 时油站很全）
    const fromTT = async () => {
      if (!TT.on() || !c.tt) return [];
      let r = await TT.nearby(c.tt, center, 3000, 50, ctl.signal);
      if (r.length < 4) r = await TT.nearby(c.tt, center, 8000, 50, ctl.signal);
      return r.map(x => ({ name: x.name, sub: [x.info.brand && x.info.brand !== x.name ? x.info.brand : '', x.sub].filter(Boolean).join(' · '), ll: x.ll, info: x.info }));
    };
    const fromOSM = async () => {
      let els = await this.query(c, center, 3000);
      if (els.length < 4) els = await this.query(c, center, 8000);
      return els.map(e => {
        const t = e.tags || {}, ll = [e.lat != null ? e.lat : e.center && e.center.lat, e.lon != null ? e.lon : e.center && e.center.lon];
        const name = t['name:zh'] || t.name || t.brand || c.n;
        return { name, sub: [t.brand && t.brand !== name ? t.brand : '', t['addr:street'], t['addr:city']].filter(Boolean).join(' · '), ll,
          info: { src: 'osm', brand: t.brand || '', phone: t.phone || '', hoursText: t.opening_hours || '' } };
      }).filter(x => isFinite(x.ll[0]) && isFinite(x.ll[1]));
    };
    // 五个来源一起找（填了密钥的才找）：Google、TomTom、HERE、Foursquare、OpenStreetMap，重复的合并
    const extra = { g: GG.on() && GG.can() ? () => GG.nearby(k, center, 5000, ctl.signal) : null, h: HERE.on() && !TT.on() ? () => HERE.nearby(k, center, 5000, ctl.signal) : null, f: FSQ.on() ? () => FSQ.nearby(k, center, 5000, ctl.signal) : null };
    const parts = { tt: null, osm: null }; Object.keys(extra).forEach(x => { if (extra[x]) parts[x] = null; }); let fitted = false;
    const show = () => {
      if (this.cat !== k || ctl.signal.aborted) return;
      const pending = Object.keys(parts).some(x => !x.endsWith('Err') && parts[x] === null);
      this.list = mergePlaces([parts.g || [], parts.tt || [], parts.h || [], parts.f || [], parts.osm || []], center, true).slice(0, 40);
      if (!this.list.length) {
        if (!pending) {
          box.innerHTML = '<div class="msg" data-ni="-1">' + (parts.ttErr && parts.osmErr ? '找不到：' + (navigator.onLine === false ? '没有网络' : '服务器忙，稍后再试') : '附近 8 公里内没找到' + c.n) + '</div>';
          MapView.setPois(null);
        }
        return;
      }
      box.innerHTML = this.list.map((x, i) => '<div class="it" data-ni="' + i + '"><b><button class="hidex" data-hn="' + i + '" aria-label="已经没了">✕</button><span class="dist">' + fmtDist(x.d) + '</span>' + srcTags(x) + esc(x.name) + '</b>' + (x.sub ? '<span>' + esc(x.sub) + '</span>' : '') + '</div>').join('')
        + (pending ? '<div class="msg ld" data-ni="-1">还在找更多…</div>' : '');
      MapView.setPois(this.list.map(x => ({ ll: x.ll, label: x.name, evi: c.k })), c.ico, i => this.pick(i));
      if (!fitted) { fitted = true; MapView.fit(this.list.slice(0, 12).map(x => x.ll).concat([center]), 90); }
    };
    const run = (key, fn) => fn().then(r => { parts[key] = r; }, e => { parts[key] = []; parts[key + 'Err'] = e; }).then(show);
    await Promise.all([run('tt', fromTT), run('osm', fromOSM)].concat(Object.keys(extra).filter(x => extra[x]).map(x => run(x, extra[x]))));
  },
  pick(i) { const x = this.list[i]; if (!x) return; $('results').classList.remove('show'); Nav.preview(x.name, x.ll, x.sub, x.info); }
};
$('cats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) Nearby.open(b.dataset.cat); });

/* 语音说地方：先停在路线预览给你看，「开始导航」按钮里倒数 7 秒（进度条跟着走）；
   点开始 = 马上走；点取消 / 说「取消」= 不去；碰了预览上别的东西 = 停止倒数，等你自己按 */
const GoCount = {
  n: 0, t: null, wait: null,
  busy() { return !!(this.t || this.wait); },
  btns() { return [$('rpGo'), $('pvGo')]; },
  arm(sec) {
    this.stop(); let k = 0;
    this.wait = setInterval(() => {
      if (++k > 60 || Nav.state !== 'preview') { this.stop(); return; }          // 18 秒还没规划好：不倒数了，等你按
      if (!$('rpGo').classList.contains('dis')) { clearInterval(this.wait); this.wait = null; this.run(sec || 7); }
    }, 300);
  },
  run(sec) {
    this.n = sec;
    this.btns().forEach(b => { b.classList.remove('cd'); void b.offsetWidth; b.style.setProperty('--cd', sec + 's'); b.classList.add('cd'); });
    this.paint();
    this.t = setInterval(() => {
      if (Nav.state !== 'preview') { this.stop(); return; }
      if (--this.n <= 0) { this.stop(); Nav.start(); return; }
      this.paint();
    }, 1000);
  },
  paint() { this.btns().forEach(b => { b.textContent = '开始导航 ' + this.n; }); },
  stop() {
    const was = !!this.t; clearInterval(this.wait); clearInterval(this.t); this.wait = this.t = null;
    if (was) this.btns().forEach(b => { b.classList.remove('cd'); b.textContent = '开始导航'; });
  }
};
document.addEventListener('pointerdown', e => {
  if (!GoCount.busy() || e.target.closest('#rpGo,#pvGo,#rpCancel,#pvCancel,#micBtn')) return;
  if (e.target.closest('#rp,#prevCard,#pg-map,#homeMapSlot,#peekTap,#results,#q')) GoCount.stop();     // 你在看 / 改：不替你出发
}, true);

const Places = {
  recent: store.get('recent', []), favs: store.get('favs', []),
  same(a, b) { return a && b && Math.abs(a.ll[0] - b.ll[0]) < 1e-4 && Math.abs(a.ll[1] - b.ll[1]) < 1e-4; },
  addRecent(p, info) {
    if (!p || !p.ll || !isFinite(p.ll[0])) return;
    this.recent = [{ name: p.name, sub: p.sub || '', ll: [+(+p.ll[0]).toFixed(6), +(+p.ll[1]).toFixed(6)] }].concat(this.recent.filter(x => !this.same(x, p))).slice(0, 20);
    store.set('recent', this.recent);
    this.bump(p, 1, !!(info && (info.src === 'here' || (info.srcs || []).includes('here'))));   // 用 HERE 找到的：永远记住
  },
  /* 常去的地方：搜过 / 导航 +1，真的开到 +2；越常去、越近期去的分数越高（60 天减半） */
  freq: (() => { const f = store.get('placeFreq', null); if (f) return f; const now = Date.now(); return store.get('recent', []).map((p, i) => ({ name: p.name, sub: p.sub || '', ll: p.ll, n: 1, t: now - i * 864e5 })); })(),
  near(a, b) { return !!(a && b && a.ll && b.ll && isFinite(a.ll[0]) && isFinite(b.ll[0]) && haversine(a.ll, b.ll) < 120); },
  w(x) { return x.keep ? x.n + 1 : x.n * Math.pow(0.5, (Date.now() - x.t) / (60 * 864e5)); },   // 永远记住的不随时间变淡
  /* 排序后只留 150 个；「永远记住」的（HERE 找到的）不占这 150 个，最多另外 300 个 */
  trim() {
    this.freq.sort((a, b) => this.w(b) - this.w(a));
    const keep = this.freq.filter(x => x.keep).slice(0, 300), rest = this.freq.filter(x => !x.keep).slice(0, 150);
    this.freq = keep.concat(rest).sort((a, b) => this.w(b) - this.w(a));
  },
  /* 学起来：你打这几个字、选了这个地方 → 记住「这几个字 = 这个地方」，下次打同样的字它直接出现（最多记 6 种打法） */
  learn(p, q) {
    if (!p || !p.ll || !isFinite(p.ll[0])) return;
    const nq = this.norm(q); if (nq.length < 2) return;
    const x = this.freq.find(y => this.near(y, p)); if (!x) return;
    x.al = (x.al || []).filter(a => a !== nq); x.al.unshift(nq); x.al.length = Math.min(x.al.length, 6);
    store.set('placeFreq', this.freq);
  },
  bump(p, k, keep) {
    if (!p || !p.ll || !isFinite(p.ll[0])) return;
    let x = this.freq.find(y => this.near(y, p));
    if (!x) { x = { name: p.name, sub: p.sub || '', ll: [+(+p.ll[0]).toFixed(6), +(+p.ll[1]).toFixed(6)], n: 0, t: 0 }; this.freq.push(x); }
    else if (p.name) { x.name = p.name; if (p.sub) x.sub = p.sub; }
    x.n = Math.min(500, x.n + k); x.t = Date.now(); if (keep) x.keep = 1;
    this.trim();
    store.set('placeFreq', this.freq);
  },
  forget(p) {
    this.freq = this.freq.filter(x => !this.near(x, p)); store.set('placeFreq', this.freq);
    if (p && p.ll) { const g = store.get('freqGone', []); g.push({ la: +p.ll[0], ln: +p.ll[1], t: Date.now() }); store.set('freqGone', g.slice(-100)); if (window.Phone && Phone.sync) Phone.sync(); }   // 记下来，同步时手机也删
  },
  norm(x) { return (window.CnName ? CnName.t2s(String(x || '')) : String(x || '')).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim(); },
  /* 打字时：名字 / 地址对得上的收藏和常去地点（本机就有，不用等网络），最多 4 个 */
  mine(q) {
    const nq = this.norm(q); if (!nq) return [];
    const ws = nq.split(' ').filter(Boolean);
    const hit = p => { const n = this.norm(p.name) + ' ' + this.norm(p.sub) + ' ' + (p.al || []).join(' '); return ws.every(w => n.includes(w)); };
    const out = [];
    this.favs.filter(hit).forEach(p => out.push({ name: p.name, sub: p.sub || '', ll: p.ll, info: { src: 'fav' }, _w: 1e6 }));
    this.freq.filter(hit).forEach(p => { if (!out.some(o => this.near(o, p))) out.push({ name: p.name, sub: p.sub || '', ll: p.ll, info: { src: 'mine' }, _w: this.w(p) }); });
    return out.sort((a, b) => b._w - a._w).slice(0, 4);
  },
  /* 网上的结果：常去的放最前面，同一个地方不重复 */
  withMine(q, list) {
    const mine = this.mine(q);
    return mine.concat((list || []).filter(p => !p.ll || !mine.some(m => this.near(m, p))));
  },
  /* 排序加分：去过的地方（120 米内）按次数加分 */
  bonus(p) { if (!p || !p.ll || !this.freq.length) return 0; const x = this.freq.find(y => this.near(y, p)); return x ? Math.min(1.5, 0.4 + 0.3 * Math.log2(1 + this.w(x))) : 0; },
  isFav(p) { return this.favs.some(x => this.same(x, p)); },
  /* 车机上删掉的收藏：记下它在云端的编号，同步时手机那边也删掉 */
  favGone(p) { if (p && p.rid) { const d = store.get('favDel', []); d.push(p.rid); store.set('favDel', d); } },
  toggleFav(p) {
    if (!p) return;
    if (this.isFav(p)) { this.favs.filter(x => this.same(x, p)).forEach(x => this.favGone(x)); this.favs = this.favs.filter(x => !this.same(x, p)); toast('已取消收藏'); }
    else { this.favs.unshift({ name: p.name, sub: p.sub || '', ll: p.ll }); toast('已收藏 ' + p.name); }
    store.set('favs', this.favs); this.renderFav(); if (window.Phone && Phone.sync) Phone.sync();
  },
  renderFav() { const on = !!(Nav.dest && this.isFav(Nav.dest)); $('rpFav').classList.toggle('on', on); },
  row(p, key, icon) {
    return '<div class="pit" data-pk="' + key + '"><span class="pic">' + icon + '</span><div class="m"><b>' + esc(p.name) + '</b>' + (p.sub ? '<span>' + esc(p.sub) + '</span>' : '') + '</div><button class="pdel" data-pdel="' + key + '" aria-label="删除">✕</button></div>';
  },
  showPanel() {
    const box = $('results'), clock = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>', star = '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9z"/></svg>';
    const q = k => { const p = CFG[k]; return '<button class="qp-b" data-qp="' + k + '"><svg viewBox="0 0 24 24">' + ICONS[k] + '</svg><span><b>' + PLACE_NAME[k] + '</b><small>' + esc(p ? (p.addr || '已设置') : '点此设置') + '</small></span></button>'; };
    let h = '<div class="qp">' + q('home') + q('work') + '</div>';
    if (this.favs.length) h += '<div class="psec">收藏</div>' + this.favs.map((p, i) => this.row(p, 'f' + i, star)).join('');
    h += '<div class="psec">最近' + (this.recent.length ? '<button class="pclr" data-pclr="1">清除</button>' : '') + '</div>';
    h += this.recent.length ? this.recent.map((p, i) => this.row(p, 'r' + i, clock)).join('') : '<div class="msg">还没有记录。搜索过、导航过的地点会出现在这里</div>';
    box.innerHTML = h; box.classList.add('show');
  },
  /* 列表里的点击：返回 true 表示已处理 */
  onClick(e) {
    const del = e.target.closest('[data-pdel]');
    if (del) { const k = del.dataset.pdel, i = +k.slice(1); if (k[0] === 'f') { this.favGone(this.favs[i]); this.favs.splice(i, 1); store.set('favs', this.favs); if (window.Phone && Phone.sync) Phone.sync(); } else { const r = this.recent.splice(i, 1)[0]; store.set('recent', this.recent); if (r) this.forget(r); } this.showPanel(); return true; }
    if (e.target.closest('[data-pclr]')) { this.recent = []; store.set('recent', []); this.freq = []; store.set('placeFreq', []); store.set('freqClr', Date.now()); if (window.Phone && Phone.sync) Phone.sync(); this.showPanel(); return true; }
    const qp = e.target.closest('[data-qp]');
    if (qp) { const k = qp.dataset.qp; $('results').classList.remove('show'); $('q').blur(); if (PlacePick.kind || !CFG[k]) PlacePick.start(k); else goPlace(k); return true; }
    const it = e.target.closest('[data-pk]');
    if (it) {
      const k = it.dataset.pk, p = (k[0] === 'f' ? this.favs : this.recent)[+k.slice(1)]; if (!p) return true;
      $('results').classList.remove('show'); $('q').blur();
      if (PlacePick.kind) PlacePick.jump(p.name, p.ll); else Nav.preview(p.name, p.ll, p.sub);
      return true;
    }
    return false;
  }
};
$('rpFav').addEventListener('click', () => Places.toggleFav(Nav.dest));
$('rpGo').addEventListener('click', () => Nav.start());
$('rpFrom').addEventListener('click', () => Nav.pickFrom());

/* ---------- 主页「偷看」小地图 + 目的地卡 ---------- */
var Peek = {
  on: false,
  update() {
    // 地图收起时，左上角永远有一块渐变淡出的小地图（以前只有路线预览时才有）
    const want = Pages.cur === 'home' && $('pg-home').classList.contains('mapoff') && !document.body.classList.contains('embedded');
    const mode = want ? Nav.state : null;
    if (want === this.on && mode === this.mode) return;
    const was = this.on; this.on = want; this.mode = mode;
    $('pg-home').classList.toggle('peek', want);
    clearTimeout(this.t); this.t = setTimeout(() => {
      if (!MapView) return;
      MapView.resize();
      if (!this.on) { if (was && MapView.setInset) MapView.setInset(null); return; }
      if (Nav.state === 'preview') { if (MapView.setInset) MapView.setInset(null); this.fit(); }
      else this.follow();
    }, 80);
  },
  follow() {                                              // 没导航 / 导航中：车放在清楚的左上那块，跟着车走
    const r = $('homeMapSlot').getBoundingClientRect();
    if (MapView.setInset) MapView.setInset({ right: Math.round(r.width * 0.42), bottom: Math.round(r.height * 0.42) });
    MapView.follow(true);
  },
  fit() { RouteCam.fit(); },                              // 镜头怎么放：route-preview.js
  expand() {                                              // 点小地图 / 目的地卡：地图展开到 70%，路线放大显示
    if (Pages.cur !== 'home') return;
    Split.set(Split.MAX);
    if (Nav.state !== 'preview') return;                  // 没在预览：展开后照常跟着车
    setTimeout(() => RouteCam.fit(), 420);
  }
};
$('peekTap').addEventListener('click', () => Peek.expand());
/* 点地图上的店名：没导航 = 出地点卡（照片、营业时间）+ 去这里；导航中 = 问要不要加进行程 */
if (MapView && MapView.onPoiTap) MapView.onPoiTap(p => {
  if (PlacePick.kind) return;
  const x = { name: p.name, ll: p.ll, sub: '' };
  if (Nav.state === 'active') StopAsk.ask(x); else Nav.preview(x.name, x.ll, '', null);
});
$('prevCard').addEventListener('click', e => { if (!e.target.closest('button')) Peek.expand(); });
$('pvGo').addEventListener('click', e => { e.stopPropagation(); $('rpGo').click(); });
$('pvCancel').addEventListener('click', e => { e.stopPropagation(); Nav.end(true); });
// 目的地卡的路线信息和地图上的路线卡同步（同一份文字）
new MutationObserver(() => { $('pvSum').textContent = $('rpSum').textContent; $('pvGo').classList.toggle('dis', $('rpGo').classList.contains('dis')); })
  .observe($('rp'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
$('rpOpts').addEventListener('click', e => {
  const b = e.target.closest('[data-ro]'); if (!b) return;
  if (b.dataset.ro === 'avoid') { CFG.avoidToll = !CFG.avoidToll; saveCfg(); toast(CFG.avoidToll ? '避开收费站' : '不避开收费站'); Nav.plan(false); return; }
  Nav.choose(+b.dataset.ro); RouteCam.fit();
});
$('rpAvoid').addEventListener('click', () => { CFG.avoidToll = !CFG.avoidToll; saveCfg(); toast(CFG.avoidToll ? '避开收费站' : '不避开收费站'); Nav.plan(false); });
function externalNav(app) {
  if (!Nav.dest) return;
  const ll = Nav.dest.ll, b = BRIDGE();
  if (b && b.navigateExternal) {
    let ok = false; try { ok = b.navigateExternal(app, ll[0], ll[1]); } catch (e) {}
    if (!ok) toast((app === 'waze' ? 'Waze' : 'Google 地图') + ' 没有安装或打不开');
  } else window.open(app === 'waze' ? 'https://waze.com/ul?ll=' + ll[0] + ',' + ll[1] + '&navigate=yes' : 'https://www.google.com/maps/dir/?api=1&destination=' + ll[0] + ',' + ll[1] + '&travelmode=driving', '_blank');
}
$('rpWaze').addEventListener('click', () => externalNav('waze'));
$('rpGmap').addEventListener('click', () => externalNav('google'));
$('rpCancel').addEventListener('click', () => Nav.end(true));
$('navEnd').addEventListener('click', () => Nav.end());
$('tcEnd').addEventListener('click', e => { e.stopPropagation(); Nav.end(); });
$('tripCard').addEventListener('click', e => { if (!e.target.closest('button')) Split.set(Split.MAX); });   // 点行程卡 = 展开地图回到导航画面

/* 导航菜单：行程卡和地图到达卡的「⋯」共用。各功能用 NavMenu.add() 往里加项目 */
var NavMenu = {
  items: [],
  add(fn) { this.items.push(fn); },            // fn() 返回 null（不显示）或 { label, sub, run, sep }
  open(btn) {
    const m = $('navMenu'), all = this.items.map(f => { try { return f(); } catch (e) { return null; } }).filter(Boolean);
    const list = all.filter(it => !it.demo).concat(CFG.demo ? all.filter(it => it.demo) : []);    // 演示功能只在演示模式才有
    const b = (it, i) => '<button data-i="' + i + '" class="nm-b' + (it.danger ? ' danger' : '') + '">'
      + '<i class="nm-i"><svg class="ico" viewBox="0 0 24 24" data-ico="' + (it.ico || 'more') + '"></svg></i>'
      + '<span class="nm-t"><b>' + esc(it.label) + '</b>' + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</span></button>';
    const firstDemo = list.findIndex(it => it.demo);
    m.innerHTML = list.map((it, i) => (i === firstDemo ? '<div class="nm-sep"><span>演示模式</span></div>' : '') + b(it, i)).join('');
    fillIcons(m);
    m._list = list; m.classList.add('show');
    const r = btn.getBoundingClientRect(), mr = m.getBoundingClientRect();
    const x = Math.max(8, Math.min(innerWidth - mr.width - 8, r.right - mr.width)), y = r.top - mr.height - 8 > 8 ? r.top - mr.height - 8 : Math.min(innerHeight - mr.height - 8, r.bottom + 8);
    m.style.left = x + 'px'; m.style.top = y + 'px';
  },
  close() { $('navMenu').classList.remove('show'); }
};
$('navMenu').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const it = $('navMenu')._list[+b.dataset.i]; NavMenu.close(); if (it && it.run) it.run(); });
document.addEventListener('pointerdown', e => { if ($('navMenu').classList.contains('show') && !e.target.closest('#navMenu,#navMore,#tcMore')) NavMenu.close(); }, true);
$('navMore').addEventListener('click', e => { e.stopPropagation(); $('navMenu').classList.contains('show') ? NavMenu.close() : NavMenu.open(e.currentTarget); });
$('tcMore').addEventListener('click', e => { e.stopPropagation(); $('navMenu').classList.contains('show') ? NavMenu.close() : NavMenu.open(e.currentTarget); });
NavMenu.add(() => ({ label: '全程路线', ico: 'trip', run() {
  if (!Nav.pts) return;
  if (Pages.cur === 'home' && Split.get() < 0.3) Split.set(Split.MAX);
  setTimeout(() => { MapView.follow(false); MapView.fit(Nav.pts, 90); }, 380);              // 5 秒没动手会自动回到跟随
} }));
NavMenu.add(() => Nav.pts ? { label: '转弯列表', ico: 'list', run() { NavSheet.steps(); } } : null);
NavMenu.add(() => Nav.state === 'active' ? { label: '分享到达时间', ico: 'share', sub: CFG.shareTo ? '发给 ' + CFG.shareTo : 'WhatsApp 小窗，选人后按发送', run() { NavPlus.share(); } } : null);
NavMenu.add(() => Nav.pts ? { label: '途中加一站', ico: 'plus', sub: Nav.via ? '已加：' + Nav.via.name : '油站、餐厅…', run() { NavSheet.stop(); } } : null);
NavMenu.add(() => Nav.via ? { label: '取消途经点', ico: 'x', danger: true, sub: Nav.via.name, run() { Nav.via = null; Nav.paintStops(); toast('已取消途经点'); Nav.reroute(true); } } : null);
NavMenu.add(() => Nav.next ? { label: '取消下一站', ico: 'x', danger: true, sub: '到达后再去 ' + Nav.next.name, run() { Nav.next = null; Nav.paintStops(); toast('已取消下一站'); } } : null);
NavMenu.add(() => Nav.dest ? { label: '目的地附近停车场', ico: 'park', run() { Park.near(Nav.dest.ll, false); } } : null);
NavMenu.add(() => GPS.driving() ? { demo: true, ico: 'gauge', label: '模拟速度', sub: GPS.mult() + '×', run() { const m = GPS.driveMult(); toast('模拟速度 ' + m + '×'); } } : null);
NavMenu.add(() => GPS.driving() ? { demo: true, ico: 'warn', label: '模拟开错路', sub: '测试重新规划', run() { GPS.wrongTurn(); } } : null);