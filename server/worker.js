/* =====================================================================
   Bezza Dash「朋友发送到车」服务器（Cloudflare Worker + 一个 Durable Object）
   · 朋友扫平板上的二维码 → 打开 /s?t=临时码 网页 → 贴地图链接 / 地址 → 发送
   · 平板用 WebSocket 连着，收到马上弹卡片（平板上要按了才会出路线）
   · 安全：
     - 只有平板知道「车钥匙」；车号 = 车钥匙的指纹，没有钥匙就控制不了这台车（平板重装也不会被锁住，换新车号就好）
     - 临时码由平板产生，几个小时后失效，换码后旧码马上不能用
     - 每个临时码一小时最多 30 条，每条最多 2000 个字；只收文字，不收文件
   ===================================================================== */
import { DurableObject } from 'cloudflare:workers';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400'
};
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS } });

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (u.pathname === '/' || u.pathname === '/s') {
      return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:" } });
    }
    if (u.pathname.startsWith('/api/')) {
      // 平板用车钥匙（车号由它算出来）；朋友的网页用二维码里的车号 c
      const key = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '') || u.searchParams.get('k') || '';
      let car = '';
      if (/^\/api\/(token|ws|pull)$/.test(u.pathname)) { if (key.length < 20) return json({ err: 'auth' }, 401); car = (await sha(key)).slice(0, 20); }
      else {
        car = u.searchParams.get('c') || '';
        if (!car && req.method === 'POST') { try { car = (await req.clone().json()).c || ''; } catch (e) {} }
      }
      if (!/^[0-9a-f]{20}$/.test(car)) return json({ err: 'car' }, 400);
      const h = new Headers(req.headers); h.set('X-Car', car);
      return env.CAR.get(env.CAR.idFromName(car)).fetch(new Request(req, { headers: h }));
    }
    return new Response('Not found', { status: 404 });
  }
};

async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const clean = (s, n) => String(s || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, n);

export class Car extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    try { ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); } catch (e) {}
  }

  async tokenOk(t) {
    const tok = await this.ctx.storage.get('tok');
    return tok && typeof t === 'string' && t === tok.t && Date.now() < tok.exp ? tok : null;
  }

  async fetch(req) {
    const u = new URL(req.url), p = u.pathname;
    let body = {};
    if (req.method === 'POST') { try { body = await req.json(); } catch (e) { return json({ err: 'bad' }, 400); } }

    // 平板换临时码（二维码里的那个）
    if (p === '/api/token' && req.method === 'POST') {
      const t = String(body.token || ''), hours = Math.min(24, Math.max(1, +body.hours || 4));
      if (!/^[A-Za-z0-9]{12,48}$/.test(t)) return json({ err: 'bad' }, 400);
      const exp = Date.now() + hours * 3600e3;
      await this.ctx.storage.put('tok', { t, exp });
      await this.ctx.storage.delete('rate');
      return json({ ok: true, exp, car: req.headers.get('X-Car') });
    }

    // 朋友的网页：看看码还有没有效
    if (p === '/api/check') {
      const tok = await this.tokenOk(u.searchParams.get('t'));
      return json(tok ? { ok: true, left: Math.round((tok.exp - Date.now()) / 60000) } : { ok: false });
    }

    // 朋友发送
    if (p === '/api/send' && req.method === 'POST') {
      const tok = await this.tokenOk(body.t);
      if (!tok) return json({ err: 'expired' }, 403);
      const text = clean(body.text, 2000), from = clean(body.from, 30);
      if (!text) return json({ err: 'empty' }, 400);
      const now = Date.now();
      let rate = await this.ctx.storage.get('rate');
      if (!rate || now - rate.since > 3600e3) rate = { since: now, n: 0 };
      if (rate.n >= 30) return json({ err: 'rate' }, 429);
      rate.n++; await this.ctx.storage.put('rate', rate);
      const m = { id: now.toString(36) + Math.random().toString(36).slice(2, 6), at: now, from, text };
      const list = ((await this.ctx.storage.get('msgs')) || []).filter(x => now - x.at < 30 * 60e3).concat(m).slice(-20);
      await this.ctx.storage.put('msgs', list);
      const out = JSON.stringify({ type: 'msg', msgs: [m] });
      let live = 0;
      for (const ws of this.ctx.getWebSockets()) { try { ws.send(out); live++; } catch (e) {} }
      return json({ ok: true, live: live > 0 });
    }

    // 平板连着收消息（WebSocket）；连上时先补发错过的
    if (p === '/api/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return json({ err: 'ws' }, 426);
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      const after = +u.searchParams.get('after') || 0;
      const miss = ((await this.ctx.storage.get('msgs')) || []).filter(x => x.at > after && Date.now() - x.at < 15 * 60e3);
      pair[1].send(JSON.stringify({ type: 'hello', msgs: miss }));
      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    // 后备：没有 WebSocket 时用拉的
    if (p === '/api/pull') {
      const after = +u.searchParams.get('after') || 0;
      return json({ msgs: ((await this.ctx.storage.get('msgs')) || []).filter(x => x.at > after && Date.now() - x.at < 15 * 60e3) });
    }
    return json({ err: 'nf' }, 404);
  }

  async webSocketMessage(ws, msg) { if (msg === 'ping') ws.send('pong'); }
  async webSocketClose(ws, code) { try { ws.close(code, 'bye'); } catch (e) {} }
}

