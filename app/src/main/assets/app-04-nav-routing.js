/* app.js 拆出来的第 4 / 14 份。几份按编号顺序一个接一个加载，顺序不能换（后面的会用到前面定义的东西）。*/
/* =====================================================================
   导航：Nominatim 搜索 → OSRM 路线 → 逐向指引
   · Nominatim 规则：每秒最多 1 次请求，不做边打边搜，必须带识别来源（APK 里用自带 User-Agent）
   · OSRM 公共演示服务器仅适合个人轻量使用；以后量大或想稳定，换成自己的 OSRM / Valhalla
   ===================================================================== */
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
/* =====================================================================
   TomTom 搜索（有密钥才用）：商业数据，马来西亚的店、新地址、乡下地方比 OpenStreetMap 全，还能容忍错字
   · search：搜索 / 边打边搜   · nearby：附近分类（油站…）   · alongRoute：沿路线找
   · details / photo：地点详情（营业时间、评分、照片）
   ===================================================================== */
const TT = {
  B: 'https://api.tomtom.com/search/2/',
  on() { return !!CFG.tomtomKey && !(window.TTUse && !TTUse.apiOk()); },   // 今天的次数快用完（见 tt-usage.js）就当成没有 TomTom，自动用免费的
  k() { return 'key=' + encodeURIComponent(CFG.tomtomKey); },
  here() { const f = GPSS.fix || (MapView.state.me && { lat: MapView.state.me[0], lng: MapView.state.me[1] }); return f ? [f.lat, f.lng] : null; },
  async get(url, ms, opt) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms || 9000);
    if (opt && opt.signal) opt.signal.addEventListener('abort', () => ctl.abort());
    try { const r = await fetch(url, Object.assign({}, opt || {}, { signal: ctl.signal })); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    finally { clearTimeout(to); }
  },
  place(r) {
    const poi = r.poi || {}, a = r.address || {}, pos = r.position || {};
    const street = [a.streetNumber, a.streetName].filter(Boolean).join(' ');
    const name = poi.name || street || a.municipalitySubdivision || a.municipality || a.freeformAddress || '';
    const det = r.dataSources && r.dataSources.poiDetails && r.dataSources.poiDetails[0];
    return { name, sub: a.freeformAddress && a.freeformAddress !== name ? a.freeformAddress : [a.municipality, a.countrySubdivision].filter(Boolean).join(', '),
      ll: [+pos.lat, +pos.lon], info: { src: 'tomtom', phone: poi.phone || '', url: poi.url || '', hours: poi.openingHours || null, detailId: det ? det.id : '',
        brand: poi.brands && poi.brands[0] ? poi.brands[0].name : '', detour: r.detourTime } };
  },
  bias(ll) { ll = ll || this.here(); return ll ? '&lat=' + ll[0].toFixed(5) + '&lon=' + ll[1].toFixed(5) : ''; },
  async search(q, o) {
    o = o || {};
    const j = await this.get(this.B + 'search/' + encodeURIComponent(q) + '.json?' + this.k() + '&limit=' + (o.limit || 8) + '&countrySet=' + searchCC().join(',').toUpperCase() + '&language=en-GB&openingHours=nextSevenDays'
      + (o.typeahead ? '&typeahead=true' : '') + this.bias(o.ll) + (o.radius ? '&radius=' + o.radius : ''), o.ms || 9000, { signal: o.signal });
    return (j.results || []).map(r => this.place(r)).filter(p => p.name && isFinite(p.ll[0]));
  },
  async nearby(cats, ll, radius, limit, signal) {
    const j = await this.get(this.B + 'nearbySearch/.json?' + this.k() + '&lat=' + ll[0].toFixed(5) + '&lon=' + ll[1].toFixed(5) + '&radius=' + radius + '&limit=' + (limit || 50)
      + '&categorySet=' + cats + '&language=en-GB&openingHours=nextSevenDays', 9000, { signal });
    return (j.results || []).map(r => this.place(r)).filter(p => p.name && isFinite(p.ll[0]));
  },
  async alongRoute(q, cats, pts, signal) {
    const j = await this.get(this.B + 'searchAlongRoute/' + encodeURIComponent(q) + '.json?' + this.k() + '&maxDetourTime=1200&limit=20&spreadingMode=auto&categorySet=' + cats + '&language=en-GB', 12000,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ route: { points: pts.map(p => ({ lat: +p[0].toFixed(5), lon: +p[1].toFixed(5) })) } }), signal });
    return (j.results || []).map(r => this.place(r)).filter(p => p.name && isFinite(p.ll[0]));
  },
  /* 按分类名字找（例如 toll gate = 收费站）；回传和 nearby 一样的格式，多带 cats（分类名字） */
  async category(q, ll, radius, limit) {
    const j = await this.get(this.B + 'categorySearch/' + encodeURIComponent(q) + '.json?' + this.k() + '&lat=' + ll[0].toFixed(5) + '&lon=' + ll[1].toFixed(5) + '&radius=' + radius + '&limit=' + (limit || 100) + '&language=en-GB', 12000);
    return (j.results || []).map(r => Object.assign(this.place(r), { cats: ((r.poi || {}).categories || []).join(',') })).filter(p => p.name && isFinite(p.ll[0]));
  },
  async details(id) { const j = await this.get(this.B + 'poiDetails.json?' + this.k() + '&id=' + encodeURIComponent(id), 9000); return j && j.result || null; },
  photo(id) { return this.B + 'poiPhoto?' + this.k() + '&id=' + encodeURIComponent(id) + '&width=640&height=400'; }
};
/* 搜索结果按「和你打的字有多像」排：名字 / 地址里对上的词越多越前面；差不多像的，TomTom 先、再按远近
   （以前照各家后台的排序 + 远近，一模一样的地址反而排在后面） */
function rankPlaces(q, list) {
  const norm = x => (window.CnName ? CnName.t2s(String(x || '')) : String(x || '')).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim();
  const nq = norm(q), first = norm(String(q || '').split(/[,，]/)[0]);
  const words = nq.split(' ').filter(w => w.length >= 2 && !/^(the|and|of|di|ke|dan|malaysia)$/.test(w));
  const cjk = (nq.match(/[\u4e00-\u9fff]/g) || []);
  const score = p => {
    const n = norm(p.name), all = n + ' ' + norm(p.sub);
    let s = 0;
    if (words.length) s += words.filter(w => all.includes(w)).length / words.length;
    if (cjk.length >= 2) s += cjk.filter(c => all.includes(c)).length / cjk.length;
    if (n && (n === nq || n === first)) s += 1.2;                         // 名字一模一样
    else if (n && first && (n.startsWith(first) || first.startsWith(n))) s += 0.5;
    else if (n && nq.includes(n) && n.length >= 4) s += 0.3;
    if (p.zh) s += 0.6;
    try { s += Places.bonus(p); } catch (e) {}                             // 常去的地方往前
    return s;
  };
  const SP = { tomtom: 0, google: 0, learn: 0, here: 1, osm: 2, foursquare: 3 };
  const sp = p => Math.min(...((p.info && p.info.srcs) || [p.info && p.info.src]).map(x => SP[x] != null ? SP[x] : 4));
  return list.map(p => ({ p, s: Math.round(score(p) * 4) / 4, k: sp(p), d: p.d != null ? p.d : 1e9 }))
    .sort((a, b) => b.s - a.s || a.k - b.k || a.d - b.d).map(x => x.p);
}
/* 多个来源的结果合并：同名且很近（或几乎同一点）算同一个地方，资料互相补；按离你远近排 */
/* 搜索的国家（设置里选，默认马来西亚）：只留这个国家的结果；选「附近几国」就是马来西亚、新加坡、文莱、泰国都要 */
const SEARCH_LAND = {
  my: { n: '马来西亚', cc: ['my'], box: [0.8, 7.5, 99.5, 119.4], no: [[0, 1.46, 103.55, 104.1], [6.75, 90, 0, 103], [4.4, 5.05, 114.2, 115.1]] },
  sg: { n: '新加坡', cc: ['sg'], box: [1.15, 1.48, 103.6, 104.1] },
  th: { n: '泰国', cc: ['th'], box: [5.6, 20.6, 97.3, 105.7] },
  bn: { n: '文莱', cc: ['bn'], box: [4.0, 5.1, 114.0, 115.4] },
  id: { n: '印尼', cc: ['id'], box: null },
  all: { n: '附近几国', cc: ['my', 'sg', 'bn', 'th'], box: null }
};
function searchLand() { return SEARCH_LAND[CFG.country] || SEARCH_LAND.my; }
function searchCC() { return searchLand().cc; }
function inMY(ll) {
  const L = searchLand(); if (!L.box || !ll || !isFinite(ll[0]) || !isFinite(ll[1])) return true;
  const la = +ll[0], ln = +ll[1], B = L.box;
  if (la < B[0] || la > B[1] || ln < B[2] || ln > B[3]) return false;
  return !(L.no || []).some(r => la >= r[0] && la <= r[1] && ln >= r[2] && ln <= r[3]);   // 例：马来西亚要扣掉新加坡、泰国南部那一块
}
function mergePlaces(lists, here, loose) {
  const out = [], norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
  const w1 = x => (String(x || '').toLowerCase().match(/[a-z0-9\u4e00-\u9fff]+/) || [''])[0];
  for (const L of lists) for (const p of (L || [])) {
    if (!p || !p.ll || !isFinite(p.ll[0]) || !isFinite(p.ll[1])) continue;
    if (Hidden.has(p)) continue;                                    // 自己藏起来的（那个来源的那一笔）
    const dup = out.find(o => { const d = haversine(o.ll, p.ll); return d < 25 || (d < 250 && norm(o.name) && norm(o.name) === norm(p.name))
      || (loose && d < 150 && w1(o.name) && (w1(o.name) === w1(p.name) || w1(o.info && o.info.brand) === w1(p.name) || w1(p.info && p.info.brand) === w1(o.name))); });
    if (dup) {
      const srcs = [...new Set([].concat((dup.info && dup.info.srcs) || (dup.info && dup.info.src ? [dup.info.src] : []), (p.info && p.info.src) ? [p.info.src] : []))];
      dup.info = Object.assign({}, p.info || {}, dup.info || {}, { srcs }); if (!dup.sub && p.sub) dup.sub = p.sub; continue;
    }
    out.push(Object.assign({}, p, { info: Object.assign({}, p.info || {}, { srcs: p.info && p.info.src ? [p.info.src] : [] }) }));
  }
  if (here) { out.forEach(p => p.d = haversine(here, p.ll)); out.sort((a, b) => a.d - b.d); }
  return out;
}
/* =====================================================================
   更多地图资料来源（Google / Foursquare / HERE）：自己的密钥，填了才用
   · 都经过 APK 发请求（window.Android.httpReq），不受网页跨网域限制；浏览器预览时退回 fetch
   · Google 每天最多用 CFG.googleCap 次（本机算），到了当天就不再问 Google，绝不超过免费额度
   ===================================================================== */
const XHTTP = { n: 0, cb: {} };
window.onHttp = (id, status, text) => { const f = XHTTP.cb[id]; if (f) { delete XHTTP.cb[id]; f(status, text); } };
function xfetch(url, o) {
  o = o || {}; const b = BRIDGE(), ms = o.ms || 9000;
  const wrap = (status, text) => ({ ok: status >= 200 && status < 300, status, text: () => text, json: () => { try { return JSON.parse(text); } catch (e) { return {}; } } });
  if (b && b.httpReq) return new Promise((res, rej) => {
    const id = 'h' + (++XHTTP.n), to = setTimeout(() => { delete XHTTP.cb[id]; rej(new Error('timeout')); }, ms);
    if (o.signal) o.signal.addEventListener('abort', () => { clearTimeout(to); delete XHTTP.cb[id]; rej(new Error('abort')); });
    XHTTP.cb[id] = (st, tx) => { clearTimeout(to); if (st === 0) rej(new Error(tx || 'net')); else res(wrap(st, tx)); };
    try { b.httpReq(id, o.method || 'GET', url, JSON.stringify(o.headers || {}), o.body || ''); } catch (e) { clearTimeout(to); rej(e); }
  });
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms);
  if (o.signal) o.signal.addEventListener('abort', () => ctl.abort());
  return fetch(url, { method: o.method || 'GET', headers: o.headers, body: o.body || undefined, signal: ctl.signal }).then(r => r.text().then(t => wrap(r.status, t))).finally(() => clearTimeout(to));
}
const here0 = () => { const f = GPSS.fix || (MapView.state.me && { lat: MapView.state.me[0], lng: MapView.state.me[1] }); return f ? [f.lat, f.lng] : null; };

