/* ---------- Seasonal camp (Christmas Week): parent/public sign-up + owner roster ---------- */
let CAMP = null;
// Special offer (4-day $50) is private: only via a personal invite link the owner creates (/camp4?i=CODE).
const CAMP_INVITE = location.pathname == '/camp4' ? (new URLSearchParams(location.search).get('i') || '').trim() : '';
let CAMP_DEAL = CAMP_INVITE ? '4day' : null, CAMP_BADINV = false;
async function loadCamp() {
  try {
    let r = await fetch('/api/camp' + (CAMP_DEAL ? '?deal=' + encodeURIComponent(CAMP_DEAL) + '&i=' + encodeURIComponent(CAMP_INVITE) : ''));
    if (!r.ok && CAMP_DEAL) { CAMP_DEAL = null; CAMP_BADINV = true; r = await fetch('/api/camp'); }
    if (r.ok) CAMP = await r.json();
  } catch {}
  if (typeof view != 'undefined' && (view == 'camp' || view == 'book')) try { render(); } catch {}
}
if (typeof LIVE != 'undefined') loadCamp();
const campGroupOf = (age) => (CAMP?.groups || []).find((g) => age >= g.ages[0] && age <= g.ages[1]);

function campBanner() {
  if (!CAMP || !CAMP.open || CAMP.deal) return '';
  const left = CAMP.groups.reduce((a, g) => a + g.left, 0);
  return `<div class="card camp-banner" onclick="go('camp')"><div><span class="camp-kicker">New · ${esc(CAMP.dates)}</span><h2>${esc(CAMP.name)}</h2><p>Ages 4–14 · ${CAMP.groups.length} groups by level · ${CAMP.maxPrice ? `${fmt(CAMP.maxPrice / 100)} ${esc(CAMP.maxNote)} · or ${fmt(CAMP.price / 100)} a day` : `${fmt(CAMP.price / 100)} ${esc(CAMP.priceNote)}${CAMP.dealNote ? ' · ' + esc(CAMP.dealNote) : ''}`} · only ${Math.max(...CAMP.groups.map((g) => g.cap))} per group${left <= 10 ? ` · <b>${left} spot${left == 1 ? '' : 's'} left</b>` : ''}</p></div><button class="btn">Sign up & pay</button></div>`;
}

R.camp = function () {
  if (mode == 'admin') return campAdmin();
  if (!CAMP) { loadCamp(); return '<p class="sub">Loading camp…</p>'; }
  const c = CAMP;
  return `<div class="hero camp-hero"><span class="camp-kicker">${esc(c.sub)}</span><h1>${esc(c.name)}</h1><p><b>${esc(c.dates)}</b> · ${esc(c.where)}</p>${c.closedNote ? `<p style="margin-top:-6px">${esc(c.closedNote)}</p>` : ''}<div class="camp-price"><b>${fmt((c.maxPrice || c.price) / 100)}</b><span>${esc(c.maxPrice ? c.maxNote : c.priceNote)}</span></div>${c.dealNote ? `<p style="margin:6px 0 0"><b>${esc(c.dealNote)}</b></p>` : ''}<p style="margin-top:10px">Only ${Math.max(...c.groups.map((g) => g.cap))} players per group. Spots fill up fast — reserve yours today.</p></div>
  ${CAMP_BADINV ? '<div class="note">That special offer has expired or the link isn\'t valid anymore. You can still sign up for the regular camp below, or call or text (469) 288-2265.</div>' : ''}${c.invite ? `<div class="note"><b>Private invite${c.inviteName ? ' for ' + esc(c.inviteName) : ''}.</b> This special price is only available through your personal link.</div>` : ''}
  ${c.open ? '' : '<div class="note">Camp sign-up is closed. Call or text (469) 288-2265 with questions.</div>'}
  <h2 style="margin:6px 0 12px">Pick a group by level · 1-hour sessions</h2>
  <div class="grid g3">${c.groups.map((g) => `<div class="card camp-g"><div class="camp-gh">${esc(g.name)} <span>${c.days ? c.days.length + ' days' : '4 days'}</span></div>${g.title ? `<div class="camp-age" style="font-size:24px">${esc(g.title)}</div><div class="sub" style="margin:2px 0 4px">Ages ${g.ages[0]}–${g.ages[1]} · ${esc(g.level)}</div>${g.fit ? `<p class="sub" style="margin:0 0 4px;font-size:13px"><b>Best for:</b> ${esc(g.fit)}</p>` : ''}` : `<div class="camp-age">${g.ages[0]}–${g.ages[1]} <small>yrs</small></div>`}<div class="camp-time">${esc(g.time)}</div><p class="sub" style="margin:8px 0 12px">${campSpots(c, g)}</p><button class="btn" style="width:100%" ${!c.open || g.left < 1 ? 'disabled' : ''} onclick="campForm('${g.id}')">Sign up · ${c.maxPrice ? fmt(c.maxPrice / 100) + ' for all ' + c.days.length + ' days' : fmt(c.price / 100)}${c.maxPrice ? '' : c.perDay ? '/day' : c.deal ? ' for ' + c.days.length + ' days' : ''}</button></div>`).join('')}</div>
  <div class="card" style="margin-top:16px"><h2>Good to know</h2><p class="sub" style="margin:0">Pay securely by card, or choose Zelle or Venmo and your spot is held while we confirm payment. You'll get a confirmation by text and email. Bring water and turf shoes or sneakers (no metal cleats). Questions? Call or text <a href="tel:+14692882265" style="color:var(--red)">(469) 288-2265</a>.</p></div>`;
};

