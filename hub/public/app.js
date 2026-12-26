// HandsFree Soccer Training Hub — front end.
// LIVE mode: talks to /api/* (Vercel functions). DEMO mode: in-memory sample data (used when no backend is reachable).
const AGE = [{ k: '5-7', n: 'Ages 5–7' }, { k: '8-10', n: 'Ages 8–10' }, { k: '11-14', n: 'Ages 11–14' }, { k: 'all', n: 'All ages (5–14)' }];
const KIND = { group: 'Small group', homeschool: 'Homeschool', speed: 'Speed & Agility', private: '1-on-1' };
const DAYN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYF = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const METHOD = { card: 'Card on file — charged automatically', link: 'Texted payment link', outside: 'Zelle / Venmo (they pay you directly)' };
const METHOD_SHORT = { card: 'Auto card', link: 'Pay link', outside: 'Zelle/Venmo' };
const PAYTAG = { credit: 'credit', plan: 'their rate', free: 'no charge', owed: 'owes' };
const ROOM = 'Training Floor', COACH = 'Coach Omeiza';
const LOCS = {
  facility: { name: 'HandsFree indoor facility', short: 'Indoor facility', addr: '3342 FM 1827 Ste 3D, McKinney, TX 75071', map: 'https://maps.google.com/?q=3342+FM+1827,+McKinney,+TX+75071', note: 'Indoor turf · turf shoes or sneakers' },
  celebration: { name: 'Celebration Park', short: 'Celebration Park', addr: '701 Angel Pkwy, Allen, TX 75002', map: 'https://maps.google.com/?q=Celebration+Park,+701+Angel+Pkwy,+Allen,+TX+75002', note: 'Outdoor grass fields · cleats or turf shoes' },
};
const LOC = (s) => LOCS[s?.loc] || LOCS.facility;
const locLink = (s) => `<a href="${LOC(s).map}" target="_blank" rel="noopener" style="color:var(--red)">${LOC(s).name} · ${LOC(s).addr}</a>`;
const locSel = (id, v = 'facility') => `<select id="${id}">${Object.entries(LOCS).map(([k, l]) => `<option value="${k}" ${v == k ? 'selected' : ''}>${l.name} (${l.addr.split(', ').slice(-2, -1)[0]})</option>`).join('')}</select>`;
const CONF = { yes: '<span class="pill ok">Confirmed</span>', no: '<span class="pill w">Can\'t make it</span>' };
function whereCard() {
  return `<div class="card where"><h2>Where we train</h2><div class="where-g">${Object.values(LOCS).map((l) => `<a class="where-i" href="${l.map}" target="_blank" rel="noopener"><b>${l.name}</b><span>${l.addr}</span><small>${l.note}</small></a>`).join('')}</div><p class="sub" style="margin:10px 0 0">Each session shows its location. Your confirmation and reminder texts include the address and a map link.</p></div>`;
}
// Default "Build schedule" pattern — change days/times any time in the builder
const DEFAULT_DAYS = [2, 4, 5, 6];
const DEFAULT_SLOTS = ['16:00', '17:00', '18:00', '19:00'].map((time) => ({ time, kind: 'group', age: 'all' }));
const WAIVER_TEXT = `I, the parent/guardian, give permission for my child to take part in HandsFree Soccer Academy training. I understand soccer involves physical activity and risk of injury, and I accept those risks. I confirm my child is in good health, and I authorize staff to seek emergency medical care if I cannot be reached.`;
const PKGS = [['drop', 'Drop-in', 40, 1], ['p4', '4-Session Pack', 150, 4], ['p8', '8-Session Pack', 250, 8], ['private', '1-on-1 Session', 50, 1], ['speed', 'Speed & Agility Session', 20, 1], ['speedteam', 'Speed & Agility — Full Group', 150, 0]];
const SPEED_INFO = 'Speed, agility & quickness training: footwork, acceleration, change of direction, balance and reaction. $20 per player, or reserve the whole group (up to 8 players) for $150.';
const MAINPKG = PKGS.filter(([k]) => !k.startsWith('speed'));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const fmt = (n) => '$' + (Number(n) % 1 ? Number(n).toFixed(2) : Number(n));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = new Date(); today.setHours(0, 0, 0, 0);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const TD = iso(today);
const addD = (d, n) => { const x = new Date(d + 'T00:00'); x.setDate(x.getDate() + n); return iso(x); };
const wday = (d) => new Date(d + 'T00:00').getDay();
const groupOf = (a) => (a <= 7 ? '5-7' : a <= 10 ? '8-10' : '11-14');
const fitsAge = (a, g) => g == 'all' || groupOf(a) == g;
const SPEED_CAP = 8, PRIVATE_CAP = 2;
const capMax = (kind) => (kind == 'speed' ? SPEED_CAP : kind == 'private' ? PRIVATE_CAP : 5);
const capFor = (age, kind) => (kind == 'private' ? 1 : kind == 'speed' ? SPEED_CAP : age == '5-7' ? 4 : 5);
const ageName = (k) => (AGE.find((a) => a.k == k) || AGE[3]).n;
const ageShort = (k) => (k == 'all' ? 'All ages' : ageName(k));
const dlabel = (d) => new Date(d + 'T00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const t12 = (t) => { let [h, m] = t.split(':'); h = +h; return (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM'); };
const nowLabel = () => new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const phoneFmt = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length == 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p || ''; };
const kindTag = (k) => (k && k != 'group' ? `<span class="tag ${k}">${KIND[k]}</span>` : '');
const rateText = (f) => (f.rate == null ? 'Standard packages' : `${fmt(f.rate)} per ${f.period}`);
const zvText = () => [S.settings.zelle && `Zelle: <b>${esc(S.settings.zelle)}</b>`, S.settings.venmo && `Venmo: <b>@${esc(S.settings.venmo.replace(/^@/, ''))}</b>`].filter(Boolean).join(' · ');

let LIVE = false, S = null, mode = 'admin', view = 'dash', wk = 0, af = 'all', mo = today.getDate() >= 20 ? `${today.getMonth() == 11 ? today.getFullYear() + 1 : today.getFullYear()}-${String(today.getMonth() == 11 ? 1 : today.getMonth() + 2).padStart(2, '0')}` : TD.slice(0, 7);
const fam = (id) => S.families.find((f) => f.id == id) || { parent: 'Unknown', kids: [], standing: [] };
const sess = (id) => S.sessions.find((x) => x.id == id);
const allKids = () => S.families.flatMap((f) => f.kids.map((k) => ({ ...k, fid: f.id, parent: f.parent })));

function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => (t.style.display = 'none'), 3500); }
function modal(h) { $('#mbody').innerHTML = h; $('#modal').classList.add('on'); }
function closeM() { $('#modal').classList.remove('on'); }
$('#modal').onclick = (e) => { if (e.target.id == 'modal') closeM(); };

async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Request failed'), { need: j.need });
  return j;
}
async function load() {
  const r = await fetch('/api/state');
  if (r.status == 401) { S = null; return renderLogin(); }
  S = await r.json(); mode = S.role;
  const nx = sessionStorage.getItem('hfsNext'); if (nx && mode != 'guest' && VIEWS[mode].some(([k]) => k == nx)) { view = nx; sessionStorage.removeItem('hfsNext'); }
  if (!VIEWS[mode].some(([k]) => k == view)) view = VIEWS[mode][0][0];
  render();
}
const demoFail = (m) => { throw new Error(m); };
// Run an action: live -> API + reload; demo -> local mutation
async function act(op, args, local) {
  try {
    if (LIVE) { const r = await post('/api/action', { op, ...args }); await load(); return r; }
    const r = local ? local() : undefined; render(); return r || { ok: true };
  } catch (e) { toast(e.message); return { error: e.message }; }
}

const VIEWS = { admin: [['dash', 'Dashboard'], ['sched', 'Schedule'], ['cust', 'Families'], ['pay', 'Payments'], ['msg', 'Messages'], ['sent', 'Sent Log'], ['rent', 'Rentals'], ['camp', 'Camp'], ['parents', 'Parents'], ['leads', 'Leads'], ['fac', 'Facility']],
  guest: [['book', 'Book Sessions'], ['month', 'Monthly Schedule'], ['camp', 'Christmas Camp'], ['buy', 'Packages'], ['quizpage', 'Questionnaire'], ['rentpage', 'Rent the Space']],
  parent: [['book', 'Book Sessions'], ['month', 'Monthly Schedule'], ['camp', 'Christmas Camp'], ['mine', 'My Kids'], ['prog', 'Progress'], ['buy', 'Pay & Packages'], ['pmsg', 'Message Coach'], ['quizpage', 'Questionnaire'], ['rentpage', 'Rent the Space']] };

function render() {
  $('#banner').innerHTML = LIVE ? '' : '<div class="banner">Demo mode — sample data only. Connect the backend (see README) to take real bookings and payments.</div>';
  $('#hdrR').innerHTML = LIVE ? (mode == 'guest' ? `<button class="btn g sm" onclick="renderLogin()">Parent log in</button>` : `<button class="link" onclick="logout()">Log out</button>`)
    : `<button class="mode" onclick="mode=mode=='admin'?'parent':'admin';view=mode=='admin'?'dash':'book';wk=0;render()">${mode == 'admin' ? 'Switch to Parent view' : 'Switch to Owner view'}</button>`;
  $('#nav').innerHTML = VIEWS[mode].map(([k, n]) => `<button class="${view == k ? 'on' : ''}" onclick="${k == 'rentpage' ? "location.href='/rent.html'" : k == 'quizpage' ? "location.href='/questionnaire.html'" : `go('${k}')`}">${n}${k == 'msg' && S.inbox.some((m) => !m.read) ? ' •' : ''}</button>`).join('');
  $('#app').innerHTML = R[view]();
}
function go(v) { view = v; if (v == 'msg' && S.inbox.some((m) => !m.read)) act('readInbox', {}, () => S.inbox.forEach((m) => (m.read = true))); else render(); }
async function logout() { await post('/api/auth', { op: 'logout' }); location.reload(); }

/* ---------- Login (live only) ---------- */
// Phone login is off until Twilio texting (A2P 10DLC) is approved — set to true to bring it back.
const PHONE_LOGIN = true;
let loginId = '', sentVia = [], loginMode = 'phone';
function setMode(m) { loginMode = m; renderLogin(); setTimeout(() => $('#le')?.focus(), 0); }
function fmtTyping(v) { const d = v.replace(/\D/g, '').replace(/^1(?=\d{10})/, '').slice(0, 10); if (d.length < 4) return d; if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`; return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`; }
const idIsEmail = () => loginId.includes('@');
function renderLogin(step = 'id') {
  $('#nav').innerHTML = ''; $('#hdrR').innerHTML = ''; $('#banner').innerHTML = '';
  const forms = {
    id: `<h2>Parent login</h2><p class="sub">${PHONE_LOGIN ? "Enter your mobile number and we'll text you a 6-digit login code." : "Enter your email and we'll send you a 6-digit login code."}</p>
      ${PHONE_LOGIN ? `<div class="seg" role="tablist"><button role="tab" aria-selected="${loginMode == 'phone'}" class="${loginMode == 'phone' ? 'on' : ''}" onclick="setMode('phone')">Text me a code</button><button role="tab" aria-selected="${loginMode == 'email'}" class="${loginMode == 'email' ? 'on' : ''}" onclick="setMode('email')">Email</button></div>` : ''}
      ${(loginMode == 'email' || !PHONE_LOGIN)
        ? `<label for="le">Email address</label><input id="le" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" value="${esc(idIsEmail() ? loginId : '')}" onkeydown="if(event.key=='Enter')reqCode()"><p class="hint">We'll email your code. Check your spam folder if you don't see it in a minute.</p>`
        : `<label for="le">Mobile phone number</label><input id="le" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(469) 555-0123" value="${esc(!idIsEmail() ? phoneFmt(loginId) : '')}" oninput="this.value=fmtTyping(this.value)" onkeydown="if(event.key=='Enter')reqCode()"><p class="hint">We'll text your code to this number.</p>`}
      <button class="btn" style="width:100%;margin-top:14px" onclick="reqCode()">Send code</button>
      ${(PHONE_LOGIN && loginMode == 'phone') ? `<p class="disc">By entering your mobile number you agree to receive a one-time login code by text. Parents who opt in at sign-up also receive appointment reminders for your child\'s training sessions, booking confirmations, schedule changes and cancellations, payment due reminders with payment links, and login verification codes. Message frequency varies (about 1–8 per week). Msg & data rates may apply. Reply HELP for help, STOP to opt out. Consent is not required to book.</p>` : ''}
      <p class="disc"><a href="/terms.html" target="_blank">Terms</a> · <a href="/privacy.html" target="_blank">Privacy</a> · <a href="/sms-consent.html" target="_blank">Text alerts</a></p>
      <p class="sub" style="margin-top:10px;font-size:14px">Owner? <a href="#" style="color:var(--red)" onclick="renderLogin('admin')">Log in here</a></p>`,
    signup: `<h2>Create your family account</h2><p class="sub">We didn't find ${esc(loginId)}. New to HandsFree? Sign up below.</p><label>Parent name</label><input id="sp">
      ${idIsEmail() ? '<label>Mobile phone</label><input id="sph" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(469) 555-0123" oninput="this.value=fmtTyping(this.value)">' : '<label>Email (recommended — we\'ll also email your login code)</label><input id="sem" type="email">'}
      <div class="row"><div><label>Player name</label><input id="sk"></div><div><label>Age (5–14)</label><input id="sa" type="number" min="5" max="14"></div></div>
      <label style="display:flex;gap:8px;align-items:flex-start;color:var(--ink)"><input type="checkbox" id="sms" style="width:auto;margin-top:3px"> <span>Yes, text me HandsFree Soccer Academy appointment reminders for your child\'s training sessions, booking confirmations, schedule changes and cancellations, payment due reminders with payment links, and login verification codes. Message frequency varies (about 1–8 per week). Msg & data rates may apply. Reply HELP for help, STOP to opt out. Consent is not required to book.  <a href="/terms.html" target="_blank" style="color:var(--red)">Terms</a> · <a href="/privacy.html" target="_blank" style="color:var(--red)">Privacy</a></span></label>
      <button class="btn" style="width:100%;margin-top:12px" onclick="reqCode(true)">Create account & send code</button>
      <p class="sub" style="margin-top:14px;font-size:13px">Already training with us? Ask Coach Omeiza which ${PHONE_LOGIN ? 'email or number' : 'email'} is on file, then <a href="#" style="color:var(--red)" onclick="renderLogin()">try again</a>.</p>`,
    code: `<h2>Enter your code</h2><p class="sub">We sent a 6-digit code by ${sentVia.join(' and ') || 'text'} to <b>${esc(idIsEmail() ? loginId : phoneFmt(loginId))}</b>.</p><label for="lc">Login code</label><input id="lc" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456" style="font-size:22px;letter-spacing:6px;text-align:center" onkeydown="if(event.key=='Enter')verifyCode()"><button class="btn" style="width:100%;margin-top:12px" onclick="verifyCode()">Log in</button><p class="hint" style="margin-top:14px">Didn't get it? <a href="#" style="color:var(--red)" onclick="resendCode();return false">Send again</a> · <a href="#" style="color:var(--red)" onclick="renderLogin();return false">Use a different ${PHONE_LOGIN ? 'email or number' : 'email'}</a>${sentVia.includes('email') ? '<br>Check your spam folder too.' : ''}</p>`,
    admin: `<h2>Owner login</h2><label>Password</label><input id="ap" type="password" onkeydown="if(event.key=='Enter')adminLogin()"><button class="btn" style="width:100%;margin-top:12px" onclick="adminLogin()">Log in</button><p class="sub" style="margin-top:14px;font-size:13px"><a href="#" style="color:var(--red)" onclick="renderLogin()">Parent login</a></p>`,
  };
  $('#app').innerHTML = `<div class="login"><img src="logo.png" alt="HandsFree Soccer Academy"><h1>Training Hub</h1><p class="sub">Small-group training · 4–5 players · ages 5–14</p><div class="card">${forms[step]}</div><p class="sub" style="text-align:center;margin-top:14px"><a href="#" style="color:var(--red)" onclick="load();return false">← Back to the schedule</a> — no account needed to book</p></div>`;
}
async function reqCode(signup) {
  try {
    if (!signup) {
      const v = $('#le').value.trim();
      if (loginMode == 'email' || !PHONE_LOGIN) { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return toast('Please enter a valid email address'); loginId = v.toLowerCase(); }
      else { const d = v.replace(/\D/g, '').replace(/^1(?=\d{10})/, ''); if (d.length != 10) return toast('Please enter a 10-digit mobile number'); loginId = d; }
    }
    const body = { op: 'request', id: loginId };
    if (signup) {
      body.signup = { parent: $('#sp').value, phone: $('#sph')?.value, email: $('#sem')?.value, kid: $('#sk').value, age: $('#sa').value, sms: $('#sms').checked };
    }
    const r = await post('/api/auth', body);
    sentVia = r.via || [];
    renderLogin(r.needSignup ? 'signup' : 'code');
  } catch (e) { toast(e.message); }
}
async function resendCode() { try { const r = await post('/api/auth', { op: 'request', id: loginId }); sentVia = r.via || []; toast('New code sent'); } catch (e) { toast(e.message); } }
async function verifyCode() { try { await post('/api/auth', { op: 'verify', id: loginId, code: $('#lc').value }); await load(); } catch (e) { toast(e.message); } }
async function adminLogin() { try { await post('/api/auth', { op: 'admin', password: $('#ap').value }); await load(); } catch (e) { toast(e.message); } }