/* ---------- Google（Places API New + 街景） ---------- */
const GG = {
  on() { return !!String(CFG.googleKey || '').trim(); },
  k() { return String(CFG.googleKey || '').trim(); },
  use() { const d = new Date().toDateString(); let u = store.get('gUse', null); if (!u || u.d !== d) u = { d, n: 0 }; return u; },
  can(n) { return this.on() && this.use().n + (n || 1) <= (+CFG.googleCap || 200); },
  count(n) { const u = this.use(); u.n += n || 1; store.set('gUse', u); },
  sess: null,
  async post(path, body, mask, signal) {
    if (!this.can()) throw new Error('cap'); this.count();
    const r = await xfetch('https://places.googleapis.com/v1/' + path, { method: 'POST', signal, ms: 8000, headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': this.k(), 'X-Goog-FieldMask': mask }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('G' + r.status); return r.json();
  },
  async get(path, mask) {
    if (!this.can()) throw new Error('cap'); this.count();
    const r = await xfetch('https://places.googleapis.com/v1/' + path, { ms: 8000, headers: { 'X-Goog-Api-Key': this.k(), 'X-Goog-FieldMask': mask } });
    if (!r.ok) throw new Error('G' + r.status); return r.json();
  },
  bias(ll, r) { return ll ? { circle: { center: { latitude: ll[0], longitude: ll[1] }, radius: r || 30000 } } : undefined; },
  place(p) { const l = p.location || {}; return { name: (p.displayName || {}).text || '', sub: p.formattedAddress || '', ll: [+l.latitude, +l.longitude], info: { src: 'google', gid: p.id } }; },
  async text(q, signal) {   // 文字搜索（Pro 级别：只要名称、地址、坐标）
    const j = await this.post('places:searchText', { textQuery: q, languageCode: 'zh-CN', regionCode: searchCC()[0].toUpperCase(), maxResultCount: 10, locationBias: this.bias(here0()) }, 'places.id,places.displayName,places.formattedAddress,places.location', signal);
    return (j.places || []).map(p => this.place(p)).filter(p => p.name && isFinite(p.ll[0]));
  },
  async suggest(q, signal) {   // 边打边提示：有 session 的联想不另算钱，选了才查坐标
    if (!this.sess) this.sess = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
    const j = await this.post('places:autocomplete', { input: q, languageCode: 'zh-CN', includedRegionCodes: searchCC(), sessionToken: this.sess, locationBias: this.bias(here0()) }, '*', signal);
    return (j.suggestions || []).map(x => x.placePrediction).filter(Boolean).map(p => ({ name: ((p.structuredFormat || {}).mainText || {}).text || (p.text || {}).text || '', sub: ((p.structuredFormat || {}).secondaryText || {}).text || '', ll: null, info: { src: 'google', gid: p.placeId } })).filter(p => p.name);
  },
  async locate(gid) {   // 选了联想结果：查坐标（结束这次 session）
    const tok = this.sess; this.sess = null;
    const j = await this.get('places/' + encodeURIComponent(gid) + (tok ? '?sessionToken=' + encodeURIComponent(tok) : ''), 'id,displayName,formattedAddress,location');
    return this.place(j);
  },
  async details(gid) {   // 地点卡：评分、营业时间、电话、网站、照片
    return this.get('places/' + encodeURIComponent(gid) + '?languageCode=zh-CN', 'rating,userRatingCount,currentOpeningHours,regularOpeningHours,nationalPhoneNumber,websiteUri,photos');
  },
  async find(name, ll) {   // 别的来源的地点：用名字在附近 250 米找 Google 的同一个地方
    const j = await this.post('places:searchText', { textQuery: name, maxResultCount: 1, locationBias: this.bias(ll, 250) }, 'places.id,places.displayName,places.location');
    const p = (j.places || [])[0]; if (!p) return null; const x = this.place(p);
    return haversine(x.ll, ll) < 300 ? x : null;
  },
  photo(name) { this.count(); return 'https://places.googleapis.com/v1/' + name + '/media?maxWidthPx=900&key=' + encodeURIComponent(this.k()); },
  TYPES: { fuel: ['gas_station'], parking: ['parking'], food: ['restaurant'], cafe: ['cafe'], hotel: ['lodging'], shop: ['supermarket', 'convenience_store'], atm: ['atm'] },
  async nearby(k, ll, r, signal) {
    const t = this.TYPES[k]; if (!t) return [];
    const j = await this.post('places:searchNearby', { includedTypes: t, maxResultCount: 20, languageCode: 'zh-CN', rankPreference: 'DISTANCE', locationRestriction: this.bias(ll, Math.min(r, 50000)) }, 'places.id,places.displayName,places.formattedAddress,places.location', signal);
    return (j.places || []).map(p => this.place(p)).filter(p => p.name && isFinite(p.ll[0]));
  },
  street(ll, hdg) {   // 街景静态图（没有街景时回 404，图片会自己消失）
    if (!this.can()) return null; this.count();
    return 'https://maps.googleapis.com/maps/api/streetview?size=900x500&location=' + ll[0].toFixed(6) + ',' + ll[1].toFixed(6) + '&heading=' + Math.round(hdg) + '&fov=85&pitch=0&source=outdoor&return_error_code=true&key=' + encodeURIComponent(this.k());
  },
  hours(h) {   // → PlaceCard 用的 {text, open}
    if (!h) return null;
    const d = new Date().getDay(), w = (h.weekdayDescriptions || [])[(d + 6) % 7];
    return { text: w ? w.replace(/^[^:：]+[:：]\s*/, '今天 ') : '', open: h.openNow };
  }
};
/* ---------- Foursquare（餐厅、咖啡馆、店铺很多） ---------- */
const FSQ = {
  on() { return !!String(CFG.fsqKey || '').trim(); },
  async q(params, signal) {
    const r = await xfetch('https://places-api.foursquare.com/places/search?' + new URLSearchParams(params), { signal, ms: 8000, headers: { Authorization: 'Bearer ' + String(CFG.fsqKey).trim(), 'X-Places-Api-Version': '2025-06-17' } });
    if (!r.ok) throw new Error('F' + r.status);
    return (r.json().results || []).map(p => ({ name: p.name || '', sub: (p.location || {}).formatted_address || '', ll: [+p.latitude, +p.longitude], info: { src: 'foursquare', fsq: p.fsq_place_id || p.fsq_id, cat: ((p.categories || [])[0] || {}).name || '' } })).filter(p => p.name && isFinite(p.ll[0]));
  },
  search(q, signal) { const h = here0(); return this.q(Object.assign({ query: q, limit: 10 }, h ? { ll: h[0].toFixed(5) + ',' + h[1].toFixed(5), radius: 50000 } : {}), signal); },
  WORDS: { fuel: 'petrol station', parking: 'parking', food: 'restaurant', cafe: 'cafe', hotel: 'hotel', shop: 'supermarket', atm: 'atm' },
  nearby(k, ll, r, signal) { return this.WORDS[k] ? this.q({ query: this.WORDS[k], ll: ll[0].toFixed(5) + ',' + ll[1].toFixed(5), radius: Math.min(r, 100000), sort: 'DISTANCE', limit: 30 }, signal) : Promise.resolve([]); }
};
/* ---------- HERE（地址、路况事故、限速） ---------- */
const HERE = {
  on() { return !!String(CFG.hereKey || '').trim(); },
  k() { return encodeURIComponent(String(CFG.hereKey).trim()); },
  /* 每天最多问 HERE 几次（本机算，设置里改；到了当天就不再问，免得超出免费额度） */
  use() { const d = new Date().toDateString(); let u = store.get('hUse', null); if (!u || u.d !== d) u = { d, n: 0 }; return u; },
  useM() { const m = new Date().toISOString().slice(0, 7); let u = store.get('hUseM', null); if (!u || u.m !== m) u = { m, n: 0 }; return u; },
  can() { return this.use().n < (+CFG.hereCap || 100) && this.useM().n < (+CFG.hereCapM || 2500); },
  count() { const u = this.use(), m = this.useM(); u.n++; m.n++; store.set('hUse', u); store.set('hUseM', m); },
  item(x) { const p = x.position || x.access && x.access[0] || {}; return { name: x.title || '', sub: (x.address || {}).label || '', ll: [+p.lat, +p.lng], info: { src: 'here', phone: (((x.contacts || [])[0] || {}).phone || [{}])[0].value || '', hoursText: ((x.openingHours || [])[0] || {}).text ? x.openingHours[0].text.join('、') : '' } }; },
  async get(url, signal) { if (!this.can()) throw new Error('cap'); this.count(); const r = await xfetch(url + '&apiKey=' + this.k(), { signal, ms: 8000 }); if (!r.ok) throw new Error('H' + r.status); return r.json(); },
  at() { const h = here0() || [3.139, 101.6869]; return h[0].toFixed(5) + ',' + h[1].toFixed(5); },
  async search(q, signal) { const j = await this.get('https://discover.search.hereapi.com/v1/discover?at=' + this.at() + '&limit=10&lang=zh-CN&q=' + encodeURIComponent(q), signal); return (j.items || []).map(x => this.item(x)).filter(p => p.name && isFinite(p.ll[0])); },
  async suggest(q, signal) { const j = await this.get('https://autosuggest.search.hereapi.com/v1/autosuggest?at=' + this.at() + '&limit=6&lang=zh-CN&q=' + encodeURIComponent(q), signal); return (j.items || []).filter(x => x.position).map(x => this.item(x)).filter(p => p.name); },
  CATS: { fuel: '700-7600-0116', parking: '800-8500-0000', food: '100-1000-0000', cafe: '100-1100-0010', hotel: '500-5000-0000', shop: '600-6300-0066', atm: '700-7010-0108' },
  async nearby(k, ll, r, signal) { if (!this.CATS[k]) return []; const j = await this.get('https://browse.search.hereapi.com/v1/browse?at=' + ll[0].toFixed(5) + ',' + ll[1].toFixed(5) + '&categories=' + this.CATS[k] + '&limit=40&lang=zh-CN&in=circle:' + ll[0].toFixed(5) + ',' + ll[1].toFixed(5) + ';r=' + Math.round(r), signal); return (j.items || []).map(x => this.item(x)).filter(p => p.name && isFinite(p.ll[0])); },
  /* 路况事故 → 换成 TomTom 的格式交给 Incidents（类型对应 TomTom 的 iconCategory） */
  TYPE: { accident: 1, construction: 9, roadClosure: 8, laneRestriction: 7, disabledVehicle: 14, congestion: 6, roadHazard: 3, weather: 3, flooding: 11, plannedEvent: 9, massTransit: 0, other: 0 },
  async incidents(ll, r) {
    const j = await this.get('https://data.traffic.hereapi.com/v7/incidents?in=circle:' + ll[0].toFixed(5) + ',' + ll[1].toFixed(5) + ';r=' + Math.round(r) + '&locationReferencing=shape');
    return (j.results || []).map(x => {
      const d = x.incidentDetails || {}, pt = ((((x.location || {}).shape || {}).links || [])[0] || {}).points || [];
      if (!pt.length) return null;
      return { properties: { id: 'here-' + d.id, iconCategory: d.roadClosed ? 8 : (this.TYPE[d.type] != null ? this.TYPE[d.type] : 0), magnitudeOfDelay: d.criticality === 'critical' ? 4 : d.criticality === 'major' ? 3 : 2, events: [{ description: (d.description || {}).value || '' }], endTime: d.endTime || '', from: '', to: '', roadNumbers: [], src: 'HERE' },
        geometry: pt.length > 1 ? { type: 'LineString', coordinates: pt.map(q => [q.lng, q.lat]) } : { type: 'Point', coordinates: [pt[0].lng, pt[0].lat] } };
    }).filter(Boolean);
  },
  /* HERE 的「弹性折线」解码 */
  decode(enc) {
    const T = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let i = 0; const nums = [];
    while (i < enc.length) { let v = 0, sh = 0, c; do { c = T.indexOf(enc[i++]); v |= (c & 31) << sh; sh += 5; } while (c & 32 && i < enc.length); nums.push(v); }
    const sgn = v => (v & 1) ? ~(v >>> 1) : (v >>> 1);
    const prec = nums[1] & 15, thirdDim = (nums[1] >> 4) & 7, m = Math.pow(10, prec), out = [];
    let la = 0, lo = 0, k = 2;
    while (k < nums.length) { la += sgn(nums[k++]); lo += sgn(nums[k++]); if (thirdDim) k++; out.push([la / m, lo / m]); }
    return out;
  },
  /* 导航路线的限速：HERE 算同一条路，拿每一段的限速，交给 SpeedLimit 当成路段 */
  async limits(from, to) {
    const j = await this.get('https://router.hereapi.com/v8/routes?transportMode=car&origin=' + from[0].toFixed(6) + ',' + from[1].toFixed(6) + '&destination=' + to[0].toFixed(6) + ',' + to[1].toFixed(6) + '&return=polyline&spans=speedLimit');
    const ways = [];
    ((j.routes || [])[0] || { sections: [] }).sections.forEach((sec, si) => {
      const pts = this.decode(sec.polyline || ''), sp = sec.spans || [];
      sp.forEach((s, i) => {
        if (!(s.speedLimit > 0)) return;
        const a = s.offset, b = i + 1 < sp.length ? sp[i + 1].offset : pts.length - 1;
        const seg = pts.slice(a, b + 1); if (seg.length < 2) return;
        ways.push({ id: 'here-' + si + '-' + i, kmh: Math.round(s.speedLimit * 3.6 / 5) * 5 || Math.round(s.speedLimit * 3.6), pts: seg });
      });
    });
    return ways;
  }
};
/* 已经没了的地方：只藏「那个来源的那一笔」，其它来源不受影响；设置里可以还原 */
const Hidden = {
  list: store.get('hiddenPl', []),
  key(p, src) { const i = p.info || {}; const id = src === 'google' ? i.gid : src === 'foursquare' ? i.fsq : src === 'tomtom' ? i.detailId : '';
    return src + ':' + (id || String(p.name || '').toLowerCase().replace(/\s+/g, '') + '@' + p.ll[0].toFixed(4) + ',' + p.ll[1].toFixed(4)); },
  has(p) { if (!this.list.length || !p || !p.ll) return false; const src = (p.info && p.info.src) || ''; if (!src) return false; const k = this.key(p, src); return this.list.some(h => h.k === k); },
  hide(p) {
    const srcs = (p.info && p.info.srcs && p.info.srcs.length ? p.info.srcs : [p.info && p.info.src]).filter(Boolean);
    srcs.forEach(src => { const k = this.key(p, src); if (!this.list.some(h => h.k === k)) this.list.push({ k, name: p.name, src, at: Date.now() }); });
    store.set('hiddenPl', this.list.slice(-300));
  },
  restore(k) { this.list = this.list.filter(h => h.k !== k); store.set('hiddenPl', this.list); }
};
/* 来源的小标签 */
const SRC_LBL = { mine: '🕘 常去', fav: '⭐ 收藏', learn: '学过的', google: 'Google', tomtom: 'TomTom', osm: 'OSM', foursquare: 'Foursquare', here: 'HERE' };
function srcTags(p) { const s = (p.info && p.info.srcs) || (p.info && p.info.src ? [p.info.src] : []); return s.length ? '<i class="srct">' + s.map(x => SRC_LBL[x] || x).join(' · ') + '</i>' : ''; }
const OSRM = 'https://router.project-osrm.org/route/v1/driving/';
const PHOTON = 'https://photon.komoot.io/api/';
/* =====================================================================
   路线规划：有 TomTom 密钥用 TomTom（算进实时路况），没有就用 OSRM
   统一成同一种格式：{ pts, distance, duration, delay, steps:[{at, maneuver:{type,modifier}, name}], toll, tollRoads, src }
   ===================================================================== */
const TT_MANEUVER = {
  ARRIVE: ['arrive'], ARRIVE_LEFT: ['arrive'], ARRIVE_RIGHT: ['arrive'], DEPART: ['depart'], WAYPOINT_LEFT: ['arrive'], WAYPOINT_RIGHT: ['arrive'], WAYPOINT_REACHED: ['arrive'],
  STRAIGHT: ['continue', 'straight'], KEEP_LEFT: ['fork', 'slight left'], KEEP_RIGHT: ['fork', 'slight right'],
  BEAR_LEFT: ['turn', 'slight left'], BEAR_RIGHT: ['turn', 'slight right'], TURN_LEFT: ['turn', 'left'], TURN_RIGHT: ['turn', 'right'],
  SHARP_LEFT: ['turn', 'sharp left'], SHARP_RIGHT: ['turn', 'sharp right'], MAKE_UTURN: ['turn', 'uturn'], TRY_MAKE_UTURN: ['turn', 'uturn'],
  ENTER_MOTORWAY: ['on ramp', 'straight'], ENTER_FREEWAY: ['on ramp', 'straight'], ENTER_HIGHWAY: ['on ramp', 'straight'],
  TAKE_EXIT: ['off ramp', 'slight left'], MOTORWAY_EXIT_LEFT: ['off ramp', 'slight left'], MOTORWAY_EXIT_RIGHT: ['off ramp', 'slight right'],
  SWITCH_PARALLEL_ROAD: ['merge', 'straight'], SWITCH_MAIN_ROAD: ['merge', 'straight'], ENTRANCE_RAMP: ['on ramp', 'straight'],
  ROUNDABOUT_CROSS: ['roundabout', 'straight'], ROUNDABOUT_RIGHT: ['roundabout', 'right'], ROUNDABOUT_LEFT: ['roundabout', 'left'], ROUNDABOUT_BACK: ['roundabout', 'uturn'],
  TAKE_FERRY: ['continue', 'straight'], FOLLOW: ['continue', 'straight']
};
const TOLL_DATA = [   // [站名, 路号, 小型车价格 RM, 纬度, 经度]  来源：用户提供的收费站文件（2026），经过时弹窗核对
  ['Penchala','E11',2.10,3.1538,101.6114],['Petaling Jaya (PJS)','E11',2.10,3.0844,101.6152],['Puchong Barat','E11',2.10,3.0185,101.6083],
  ['Puchong Selatan','E11',2.10,2.9774,101.6228],['Kemuning','E5',2.00,2.9998,101.5312],['Sunway','E5',2.00,3.0592,101.6067],
  ['Awan Besar','E5',2.00,3.0631,101.6664],['Awan Kecil','E5',2.00,3.0645,101.6742],['Batu','E33',2.50,3.2041,101.6852],
  ['Ayer Panas','E33',2.50,3.1923,101.7258],['Sentul Pasar','E33',2.50,3.1979,101.6961],['Segambut','E33',2.50,3.1868,101.6534],
  ['Salak South','E20',2.00,3.0998,101.7032],['Seri Kembangan','E20',2.20,2.9994,101.6788],['Putrajaya','E20',3.50,2.9642,101.6579],
  ['Pantai','E23',2.50,3.1245,101.6631],['Damansara','E23',2.00,3.1332,101.6295],['Bukit Kiara','E23',3.00,3.1589,101.6462],
  ['Alam Damai','E19',2.30,3.0695,101.7451],['Bukit Teratai','E19',2.30,3.1128,101.7634],['Ampang (SUKE)','E19',2.30,3.1512,101.7689],
  ['Denai Alam','E31',2.30,3.1632,101.5194],['RRIM (Kwasa Damansara)','E31',2.30,3.1721,101.5582],['Kota Damansara (DASH)','E31',2.30,3.1654,101.5941],
  ['Chan Sow Lin','E39',3.50,3.1289,101.7165],['Setiawangsa','E39',3.50,3.1812,101.7412],['Taman Melati','E39',3.50,3.2265,101.7289],
  ['Mines (Utara & Selatan)','E9',2.00,3.0335,101.7082],['Loke Yew','E9',2.00,3.1241,101.7185],['Pantai Dalam','E10',2.30,3.0992,101.6681],
  ['PJS 5','E10',2.30,3.0815,101.6382],['PJS 2','E10',1.00,3.0801,101.6245],['Batu 9 (Cheras)','E7',1.30,3.0715,101.7662],
  ['Batu 11 (Cheras)','E7',1.30,3.0452,101.7731],['Sungai Long (SILK)','E18',1.80,3.0445,101.7921],['Bukit Kajang','E18',1.80,3.0012,101.7892],
  ['Sungai Ramal','E18',1.80,2.9915,101.7512],['Sungai Balak','E18',1.80,3.0215,101.7589],['Dato\' Keramat (AKLEH)','E12',2.50,3.1642,101.7295],
  ['SMART Tunnel','E38',3.00,3.1385,101.7212],['Seri Muda (LKSA)','E13',1.70,3.0352,101.5361],['Alam Impian (LKSA)','E13',0.90,3.0182,101.5194],
  ['Bukit Jelutong (GCE)','E35',1.90,3.1125,101.5582],['Elmina (GCE)','E35',1.90,3.1912,101.5184],['Lagong (GCE)','E35',1.90,3.2712,101.5294],
  ['Gombak (KLK)','E8',6.00,3.2422,101.7272],['Bentong (KLK)','E8',3.50,3.5042,101.8841],['Jambatan Pulau Pinang (Penang Bridge 1)','E36',7.00,5.3765,100.3951],
  ['Jambatan Sultan Abdul Halim Muadzam Shah (Penang Bridge 2)','E28',8.50,5.2285,100.4312],['Bangunan Sultan Iskandar (JB Causeway CIQ)','E2',2.90,1.4648,103.7652],['Tanjung Kupang (Second Link CIQ)','E3',6.14,1.3782,103.6124],
  ['Ijok','E25',2.50,3.3218,101.4182],['Kuang Timur','E25',2.50,3.2681,101.5512],['Kuang Barat','E25',2.50,3.2715,101.5389],
  ['Kundang Timur','E25',2.50,3.2842,101.5165],['Kundang Barat','E25',2.50,3.2869,101.5042],['Taman Rimba Templer','E25',2.50,3.2985,101.6184],
  ['Bukit Raja (Sepadu)','E30',1.00,3.0642,101.4712],['Sungai Rasau (Sepadu)','E30',1.00,3.0589,101.4518],['Kapar (Sepadu)','E30',0.60,3.0615,101.4125],
  ['Bandar Bukit Raja (Sepadu)','E30',1.30,3.0812,101.4385],['Sungai Nyior','E15',1.20,5.4125,100.3712],['Bagan Ajam','E15',1.50,5.4412,100.3821],
  ['Perai (BORR)','E15',1.60,5.3852,100.3845],['Kubang Semang','E17',1.60,5.4021,100.4612],['Lunas','E17',1.60,5.4245,100.5312],
  ['Mambau','E29',3.20,2.6712,101.8942],['Lukut','E29',1.30,2.5785,101.8215],['Senai (LINKEDUA)','E3',2.30,1.6185,103.6542],
  ['Lima Kedai','E3',4.40,1.4812,103.6125],['Perling','E3',2.30,1.4685,103.6712]
];
/* 过路费估算
   · 开放式收费站（市区高速、桥、固定价的站）：路线经过哪个站（离路线 60 米内）就加那个站的价格，价格用 TOLL_DATA，你核对改过的优先
   · 封闭式长途（PLUS、ELITE、LPT、WCE…）：没有固定价，按路线走在这条路上的公里数乘每公里单价
   · 认不出的收费路段记「部分不明」 */
const Toll = {
  INTER: /\bE\s?(1|2|6|8|21|22|26|27|32)\b|PLUS|ELITE|LPT|Karak|Utara|Selatan|Pantai Timur|WCE|EKVE|SKVE|LEKAS|SDE/i,
  RATES: { E1: 0.118, E2: 0.118, E6: 0.118, E8: 0.12, E32: 0.16, E27: 0.25, E26: 0.15, E21: 0.145, E22: 0.165 },
  rate(names) {
    for (const n of names) { const m = /\bE\s?(\d+)\b/i.exec(n); if (m && this.RATES['E' + m[1]]) return this.RATES['E' + m[1]]; if (/WCE/i.test(n)) return 0.16; if (/EKVE/i.test(n)) return 0.25; if (/SKVE/i.test(n)) return 0.15; if (/LEKAS/i.test(n)) return 0.145; if (/SDE/i.test(n)) return 0.165; if (/LPT|Pantai Timur/i.test(n)) return 0.12; }
    return 0.118;
  },
  PLAZAS: TOLL_DATA.map(a => ({ id: a[1] + ':' + a[0], name: a[0], ref: a[1], price: a[2], ll: [a[3], a[4]] })),
  /* 站名对照：去掉「Plaza Tol / Toll Plaza」、括号、标点再比（OpenStreetMap 的名字和表里的写法常不一样） */
  norm(n) { return String(n || '').toLowerCase().replace(/plaza\s*tol(l)?|toll\s*plaza|\btol(l)?\b|\(.*?\)|[^a-z0-9]/g, ''); },
  match(name) {
    const k = this.norm(name); if (k.length < 3) return null;
    return this.PLAZAS.find(z => { const a = this.norm(z.name); return a === k || (a.length >= 4 && k.length >= 4 && (a.includes(k) || k.includes(a))); }) || null;
  },
  /* OpenStreetMap 上真实的收费亭位置（app 本来就会下载身边 20 公里和路线沿路的）→ 变成可以比对的站：
     名字对得上表 → 用表的站（价格、核对记录都共用）；对不上 → 用 OSM 自己的编号，价格看你有没有输入过 */
  osmBooths() {
    const src = (typeof Tolls !== 'undefined' ? Tolls.near.concat(Tolls.route || [], Tolls.tt || []) : []), out = [];
    src.forEach(b => {
      const t = b.name && b.name !== '收费站' ? this.match(b.name) : null;
      const id = t ? t.id : 'osm:' + (b.name && b.name !== '收费站' ? this.norm(b.name) : b.ll[0].toFixed(3) + ',' + b.ll[1].toFixed(3));
      if (out.some(o => o.id === id && haversine(o.ll, b.ll) < 1500)) return;
      out.push({ id, name: t ? t.name : b.name, ref: t ? t.ref : '', price: t ? t.price : null, ll: b.ll, osm: true });
    });
    return out;
  },
  chk: store.get('tollChk', {}),                                  // { 站id: { p: 你改的价格 } }，有记录 = 已核对，不再弹窗
  price(p) { const c = this.chk[p.id]; return c && c.p != null ? c.p : p.price; },
  isFar(p) { const c = this.chk[p.id]; return !!(c && c.far); },     // 你标成「长途按距离收」的站：不算固定价
  saveChk() { store.set('tollChk', this.chk); },
  // 路线经过的收费站（离路线 60 米内）
  plazasOn(P) {
    if (!P || P.length < 2) return [];
    let a = 90, b = -90, c = 200, e = -200;
    for (const p of P) { if (p[0] < a) a = p[0]; if (p[0] > b) b = p[0]; if (p[1] < c) c = p[1]; if (p[1] > e) e = p[1]; }
    const out = [];
    for (const z of this.PLAZAS.concat(this.osmBooths().filter(o => !this.isFar(o) && this.price(o) != null))) {
      if (z.ll[0] < a - 0.002 || z.ll[0] > b + 0.002 || z.ll[1] < c - 0.002 || z.ll[1] > e + 0.002) continue;
      const kx = Math.cos(z.ll[0] * D2R) * 111320, ky = 110540, px = z.ll[1] * kx, py = z.ll[0] * ky; let bd = 1e9, bi = 0;
      for (let i = 1; i < P.length; i++) {
        const ax = P[i - 1][1] * kx, ay = P[i - 1][0] * ky, bx = P[i][1] * kx, by = P[i][0] * ky, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2)), dd = Math.hypot(ax + dx * t - px, ay + dy * t - py);
        if (dd < bd) { bd = dd; bi = i; }
      }
      if (bd <= 150) out.push({ z, i: bi, d: bd });                 // 收费站的点常标在收费广场中间，离路线线条可以有一百多米
    }
    // 同一个站两个方向各有一个点（相隔几百米内、同名同路号）：只算一次，取离路线近的那个
    const keep = [];
    out.sort((x, y) => x.d - y.d).forEach(o => { if (!keep.some(k => (k.z.id === o.z.id || (k.z.name === o.z.name && k.z.ref === o.z.ref)) && haversine(k.z.ll, o.z.ll) < 1500)) keep.push(o); });
    return keep.sort((x, y) => x.i - y.i).map(x => x.z);
  },
  estimate(segs, pts) {
    let rm = 0, unknown = 0, inter = 0, urban = 0;
    (segs || []).forEach(g => {
      if (g.len < 200) return;
      if (g.names.some(n => this.INTER.test(n)) || (!g.names.length && g.len > 25000)) { rm += g.len / 1000 * this.rate(g.names); inter++; } else urban++;
    });
    const pl = this.plazasOn(pts);
    pl.forEach(z => { rm += this.price(z); });
    if (urban && !pl.length) rm += urban * 2;                        // 有收费路段，但表里没有对得上的站：照以前先估每段约 RM 2
    if (!pl.length && !inter && !urban && !unknown) return null;
    return { rm: Math.round(rm * 10) / 10, n: pl.length + inter, unknown, plazas: pl.map(z => z.name) };
  },
  apply(r) {                                                        // 给一条路线算收费（Routing.plan 里每条路线都走这里）
    r.tollEst = this.estimate(r.tollSegs, r.pts);
    if (r.tollEst && r.tollEst.plazas.length) { r.toll = true; if (!r.tollRoads.length) r.tollRoads = r.tollEst.plazas.slice(0, 3); }
    return r;
  },
  text(e) { return !e ? '' : (e.rm > 0 ? '约 RM ' + (e.rm < 10 ? e.rm.toFixed(1) : Math.round(e.rm)) : '') + (e.unknown ? (e.rm > 0 ? '+' : '') + '部分不明' : '') + '（估）'; }
};
/* =====================================================================
   离线路线（西马）：没网 / 路线服务器连不上时，平板自己算路线（BRouter + 下载好的西马路网）
   · 设置 → 地图 → 离线路线 下载（两个区块，经度 100–105、纬度 0–10）
   · 离线路线没有路名、没有实时路况和收费资料，只给转弯指引；有网就照常用 TomTom / OSRM
   ===================================================================== */