function campSpots(c, g) {
  const one = (n, pre = '') => n > 0 ? `<b style="color:${n <= 3 ? 'var(--red)' : 'var(--ok)'}">${pre}${n} of ${g.cap} spots left</b>` : `<b style="color:var(--red)">${pre}Full</b>`;
  if (c.fixedDays) return g.left > 0 ? one(g.left) : '<b style="color:var(--red)">Full — call or text to join the waitlist</b>';
  if (!g.leftDay) return g.left > 0 ? one(g.left) : '<b style="color:var(--red)">Full — call or text to join the waitlist</b>';
  return c.days.map((d) => d.open ? one(g.leftDay[d.id], esc(d.label.split(',')[0]) + ': ') : `<b class="sub">${esc(d.label.split(',')[0])}: done</b>`).join('<br>');
}
function campDayPick(g, pre) {
  if (!CAMP.days) return '';
  if (CAMP.fixedDays) return `<div class="note">Camp days: <b>${esc(CAMP.days.map((d) => d.label).join(' · '))}</b></div>`;
  return `<label>Camp days</label><div class="camp-pay">${CAMP.days.map((d) => { const ok = d.open && (!g.leftDay || g.leftDay[d.id] > 0); return `<label class="chk" style="margin:0"><input type="checkbox" name="${pre}day" value="${d.id}" ${ok ? 'checked' : 'disabled'} onchange="campTotal()"> <span>${esc(d.label)}${ok ? '' : d.open ? ' (full)' : ' (passed)'}</span></label>`; }).join('')}</div>`;
}
function campTotal() {
  const n = document.querySelectorAll('input[name=cday]:checked').length, b = $('#cbtn');
  if (b && CAMP.perDay) { b.textContent = n ? `Reserve spot & pay ${fmt(Math.min(CAMP.price * n, CAMP.maxPrice || Infinity) / 100)}` : 'Pick at least one day'; b.disabled = !n; }
}
function campForm(gid) {
  const g = CAMP.groups.find((x) => x.id == gid), nd = CAMP.days ? CAMP.days.filter((d) => d.open && (!g.leftDay || g.leftDay[d.id] > 0)).length : 1, price = fmt((CAMP.perDay ? Math.min(CAMP.price * nd, CAMP.maxPrice || Infinity) : CAMP.price) / 100);
  const payPick = `<label>Payment</label><div class="camp-pay">${[['card', 'Card (pay now)'], ['Zelle', 'Zelle'], ['Venmo', 'Venmo']].map(([v, n], i) => `<label class="chk" style="margin:0"><input type="radio" name="cpay" value="${v}" ${i ? '' : 'checked'}> <span>${n}</span></label>`).join('')}</div>`;
  const waiverBox = `<label class="chk"><input type="checkbox" id="cw"> <span>I'm the parent/guardian and I agree to the <a href="#" style="color:var(--red)" onclick="document.getElementById('cwt').hidden=!document.getElementById('cwt').hidden;return false">participation waiver</a>.</span></label><div id="cwt" class="note" hidden>${esc(WAIVER_TEXT)}</div>`;
  let body;
  if (mode == 'parent') {
    const f = fam(S.me), kids = f.kids.filter((k) => k.a >= g.ages[0] && k.a <= g.ages[1]);
    body = `<label for="ck">Player</label><select id="ck" onchange="document.getElementById('cnew').hidden=this.value!='new'">${kids.map((k) => `<option value="${k.id}">${esc(k.n)} (${k.a})</option>`).join('')}<option value="new" ${kids.length ? '' : 'selected'}>+ Add a player</option></select>
    <div id="cnew" class="row" ${kids.length ? 'hidden' : ''}><div><label for="cn">Player's first name</label><input id="cn"></div><div><label for="ca">Age (${g.ages[0]}–${g.ages[1]})</label><input id="ca" type="number" min="${g.ages[0]}" max="${g.ages[1]}" inputmode="numeric"></div></div>
    ${f.email ? '' : `<label for="cem">Email (for your camp confirmation)</label><input id="cem" type="email" inputmode="email" autocomplete="email">`}
    ${f.waiver ? '' : waiverBox}`;
  } else {
    let s = {}; try { s = JSON.parse(localStorage.getItem('hfsGuest') || '{}'); } catch {}
    body = `<label for="cp">Parent / guardian name</label><input id="cp" autocomplete="name" value="${esc(s.parent)}">
    <label for="cph">Mobile phone</label><input id="cph" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(469) 555-0123" value="${esc(phoneFmt(s.phone))}" oninput="this.value=fmtTyping(this.value)">
    <label for="cem">Email (for your camp confirmation)</label><input id="cem" type="email" inputmode="email" autocomplete="email" value="${esc(s.email)}">
    <div class="row"><div><label for="cn">Player's first name</label><input id="cn" value="${esc(s.kid)}"></div><div><label for="ca">Age (${g.ages[0]}–${g.ages[1]})</label><input id="ca" type="number" min="4" max="14" inputmode="numeric" value="${esc(s.age)}"></div></div>
    ${waiverBox}
    <p class="hint" style="margin:10px 0 0">Your confirmation is emailed to you. Check the box below to also get it, plus a reminder before camp, by text.</p>
    <label class="chk"><input type="checkbox" id="cs"> <span>Optional: Yes, text me HandsFree Soccer Academy appointment reminders for my child's training sessions, booking confirmations, schedule changes and cancellations, payment due reminders with payment links, and login verification codes. Message frequency varies (about 1–8 per week). Msg & data rates may apply. Reply HELP for help, STOP to opt out. Consent is not required to book. <a href="/terms.html" target="_blank" style="color:var(--red)">Terms</a> · <a href="/privacy.html" target="_blank" style="color:var(--red)">Privacy</a></span></label>`;
  }
  modal(`<h2>${esc(g.name)}${g.title ? ' · ' + esc(g.title) : ''} · ages ${g.ages[0]}–${g.ages[1]}</h2><p class="sub">${esc(CAMP.dates)}, ${esc(g.time)} · ${esc(CAMP.where)}${CAMP.perDay ? ` · ${fmt(CAMP.price / 100)} per day` : ''}</p>${campDayPick(g, 'c')}${body}${payPick}
  <button class="btn" id="cbtn" style="width:100%;margin-top:14px" onclick="campPay('${g.id}')">Reserve spot & pay ${price}</button><button class="btn g" style="width:100%;margin-top:8px" onclick="closeM()">Cancel</button>`);
}
async function campPay(gid) {
  const pay = document.querySelector('input[name=cpay]:checked').value, b = { grp: gid, pay };
  if (CAMP.deal) { b.deal = CAMP.deal; if (CAMP.invite) b.invite = CAMP.invite; }
  else if (CAMP.days) { b.days = [...document.querySelectorAll('input[name=cday]:checked')].map((x) => x.value); if (!b.days.length) return toast('Pick at least one camp day'); }
  if (mode == 'parent') {
    const v = $('#ck').value;
    if (v == 'new') b.kid = { name: $('#cn').value.trim(), age: +$('#ca').value }; else b.pid = +v;
    if ($('#cw')) b.waiver = $('#cw').checked;
    if ($('#cem')) { b.email = $('#cem').value.trim(); if (!b.email) return toast('Please enter your email for your camp confirmation'); }
  } else {
    if (!$('#cem').value.trim()) return toast('Please enter your email for your camp confirmation');
    b.guest = { parent: $('#cp').value.trim(), phone: $('#cph').value.replace(/\D/g, '').replace(/^1(?=\d{10})/, ''), email: $('#cem').value.trim(), kid: $('#cn').value.trim(), age: $('#ca').value, sms: $('#cs').checked, waiver: $('#cw').checked };
    try { localStorage.setItem('hfsGuest', JSON.stringify({ parent: b.guest.parent, phone: b.guest.phone, email: b.guest.email, kid: b.guest.kid, age: b.guest.age })); } catch {}
  }
  const btn = $('#cbtn'); btn.disabled = true; btn.textContent = 'One moment…';
  try {
    const r = await fetch('/api/camp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Something went wrong');
    if (j.url) { location.href = j.url; return; }
    modal(`<h2>${esc(j.kid)}'s spot is held</h2><p>Please send <b>${fmt(j.amount)}</b> to finish registering for ${esc(j.group.name)} (${esc(j.group.time)}${j.when ? ', ' + esc(j.when) : ''}):</p><div class="note"><b>Zelle:</b> ${esc(j.zelle)}<br><b>Venmo:</b> @${esc(j.venmo)}<br>Memo: “${esc(j.kid)} camp”</div><p class="sub">We sent these details by text and email. You'll get a confirmation once payment is received.</p><button class="btn" style="width:100%" onclick="closeM();load()">Done</button>`);
    loadCamp();
  } catch (e) { toast(e.message); btn.disabled = false; btn.textContent = 'Try again'; }
}