/* ---------- Shared week grid ---------- */
const maxWk = () => (mode == 'admin' ? 8 : 3);
function weekGrid(admin) {
  const days = []; for (let d = 0; d < 7; d++) days.push(addD(TD, d + wk * 7));
  return `<div class="week">${days.map((d) => `<div class="day"><h3>${dlabel(d)}</h3>${S.sessions.filter((s) => s.date == d && (af == 'all' || s.age == af || s.age == 'all')).map((s) => {
    const full = s.roster.length >= s.cap || (!admin && s.team == 'other'), mine = !admin && s.roster.some((r) => r.fid == S.me);
    return `<div class="sess ${s.kind} ${full && !mine ? 'full' : ''}" style="order:${+s.time.slice(0, 2) * 60 + +s.time.slice(3, 5)}" onclick="${admin ? 'adminSess' : 'bookSess'}(${s.id})"><b>${t12(s.time)}${kindTag(s.kind)}</b>${ageShort(s.age)}${s.loc == 'celebration' ? '<div class="locl">Celebration Park</div>' : ''}<div class="dots">${Array.from({ length: s.cap }, (_, i) => `<i class="${i < s.roster.length ? 'f' : ''}"></i>`).join('')}</div>${s.team && (admin || s.team == 'mine') ? '<span class="pill ok" style="margin-top:6px">Private group</span>' : mine ? '<span class="pill ok" style="margin-top:6px">Booked</span>' : full ? `<span class="pill n" style="margin-top:6px">${s.team ? 'Reserved' : 'Full'}</span>` : ''}</div>`;
  }).join('')}${admin && typeof rentCards == 'function' ? rentCards(d) : ''}${!S.sessions.some((s) => s.date == d) && !(admin && (S.rentals || []).some((r) => r.date == d)) ? '<span style="color:var(--mut);font-size:13px">No sessions</span>' : ''}</div>`).join('')}</div>`;
}
const weekBar = (extra = '') => `<div class="toolbar"><button class="btn g" onclick="wk=Math.max(0,wk-1);render()">← Prev</button><button class="btn g" onclick="wk=Math.min(maxWk(),wk+1);render()">Next →</button><select onchange="af=this.value;render()"><option value="all">All ages</option>${AGE.slice(0, 3).map((a) => `<option value="${a.k}" ${af == a.k ? 'selected' : ''}>${a.n}</option>`).join('')}</select><span style="flex:1"></span>${extra}</div>`;
const weeklyText = (f, pid) => f.standing.filter((s) => pid == null || s.pid == pid).map((s) => `${DAYN[s.wd]} ${t12(s.time)}`).join(', ');