var Offline = {
  st: {}, cb: {}, n: 0,
  status() { const b = BRIDGE(); try { this.st = b && b.offlineStatus ? JSON.parse(b.offlineStatus()) : {}; } catch (e) { this.st = {}; } return this.st; },
  ready() { const s = this.status(); return !!(s.have && s.need && s.have.length >= s.need); },
  label() {
    const s = this.status(); if (!BRIDGE() || !BRIDGE().offlineStatus) return '要在平板 APK 里用';
    if (s.busy) return this.prog || '正在连线 brouter.de…';             // 下载中：显示最新进度（设置页刷新也不会盖掉）
    if (!s.have || !s.have.length) return '还没下载（约 100–200 MB，用 Wi-Fi 下载比较好）';
    return (s.have.length >= s.need ? '已下载 ✓ ' : '只下载了一部分 ') + (s.bytes / 1048576).toFixed(0) + ' MB · ' + new Date(s.at).toLocaleDateString('zh-CN');
  },
  download() { const b = BRIDGE(); if (!b || !b.offlineDownload) { toast('要在平板 APK 里用'); return; } if (this.status().busy) { if (b.offlineCancel) b.offlineCancel(); toast('已停止，下次按下载会接着下载', 2500); return; } this.prog = ''; this.sp = null; b.offlineDownload(); toast('开始下载西马路网（约 100–200 MB），可以继续用别的功能', 3000); this.paint('正在连线 brouter.de…'); },
  del() { const b = BRIDGE(); if (b && b.offlineDelete) b.offlineDelete(); this.paint(); toast('离线路线资料已删除', 2000); },
  paint(t) { if ($('offInfo')) $('offInfo').textContent = t || this.label(); },
  /* BRouter 的指令 → 我们的转弯动作 */
  CMD: { 1: ['continue', 'straight'], 2: ['turn', 'left'], 3: ['turn', 'slight left'], 4: ['turn', 'sharp left'], 5: ['turn', 'right'], 6: ['turn', 'slight right'], 7: ['turn', 'sharp right'],
    8: ['fork', 'slight left'], 9: ['fork', 'slight right'], 10: ['turn', 'uturn'], 11: ['turn', 'uturn'], 15: ['turn', 'uturn'], 13: ['roundabout', 'right'], 14: ['roundabout', 'left'], 17: ['off ramp', 'slight left'], 18: ['off ramp', 'slight right'], 100: ['arrive'] },
  route(from, to, opt) {
    const b = BRIDGE(); if (!b || !b.offlineRoute) return Promise.reject(new Error('没有离线路线'));
    const id = 'o' + (++this.n);
    return new Promise((res, rej) => {
      const to2 = setTimeout(() => { delete this.cb[id]; rej(new Error('离线算路线超时')); }, 70000);
      this.cb[id] = j => {
        clearTimeout(to2); delete this.cb[id];
        if (!j || j.err || !j.pts || j.pts.length < 2) { rej(new Error('离线路线：' + (j && j.err || '算不出来'))); return; }
        const pts = j.pts, cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]));
        const steps = [{ at: 0, maneuver: { type: 'depart' }, name: '', sign: '' }];
        (j.hints || []).forEach(h => { const m = this.CMD[h[1]]; if (!m || m[0] === 'arrive' || m[0] === 'continue') return; steps.push({ at: cum[Math.min(cum.length - 1, h[0])], maneuver: { type: m[0], modifier: m[1], exit: h[2] || null }, name: '', sign: '' }); });
        steps.push({ at: cum[cum.length - 1], maneuver: { type: 'arrive' }, name: '', sign: '' });
        res({ pts, distance: j.dist || cum[cum.length - 1], duration: j.secs || cum[cum.length - 1] / 13, delay: 0, steps, toll: false, tollRoads: [], tollSegs: [], tollEst: null, src: 'offline' });
      };
      try { b.offlineRoute(id, from[0], from[1], to[0], to[1], !!(opt && opt.avoidToll)); } catch (e) { clearTimeout(to2); delete this.cb[id]; rej(e); }
    });
  },
  async test() {
    const f = GPSS.fix; if (!f) { toast('还没有定位'); return; }
    if (!this.ready()) { toast('先下载离线路线资料'); return; }
    this.paint('正在离线试算（到 KLCC）…'); const t0 = Date.now();
    try { const r = await this.route([f.lat, f.lng], [3.1579, 101.7116], {}); this.paint('试算成功 ✓ ' + (r.distance / 1000).toFixed(1) + ' 公里 · ' + fmtDur(r.duration) + ' · ' + r.steps.length + ' 个转弯 · 用了 ' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒'); }
    catch (e) { this.paint('试算失败：' + e.message); }
  }
};
window.onOfflineRoute = (id, j) => { const f = Offline.cb[id]; if (f) f(j); };
window.onOfflineDl = o => {
  const O = Offline;
  if (o.end) { O.prog = ''; O.paint(o.err ? '下载失败：' + o.err : null); toast(o.err ? '离线路线下载：' + o.err : '西马离线路线下载好了 ✓', 4000, o.err ? 'warn' : ''); return; }
  if (o.done < 0) { O.prog = '正在连线 brouter.de（第 ' + (o.k + 1) + ' / ' + o.n + ' 块）…'; O.paint(O.prog); return; }
  // 速度和剩下时间（最近 5 秒平均）
  const now = Date.now(); if (!O.sp || O.sp.k !== o.k) O.sp = { k: o.k, pts: [] };
  O.sp.pts.push([now, o.done]); while (O.sp.pts.length > 2 && now - O.sp.pts[0][0] > 5000) O.sp.pts.shift();
  const a = O.sp.pts[0], bps = now - a[0] > 500 ? (o.done - a[1]) / ((now - a[0]) / 1000) : 0;
  const mb = x => (x / 1048576).toFixed(x < 10485760 ? 1 : 0), left = o.total > 0 && bps > 0 ? (o.total - o.done) / bps : 0;
  O.prog = '第 ' + (o.k + 1) + ' / ' + o.n + ' 块：' + mb(o.done) + (o.total > 0 ? ' / ' + mb(o.total) : '') + ' MB'
    + (bps > 0 ? ' · ' + (bps / 1048576).toFixed(1) + ' MB/秒' : '') + (left > 5 ? ' · 还要约 ' + (left < 90 ? Math.round(left) + ' 秒' : Math.round(left / 60) + ' 分钟') : '');
  O.paint(O.prog);
};
const Routing = {
  /* 返回最多 3 条路线，按时间从短到长 */
  async plan(from, to, opt) {
    opt = opt || {};
    let list = [];
    const offOK = !this.vias(opt).length && Offline.ready();
    if (navigator.onLine === false && offOK) list = [await Offline.route(from, to, opt)];   // 明确没网：直接离线算
    if (!list.length && TT.on()) { try { list = await this.tomtom(from, to, opt); } catch (e) { list = []; } }   // TomTom 出错就退回 OSRM
    // opt.via = 途经点 [lat,lng]（途中加一站）
    if (!list.length) {
      try { list = await this.osrm(from, to, opt); }
      catch (e) { if (!offOK) throw e; list = [await Offline.route(from, to, opt)]; try { NavLog.add('reroute', '用离线路线'); } catch (x) {} toast('连不上路线服务器，用离线路线', 2500); }
    }
    list.forEach(r => Toll.apply(r));                                  // 收费：经过的收费站价格加起来
    if (opt.quiet) list.forEach(r => { r.steps = r.steps.filter((st, i) => i === 0 || i === r.steps.length - 1 || !/^(arrive|depart)$/.test((st.maneuver || {}).type)); });   // 捷径的引导点不报「到达途经点」
    if (opt.avoidToll && list.some(r => !r.toll)) list = list.filter(r => !r.toll);
    return list.sort((a, b) => a.duration - b.duration).slice(0, 3);
  },
  async getJSON(url, ms) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms || 15000);
    try { const r = await fetch(url, { signal: ctl.signal }); return await r.json(); } finally { clearTimeout(to); }
  },
  vias(opt) { return opt.vias && opt.vias.length ? opt.vias : opt.via ? [opt.via] : []; },
  async osrm(from, to, opt) {
    const V = this.vias(opt);
    const base = OSRM + from[1] + ',' + from[0] + ';' + V.map(v => v[1] + ',' + v[0] + ';').join('') + to[1] + ',' + to[0] + '?overview=full&geometries=geojson&steps=true' + (V.length ? '' : '&alternatives=3');
    let j = await this.getJSON(base + (opt.avoidToll ? '&exclude=toll' : ''));
    if (opt.avoidToll && (!j || j.code !== 'Ok')) j = await this.getJSON(base);        // 服务器不支持避开收费：拿全部再挑
    if (!j || j.code !== 'Ok' || !j.routes || !j.routes.length) throw new Error((j && (j.message || j.code)) || 'no route');
    return j.routes.map(rt => {
      const pts = rt.geometry.coordinates.map(c => [c[1], c[0]]), steps = [], tollRoads = [], tollSegs = []; let acc = 0, toll = false, seg = null;
      (rt.legs || []).forEach(leg => leg.steps.forEach(st => {
        steps.push({ at: acc, maneuver: st.maneuver || {}, name: st.name || st.ref || '', sign: [st.exits ? '出口 ' + String(st.exits).split(';')[0] : '', st.destinations || ''].filter(Boolean).join(' → ') });
        const g = st.geometry && st.geometry.coordinates || [];
        for (let i = 1; i < g.length; i++) acc += haversine([g[i - 1][1], g[i - 1][0]], [g[i][1], g[i][0]]);
        if ((st.intersections || []).some(x => (x.classes || []).includes('toll'))) {
          toll = true; const n = st.ref || st.name; if (n && !tollRoads.includes(n)) tollRoads.push(n);
          if (!seg) { seg = { len: 0, names: [] }; tollSegs.push(seg); } seg.len += st.distance || 0; if (n) seg.names.push(n);
        } else if ((st.distance || 0) > 300) seg = null;                // 中间夹着一段不收费的路 = 下一段收费路
      }));
      return { pts, distance: rt.distance, duration: rt.duration, delay: 0, steps, toll, tollRoads: tollRoads.slice(0, 3), tollSegs, tollEst: null, src: 'osrm' };
    });
  },
  async tomtom(from, to, opt) {
    const V = this.vias(opt);
    const url = 'https://api.tomtom.com/routing/1/calculateRoute/' + from[0] + ',' + from[1] + ':' + V.map(v => v[0] + ',' + v[1] + ':').join('') + to[0] + ',' + to[1] + '/json?key=' + encodeURIComponent(CFG.tomtomKey)
      + (opt.departAt ? '&departAt=' + encodeURIComponent(opt.departAt) : '') + '&traffic=true&travelMode=car&routeType=fastest&maxAlternatives=' + (V.length || opt.departAt ? 0 : 2) + '&instructionsType=coded&sectionType=tollRoad&language=en-GB' + (opt.avoidToll ? '&avoid=tollRoads' : '');
    // 多要三种分段：塞车段、车道、限速。万一密钥/接口不支持，就退回只要收费路段
    let j = null;
    try { j = await this.getJSON(url + '&sectionType=traffic&sectionType=lanes&sectionType=speedLimit'); } catch (e) { j = null; }
    if (!j || !j.routes || !j.routes.length) j = await this.getJSON(url);
    if (!j || !j.routes || !j.routes.length) throw new Error((j && j.error && j.error.description) || 'no route');
    return j.routes.map(rt => {
      const pts = [].concat(...(rt.legs || []).map(l => l.points.map(p => [p.latitude, p.longitude])));
      const ins = (rt.guidance && rt.guidance.instructions) || [];
      const tollSecs = (rt.sections || []).filter(x => x.sectionType === 'TOLL_ROAD');
      const tollRoads = [];
      ins.forEach(i => { if (tollSecs.some(x => i.pointIndex >= x.startPointIndex && i.pointIndex <= x.endPointIndex)) { const n = (i.roadNumbers && i.roadNumbers[0]) || i.street; if (n && !tollRoads.includes(n)) tollRoads.push(n); } });
      const steps = ins.map(i => { const m = TT_MANEUVER[i.maneuver] || ['continue', 'straight']; return { at: i.routeOffsetInMeters || 0, maneuver: { type: m[0], modifier: m[1], exit: i.roundaboutExitNumber || null }, name: i.street || (i.roadNumbers || []).join(' / '),
        sign: [i.exitNumber ? '出口 ' + i.exitNumber : '', i.signpostText || i.towardsRoadName || ''].filter(Boolean).join(' → ') }; });
      const lastIns = ins[ins.length - 1] || {}, destSide = lastIns.maneuver === 'ARRIVE_LEFT' ? 'L' : lastIns.maneuver === 'ARRIVE_RIGHT' ? 'R' : '';
      const sm = rt.summary || {}, secs = rt.sections || [];
      const tollSegs = tollSecs.map(x => { let len = 0; for (let i = x.startPointIndex + 1; i <= x.endPointIndex && i < pts.length; i++) len += haversine(pts[i - 1], pts[i]);
        return { len, names: ins.filter(i => i.pointIndex >= x.startPointIndex && i.pointIndex <= x.endPointIndex).map(i => (i.roadNumbers && i.roadNumbers[0]) || i.street || '').filter(Boolean) }; });
      const jams = secs.filter(x => x.sectionType === 'TRAFFIC').map(x => ({ a: x.startPointIndex, b: x.endPointIndex, mag: x.magnitudeOfDelay || 0, closed: x.simpleCategory === 'ROAD_CLOSURE', delay: x.delayInSeconds || 0 }));
      const lanes = secs.filter(x => x.sectionType === 'LANES' && Array.isArray(x.lanes) && x.lanes.length > 1).map(x => ({ a: x.startPointIndex, b: x.endPointIndex, lanes: x.lanes.map(l => ({ dirs: l.directions || [], follow: l.follow || null })) }));
      const limits = secs.filter(x => x.sectionType === 'SPEED_LIMIT' && x.maxSpeedLimitInKmh).map(x => ({ a: x.startPointIndex, b: x.endPointIndex, kmh: x.maxSpeedLimitInKmh }));
      return { pts, distance: sm.lengthInMeters, duration: sm.travelTimeInSeconds, delay: sm.trafficDelayInSeconds || 0, steps, toll: tollSecs.length > 0, tollRoads: tollRoads.slice(0, 3), tollSegs, tollEst: null, src: 'tomtom', jams, lanes, limits, destSide };
    });
  }
};