/* Owner roster */
function campAdmin() {
  const c = S.camp; if (!c) return '<p class="sub">Loading…</p>';
  const su = c.signups, paid = su.filter((x) => x.st == 'Paid');
  return `<div class="toolbar"><div><h1>${esc(c.name)}</h1><p class="sub" style="margin:0">${esc(c.dates)} · ${fmt(c.price / 100)} ${c.perDay ? 'per day per player' : 'per player'}${c.maxPrice ? ` · ${fmt(c.maxPrice / 100)} for all ${c.days.length} days` : ''} · sign-up link: <b>hub.handsfreesoccer.com/camp</b></p></div><span style="flex:1"></span><button class="btn g" onclick="copyTxt(location.origin + '/camp','Camp sign-up link copied')">Copy sign-up link</button><button class="btn" onclick="campAddModal()">+ Add camper</button></div>
  <div class="grid g4"><div class="card kpi"><b>${su.length}</b><span>Signed up (of ${c.groups.reduce((a, g) => a + g.cap, 0)})</span></div><div class="card kpi"><b>${fmt(paid.reduce((a, x) => a + x.amt, 0))}</b><span>Collected</span></div><div class="card kpi"><b>${su.filter((x) => x.st == 'Pending').length}</b><span>Waiting on Zelle/Venmo</span></div><div class="card kpi"><b>${su.filter((x) => x.st == 'Checkout').length}</b><span>In card checkout now</span></div></div>
  ${campInvites(c)}
  <div class="grid g3" style="margin-top:16px">${c.groups.map((g) => { const r = su.filter((x) => x.grp == g.id); return `<div class="card"><h2>${esc(g.name)}${g.title ? ' · ' + esc(g.title) : ''} · ${g.ages[0]}–${g.ages[1]} yrs</h2><p class="sub" style="margin:-6px 0 10px">${esc(g.time)}${g.level ? ' · ' + esc(g.level) : ''} · ${c.days ? c.days.map((d) => `${esc(d.label.split(',')[0])} ${r.filter((x) => x.days.includes(d.id)).length}/${g.cap}`).join(' · ') : `${r.length}/${g.cap}`}</p>${r.map((x) => `<div class="msg"><b>${esc(x.kid)}</b> (${x.age}) <span class="pill ${x.st == 'Paid' ? 'ok' : 'w'}" style="float:right">${x.st == 'Paid' ? 'Paid · ' + esc(x.m) : x.st == 'Pending' ? esc(x.m) + ' pending' : 'In checkout'}</span><br><small>${esc(x.parent)} · ${esc(phoneFmt(x.phone))}${x.inv ? ' · 4-day invite' : ''}${c.days ? ' · ' + (x.days.length == 4 ? 'All 4 days' : x.days.length == 2 && x.days.includes('mon') && x.days.includes('tue') ? 'Mon & Tue' : esc(c.days.filter((d) => x.days.includes(d.id)).map((d) => d.label.split(',')[0]).join(', '))) + ' · ' + fmt(x.amt) : ''}</small>${x.st == 'Pending' ? `<div class="row" style="margin-top:6px;justify-content:flex-start;gap:6px"><button class="btn sm" onclick="campMark(${x.id},'${esc(x.m)}')">Mark paid (${esc(x.m)})</button><button class="link" onclick="campCancel(${x.id})">Remove</button></div>` : x.st == 'Paid' ? `<div style="margin-top:4px"><button class="link" onclick="campCancel(${x.id})">Remove</button></div>` : ''}</div>`).join('') || '<p class="sub">No sign-ups yet.</p>'}</div>`; }).join('')}</div>`;
}
async function campMark(id, m) { const r = await act('markCampPaid', { id, method: m }); if (!r.error) toast('Marked paid — confirmation sent to the family'); }
async function campCancel(id) { if (!confirm('Remove this camper? Their spot opens up. Refunds are handled separately.')) return; const r = await act('cancelCamp', { id }); if (!r.error) toast('Camper removed'); }
function campAddModal() {
  const c = S.camp;
  modal(`<h2>Add a camper</h2><p class="sub">For families already in the hub. New families can sign up at hub.handsfreesoccer.com/camp.</p><label>Family</label><select id="caf" onchange="campKids()">${S.families.map((f) => `<option value="${f.id}">${esc(f.parent)}</option>`).join('')}</select><label>Player</label><select id="cak"></select><label>Group</label><select id="cag">${c.groups.map((g) => `<option value="${g.id}">${esc(g.name)} · ${g.ages[0]}–${g.ages[1]} · ${esc(g.time)}</option>`).join('')}</select>${c.days ? `<label for="cad">Camp days</label><select id="cad">${campAdminDayOpts(c).map(([v, n], i) => `<option value="${v}" ${i ? '' : 'selected'}>${esc(n)}</option>`).join('')}</select>` : ''}<label>Payment</label><select id="cam"><option>Unpaid</option><option>Zelle</option><option>Venmo</option><option>Cash</option><option>Comp</option></select><p class="hint">Unpaid holds the spot and texts/emails the family the Zelle/Venmo details.</p><div class="row" style="margin-top:14px"><button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="campAdd()">Add</button></div>`);
  campKids();
}
function campAdminDayOpts(c) {
  const pub = c.days.filter((d) => !d.special && !d.hidden), lbl = (d) => d.label.split(',')[0];
  const o = [[pub.map((d) => d.id).join(','), `${pub.map(lbl).join(' & ')} — ${fmt(Math.min(c.price * pub.length, c.maxPrice || Infinity) / 100)}`], ...pub.map((d) => [d.id, `${d.label} only — ${fmt(c.price / 100)}`])];
  for (const dl of Object.values(c.deals || {})) o.push([dl.days.join(','), `Special ${dl.days.length}-day (${dl.days.map((x) => lbl(c.days.find((d) => d.id == x))).join(', ')}) — ${fmt(dl.price / 100)} · owner only`]);
  return o;
}
function campKids() { const f = fam(+$('#caf').value); $('#cak').innerHTML = f.kids.map((k) => `<option value="${k.id}">${esc(k.n)} (${k.a})</option>`).join(''); const g = campGroupOfAdmin(f.kids[0]?.a); if (g) $('#cag').value = g.id; }
function campGroupOfAdmin(a) { return (S.camp?.groups || []).find((g) => a >= g.ages[0] && a <= g.ages[1]); }
async function campAdd() { const r = await act('addCamper', { fid: +$('#caf').value, pid: +$('#cak').value, grp: $('#cag').value, method: $('#cam').value, days: $('#cad') ? $('#cad').value.split(',') : undefined }); if (!r.error) { closeM(); toast('Camper added'); } }

