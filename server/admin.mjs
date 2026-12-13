import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { createDb, createLimiter, REQUEST_STATUSES } from './db.mjs';
import { findService } from '../src/content/services.js';
import { requestTypes } from '../src/integrations/contactValidation.js';

const SESSION_COOKIE = 'tmi_admin';
const SESSION_MS = 12 * 60 * 60 * 1000;
const PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Returns "scrypt$salt$hash" for the ADMIN_PASSWORD_HASH environment variable. */
export function hashAdminPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(String(password), salt, 32);
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export function verifyAdminPassword(password, stored) {
  const [scheme, salt, hash] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const actual = scryptSync(
    String(password ?? ''),
    Buffer.from(salt, 'base64url'),
    expected.length,
  );
  return expected.length > 0 && timingSafeEqual(actual, expected);
}

// Sessions are signed with a key derived from the password hash, so changing the
// password signs everyone out. No extra secret is needed.
const sessionKey = (stored) =>
  createHash('sha256').update(`tmi-admin-session:${stored}`).digest();

function signSession(stored, expires) {
  const sig = createHmac('sha256', sessionKey(stored))
    .update(String(expires))
    .digest('base64url');
  return `${expires}.${sig}`;
}

function validSession(stored, value, time) {
  const [expires, sig] = String(value || '').split('.');
  if (!expires || !sig || Number(expires) < time) return false;
  const expected = Buffer.from(signSession(stored, expires).split('.')[1]);
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const securityHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Frame-Options': 'DENY',
};

export function createAdminHandler({
  env = process.env,
  db = createDb(env),
  now = Date.now,
} = {}) {
  const stored = env.ADMIN_PASSWORD_HASH || '';
  const { limited } = createLimiter({ db, now });

  const json = (status, body, extra = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...securityHeaders,
        'Content-Type': 'application/json',
        ...extra,
      },
    });

  const cookie = (request, value, maxAge) => {
    const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
    return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure}`;
  };

  const signedIn = (request) =>
    validSession(
      stored,
      request.headers
        .get('cookie')
        ?.match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`))?.[1],
      now(),
    );

  // Changes must come from this site (blocks cross-site form posts).
  const sameOrigin = (request) =>
    request.headers.get('origin') === new URL(request.url).origin;

  const shape = (row) => ({
    ...row,
    service_name: findService(row.service_id)?.name || row.service_id,
    request_type_label: requestTypes[row.request_type] || row.request_type,
  });

  return async (request, ip = 'unknown') => {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (path === '/admin' && request.method === 'GET') return adminPage();
    if (!stored || !db)
      return json(503, {
        error: 'Admin is not set up yet. Add ADMIN_PASSWORD_HASH and the Supabase variables.',
      });

    if (path === '/api/admin/login' && request.method === 'POST') {
      if (!sameOrigin(request)) return json(403, { error: 'Forbidden' });
      if (await limited(`admin-login:${ip}`, 10))
        return json(429, { error: 'Too many attempts. Try again in 15 minutes.' });
      const body = await request.json().catch(() => null);
      if (!verifyAdminPassword(body?.password, stored))
        return json(401, { error: 'Wrong password.' });
      return json(
        200,
        { ok: true },
        { 'Set-Cookie': cookie(request, signSession(stored, now() + SESSION_MS), SESSION_MS / 1000) },
      );
    }

    if (path === '/api/admin/logout' && request.method === 'POST') {
      if (!sameOrigin(request)) return json(403, { error: 'Forbidden' });
      return json(200, { ok: true }, { 'Set-Cookie': cookie(request, '', 0) });
    }

    if (!signedIn(request)) return json(401, { error: 'Sign in first.' });

    try {
      if (path === '/api/admin/requests' && request.method === 'GET') {
        const status = url.searchParams.get('status') || '';
        if (status && !REQUEST_STATUSES.includes(status))
          return json(400, { error: 'Unknown status.' });
        const page = Math.max(1, Math.floor(Number(url.searchParams.get('page')) || 1));
        const { rows, total } = await db.listRequests({
          status,
          limit: PAGE_SIZE,
          offset: (page - 1) * PAGE_SIZE,
        });
        return json(200, {
          rows: rows.map(shape),
          total,
          page,
          pageSize: PAGE_SIZE,
          statuses: REQUEST_STATUSES,
        });
      }

      const match = path.match(/^\/api\/admin\/requests\/([^/]+)$/);
      if (match && request.method === 'PATCH') {
        if (!sameOrigin(request)) return json(403, { error: 'Forbidden' });
        if (!UUID.test(match[1])) return json(400, { error: 'Bad id.' });
        const body = await request.json().catch(() => null);
        const patch = {};
        if (body?.status !== undefined) {
          if (!REQUEST_STATUSES.includes(body.status))
            return json(400, { error: 'Unknown status.' });
          patch.status = body.status;
        }
        if (body?.notes !== undefined) {
          if (typeof body.notes !== 'string' || body.notes.length > 2000)
            return json(400, { error: 'Notes must be 2000 characters or fewer.' });
          patch.notes = body.notes;
        }
        if (!Object.keys(patch).length) return json(400, { error: 'Nothing to update.' });
        const row = await db.updateRequest(match[1], patch);
        return row ? json(200, { row: shape(row) }) : json(404, { error: 'Not found.' });
      }
    } catch (error) {
      console.error('[admin] Database request failed', {
        errorType: error?.name || 'unknown',
      });
      return json(502, { error: 'The database could not be reached. Try again.' });
    }
    return json(404, { error: 'Not found.' });
  };
}