/* ---------- Monthly schedule (parents & public link) ---------- */
const MONTHN = (m) => new Date(m + '-01T00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const moAdd = (m, n) => { const d = new Date(m + '-01T00:00'); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); };
const moMax = () => S.sessions.reduce((a, s) => (s.date.slice(0, 7) > a ? s.date.slice(0, 7) : a), moAdd(TD.slice(0, 7), 1));
const MONS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const schedLink = (m) => `${location.origin}/${MONS[+m.slice(5) - 1]}-schedule`;
// "/december-schedule" -> the next December that hasn't ended yet (this year, or next year once it's past)
const moFromPath = (p) => { const i = MONS.indexOf((p.match(/^\/([a-z]+)-schedule\/?$/i) || [])[1]?.toLowerCase()); if (i < 0) return null; const y = today.getFullYear() + (i < today.getMonth() ? 1 : 0); return `${y}-${String(i + 1).padStart(2, '0')}`; };
function monthSessions(d) {
  return S.sessions.filter((s) => s.date == d && s.date >= TD && (af == 'all' || s.age == af || s.age == 'all')).filter((s) => {
    const mine = s.roster.some((r) => r.fid == S.me && S.me), full = s.roster.length >= s.cap || s.team == 'other';
    return !(s.kind == 'private' && full && !mine); // full 1-on-1s are someone else's private time — hide them
  }).sort((a, b) => a.time.localeCompare(b.time));
}
function monthChip(s) {
  const mine = S.me && s.roster.some((r) => r.fid == S.me), left = s.team == 'other' ? 0 : s.cap - s.roster.length;
  const st = mine ? '<span class="mst ok">Booked</span>' : left < 1 ? `<span class="mst n">${s.team ? 'Reserved' : 'Full'}</span>` : `<span class="mst">${left} spot${left == 1 ? '' : 's'} left</span>`;
  return `<button class="mchip ${s.kind} ${left < 1 && !mine ? 'full' : ''}" onclick="bookSess(${s.id})"><b>${t12(s.time)}</b> <span class="mk">${s.kind == 'group' ? ageShort(s.age) : KIND[s.kind]}</span>${s.loc == 'celebration' ? '<span class="mk">Celebration Park</span>' : ''}${st}</button>`;
}
function monthView() {
  if (mo < TD.slice(0, 7)) mo = TD.slice(0, 7); if (mo > moMax()) mo = moMax();
  const first = mo + '-01', start = addD(first, -wday(first)), last = addD(moAdd(mo, 1) + '-01', -1), end = addD(last, 6 - wday(last));
  const days = []; for (let d = start; d <= end; d = addD(d, 1)) days.push(d);
  const inMo = days.filter((d) => d.startsWith(mo)), open = inMo.flatMap(monthSessions);
  const spots = open.reduce((a, s) => a + (s.team == 'other' ? 0 : Math.max(0, s.cap - s.roster.length)), 0);
  const cell = (d) => { const ss = d.startsWith(mo) ? monthSessions(d) : []; return `<div class="mday ${d.startsWith(mo) ? '' : 'out'} ${d < TD ? 'past' : ''} ${d == TD ? 'today' : ''}"><span class="mnum">${+d.slice(8)}</span>${ss.map(monthChip).join('')}</div>`; };
  const list = inMo.filter((d) => monthSessions(d).length).map((d) => `<div class="mli"><h3>${new Date(d + 'T00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</h3>${monthSessions(d).map(monthChip).join('')}</div>`).join('');
  return `${mode == 'guest' ? '' : ''}<div class="toolbar"><div><h1 style="margin:0">${MONTHN(mo)} schedule</h1><p class="sub" style="margin:4px 0 0">${open.length ? `${open.length} session${open.length == 1 ? '' : 's'} · <b>${spots}</b> open spot${spots == 1 ? '' : 's'}` : 'No sessions posted for this month yet'} · ${COACH} · tap a time to book${mode == 'guest' ? ' (no account needed)' : ''}</p></div><span style="flex:1"></span>
  <button class="btn g" ${mo <= TD.slice(0, 7) ? 'disabled' : ''} onclick="mo=moAdd(mo,-1);render()">← ${new Date(moAdd(mo, -1) + '-01T00:00').toLocaleDateString('en-US', { month: 'short' })}</button><button class="btn g" ${mo >= moMax() ? 'disabled' : ''} onclick="mo=moAdd(mo,1);render()">${new Date(moAdd(mo, 1) + '-01T00:00').toLocaleDateString('en-US', { month: 'short' })} →</button>
  <select onchange="af=this.value;render()" aria-label="Age group"><option value="all">All ages</option>${AGE.slice(0, 3).map((a) => `<option value="${a.k}" ${af == a.k ? 'selected' : ''}>${a.n}</option>`).join('')}</select></div>
  <div class="mlegend"><span><i class="lg group"></i>Small group (4–5 players)</span><span><i class="lg speed"></i>Speed & Agility (up to 8)</span><span><i class="lg homeschool"></i>Homeschool</span><span><i class="lg private"></i>1-on-1</span></div>
  <div class="mcal"><div class="mhead">${DAYN.map((d) => `<span>${d}</span>`).join('')}</div><div class="mgrid">${days.map(cell).join('')}</div></div>
  <div class="mlist">${list || '<p class="sub">No sessions posted for this month yet. Check back soon or text (469) 288-2265.</p>'}</div>
  <p class="sub" style="margin-top:14px;font-size:13px">Drop-in $40 · 4 sessions $150 · 8 sessions $250 · 1-on-1 $50 · Speed & Agility $20 (or $150 for a full group of up to 8). Spots update live as families book.</p>${whereCard()}`;
}
function shareSched() {
  const ms = [TD.slice(0, 7), moAdd(TD.slice(0, 7), 1)];
  modal(`<h2>Share your schedule</h2><p class="sub">Send parents a link to the month's schedule with open spots. They can book right from it, no account needed. Logged-in parents also see it under "Monthly Schedule".</p>${ms.map((m) => `<label>${MONTHN(m)}</label><div class="row"><input readonly value="${schedLink(m)}" onclick="this.select()"><button class="btn" style="flex:0 0 auto" onclick="navigator.clipboard.writeText('${schedLink(m)}').then(()=>toast('Link copied'))">Copy</button></div>`).join('')}<div class="row" style="margin-top:14px"><a class="btn g" href="${schedLink(ms[1])}" target="_blank" rel="noopener">Preview ${MONTHN(ms[1])}</a><button class="btn" onclick="closeM()">Done</button></div>`);
}

/* Collected vs outstanding pie (SVG donut) */
function payPie(title, paid, due) {
  const tot = paid + due, pc = tot ? paid / tot : 0, C = 2 * Math.PI * 42, L = pc * C;
  const seg = !tot ? '<circle cx="60" cy="60" r="42" fill="none" stroke="var(--line)" stroke-width="22"/>'
    : `<circle cx="60" cy="60" r="42" fill="none" stroke="var(--warn)" stroke-width="22"/>${paid ? `<circle cx="60" cy="60" r="42" fill="none" stroke="var(--ok)" stroke-width="22" stroke-dasharray="${L.toFixed(2)} ${(C - L + 0.01).toFixed(2)}" transform="rotate(-90 60 60)"${pc >= 1 ? '' : ''}/>` : ''}`;
  return `<div class="card" style="grid-column:span 2;display:flex;align-items:center;gap:18px;flex-wrap:wrap"><svg viewBox="0 0 120 120" width="120" height="120" role="img" aria-label="${esc(title)}: ${fmt(paid)} collected, ${fmt(due)} outstanding">${seg}<text x="60" y="58" text-anchor="middle" font-size="17" font-weight="800" fill="var(--ink)">${Math.round(pc * 100)}%</text><text x="60" y="74" text-anchor="middle" font-size="10" fill="var(--mut)">collected</text></svg>
  <div style="flex:1;min-width:150px"><div style="font-size:13px;color:var(--mut);margin-bottom:6px">${esc(title)}</div>
  <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px"><span style="white-space:nowrap"><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--ok);margin-right:8px"></span>Collected</span><b>${fmt(paid)}</b></div>
  <div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span style="white-space:nowrap"><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--warn);margin-right:8px"></span>Outstanding</span><b>${fmt(due)}</b></div></div></div>`;
}

/* ---------- Views ---------- */
const R = {
  month() { return monthView(); },
  dash() {
    const tS = S.sessions.filter((s) => s.date == TD), up = S.sessions.filter((s) => s.date >= TD && s.date < addD(TD, 21));
    const cap = up.reduce((a, s) => a + s.cap, 0), fill = cap ? up.reduce((a, s) => a + s.roster.length, 0) / cap : 0;
    const month = TD.slice(0, 7), rev = S.payments.filter((p) => p.st == 'Paid' && p.d.startsWith(month)).reduce((a, p) => a + p.amt, 0);
    const due = S.payments.filter((p) => p.st == 'Due');
    return `<h1>Good ${new Date().getHours() < 12 ? 'morning' : 'afternoon'}, Coach</h1><p class="sub">${today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
    ${reqCard()}
    <div class="grid g4"><div class="card kpi"><b>${tS.length}</b><span>Sessions today</span></div><div class="card kpi"><b>${Math.round(fill * 100)}%</b><span>Fill rate (next 3 weeks)</span></div>${payPie('This month · collected vs. outstanding', rev, due.reduce((a, p) => a + p.amt, 0))}</div>
    <div class="grid g2" style="margin-top:16px"><div class="card"><h2>Today's sessions & check-in</h2>${tS.length ? tS.map((s) => `<div style="margin-bottom:14px"><div class="row"><b>${t12(s.time)} · ${ageShort(s.age)}${kindTag(s.kind)}</b><span style="text-align:right;color:var(--mut)">${s.roster.length}/${s.cap}</span></div>${s.roster.map((r) => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span>${esc(r.kid)} <small style="color:var(--mut)">${esc(fam(r.fid).parent)}</small></span><span style="text-align:right"><button class="btn sm ${r.in ? 'g' : ''}" onclick="checkin(${s.id},${r.bid})">${r.in ? 'Checked in ✓' : 'Check in'}</button></span></div>`).join('') || '<small style="color:var(--mut)">No players booked</small>'}</div>`).join('') : '<p class="sub">No sessions today.</p>'}</div>
    <div class="grid"><div class="card"><h2>Needs attention</h2>${due.map((p) => `<div class="msg">${esc(fam(p.fid).parent)} owes ${fmt(p.amt)} <small>· ${esc(p.item)}</small> <button class="btn sm" style="float:right" onclick="go('pay')">Collect</button></div>`).join('')}${S.families.filter((f) => !f.waiver).map((f) => `<div class="msg">${esc(f.parent)}: waiver missing <span class="pill w" style="float:right">Waiver</span></div>`).join('')}${S.inbox.filter((m) => !m.read).map((m) => `<div class="msg">New message from ${esc(m.from ? fam(m.from).parent : 'system')} <a href="#" onclick="go('msg')" style="float:right;color:var(--red)">Open</a></div>`).join('') || ''}</div>
    <div class="card"><h2>Low-fill sessions</h2>${up.filter((s) => s.kind != 'private' && s.roster.length <= 1).slice(0, 4).map((s) => `<div class="msg">${dlabel(s.date)} ${t12(s.time)} · ${ageShort(s.age)} <span class="pill" style="float:right">${s.roster.length}/${s.cap}</span></div>`).join('') || '<p class="sub">All sessions are filling well.</p>'}<button class="btn g sm" style="margin-top:10px" onclick="promo()">Promote open spots</button></div></div></div>`;
  },
  sched() {
    return `<h1>Schedule</h1><p class="sub">Click any session to see the roster, add a player, or change its date, time, type or age group. Small groups: max 4 (ages 5–7), max 5 (ages 8–14). 1-on-1: 1 player.</p>${weekBar('<button class="btn g" onclick="shareSched()">Share monthly link</button><button class="btn g" onclick="buildSched()">Build schedule</button><button class="btn" onclick="newSess()">+ New session</button>')}${weekGrid(true)}`;
  },
  cust() {
    return `<div class="toolbar"><div><h1>Families</h1><p class="sub" style="margin:0">${S.families.reduce((a, f) => a + f.kids.length, 0)} players across ${S.families.length} families · ${S.families.filter((f) => f.standing.length).length} with weekly spots</p></div><span style="flex:1"></span><button class="btn g" onclick="importFams()">Import list</button><button class="btn" onclick="famModal()">+ Add family</button></div>
    <div class="card" style="overflow:auto"><table class="ft"><tr><th>Parent</th><th>Players & weekly spots</th><th>Contact</th><th>Rate · pays by</th><th>Credits</th><th>Waiver</th><th></th></tr>${S.families.map((f) => `<tr><td><b>${esc(f.parent)}</b></td><td>${f.kids.map((k) => `${esc(k.n)} (${k.a})${weeklyText(f, k.id) ? `<br><span class="tag wk" style="margin:2px 0 0">Every ${esc(weeklyText(f, k.id))}</span>` : ''}`).join('<br>')}</td><td>${esc(phoneFmt(f.phone))}${f.phone2 ? `<br>${esc(phoneFmt(f.phone2))}${f.phone2Name ? ` <small style="color:var(--mut)">(${esc(f.phone2Name)})</small>` : ''}` : ''}<br><small style="color:var(--mut)">${esc(f.email) || 'no email'}</small></td><td>${rateText(f)}<br><small style="color:var(--mut)">${f.rate == null ? 'buys packages' : METHOD_SHORT[f.method]}${f.card ? ' · ' + esc(f.card) : ''}</small></td><td><span class="ml">Credits: </span>${f.credits}${f.pcredits ? ` <small>+${f.pcredits} 1-on-1</small>` : ''}</td><td>${f.waiver ? '<span class="pill ok">Signed</span>' : '<span class="pill w">Missing</span>'}</td><td><div class="acts"><button class="btn sm" onclick="famModal(${f.id})">Edit</button><button class="btn g sm" onclick="dm(${f.id})">Message</button></div></td></tr>`).join('') || '<tr><td colspan=7 style="color:var(--mut)">No families yet — add your current students with "+ Add family" or "Import list".</td></tr>'}</table></div>`;
  },
  pay() {
    const sum = (st) => S.payments.filter((p) => p.st == st).reduce((a, p) => a + p.amt, 0);
    return `<h1>Payments</h1><p class="sub">Card payments through Stripe are recorded automatically. Mark Zelle, Venmo and cash payments as paid here.</p>
    <div class="grid g4">${payPie('All time · collected vs. outstanding', sum('Paid'), sum('Due'))}<div class="card kpi"><b>${S.families.filter((f) => f.rate != null).length}</b><span>Families on a custom rate</span></div><div class="card kpi"><b>${S.families.filter((f) => f.card).length}</b><span>Cards on file</span></div></div>
    <div class="grid g2" style="margin-top:16px"><div class="card" style="overflow:auto"><div class="toolbar"><h2 style="margin:0">Transactions</h2><span style="flex:1"></span><button class="btn" onclick="charge()">+ Charge or record payment</button></div><table><tr><th>Date</th><th>Family</th><th>Item</th><th>Amount</th><th>Status</th><th></th></tr>${S.payments.slice().reverse().map((p) => `<tr><td>${p.d}</td><td>${esc(fam(p.fid).parent)}</td><td>${esc(p.item)}</td><td>${fmt(p.amt)}</td><td><span class="pill ${p.st == 'Paid' ? 'ok' : p.st == 'Due' ? 'w' : 'n'}">${p.st}</span>${p.m ? `<br><small style="color:var(--mut)">${esc(p.m)}</small>` : ''}</td><td><div class="acts">${p.st == 'Due' ? `<button class="btn sm" onclick="paidModal(${p.id})">Mark paid</button><button class="btn g sm" onclick="payAct('sendReminder',${p.id},'Reminder texted')">Text reminder</button>${fam(p.fid).card ? `<button class="btn g sm" onclick="payAct('chargeCard',${p.id},'Card charged')">Charge card</button>` : ''}<button class="btn g sm" onclick="voidPay(${p.id})">Void</button>` : p.st == 'Paid' ? `<button class="btn g sm" onclick="refund(${p.id})">Refund</button>` : ''}</div></td></tr>`).join('') || '<tr><td colspan=6 style="color:var(--mut)">No payments yet.</td></tr>'}</table></div>
    <div class="grid" style="align-content:start"><div class="card"><h2>Zelle & Venmo</h2><p class="sub" style="margin:0">Shown to parents and included in payment reminder texts.</p><label>Zelle (email or phone)</label><input id="zz" value="${esc(S.settings.zelle)}" placeholder="469-288-2265 (HandsFree Soccer Academy LLC)"><label>Venmo username</label><input id="vv" value="${esc(S.settings.venmo)}" placeholder="@handsfree"><button class="btn" style="margin-top:12px" onclick="saveZV()">Save</button></div>
    <div class="card"><h2>How billing works</h2><div class="msg"><b>Monthly rates</b> are billed on each family's bill day.</div><div class="msg"><b>Weekly rates</b> are billed every Monday.</div><div class="msg"><b>Per-session rates</b> are billed every Monday for the sessions attended the week before.</div><div class="msg">Then: <b>Auto card</b> families are charged automatically, <b>Pay link</b> families get a text with a secure link, and <b>Zelle/Venmo</b> families get a text with your Zelle/Venmo info (plus a card option). Unpaid bills get a follow-up text after 3 days.</div></div></div></div>`;
  },
  msg() {
    return `<h1>Messages</h1><p class="sub">Text & email families individually, by session, or by age group.</p><div class="grid g2"><div class="card"><h2>Compose</h2>
    <label>Send to</label><select id="mTo"><option value="All families">All families</option><option value="regulars">Families with weekly spots</option>${AGE.slice(0, 3).map((a) => `<option value="age:${a.k}">${a.n} families</option>`).join('')}<option value="today">Today's sessions</option>${S.families.map((f) => `<option value="${f.id}">${esc(f.parent)}</option>`).join('')}</select>
    <label>Channel</label><select id="mCh"><option>SMS + Email</option><option>SMS</option><option>Email</option></select>
    <label>Template</label><select onchange="$('#mBody').value=this.value"><option value="">— choose —</option><option>Reminder: your player has training tomorrow. Please arrive 10 min early if possible, with water and turf shoes.</option><option>Facility update: tonight's sessions are cancelled. Credits have been returned to your account.</option><option>New sessions just opened! Groups are capped at 5 players — book early.</option><option>Friendly reminder: you have an outstanding balance. You can pay in the Training Hub or by Zelle/Venmo.</option></select>
    <label>Message</label><textarea id="mBody" rows="5"></textarea><button class="btn" style="margin-top:12px" onclick="send()">Send</button>
    <h2 style="margin-top:24px">Sent</h2>${S.messages.slice().reverse().map((m) => `<div class="msg"><b>${esc(m.to)}</b> · <small>${esc(m.ch)} · ${m.d}</small><br>${esc(m.body)}</div>`).join('') || '<p class="sub">Nothing sent yet.</p>'}</div>
    <div class="card"><h2>Inbox</h2>${S.inbox.slice().reverse().map((m) => `<div class="msg"><b>${esc(m.from ? fam(m.from).parent : 'System / unknown number')}</b> <small>${m.d}</small><br>${esc(m.body).replace(/\n/g, '<br>')}<br>${m.from ? `<button class="btn g sm" style="margin-top:6px" onclick="dm(${m.from})">Reply</button>` : ''}</div>`).join('') || '<p class="sub">No messages.</p>'}</div></div>`;
  },
  fac() {
    const ss = S.sessions.filter((s) => s.date >= TD && s.date < addD(TD, 21)), c = ss.reduce((a, s) => a + s.cap, 0), u = c ? ss.reduce((a, s) => a + s.roster.length, 0) / c : 0;
    const pattern = {}; ss.forEach((s) => { const k = DAYN[wday(s.date)]; (pattern[k] ||= new Set()).add(s.time); });
    const order = DAYN.filter((d) => pattern[d]);
    return `<h1>Facility</h1><p class="sub">${COACH} · ${LOCS.facility.addr} · also Celebration Park, ${LOCS.celebration.addr}</p><div class="grid g3"><div class="card kpi"><b>${ss.length}</b><span>Sessions in the next 3 weeks</span></div><div class="card kpi"><b>${Math.round(u * 100)}%</b><span>Player capacity used</span><div style="background:var(--line);border-radius:6px;height:8px;margin-top:8px"><div style="width:${u * 100}%;background:var(--red);height:8px;border-radius:6px"></div></div></div><div class="card kpi"><b>${ss.reduce((a, s) => a + s.cap - s.roster.length, 0)}</b><span>Open spots to fill</span></div></div>
    <div class="grid g2" style="margin-top:16px"><div class="card"><h2>Maintenance & tasks</h2>${S.tasks.map((t) => `<div class="msg"><label style="display:flex;gap:10px;align-items:center;margin:0;color:var(--ink)"><input type="checkbox" style="width:auto" ${t.done ? 'checked' : ''} onchange="toggleTask(${t.id})"> <span style="${t.done ? 'text-decoration:line-through;color:var(--mut)' : ''}">${esc(t.t)}</span></label></div>`).join('') || '<p class="sub">No tasks yet.</p>'}<div class="row" style="margin-top:10px"><input id="nt" placeholder="New task…"><button class="btn" style="flex:0" onclick="addTask()">Add</button></div></div>
    <div class="card"><h2>Hours & policies</h2>${order.map((d) => `<div class="msg"><b>${d}</b> · ${[...pattern[d]].sort().map(t12).join(', ')}</div>`).join('') || '<div class="msg">No sessions scheduled yet.</div>'}<div class="msg">Cancellation: 24 hrs for credit back</div><div class="msg">Group size: 4 (ages 5–7), 5 (ages 8–14) · 1-on-1: $50</div></div></div>`;
  },
  book() {
    if (mode == 'guest') return guestBook();
    const f = fam(S.me), due = S.payments.filter((p) => p.fid == f.id && p.st == 'Due');
    const line = f.rate != null ? `Your rate: <b>${fmt(f.rate)} per ${f.period}</b> — no credits needed for group sessions.` : `You have <b>${f.credits} session credit${f.credits == 1 ? '' : 's'}</b>${f.pcredits ? `, <b>${f.pcredits} 1-on-1 credit${f.pcredits == 1 ? '' : 's'}</b>` : ''}${f.scredits ? `, <b>${f.scredits} Speed & Agility credit${f.scredits == 1 ? '' : 's'}</b>` : ''}.`;
    return `${typeof campBanner == 'function' ? campBanner() : ''}<div class="hero"><h1>Book training</h1><p>Small groups of 4–5 players, ages 5–14, plus homeschool, Speed & Agility and 1-on-1 sessions. ${line}</p>${weeklyText(f) ? `<p>Weekly spot${f.standing.length > 1 ? 's' : ''}: <b>${esc(weeklyText(f))}</b> — booked for you automatically.</p>` : ''}<div class="acts"><button class="btn" onclick="go('buy')">${due.length ? `Pay ${fmt(due.reduce((a, p) => a + p.amt, 0))} due` : 'Packages & payments'}</button><button class="btn g" onclick="mo=moAdd(TD.slice(0,7),1);go('month')">See ${MONTHN(moAdd(TD.slice(0, 7), 1)).split(' ')[0]} schedule</button></div></div>${weekBar()}${weekGrid(false)}${speedCard()}${whereCard()}`;
  },
  mine() {
    const f = fam(S.me), mine = S.sessions.filter((s) => s.date >= TD && s.roster.some((r) => r.fid == f.id));
    return `<h1>My Kids</h1><p class="sub">${esc(f.parent)} · ${f.rate != null ? rateText(f) : `${f.credits} credits remaining`}</p><div class="grid g3">${f.kids.map((k) => `<div class="card"><h2>${esc(k.n)}</h2><p class="sub" style="margin:0">Age ${k.a} · ${ageName(groupOf(k.a))}</p>${weeklyText(f, k.id) ? `<p style="margin:8px 0 0"><span class="tag wk" style="margin:0">Every ${esc(weeklyText(f, k.id))}</span></p>` : ''}</div>`).join('')}
    <div class="card"><h2>Waiver</h2>${f.waiver ? '<span class="pill ok">Signed</span>' : '<p class="sub">Required before your first session.</p><button class="btn" onclick="waiver()">Review & sign</button>'}</div>
    <div class="card"><h2>Add a player</h2><button class="btn g" onclick="addPlayer()">+ Add player</button></div>
    <div class="card"><h2>Speed & Agility</h2><p class="sub" style="margin:0 0 8px">${f.scredits || 0} Speed & Agility credit${f.scredits == 1 ? '' : 's'} on your account · $20 per session</p>${(S.requests || []).filter((r) => r.kind == 'speed').map((r) => `<div class="msg"><b>Requested${r.kid ? ' for ' + esc(r.kid) : ''}</b> <small>${r.d}</small><br><small>${esc([r.days, r.times].filter(Boolean).join(' · '))}${r.note ? ' — ' + esc(r.note) : ''}</small><br><small style="color:var(--mut)">Coach Omeiza will confirm a time by text and email.</small> <button class="btn g sm" style="float:right" onclick="cancelReq(${r.id})">Cancel request</button></div>`).join('')}<button class="btn g" onclick="speedPick()">Book Speed & Agility</button></div>
    <div class="card"><h2>1-on-1 sessions</h2><p class="sub" style="margin:0 0 8px">${f.pcredits || 0} 1-on-1 credit${f.pcredits == 1 ? '' : 's'} on your account</p>${(S.requests || []).filter((r) => r.kind != 'speed').map((r) => `<div class="msg"><b>Requested${r.kid ? ' for ' + esc(r.kid) : ''}</b> <small>${r.d}</small><br><small>${esc([r.days, r.times].filter(Boolean).join(' · '))}${r.note ? ' — ' + esc(r.note) : ''}</small><br><small style="color:var(--mut)">Coach Omeiza will confirm a time by text and email.</small> <button class="btn g sm" style="float:right" onclick="cancelReq(${r.id})">Cancel request</button></div>`).join('')}<button class="btn ${f.pcredits > 0 ? '' : 'g'}" onclick="privatePick()">${f.pcredits > 0 ? 'Book or request a 1-on-1' : 'Get a 1-on-1 · $50'}</button></div></div>
    <div class="card" style="margin-top:16px;overflow:auto"><h2>Upcoming bookings</h2><table><tr><th>Date</th><th>Player</th><th>Session</th><th></th></tr>${mine.flatMap((s) => s.roster.filter((r) => r.fid == f.id).map((r) => `<tr><td>${dlabel(s.date)} ${t12(s.time)}</td><td>${esc(r.kid)}${r.st ? ' <span class="tag wk">weekly</span>' : ''}</td><td>${KIND[s.kind]} · ${ageShort(s.age)}</td><td><button class="btn g sm" onclick="cancelB(${r.bid})">Can't make it</button></td></tr>`)).join('') || '<tr><td colspan=4 style="color:var(--mut)">No upcoming sessions.</td></tr>'}</table>
    <p class="sub" style="font-size:12px;margin-top:10px">Cancel at least 24 hours ahead to get your credit back.</p></div>`;
  },
  buy() {
    if (mode == 'guest') return guestBuy();
    const f = fam(S.me), due = S.payments.filter((p) => p.fid == f.id && p.st == 'Due'), zv = zvText();
    return `<h1>Pay & packages</h1>${due.length ? `<div class="card" style="margin-bottom:16px;border-color:var(--warn)"><h2>Amount due</h2>${due.map((p) => `<div class="row msg"><span>${esc(p.item)}<br><small>${p.d}</small></span><span style="text-align:right"><b>${fmt(p.amt)}</b> <button class="btn sm" onclick="payDue(${p.id})">Pay by card</button></span></div>`).join('')}${zv ? `<div class="note">Prefer Zelle or Venmo? Send to ${zv} and include your child's name. Coach will mark it paid.</div>` : ''}</div>` : ''}
    <div class="grid g2" style="margin-bottom:16px"><div class="card"><h2>Your billing</h2><div class="msg">Plan: <b>${rateText(f)}</b></div>${f.rate != null ? `<div class="msg">Pays by: <b>${METHOD_SHORT[f.method]}</b></div>` : ''}<div class="msg">Card on file: <b>${f.card ? esc(f.card) : 'None'}</b> <button class="btn g sm" style="float:right" onclick="saveCard()">${f.card ? 'Replace card' : 'Save a card'}</button></div><p class="sub" style="font-size:12px;margin:8px 0 0">Saving a card lets HandsFree Soccer charge your training automatically. Cards are stored securely by Stripe.</p></div>
    <div class="card"><h2>Other ways to pay</h2>${zv ? `<div class="msg">${zv}</div>` : '<p class="sub">Card payments below.</p>'}</div></div>
    <h2>Packages</h2><p class="sub">Group credits work for any small-group or homeschool session for your player's age. Secure checkout by Stripe.</p><div class="grid g4">${MAINPKG.map(([k, n, p, c]) => `<div class="card pkg"><h2>${n}</h2><b>${fmt(p)}</b><p class="sub">${k == 'private' ? 'Private session with Coach Omeiza' : c + ' session' + (c > 1 ? 's' : '') + ' · ' + fmt(Math.round((p / c) * 100) / 100) + '/ea'}</p><button class="btn" onclick="${k == 'private' ? 'privatePick()' : `checkout('${k}')`}">Buy</button></div>`).join('')}</div>${speedCard()}`;
  },
  pmsg() {
    return `<h1>Message Coach</h1><p class="sub">Questions about scheduling, progress, or billing. You can also text us at (469) 288-2265.</p><div class="card" style="max-width:600px"><textarea id="pm" rows="5" placeholder="Type your message…"></textarea><button class="btn" style="margin-top:10px" onclick="pmsg()">Send</button>
    <h2 style="margin-top:20px">Updates from the academy</h2>${S.messages.slice().reverse().map((m) => `<div class="msg"><small>${m.d}</small><br>${esc(m.body)}</div>`).join('') || '<p class="sub">No updates yet.</p>'}</div>`;
  },
};

/* ---------- Owner: sessions ---------- */
function checkin(sid, bid) { act('checkin', { bid }, () => { const r = sess(sid).roster.find((x) => x.bid == bid); r.in = !r.in; }); }
function promo() { go('msg'); $('#mBody').value = 'Spots just opened this week! Small groups (max 5 players) — book now in the HandsFree Training Hub.'; }
function clearTeam(id) { if (!confirm('Re-open this session to all families? If you are refunding the $150, do it in Stripe.')) return; act('clearTeam', { sid: id }, () => { sess(id).team = null; }).then((r) => { if (!r.error) { toast('Session re-opened'); adminSess(id); } }); }
function adminSess(id) {
  const s = sess(id), left = s.cap - s.roster.length;
  const kids = allKids().filter((k) => !s.roster.some((r) => r.pid == k.id)).sort((a, b) => fitsAge(b.a, s.age) - fitsAge(a.a, s.age) || a.n.localeCompare(b.n));
  modal(`<h2>${t12(s.time)} · ${ageShort(s.age)}${kindTag(s.kind)}</h2><p class="sub">${dlabel(s.date)} · ${locLink(s)} · ${COACH} · ${s.roster.length}/${s.cap} spots filled</p>
  ${s.team ? `<div class="note" style="margin:0 0 10px">Reserved as a full Speed & Agility group by <b>${esc(fam(s.team).parent)}</b> ($150). Closed to other families — add their players below. <button class="link" style="color:var(--red)" onclick="clearTeam(${id})">Re-open to everyone</button></div>` : ''}
  <table><tr><th>Player</th><th>Parent</th><th>Paid by</th><th>Attending</th><th></th></tr>${s.roster.map((r) => `<tr><td>${esc(r.kid)}${r.st ? ' <span class="tag wk">weekly</span>' : ''}</td><td>${esc(fam(r.fid).parent)}</td><td><small>${s.team && s.team == r.fid && r.pay == 'free' ? 'full group ($150)' : PAYTAG[r.pay] || 'credit'}</small></td><td>${CONF[r.cf] || '<small style="color:var(--mut)">No reply yet</small>'}</td><td><button class="btn g sm" onclick="removeB(${id},${r.bid})">Remove</button></td></tr>`).join('') || '<tr><td colspan=5 style="color:var(--mut)">No players yet</td></tr>'}</table>
  ${left > 0 && kids.length ? `<div class="sec"><h3>Add a player</h3><div class="row"><select id="abk">${kids.map((k) => `<option value="${k.id}">${esc(k.n)} (${k.a}) — ${esc(k.parent)}${fitsAge(k.a, s.age) ? '' : ' · other age'}</option>`).join('')}</select><select id="abm"><option value="auto">Their usual (rate or credit)</option><option value="credit">Use a credit</option><option value="plan">Covered by their rate</option><option value="owed">Charge ${s.kind == 'private' ? '$50' : s.kind == 'speed' ? '$20' : '$40'} (add to balance)</option><option value="free">No charge</option></select></div><button class="btn sm" style="margin-top:8px" onclick="adminBook(${id})">Add to session</button></div>` : ''}
  <div class="row" style="margin-top:16px;flex-wrap:wrap"><button class="btn g" onclick="editSess(${id})">Edit session</button><button class="btn g" onclick="textRoster(${id})">Text roster</button>${s.roster.length ? `<button class="btn g" onclick="recapForm(${id})">Post recap</button>` : ''}<button class="btn g" onclick="cancelSess(${id})">Cancel session</button><button class="btn" onclick="closeM()">Done</button></div>`);
}
async function adminBook(sid) {
  const pid = +$('#abk').value, m = $('#abm').value, k = allKids().find((x) => x.id == pid);
  const r = await act('adminBook', { sid, pid, mode: m }, () => demoBook(k.fid, sid, pid, m == 'auto' ? 'standing' : m, { skipAge: true }));
  if (!r.error) { toast(`${k.n} added`); adminSess(sid); }
}
async function removeB(sid, bid) {
  const r = await act('removeBooking', { bid }, () => { const s = sess(sid); const b = s.roster.find((x) => x.bid == bid); s.roster = s.roster.filter((x) => x !== b); demoRelease(b, s); });
  if (!r.error) adminSess(sid);
}
async function textRoster(sid) {
  const s = sess(sid), body = `Reminder: training ${dlabel(s.date)} at ${t12(s.time)} at ${LOC(s).name}, ${LOC(s).addr}. Map: ${LOC(s).map} Please reply YES to confirm or NO if your player can't make it. Please arrive 10 minutes early if possible.`;
  const r = await act('send', { audience: 'session:' + sid, channel: 'SMS', body }, () => S.messages.push({ d: nowLabel(), to: `${s.roster.length} families`, ch: 'SMS', body }));
  if (!r.error) { closeM(); toast('Reminder sent'); }
}
async function cancelSess(sid) {
  if (!confirm('Cancel this session? Booked families are notified and any credits they used are returned.')) return;
  const r = await act('cancelSession', { sid }, () => { const s = sess(sid); s.roster.forEach((x) => demoRelease(x, s)); S.sessions = S.sessions.filter((x) => x.id != sid); S.messages.push({ d: nowLabel(), to: 'Affected families', ch: 'SMS + Email', body: `Session ${dlabel(s.date)} ${t12(s.time)} cancelled.` }); });
  if (!r.error) { closeM(); toast('Session cancelled and families notified'); }
}
const kindSel = (id, v = 'group') => `<select id="${id}" onchange="kindChanged('${id}')">${Object.entries(KIND).map(([k, n]) => `<option value="${k}" ${v == k ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
const ageSel = (id, v = '8-10') => `<select id="${id}">${AGE.map((a) => `<option value="${a.k}" ${v == a.k ? 'selected' : ''}>${a.n}</option>`).join('')}</select>`;
function kindChanged(id) { const k = $('#' + id).value, cap = $('#' + id.replace(/k$/, 'c')); if (cap) { cap.value = k == 'private' ? 1 : capFor($('#' + id.replace(/k$/, 'a'))?.value, k); cap.max = capMax(k); const ph = $('#' + id.replace(/k$/, 'ph')); if (ph) ph.style.display = k == 'private' ? '' : 'none'; } if (k != 'group') { const a = $('#' + id.replace(/k$/, 'a')); if (a) a.value = 'all'; } }
function sessForm(p, s = {}) {
  return `<div class="row"><div><label>Date</label><input type="date" id="${p}d" value="${s.date || TD}"></div><div><label>Start time</label><input type="time" step="900" id="${p}t" value="${s.time || '16:00'}"></div></div>
  <div class="row"><div><label>Type</label>${kindSel(p + 'k', s.kind)}</div><div><label>Age group</label>${ageSel(p + 'a', s.age)}</div><div style="flex:0 0 90px"><label>Max players</label><input type="number" id="${p}c" min="1" max="${capMax(s.kind)}" value="${s.cap || 5}"></div></div><p class="hint" id="${p}ph" style="margin:-4px 0 8px;${s.kind == 'private' ? '' : 'display:none'}">1-on-1s hold 1 player, or 2 if two players share the session (e.g. siblings or a buddy). Each player pays the 1-on-1 price.</p>
  <label>Location</label>${locSel(p + 'l', s.loc)}`;
}
function newSess() {
  modal(`<h2>New session</h2><p class="sub">Any day, any time — e.g. Monday 12 PM homeschool or Wednesday 2 PM 1-on-1.</p>${sessForm('x', { cap: 5 })}
  <label>Repeat</label><select id="xw"><option value="1">Just this date</option><option value="4">Weekly for 4 weeks</option><option value="8">Weekly for 8 weeks</option><option value="12">Weekly for 12 weeks</option></select>
  <div class="note">Players with a matching weekly spot are booked into new sessions automatically.</div>
  <div class="row" style="margin-top:14px"><button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="addSess()">Create</button></div>`);
}
async function addSess() {
  const a = { date: $('#xd').value, time: $('#xt').value, kind: $('#xk').value, age: $('#xa').value, cap: +$('#xc').value, weeks: +$('#xw').value, loc: $('#xl').value };
  if (!a.date || !a.time) return toast('Pick a date and time');
  const r = await act('createSession', a, () => {
    let made = 0, skipped = 0; const ids = [];
    for (let i = 0; i < a.weeks; i++) { const id = demoInsert(addD(a.date, 7 * i), a); id ? (made++, ids.push(id)) : skipped++; }
    return { made, skipped, standing: demoStanding(ids) };
  });
  if (!r.error) { closeM(); toast(`Created ${r.made} session${r.made == 1 ? '' : 's'}${r.skipped ? `; ${r.skipped} skipped (time already taken)` : ''}${r.standing?.booked ? `; ${r.standing.booked} weekly players booked` : ''}`); }
}
function editSess(id) {
  const s = sess(id);
  modal(`<h2>Edit session</h2><p class="sub">${dlabel(s.date)} ${t12(s.time)} · ${s.roster.length} booked</p>${sessForm('e', s)}
  ${s.roster.length ? `<label style="display:flex;gap:8px;color:var(--ink)"><input type="checkbox" id="en" style="width:auto" checked> Text & email the ${s.roster.length} booked famil${s.roster.length == 1 ? 'y' : 'ies'} if the date, time or location changes</label>` : ''}
  <div class="row" style="margin-top:14px"><button class="btn g" onclick="adminSess(${id})">Back</button><button class="btn" onclick="saveSess(${id})">Save changes</button></div>`);
}
async function saveSess(id) {
  const s = sess(id), a = { sid: id, date: $('#ed').value, time: $('#et').value, kind: $('#ek').value, age: $('#ea').value, cap: +$('#ec').value, loc: $('#el').value, notify: $('#en') ? $('#en').checked : true };
  const r = await act('editSession', a, () => {
    const cap = Math.min(Math.max(a.cap || capFor(a.age, a.kind), 1), capMax(a.kind));
    if (s.roster.length > cap) demoFail(`${s.roster.length} players are booked — remove some before lowering the size to ${cap}`);
    if (S.sessions.some((x) => x.id != id && x.date == a.date && x.time == a.time)) demoFail('Another session is already at that date and time');
    const moved = a.date != s.date || a.time != s.time || a.loc != (s.loc || 'facility');
    Object.assign(s, { date: a.date, time: a.time, kind: a.kind, age: a.age, cap, loc: a.loc });
    S.sessions.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
    if (moved && a.notify && s.roster.length) S.messages.push({ d: nowLabel(), to: `${s.roster.length} booked families`, ch: 'SMS + Email', body: `Session moved to ${dlabel(a.date)} ${t12(a.time)}` });
    return { moved, told: moved && a.notify ? s.roster.length : 0 };
  });
  if (!r.error) { toast(r.told ? `Saved — ${r.told} famil${r.told == 1 ? 'y' : 'ies'} notified` : 'Session updated'); adminSess(id); }
}

/* ---------- Owner: schedule builder ---------- */
let BS = null;
function buildSched() { BS = { days: [...DEFAULT_DAYS], slots: DEFAULT_SLOTS.map((x) => ({ ...x })) }; drawBuilder(); }
function readBuilder() {
  if (!$('#bs')) return;
  BS.start = $('#bs').value; BS.weeks = $('#bw').value; BS.loc = $('#bl').value;
  BS.days = $$('.bd:checked').map((x) => +x.value);
  BS.slots = $$('.slot').map((el, i) => ({ time: $('#bt' + i).value, kind: $('#bk' + i).value, age: $('#ba' + i).value }));
}
function drawBuilder() {
  modal(`<h2>Build schedule</h2><p class="sub">Choose your days and time slots. Sessions that already exist are skipped, and weekly-spot players are booked automatically.</p>
  <div class="row"><div><label>Starting</label><input type="date" id="bs" value="${BS.start || TD}"></div><div><label>Weeks</label><select id="bw">${[1, 2, 4, 6, 8, 12].map((w) => `<option ${w == (BS.weeks || 4) ? 'selected' : ''}>${w}</option>`).join('')}</select></div></div>
  <label>Location</label>${locSel('bl', BS.loc)}
  <label>Days</label><div class="days">${DAYN.map((d, i) => `<label><input type="checkbox" class="bd" value="${i}" ${BS.days.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div>
  <label>Time slots (same on every chosen day)</label>${BS.slots.map((s, i) => `<div class="slot"><input type="time" step="900" id="bt${i}" value="${s.time}"><select id="bk${i}">${Object.entries(KIND).map(([k, n]) => `<option value="${k}" ${s.kind == k ? 'selected' : ''}>${n}</option>`).join('')}</select><select id="ba${i}">${AGE.map((a) => `<option value="${a.k}" ${s.age == a.k ? 'selected' : ''}>${a.n}</option>`).join('')}</select><button class="btn g" title="Remove" onclick="readBuilder();BS.slots.splice(${i},1);drawBuilder()">×</button></div>`).join('')}
  <button class="btn g sm" style="margin-top:8px" onclick="readBuilder();BS.slots.push({time:'12:00',kind:'homeschool',age:'all'});drawBuilder()">+ Add time slot</button>
  <div class="note">Need different times on different days (e.g. Mon & Wed homeschool at 12 PM)? Build once for Tue/Thu/Fri/Sat, then again for Mon/Wed with their own slots.</div>
  <div class="row" style="margin-top:14px"><button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="genSched()">Create sessions</button></div>`);
}
async function genSched() {
  readBuilder();
  const { start, days, slots, loc } = BS, weeks = +BS.weeks;
  if (!days.length) return toast('Pick at least one day');
  if (!slots.length || slots.some((s) => !s.time)) return toast('Every slot needs a time');
  const r = await act('generateSchedule', { start, weeks, days, slots, loc }, () => {
    let made = 0, skipped = 0; const ids = [];
    for (let d = 0; d < weeks * 7; d++) { const date = addD(start, d); if (!days.includes(wday(date))) continue; slots.forEach((sl) => { const id = demoInsert(date, sl); id ? (made++, ids.push(id)) : skipped++; }); }
    return { made, skipped, standing: demoStanding(ids) };
  });
  if (!r.error) { closeM(); toast(`Created ${r.made} sessions${r.skipped ? `, skipped ${r.skipped} existing` : ''}${r.standing?.booked ? `; ${r.standing.booked} weekly players booked` : ''}`); }
}

/* ---------- Owner: families ---------- */
let FK = [];
function famModal(fid) {
  const f = fid ? fam(fid) : { parent: '', phone: '', email: '', notes: '', rate: null, period: 'month', method: 'outside', billDay: 1, kids: [], standing: [], credits: 0, pcredits: 0 };
  FK = fid ? f.kids.map((k) => ({ id: k.id, name: k.n, age: k.a })) : [{ name: '', age: '' }];
  modal(`<h2>${fid ? 'Edit family' : 'Add family'}</h2>
  <label>Parent name</label><input id="fp" value="${esc(f.parent)}">
  <div class="row"><div><label>Mobile phone</label><input id="fph" type="tel" value="${esc(phoneFmt(f.phone))}" placeholder="(469) 555-1234"></div><div><label>Email (optional)</label><input id="fe" type="email" value="${esc(f.email)}"></div></div>
  <div class="row"><div><label>Second phone (optional)</label><input id="fph2" type="tel" value="${esc(phoneFmt(f.phone2 || ''))}" placeholder="Other parent / guardian"></div><div><label>Whose number?</label><input id="fph2n" value="${esc(f.phone2Name || '')}" placeholder="e.g. Dad, Mom, Grandma"></div></div>
  <p class="hint" style="margin:4px 0 0;font-size:12.5px;color:var(--mut)">The second number gets the same texts (reminders, updates, payments) and can log in with its own code.${f.phone2Stop ? ' <b style="color:var(--red)">This number replied STOP, so it gets no texts until it replies START.</b>' : ''}</p>
  <div class="sec"><h3>Players</h3><div id="fkids"></div><button class="btn g sm" style="margin-top:6px" onclick="readKids();FK.push({name:'',age:''});drawKids()">+ Add player</button></div>
  <div class="sec"><h3>Pricing</h3><select id="fr" onchange="rateUI()"><option value="std" ${f.rate == null ? 'selected' : ''}>Standard — buys packages / drop-ins</option><option value="custom" ${f.rate != null ? 'selected' : ''}>Custom rate (keep their current price)</option></select>
  <div id="frc"><div class="row"><div><label>Amount ($)</label><input id="fra" type="number" min="1" step="1" value="${f.rate ?? ''}" placeholder="e.g. 170"></div><div><label>Per</label><select id="frp" onchange="rateUI()">${['session', 'week', 'month'].map((p) => `<option value="${p}" ${f.period == p ? 'selected' : ''}>${p}</option>`).join('')}</select></div><div id="fbdw"><label>Bill on day</label><select id="fbd">${Array.from({ length: 28 }, (_, i) => `<option ${f.billDay == i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></div></div>
  <label>How they pay</label><select id="fm">${Object.entries(METHOD).map(([k, n]) => `<option value="${k}" ${f.method == k ? 'selected' : ''}>${n}</option>`).join('')}</select><div class="note" id="frn"></div></div></div>
  ${fid ? `<div class="sec"><h3>Weekly spots</h3><p class="sub" style="margin:0 0 6px;font-size:13px">Booked automatically into matching sessions every week (2 weeks ahead).</p>${f.standing.map((s) => `<div class="row msg"><span>${esc(f.kids.find((k) => k.id == s.pid)?.n || '')} — every ${DAYF[s.wd]} ${t12(s.time)}</span><span style="flex:0"><button class="btn g sm" onclick="rmStanding(${fid},${s.id})">Remove</button></span></div>`).join('') || '<p class="sub" style="font-size:13px;margin:0">None yet.</p>'}
    ${f.kids.length ? `<div class="row" style="margin-top:8px"><select id="sp">${f.kids.map((k) => `<option value="${k.id}">${esc(k.n)}</option>`).join('')}</select><select id="sw">${DAYF.map((d, i) => `<option value="${i}" ${i == 2 ? 'selected' : ''}>${d}</option>`).join('')}</select><input type="time" step="900" id="stt" value="16:00"><button class="btn sm" style="flex:0 0 auto" onclick="addStanding(${fid})">Add</button></div>` : ''}</div>
  <div class="sec"><h3>Card & billing</h3><div class="msg">Card on file: <b>${f.card ? esc(f.card) : 'none'}</b></div><div class="acts" style="margin-top:8px"><button class="btn g sm" onclick="famAct('textCardSetup',${fid},'Card setup link texted')">Text card-setup link</button>${f.card ? `<button class="btn g sm" onclick="famAct('removeCard',${fid},'Card removed')">Remove card</button>` : ''}${f.rate != null ? `<button class="btn g sm" onclick="famAct('billNow',${fid},'Bill created and sent')">Bill now</button>` : ''}</div>
    <div class="row" style="margin-top:8px"><div><label>Group credits</label><input id="fcr" type="number" min="0" value="${f.credits}"></div><div><label>1-on-1 credits</label><input id="fpc" type="number" min="0" value="${f.pcredits || 0}"></div><div><label>Speed credits</label><input id="fsc" type="number" min="0" value="${f.scredits || 0}"></div><button class="btn g sm" style="flex:0 0 auto;margin-top:26px" onclick="saveCredits(${fid})">Update</button></div>${planBox(f)}</div>`
    : `<label style="display:flex;gap:8px;color:var(--ink);margin-top:14px"><input type="checkbox" id="fw" style="width:auto"> Waiver already on file (paper)</label>`}
  <label>Notes (only you see these)</label><textarea id="fn" rows="2">${esc(f.notes || '')}</textarea>
  <div class="row" style="margin-top:14px">${fid ? `<button class="btn g" onclick="delFam(${fid})">Delete</button>` : ''}<button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="saveFam(${fid || 0})">${fid ? 'Save' : 'Add family'}</button></div>`);
  drawKids(); rateUI(); planUI();
}
// Billing plan: every N sessions / monthly from a date / never charge
function planText(p, f) {
  if (!p) return 'Standard billing (as set under Pricing).';
  if (p.mode == 'never') return '<b>Never charged.</b> Bookings are free and no bills are made.';
  if (p.mode == 'monthly') return `<b>$${f.rate} a month</b> on day ${f.billDay}, first bill ${dlabel(p.start)}.`;
  if (p.upcoming) return `<b>$${f.rate} every ${p.every} sessions.</b> First bill ${dlabel(p.start)}, then the day after every ${p.every}th session.${p.covered ? ` Starts with ${p.covered} already paid.` : ''}`;
  const nxt = p.left > 0 && p.lastCovered ? ` · next bill the day after ${dlabel(p.lastCovered)}` : p.left <= 0 ? ' · next bill goes out with today\'s billing' : '';
  return `<b>$${f.rate} every ${p.every} sessions</b> (counting from ${dlabel(p.start)}). ${p.used} used of ${p.covered} paid · <b>${Math.max(0, p.left)} left</b>${nxt}${p.due ? ` · ${p.due} unpaid` : ''}.`;
}
function planBox(f) {
  const p = f.plan, m = p?.mode || 'standard', t = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  return `<div style="margin-top:12px"><label>Billing plan</label><div class="msg">${planText(p, f)}</div>
  <div class="row" style="margin-top:6px;flex-wrap:wrap"><div><label>Plan</label><select id="bpm" onchange="planUI()">${[['standard', 'Standard'], ['sessions', 'Every N sessions'], ['monthly', 'Monthly from a date'], ['never', 'Never charge']].map(([k, n]) => `<option value="${k}" ${m == k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
  <div class="bp-s bp-m"><label>Amount ($)</label><input id="bpa" type="number" min="1" value="${f.rate ?? ''}"></div>
  <div class="bp-s"><label>Sessions per payment</label><input id="bpn" type="number" min="1" value="${p?.every ?? 4}"></div>
  <div class="bp-s bp-m"><label id="bpdl">Count sessions from</label><input id="bpd" type="date" value="${p?.start || t}"></div>
  <div class="bp-s"><label>Already paid for</label><input id="bpc" type="number" min="0" value="" placeholder="same as sessions"></div>
  <button class="btn g sm" style="flex:0 0 auto;margin-top:26px" onclick="savePlan(${f.id})">Save plan</button></div>
  <p class="hint" style="margin:4px 0 0;font-size:12.5px;color:var(--mut)">Every N sessions: the next bill goes out the day after the last paid session. "Already paid for" is only used when you change the plan.</p></div>`;
}
function planUI() { const m = $('#bpm')?.value; if (!m) return; document.querySelectorAll('.bp-s').forEach((e) => (e.style.display = m == 'sessions' || (m == 'monthly' && e.classList.contains('bp-m')) ? '' : 'none')); $('#bpdl').textContent = m == 'monthly' ? 'First bill on' : 'Count sessions from'; }
async function savePlan(fid) {
  const m = $('#bpm').value, d = $('#bpd').value;
  try { await post('/api/action', { op: 'setBillPlan', fid, plan: m, amount: $('#bpa').value, every: $('#bpn').value, start: d, covered: $('#bpc').value, billDay: +d.slice(8, 10) || 1 }); toast('Billing plan saved'); closeM(); await load(); }
  catch (e) { toast(e.message); }
}
function drawKids() { $('#fkids').innerHTML = FK.map((k, i) => k.remove ? '' : `<div class="row" style="margin-top:6px"><input id="kn${i}" placeholder="Player name" value="${esc(k.name)}"><input id="ka${i}" type="number" min="5" max="14" placeholder="Age" value="${k.age}" style="flex:0 0 80px"><button class="btn g sm" style="flex:0 0 auto" onclick="readKids();FK[${i}].remove=true;drawKids()">×</button></div>`).join(''); }
function readKids() { FK.forEach((k, i) => { if (!k.remove && $('#kn' + i)) { k.name = $('#kn' + i).value.trim(); k.age = $('#ka' + i).value; } }); }
function rateUI() {
  const on = $('#fr').value == 'custom', per = $('#frp').value;
  $('#frc').style.display = on ? '' : 'none'; $('#fbdw').style.visibility = per == 'month' ? 'visible' : 'hidden';
  $('#frn').textContent = per == 'month' ? 'Billed once a month on the day you pick.' : per == 'week' ? 'Billed every Monday.' : 'Billed every Monday for the sessions they were booked into the week before. They can book group sessions without credits.';
}
async function saveFam(fid) {
  readKids();
  const custom = $('#fr').value == 'custom';
  const a = { parent: $('#fp').value.trim(), phone: $('#fph').value.trim(), phone2: $('#fph2').value.trim(), phone2Name: $('#fph2n').value.trim(), email: $('#fe').value.trim(), notes: $('#fn').value, rate: custom ? $('#fra').value : '', period: $('#frp').value, method: $('#fm').value, billDay: +$('#fbd').value,
    kids: FK.filter((k) => k.id || (!k.remove && k.name)).map((k) => ({ id: k.id, name: k.name, age: +k.age, remove: !!k.remove })), waiverOnFile: $('#fw')?.checked };
  if (!a.parent) return toast('Parent name is required');
  if (!a.phone && !a.email) return toast('Enter a phone number (or email)');
  if (a.phone && a.phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '').length != 10) return toast('Phone number should be 10 digits');
  if (a.phone2 && a.phone2.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '').length != 10) return toast('Second phone should be 10 digits');
  if (custom && !(+a.rate > 0)) return toast('Enter the custom rate amount');
  if (a.kids.some((k) => !k.remove && (!k.name || !(k.age >= 5 && k.age <= 14)))) return toast('Each player needs a name and an age from 5 to 14');
  if (!fid) a.kids = a.kids.filter((k) => !k.remove);
  const r = await act(fid ? 'editFamily' : 'addFamily', fid ? { fid, ...a } : a, () => demoSaveFam(fid, a));
  if (!r.error) { toast(fid ? 'Family saved' : 'Family added — now add their weekly spots'); if (!fid && r.fid) famModal(r.fid); else closeM(); }
}
async function addStanding(fid) {
  const pid = +$('#sp').value, wd = +$('#sw').value, time = $('#stt').value;
  if (!time) return toast('Pick a time');
  const r = await act('addStanding', { pid, wd, time }, () => {
    const f = fam(fid); if (f.standing.some((s) => s.pid == pid && s.wd == wd && s.time == time)) demoFail('That weekly spot already exists');
    const st = { id: S.nextId++, pid, wd, time }; f.standing.push(st);
    const res = demoStanding(null, st.id);
    return { ...res, note: res.booked ? '' : `No ${DAYF[wd]} ${t12(time)} sessions on the schedule in the next 2 weeks yet — they'll be booked automatically once you add them.` };
  });
  if (!r.error) { toast(r.note || `Weekly spot added — booked into ${r.booked} upcoming session${r.booked == 1 ? '' : 's'}`); famModal(fid); }
}
async function rmStanding(fid, id) {
  if (!confirm('Remove this weekly spot? Their upcoming auto-booked sessions for it are cancelled too.')) return;
  const r = await act('removeStanding', { id }, () => { let n = 0; S.sessions.filter((s) => s.date >= TD).forEach((s) => s.roster = s.roster.filter((b) => { if (b.sid_st == id) { demoRelease(b, s); n++; return false; } return true; })); const f = fam(fid); f.standing = f.standing.filter((s) => s.id != id); return { removed: n }; });
  if (!r.error) { toast(`Weekly spot removed${r.removed ? ` (${r.removed} upcoming booking${r.removed == 1 ? '' : 's'} cancelled)` : ''}`); famModal(fid); }
}
async function famAct(op, fid, ok) {
  const r = await act(op, { fid }, () => {
    const f = fam(fid);
    if (op == 'billNow') { if (f.rate == null) demoFail('Set a custom rate first'); S.payments.push({ id: S.nextId++, d: TD, fid, item: f.period == 'month' ? 'Monthly training' : f.period == 'week' ? 'Weekly training' : 'Sessions this week', amt: f.rate, st: 'Due', m: '' }); }
    if (op == 'removeCard') f.card = '';
    if (op == 'textCardSetup') S.messages.push({ d: nowLabel(), to: f.parent, ch: 'SMS', body: 'Save your card for automatic payments: [secure link]' });
  });
  if (!r.error) { toast(r.charged ? 'Card charged' : ok); famModal(fid); }
}
async function saveCredits(fid) { const r = await act('adjustCredits', { fid, credits: +$('#fcr').value, pcredits: +$('#fpc').value, scredits: +$('#fsc').value }, () => { const f = fam(fid); f.credits = +$('#fcr').value; f.pcredits = +$('#fpc').value; f.scredits = +$('#fsc').value; }); if (!r.error) { toast('Credits updated'); famModal(fid); } }
async function delFam(fid) { if (!confirm('Delete this family, their players, bookings and payment history? This cannot be undone.')) return; const r = await act('deleteFamily', { fid }, () => { S.families = S.families.filter((f) => f.id != fid); S.sessions.forEach((s) => (s.roster = s.roster.filter((b) => b.fid != fid))); }); if (!r.error) closeM(); }
function importFams() {
  modal(`<h2>Import current students</h2><p class="sub">Paste one player per line: <b>Parent, Phone, Player, Age, Rate, Per</b>. Rate and Per are optional (per = session, week or month). Siblings: use the same phone on separate lines. You can paste straight from a spreadsheet.</p>
  <textarea id="imp" rows="8" placeholder="Jane Doe, 469-555-1234, Leo, 9, 170, month&#10;Jane Doe, 469-555-1234, Mia, 6&#10;Bob Ray, 214-555-9876, Sam, 12, 20, session"></textarea>
  <div class="note">Imported families are marked as having a waiver on file, pay by Zelle/Venmo by default, and can log in with their phone number. Add their weekly spots afterward with Edit.</div><div id="impr"></div>
  <div class="row" style="margin-top:14px"><button class="btn g" onclick="closeM()">Close</button><button class="btn" onclick="doImport()">Import</button></div>`);
}
async function doImport() {
  const text = $('#imp').value;
  const r = await act('importFamilies', { text }, () => demoImport(text));
  if (!r.error) { importFams(); $('#impr').innerHTML = `<div class="note" style="color:var(--ink)"><b>Imported ${r.families} famil${r.families == 1 ? 'y' : 'ies'}, ${r.kids} player${r.kids == 1 ? '' : 's'}.</b>${r.errors.length ? '<br>' + r.errors.map(esc).join('<br>') : ''}</div>`; }
}

/* ---------- Owner: payments ---------- */
function charge() {
  modal(`<h2>Charge or record a payment</h2><label>Family</label><select id="cf">${S.families.map((f) => `<option value="${f.id}">${esc(f.parent)}</option>`)}</select>
  <label>What for</label><select id="ci" onchange="['#cc','#cg','#cgh'].forEach((x)=>$(x).style.display=this.value=='custom'?'':'none')">${PKGS.map(([k, n, p]) => `<option value="${k}">${n} · ${fmt(p)} (adds credits)</option>`)}<option value="custom">Custom charge (e.g. sibling deal)</option></select>
  <div id="cc" style="display:none" class="row"><div><label>Description</label><input id="cd" placeholder="October training"></div><div style="flex:0 0 120px"><label>Amount ($)</label><input id="ca" type="number" min="1"></div></div>
  <div id="cg" style="display:none" class="row"><div><label>Group sessions included</label><input id="cgc" type="number" min="0" max="100" value="0" inputmode="numeric"></div><div><label>1-on-1 sessions included</label><input id="cgp" type="number" min="0" max="100" value="0" inputmode="numeric"></div></div>
  <p id="cgh" class="hint" style="display:none;margin-top:4px">Credits are added to the family automatically once this is paid, and siblings share them. Example: Sibling deal, $250, 8 group sessions.</p>
  <label>Status</label><select id="cs" onchange="$('#cpm').style.display=this.value=='Paid'?'':'none';$('#csn').style.display=this.value=='Due'?'':'none'"><option value="Paid">Already paid</option><option value="Due">Due — they still owe it</option></select>
  <div id="cpm"><label>Paid with</label><select id="cm"><option>Zelle</option><option>Venmo</option><option>Cash</option><option>Check</option><option>Card</option></select></div>
  <label id="csn" style="display:none;gap:8px;color:var(--ink)"><input type="checkbox" id="cst" style="width:auto" checked> Text and email them now with a payment link (card, Zelle or Venmo)</label>
  <div class="row" style="margin-top:14px"><button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="savePay()">Save</button></div>`);
}
async function savePay() {
  const fid = +$('#cf').value, pkg = $('#ci').value, status = $('#cs').value, method = $('#cm').value, send = $('#cst').checked;
  const custom = pkg == 'custom', item = $('#cd').value.trim(), amount = +$('#ca').value;
  if (custom && (!item || !(amount > 0))) return toast('Enter a description and amount');
  const args = custom ? { fid, item, amount, status, method, send, gc: +$('#cgc').value || 0, gp: +$('#cgp').value || 0 } : { fid, pkg, status, method, send };
  const r = await act('recordPayment', args, () => { const p = PKGS.find((x) => x[0] == pkg); S.payments.push({ id: S.nextId++, d: TD, fid, item: custom ? item : p[1], amt: custom ? amount : p[2], st: status, m: status == 'Paid' ? method : '' }); if (status == 'Paid' && p) { if (pkg == 'private') fam(fid).pcredits = (fam(fid).pcredits || 0) + 1; else fam(fid).credits += p[3]; } });
  if (!r.error) { closeM(); toast(status == 'Due' && send ? 'Charge created and sent' : 'Saved'); }
}
function paidModal(id) {
  const p = S.payments.find((x) => x.id == id);
  modal(`<h2>Mark paid</h2><p class="sub">${esc(fam(p.fid).parent)} · ${esc(p.item)} · <b>${fmt(p.amt)}</b></p><label>Paid with</label><select id="pm2"><option>Zelle</option><option>Venmo</option><option>Cash</option><option>Check</option><option>Card</option></select><div class="row" style="margin-top:14px"><button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="doPaid(${id})">Mark paid</button></div>`);
}
async function doPaid(id) { const method = $('#pm2').value; const r = await act('markPaid', { id, method }, () => Object.assign(S.payments.find((p) => p.id == id), { st: 'Paid', m: method })); if (!r.error) { closeM(); toast('Marked paid'); } }
async function payAct(op, id, ok) {
  const r = await act(op, { id }, () => { const p = S.payments.find((x) => x.id == id); if (op == 'chargeCard') Object.assign(p, { st: 'Paid', m: 'Card' }); else S.messages.push({ d: nowLabel(), to: fam(p.fid).parent, ch: 'SMS', body: `Payment of ${fmt(p.amt)} for ${p.item} is due.` }); });
  if (!r.error) toast(ok);
}
function voidPay(id) { if (confirm('Void this charge? It will be removed and the family will no longer owe it.')) act('voidPayment', { id }, () => (S.payments = S.payments.filter((p) => p.id != id))).then((r) => !r.error && toast('Charge voided')); }
function refund(id) { if (confirm('Refund this payment? Card payments are refunded through Stripe. Zelle/Venmo/cash refunds you send yourself.')) act('refund', { id }, () => (S.payments.find((p) => p.id == id).st = 'Refunded')).then((r) => !r.error && toast('Refund recorded')); }
async function saveZV() { const zelle = $('#zz').value.trim(), venmo = $('#vv').value.trim().replace(/^@/, ''); const r = await act('saveSettings', { zelle, venmo }, () => (S.settings = { zelle, venmo })); if (!r.error) toast('Saved'); }

/* ---------- Owner: messages & tasks ---------- */
async function send() {
  const audience = $('#mTo').value, channel = $('#mCh').value, body = $('#mBody').value;
  if (!body.trim()) return toast('Write a message first');
  const label = $('#mTo').selectedOptions[0].text;
  const r = await act('send', { audience, channel, body }, () => S.messages.push({ d: nowLabel(), to: label, ch: channel, body }));
  if (!r.error) toast('Message sent to ' + label);
}
function dm(fid) { closeM(); view = 'msg'; render(); $('#mTo').value = String(fid); $('#mBody').focus(); }
function addTask() { const t = $('#nt').value.trim(); if (t) act('addTask', { title: t }, () => S.tasks.push({ id: Date.now(), t, done: false })); }
function toggleTask(id) { act('toggleTask', { id }, () => { const t = S.tasks.find((x) => x.id == id); t.done = !t.done; }); }

/* ---------- Parent actions ---------- */
function bookSess(id) {
  if (mode == 'guest') return guestSess(id);
  const s = sess(id), f = fam(S.me), elig = f.kids.filter((k) => fitsAge(k.a, s.age)), priv = s.kind == 'private', speed = s.kind == 'speed';
  const left = s.team == 'other' ? 0 : s.cap - s.roster.length;
  const label = priv ? ((f.pcredits || 0) > 0 ? 'Book · 1-on-1 credit' : 'Pay $50 & book') : speed ? ((f.scredits || 0) > 0 ? 'Book · Speed credit' : 'Pay $20 & book') : f.rate != null ? 'Book' : f.credits > 0 ? 'Book · 1 credit' : 'Pay $40 & book';
  const team = speed && !s.team && !s.roster.length && elig.length && f.waiver ? `<div class="sec"><h3>Bring your own group</h3><p class="sub" style="margin:0 0 8px">Reserve the whole session for your team or friends — up to ${s.cap} players for $150. It closes to other families, and ${COACH} adds your players.</p><div class="row">${elig.length > 1 ? `<select id="tmk">${elig.map((k) => `<option value="${k.id}">${esc(k.n)}</option>`).join('')}</select>` : `<input type="hidden" id="tmk" value="${elig[0].id}">`}<button class="btn" onclick="checkout('speedteam', ${id}, +$('#tmk').value)">Reserve full group · $150</button></div></div>` : '';
  modal(`<h2>${t12(s.time)} ${KIND[s.kind].toLowerCase()} session</h2><p class="sub">${dlabel(s.date)} · ${ageShort(s.age)} · ${COACH}</p><p class="sub" style="margin-top:-8px">${locLink(s)}</p><p><b>${left}</b> of ${s.cap} spot${s.cap == 1 ? '' : 's'} left${priv ? ' · $50 private session' : speed ? ' · $20 per player' : f.rate != null ? ` · billed at your rate (${fmt(f.rate)}/${f.period})` : ''}</p>
  ${!f.waiver ? '<p class="pill w">Sign the waiver in the My Kids tab before booking.</p>' : ''}
  ${!elig.length ? '<p class="pill w">None of your players are in this age group.</p>' : elig.map((k) => {
    const b = s.roster.some((r) => r.fid == f.id && r.pid == k.id);
    return `<div class="row msg"><span>${esc(k.n)} (${k.a})</span><span style="text-align:right">${b ? '<span class="pill ok">Booked</span>' : `<button class="btn sm" ${left < 1 || !f.waiver ? 'disabled' : ''} onclick="doBook(${id},${k.id})">${label}</button>`}</span></div>`;
  }).join('')}${s.team == 'other' ? '<p class="pill n">Reserved for a private group — please pick another time.</p>' : s.team == 'mine' ? `<p class="note">You reserved this session for your group. Text ${COACH} your players' names and ages and they'll be added.</p>` : ''}${team}<button class="btn g" style="margin-top:12px" onclick="closeM()">Close</button>`);
}
async function doBook(sid, pid) {
  const f = fam(S.me), k = f.kids.find((x) => x.id == pid), s = sess(sid);
  if (LIVE) {
    try {
      const r = await post('/api/action', { op: 'book', sid, pid });
      if (r.needPayment) return checkout(r.pkg || 'drop', sid, pid);
      closeM(); toast(`${k.n} is booked. Confirmation sent by text.`); await load();
    } catch (e) { if (e.need == 'survey') return surveyGate(famPrefill(k), () => doBook(sid, pid)); toast(e.message); await load(); }
    return;
  }
  try {
    const r = demoBook(f.id, sid, pid, 'auto');
    if (r.needPayment) { const pkg = r.pkg || 'drop', [, n, p, c] = PKGS.find((x) => x[0] == pkg); return demoCheckout(n, p, c, pkg, () => { demoBook(f.id, sid, pid, 'auto'); closeM(); toast(`${k.n} booked. Confirmation sent by text.`); render(); }); }
    closeM(); toast(`${k.n} booked. Confirmation sent by text.`); render();
  } catch (e) { toast(e.message); }
}
function cancelB(bid) { act('cancel', { bid }, () => { let refunded = false; S.sessions.forEach((s) => (s.roster = s.roster.filter((r) => { if (r.bid != bid) return true; refunded = demoRelease(r, s); return false; }))); return { refunded }; }).then((r) => !r.error && toast(r.refunded ? 'Cancelled — credit returned' : 'Cancelled. Coach has been notified.')); }
async function checkout(pkg, sid, pid) {
  if (!LIVE) { const [, n, p, c] = PKGS.find((x) => x[0] == pkg); return demoCheckout(n, p, c, pkg); }
  try { const r = await post('/api/checkout', { pkg, sid, pid }); location.href = r.url; } catch (e) { if (e.need == 'survey') return surveyGate(famPrefill(fam(S.me).kids.find((x) => x.id == pid)), () => checkout(pkg, sid, pid)); toast(e.message); }
}
function payDue(id) {
  const p = S.payments.find((x) => x.id == id);
  if (LIVE) { location.href = p.url; return; }
  modal(`<h2>Pay (demo)</h2><p class="sub">${esc(p.item)} · <b>${fmt(p.amt)}</b></p><p class="sub">In live mode this opens Stripe's secure checkout page.</p><button class="btn" style="width:100%" id="payb">Simulate payment</button>`);
  $('#payb').onclick = () => { Object.assign(p, { st: 'Paid', m: 'Card' }); closeM(); toast('Payment received — thank you'); render(); };
}
function saveCard() {
  const f = fam(S.me);
  if (LIVE) { location.href = f.setupUrl; return; }
  modal(`<h2>Save a card (demo)</h2><p class="sub">In live mode this opens Stripe's secure page to save your card for automatic payments.</p><button class="btn" style="width:100%" id="payb">Simulate saving Visa •••• 4242</button>`);
  $('#payb').onclick = () => { f.card = 'Visa •••• 4242'; f.method = 'card'; closeM(); toast('Card saved'); render(); };
}
function demoCheckout(item, amt, credits, pkg, cb) {
  modal(`<h2>Checkout (demo)</h2><p class="sub">${item} · <b>${fmt(amt)}</b></p><p class="sub">In live mode this button opens Stripe's secure checkout page (card, Apple Pay, Google Pay).</p><button class="btn" style="width:100%" id="payb">Simulate payment of ${fmt(amt)}</button>`);
  $('#payb').onclick = () => { const f = fam(S.me); if (pkg == 'private') f.pcredits = (f.pcredits || 0) + credits; else f.credits += credits; S.payments.push({ id: S.nextId++, d: TD, fid: f.id, item, amt, st: 'Paid', m: 'Card' }); closeM(); if (cb) cb(); else { toast(`Payment received — ${credits} credit${credits == 1 ? '' : 's'} added`); render(); } };
}
function waiver() {
  modal(`<h2>Participation waiver</h2><div style="max-height:220px;overflow:auto;font-size:13px;color:var(--mut);border:1px solid var(--line);border-radius:9px;padding:10px">${WAIVER_TEXT}</div><label>Type your full name to sign</label><input id="wn"><label style="display:flex;gap:8px;align-items:flex-start;color:var(--ink)"><input type="checkbox" id="wa" style="width:auto;margin-top:3px"> I have read and agree to this waiver on behalf of my child(ren).</label><button class="btn" style="width:100%;margin-top:12px" onclick="signW()">Sign waiver</button>`);
}
async function signW() { if (!$('#wn').value.trim() || !$('#wa').checked) return toast('Type your name and check the box to sign'); const r = await act('waiver', { name: $('#wn').value.trim() }, () => (fam(S.me).waiver = true)); if (!r.error) { closeM(); toast('Waiver signed'); } }
function addPlayer() { modal(`<h2>Add a player</h2><div class="row"><div><label>Name</label><input id="pn"></div><div><label>Age (5–14)</label><input id="pa" type="number" min="5" max="14"></div></div><button class="btn" style="width:100%;margin-top:12px" onclick="savePlayer()">Add</button>`); }
async function savePlayer() { const name = $('#pn').value.trim(), age = +$('#pa').value; if (!name || age < 5 || age > 14) return toast('Name and age 5–14 required'); const r = await act('addPlayer', { name, age }, () => fam(S.me).kids.push({ id: S.nextId++, n: name, a: age })); if (!r.error) closeM(); }
async function pmsg() { const body = $('#pm').value.trim(); if (!body) return; const r = await act('message', { body }, () => S.inbox.push({ id: S.nextId++, from: S.me, body, d: 'Just now', read: false })); if (!r.error) toast('Message sent to HandsFree Soccer'); }

/* ---------- Demo-mode engine (mirrors the server rules, in memory) ---------- */
function demoInsert(date, { time, kind = 'group', age, cap }) {
  if (S.sessions.some((s) => s.date == date && s.time == time)) return null;
  const id = S.nextId++; S.sessions.push({ id, date, time, dur: 60, kind, age, room: ROOM, coach: COACH, cap: Math.min(Math.max(+cap || capFor(age, kind), 1), capMax(kind)), roster: [] });
  S.sessions.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time)); return id;
}
function demoBook(fid, sid, pid, m, { skipAge = false, standingId = null } = {}) {
  const f = fam(fid), k = f.kids.find((x) => x.id == pid), s = sess(sid), priv = s.kind == 'private';
  if (!skipAge && !fitsAge(k.a, s.age)) demoFail(`${k.n} is not in this session's age group`);
  if (s.roster.some((r) => r.pid == pid)) demoFail(`${k.n} is already booked for this session`);
  if (s.roster.length >= s.cap) demoFail('Sorry — that session is full.');
  let pay = m;
  if (m == 'auto' || m == 'standing') pay = f.rate != null && !priv ? 'plan' : 'credit';
  if (pay == 'credit') {
    const key = priv ? 'pcredits' : 'credits';
    if ((f[key] || 0) > 0) f[key]--;
    else if (m == 'auto') return { needPayment: true, pkg: priv ? 'private' : null };
    else if (m == 'standing') pay = 'owed';
    else demoFail(`${f.parent} has no ${priv ? '1-on-1 ' : ''}credits left`);
  }
  const bid = S.nextId++;
  s.roster.push({ bid, fid, pid, kid: k.n, in: false, pay, st: !!standingId, sid_st: standingId });
  if (pay == 'owed') S.payments.push({ id: S.nextId++, d: TD, fid, item: `${priv ? '1-on-1' : 'Session'} — ${dlabel(s.date)} ${t12(s.time)}`, amt: priv ? 50 : 40, st: 'Due', m: '', bid });
  return { ok: true, pay };
}
function demoRelease(b, s) {
  if (b.pay == 'credit') { const f = fam(b.fid); if (s.kind == 'private') f.pcredits = (f.pcredits || 0) + 1; else f.credits++; return true; }
  if (b.pay == 'owed') S.payments = S.payments.filter((p) => !(p.bid == b.bid && p.st == 'Due'));
  return false;
}
function demoStanding(ids, standingId) {
  let booked = 0; const skipped = [];
  S.families.forEach((f) => f.standing.forEach((st) => {
    if (standingId && st.id != standingId) return;
    S.sessions.filter((s) => s.date >= TD && s.date < addD(TD, 14) && wday(s.date) == st.wd && s.time == st.time && (!ids || ids.includes(s.id)) && !s.roster.some((r) => r.pid == st.pid))
      .forEach((s) => { try { demoBook(f.id, s.id, st.pid, 'standing', { skipAge: true, standingId: st.id }); booked++; } catch (e) { skipped.push(e.message); } });
  }));
  return { booked, skipped };
}
function demoSaveFam(fid, a) {
  const phone = a.phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  if (S.families.some((f) => f.id != fid && ((phone && f.phone == phone) || (a.email && f.email == a.email)))) demoFail('Another family already uses that phone or email');
  const fields = { parent: a.parent, phone, email: a.email, notes: a.notes, rate: a.rate === '' ? null : +a.rate, period: a.rate === '' ? null : a.period, method: a.method, billDay: a.billDay };
  if (fid) {
    const f = fam(fid); Object.assign(f, fields);
    a.kids.forEach((k) => { if (k.id && k.remove) f.kids = f.kids.filter((x) => x.id != k.id); else if (k.id) Object.assign(f.kids.find((x) => x.id == k.id), { n: k.name, a: k.age }); else f.kids.push({ id: S.nextId++, n: k.name, a: k.age }); });
    return { ok: true };
  }
  const f = { id: S.nextId++, ...fields, credits: 0, pcredits: 0, waiver: !!a.waiverOnFile, card: '', standing: [], kids: a.kids.map((k) => ({ id: S.nextId++, n: k.name, a: k.age })) };
  S.families.push(f); S.families.sort((x, y) => x.parent.localeCompare(y.parent));
  return { ok: true, fid: f.id };
}
function demoImport(text) {
  let families = 0, kids = 0; const errors = [];
  text.split('\n').map((l) => l.trim()).filter((l) => l && !/^parent\b/i.test(l)).forEach((line, i) => {
    const [parent, phone, kid, age, rate, per] = line.split(/\t|,/).map((x) => (x || '').trim());
    const ph = (phone || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
    if (ph.length != 10) return errors.push(`Line ${i + 1}: bad phone`);
    if (kid && !(+age >= 5 && +age <= 14)) return errors.push(`Line ${i + 1}: Age for ${kid} must be 5–14`);
    let f = S.families.find((x) => x.phone == ph);
    if (!f) { const r = rate ? +rate.replace(/[$\s]/g, '') : null; f = { id: S.nextId++, parent, phone: ph, email: '', notes: '', rate: r, period: r == null ? null : /mon/i.test(per) ? 'month' : /week/i.test(per) ? 'week' : 'session', method: 'outside', billDay: 1, credits: 0, pcredits: 0, waiver: true, card: '', standing: [], kids: [] }; S.families.push(f); families++; }
    if (kid) { f.kids.push({ id: S.nextId++, n: kid, a: +age }); kids++; }
  });
  S.families.sort((x, y) => x.parent.localeCompare(y.parent));
  return { ok: true, families, kids, errors };
}
function seed() {
  const fams = [
    { id: 1, parent: 'Jessica Martin', phone: '4695550142', email: 'jmartin@mail.com', kids: [{ id: 11, n: 'Ethan', a: 9 }, { id: 12, n: 'Ava', a: 6 }], credits: 3, pcredits: 0, waiver: true, rate: 170, period: 'month', method: 'outside', billDay: 1, card: '', standing: [{ id: 501, pid: 11, wd: 2, time: '17:00' }, { id: 502, pid: 12, wd: 4, time: '16:00' }] },
    { id: 2, parent: 'Carlos Rivera', phone: '2145550199', email: '', kids: [{ id: 21, n: 'Mateo', a: 12 }], credits: 6, pcredits: 1, waiver: true, rate: null, period: null, method: 'outside', billDay: 1, card: '', standing: [] },
    { id: 3, parent: 'Priya Shah', phone: '9725550110', email: 'pshah@mail.com', kids: [{ id: 31, n: 'Arjun', a: 7 }], credits: 0, pcredits: 0, waiver: false, rate: null, period: null, method: 'outside', billDay: 1, card: '', standing: [] },
    { id: 4, parent: 'Mike Johnson', phone: '4695550177', email: '', kids: [{ id: 41, n: 'Liam', a: 13 }, { id: 42, n: 'Noah', a: 10 }], credits: 0, pcredits: 0, waiver: true, rate: 20, period: 'session', method: 'card', billDay: 1, card: 'Visa •••• 4242', standing: [{ id: 503, pid: 41, wd: 6, time: '18:00' }] }];
  S = { role: 'admin', me: 1, sessions: [], families: fams, nextId: 1000, settings: { zelle: '469-288-2265 (HandsFree Soccer Academy LLC)', venmo: 'handsfree' }, payments: [], messages: [], inbox: [], tasks: [] };
  for (let d = 0; d < 28; d++) {
    const date = addD(TD, d), w = wday(date);
    if (DEFAULT_DAYS.includes(w)) DEFAULT_SLOTS.forEach((sl) => demoInsert(date, sl));
    if (w == 1 || w == 3) { demoInsert(date, { time: '12:00', kind: 'homeschool', age: 'all' }); demoInsert(date, { time: '14:00', kind: 'private', age: 'all' }); }
  }
  demoStanding();
  const kidsFor = (s) => fams.flatMap((f) => f.kids.map((k) => ({ fid: f.id, pid: k.id, a: k.a }))).filter((k) => fitsAge(k.a, s.age));
  S.sessions.filter((s) => s.kind == 'group' && s.date < addD(TD, 10)).forEach((s, i) => kidsFor(s).slice(0, i % 3).forEach((k) => { try { demoBook(k.fid, s.id, k.pid, 'free'); } catch {} }));
  const m = TD.slice(0, 8);
  S.payments.push({ id: 1, d: m + '01', fid: 2, item: '8-Session Pack', amt: 250, st: 'Paid', m: 'Card' }, { id: 2, d: m + '01', fid: 1, item: 'Monthly training', amt: 170, st: 'Paid', m: 'Zelle' }, { id: 3, d: m + '02', fid: 4, item: '4 sessions × $20', amt: 80, st: 'Paid', m: 'Card' }, { id: 4, d: TD, fid: 3, item: 'Drop-in Session', amt: 40, st: 'Due', m: '' });
  S.messages.push({ d: 'Earlier', to: 'All families', ch: 'SMS + Email', body: 'Reminder: facility closed Sunday for turf maintenance.' });
  S.inbox.push({ id: 1, from: 1, body: 'Can Ava switch to the Thursday 5 PM group?', d: 'Yesterday, 8:15 PM', read: false }, { id: 2, from: 3, body: 'Where do I sign the waiver?', d: 'Yesterday, 6:40 PM', read: false });
  S.tasks.push({ id: 1, t: 'Replace goal net', done: false }, { id: 2, t: 'Restock cones & pinnies', done: true });
  return S;
}


/* ---------- Visitors (no account needed) ---------- */
function speedCard() {
  const n = S.sessions.filter((s) => s.kind == 'speed' && s.date >= TD && !s.team && s.roster.length < s.cap).length;
  return `<div class="card speedc" style="margin-top:16px"><div><span class="tag speed" style="margin:0 0 6px">New</span><h2 style="margin:4px 0">Speed & Agility</h2><p class="sub" style="margin:0">${SPEED_INFO} Group credits don't apply.</p></div>
  <div class="speed-p"><div><b>$20</b><small>per player</small></div><div><b>$150</b><small>full group · up to 8</small></div></div>
  <button class="btn" onclick="speedPick()">${n ? 'See Speed & Agility times' : mode == 'parent' ? 'Request a Speed & Agility time' : 'Ask about Speed & Agility'}</button></div>`;
}
function speedPick() {
  const open = S.sessions.filter((s) => s.kind == 'speed' && s.date >= TD && !s.team && s.roster.length < s.cap);
  const par = mode == 'parent';
  if (!open.length) return par ? parentReq('speed') : modal(`<h2>Speed & Agility</h2><p class="sub">${SPEED_INFO}</p><p>No Speed & Agility times are posted right now. Call or text <b>(469) 288-2265</b>, or log in to request a time, and ${COACH} will set one up for you or your group.</p><button class="btn" style="width:100%" onclick="closeM();renderLogin()">Parent log in</button><button class="btn g" style="width:100%;margin-top:8px" onclick="closeM()">Close</button>`);
  modal(`<h2>Speed & Agility times</h2><p class="sub">${SPEED_INFO}</p>${open.slice(0, 12).map((s) => `<button class="btn g" style="width:100%;margin-top:8px" onclick="closeM();bookSess(${s.id})">${dlabel(s.date)} · ${t12(s.time)} · ${s.cap - s.roster.length} spot${s.cap - s.roster.length == 1 ? '' : 's'} left</button>`).join('')}${par ? `<button class="btn" style="width:100%;margin-top:14px" onclick="parentReq('speed')">None of these work — request a time</button>` : ''}<button class="btn g" style="width:100%;margin-top:8px" onclick="closeM()">Close</button>`);
}
const PKG_INFO = { drop: 'One small-group or homeschool session', p4: '4 group sessions · $37.50 each', p8: '8 group sessions · $31.25 each', private: 'Private session with Coach Omeiza' };
function guestBook() {
  return `${typeof campBanner == 'function' ? campBanner() : ''}<div class="hero"><h1>Book training</h1><p>Small groups of 4–5 players, ages 5–14, plus homeschool, Speed & Agility and 1-on-1 sessions with ${COACH}. Pick a time below — no account needed. You'll just enter your info at checkout.</p><div class="acts"><button class="btn" onclick="go('buy')">See packages</button><button class="btn g" onclick="mo=moAdd(TD.slice(0,7),1);go('month')">See ${MONTHN(moAdd(TD.slice(0, 7), 1)).split(' ')[0]} schedule</button><button class="btn g" onclick="renderLogin()">Already have credits? Log in</button></div></div><div class="card" style="margin:0 0 16px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between"><span><b>Text alerts:</b> get appointment reminders, booking confirmations, schedule changes and payment reminders by text.</span><a class="btn g" href="/text-alerts.html">Sign up for text alerts</a></div>${weekBar()}${weekGrid(false)}${speedCard()}<div style="margin-top:16px">${whereCard()}</div><p class="disc" style="margin-top:18px"><a href="/questionnaire.html">Player questionnaire</a> · <a href="/rent.html">Rent the space</a> · <a href="/text-alerts.html">Text alerts sign-up</a> · <a href="/sms-consent.html">How text opt-in works</a> · <a href="/terms.html">Terms</a> · <a href="/privacy.html">Privacy</a></p>`;
}
function guestBuy() {
  return `<h1>Packages</h1><p class="sub">Group credits work for any small-group or homeschool session for your player's age. Secure checkout by Stripe — no account needed.</p><div class="grid g4">${MAINPKG.map(([k, n, p]) => `<div class="card pkg"><h2>${n}</h2><b>${fmt(p)}</b><p class="sub">${PKG_INFO[k]}</p><button class="btn" onclick="${k == 'private' ? 'privatePick()' : `guestForm('${k}')`}">Choose</button></div>`).join('')}</div>
${speedCard()}
  <p class="sub" style="margin-top:16px">After you buy a pack, log in with the email you used at checkout to book your sessions. Questions? Call or text (469) 288-2265.</p>`;
}
function guestSess(id) {
  const s = sess(id), left = s.team ? 0 : s.cap - s.roster.length, priv = s.kind == 'private', speed = s.kind == 'speed';
  const pk = priv ? 'private' : speed ? 'speed' : 'drop', price = priv ? '$50' : speed ? '$20' : '$40';
  modal(`<h2>${t12(s.time)} ${KIND[s.kind].toLowerCase()} session</h2>${speed ? `<p class="sub">${SPEED_INFO}</p>` : ''}<p class="sub">${dlabel(s.date)} · ${ageShort(s.age)} · ${COACH}</p><p class="sub" style="margin-top:-8px">${locLink(s)}</p>
  <p><b>${left}</b> of ${s.cap} spot${s.cap == 1 ? '' : 's'} left</p>
  ${left < 1 ? `<p class="pill n">${s.team ? 'Reserved for a private group' : 'This session is full'} — please pick another time.</p>` : `<button class="btn" style="width:100%" onclick="guestForm('${pk}', ${id})">Book ${speed ? 'one player' : 'this session'} · ${price}</button>
  ${speed && !s.roster.length ? `<button class="btn g" style="width:100%;margin-top:8px" onclick="guestForm('speedteam', ${id})">Reserve the full group (up to ${s.cap} players) · $150</button><p class="hint" style="margin-top:8px">Full group: the session closes to other families and ${COACH} adds your players after checkout.</p>` : ''}
  ${priv || speed ? '' : `<p class="hint" style="margin-top:10px">Coming often? Save with a <a href="#" style="color:var(--red)" onclick="closeM();go('buy');return false">4 or 8-session pack</a>.</p>`}`}
  <p class="hint" style="margin-top:10px">Already bought a pack? <a href="#" style="color:var(--red)" onclick="closeM();renderLogin();return false">Log in</a> to use your credits.</p>
  <button class="btn g" style="margin-top:12px" onclick="closeM()">Close</button>`);
}
function guestForm(pkg, sid, req) {
  const [, n, price] = PKGS.find((x) => x[0] == pkg), s = sid ? sess(sid) : null;
  let g = {}; try { g = JSON.parse(localStorage.getItem('hfsGuest') || '{}'); } catch {}
  const ages = s && s.age != 'all' ? ` (this session is for ${ageName(s.age).toLowerCase()})` : '';
  modal(`<h2>${s ? `${pkg == 'speedteam' ? 'Reserve full group' : 'Book'} ${t12(s.time)} · ${dlabel(s.date)}` : req ? 'Request a 1-on-1 time' : n} — ${fmt(price)}</h2><p class="sub">${req ? `Tell us when works, pay securely with Stripe, and ${COACH} will confirm your time by text and email.` : "Just a few details, then you'll pay securely with Stripe."}</p>
  <label for="gp">Parent / guardian name</label><input id="gp" autocomplete="name" value="${esc(g.parent)}">
  <label for="gph">Mobile phone</label><input id="gph" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(469) 555-0123" value="${esc(phoneFmt(g.phone))}" oninput="this.value=fmtTyping(this.value)">
  <label for="gem">Email (optional — for your receipt and to log in later)</label><input id="gem" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" value="${esc(g.email)}">
  <div class="row"><div><label for="gk">Player's first name</label><input id="gk" value="${esc(g.kid)}"></div><div><label for="ga">Age${ages}</label><input id="ga" type="number" min="5" max="14" inputmode="numeric" value="${esc(g.age)}"></div></div>
  ${req ? reqFields() : ''}
  <label class="chk"><input type="checkbox" id="gw"> <span>I'm the parent/guardian and I agree to the <a href="#" style="color:var(--red)" onclick="document.getElementById('gwt').hidden=!document.getElementById('gwt').hidden;return false">participation waiver</a>.</span></label>
  <div id="gwt" class="note" hidden>${esc(WAIVER_TEXT)}</div>
  <label class="chk"><input type="checkbox" id="gs"> <span>Optional: Yes, text me HandsFree Soccer Academy appointment reminders for my child's training sessions, booking confirmations, schedule changes and cancellations, payment due reminders with payment links, and login verification codes. Message frequency varies (about 1–8 per week). Msg & data rates may apply. Reply HELP for help, STOP to opt out. Consent is not required to book. <a href="/terms.html" target="_blank" style="color:var(--red)">Terms</a> · <a href="/privacy.html" target="_blank" style="color:var(--red)">Privacy</a></span></label>
  <button class="btn" id="gbtn" style="width:100%;margin-top:14px" onclick="guestPay('${pkg}', ${sid || 0}, ${req ? 1 : 0})">Continue to secure checkout</button>
  <button class="btn g" style="width:100%;margin-top:8px" onclick="closeM()">Cancel</button>`);
}
async function guestPay(pkg, sid, req) {
  const g = { parent: $('#gp').value.trim(), phone: $('#gph').value.replace(/\D/g, '').replace(/^1(?=\d{10})/, ''), email: $('#gem').value.trim(), kid: $('#gk').value.trim(), age: $('#ga').value, sms: $('#gs').checked, waiver: $('#gw').checked };
  if (!g.parent) return toast("Please enter the parent or guardian's name");
  if (g.phone.length != 10) return toast('Please enter a 10-digit mobile number');
  if (g.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(g.email)) return toast("That email doesn't look right — fix it or leave it blank");
  if (!g.kid || !(+g.age >= 5 && +g.age <= 14)) return toast("Please enter your player's name and age (5–14)");
  const request = req ? readReq() : undefined;
  if (req && !request) return toast('Pick at least one day and one time that work (or add a note)');
  if (!g.waiver) return toast('Please agree to the participation waiver');
  try { localStorage.setItem('hfsGuest', JSON.stringify({ parent: g.parent, phone: g.phone, email: g.email, kid: g.kid, age: g.age })); } catch {}
  const btn = $('#gbtn'); btn.disabled = true; btn.textContent = 'Opening checkout…';
  const go = async () => { const r = await post('/api/checkout', { pkg, sid: sid || undefined, guest: g, request }); location.href = r.url; };
  try { await go(); }
  catch (e) {
    if (e.need == 'survey') return surveyGate({ parent: g.parent, phone: g.phone, email: g.email, kid: g.kid, age: g.age }, () => go().catch((x) => toast(x.message)), 'Continue to secure checkout');
    toast(e.message); btn.disabled = false; btn.textContent = 'Continue to secure checkout';
  }
}

/* ---------- 1-on-1: pick an open time or request one ---------- */
const REQ_DAYS = ['Tue', 'Thu', 'Fri', 'Sat'], REQ_TIMES = ['4–5 PM', '5–6 PM', '6–7 PM', '7–8 PM'];
function reqFields(what = 'the 1-on-1') {
  return `<div class="req"><b>When works for ${what}?</b><p class="hint" style="margin:2px 0 6px">Pick every day and time that could work.</p>
  <div class="chips" id="rqd">${REQ_DAYS.map((d) => `<label><input type="checkbox" value="${d}">${d}</label>`).join('')}</div>
  <div class="chips" id="rqt">${REQ_TIMES.map((t) => `<label><input type="checkbox" value="${t}">${t}</label>`).join('')}</div>
  <label for="rqn">Anything else? (optional)</label><textarea id="rqn" rows="2" maxlength="500" placeholder="e.g. Starting next week, or Saturdays only"></textarea></div>`;
}
function readReq() {
  const pick = (id) => [...document.querySelectorAll(`#${id} input:checked`)].map((x) => x.value);
  const r = { days: pick('rqd'), times: pick('rqt'), note: ($('#rqn')?.value || '').trim() };
  return r.note || (r.days.length && r.times.length) ? r : null;
}
const openPrivates = () => S.sessions.filter((s) => s.kind == 'private' && s.date >= TD && s.roster.length < s.cap);
function privatePick() {
  const open = openPrivates(), guest = mode == 'guest';
  const reqGo = guest ? "guestForm('private', 0, 1)" : 'parentReq()';
  if (!open.length) return guest ? guestForm('private', 0, 1) : parentReq();
  modal(`<h2>1-on-1 with ${COACH} — $50</h2><p class="sub">Pick an open time, or request one that works for you.</p>
  ${open.slice(0, 12).map((s) => `<button class="btn g" style="width:100%;margin-top:8px;justify-content:space-between" onclick="${guest ? `guestForm('private', ${s.id})` : `closeM();bookSess(${s.id})`}"><span>${dlabel(s.date)}</span><span>${t12(s.time)}</span></button>`).join('')}
  <button class="btn" style="width:100%;margin-top:14px" onclick="${reqGo}">None of these work — request a time</button>
  <button class="btn g" style="width:100%;margin-top:8px" onclick="closeM()">Cancel</button>`);
}
function parentReq(kind) {
  if (kind == 'speed') return parentSpeedReq();
  const f = fam(S.me), credit = (f.pcredits || 0) > 0;
  if (!f.kids.length) return toast('Add a player in My Kids first');
  modal(`<h2>Request a 1-on-1 time${credit ? '' : ' — $50'}</h2><p class="sub">${credit ? `You have ${f.pcredits} 1-on-1 credit${f.pcredits > 1 ? 's' : ''}. ` : ''}Tell us when works and ${COACH} will confirm your time by text and email.</p>
  ${f.kids.length > 1 ? `<label for="rqp">Player</label><select id="rqp">${f.kids.map((k) => `<option value="${k.id}">${esc(k.n)} (${k.a})</option>`).join('')}</select>` : `<input type="hidden" id="rqp" value="${f.kids[0].id}">`}
  ${reqFields()}
  <button class="btn" id="rqb" style="width:100%;margin-top:14px" onclick="sendReq(${credit ? 0 : 1})">${credit ? 'Send request' : 'Continue to secure checkout'}</button>
  <button class="btn g" style="width:100%;margin-top:8px" onclick="closeM()">Cancel</button>`);
}
function parentSpeedReq() {
  const f = fam(S.me), cr = f.scredits || 0;
  if (!f.kids.length) return toast('Add a player in My Kids first');
  modal(`<h2>Request a Speed & Agility time</h2><p class="sub">${SPEED_INFO}</p><p class="sub">Tell us when works and ${COACH} will confirm your time by text and email. ${cr ? `You have ${cr} Speed & Agility credit${cr > 1 ? 's' : ''}, so one will be used.` : 'Nothing to pay now. $20 is added to your account when your time is confirmed, and you can pay by card, Zelle or Venmo.'} Bringing friends? Say so in the note.</p>
  ${f.kids.length > 1 ? `<label for="rqp">Player</label><select id="rqp">${f.kids.map((k) => `<option value="${k.id}">${esc(k.n)} (${k.a})</option>`).join('')}</select>` : `<input type="hidden" id="rqp" value="${f.kids[0].id}">`}
  ${reqFields('Speed & Agility')}
  <button class="btn" id="rqb" style="width:100%;margin-top:14px" onclick="sendSpeedReq()">Send request</button>
  <button class="btn g" style="width:100%;margin-top:8px" onclick="closeM()">Cancel</button>`);
}
async function sendSpeedReq() {
  const r = readReq(), pid = +$('#rqp').value;
  if (!r) return toast('Pick at least one day and one time that work (or add a note)');
  const b = $('#rqb'); b.disabled = true;
  const x = await act('requestTime', { pid, kind: 'speed', ...r });
  if (!x.error) { closeM(); toast('Request sent — Coach Omeiza will confirm a Speed & Agility time by text and email.'); } else b.disabled = false;
}
async function sendReq(pay) {
  const r = readReq(), pid = +$('#rqp').value;
  if (!r) return toast('Pick at least one day and one time that work (or add a note)');
  const b = $('#rqb'); b.disabled = true;
  if (pay) { const go = async () => { const x = await post('/api/checkout', { pkg: 'private', pid, request: r }); location.href = x.url; }; try { await go(); } catch (e) { if (e.need == 'survey') return surveyGate(famPrefill(fam(S.me).kids.find((x) => x.id == pid)), () => go().catch((x) => toast(x.message)), 'Continue to secure checkout'); toast(e.message); b.disabled = false; } return; }
  const x = await act('requestTime', { pid, ...r });
  if (!x.error) { closeM(); toast('Request sent — Coach Omeiza will confirm a time by text and email.'); } else b.disabled = false;
}
async function cancelReq(id) { const x = await act('cancelRequest', { rid: id }); if (!x.error) toast('Request cancelled'); }
function reqCard() {
  const rs = S.requests || [];
  if (!rs.length) return '';
  return `<div class="card" style="margin:0 0 16px;border-color:var(--red)"><h2>Time requests (${rs.length})</h2>${rs.map((r) => { const f = fam(r.fid) || {}, sp = r.kind == 'speed', c = sp ? f.scredits || 0 : f.pcredits || 0; return `<div class="msg"><span class="tag ${sp ? 'speed' : 'private'}" style="margin:0 6px 0 0">${sp ? 'Speed & Agility' : '1-on-1'}</span><b>${esc(f.parent || 'Family')}</b>${r.kid ? ' · ' + esc(r.kid) : ''} <small>· ${r.d} · ${c} ${sp ? 'Speed' : '1-on-1'} credit${c == 1 ? '' : 's'}</small><br><small>${esc([r.days, r.times].filter(Boolean).join(' · '))}${r.note ? ' — ' + esc(r.note) : ''}</small><br><small>${f.phone ? phoneFmt(f.phone) : ''}${f.email ? ' · ' + esc(f.email) : ''}</small><span style="float:right;display:flex;gap:6px"><button class="btn sm" onclick="schedReq(${r.id})">Schedule</button><button class="btn g sm" onclick="dismissReq(${r.id})">Dismiss</button></span></div>`; }).join('')}</div>`;
}
function schedReq(id) {
  const r = S.requests.find((x) => x.id == id), f = fam(r.fid) || {};
  const sp = r.kind == 'speed';
  modal(`<h2>Schedule ${sp ? 'Speed & Agility' : '1-on-1'}</h2><p class="sub">${esc(f.parent || '')}${r.kid ? ' · ' + esc(r.kid) : ''}<br>Wants: ${esc([r.days, r.times].filter(Boolean).join(' · ') || '—')}${r.note ? '<br>Note: ' + esc(r.note) : ''}</p>
  <div class="row"><div><label for="srd">Date</label><input id="srd" type="date" min="${TD}" value="${TD}"></div><div><label for="srt">Start time</label><select id="srt">${['16:00', '17:00', '18:00', '19:00'].map((t) => `<option value="${t}">${t12(t)}</option>`).join('')}</select></div></div>
  <p class="hint" style="margin-top:8px">${sp ? `This adds a Speed & Agility session (up to 8 players, open for others to book) or joins one already at that time, books ${r.kid ? esc(r.kid) : 'their player'} with a Speed credit (or adds $20 due if they have none), and texts and emails the family the confirmed time.` : `This adds a 1-on-1 session, books ${r.kid ? esc(r.kid) : 'their player'} with a 1-on-1 credit (or adds $50 due if they have none), and texts and emails the family the confirmed time.`}</p>
  <button class="btn" style="width:100%;margin-top:12px" onclick="doSchedReq(${id})">Confirm time</button><button class="btn g" style="width:100%;margin-top:8px" onclick="closeM()">Cancel</button>`);
}
async function doSchedReq(id) {
  const x = await act('scheduleRequest', { rid: id, date: $('#srd').value, time: $('#srt').value });
  const sp = (S.requests || []).find((r) => r.id == id)?.kind == 'speed';
  if (!x.error) { closeM(); toast(x.pay == 'owed' ? `Scheduled — ${sp ? '$20' : '$50'} added to their balance. Family notified.` : 'Scheduled — family notified by text and email.'); }
}
async function dismissReq(id) { if (!confirm('Dismiss this request? The family will not be notified.')) return; await act('dismissRequest', { rid: id }); }

/* ---------- Boot ---------- */
(async () => {
  try { const r = await fetch('/api/health'); LIVE = r.ok && (await r.json()).live === true; } catch { LIVE = false; }
  if (LIVE) {
    const q = new URLSearchParams(location.search);
    if (['progress', 'parents', 'leads'].includes(q.get('v'))) { sessionStorage.setItem('hfsNext', q.get('v') == 'progress' ? 'prog' : q.get('v')); history.replaceState(null, '', '/'); }
    await load();
    if (mode == 'guest' && sessionStorage.getItem('hfsNext')) renderLogin();
    if (q.get('paid')) { toast('Payment received — thank you. You\'ll get a confirmation by text and email.'); history.replaceState(null, '', location.pathname); setTimeout(load, 3000); }
    if (q.get('card')) { toast('Card saved for automatic payments.'); history.replaceState(null, '', location.pathname); setTimeout(load, 3000); }
    if (q.get('canceled')) { toast('Checkout canceled.'); history.replaceState(null, '', location.pathname); }
    if (q.get('m') || location.pathname == '/schedule' || moFromPath(location.pathname)) { const m = q.get('m') || moFromPath(location.pathname); if (/^\d{4}-\d{2}$/.test(m || '')) mo = m; view = 'month'; render(); history.replaceState(null, '', '/'); }
    if (q.get('camp') || location.pathname == '/camp' || location.pathname == '/camp4') { view = 'camp'; render(); if (q.get('camp') == 'paid') { toast("Payment received — you're registered for camp. Confirmation is on its way by text and email."); setTimeout(load, 3000); } history.replaceState(null, '', '/'); }
  } else { S = seed(); render(); }
})();
