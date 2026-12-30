/* เชื่อมแอปกับ Supabase: ล็อกอิน บันทึก ดึงข้อมูลใหม่ และรูป
   หน้าแอปเรียกผ่าน window.claude.use(...) เหมือนเดิม จึงใช้โค้ดหน้าเดียวกันได้ */
{
const C = window.SHOP || {}, url = String(C.url || '').trim().replace(/\/(rest\/v1\/?)?$/, ''), key = String(C.key || '').trim();
const KEEP = 'lunar-session', wait = ms => new Promise(r => setTimeout(r, ms));
const err = (code, message) => Object.assign(new Error(message || code), { code });

/* กันใส่กุญแจผิดชนิด */
let secret = /^sb_secret_/.test(key);
try { if (JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role') secret = true; } catch {}

const css = document.createElement('style');
css.textContent = `#gate{position:fixed;inset:0;z-index:50;background:#4a2a63;color:#fff;display:grid;place-items:center;overflow:auto;padding:max(24px,env(safe-area-inset-top)) 24px 24px}
#gate form,#gate div{width:min(380px,100%);display:grid;gap:14px}#gate h1{font-size:36px;margin-bottom:6px}#gate input{background:#fff!important;color:#2e1a40;border:0!important}
#gate .btn{background:#f8ecc4;color:#2e1a40}#gate [role=alert]{min-height:24px;color:#ffc9d8}
#net{position:fixed;z-index:20;inset:0 0 auto;background:#f8ecc4;color:#2e1a40;text-align:center;font-size:15px;padding:calc(6px + env(safe-area-inset-top)) 14px 6px}#net[hidden]{display:none}`;
document.head.append(css);
const el = (tag, id) => { const x = document.createElement(tag); x.id = id; document.body.append(x); return x; };
const net = el('div', 'net'); net.hidden = true; net.setAttribute('role', 'status');
const gate = html => { let g = document.getElementById('gate') || el('div', 'gate'); g.innerHTML = '<div><h1>Lunar<br>Crystaltale</h1>' + html + '</div>'; return g; };

if (secret) {
  gate('<p>ไฟล์ config.js มี Secret key ซึ่งเปิดข้อมูลร้านได้ทั้งหมด ให้ยกเลิกกุญแจนั้นใน Supabase แล้วใส่ Publishable key แทน</p>');
  window.claude = { use: () => new Promise(() => {}) };
} else if (!url || !key) {
  /* ยังไม่ตั้งค่า: ลองใช้ได้ แต่ข้อมูลอยู่ในเครื่องนี้เท่านั้น */
  net.textContent = 'โหมดทดลอง ข้อมูลอยู่ในเครื่องนี้เท่านั้น'; net.style.position = 'static'; net.hidden = false;
  document.body.prepend(net);
} else {
  let ses = null; try { ses = JSON.parse(localStorage.getItem(KEEP)); } catch {}
  const save = s => { ses = s; try { s ? localStorage.setItem(KEEP, JSON.stringify(s)) : localStorage.removeItem(KEEP); } catch {} };
  const hit = async (path, o = {}) => {
    const ab = new AbortController(), t = setTimeout(() => ab.abort(), o.ms || 20000);
    try { return await fetch(url + path, { ...o, signal: ab.signal, headers: { apikey: key, ...o.headers } }); }
    catch { throw err('offline'); } finally { clearTimeout(t); }
  };
  const token = async body => {
    const r = await hit('/auth/v1/token?grant_type=' + (body.refresh_token ? 'refresh_token' : 'password'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.status >= 500 || r.status === 429) throw err('offline');
    if (!r.ok) throw err('login', j.error_code || j.msg);
    save({ a: j.access_token, r: j.refresh_token, x: Date.now() + (j.expires_in || 3600) * 1000 });
  };
  let fresh = null;
  const refresh = () => fresh ??= token({ refresh_token: ses.r }).finally(() => fresh = null);
  const out = () => { save(null); location.reload(); return new Promise(() => {}); };
  const call = async (path, o = {}) => {
    for (let again = 0; ; again++) {
      if (!ses) return out();
      if (ses.x - Date.now() < 60000 || again) try { await refresh(); } catch (e) { if (e.code === 'login') return out(); throw e; }
      const r = await hit(path, { ...o, headers: { ...o.headers, authorization: 'Bearer ' + ses.a } });
      if (r.status === 401 && !again) continue;
      if (r.status >= 500 || r.status === 429) throw err('offline');
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw err(j.message === 'missing' ? 'invalid_argument' : r.status === 402 || r.status === 413 ? 'quota_exceeded' : 'invalid_argument', j.message); }
      return r;
    }
  };
  const rpc = (fn, body) => call('/rest/v1/rpc/' + fn, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());

  const login = () => new Promise(done => {
    gate(`<form><label>อีเมล<input id="g-mail" type="email" autocomplete="username" required></label><label>รหัสผ่าน<input id="g-pass" type="password" autocomplete="current-password" required></label><button class="btn">เข้าร้าน</button><p role="alert"></p></form>`)
      .querySelector('form').onsubmit = async q => {
        q.preventDefault(); const f = q.target, b = f.querySelector('button'), p = f.querySelector('[role=alert]'); b.disabled = true; p.textContent = 'กำลังเข้าร้าน…';
        try { await token({ email: f.querySelector('#g-mail').value.trim(), password: f.querySelector('#g-pass').value }); f.reset(); done(); }
        catch (e) { p.textContent = e.code === 'offline' ? 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่' : 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'; b.disabled = false; }
      };
  });
  const enter = (async () => {
    if (!ses) await login();
    for (;;) try {
      if (await rpc('is_member', {}) === true) { document.getElementById('gate')?.remove(); return true; }
      gate('<p>บัญชีนี้ยังไม่มีสิทธิ์เข้าร้าน เจ้าของร้านต้องเพิ่มชื่อใน Supabase ก่อน</p><button class="btn" id="g-out">ใช้บัญชีอื่น</button>').querySelector('#g-out').onclick = out;
      return new Promise(() => {});
    } catch (e) {
      if (e.code !== 'offline') { gate('<p>เปิดฐานข้อมูลไม่ได้ ตรวจว่ารันไฟล์ supabase.sql แล้ว</p><button class="btn" id="g-out">ลองใหม่</button>').querySelector('#g-out').onclick = () => location.reload(); return new Promise(() => {}); }
      net.textContent = 'ยังเชื่อมต่อไม่ได้ กำลังลองใหม่'; net.hidden = false; await wait(4000); net.hidden = true;
    }
  })();

  /* สำเนาล่าสุดของทุกแถว เลขรุ่น v กันข้อมูลเก่ามาทับข้อมูลใหม่ */
  const rows = new Map, subs = {}; let since = null, loaded = false, waiting = 0, down = false;
  const show = () => { net.textContent = waiting ? 'ออฟไลน์ รอบันทึก ' + waiting + ' รายการ อย่าเพิ่งปิดแอป' : 'ออฟไลน์ ข้อมูลอาจไม่ใช่ล่าสุด'; net.hidden = !down; };
  const take = l => { const ch = new Set; for (const r of l) { const k = r.c + '/' + r.id, o = rows.get(k); if (!o || r.v > o.v) { rows.set(k, r); ch.add(r.c); } if (!since || Date.parse(r.at) > since) since = Date.parse(r.at); } return ch; };
  const emit = c => { const docs = []; for (const r of rows.values()) if (r.c === c && !r.gone) docs.push({ id: r.id, data: () => r.d }); for (const f of subs[c] || []) f({ docs, metadata: { fromCache: false } }); };
  let polling = null;
  const poll = () => polling ??= (async () => {
    const ch = new Set, from = since && new Date(since - 15000).toISOString(); let last = '';
    for (let n = 0; ; n += 1000) {
      const l = await (await call('/rest/v1/items?select=c,id,d,v,gone,at&order=c,id&limit=1000&offset=' + n + (from ? '&at=gte.' + encodeURIComponent(from) : '&gone=is.false'))).json();
      take(l).forEach(c => ch.add(c)); if (l.length < 1000) break;
    }
    if (!loaded) { loaded = true; Object.keys(subs).forEach(emit); } else ch.forEach(emit);
    down = false; show();
  })().catch(() => { down = true; show(); }).finally(() => polling = null);
  const write = async (c, id, op, d) => {
    waiting++;
    try {
      for (let t = 0; ; t++) try { take(await rpc('save_item', { p_c: c, p_id: id, p_op: op, p_d: d || {} })); down = false; break; }
      catch (e) { if (e.code !== 'offline') { setTimeout(() => emit(c), 60); throw e; } down = true; show(); await wait(Math.min(15000, 1500 * (t + 1))); }
    } finally { waiting--; show(); }
  };
  const db = { collection: c => ({
    onSnapshot(f) { (subs[c] ??= []).push(f); if (loaded) setTimeout(() => emit(c)); },
    doc: id => ({ set: d => write(c, id, 'set', d), update: d => write(c, id, 'update', d), delete: () => write(c, id, 'delete') })
  }) };
  const tick = () => { if (!document.hidden) poll(); };
  const start = enter.then(() => { poll(); setInterval(tick, 12000); document.addEventListener('visibilitychange', tick); addEventListener('online', tick); });
  addEventListener('beforeunload', q => { if (waiting) q.preventDefault(); });

  window.IMG = url + '/storage/v1/object/public/photos/';
  window.shopOut = async () => { if (waiting) return false; try { await call('/auth/v1/logout?scope=local', { method: 'POST' }); } catch {} await out(); };
  const can = {
    db, user: { canEdit: async () => true },
    assets: { async upload(blob) { const id = crypto.randomUUID() + '.jpg'; await call('/storage/v1/object/photos/' + id, { method: 'POST', headers: { 'content-type': 'image/jpeg', 'cache-control': 'max-age=31536000' }, body: blob, ms: 60000 }); return { id }; } },
    downloads: { async save({ filename, data }) {
      const f = new File([data], filename, { type: filename.endsWith('.csv') ? 'text/csv' : 'application/json' });
      if (/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] });
      const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    } }
  };
  window.claude = { use: async n => { if (n === 'downloads') return can.downloads; await start; return can[n] ?? null; } };
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