/* ---------- 朋友手机上看到的网页 ---------- */
const PAGE = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>发送到车上</title><style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,"PingFang SC","Noto Sans SC",sans-serif;background:#0d0f12;color:#e9edf2}
.w{max-width:520px;margin:0 auto;padding:22px 16px 40px}h1{font-size:22px;margin:4px 0 2px}p.s{color:#8d96a3;margin:0 0 18px;font-size:14px}
label{display:block;font-size:13px;color:#8d96a3;margin:14px 0 6px}input,textarea{width:100%;background:#171a1f;border:1px solid #2a2f37;border-radius:12px;color:#e9edf2;font:inherit;padding:12px}
textarea{min-height:130px;resize:vertical}.row{display:flex;gap:10px;margin-top:14px}button{flex:1;border:0;border-radius:12px;padding:14px;font:600 16px system-ui,sans-serif;background:#232831;color:#e9edf2}
button.p{background:#3e6ae1;color:#fff}button:disabled{opacity:.5}.msg{margin-top:16px;padding:12px;border-radius:12px;background:#171a1f;display:none}.ok{color:#5fd38d}.bad{color:#ff6b6b}
.tip{color:#8d96a3;font-size:13px;margin-top:20px}</style></head><body><div class="w">
<h1>📍 发送到车上</h1><p class="s" id="st">检查中…</p>
<label for="txt">地点（Google 地图 / Waze 的分享链接、地址、地名或坐标都可以）</label>
<textarea id="txt" placeholder="在 Google 地图或 Waze 点「分享」→「复制链接」，再贴在这里"></textarea>
<div class="row"><button id="paste">📋 贴上</button><button class="p" id="go">发送</button></div>
<label for="from">你的名字（可不填，车上会显示）</label><input id="from" maxlength="30" autocomplete="nickname">
<div class="msg" id="msg"></div>
<p class="tip">车上会先问司机要不要导航，不会自动开始。这个码过几个小时就会失效，到时候再扫一次车上的二维码就可以。</p>
</div><script>
var Q=new URLSearchParams(location.search),t=Q.get('t')||'',c=Q.get('c')||'',$=function(i){return document.getElementById(i)};
try{$('from').value=localStorage.getItem('bzFrom')||''}catch(e){}
function say(s,c){var m=$('msg');m.style.display='block';m.className='msg '+(c||'');m.textContent=s}
function dead(){$('st').textContent='这个二维码已经失效，请重新扫车上的二维码';$('st').className='s bad';$('go').disabled=true}
fetch('/api/check?c='+encodeURIComponent(c)+'&t='+encodeURIComponent(t)).then(function(r){return r.json()}).then(function(j){if(!j.ok)return dead();$('st').textContent='已连上车子 ✓（还有 '+(j.left>=60?Math.round(j.left/60)+' 小时':j.left+' 分钟')+' 有效）'}).catch(function(){$('st').textContent='连不上服务器，检查一下网络'});
$('paste').onclick=function(){if(!navigator.clipboard||!navigator.clipboard.readText){say('这个浏览器不能自动贴上，请长按输入框选「贴上」');return}navigator.clipboard.readText().then(function(s){if(s)$('txt').value=s}).catch(function(){say('没有权限读剪贴板，请长按输入框选「贴上」')})};
$('go').onclick=function(){var s=$('txt').value.trim();if(!s){say('先贴上地点','bad');return}var f=$('from').value.trim();try{localStorage.setItem('bzFrom',f)}catch(e){}
$('go').disabled=true;fetch('/api/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({c:c,t:t,text:s,from:f})}).then(function(r){return r.json()}).then(function(j){$('go').disabled=false;
if(j.ok){say(j.live?'✓ 已发到车上':'✓ 已发出（车上的平板现在没连上，连上后 15 分钟内会收到）','ok');$('txt').value=''}
else if(j.err==='expired'){dead();say('二维码失效了，请重新扫','bad')}else if(j.err==='rate'){say('发太多次了，等一下再发','bad')}else say('发送失败（'+j.err+'）','bad')}).catch(function(){$('go').disabled=false;say('发送失败，检查一下网络','bad')})};
</script></body></html>`;
