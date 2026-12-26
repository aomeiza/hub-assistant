/* ---------- Leads: interested parents + automatic follow-ups (owner) ---------- */
let LD = null, LDtab = 'list', LDbusy = false, LDf = { st: 'open', q: '' };
function loadLD() { if (LDbusy) return; LDbusy = true; fetch('/api/leads').then((r) => r.json()).then((j) => { LDbusy = false; LD = j.error ? { error: j.error } : j; if (view == 'leads') render(); }).catch(() => { LDbusy = false; LD = { error: 'Could not load leads.' }; render(); }); }
async function ldAct(op, args, ok, keep) {
  try { const r = await post('/api/leads', { op, ...args }); LD = null; if (!keep) closeM(); toast(ok ? ok(r) : 'Saved'); render(); return r; }
  catch (e) { toast(e.message); return { error: e.message }; }
}
const ldLead = (id) => LD.leads.find((l) => l.id == id);
const ldOpen = (l) => l.status != 'joined';
const ldReach = (l) => [LD.cfg.sms && l.sms_ok && !l.sms_stop && l.phone && 'text', l.email_ok && l.email && 'email'].filter(Boolean);
const ldTok = '<p class="hint" style="font-size:12.5px;color:var(--mut);margin:4px 0 0">Use <b>{{parent}}</b> and <b>{{child}}</b> for first names, <b>{{link}}</b> for your booking page. Texts end with "Reply STOP to opt out." Emails add your address and an unsubscribe link.</p>';

