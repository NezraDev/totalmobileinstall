import { randomBytes } from 'node:crypto';

const securityHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Frame-Options': 'DENY',
};

const styles = `
:root{--blue:#011a82;--red:#d30103;--line:#d9deef;--muted:#5b6385;--ok:#0a6b2e}
*{box-sizing:border-box}
body{margin:0;font:15px/1.5 'Segoe UI',Helvetica,Arial,sans-serif;color:#0b1033;background:#f5f7fd}
header{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:14px 20px;background:var(--blue);color:#fff}
header h1{margin:0;font-size:18px;font-weight:600}
header .who{font-size:13px;opacity:.85;margin-right:8px}
main{max-width:1200px;margin:0 auto;padding:20px}
button,select,input,textarea{font:inherit}
button{padding:8px 14px;border:0;border-radius:3px;background:var(--red);color:#fff;font-weight:600;cursor:pointer}
button.quiet{background:transparent;color:inherit;border:1px solid currentColor}
button.link{background:none;border:0;color:var(--blue);padding:0;text-decoration:underline;font-weight:400}
button:disabled{opacity:.5;cursor:default}
:focus-visible{outline:2px solid var(--red);outline-offset:2px}
.panel{max-width:380px;margin:50px auto;padding:24px;background:#fff;border:1px solid var(--line);border-radius:4px}
.panel h2{margin:0 0 14px;font-size:18px}
.panel label{display:block;margin-bottom:12px}
.panel input{display:block;width:100%;margin-top:4px;padding:10px;border:1px solid var(--line);border-radius:3px}
.panel .row{display:flex;justify-content:space-between;align-items:center;gap:12px}
.tabs{display:flex;gap:4px;margin-bottom:16px;border-bottom:1px solid var(--line)}
.tabs button{background:none;color:var(--muted);border-radius:0;border-bottom:3px solid transparent}
.tabs button[aria-selected=true]{color:var(--blue);border-bottom-color:var(--red)}
.bar{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:14px}
.bar select,.bar input{padding:6px;border:1px solid var(--line);border-radius:3px}
.muted{color:var(--muted)}
.card{background:#fff;border:1px solid var(--line);border-radius:4px;padding:14px 16px;margin-bottom:12px}
.card h3{margin:0 0 4px;font-size:16px}
.meta{color:var(--muted);font-size:13px;margin-bottom:8px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:4px 16px;margin-bottom:10px}
.grid b{font-weight:600}
.badge{display:inline-block;padding:1px 8px;border-radius:10px;font-size:12px;font-weight:600;background:#e8ecfa;margin-left:6px}
.badge.warn{background:#fde2e2;color:#8a0002}
.badge.ok{background:#dcf3e4;color:var(--ok)}
.edit{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start}
.edit textarea{flex:1 1 280px;min-height:38px;padding:6px;border:1px solid var(--line);border-radius:3px}
.perms{display:flex;flex-wrap:wrap;gap:4px 14px;margin:6px 0}
.perms label{font-size:14px}
.msg{white-space:pre-wrap;background:#f5f7fd;padding:8px;border-radius:3px;margin:0 0 10px}
.error{color:#8a0002}
.note{color:var(--ok)}
.pager{display:flex;gap:8px;justify-content:center;margin-top:16px}
.copy{word-break:break-all;background:#fff8d6;padding:8px;border-radius:3px}
[hidden]{display:none!important}
`;