const Nav = {
  state: 'idle',                 // idle | preview | active
  dest: null, route: null, steps: [], cum: [], stepStart: [], progress: 0, off: 0, lastReroute: 0, spoken: {}, lastSearch: 0, pending: null,

  /* ---------- 搜索 ---------- */
  async search(q) {
    q = (q || '').trim(); if (!q) return;
    const box = $('results'); box.classList.add('show'); box.innerHTML = '<div class="msg">搜索中…</div>';
    const wait = 1100 - (Date.now() - this.lastSearch);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    this.lastSearch = Date.now();
    // 五个来源一起查（填了密钥的才查）：谁先回来先显示，重复的合并；Google 的排最前面，其它按距离
    const seq = this._sseq = (this._sseq || 0) + 1, parts = {};
    const src = { g: GG.on() && GG.can() ? () => GG.text(q) : null, tt: TT.on() ? () => TT.search(q, { limit: 10 }) : null, h: null, f: FSQ.on() ? () => FSQ.search(q) : null, osm: () => this.osmSearch(q),
      ph: () => this.photonSearch(q), nm: q.length >= 3 && CFG.nameSearch !== false ? () => this.nameSearch(q, 40000) : null };
    this._lastQ = q; this._here = null; this._hereRun = null;
    // 中文：先换成英文名（学过的 / 对照表 / Gemini）再查，这些结果排最前面，显示「中文（英文）」
    if (CnName.has(q)) src.cn = async () => {
      const out = [], L = CnName.learned(q);
      if (L && L.ll) out.push({ name: L.en, zh: q, ll: L.ll, sub: '你之前选过', cn: 1, info: { src: 'learn' } });
      const cands = (await CnName.expand(q)).slice(0, 3);
      for (const c of cands) {
        const rs = await Promise.all([TT.on() ? TT.search(c.en, { limit: 6 }).catch(() => []) : [], FSQ.on() ? FSQ.search(c.en).catch(() => []) : [], this.osmSearch(c.en).catch(() => [])]);
        [].concat(...rs).forEach(p => { p.cn = 1; if (c.whole && Share.same(c.en, p.name)) p.zh = q; out.push(p); });
      }
      return out;
    };
    const keys = Object.keys(src).filter(k => src[k]);
    const render = final => {
      if (seq !== this._sseq) return;
      const list = Places.withMine(q, rankPlaces(q, this.combine(['cn', 'g', 'tt', 'h', 'f', 'osm', 'ph', 'nm', 'vr'].map(k => parts[k] || []))));   // 最像你打的字的排最前面
      if (list.length) this.showResults(list.slice(0, 16), !final && keys.some(k => !parts[k]));
      else if (final) box.innerHTML = '<div class="msg">' + (navigator.onLine === false ? '没有网络，检查手机热点' : '找不到「' + esc(q) + '」，试试换个写法或加上城市名') + '</div>' + this.hereBar();
    };
    await Promise.all(keys.map(k => src[k]().then(r => { parts[k] = r || []; }, () => { parts[k] = []; }).then(() => render(false))));
    // 找到的太少（不到 3 个）：放宽再找一轮 —— 换写法（缩写展开、去门牌号和逗号后面的、拆词）+ 更大范围的名字搜索
    const got = () => this.combine(['cn', 'g', 'tt', 'h', 'f', 'osm', 'ph', 'nm'].map(k => parts[k] || [])).length;
    const kw = q.toLowerCase().replace(/[^0-9a-z\u00c0-\u024f\u4e00-\u9fff\s]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !/^(restoran|restaurant|resto|kedai|cafe|kopitiam|gerai|stall|the|jalan|jln|taman|tmn)$/.test(w));
    const hit = () => !kw.length || this.combine(['cn', 'g', 'tt', 'h', 'f', 'osm', 'ph', 'nm'].map(k => parts[k] || [])).some(p => kw.every(w => ((p.name || '') + ' ' + (p.zh || '')).toLowerCase().includes(w)));
    if (seq === this._sseq && (got() < 3 || !hit())) {   // 太少，或者结果里没有一个名字真的对得上 → 放宽再找
      keys.push('vr'); render(false);
      const vs = this.variants(q).slice(0, 3), jobs = [];
      vs.forEach(v => { jobs.push(this.osmSearch(v).catch(() => [])); jobs.push(this.photonSearch(v).catch(() => [])); if (TT.on()) jobs.push(TT.search(v, { limit: 6 }).catch(() => [])); });
      if (HERE.on()) {          // HERE 不自动问：别的来源没找到时，出一个按钮，你按了才问一次（省次数）
        this._here = { q, st: 'ask' };
        this._hereRun = async () => {
          this._here.st = 'busy'; render(false);
          try { parts.h = await HERE.search(q); } catch (e) { parts.h = []; }
          this._here.st = HERE.can() || (parts.h && parts.h.length) ? 'done' : 'ask'; render(true);
        };
      }
      if (CFG.nameSearch !== false) { jobs.push(this.nameSearch(q, 250000).catch(() => [])); vs.slice(0, 1).forEach(v => jobs.push(this.nameSearch(v, 250000).catch(() => []))); }
      parts.vr = [].concat(...await Promise.all(jobs));
    }
    render(true);
  },
  /* 搜索诊断：每个来源各查一次，列出有没有找到、找到几个、前几个叫什么、有没有出错（不会改任何设置） */
  async diagSearch(q) {
    const out = $('srchDiagOut'), L = ['查：' + q + '　国家：' + searchLand().n + '　定位：' + (GPSS.fix || MapView.state.me ? '有' : '没有（名字搜索要靠定位）')], rows = [];
    out.innerHTML = '测试中…';
    const srcs = [['TomTom' + (TT.on() ? '' : '（没填密钥）'), TT.on() && (() => TT.search(q, { limit: 10 }))], ['HERE' + (HERE.on() ? '' : '（没填密钥）'), HERE.on() && (() => HERE.search(q))],
      ['Foursquare' + (FSQ.on() ? '' : '（没填密钥）'), FSQ.on() && (() => FSQ.search(q))], ['Google' + (GG.on() ? '' : '（没填密钥）'), GG.on() && GG.can() && (() => GG.text(q))],
      ['OSM Nominatim', () => this.osmSearch(q)], ['OSM Photon', () => this.photonSearch(q)], ['名字搜索 40 公里', () => this.nameSearch(q, 40000)], ['名字搜索 250 公里', () => this.nameSearch(q, 250000)]];
    await Promise.all(srcs.map(async ([n, f]) => {
      if (!f) { rows.push([n, '跳过']); return; }
      const t = Date.now();
      try { const r = await f(), ok = (r || []).filter(p => inMY(p.ll)); rows.push([n, (r || []).length + ' 个' + (ok.length !== (r || []).length ? '（留下 ' + ok.length + '）' : '') + ' · ' + (Date.now() - t) + 'ms' + (ok.length ? '：' + ok.slice(0, 3).map(p => p.name).join(' / ') : '')]); }
      catch (e) { rows.push([n, '出错：' + (e && e.message || e) + ' · ' + (Date.now() - t) + 'ms']); }
    }));
    const order = srcs.map(x => x[0]);
    rows.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
    out.innerHTML = L.concat(rows.map(r => r[0] + '　' + r[1])).map(esc).join('<br>');
  },
  /* 换几种写法再找：马来文缩写展开、去掉门牌号 / 逗号后面的 / 括号、拆掉没用的词 */
  variants(q) {
    const ABBR = { jln: 'jalan', lrg: 'lorong', tmn: 'taman', lbh: 'lebuh', lbrh: 'lebuhraya', bdr: 'bandar', kg: 'kampung', sg: 'sungai', sj: 'subang jaya', pj: 'petaling jaya', kl: 'kuala lumpur', jb: 'johor bahru', rst: 'restoran', rest: 'restoran', hosp: 'hospital', sek: 'sekolah', mjd: 'masjid', plz: 'plaza' };
    const base0 = String(q || '').replace(/[（(].*?[）)]/g, ' ').trim(), out = [];
    const base = base0.replace(/^(no\.?|lot|unit|blok|block)\s*[\w-]+[,\s]+/i, '').trim() || base0;   // 先去掉门牌号
    const add = x => { x = String(x || '').replace(/\s+/g, ' ').replace(/^[\s,，]+|[\s,，]+$/g, ''); if (x.replace(/[^A-Za-z\u00c0-\u024f\u4e00-\u9fff]/g, '').length >= 4 && x.toLowerCase() !== base0.toLowerCase() && !/^(kuala lumpur|selangor|johor bahru|penang|petaling jaya|malaysia|kl|pj|jb)$/i.test(x) && !out.some(o => o.toLowerCase() === x.toLowerCase())) out.push(x); };
    add(base);
    add(base.toLowerCase().replace(/\b([a-z]{2,5})\.?\b/g, (m, w) => ABBR[w] || m));   // jln→jalan …
    add(base.split(/[,，]/)[0]);                                               // 逗号前面的
    add(base.replace(/\b(restoran|restaurant|kedai makan|kedai|cafe|café|kopitiam|stall|gerai)\b/ig, ' '));  // 去掉店种
    if (!CnName.has(base) && /\s/.test(base)) { const w = base.replace(/,/g, ' ').split(/\s+/).filter(Boolean); if (w.length >= 3) add(w.slice(-2).join(' ')); }
    add(base.split(/[,，]/)[0] + ' Malaysia');
    return out;
  },
  /* Photon（OpenStreetMap 的另一个搜索，打字联想用的那个）：按「搜索」时也一起查，容忍错字，偏向你身边 */
  async photonSearch(q) {
    const f = GPSS.fix || (MapView.state.me && { lat: MapView.state.me[0], lng: MapView.state.me[1] });
    const url = PHOTON + '?limit=8&q=' + encodeURIComponent(q) + (f ? '&lat=' + f.lat.toFixed(4) + '&lon=' + f.lng.toFixed(4) + '&location_bias_scale=0.4' : '');
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 9000);
    try {
      const r = await fetch(url, { signal: ctl.signal }); const j = await r.json();
      return (j.features || []).map(ft => {
        const p = ft.properties || {}, c = (ft.geometry || {}).coordinates || [];
        if (p.countrycode && !searchCC().includes(String(p.countrycode).toLowerCase())) return null;     // 只要这一带的
        const name = p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || p.city || '';
        const sub = [p.name && p.street ? [p.housenumber, p.street].filter(Boolean).join(' ') : '', p.district || p.locality, p.city, p.state].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i && x !== name).join(', ');
        return { name, sub, ll: [+c[1], +c[0]], info: { src: 'osm' } };
      }).filter(x => x && x.name && isFinite(x.ll[0]) && isFinite(x.ll[1]));
    } finally { clearTimeout(to); }
  },
  /* 名字里「包含」你打的字（OpenStreetMap 数据库直接查，半个名字、中间几个字都找得到；范围先 40 公里，不够再放大） */
  async nameSearch(q, radius) {
    const f = GPSS.fix || (MapView.state.me && { lat: MapView.state.me[0], lng: MapView.state.me[1] }); if (!f) return [];
    const all = String(q || '').replace(/[^0-9A-Za-z\u00c0-\u024f\u4e00-\u9fff\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
    // 「Restoran / Restaurant / Kedai …」这种店种词不一定写在店名里，先拿掉；剩下的词不管顺序，每个都要出现在名字里
    const STOP = /^(restoran|restaurant|resto|kedai|kedai makan|cafe|café|kopitiam|gerai|stall|the|sdn|bhd)$/i;
    let words = all.filter(w => !STOP.test(w)); if (!words.length) words = all;
    words = words.slice(0, 4);
    if (!words.length || words.join('').length < 3) return [];
    const at = '(around:' + radius + ',' + f.lat.toFixed(5) + ',' + f.lng.toFixed(5) + ')', clean = w => w.replace(/"/g, '');
    const AND = (key, ci) => words.map(w => '["' + key + '"~"' + clean(w) + '"' + (ci ? ',i' : '') + ']').join('');
    // 连在一起写的店名（MamaLove）也找：把词接起来再当一个词找
    const glued = words.length > 1 ? 'nwr["name"~"' + clean(words.join('')) + '",i]' + at + ';' : '';
    const els = await overpassQ('(nwr' + AND('name', 1) + at + ';nwr' + AND('name:zh', 0) + at + ';nwr' + AND('alt_name', 1) + at + ';' + glued + ');out center 40;', 25000);
    return (els || []).map(e => {
      const t = e.tags || {}, c = e.center || e, ll = [+c.lat, +c.lon];
      const name = t['name:zh'] && CnName.has(q) ? t['name:zh'] : (t.name || t['name:en'] || '');
      const sub = [t['addr:street'] ? [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ') : '', t['addr:suburb'] || t['addr:city'] || '', t.amenity || t.shop || t.tourism || t.leisure || ''].filter(Boolean).join(', ');
      return { name, sub, ll, info: { src: 'osm', phone: t.phone || t['contact:phone'] || '', url: t.website || '', hoursText: t.opening_hours || '' } };
    }).filter(p => p.name && isFinite(p.ll[0]) && isFinite(p.ll[1])).map(p => Object.assign(p, { d: haversine([f.lat, f.lng], p.ll) })).sort((a, b) => a.d - b.d).slice(0, 12);
  },
  async osmSearch(q) {
    let url = NOMINATIM + '?format=jsonv2&limit=7&addressdetails=0&extratags=1&countrycodes=' + searchCC().join(',') + '&accept-language=zh-CN,en&q=' + encodeURIComponent(q);
    const f = GPSS.fix || (MapView.state.me && { lat: MapView.state.me[0], lng: MapView.state.me[1] });
    if (f) url += '&viewbox=' + [f.lng - 1, f.lat + 1, f.lng + 1, f.lat - 1].join(',');
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
    let arr = [];
    try { const r = await fetch(url, { signal: ctl.signal, headers: { 'Accept': 'application/json' } }); if (r.ok) arr = await r.json(); } finally { clearTimeout(to); }
    return (arr || []).map(p => { const x = p.extratags || {}; return { name: (p.name || p.display_name.split(',')[0]), sub: p.display_name, ll: [+p.lat, +p.lon],
      info: { src: 'osm', phone: x.phone || x['contact:phone'] || '', url: x.website || '', hoursText: x.opening_hours || '' } }; });
  },
  /* 合并：重复的只留一个（来源标签会合在一起）；有 Google 的照 Google 的顺序排最前面，其它按距离 */
  combine(lists) {
    const h = TT.here(), m = mergePlaces(lists, null);
    m.forEach(p => { if (h) p.d = haversine(h, p.ll); });
    const isG = p => ((p.info && p.info.srcs) || []).includes('google');
    m.splice(0, m.length, ...m.filter(p => inMY(p.ll)));
    return m.filter(isG).concat(m.filter(p => !isG(p)).sort((a, b) => (a.d || 0) - (b.d || 0)));
  },
  /* 没找到时的「用 HERE 再找一次」按钮（按了才问；今天或这个月用完了就变灰） */
  hereBar() {
    const h = this._here; if (!h || h.q !== this._lastQ) return '';
    const d = HERE.use().n, m = HERE.useM().n, cd = +CFG.hereCap || 100, cm = +CFG.hereCapM || 2500;
    if (h.st === 'busy') return '<div class="msg ld">正在问 HERE…</div>';
    if (h.st === 'done') return '<div class="msg">已经用 HERE 问了 1 次（今天 ' + d + '/' + cd + '）</div>';
    if (!HERE.can()) return '<div class="msg herefull">' + (d >= cd ? '今天 HERE 已用完（' + d + '/' + cd + '），明天再试' : '这个月 HERE 已用完（' + m + '/' + cm + '），下个月再试') + '</div>';
    return '<button class="msg herebtn" data-here="1">还是没有？用 HERE 再找一次（今天 ' + d + '/' + cd + '）</button>';
  },
  showResults(list, pending) {
    this.lastResults = list;
    $('results').classList.add('show');
    $('results').innerHTML = list.map((p, i) => '<div class="it" data-i="' + i + '"><b>' + (p.ll ? '<button class="hidex" data-hx="' + i + '" aria-label="已经没了">✕</button>' : '') + (p.d != null ? '<span class="dist">' + fmtDist(p.d) + '</span>' : '') + srcTags(p) + esc(p.zh ? CnName.label(p.zh, p.name) : p.name) + '</b><span>' + esc(p.sub || '') + '</span></div>').join('')
      + (pending ? '<div class="msg ld">还在找更多…</div>' : '') + this.hereBar();
  },
  /* 边打边搜：用 Photon（专门做输入联想的免费服务；Nominatim 条款不允许边打边搜，只在按「搜索」时用） */
  _sugCtl: null,
  async suggest(q) {
    this._here = null;
    if (this._sugCtl) this._sugCtl.abort();
    const ctl = new AbortController(); this._sugCtl = ctl;
    let url = PHOTON + '?limit=7&q=' + encodeURIComponent(q);
    const f = GPSS.fix || (MapView.state.me && { lat: MapView.state.me[0], lng: MapView.state.me[1] });
    if (f) url += '&lat=' + f.lat.toFixed(4) + '&lon=' + f.lng.toFixed(4);            // 优先显示附近的
    try {
      const to = setTimeout(() => ctl.abort(), 8000);
      const ttP = TT.on() && q.length >= 3 ? TT.search(q, { limit: 6, typeahead: true, signal: ctl.signal, ms: 6000 }).catch(() => []) : Promise.resolve([]);
      const gP = GG.on() && GG.can() && q.length >= 2 ? GG.suggest(q, ctl.signal).catch(() => []) : Promise.resolve([]);
      const hP = HERE.on() && CFG.hereSuggest === true && q.length >= 2 ? HERE.suggest(q, ctl.signal).catch(() => []) : Promise.resolve([]);
      let j = {};
      try { const r = await fetch(url, { signal: ctl.signal }); j = await r.json(); } catch (e) { if (ctl.signal.aborted && ctl !== this._sugCtl) return; }
      clearTimeout(to);
      const tt = await ttP;
      if (ctl !== this._sugCtl || $('q').value.trim() !== q) return;                  // 已经打了新的字
      const list = (j.features || []).map(ft => {
        const p = ft.properties || {}, c = (ft.geometry || {}).coordinates || [];
        const name = p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || p.city || '';
        const sub = [p.name && p.street ? [p.housenumber, p.street].filter(Boolean).join(' ') : '', p.district || p.locality, p.city, p.state, p.country]
          .filter(Boolean).filter((x, i, a) => a.indexOf(x) === i && x !== name).join(', ');
        return { name, sub, ll: [+c[1], +c[0]] };
      }).filter(x => x.name && isFinite(x.ll[0]) && isFinite(x.ll[1]));
      const [gs, hs] = await Promise.all([gP, hP]);
      if (ctl !== this._sugCtl || $('q').value.trim() !== q) return;
      const merged = mergePlaces([tt, hs, list], TT.here());
      // Google 的联想没有坐标（选了才查）：同名的已经在别的来源有了，就只加上 Google 标签
      const norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
      const gOnly = gs.filter(g => { const o = merged.find(m => norm(m.name) === norm(g.name)); if (o) { o.info.srcs = [...new Set(['google'].concat(o.info.srcs || []))]; return false; } return true; });
      const all = Places.withMine(q, gOnly.concat(rankPlaces(q, merged.filter(p => inMY(p.ll))))).slice(0, 12);
      if (all.length) this.showResults(all);
      else { $('results').classList.add('show'); $('results').innerHTML = '<div class="msg">没有联想结果，按「搜索」再找一次</div>'; }
    } catch (e) { /* 联想失败不打扰，按「搜索」照样能用 */ }
  },
  pick(i) {
    const p = this.lastResults && this.lastResults[i]; if (!p) return;
    if (!p.ll && p.info && p.info.gid) {                                  // Google 联想：选了才查坐标
      toast('正在找位置…', 1500);
      GG.locate(p.info.gid).then(x => { if (x && isFinite(x.ll[0])) { this.lastResults[i] = Object.assign({}, p, { ll: x.ll, sub: p.sub || x.sub }); this.pick(i); } else toast('找不到这个地点的位置'); }, () => toast('Google 查不到（今天次数用完或网络不好）'));
      return;
    }
    if (PlacePick.kind) { PlacePick.jump(p.name, p.ll); return; }
    $('results').classList.remove('show'); $('q').blur();
    if (CnName.has(this._lastQ) && !CnName.has(p.name) && p.ll && (p.zh || p.cn)) CnName.learn(this._lastQ, p.name, p.ll);   // 中文搜过、选了这个：记住，下次一打就有
    this.preview(p.zh ? CnName.label(p.zh, p.name) : p.name, p.ll, p.sub, p.info);
    try { Places.learn(p, this._lastQ); } catch (e) {}   // 学起来：这几个字 → 这个地方
  },

  /* ---------- 路线 ---------- */
  async preview(name, ll, sub, info) {
    GoCount.stop(); try { Arrive.close(); } catch (e) {}
    Places.addRecent({ name, sub: sub || '', ll }, info);
    const f = GPSS.fix; if (!f && !this.origin) { toast('还没有定位，无法规划路线'); return; }
    this.dest = { name, ll, sub: sub || '', info: info || null }; Places.renderFav(); this.setState('preview');
    PlaceCard.show(this.dest);
    $('rpName').textContent = name; $('rpSum').textContent = '正在规划路线…'; $('rpGo').classList.add('dis');
    $('pvName').textContent = name; $('pvHead').textContent = this.fromShare ? '手机发来的目的地' : '路线预览';
    MapView.setDest(ll); MapView.setRoutes([], 0); try { AltRoutes.clear(); } catch (e) {} this.routes = []; $('rpOpts').innerHTML = '';
    await this.plan(true);
  },
  /* 规划（或按「避开收费」重新规划）：最多 3 条，地图上灰色是备选，点一下切换 */
  async plan(fit) {
    const d = this.dest, fx = GPSS.fix, f = this.origin ? { lat: this.origin.ll[0], lng: this.origin.ll[1] } : fx; if (!f || !d) return;   // 起点：自己选的地方，或我现在的位置
    this.paintFrom();
    const seq = this._seq = (this._seq || 0) + 1;
    $('rpSum').textContent = '正在规划路线…'; $('rpGo').classList.add('dis');
    try {
      const list = await Routing.plan([f.lat, f.lng], d.ll, { avoidToll: !!CFG.avoidToll });
      if (seq !== this._seq || this.dest !== d) return;
      this.routes = list; this.choose(0);
      $('rpGo').classList.remove('dis');
      Shortcuts.offer([f.lat, f.lng], d.ll, list[0], { avoidToll: !!CFG.avoidToll }).then(r => {   // 常走捷径：多一个选项（慢慢来，先显示原来的）
        if (!r || seq !== this._seq || this.dest !== d || this.state !== 'preview') return;
        this.routes = this.routes.concat([r]); this.choose(this.sel || 0);
      });
      if (fit) RouteCam.fit();                                            // 镜头只对准选中的那条（route-preview.js）
    } catch (e) {
      if (seq !== this._seq) return;
      $('rpSum').textContent = '规划失败：' + (navigator.onLine === false ? '没有网络' : '服务器不可用或找不到可行驶路线');
    }
  },
  choose(i) {
    const rt = this.routes[i]; if (!rt) return;
    this.sel = i; this.setRoute(rt);
    MapView.setRoutes(this.routes.map(r => r.pts), i, k => { this.choose(k); RouteCam.fit(); });   // 点地图上的灰色备选：换过去，镜头跟着对准
    try { AltRoutes.paint(this.routes, i, null, k => { this.choose(k); RouteCam.fit(); }, true); } catch (e) {}
    const fastest = Math.min(...this.routes.map(r => r.duration)), shortest = Math.min(...this.routes.map(r => r.distance));
    const tags = r => [r.shortcut ? '你的捷径 · 走过 ' + r.shortcut.n + ' 次' : '', r.duration === fastest && this.routes.length > 1 ? '最快' : '', r.distance === shortest && this.routes.length > 1 ? '最短' : '', !r.toll ? '无收费' : ''].filter(Boolean);
    // 三条路线并排：分钟（大字）、公里 · 塞车、过路费；「最快 / 最短 / 捷径」是顶上的小标签
    const dur = r => { const m = Math.round(r.duration / 60); return m < 60 ? m + '<small>分钟</small>' : Math.floor(m / 60) + '<small>小时</small>' + (m % 60 ? (m % 60) + '<small>分</small>' : ''); };
    $('rpOpts').style.setProperty('--n', Math.max(1, Math.min(3, this.routes.length)));
    $('rpOpts').innerHTML = this.routes.slice(0, 3).map((r, k) => '<button class="ropt' + (k === i ? ' on' : '') + '" data-ro="' + k + '"><div class="tg">' + tags(r).filter(t => t !== '无收费').map(t => '<em' + (/捷径/.test(t) ? ' class="sc"' : '') + '>' + t.replace(/ · 走过.*/, '') + '</em>').join('') + '</div>'
      + '<b>' + dur(r) + '</b><span>' + fmtDist(r.distance) + (r.delay > 120 ? ' · 塞车 +' + Math.round(r.delay / 60) + ' 分' : r.shortcut && r.shortcut.saved > 30 ? ' · 省 ' + Math.round(r.shortcut.saved / 60) + ' 分' : '') + '</span>'
      + (r.toll ? '<i class="tl">' + esc(Toll.text(r.tollEst) || '有收费') + '</i>' : '<i class="tl free">不收费</i>') + '<i class="wz" data-wzr="' + k + '"></i></button>').join('');
    try { Waze.badges(); Waze.preview(); } catch (e) {}
    $('rpAvoid').classList.toggle('on', !!CFG.avoidToll); $('rpAvoid').textContent = CFG.avoidToll ? '已避开收费' : '避开收费';
    $('rpRoad').textContent = rt.tollRoads && rt.tollRoads.length ? '经 ' + rt.tollRoads.join('、') : '';
    $('rpSum').textContent = fmtDist(rt.distance || this.total) + ' · ' + fmtDur(rt.duration) + ' · ' + fmtClock(new Date(Date.now() + rt.duration * 1000)) + ' 到达' + (rt.src === 'tomtom' ? ' · 含路况' : '');
  },
  setRoute(rt) {
    this.pts = rt.pts;
    this.route = rt; this.duration = rt.duration;
    this.cum = [0];
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + haversine(this.pts[i - 1], this.pts[i]));
    this.total = this.cum[this.cum.length - 1] || rt.distance;
    try { TurnPeek.reset(true); } catch (e) {}                          // 新路线：先回到平常的转弯卡
    this.steps = rt.steps.length ? rt.steps : [{ at: 0, maneuver: { type: 'depart' }, name: '' }];
    this.stepStart = this.steps.map(s => s.at);
    this.progress = 0; this.off = 0; this.spoken = {}; this.done = 0;
    // TomTom 的分段（按折线点编号）→ 换成沿线米数
    const at = i => this.cum[Math.max(0, Math.min(this.cum.length - 1, i))] || 0;
    this.jams = (rt.jams || []).map(j => ({ from: at(j.a), to: at(j.b), mag: j.mag, closed: j.closed, pts: this.pts.slice(j.a, j.b + 1) })).filter(j => j.pts.length > 1);
    this.lanes = (rt.lanes || []).map(l => ({ from: at(l.a), to: at(l.b), lanes: l.lanes }));
    this.limits = (rt.limits || []).map(l => ({ from: at(l.a), to: at(l.b), kmh: l.kmh }));
    this._jamN = -1; this.paintJams();
  },
  /* 自己设起点：路线卡上「起点：…」 */
  paintFrom() { const b = $('rpFrom'); if (!b) return; b.textContent = '起点：' + (this.origin ? this.origin.name : '我的位置') + ' · 更改'; b.classList.toggle('set', !!this.origin); },
  pickFrom() {
    const go = () => PlacePick.start('start');
    if (!this.origin) { go(); return; }
    Ask.show('起点', this.origin.name, [{ t: '换一个起点', row: true, run: go }, { t: '用我的位置', pri: true, row: true, run: () => { this.origin = null; this.plan(true); } }]);
  },
  start() {
    GoCount.stop();
    if (!this.route) return;
    // 起点不是你现在的位置：问你要改从现在的位置出发，还是用演示模式从那个起点开（看路线、测收费站都方便）
    if (this.origin && !this._fromOK) {
      Ask.show('起点不是你现在的位置', '起点：' + this.origin.name, [
        { t: '改从我的位置出发', row: true, run: () => { this.origin = null; this.plan(true); toast('改从你现在的位置规划，规划好再按开始导航', 3000); } },
        { t: '用演示模式从起点开', pri: true, row: true, run: () => { this._fromOK = true; this.start(); this._fromOK = false; setTimeout(() => GPS.drive(true), 300); } }]);
      return;
    }
    if (typeof Nearby !== 'undefined' && Nearby.cat) Nearby.clear();
    MapView.setRoutes([this.pts], 0); try { MapView.setAltLabels && MapView.setAltLabels([]); } catch (e) {}      // 开始导航：先只留选中的那条（备选 25 秒后从现在的位置重新算）
    this.setState('active'); try { AltRoutes.begin(true); } catch (e) {} MapView.setNavTilt(true, CFG.navTilt !== false); MapView.follow(true); MapView.setHeadingUp(CFG.headingUp);
    { const pts = this.pts; setTimeout(() => { try { OfflineTiles.prefetchRoute(pts); } catch (e) {} }, 4000); }   // 沿路地图先抓下来（没网也有）
    if (document.body.dataset.page === 'map') Pages.go('home');                                 // 开始导航回主页，和 Tesla 一样
    this._prevSplit = null;
    if (!document.body.classList.contains('embedded') && Split.get() < Split.MAX) { this._prevSplit = Split.get(); Split.temp(Split.MAX); }   // 地图自动展开到上限 70%（和手拉一样）
    this.via = null; this.next = null; this.legBusy = false; this.paintStops(); this.parkAsked = false; Rain.check(true); setTimeout(() => { try { HomeHint.run(); } catch (e) {} }, 6000); setTimeout(() => { FuelMap.refresh(true); Incidents.spoken = {}; Incidents.closedSeen = {}; Incidents.refresh(true); }, 800);
    if (CFG.demo) { GPS.drive(true); toast('演示模式：车会沿路线自己开（⋯ 里可调倍速、模拟开错路）', 3200); }
    setTimeout(() => { try { const b = Toll.osmBooths(); NavLog.add('toll', '已知收费站：OSM ' + Tolls.near.length + ' 个、TomTom ' + (Tolls.tt || []).length + ' 个' + (b.length ? '（最近：' + b.map(z => [z, GPSS.fix ? haversine([GPSS.fix.lat, GPSS.fix.lng], z.ll) : 0]).sort((x, y) => x[1] - y[1]).slice(0, 2).map(x => x[0].name + ' ' + (x[1] / 1000).toFixed(1) + ' 公里').join('、') + '）' : '')); } catch (e) {} }, 6000);
    try { Arrive.begin(); } catch (e) {}
    try { Waze.onStart(); NavPlus.reset(); NavLog.begin(this.dest && this.dest.name, (this.total / 1000).toFixed(1), Math.round((this.duration || 0) / 60), !!(window.NavTest && NavTest.on)); } catch (e) {}
    this.update(); this.say('开始导航，全程 ' + fmtDist(this.total));
  },
  end(quiet) {
    GoCount.stop();
    try { TurnPeek.reset(true); } catch (e) {}
    if (!PlacePick.keepNav) this.origin = null;                       // 结束 / 取消：起点回到我的位置
    try { if (this.state === 'active') NavLog.end(quiet ? '到达 / 自动结束' : '手动结束'); } catch (e) {}
    if (window.NavTest && NavTest.on) setTimeout(() => NavTest.finish(), 50);
    if (this.state === 'active' && this._prevSplit != null) { Split.temp(this._prevSplit); this._prevSplit = null; }   // 导航结束：地图恢复导航前的样子
    try { AltRoutes.clear(); } catch (e) {}
    this.setState('idle'); this.dest = null; this.route = null; this.pts = null; this.steps = []; MapView.setNavTilt(false);
    if (window.NavMenu) NavMenu.close(); if (GPS.driving()) GPS.drive(false);
    this.via = null; this.next = null; this.legBusy = false; this.paintStops(); Park.hide(); try { ArrivePhoto.hide(); Highway.hide(); $('turnSign').classList.remove('show'); $('destSide').className = 'ds'; $('destSide').dataset.s = ''; } catch (e) {} Rain.clear(); NavSheet.close(); MapView.setPois(null); setTimeout(() => { FuelMap.key = null; FuelMap.lastQ = 0; FuelMap.refresh(true); Incidents.refresh(true); }, 500);
    this.jams = []; this.lanes = []; this.limits = []; this.routeLimit = null; this._jamN = -1; this.paintJams(); $('turnLanes').classList.remove('show');
    MapView.setDest(null); MapView.setRoutes([], 0); this.routes = []; $('rpOpts').innerHTML = '';
    try { Waze.clear(); } catch (e) {}
    if (!quiet) toast('已结束导航');
  },
  /* 目的地在路的哪一边：TomTom 直接给；OSRM 看「到达」的方向；都没有就用路线最后一段和目的地的位置算 */
  destSideOf() {
    const rt = this.route || {}; if (rt.destSide) return rt.destSide;
    const last = this.steps[this.steps.length - 1] || {}, mo = (last.maneuver || {}).modifier || '';
    if (/left/.test(mo)) return 'L'; if (/right/.test(mo)) return 'R';
    const P = this.pts, d = this.dest && this.dest.ll; if (!P || P.length < 2 || !d) return '';
    const a = P[P.length - 2], b = P[P.length - 1]; if (haversine(b, d) < 8) return '';
    const kx = Math.cos(b[0] * D2R), cross = ((b[1] - a[1]) * kx) * (d[0] - b[0]) - (b[0] - a[0]) * ((d[1] - b[1]) * kx);
    return cross > 0 ? 'L' : 'R';
  },
  /* 途经点（A，实心旗）和下一站（B，半透明旗 + 半透明路线） */
  paintStops() {
    const list = [];
    if (this.via) list.push({ ll: this.via.ll, label: this.via.name, kind: 'a' });
    if (this.next) list.push({ ll: this.next.ll, label: this.next.name, kind: 'b' });
    if (MapView.setStops) MapView.setStops(list, ICONS.flag);
    if (MapView.setNextLeg) MapView.setNextLeg(this.next && this.next.pts);
    this.stopText();
  },
  stopText() {                                             // 导航条 / 行程卡上的「途经 … / 之后 → …」
    const dn = this.dest ? this.dest.name : '';
    $('etaStop').textContent = this.state !== 'active' ? '' : this.via ? '途经 ' + this.via.name + ' · ' + fmtDist(Math.max(0, alongRoute(this.via.ll)[0] - (this.done || 0))) : this.next ? '之后 → ' + this.next.name : '';
    $('tcDest').textContent = this.via ? '经 ' + this.via.name + ' → ' + dn : this.next ? dn + ' → 之后 ' + this.next.name : dn;
  },
  /* 到达目的地，还有「下一站」：不结束，接着导航过去 */
  async legNext() {
    const n = this.next; this.next = null;
    if (CFG.arriveChime !== false && NavSnd.chimes()) chime('arrive');
    this.say('已到达' + this.dest.name + '，继续前往' + n.name); toast('已到达 ' + this.dest.name + '，继续前往 ' + n.name, 4000);
    this.dest = { name: n.name, ll: n.ll, sub: n.sub || '', info: n.info || null }; MapView.setDest(n.ll);
    this.parkAsked = false; Park.hide(); this.paintStops();
    if (n.rt) { this.setRoute(n.rt); MapView.setRoutes([this.pts], 0); MapView.setNavTilt(true, CFG.navTilt !== false); this.update(); return; }
    this.legBusy = true;
    try { await this.reroute(true); } finally { this.legBusy = false; }
  },
  /* 路线上的塞车段：地图上盖在蓝线上（橙 = 慢、红 = 塞），行程卡进度条上也标出来；走过的段去掉 */
  paintJams() {
    const left = (this.jams || []).filter(j => j.to > (this.done || 0));
    if (left.length === this._jamN) return; this._jamN = left.length;
    if (MapView.setJams) MapView.setJams(left);
    const T = this.total || 1;
    $('tcJams').innerHTML = left.map(j => '<b class="' + (j.mag >= 3 || j.closed ? 'r' : '') + '" style="left:' + (100 * j.from / T).toFixed(2) + '%;width:' + Math.max(0.8, 100 * (j.to - j.from) / T).toFixed(2) + '%"></b>').join('');
  },
  /* 车道指引：前方 700 米内有车道信息就显示 */
  paintLanes(done) {
    const L = (this.lanes || []).find(l => l.from >= done - 5 && l.from - done < 700);
    const el = $('turnLanes');
    if (!L) { if (el.classList.contains('show')) { el.classList.remove('show'); el.innerHTML = ''; } return; }
    const key = L.from + '|' + L.lanes.length; if (el.dataset.k === key && el.classList.contains('show')) return;
    const MOD = { STRAIGHT: 'straight', LEFT: 'left', RIGHT: 'right', SLIGHT_LEFT: 'slight left', SLIGHT_RIGHT: 'slight right', SHARP_LEFT: 'sharp left', SHARP_RIGHT: 'sharp right', U_TURN_LEFT: 'uturn', U_TURN_RIGHT: 'uturn' };
    el.innerHTML = L.lanes.map(l => { const d = l.follow || l.dirs[0] || 'STRAIGHT'; return '<i class="' + (l.follow ? 'go' : '') + '"><svg viewBox="0 0 24 24">' + this.arrow('turn', MOD[d] || 'straight') + '</svg></i>'; }).join('');
    el.dataset.k = key; el.classList.add('show');
  },
  setState(s) {
    this.state = s; document.body.dataset.nav = s === 'idle' ? '' : s === 'active' ? 'on' : 'preview'; if (s !== 'preview') this.fromShare = false; if (window.Peek) Peek.update();
    if (s === 'active') setTimeout(() => this.hereLimits(), 1500);
  },
  /* 导航开始 / 重新规划：向 HERE 拿整条路的限速，当成路段交给 SpeedLimit（TomTom 路线没给限速的地方用得到） */
  hereLimits() {
    const f = GPSS.fix, d = this.dest; if (!HERE.on() || !f || !d || this.state !== 'active') return;
    const key = d.ll.join(','); if (this._hl === key && Date.now() - this._hlAt < 600000) return; this._hl = key; this._hlAt = Date.now();
    HERE.limits([f.lat, f.lng], d.ll).then(ways => { if (!ways.length) return; SpeedLimit.ways = ways.concat(SpeedLimit.ways.filter(w => !String(w.id).startsWith('here-'))).slice(0, 800); }).catch(() => {});
  },

  /* ---------- 逐向指引 ---------- */
  update() {
    if (this.state !== 'active' || !this.pts || !GPSS.fix || this.legBusy) return;
    const here = [GPSS.fix.lat, GPSS.fix.lng];
    // 找最近的路段（量到线段本身，不是折点 —— 高速上折点可能隔几百米；只在当前进度附近往前找，避免折返路线误判）
    const P = this.pts, kx = Math.cos(here[0] * D2R) * 111320, ky = 110540;
    const seg = (i) => {                                    // 点到第 i 段（P[i]→P[i+1]）的距离和沿线位置
      const ax = P[i][1] * kx, ay = P[i][0] * ky, bx = P[i + 1][1] * kx, by = P[i + 1][0] * ky, px = here[1] * kx, py = here[0] * ky;
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
      return [Math.hypot(ax + dx * t - px, ay + dy * t - py), this.cum[i] + (this.cum[i + 1] - this.cum[i]) * t];
    };
    let bi = this.progress, bd = 1e12, done = this.cum[bi] || 0;
    const scan = (a, b) => { for (let i = a; i < b; i++) { const r = seg(i); if (r[0] < bd) { bd = r[0]; bi = i; done = r[1]; } } };
    if (P.length < 2) { bd = haversine(here, P[0]); }
    else {
      scan(Math.max(0, this.progress - 5), Math.min(P.length - 1, this.progress + 400));
      if (bd > 120) scan(0, P.length - 1);
    }
    this.progress = bi; this.done = done;
    try { Shortcuts.track(here, bd, done); } catch (e) {}
    const remain = Math.max(0, this.total - done);
    this.paintJams(); this.paintLanes(done);
    const lim = (this.limits || []).find(l => done >= l.from && done < l.to); this.routeLimit = lim ? lim.kmh : null;
    // 偏离路线 → 重新规划
    // 偏离判断：离路线 > 45 米；而且（离得很远 > 120 米 / 车速慢方向不准 / 车头方向和这段路线差 > 45°）才算；连续 2 次定位才重新规划
    // 车头方向和路线一致（平行的路、定位飘了一下）先不算，真的走错了通常 120 米内方向就会对不上
    // 偏离判断（小路也要认得出来）：
    // · 离路线超过 30 米（GPS 不准时放宽到「误差 + 15 米」）就开始算；超过 60 米、或车头方向和路线差 25° 以上 → 马上算走错
    // · 方向差不多（可能是旁边平行的小路，也可能是 GPS 飘）：持续 6 秒以上还在外面 → 算走错（GPS 飘通常几秒就回来）
    const acc = GPSS.fix.accuracy && isFinite(GPSS.fix.accuracy) ? GPSS.fix.accuracy : 10, offLim = Math.max(30, Math.min(60, acc + 15));
    if (bd > offLim) { if (!this.offSince) this.offSince = Date.now(); } else this.offSince = 0;
    let away = bd > offLim;
    if (away && bd <= 60 && P.length > 1 && GPSS.fix.heading != null && isFinite(GPSS.fix.heading) && GPSS.fix.speed != null && GPSS.fix.speed * 3.6 > 8) {
      const sj = Math.max(0, Math.min(bi, P.length - 2));
      if (angDiff(bearing(P[sj], P[sj + 1]), GPSS.fix.heading) <= 25 && Date.now() - this.offSince < 6000) away = false;
    }
    this.off = away ? this.off + 1 : 0;
    if (this.off >= 2 && Date.now() - this.lastReroute > 15000) {
      this.lastReroute = Date.now(); this.off = 0; toast('偏离路线，重新规划…'); try { NavLog.add('off', '离路线 ' + Math.round(bd) + ' 米'); } catch (e) {} this.reroute(); return;
    }
    if (this.via && haversine(here, this.via.ll) < 60) {          // 到了途经点：继续去终点
      const n = this.via.name; this.via = null; this.paintStops(); toast('已到达途经点 ' + n + '，继续前往 ' + this.dest.name, 3500); this.say('已到达途经点'); this.reroute(true); return;
    }
    Rain.check(false);
    if (remain < 1300 && !this.parkAsked) { this.parkAsked = true; Park.near(this.dest.ll, true); }
    if (remain < 30) { try { Shortcuts.arrive(here); } catch (e) {} }
    if (remain < 30 && this.next) { this.legNext(); return; }
    if (remain < 30) { if (CFG.arriveChime !== false && NavSnd.chimes()) chime('arrive'); const side = this.destSideOf(), dest = this.dest; this.say('已到达目的地' + (side ? '，在' + (side === 'L' ? '左边' : '右边') : '')); try { Arrive.done(dest, side); } catch (e) { toast('已到达 ' + dest.name, 4000); } this.end(true); try { Arrive.pin(); } catch (e) {} return; }
    // 当前处于哪一步，下一步动作在哪
    let si = 0; for (let i = 0; i < this.stepStart.length; i++) if (this.stepStart[i] <= done + 1) si = i;
    const next = this.steps[si + 1] || this.steps[si];
    const distTo = Math.max(0, (this.stepStart[si + 1] != null ? this.stepStart[si + 1] : this.total) - done);
    const m = next.maneuver || {};
    this.curStep = si; MapView.setNextTurn(distTo);
    const isVia = m.type === 'arrive' && si + 1 < this.steps.length - 1;   // 中途的「到达」= 途经点
    const realR = (isVia ? '到达途经点' : this.text(m.type, m.modifier, m.exit)) + (next.name ? ' · ' + next.name : '');
    // 路牌（出口号码 → 往哪里）：3 公里内才显示
    const sign = next.sign && distTo < 3000 ? next.sign : '';
    // 转弯卡：平时显示下一个路口；左滑看后面的路口时显示那个路口（灰色卡），距离还是跟着车实时变
    const pk = TurnPeek.k > 0 ? TurnPeek.step(si) : null;
    const cs = pk ? pk.st : next, cm = cs.maneuver || {}, cd = pk ? pk.dist : distTo;
    const cVia = cm.type === 'arrive' && (pk ? pk.i : si + 1) < this.steps.length - 1;
    const cSign = cs.sign && cd < 3000 ? cs.sign : '';
    $('turnIc').innerHTML = this.arrow(cm.type, cm.modifier);
    $('turnD').textContent = fmtDist(cd);
    $('turnR').textContent = (cVia ? '到达途经点' : this.text(cm.type, cm.modifier, cm.exit)) + (cs.name ? ' · ' + cs.name : '');
    $('turn').classList.toggle('peek', !!pk); $('turn').classList.toggle('soon', !pk && distTo < 200 && m.type !== 'depart'); $('turnPk').textContent = pk ? (TurnPeek.k === 1 ? '下下个路口' : '第 ' + (TurnPeek.k + 1) + ' 个路口') : '';
    if ($('turnSign').textContent !== (pk ? cSign : sign)) { $('turnSign').textContent = pk ? cSign : sign; $('turnSign').classList.toggle('show', !!(pk ? cSign : sign)); }
    this.curRoad = (this.steps[si] || {}).name || '';
    // 目的地在左边 / 右边：剩 800 米开始显示图标（关了语音也看得到），400 米说一次
    const side = remain < 800 && !this.next ? this.destSideOf() : '';
    if ($('destSide').dataset.s !== side) {
      $('destSide').dataset.s = side; $('destSide').className = 'ds' + (side ? ' show ' + side : '');
      $('destSide').innerHTML = side ? '<svg viewBox="0 0 24 24">' + ICONS.dside + '</svg>目的地在' + (side === 'L' ? '左边' : '右边') : '';
    }
    try { ArrivePhoto.tick(remain, side); Highway.tick(done); NavPlus.tick(remain); } catch (e) {}
    // ETA
    const spd = GPSS.fix.speed != null && GPSS.fix.speed > 3 ? GPSS.fix.speed : null;
    const eta = NavPlus.eta(remain);                                // 有最近查到的实时路况就用它，不然按原来的路线时间比例
    $('etaT').textContent = fmtClock(new Date(Date.now() + eta * 1000));
    $('etaS').innerHTML = numHtml(fmtDist(remain) + ' · ' + fmtDur(eta));          // 文字不变（语音读的是 textContent），数字单独放大
    $('hEtaT').innerHTML = esc($('etaT').textContent).replace(/^(上午|下午)\s*/, '<small>$1</small>'); $('hEtaS').innerHTML = numHtml(fmtDist(remain) + ' · ' + fmtDur(eta)); HEta.fit();
    // 车辆页的行程卡（地图收起时看）：下一个转弯 + 到达时间 + 剩余 + 进度
    $('tcTurnIc').innerHTML = this.arrow(m.type, m.modifier); $('tcTurnD').textContent = fmtDist(distTo); $('tcTurnR').textContent = sign || realR;   // 行程卡永远是真正的下一个路口
    if (side) $('tcTurnR').insertAdjacentHTML('beforeend', '<b class="ds">· 目的地在' + (side === 'L' ? '左边' : '右边') + '</b>');
    $('tcTurn').classList.toggle('soon', distTo < 200 && m.type !== 'depart');
    $('tcEta').textContent = $('etaT').textContent; this.stopText();
    $('tcRem').textContent = fmtDur(eta) + ' · ' + fmtDist(remain);
    $('tcProgI').style.transform = 'scaleX(' + (this.total ? Math.min(1, done / this.total) : 0).toFixed(4) + ')';
    // 不能重新规划（没网）而且离开了路线：转弯卡显示「回到原路线」，箭头指向最近的路线点
    if (bd > 60 && this.rerouteFail && Date.now() - this.rerouteFail < 300000) {
      const tgt = P[Math.min(P.length - 1, bi + 1)], hd = GPSS.fix.heading;
      const rel = hd != null && isFinite(hd) ? ((bearing(here, tgt) - hd + 540) % 360) - 180 : 0;
      const mod = Math.abs(rel) > 150 ? 'uturn' : rel < -30 ? 'left' : rel > 30 ? 'right' : 'straight';
      $('turnIc').innerHTML = this.arrow('turn', mod); $('turnD').textContent = fmtDist(bd); $('turnR').textContent = '回到原路线' + (mod === 'uturn' ? '（掉头）' : '');
      return;
    }
    // 语音提醒：按车速提前（高速上 2 公里、1 公里、500 米；市区 400 米），快到时再说一次（大约 7 秒前）
    if (m.type !== 'depart') {
      const v = Math.max(GPSS.fix.speed || 0, 0), fast = v * 3.6 > 70 || Highway.onHighway();
      const near = Math.max(120, Math.min(260, v * 7)), bands = fast ? [2000, 1000, 500] : [400];
      const say1 = (k, t) => { if (this.spoken[si + '|' + k]) return false; this.spoken[si + '|' + k] = 1; this.say(t); return true; };
      const what = this.text(m.type, m.modifier, m.exit) + (next.name && m.type !== 'arrive' ? '，进入 ' + next.name : '');
      if (m.type === 'arrive') {
        // 到达：只在前面说一次（连左右边），真正到了再说「已到达」
        if (distTo < 400 && distTo > 40) say1('ar', fmtDist(Math.round(distTo / 50) * 50) + '后到达目的地' + (side ? '，在' + (side === 'L' ? '左边' : '右边') : ''));
      } else if (distTo < near) {
        if (!this.spoken[si + '|n']) { if (CFG.turnChime !== false && NavSnd.chimes()) chime('turn'); say1('n', what); }
      } else {
        const b = bands.filter(x => distTo <= x && distTo > near + 60).pop();   // 最近的那一档
        if (b != null && !this.spoken[si + '|' + b]) {
          // 跳过已经过了的大档（例如一开始就只剩 800 米，就不补说 2 公里）
          bands.forEach(x => { if (x > b) this.spoken[si + '|' + x] = 1; });
          if (NavSnd.mode() === 'chime' && CFG.turnChime !== false) chime('far');
          say1(b, (distTo >= 1000 ? '前方' + fmtDist(Math.round(distTo / 100) * 100) : fmtDist(Math.round(distTo / 50) * 50) + '后') + what);   // 说实际距离（例如 1.5 公里），不是档位
        }
      }
    }
  },
  async reroute(quiet) {
    const f = GPSS.fix, ll = this.dest.ll;
    try {
      const list = await Routing.plan([f.lat, f.lng], ll, { avoidToll: !!CFG.avoidToll, via: this.via ? this.via.ll : null });
      if (this.state !== 'active' || !list.length) return;
      this.rerouteFail = 0; try { NavLog.add('reroute', '成功 · ' + (list[0].distance / 1000).toFixed(1) + ' 公里'); } catch (e) {}
      this.setRoute(list[0]); MapView.setRoutes([this.pts], 0); try { AltRoutes.alts = []; MapView.setAltLabels && MapView.setAltLabels([]); AltRoutes.begin(); } catch (e) {} if (!quiet) this.say('已重新规划路线');
      Rain.check(true);
    } catch (e) {
      // 没网（或路线服务器连不上）：不要每 15 秒弹一次；2 分钟提醒一次，转弯卡改成引导你回到原路线；有网马上自动重算
      this.rerouteFail = Date.now(); try { NavLog.add('rerr', (navigator.onLine === false ? '没有网络 ' : '') + String(e && e.message || e).slice(0, 80)); } catch (x) {}
      if (!this.failToldAt || Date.now() - this.failToldAt > 120000) { this.failToldAt = Date.now(); toast(navigator.onLine === false ? '没有网络，暂时不能重新规划：请回到蓝色路线' : '路线服务器连不上，请先回到蓝色路线', 4500, 'warn'); this.say('暂时不能重新规划，请回到原路线'); }
    }
  },
  text(type, mod, exit) {
    const dir = { 'left': '左转', 'right': '右转', 'slight left': '向左前方行驶', 'slight right': '向右前方行驶', 'sharp left': '向左后方急转', 'sharp right': '向右后方急转', 'straight': '直行', 'uturn': '掉头' }[mod] || '';
    switch (type) {
      case 'depart': return '出发';
      case 'arrive': return '到达目的地';
      case 'roundabout': case 'rotary': return exit ? '进入环岛，从第 ' + exit + ' 个出口出' : '进入环岛';
      case 'exit roundabout': case 'exit rotary': return '驶出环岛';
      case 'merge': return '汇入' + (dir ? '，' + dir : '');
      case 'on ramp': return '驶入匝道';
      case 'off ramp': return '驶出匝道';
      case 'fork': return mod && mod.includes('left') ? '靠左行驶' : '靠右行驶';
      case 'end of road': return dir || '前方道路尽头转弯';
      case 'continue': return dir || '继续直行';
      default: return dir || '直行';
    }
  },
  arrow(type, mod) {
    if (type === 'arrive') return ICONS.flag;
    if (mod === 'uturn') return '<path d="M8 20V9a4 4 0 0 1 8 0v4M12 10l4 4 4-4"/>';
    if (type === 'roundabout' || type === 'rotary') return '<circle cx="12" cy="14" r="4"/><path d="M12 10V3M9 5l3-3 3 3"/>';
    switch (mod) {
      case 'left': return '<path d="M18 20v-8a3 3 0 0 0-3-3H6M10 5L5 9l5 4"/>';
      case 'right': return '<path d="M6 20v-8a3 3 0 0 1 3-3h9M14 5l5 4-5 4"/>';
      case 'slight left': return '<path d="M16 20v-6L9 7M9 12V7h5"/>';
      case 'slight right': return '<path d="M8 20v-6l7-7M15 12V7h-5"/>';
      case 'sharp left': return '<path d="M18 20L7 9M7 15V9h6"/>';
      case 'sharp right': return '<path d="M6 20L17 9M17 15V9h-6"/>';
      default: return '<path d="M12 20V5M6 11l6-6 6 6"/>';
    }
  },
  say(t) {
    try { NavLog.add('say', t); } catch (e) {}
    if (!CFG.voice) return;
    const b = BRIDGE();
    if (b && b.speak) { try { b.speak(t); } catch (e) {} return; }
    try { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(t); u.lang = 'zh-CN'; speechSynthesis.cancel(); speechSynthesis.speak(u); } } catch (e) {}
  }
};
window.addEventListener('online', () => { if (Nav.state === 'active' && Nav.rerouteFail) { Nav.lastReroute = Date.now(); Nav.reroute(); } });   // 网络回来：马上重新规划
GPS.onFix(f => {
  try { Limits.speed(currentSpeed().v); } catch (e) {}
  if (MapView.setPoiMode) { const v = f.speed != null ? f.speed * 3.6 : 0, d = MapView._poiDrv; const drv = CFG.poiDrive !== false && (d ? v > 12 : v > 20); if (drv !== d) { MapView._poiDrv = drv; MapView.setPoiMode({ drive: drv }); } }   // 有一点缓冲，不会在 20 km/h 附近一直切换
  MapView.setMe([f.lat, f.lng], f.heading, f.speed != null ? f.speed * 3.6 : null);
  Nav.update();
  try { SpeedLimit.onFix(f); Cams.onFix(f); } catch (e) {}
  try { Waze.onFix(f); } catch (e) {}
});

/* ---------- 小工具：点到折线的距离 + 那一段的方向；Overpass 查询（两台服务器轮流试） ---------- */
function nearSeg(here, pts) {
  const kx = Math.cos(here[0] * D2R) * 111320, ky = 110540; let best = 1e12, hdg = 0;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][1] * kx, ay = pts[i - 1][0] * ky, bx = pts[i][1] * kx, by = pts[i][0] * ky, px = here[1] * kx, py = here[0] * ky;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
    const d = Math.hypot(ax + dx * t - px, ay + dy * t - py);
    if (d < best) { best = d; hdg = (Math.atan2(dx, dy) / D2R + 360) % 360; }
  }
  return [best, hdg];
}
async function overpassQ(q, ms, srv) {
  const body = 'data=' + encodeURIComponent('[out:json][timeout:' + (srv || 20) + '];' + q);
  let last;
  for (const url of OVERPASS) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms || 20000);
    try {
      const r = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return (await r.json()).elements || [];
    } catch (e) { last = e; } finally { clearTimeout(to); }
  }
  throw last;
}
const angDiff = (a, b) => { const d = Math.abs(((a - b) % 360 + 540) % 360 - 180); return d; };