R.leads = function () {
  if (LD?.error) return `<h1>Leads</h1><p class="sub">${esc(LD.error)} <button class="link" onclick="LD=null;render()">Try again</button></p>`;
  if (!LD || !LD.leads) { loadLD(); return '<h1>Leads</h1><p class="sub">Loading…</p>'; }
  const open = LD.leads.filter(ldOpen), wk = LD.leads.filter((l) => Date.now() - Date.parse(l.at) < 7 * 864e5).length;
  const tabs = [['list', 'Leads'], ['msgs', 'Follow-up messages'], ['form', 'Sign-up form']];
  const body = { list: ldList, msgs: ldMsgs, form: ldForm }[LDtab]();
  return `<h1>Leads</h1><p class="sub">Parents who are interested but haven't joined yet. Each one gets a short welcome series, then one tip or piece of youth soccer news every ${LD.days[LD.cfg.day]} — automatically, until they join.</p>
  ${!LD.cfg.sms ? `<div class="note" style="margin:0 0 14px">Leads are getting these by <b>email</b> right now. Texts to leads are switched off until Twilio approves your updated texting campaign (it currently says "no marketing messages"). Turn texts on in <a href="#" style="color:var(--red)" onclick="LDtab='msgs';render();return false">Follow-up messages</a> once it's approved.</div>` : ''}
  <div class="pg-status">
    <div><b>${open.length}</b><small>Open leads</small></div>
    <div class="${wk ? 'ok' : ''}"><b>${wk}</b><small>New in the last 7 days</small></div>
    <div class="ok"><b>${LD.leads.filter((l) => l.status == 'joined').length}</b><small>Joined</small></div>
    ${LD.famNl ? `<div class="${LD.famNl.on ? 'ok' : ''}"><b>${LD.famNl.on}</b><small>Families on the newsletter (email)${LD.famNl.noemail ? ` · ${LD.famNl.noemail} with no email` : ''}${LD.famNl.unsub ? ` · ${LD.famNl.unsub} unsubscribed` : ''}</small></div>` : ''}
    <div class="${LD.cfg.auto ? 'ok' : 'w'}"><b>${LD.cfg.auto ? `${LD.days[LD.cfg.day].slice(0, 3)} 5 PM` : 'Paused'}</b><small>Weekly tip · ${LD.cfg.sms ? 'text + email' : 'email only'}</small></div>
  </div>
  <div class="pg-tabs">${tabs.map(([k, n]) => `<button class="${LDtab == k ? 'on' : ''}" onclick="LDtab='${k}';render()">${n}</button>`).join('')}</div>${body}`;
};

function ldList() {
  const q = LDf.q.toLowerCase();
  const rows = LD.leads.filter((l) => (LDf.st == 'all' || (LDf.st == 'open' ? ldOpen(l) : l.status == LDf.st)) && (!q || `${l.parent} ${l.kid} ${l.phone} ${l.email}`.toLowerCase().includes(q)));
  return `<div class="row" style="margin:0 0 12px;flex-wrap:wrap;gap:8px;align-items:center">
    <button class="btn sm" style="flex:0 0 auto" onclick="leadModal()">+ Add lead</button><button class="btn g sm" style="flex:0 0 auto" onclick="leadImport()">Import list</button><button class="btn g sm" style="flex:0 0 auto" onclick="leadMsg()">Message leads</button>${S.camp?.deals?.['4day'] ? `<button class="btn sm" style="flex:0 0 auto" onclick="leadCampInvite()">Camp invite (4 days $50)</button>` : ''}
    <span style="flex:1"></span>
    <select style="flex:0 0 160px" onchange="LDf.st=this.value;render()">${[['open', 'Open leads'], ['all', 'All'], ...Object.entries(LD.statuses)].map(([k, n]) => `<option value="${k}" ${LDf.st == k ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <input style="flex:0 0 200px" placeholder="Search" value="${esc(LDf.q)}" oninput="LDf.q=this.value;clearTimeout(window._ldq);window._ldq=setTimeout(()=>{render();const i=document.querySelector('[placeholder=Search]');i&&(i.focus(),i.setSelectionRange(i.value.length,i.value.length))},350)"></div>
  <div class="card" style="overflow:auto"><table class="ft"><tr><th>Parent</th><th>Player</th><th>Contact</th><th>Source · added</th><th>Status</th><th>Follow-ups</th><th></th></tr>
  ${rows.map((l) => { const r = ldReach(l); return `<tr><td><b>${esc(l.parent)}</b>${l.notes ? `<br><small style="color:var(--mut)">${esc(l.notes.slice(0, 60))}${l.notes.length > 60 ? '…' : ''}</small>` : ''}</td>
    <td>${esc(l.kid) || '—'}${l.age ? ` (${l.age})` : ''}</td>
    <td>${l.phone ? esc(phoneFmt(l.phone)) + (l.sms_stop ? ' <small style="color:var(--red)">STOP</small>' : l.sms_ok ? '' : ' <small style="color:var(--mut)">no text consent</small>') : ''}${l.email ? `<br><small style="color:var(--mut)">${esc(l.email)}${l.email_ok ? '' : ' · unsubscribed'}</small>` : ''}</td>
    <td>${esc(l.source)}<br><small style="color:var(--mut)">${l.d}</small></td>
    <td><select style="padding:5px 8px;font-size:13px" onchange="ldAct('setStatus',{id:${l.id},status:this.value},()=>'Status updated')">${Object.entries(LD.statuses).map(([k, n]) => `<option value="${k}" ${l.status == k ? 'selected' : ''}>${n}</option>`).join('')}</select></td>
    <td>${l.status == 'joined' ? '<small style="color:var(--mut)">Stopped (joined)</small>' : `<label style="display:flex;gap:6px;align-items:center;color:var(--ink);font-size:13px;margin:0"><input type="checkbox" style="width:auto" ${l.auto ? 'checked' : ''} onchange="ldAct('setAuto',{id:${l.id},on:this.checked},()=>this.checked?'Automatic follow-ups on':'Automatic follow-ups off')"> Auto</label><small style="color:${r.length ? 'var(--mut)' : 'var(--red)'}">${r.length ? `${l.sentN} sent · by ${r.join(' + ')}` : "Can't reach — no email or text consent"}</small>`}</td>
    <td><div class="acts"><button class="btn sm" onclick="leadMsg([${l.id}])">Message</button><button class="btn g sm" onclick="leadModal(${l.id})">Edit</button><button class="btn g sm" onclick="leadHist(${l.id})">History</button>${l.status != 'joined' ? `<button class="btn g sm" onclick="leadToFam(${l.id})">Make family</button>` : ''}</div></td></tr>`; }).join('') || `<tr><td colspan=7 style="color:var(--mut)">${LD.leads.length ? 'No leads match.' : 'No leads yet. Add one, import a list, or share your sign-up form.'}</td></tr>`}</table></div>`;
}

function leadModal(id) {
  const l = id ? ldLead(id) : { parent: '', phone: '', email: '', kid: '', age: '', source: 'Walk-in / call', notes: '', sms_ok: false, auto: true, status: 'new' };
  modal(`<h2>${id ? 'Edit lead' : 'Add lead'}</h2>
  <label>Parent name</label><input id="lp" value="${esc(l.parent)}">
  <div class="row"><div><label>Mobile phone</label><input id="lph" type="tel" value="${esc(phoneFmt(l.phone))}" placeholder="(469) 555-1234"></div><div><label>Email</label><input id="le2" type="email" value="${esc(l.email)}"></div></div>
  <div class="row"><div><label>Player's name</label><input id="lk" value="${esc(l.kid)}"></div><div style="flex:0 0 90px"><label>Age</label><input id="la" type="number" min="3" max="18" value="${l.age ?? ''}"></div></div>
  <div class="row"><div><label>Where they came from</label><select id="ls">${[...new Set([...LD.sources, l.source])].filter(Boolean).map((x) => `<option ${l.source == x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>${id ? `<div><label>Status</label><select id="lst">${Object.entries(LD.statuses).map(([k, n]) => `<option value="${k}" ${l.status == k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>` : ''}</div>
  <label style="display:flex;gap:8px;color:var(--ink);margin-top:14px;align-items:flex-start"><input type="checkbox" id="lsms" style="width:auto;margin-top:3px" ${l.sms_ok ? 'checked' : ''}> <span>They agreed to get tips and offers from us by text <small style="color:var(--mut);display:block">Only check this if they said yes (in person, on a form, or by texting you first). Without it they get emails only.</small></span></label>
  <label style="display:flex;gap:8px;color:var(--ink);margin-top:8px"><input type="checkbox" id="lau" style="width:auto" ${l.auto ? 'checked' : ''}> Send the welcome series and weekly tips automatically</label>
  <label>Notes (only you see these)</label><textarea id="ln" rows="2">${esc(l.notes)}</textarea>
  <div class="row" style="margin-top:14px">${id ? `<button class="btn g" onclick="if(confirm('Delete this lead and its message history?'))ldAct('deleteLead',{id:${id}},()=>'Lead deleted')">Delete</button>` : ''}<button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="saveLead(${id || 0})">${id ? 'Save' : 'Add lead'}</button></div>`);
}
function saveLead(id) {
  const a = { parent: $('#lp').value.trim(), phone: $('#lph').value.trim(), email: $('#le2').value.trim(), kid: $('#lk').value.trim(), age: $('#la').value, source: $('#ls').value, notes: $('#ln').value, sms_ok: $('#lsms').checked, auto: $('#lau').checked, status: $('#lst')?.value };
  if (!a.parent) return toast('Parent name is required');
  if (!a.phone && !a.email) return toast('Enter a phone number or email');
  ldAct(id ? 'editLead' : 'addLead', id ? { id, ...a } : a, (r) => (id ? 'Lead saved' : r.updated ? 'Already a lead — details updated' : r.welcomed?.length ? `Lead added — welcome sent by ${r.welcomed.join(' + ').toLowerCase()}` : 'Lead added'));
}
function leadImport() {
  modal(`<h2>Import leads</h2><p class="sub">Paste one per line: <b>Parent, Phone, Email, Player, Age</b> (email can be anywhere on the line; anything after the name is optional). You can paste straight from a spreadsheet. Existing leads with the same phone or email are updated, not duplicated.</p>
  <textarea id="lir" rows="8" placeholder="Maria Lopez, 469-555-0101, maria@mail.com, Diego, 9"></textarea>
  <div class="row"><div><label>Where they came from</label><select id="lis">${LD.sources.map((x) => `<option>${esc(x)}</option>`).join('')}</select></div></div>
  <label style="display:flex;gap:8px;color:var(--ink);margin-top:12px"><input type="checkbox" id="lism" style="width:auto"> All of these people agreed to get texts from us</label>
  <p class="hint" style="font-size:12.5px;color:var(--mut)">Each new lead gets the welcome message right away (by email, plus text if they agreed).</p>
  <div class="row" style="margin-top:12px"><button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="ldAct('importLeads',{rows:$('#lir').value,source:$('#lis').value,sms_ok:$('#lism').checked},(r)=>\`\${r.added} added, \${r.updated} updated\${r.errors.length ? ' — ' + r.errors.join('; ') : ''}\`)">Import</button></div>`);
}
function leadMsg(ids) {
  const one = ids?.length == 1 ? ldLead(ids[0]) : null, n = ids ? ids.length : LD.leads.filter(ldOpen).length;
  modal(`<h2>${one ? 'Message ' + esc(one.parent) : 'Message all open leads'}</h2><p class="sub">${one ? `Goes by ${ldReach(one).join(' and ') || '— no way to reach them (add an email or text consent)'}.` : `Goes to ${n} open lead${n == 1 ? '' : 's'} by email${LD.cfg.sms ? ', and by text to those who agreed' : ''}. Leads who joined are skipped.`}</p>
  <label>Subject (email)</label><input id="lmt" value="${one ? 'A message from Coach Omeiza' : 'News from HandsFree Soccer'}">
  <label>Message</label><textarea id="lmb" rows="5" placeholder="${one ? 'Hi {{parent}}, ...' : 'e.g. Holiday camp spots are open — {{link}}'}"></textarea>${ldTok}
  ${one ? '' : `<label style="display:flex;gap:8px;color:var(--ink);margin-top:10px"><input type="checkbox" id="lml" style="width:auto"> Also save it to the weekly tips list (so future leads get it too)</label>`}
  <div class="row" style="margin-top:12px"><button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="if(!$('#lmb').value.trim())return toast('Write a message first');${one ? '' : `if(!confirm('Send this to ${n} lead${n == 1 ? '' : 's'} now?'))return;`}ldAct('message',{${ids ? `ids:[${ids}]` : 'all:true'},title:$('#lmt').value,body:$('#lmb').value,addToList:!!$('#lml')?.checked},(r)=>'Sent to '+r.sent+' of '+r.of)">Send</button></div>`);
}
function leadHist(id) {
  const l = ldLead(id);
  modal(`<h2>${esc(l.parent)} — history</h2><p class="sub">Added ${l.d} via ${esc(l.source)}. ${l.sentN} automatic follow-up${l.sentN == 1 ? '' : 's'} sent.</p>
  ${l.history.map((m) => `<div class="msg"><small style="color:var(--mut)">${m.d} · ${m.dir == 'in' ? 'They replied' : 'Sent'} by ${esc(m.ch)}</small><div class="pg-pre">${esc(m.body)}</div></div>`).join('') || '<p class="sub">Nothing sent yet.</p>'}
  <div class="row" style="margin-top:12px"><button class="btn g" onclick="closeM()">Close</button><button class="btn" onclick="leadMsg([${id}])">Message</button></div>`);
}
function leadToFam(id) {
  const l = ldLead(id);
  famModal();
  $('#fp').value = l.parent; $('#fph').value = phoneFmt(l.phone); $('#fe').value = l.email;
  if (l.kid) { FK = [{ name: l.kid, age: l.age >= 5 && l.age <= 14 ? l.age : '' }]; drawKids(); }
  toast('Check the details and click Add family — the lead is marked Joined automatically once they book or pay');
}

function ldMsgs() {
  const W = LD.items.filter((i) => i.kind == 'welcome'), T = LD.items.filter((i) => i.kind != 'welcome');
  const open = LD.leads.filter(ldOpen).length;
  const item = (i, k, list) => `<div class="msg" style="${i.active ? '' : 'opacity:.55'}"><span class="tag ${i.kind == 'news' ? 'private' : i.kind == 'welcome' ? 'wk' : 'speed'}" style="margin:0 6px 0 0">${i.kind == 'welcome' ? (i.day ? 'Day ' + i.day : 'Right away') : i.kind == 'news' ? 'News' : 'Tip'}</span><b>${esc(i.title)}</b> <small style="color:var(--mut)">${i.got} lead${i.got == 1 ? '' : 's'} got it${i.active ? '' : ' · paused'}</small>
    <div class="pg-pre">${esc(i.body)}</div><span class="pg-act">${i.kind != 'welcome' ? `<button class="link" ${k == 0 ? 'disabled style="opacity:.3"' : ''} onclick="ldAct('moveItem',{id:${i.id},dir:-1},()=>'Moved',1)">↑ Up</button><button class="link" ${k == list.length - 1 ? 'disabled style="opacity:.3"' : ''} onclick="ldAct('moveItem',{id:${i.id},dir:1},()=>'Moved',1)">↓ Down</button><button class="link" onclick="ldSendItem(${i.id})">Send to all now</button>` : ''}<button class="link" onclick="itemModal(${i.id})">Edit</button><button class="link" onclick="if(confirm('Delete this message?'))ldAct('deleteItem',{id:${i.id}},()=>'Deleted')">Delete</button></span></div>`;
  return `<div class="card" style="margin:0 0 16px"><h2>Automatic follow-ups</h2>
    <label class="sv-opt" style="width:auto;display:flex;margin:0 0 8px"><input type="checkbox" ${LD.cfg.auto ? 'checked' : ''} onchange="ldAct('setConfig',{auto:this.checked},()=>this.checked?'Automatic follow-ups on':'Automatic follow-ups paused')"><span>Send the welcome series and weekly tips automatically</span></label>
    <div class="row" style="align-items:center;gap:10px;margin:0 0 8px"><span style="flex:0 0 auto">Weekly tip goes out every</span><select style="flex:0 0 150px" onchange="ldAct('setConfig',{day:+this.value},()=>'Weekly tip day saved')">${LD.days.map((d, i) => `<option value="${i}" ${LD.cfg.day == i ? 'selected' : ''}>${d}</option>`).join('')}</select><span style="flex:1;color:var(--mut);font-size:14px">around 5 PM. You get a reminder that morning if leads have run out of new tips.</span></div>
    <label class="sv-opt" style="width:auto;display:flex;margin:0"><input type="checkbox" ${LD.cfg.sms ? 'checked' : ''} onchange="if(this.checked&&!confirm('Turn on texts to leads? Only do this after Twilio approves the updated campaign that allows tips and offers. Leads only get texts if they agreed.')){this.checked=false;return}ldAct('setConfig',{sms:this.checked},()=>this.checked?'Texts to leads on':'Texts to leads off — email only')"><span>Also send by text (to leads who agreed). ${LD.cfg.sms ? '<b style="color:var(--ok)">On</b>' : '<b style="color:var(--warn)">Off until Twilio approves marketing texts</b>'}</span></label></div>
  <div class="card" style="margin:0 0 16px"><h2>Welcome series</h2><p class="sub" style="margin:0 0 8px">Sent once to every new lead, counted from the day they're added. Stops if they join or you mark them "Not now".</p>${W.map((i, k) => item(i, k, W)).join('')}<button class="btn g sm" style="margin-top:8px" onclick="itemModal(0,'welcome')">+ Add welcome message</button></div>
  <div class="card"><h2>Weekly tips & news (${T.filter((i) => i.active).length})</h2><p class="sub" style="margin:0 0 8px">After the welcome series, each lead gets the next one they haven't seen, once a week, top to bottom. Add youth soccer news whenever you have it — new items go to the bottom; move them up to send sooner.</p>
    <div class="row" style="gap:8px;margin:0 0 8px;flex-wrap:wrap"><button class="btn sm" style="flex:0 0 auto" onclick="itemModal(0,'tip')">+ Add tip</button><button class="btn g sm" style="flex:0 0 auto" onclick="itemModal(0,'news')">+ Add youth soccer news</button><button class="btn g sm" style="flex:0 0 auto" onclick="leadMsg()">Send a one-time message to ${open} lead${open == 1 ? '' : 's'}</button></div>
    ${T.map((i, k) => item(i, k, T)).join('') || '<p class="sub">No tips yet.</p>'}</div>`;
}
function itemModal(id, kind) {
  const i = id ? LD.items.find((x) => x.id == id) : { kind, day: kind == 'welcome' ? 7 : 0, title: '', body: '', active: true };
  modal(`<h2>${id ? 'Edit message' : kind == 'welcome' ? 'Add welcome message' : kind == 'news' ? 'Add youth soccer news' : 'Add tip'}</h2>
  <div class="row"><div><label>Type</label><select id="ik">${[['welcome', 'Welcome series'], ['tip', 'Weekly tip'], ['news', 'Youth soccer news']].map(([k, n]) => `<option value="${k}" ${i.kind == k ? 'selected' : ''}>${n}</option>`).join('')}</select></div><div style="flex:0 0 150px"><label>Day (welcome only)</label><input id="id2" type="number" min="0" max="60" value="${i.day}"></div></div>
  <label>Title (email subject)</label><input id="it" value="${esc(i.title)}" placeholder="Tip of the week: ...">
  <label>Message <small id="icn" style="color:var(--mut)"></small></label><textarea id="ib" rows="5" oninput="$('#icn').textContent=this.value.length+' characters'+(this.value.length>320?' — long for a text; keep under ~320':'')">${esc(i.body)}</textarea>${ldTok}
  <label style="display:flex;gap:8px;color:var(--ink);margin-top:10px"><input type="checkbox" id="ia" style="width:auto" ${i.active ? 'checked' : ''}> Active (uncheck to pause this one)</label>
  <div class="row" style="margin-top:12px"><button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="ldAct('saveItem',{id:${id || 0},kind:$('#ik').value,day:+$('#id2').value,title:$('#it').value,body:$('#ib').value,active:$('#ia').checked},()=>'Saved')">Save</button></div>`);
  $('#ib').oninput();
}
function ldSendItem(id) {
  const i = LD.items.find((x) => x.id == id), n = LD.leads.filter(ldOpen).length;
  if (!confirm(`Send "${i.title}" to ${n} open lead${n == 1 ? '' : 's'} now?`)) return;
  ldAct('message', { all: true, title: i.title, body: i.body }, (r) => 'Sent to ' + r.sent + ' of ' + r.of);
}
function ldForm() {
  const u = LD.signupUrl;
  return `<div class="grid g2"><div class="card"><h2>Your tips sign-up page</h2><p class="sub">Share this link anywhere parents find you: Instagram bio, flyers, the main website, after a free clinic. Parents who sign up are added here, get the welcome message right away, and you get a text and email.</p>
    <div class="row" style="gap:8px"><input readonly value="${esc(u)}" onclick="this.select()"><button class="btn sm" style="flex:0 0 auto" onclick="navigator.clipboard.writeText('${esc(u)}').then(()=>toast('Link copied'))">Copy</button><a class="btn g sm" style="flex:0 0 auto;text-decoration:none" href="${esc(u)}" target="_blank" rel="noopener">Open</a></div>
    <p class="sub" style="margin-top:12px">The form has its own unchecked text-consent box for tips and offers, so those leads can get texts once texting is on.</p></div>
  <div class="card"><h2>Added automatically</h2><ul class="pg-ul"><li><b>Tips sign-up page</b>: everyone who signs up.</li><li><b>Player questionnaire</b>: parents who fill it out but aren't a family yet (email follow-ups).</li><li><b>Joined</b>: when a lead's phone or email books or pays as a family, they're marked Joined and the follow-ups stop.</li><li><b>Replies</b>: if a lead texts back, you get a text and email, and it shows in their History.</li></ul></div></div>`;
}

/* Private 4-day camp offer to leads: each lead gets their own link ({{camplink}}), expiring on the chosen date. */
const CAMP_INV_SUBJ = 'An exclusive camp offer for {{child}}: 4 days for $50';
const CAMP_INV_BODY = `Hi {{parent}},

I'm offering a few families an exclusive deal on our Thanksgiving Week Soccer Camp: all 4 days for $50 per player. Our regular camp price is $25 a day.

Days: Mon, Tue, Wed and Fri, Nov 23, 24, 25 and 27 (no camp on Thanksgiving Day)
Where: our indoor turf at 3342 FM 1827 Ste 3D, McKinney
Format: 1 hour a day, with players grouped by age and level. Only 10 spots per group.

This link is just for your family, and the offer expires Saturday, Nov 21 at 11:59 PM:
{{camplink}}

Hope to see {{child}} there!`;
function leadCampInvite() {
  const n = LD.leads.filter((l) => ldOpen(l) && ldReach(l).length).length;
  const sat = (() => { const d = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }) + 'T12:00:00'); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7)); return d.toISOString().slice(0, 10); })();
  modal(`<h2>Camp invite · 4 days for $50</h2><p class="sub">Goes to <b>${n}</b> open lead${n == 1 ? '' : 's'} by email${LD.cfg.sms ? ', and by text to those who agreed' : ''}. Every lead gets their <b>own private link</b> in place of {{camplink}}. Leads who joined or unsubscribed are skipped. The links also show up in the Camp tab.</p>
  <label>Subject (email)</label><input id="lct" value="${esc(CAMP_INV_SUBJ)}">
  <label>Message</label><textarea id="lcb" rows="12">${esc(CAMP_INV_BODY)}</textarea>${ldTok}<p class="hint" style="font-size:12.5px;color:var(--mut);margin:4px 0 0"><b>{{camplink}}</b> becomes each lead's personal 4-day camp link.</p>
  <label for="lce">Links expire at the end of</label><input id="lce" type="date" value="${sat}">
  <div class="row" style="margin-top:12px"><button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="leadCampSend(${n})">Send to ${n} lead${n == 1 ? '' : 's'}</button></div>`);
}
function leadCampSend(n) {
  const body = $('#lcb').value, title = $('#lct').value, exp = $('#lce').value;
  if (!/\{\{\s*camplink\s*\}\}/i.test(body)) return toast('Keep {{camplink}} in the message so each lead gets their link');
  if (!exp) return toast('Pick when the links expire');
  if (!confirm(`Send this camp invite to ${n} lead${n == 1 ? '' : 's'} now? Each gets a private link that expires at 11:59 PM on ${exp}.`)) return;
  ldAct('message', { all: true, title, body, campExpires: exp }, (r) => 'Camp invite sent to ' + r.sent + ' of ' + r.of + ' leads');
}