const body = `
<header><h1>Total Mobile Install admin</h1><div><span class="who" id="who"></span><button class="quiet" id="logout" hidden>Sign out</button></div></header>
<main>
<form class="panel" id="v-login" hidden>
<h2>Sign in</h2>
<label>Email<input id="login-email" type="email" autocomplete="username" required></label>
<label>Password<input id="login-password" type="password" autocomplete="current-password" required></label>
<div class="row"><button>Sign in</button><button type="button" class="link" id="to-forgot">Forgot password?</button></div>
<p class="error" id="login-error" role="alert"></p>
</form>

<form class="panel" id="v-forgot" hidden>
<h2>Reset your password</h2>
<div id="forgot-step1">
<label>Email<input id="forgot-email" type="email" autocomplete="username"></label>
<button type="button" id="forgot-send">Email me a code</button>
</div>
<div id="forgot-step2" hidden>
<p class="muted">If this email has an admin account, we sent a 6-digit code to it.</p>
<label>Code<input id="forgot-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label>
<label>New password (12+ characters)<input id="forgot-password" type="password" autocomplete="new-password"></label>
<button type="button" id="forgot-reset">Set new password</button>
</div>
<p><button type="button" class="link" id="forgot-back">Back to sign in</button></p>
<p class="error" id="forgot-error" role="alert"></p>
</form>

<form class="panel" id="v-invite" hidden>
<h2>Create your admin account</h2>
<p class="muted" id="invite-for"></p>
<div id="invite-step1">
<label>Password (12+ characters)<input id="invite-password" type="password" autocomplete="new-password"></label>
<label>Confirm password<input id="invite-confirm" type="password" autocomplete="new-password"></label>
<button type="button" id="invite-accept">Continue</button>
</div>
<div id="invite-step2" hidden>
<p class="muted">We emailed a 6-digit code to you. It expires in 10 minutes.</p>
<label>Code<input id="invite-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label>
<div class="row"><button type="button" id="invite-verify">Create account</button><button type="button" class="link" id="invite-resend">Send a new code</button></div>
</div>
<p class="error" id="invite-error" role="alert"></p>
</form>

<section id="v-app" hidden>
<div class="tabs" role="tablist">
<button role="tab" id="tab-requests" aria-selected="true">Requests</button>
<button role="tab" id="tab-team" aria-selected="false" hidden>Team</button>
</div>
<div id="p-requests">
<div class="bar">
<label>Status <select id="status"><option value="">All</option></select></label>
<button class="quiet" id="refresh">Refresh</button>
<span class="muted" id="count"></span>
</div>
<p class="error" id="app-error" role="alert"></p>
<div id="list"></div>
<div class="pager"><button class="quiet" id="prev">Previous</button><button class="quiet" id="next">Next</button></div>
</div>
<div id="p-team" hidden>
<form class="card" id="invite-form">
<h3>Invite an admin</h3>
<div class="bar">
<input id="new-email" type="email" placeholder="email@example.com" aria-label="Email to invite" required>
<select id="new-role" aria-label="Role"></select>
<button>Send invite</button>
</div>
<div class="perms" id="new-perms" hidden></div>
<p class="note" id="invite-note" role="status"></p>
</form>
<p class="error" id="team-error" role="alert"></p>
<h3>Accounts</h3><div id="users"></div>
<h3>Pending invites</h3><div id="invites"></div>
</div>
</section>
</main>`;