/* Owner: private 4-day $50 invite links — one per person, only people with the link see the offer */
const campInvUrl = (code) => location.origin + '/camp4?i=' + code;
function campInvMsg(i) {
  const first = (i.name || '').trim().split(/\s+/)[0];
  return `Hi${first ? ' ' + first : ''}, it's Coach Omeiza with HandsFree Soccer Academy. Here's your private invite to our Thanksgiving Week Soccer Camp: all 4 days (Mon, Tue, Wed & Fri, Nov 23, 24, 25 & 27) for $50 per player. Sign up here: ${campInvUrl(i.code)}`;
}
function campInvites(c) {
  if (!document.getElementById('cinvcss')) document.head.insertAdjacentHTML('beforeend', '<style id="cinvcss">.cinv>*{flex:0 0 auto!important;width:auto!important;text-decoration:none}</style>');
  const dl = c.deals?.['4day']; if (!dl) return '';
  const list = c.invites || [];
  return `<div class="card" style="margin-top:16px"><h2>Private 4-day invite links · ${fmt(dl.price / 100)}</h2><p class="sub" style="margin:-6px 0 10px">${esc(dl.dates)}. Create a link for each person you want to offer this to. Only people with their link can see the 4-day $50 price. It never appears on the public camp page. One link works for all the kids in that family.</p>
  <div class="row" style="justify-content:flex-start;gap:8px;align-items:flex-end"><div style="flex:1;min-width:200px"><label for="cin">Who is it for?</label><input id="cin" placeholder="e.g. Sarah Johnson" onkeydown="if(event.key=='Enter')campInvNew()"></div><button class="btn" style="flex:0 0 auto" onclick="campInvNew()">Create link</button></div>
  ${list.length ? list.map((i) => `<div class="msg" style="${i.active ? '' : 'opacity:.55'}"><b>${esc(i.name || 'Invite')}</b> ${i.lead ? '<span class="sub" style="font-size:12px"> · lead</span>' : ''} <span class="pill ${i.active && !i.expired ? 'ok' : 'w'}" style="float:right">${!i.active ? 'Turned off' : i.expired ? 'Expired' : i.uses ? i.uses + ' signed up' : 'Not used yet'}</span><br><small style="word-break:break-all">${esc(campInvUrl(i.code))} · created ${esc(i.d)}${i.exp ? ' · ' + (i.expired ? 'expired ' : 'expires ') + esc(i.exp) : ''}</small>
    <div class="row cinv" style="margin-top:6px;justify-content:flex-start;gap:6px;flex-wrap:wrap">${i.active ? `<button class="btn sm" onclick="campInvCopy('${i.code}')">Copy message</button><button class="btn sm g" onclick="copyTxt(campInvUrl('${i.code}'),'Link copied')">Copy link only</button><a class="btn sm g" href="sms:?&body=${encodeURIComponent(campInvMsg(i))}">Text from my phone</a><a class="btn sm g" href="mailto:?subject=${encodeURIComponent('Your private HandsFree Soccer camp invite')}&body=${encodeURIComponent(campInvMsg(i))}">Email</a><button class="link" onclick="campInvSet('${i.code}',false)">Turn off</button>` : `<button class="link" onclick="campInvSet('${i.code}',true)">Turn back on</button>`}</div></div>`).join('') : '<p class="sub" style="margin:10px 0 0">No invite links yet.</p>'}</div>`;
}
async function campInvNew() {
  const nm = ($('#cin')?.value || '').trim(); if (!nm) return toast('Enter who this link is for');
  const r = await act('createInvite', { name: nm });
  if (!r.error) { const i = { code: r.code, name: nm }; copyTxt(campInvMsg(i), `Link for ${nm} created and copied. Paste it into a text or email.`); }
}
function campInvCopy(code) { const i = (S.camp?.invites || []).find((x) => x.code == code); if (i) copyTxt(campInvMsg(i), 'Invite message copied'); }
async function campInvSet(code, on) { if (!on && !confirm('Turn off this link? Anyone who opens it will see the regular camp instead.')) return; const r = await act('setInvite', { code, active: on }); if (!r.error) toast(on ? 'Link turned back on' : 'Link turned off'); }