/* ---------- 叮一声（WebAudio，不用音频文件） ---------- */
/* 提示音（不用音频文件，照特斯拉风格自己合成：短、柔和、像木琴的「叮」）
   over 超速 · cam1 测速第一次 · cam2 测速快到了 · door 车门没关 · turn 快到路口 · arrive 到达 */
function chime(kind) {
  if (kind === true) kind = 'over'; else if (kind === false) kind = 'cam1';
  const N = {                                                   // [频率, 开始秒, 长度秒, 音量]
    over: [[1319, 0, .45, .28], [1760, .13, .55, .26]],
    cam1: [[784, 0, .5, .26], [1047, .2, .6, .26]],
    cam2: [[1397, 0, .25, .32], [1397, .17, .25, .32], [1760, .34, .55, .32]],
    door: [[1047, 0, .4, .26], [784, .22, .55, .26], [1047, .9, .4, .22], [784, 1.12, .55, .22]],
    far: [[988, 0, .5, .15]],                                   // 提示音模式：离路口约 400 米，比 turn 更轻的一声
    turn: [[1175, 0, .6, .2]],
    arrive: [[1047, 0, .5, .24], [1319, .16, .5, .24], [1568, .32, .8, .26]]
  }[kind] || [[880, 0, .5, .25]];
  // 先请系统把音乐调小（渐小），提示声播完再渐渐恢复
  const total = Math.max(...N.map(n => n[1] + n[2])) * 1000;
  let delay = 0.02;
  if (CFG.duckMusic !== false && MEDIA.playing) { const b = BRIDGE(); if (b && b.duck) { try { b.duck(Math.round(total + 700)); delay = 0.28; } catch (e) {} } }
  try {
    const A = chime.ctx || (chime.ctx = new (window.AudioContext || window.webkitAudioContext)());
    if (A.state === 'suspended') A.resume();
    const t0 = A.currentTime + delay, out = A.createGain(); out.gain.value = 1; out.connect(A.destination);
    for (const [f, at, len, vol] of N) {
      const t = t0 + at;
      // 木琴感：基音 + 一个很快消失的高泛音
      for (const [mul, g0, dec] of [[1, vol, len], [4, vol * 0.18, len * 0.25]]) {
        const o = A.createOscillator(), g = A.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(f * mul, t);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(g0, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + dec + 0.05);
      }
    }
  } catch (e) {}
}
/* 马上闭嘴：停掉正在念的话（早安卡关掉、按麦克风时） */
function shutUp() {
  const b = BRIDGE();
  try { if (window.CarAsk) { CarAsk.ttsPend = 0; CarAsk.askN = (CarAsk.askN || 0) + 1; } } catch (e) {}
  try { if (b && b.stopSpeak) b.stopSpeak(); } catch (e) {}
  try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {}
}
/* 接在正在念的话后面念（AI 回答一句一句排队） */
function sayAdd(t) {
  const b = BRIDGE();
  if (b && b.speakAdd) { try { b.speakAdd(t); return; } catch (e) {} }
  try { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(t); u.lang = 'zh-CN'; speechSynthesis.speak(u); } } catch (e) {}
}
/* 试听语音：不管有没有开「语音播报」都念一次 */
function sayNow(t) {
  const b = BRIDGE();
  if (b && b.speakNow) { try { b.speakNow(t); return; } catch (e) {} }
  try { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(t); u.lang = 'zh-CN'; speechSynthesis.cancel(); speechSynthesis.speak(u); } } catch (e) {}
}