const script = `
(function(){
var $=function(id){return document.getElementById(id)};
var LABELS={'requests.view':'View requests','requests.edit':'Edit status & notes','requests.delete':'Delete requests','team.manage':'Manage team'};
var me=null,state={page:1,status:'',pageSize:50,total:0,statuses:[]},inviteToken='';
function el(tag,props,kids){var n=document.createElement(tag);for(var k in props||{}){if(k==='text')n.textContent=props[k];else if(props[k]!==false&&props[k]!=null)n.setAttribute(k,props[k])}(kids||[]).forEach(function(c){if(c)n.appendChild(typeof c==='string'?document.createTextNode(c):c)});return n}
function api(path,method,data){return fetch(path,{method:method||'GET',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}).then(function(r){return r.json().catch(function(){return {}}).then(function(b){b.status=r.status;return b})},function(){return {status:0,error:'Could not reach the server.'}})}
function view(name){['login','forgot','invite','app'].forEach(function(v){$('v-'+v).hidden=v!==name});$('logout').hidden=name!=='app';if(name!=='app')$('who').textContent=''}
function can(p){return me&&me.permissions.indexOf(p)>=0}
function busy(btn,on){btn.disabled=on}
function roleOptions(select,selected){select.textContent='';['viewer','editor','manager','custom'].forEach(function(r){var o=el('option',{value:r,text:r[0].toUpperCase()+r.slice(1)});if(r===selected)o.selected=true;select.appendChild(o)})}
function permBoxes(box,checked){box.textContent='';me.allPermissions.forEach(function(p){var c=el('input',{type:'checkbox',value:p});c.checked=checked.indexOf(p)>=0;if(!can(p))c.disabled=true;box.appendChild(el('label',{},[c,' '+LABELS[p]]))})}
function chosen(box){return [].slice.call(box.querySelectorAll('input:checked')).map(function(c){return c.value})}

// ---- start ----
function start(){
  var m=location.hash.match(/invite=([A-Za-z0-9_-]+)/);
  if(m){inviteToken=m[1];history.replaceState(null,'',location.pathname);return openInvite()}
  api('/api/admin/me').then(function(b){if(b.status===200){me=b;enterApp()}else{view('login');if(b.status===503)$('login-error').textContent=b.error;$('login-email').focus()}})
}
function enterApp(){view('app');$('who').textContent=me.email+' · '+me.role;$('tab-team').hidden=!can('team.manage');showTab('requests')}
function showTab(t){$('tab-requests').setAttribute('aria-selected',t==='requests');$('tab-team').setAttribute('aria-selected',t==='team');$('p-requests').hidden=t!=='requests';$('p-team').hidden=t!=='team';if(t==='requests')loadRequests();else loadTeam()}
$('tab-requests').onclick=function(){showTab('requests')};
$('tab-team').onclick=function(){showTab('team')};

// ---- login / logout ----
$('v-login').onsubmit=function(e){e.preventDefault();$('login-error').textContent='';api('/api/admin/login','POST',{email:$('login-email').value,password:$('login-password').value}).then(function(b){if(b.ok){$('login-password').value='';start()}else $('login-error').textContent=b.error||'Could not sign in.'})};
$('logout').onclick=function(){api('/api/admin/logout','POST').then(function(){me=null;view('login')})};

// ---- forgot password ----
$('to-forgot').onclick=function(){view('forgot');$('forgot-step1').hidden=false;$('forgot-step2').hidden=true;$('forgot-error').textContent='';$('forgot-email').value=$('login-email').value;$('forgot-email').focus()};
$('forgot-back').onclick=function(){view('login')};
$('forgot-send').onclick=function(){var b0=this;busy(b0,true);$('forgot-error').textContent='';api('/api/admin/password/forgot','POST',{email:$('forgot-email').value}).then(function(b){busy(b0,false);if(b.sent){$('forgot-step1').hidden=true;$('forgot-step2').hidden=false;$('forgot-code').focus()}else $('forgot-error').textContent=b.error||'Could not send the code.'})};
$('forgot-reset').onclick=function(){var b0=this;busy(b0,true);$('forgot-error').textContent='';api('/api/admin/password/reset','POST',{email:$('forgot-email').value,code:$('forgot-code').value,password:$('forgot-password').value}).then(function(b){busy(b0,false);if(b.ok){view('login');$('login-email').value=$('forgot-email').value;$('login-error').textContent='Password changed. Sign in with your new password.'}else $('forgot-error').textContent=b.error||'Could not reset the password.'})};

// ---- invite ----
function openInvite(){view('invite');$('invite-step1').hidden=false;$('invite-step2').hidden=true;api('/api/admin/invite/check','POST',{token:inviteToken}).then(function(b){if(b.email){$('invite-for').textContent='Invited: '+b.email+' as '+b.role;$('invite-password').focus()}else{$('invite-for').textContent='';$('invite-step1').hidden=true;$('invite-error').textContent=b.error||'This invite link is not valid.'}})}
function sendInviteCode(btn){$('invite-error').textContent='';if($('invite-password').value!==$('invite-confirm').value){$('invite-error').textContent='The passwords do not match.';return}busy(btn,true);api('/api/admin/invite/accept','POST',{token:inviteToken,password:$('invite-password').value}).then(function(b){busy(btn,false);if(b.sent){$('invite-step1').hidden=true;$('invite-step2').hidden=false;$('invite-code').focus()}else $('invite-error').textContent=b.error||'Could not send the code.'})}
$('invite-accept').onclick=function(){sendInviteCode(this)};
$('invite-resend').onclick=function(){sendInviteCode(this)};
$('invite-verify').onclick=function(){var b0=this;busy(b0,true);$('invite-error').textContent='';api('/api/admin/invite/verify','POST',{token:inviteToken,code:$('invite-code').value}).then(function(b){busy(b0,false);if(b.ok){inviteToken='';start()}else $('invite-error').textContent=b.error||'Could not create the account.'})};

// ---- requests ----
function field(label,value,href){if(!value)return null;return el('div',{},[el('b',{text:label+': '}),href?el('a',{href:href,text:value}):value])}
function requestCard(r){
  var title=el('h3',{text:r.full_name});
  title.appendChild(el('span',{class:'badge',text:r.status}));
  if(r.action_clicked)title.appendChild(el('span',{class:'badge warn',text:'Clicked '+r.action_clicked}));
  if(!r.email_sent)title.appendChild(el('span',{class:'badge warn',text:'Email not sent'}));
  var created=new Date(r.created_at).toLocaleString('en-US',{timeZone:'America/Chicago'});
  var card=el('article',{class:'card'},[title,el('div',{class:'meta',text:created+' · '+r.request_type_label}),
    el('div',{class:'grid'},[field('Phone',r.phone,'tel:'+r.phone),field('Email',r.email,'mailto:'+r.email),field('Service',r.service_name),field('Vehicle',r.vehicle),field('Location',r.location),field('Preferred date',r.preferred_date)]),
    r.message?el('p',{class:'msg',text:r.message}):null]);
  var controls=el('div',{class:'edit'});var status=el('span',{class:'muted',role:'status'});
  if(can('requests.edit')){
    var select=el('select',{'aria-label':'Status for '+r.full_name});
    state.statuses.forEach(function(s){var o=el('option',{value:s,text:s});if(s===r.status)o.selected=true;select.appendChild(o)});
    var notes=el('textarea',{'aria-label':'Notes for '+r.full_name,maxlength:'2000',placeholder:'Notes'});notes.value=r.notes||'';
    var save=el('button',{text:'Save'});
    save.onclick=function(){busy(save,true);status.textContent='';api('/api/admin/requests/'+r.id,'PATCH',{status:select.value,notes:notes.value}).then(function(b){busy(save,false);if(b.status===401)return start();status.textContent=b.row?'Saved':(b.error||'Could not save')})};
    controls.appendChild(select);controls.appendChild(notes);controls.appendChild(save);
  }else if(r.notes)card.appendChild(el('p',{class:'msg',text:'Notes: '+r.notes}));
  if(can('requests.delete')){
    var del=el('button',{class:'quiet',text:'Delete'});
    del.onclick=function(){if(!confirm('Delete the request from '+r.full_name+'? This cannot be undone.'))return;api('/api/admin/requests/'+r.id,'DELETE').then(function(b){if(b.ok)loadRequests();else status.textContent=b.error||'Could not delete'})};
    controls.appendChild(del);
  }
  controls.appendChild(status);card.appendChild(controls);return card;
}
function loadRequests(){
  $('app-error').textContent='';
  if(!can('requests.view')){$('list').textContent='';$('app-error').textContent='Your account cannot view requests yet. Ask the superadmin for access.';return}
  api('/api/admin/requests?page='+state.page+(state.status?'&status='+state.status:'')).then(function(b){
    if(b.status===401)return start();
    if(!b.rows){$('app-error').textContent=b.error||'Could not load requests.';return}
    state.statuses=b.statuses;state.total=b.total||0;state.pageSize=b.pageSize;
    var sel=$('status');if(sel.options.length===1)b.statuses.forEach(function(s){sel.appendChild(el('option',{value:s,text:s}))});
    var list=$('list');list.textContent='';
    if(!b.rows.length)list.appendChild(el('p',{class:'muted',text:'No requests here yet.'}));
    b.rows.forEach(function(r){list.appendChild(requestCard(r))});
    $('count').textContent=state.total+' request'+(state.total===1?'':'s');
    $('prev').disabled=state.page<=1;$('next').disabled=state.page*state.pageSize>=state.total;
  });
}
$('status').onchange=function(e){state.status=e.target.value;state.page=1;loadRequests()};
$('refresh').onclick=loadRequests;
$('prev').onclick=function(){state.page--;loadRequests()};
$('next').onclick=function(){state.page++;loadRequests()};

// ---- team ----
function syncNewPerms(){var custom=$('new-role').value==='custom';$('new-perms').hidden=!custom;if(custom&&!$('new-perms').children.length)permBoxes($('new-perms'),['requests.view'])}
$('new-role').onchange=syncNewPerms;
$('invite-form').onsubmit=function(e){e.preventDefault();var btn=this.querySelector('button');busy(btn,true);$('invite-note').textContent='';$('team-error').textContent='';
  api('/api/admin/team/invites','POST',{email:$('new-email').value,role:$('new-role').value,permissions:chosen($('new-perms'))}).then(function(b){busy(btn,false);
    if(b.invite){$('new-email').value='';$('invite-note').textContent=b.emailed?'Invite sent to '+b.invite.email+'.':'';if(!b.emailed){$('invite-note').textContent='The email could not be sent. Copy this link and send it yourself:';$('invite-note').appendChild(el('div',{class:'copy',text:b.link}))}loadTeam(true)}
    else $('team-error').textContent=b.error||'Could not send the invite.'})};
function userCard(u,myId){
  var title=el('h3',{text:u.email});
  title.appendChild(el('span',{class:'badge',text:u.role}));
  title.appendChild(el('span',{class:'badge '+(u.active?'ok':'warn'),text:u.active?'Active':'Deactivated'}));
  var meta=el('div',{class:'meta',text:'Permissions: '+(u.permissions.map(function(p){return LABELS[p]}).join(', ')||'none')+' · Last sign-in: '+(u.last_login_at?new Date(u.last_login_at).toLocaleString('en-US',{timeZone:'America/Chicago'}):'never')});
  var card=el('article',{class:'card'},[title,meta]);
  if(u.role==='superadmin'||u.id===myId)return card;
  var role=el('select',{'aria-label':'Role for '+u.email});roleOptions(role,u.role);
  var box=el('div',{class:'perms',hidden:u.role!=='custom'?'':false});permBoxes(box,u.permissions);
  role.onchange=function(){box.hidden=role.value!=='custom'};
  var status=el('span',{class:'muted',role:'status'});
  var save=el('button',{text:'Save role'});
  save.onclick=function(){busy(save,true);api('/api/admin/team/users/'+u.id,'PATCH',{role:role.value,permissions:chosen(box)}).then(function(b){busy(save,false);if(b.user)loadTeam();else status.textContent=b.error||'Could not save'})};
  var toggle=el('button',{class:'quiet',text:u.active?'Deactivate':'Reactivate'});
  toggle.onclick=function(){if(u.active&&!confirm('Deactivate '+u.email+'? They are signed out immediately.'))return;api('/api/admin/team/users/'+u.id,'PATCH',{active:!u.active}).then(function(b){if(b.user)loadTeam();else status.textContent=b.error||'Could not save'})};
  card.appendChild(el('div',{class:'edit'},[role,save,toggle,status]));card.appendChild(box);return card;
}
function loadTeam(keepNote){
  if(!keepNote)$('invite-note').textContent='';$('team-error').textContent='';
  if(!$('new-role').options.length){roleOptions($('new-role'),'viewer');syncNewPerms()}
  api('/api/admin/team').then(function(b){
    if(b.status===401)return start();
    if(!b.users){$('team-error').textContent=b.error||'Could not load the team.';return}
    var users=$('users');users.textContent='';b.users.forEach(function(u){users.appendChild(userCard(u,b.me))});
    var inv=$('invites');inv.textContent='';
    if(!b.invites.length)inv.appendChild(el('p',{class:'muted',text:'No pending invites.'}));
    b.invites.forEach(function(i){var revoke=el('button',{class:'quiet',text:'Cancel invite'});revoke.onclick=function(){api('/api/admin/team/invites/'+i.id,'DELETE').then(function(){loadTeam()})};
      inv.appendChild(el('article',{class:'card'},[el('h3',{text:i.email},[]),el('div',{class:'meta',text:'Role: '+i.role+' · Expires '+new Date(i.expires_at).toLocaleDateString('en-US')}),revoke]))});
  });
}
start();
})();`;

export function adminPage() {
  const nonce = randomBytes(16).toString('base64');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Admin | Total Mobile Install</title>
<style nonce="${nonce}">${styles}</style>
</head>
<body>${body}
<script nonce="${nonce}">${script}</script>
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