function adminPage() {
  const nonce = randomBytes(16).toString('base64');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Requests | Total Mobile Install admin</title>
<style nonce="${nonce}">
:root{--blue:#011a82;--red:#d30103;--line:#d9deef;--muted:#5b6385}
*{box-sizing:border-box}
body{margin:0;font:15px/1.5 'Segoe UI',Helvetica,Arial,sans-serif;color:#0b1033;background:#f5f7fd}
header{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:14px 20px;background:var(--blue);color:#fff}
header h1{margin:0;font-size:18px;font-weight:600}
main{max-width:1200px;margin:0 auto;padding:20px}
button,select,input,textarea{font:inherit}
button{padding:8px 14px;border:0;border-radius:3px;background:var(--red);color:#fff;font-weight:600;cursor:pointer}
button.quiet{background:transparent;color:inherit;border:1px solid currentColor}
button:disabled{opacity:.5;cursor:default}
:focus-visible{outline:2px solid var(--red);outline-offset:2px}
.login{max-width:360px;margin:60px auto;padding:24px;background:#fff;border:1px solid var(--line);border-radius:4px}
.login label,.login input{display:block;width:100%}
.login input{margin:6px 0 14px;padding:10px;border:1px solid var(--line);border-radius:3px}
.bar{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:14px}
.bar select{padding:6px}
.count{color:var(--muted)}
.card{background:#fff;border:1px solid var(--line);border-radius:4px;padding:14px 16px;margin-bottom:12px}
.card h2{margin:0 0 4px;font-size:16px}
.meta{color:var(--muted);font-size:13px;margin-bottom:8px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:4px 16px;margin-bottom:10px}
.grid b{font-weight:600}
.badge{display:inline-block;padding:1px 8px;border-radius:10px;font-size:12px;font-weight:600;background:#e8ecfa;margin-left:6px}
.badge.warn{background:#fde2e2;color:#8a0002}
.edit{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start}
.edit textarea{flex:1 1 280px;min-height:38px;padding:6px;border:1px solid var(--line);border-radius:3px}
.msg{white-space:pre-wrap;background:#f5f7fd;padding:8px;border-radius:3px;margin:0 0 10px}
.error{color:#8a0002}
.pager{display:flex;gap:8px;justify-content:center;margin-top:16px}
[hidden]{display:none!important}
</style>
</head>
<body>
<header><h1>Total Mobile Install: requests</h1><button class="quiet" id="logout" hidden>Sign out</button></header>
<main>
<form class="login" id="login" hidden>
<label for="password">Admin password</label>
<input id="password" type="password" autocomplete="current-password" required>
<button>Sign in</button>
<p class="error" id="login-error" role="alert"></p>
</form>
<section id="app" hidden>
<div class="bar">
<label>Status <select id="status"><option value="">All</option></select></label>
<button class="quiet" id="refresh">Refresh</button>
<span class="count" id="count"></span>
</div>
<p class="error" id="app-error" role="alert"></p>
<div id="list"></div>
<div class="pager"><button class="quiet" id="prev">Previous</button><button class="quiet" id="next">Next</button></div>
</section>
</main>
<script nonce="${nonce}">
(function(){
var $=function(id){return document.getElementById(id)};
var state={page:1,status:'',pageSize:50,total:0};
function el(tag,props,kids){var n=document.createElement(tag);for(var k in props||{}){if(k==='text')n.textContent=props[k];else n.setAttribute(k,props[k])}(kids||[]).forEach(function(c){if(c)n.appendChild(c)});return n}
function api(path,opts){opts=opts||{};opts.headers={'Content-Type':'application/json'};opts.credentials='same-origin';return fetch(path,opts).then(function(r){return r.json().catch(function(){return {}}).then(function(b){b.status=r.status;return b})})}
function show(signedIn){$('login').hidden=signedIn;$('app').hidden=!signedIn;$('logout').hidden=!signedIn;if(!signedIn)$('password').focus()}
function field(label,value,href){if(!value)return null;var v=href?el('a',{href:href,text:value}):document.createTextNode(value);return el('div',{},[el('b',{text:label+': '}),v])}
function card(r){
  var created=new Date(r.created_at).toLocaleString('en-US',{timeZone:'America/Chicago'});
  var title=el('h2',{text:r.full_name});
  title.appendChild(el('span',{class:'badge',text:r.status}));
  if(r.action_clicked)title.appendChild(el('span',{class:'badge warn',text:'Clicked '+r.action_clicked}));
  if(!r.email_sent)title.appendChild(el('span',{class:'badge warn',text:'Email not sent'}));
  var select=el('select',{'aria-label':'Status for '+r.full_name});
  state.statuses.forEach(function(s){var o=el('option',{value:s,text:s});if(s===r.status)o.selected=true;select.appendChild(o)});
  var notes=el('textarea',{'aria-label':'Notes for '+r.full_name,maxlength:'2000',placeholder:'Notes'});notes.value=r.notes||'';
  var save=el('button',{text:'Save'});var saved=el('span',{class:'count',role:'status'});
  save.addEventListener('click',function(){save.disabled=true;saved.textContent='';api('/api/admin/requests/'+r.id,{method:'PATCH',body:JSON.stringify({status:select.value,notes:notes.value})}).then(function(b){save.disabled=false;if(b.status===401)return show(false);saved.textContent=b.row?'Saved':(b.error||'Could not save')})});
  return el('article',{class:'card'},[title,
    el('div',{class:'meta',text:created+' · '+r.request_type_label}),
    el('div',{class:'grid'},[field('Phone',r.phone,'tel:'+r.phone),field('Email',r.email,'mailto:'+r.email),field('Service',r.service_name),field('Vehicle',r.vehicle),field('Location',r.location),field('Preferred date',r.preferred_date)]),
    r.message?el('p',{class:'msg',text:r.message}):null,
    el('div',{class:'edit'},[select,notes,save,saved])]);
}
function load(){
  $('app-error').textContent='';
  api('/api/admin/requests?page='+state.page+(state.status?'&status='+state.status:'')).then(function(b){
    if(b.status===401)return show(false);
    show(true);
    if(!b.rows){$('app-error').textContent=b.error||'Could not load requests.';return}
    state.statuses=b.statuses;state.total=b.total||0;state.pageSize=b.pageSize;
    var sel=$('status');if(sel.options.length===1)b.statuses.forEach(function(s){sel.appendChild(el('option',{value:s,text:s}))});
    var list=$('list');list.textContent='';
    if(!b.rows.length)list.appendChild(el('p',{class:'count',text:'No requests here yet.'}));
    b.rows.forEach(function(r){list.appendChild(card(r))});
    $('count').textContent=state.total+' request'+(state.total===1?'':'s');
    $('prev').disabled=state.page<=1;$('next').disabled=state.page*state.pageSize>=state.total;
  }).catch(function(){$('app-error').textContent='Could not reach the server.'});
}
$('login').addEventListener('submit',function(e){e.preventDefault();$('login-error').textContent='';api('/api/admin/login',{method:'POST',body:JSON.stringify({password:$('password').value})}).then(function(b){if(b.ok){$('password').value='';load()}else $('login-error').textContent=b.error||'Could not sign in.'})});
$('logout').addEventListener('click',function(){api('/api/admin/logout',{method:'POST'}).then(function(){show(false)})});
$('status').addEventListener('change',function(e){state.status=e.target.value;state.page=1;load()});
$('refresh').addEventListener('click',load);
$('prev').addEventListener('click',function(){state.page--;load()});
$('next').addEventListener('click',function(){state.page++;load()});
load();
})();
</script>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: {
      ...securityHeaders,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
    },
  });
}
