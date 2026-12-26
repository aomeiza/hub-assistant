/* ---------- Parent partnership: owner "Parents" tab + parent "Progress" portal ---------- */
let PG = null, PGtab = 'week';
let PGbusy = false;
function loadPG() { if (PGbusy) return; PGbusy = true; fetch('/api/progress').then((r) => r.json()).then((j) => { PGbusy = false; PG = j.error ? { error: j.error } : j; if (view == 'parents' || view == 'prog') render(); }).catch(() => { PGbusy = false; PG = { error: 'Could not load progress.' }; render(); }); }
async function pgAct(op, args, ok) {
  try { const r = await post('/api/progress', { op, ...args }); PG = null; closeM(); toast(ok ? ok(r) : 'Saved'); render(); return r; }
  catch (e) { toast(e.message); return { error: e.message }; }
}
const bullets = (t) => String(t || '').split(/\s*·\s*|\n+/).filter(Boolean);
const ul = (t) => `<ul class="pg-ul">${bullets(t).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
const vlink = (v) => (v ? `<a class="pg-vid" href="${esc(v)}" target="_blank" rel="noopener">▶ Watch video</a>` : '');
const meter = (v) => `<span class="pg-m">${[1, 2, 3, 4].map((i) => `<i class="${i <= v ? 'on' : ''}"></i>`).join('')}</span>`;
const RHYTHM = [['After every session', 'A quick recap: the focus, a win of the day and a home challenge'], ['Every week', "An update on the group's focus and what to look for at home"], ['Every month', 'A progress report for your player and a 1-minute check-in for you']];

/* ---------- Recipient picker ---------- */
// list: families to show; on: ids checked by default
function famPicker(id, list, on) {
  const act = PG?.activeFids || [];
  return `<div class="fp" id="${id}"><div class="fp-h"><b>Send to <span class="fp-n">${on.length}</span> of ${list.length}</b><span style="flex:1"></span>
    ${list.length > 6 ? `<button type="button" class="link" onclick="fpSet('${id}','act')">Active</button><button type="button" class="link" onclick="fpSet('${id}','all')">All</button>` : `<button type="button" class="link" onclick="fpSet('${id}','all')">All</button>`}<button type="button" class="link" onclick="fpSet('${id}','none')">None</button></div>
    ${list.length > 8 ? `<input class="fp-q" placeholder="Search families or players" oninput="fpFind('${id}',this.value)">` : ''}
    <div class="fp-l">${list.map((f) => `<label class="sv-opt" data-s="${esc((f.parent + ' ' + f.kids.map((k) => k.n).join(' ')).toLowerCase())}"><input type="checkbox" value="${f.id}" data-act="${act.includes(f.id) ? 1 : 0}" ${on.includes(f.id) ? 'checked' : ''} onchange="fpCount('${id}')"><span><b>${esc(f.parent)}</b><small>${esc(f.kids.map((k) => k.n).join(', ')) || 'no players'}${act.includes(f.id) ? ' · active' : ''}${f.sms_opt_in === false ? ' · email only' : ''}</small></span></label>`).join('') || '<p class="sub">No families.</p>'}</div></div>`;
}
const fpIds = (id) => [...document.querySelectorAll(`#${id} .fp-l input:checked`)].map((x) => +x.value);
function fpCount(id) { if (id == 'fpw') setTimeout(wkPrev); const n = fpIds(id).length; document.querySelector(`#${id} .fp-n`).textContent = n; document.querySelectorAll(`[data-fp="${id}"]`).forEach((b) => (b.textContent = b.dataset.lbl.replace('#', n + ' famil' + (n == 1 ? 'y' : 'ies')))); }
function fpSet(id, m) { document.querySelectorAll(`#${id} .fp-l input`).forEach((x) => { if (x.closest('label').style.display != 'none' || m == 'none') x.checked = m == 'all' ? true : m == 'none' ? false : x.dataset.act == '1'; }); fpCount(id); }
function fpFind(id, q) { q = q.toLowerCase().trim(); document.querySelectorAll(`#${id} .fp-l label`).forEach((l) => (l.style.display = !q || l.dataset.s.includes(q) ? '' : 'none')); }
const famsSorted = () => [...S.families].sort((a, b) => (PG.activeFids.includes(b.id) - PG.activeFids.includes(a.id)) || a.parent.localeCompare(b.parent));

/* ---------- Owner ---------- */
R.parents = function () {
  if (PG?.error) return `<h1>Parents</h1><p class="sub">${esc(PG.error)} <button class="link" onclick="PG=null;render()">Try again</button></p>`;
  if (!PG || !PG.players) { loadPG(); return '<h1>Parents</h1><p class="sub">Loading…</p>'; }
  const tabs = [['week', 'Weekly update'], ['rep', 'Progress reports'], ['ci', 'Check-ins'], ['focus', 'Focus & milestones'], ['q', 'Questionnaires']];
  if (PGtab == 'week') setTimeout(wkPrev);
  const body = { week: pgWeek, rep: pgReports, ci: pgCheckins, focus: pgFocus, q: () => R.surv() }[PGtab]();
  const left = PG.players.filter((p) => !p.report?.sent).length;
  return `<h1>Parents</h1><p class="sub">Predictable updates so parents never have to guess. ${PG.activeFamilies} active famil${PG.activeFamilies == 1 ? 'y' : 'ies'} (booked in the last 45 days or upcoming).</p>
  <div class="pg-status">
    <div class="${PG.weeklySent ? 'ok' : 'w'}"><b>${PG.weeklySent ? 'Sent this week' : 'Due Friday'}</b><small>Weekly update</small></div>
    <div class="${left ? 'w' : 'ok'}"><b>${PG.players.length - left}/${PG.players.length}</b><small>${esc(PG.label.split(' ')[0])} progress reports · due ${monthEnd()}</small></div>
    <div class="${PG.checkinSent ? 'ok' : 'w'}"><b>${PG.checkinSent ? 'Sent' : PG.auto ? 'Auto on the 1st' : 'Not sent'}</b><small>Monthly check-in</small></div>
    <div style="cursor:pointer" onclick="PGtab='focus';render()"><b>${esc(PG.months[0].theme)}</b><small>This month's focus · <u>Edit</u></small></div>
  </div>
  <div class="pg-tabs">${tabs.map(([k, n]) => `<button class="${PGtab == k ? 'on' : ''}" onclick="PGtab='${k}';render()">${n}</button>`).join('')}</div>${body}`;
};
const monthEnd = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 0).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
function weeklyTemplate() {
  const f = PG.months[0];
  return `Hi {{parent}},\n\n{{child}} did great last week! This week, our focus will continue to be to build confidence with the ball, improve shooting and ball control in tight spaces.\n\nThis month's theme: ${f.theme}\n\nWhat we're working on:\n${bullets(f.work).map((x) => '• ' + x).join('\n')}\n\nWhat to look for at home: ${f.tip}\n\nReminders:\n• Bring water and turf shoes (cleats at Celebration Park).\n• Reply YES to your reminder text so we know you're coming.\n\nSee you on the field,\nCoach Omeiza`;
}
function pgWeek() {
  const mon = new Date(); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  const wk = mon.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const dr = PG.weeklyDraft;
  return `<div class="note" style="margin:0 0 14px">Goes out every <b>Friday</b>. If it hasn't been sent, you'll get a reminder by text and email Friday at 8 AM, and again Saturday morning.</div>
  <div class="grid g2"><div class="card"><h2>Send this week's update</h2><p class="sub" style="margin:0 0 10px">Each family you pick gets a short text with a link and the full update by email; it also appears in their Progress portal. The template uses this month's focus (<button class="link pg-in" onclick="PGtab='focus';render()">edit the focus</button>) — change anything.</p>
    ${dr ? `<div class="note" style="margin:0 0 10px"><b>Saved draft</b> (${esc(dr.d)}). Review it, pick who gets it below, then send. <button class="link" onclick="if(confirm('Discard this draft and go back to the standard template?'))pgAct('clearWeeklyDraft',{},()=>'Draft discarded')">Discard draft</button></div>` : ''}
    <label for="wt">Title</label><input id="wt" maxlength="120" value="${esc(dr ? dr.title : `${PG.months[0].theme} — week of ${wk}`)}">
    <label for="wb">Update</label><textarea id="wb" rows="14" oninput="wkPrev()">${esc(dr ? dr.body : weeklyTemplate())}</textarea>
    <div class="pg-tok">Personalize: <button type="button" class="btn g sm" onclick="wkIns('{{child}}')">+ Child's name</button><button type="button" class="btn g sm" onclick="wkIns('{{parent}}')">+ Parent's first name</button><small>Each family gets their own names. Families with 2 players get “Ben & Max”.</small></div>
    <div class="pg-prev" id="wkp"></div>
    <label for="wv">Video link (optional)</label><input id="wv" placeholder="YouTube, Google Drive or Instagram link" value="${esc(dr?.video || '')}">
    <label>Who gets it</label>${famPicker('fpw', famsSorted(), PG.activeFids)}
    <button class="btn" style="margin-top:12px" data-fp="fpw" data-lbl="Send to #" onclick="sendWeekly()">Send to ${PG.activeFamilies} famil${PG.activeFamilies == 1 ? 'y' : 'ies'}</button> <button class="btn g" style="margin-top:12px" onclick="pgAct('saveWeeklyDraft',{title:$('#wt').value,body:$('#wb').value,video:$('#wv').value},()=>'Draft saved')">Save draft</button></div>
  <div class="card"><h2>Sent updates & recaps</h2>${PG.updates.map((u) => `<div class="msg"><span class="tag ${u.kind == 'weekly' ? 'speed' : 'private'}" style="margin:0 6px 0 0">${u.kind == 'weekly' ? 'Weekly' : 'Recap'}</span><b>${esc(u.title)}</b> <small style="color:var(--mut)">${u.d} · ${u.n} famil${u.n == 1 ? 'y' : 'ies'}</small><div class="pg-pre">${esc(u.body)}</div>${vlink(u.video)} <span class="pg-act"><button class="link" onclick="if(confirm('Remove this from parents\\' portal? (Already-sent texts and emails stay sent.)'))pgAct('deleteUpdate',{id:${u.id}},()=>'Removed')">Remove</button></span></div>`).join('') || '<p class="sub">Nothing sent yet. Session recaps are posted from a session on the Schedule tab ("Post recap").</p>'}</div></div>`;
}
const nameJoin = (a) => (a.length <= 1 ? a[0] || '' : a.slice(0, -1).join(', ') + ' & ' + a[a.length - 1]);
const persona = (t, f) => String(t).replace(/\{\{\s*(child|children|kid|kids|player|name)\s*\}\}/gi, nameJoin((f?.kids || []).map((k) => k.n)) || 'your player').replace(/\{\{\s*parent\s*\}\}/gi, (f?.parent || '').split(' ')[0] || 'there');
function wkIns(tok) { const t = $('#wb'), a = t.selectionStart ?? t.value.length; t.value = t.value.slice(0, a) + tok + t.value.slice(t.selectionEnd ?? a); t.focus(); t.selectionStart = t.selectionEnd = a + tok.length; wkPrev(); }
function wkPrev() {
  const el = $('#wkp'); if (!el) return;
  const ids = fpIds('fpw'), f = fam(ids[0] || PG.activeFids[0] || S.families[0]?.id), v = $('#wb').value;
  if (!/\{\{/.test(v) || !f?.id) { el.innerHTML = ''; return; }
  el.innerHTML = `<small>Preview for <b>${esc(f.parent)}</b></small><div class="pg-pre">${esc(persona(v, f))}</div>`;
}
function sendWeekly() { const fids = fpIds('fpw'); if (!fids.length) return toast('Pick at least one family'); if (!confirm(`Send this update to ${fids.length} famil${fids.length == 1 ? 'y' : 'ies'} by text and email?`)) return; pgAct('sendWeekly', { title: $('#wt').value, body: $('#wb').value, video: $('#wv').value, fids }, (r) => `Weekly update sent to ${r.sent} famil${r.sent == 1 ? 'y' : 'ies'}`); }

function pgReports() {
  const rows = PG.players.map((p) => `<tr><td><b>${esc(p.name)}</b> <small>(${p.age})</small></td><td>${esc(p.parent)}</td><td>${p.report ? (p.report.sent ? '<span class="pill ok">Sent</span>' : '<span class="pill w">Draft</span>') : '<span class="pill n">Not yet</span>'}</td><td style="text-align:right;white-space:nowrap"><button class="btn sm" onclick="reportForm(${p.id}${p.report ? ',' + p.report.id : ''})">${p.report ? 'Edit report' : 'Write report'}</button> <button class="btn g sm" onclick="noteForm(${p.id})">Coach note</button></td></tr>`).join('');
  return `<div class="card"><h2>${esc(PG.label)} progress reports</h2><p class="sub" style="margin:0 0 10px">One per active player each month: rate the 6 Pathway skill areas, add a strength and a next step. Parents get a text and email, and it shows in their portal. Due by the end of the month (${monthEnd()}). You'll get a text and email reminder on the 25th and on the last day for any still to do.</p>
    <label class="sv-opt" style="width:auto;display:inline-flex;margin:0 0 10px"><input type="checkbox" ${PG.reportAuto ? 'checked' : ''} onchange="pgAct('setReportAuto',{on:this.checked},()=>this.checked?'Drafts will go out on the last day':'Drafts will not be sent automatically')"><span>On the last day of the month at 5 PM, automatically send any reports saved as drafts</span></label>
    ${rows ? `<div style="overflow:auto"><table><tr><th>Player</th><th>Parent</th><th>This month</th><th></th></tr>${rows}</table></div>` : '<p class="sub">No active players yet.</p>'}</div>
  <div class="card" style="margin-top:16px"><h2>Recent reports & notes</h2>${PG.reports.slice(0, 20).map((r) => { const p = allKids().find((k) => k.id == r.pid); return `<div class="msg"><b>${esc(p?.n || 'Player')}</b> · ${r.kind == 'report' ? esc(r.label) + ' report' : 'Coach note'} <small style="color:var(--mut)">${r.d}${r.sent ? '' : ' · draft'}</small><div class="pg-pre">${r.kind == 'report' ? `${PG.areas.map(([k, n]) => `${n}: ${PG.scale[r.ratings[k]] || '—'}`).join(' · ')}\nStrengths: ${esc(r.strengths)}\nNext: ${esc(r.next)}` : esc(r.body)}</div>${vlink(r.video)} <span class="pg-act"><button class="link" onclick="${r.kind == 'report' ? `reportForm(${r.pid},${r.id})` : `noteForm(${r.pid},${r.id})`}">Edit</button><button class="link" onclick="if(confirm('Delete this ${r.kind}?'))pgAct('deleteReport',{id:${r.id}},()=>'Deleted')">Delete</button></span></div>`; }).join('') || '<p class="sub">None yet.</p>'}</div>`;
}
function reportForm(pid, rid) {
  const k = allKids().find((x) => x.id == pid), cur = rid ? PG.reports.find((r) => r.id == rid) : null;
  const prev = cur || PG.reports.find((r) => r.pid == pid && r.kind == 'report'), label = cur ? cur.label : PG.label;
  const btns = !cur ? `<button class="btn" onclick="saveReport(${pid},0,true)">Send to parent</button><button class="btn g" onclick="saveReport(${pid},0,false)">Save draft</button>`
    : cur.sent ? `<button class="btn" onclick="saveReport(${pid},${rid},true,false)">Save changes</button><button class="btn g" onclick="saveReport(${pid},${rid},true,true)">Save & notify parent</button>`
    : `<button class="btn" onclick="saveReport(${pid},${rid},true)">Send to parent</button><button class="btn g" onclick="saveReport(${pid},${rid},false)">Save draft</button>`;
  modal(`<h2>${esc(k?.n || 'Player')} — ${esc(label)} report${cur ? (cur.sent ? ' <span class="pill ok">Sent</span>' : ' <span class="pill w">Draft</span>') : ''}</h2><p class="sub">${cur?.sent ? 'Editing a sent report. "Save changes" updates it in the parent\'s portal quietly; "Save & notify parent" also texts and emails them the updated report.' : 'Check one level for each skill area.'} Scale: Learning it → Getting there → Got it → Game-ready.${!cur && prev ? ' Levels are pre-filled from the last report.' : ''}</p>
  ${PG.areas.map(([key, n, d]) => `<div class="svq"><b>${esc(n)}</b><small>${esc(d)}</small><div class="sv-opts pg4" data-k="${key}" data-max="1">${[1, 2, 3, 4].map((v) => `<label class="sv-opt"><input type="checkbox" value="${v}" ${prev?.ratings?.[key] == v ? 'checked' : ''} onchange="svTick(this)"><span>${PG.scale[v]}</span></label>`).join('')}</div></div>`).join('')}
  <label for="rs" style="margin-top:14px">Strengths this month</label><textarea id="rs" rows="2" placeholder="e.g. Much braver taking players on — used the step-over in every scrimmage">${esc(cur?.strengths || '')}</textarea>
  <label for="rn">Next focus</label><textarea id="rn" rows="2" placeholder="e.g. First touch away from pressure with the left foot">${esc(cur?.next || '')}</textarea>
  <label for="rv">Video link (optional)</label><input id="rv" value="${esc(cur?.video || '')}" placeholder="Short clip of a highlight">
  <div class="row" style="margin-top:14px;flex-wrap:wrap">${btns}<button class="btn g" onclick="closeM()">Cancel</button></div>`);
}
function saveReport(pid, id, send, notify) {
  const ratings = {}; document.querySelectorAll('.sv-opts.pg4').forEach((d) => { const c = d.querySelector('input:checked'); if (c) ratings[d.dataset.k] = +c.value; });
  pgAct('saveReport', { id: id || undefined, pid, ratings, strengths: $('#rs').value, next: $('#rn').value, video: $('#rv').value, send, notify }, () => (!send ? 'Draft saved' : notify === false ? 'Report updated' : id && notify ? 'Report updated — family notified' : 'Report sent to the family'));
}
function noteForm(pid, nid) {
  const k = allKids().find((x) => x.id == pid), cur = nid ? PG.reports.find((r) => r.id == nid) : null;
  modal(`<h2>${cur ? 'Edit coach note' : 'Coach note'} — ${esc(k?.n || '')}</h2><p class="sub">${cur ? 'Changes show in the parent\'s portal. The family is not messaged again.' : "A quick win or observation. The family gets it by text and email, and it's saved in their portal."}</p><textarea id="nb" rows="4" placeholder="e.g. Great session today — scored twice with the weak foot!">${esc(cur?.body || '')}</textarea><label for="nv">Video link (optional)</label><input id="nv" value="${esc(cur?.video || '')}"><div class="row" style="margin-top:12px">${cur ? `<button class="btn" onclick="pgAct('editNote',{id:${nid},body:$('#nb').value,video:$('#nv').value},()=>'Note updated')">Save changes</button>` : `<button class="btn" onclick="pgAct('addNote',{pid:${pid},body:$('#nb').value,video:$('#nv').value},()=>'Note sent')">Send note</button>`}<button class="btn g" onclick="closeM()">Cancel</button></div>`);
}
function pgCheckins() {
  const flag = (c) => c.a.enjoy?.includes('Not enjoying it') || c.a.conf?.includes('Seems less confident lately') || c.a.comms?.includes('I want more updates');
  return `<div class="card"><div class="toolbar" style="margin:0"><div><h2 style="margin:0">Monthly parent check-in</h2><p class="sub" style="margin:4px 0 0">A 1-minute form (all checkboxes): confidence changes, enjoyment, updates and what to focus on next. No login needed.</p></div><span style="flex:1"></span>
    <label class="sv-opt" style="width:auto"><input type="checkbox" ${PG.auto ? 'checked' : ''} onchange="pgAct('setCheckinAuto',{on:this.checked},()=>this.checked?'Auto-send on':'Auto-send off')"><span>Send automatically on the 1st</span></label>
    <button class="btn g" onclick="ciPick()">Send ${esc(PG.label.split(' ')[0])} check-in now</button></div>
    ${PG.checkinSent ? `<p class="sub" style="margin:10px 0 0">${esc(PG.label)} check-in sent ${new Date(PG.checkinSent + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}.</p>` : ''}</div>
  <div class="grid g2" style="margin-top:16px">${PG.checkins.map((c) => `<div class="card" ${flag(c) ? 'style="border-color:var(--warn)"' : ''}><div style="display:flex;justify-content:space-between"><h2 style="margin:0">${esc(c.parent)}</h2><small class="sub">${esc(c.label)} · ${c.d}</small></div>${flag(c) ? '<span class="pill w" style="margin-top:6px">Needs attention</span>' : ''}
    <table style="margin-top:8px">${PG.checkinQ.map(([k, q]) => `<tr><td style="width:42%"><b>${esc(q)}</b></td><td>${(c.a[k] || []).map(esc).join(', ') || '—'}</td></tr>`).join('')}${c.note ? `<tr><td><b>Note</b></td><td>${esc(c.note)}</td></tr>` : ''}</table></div>`).join('') || '<div class="card"><p class="sub" style="margin:0">No check-ins yet.</p></div>'}</div>`;
}
function ciPick() {
  const done = PG.checkins.filter((c) => c.month == PG.month).map((c) => c.fid), on = PG.activeFids.filter((id) => !done.includes(id));
  modal(`<h2>Send the ${esc(PG.label)} check-in</h2><p class="sub">Pre-selected: active families who haven't answered this month. The automatic send on the 1st goes to all active families.</p>${famPicker('fpc', famsSorted(), on)}
  <div class="row" style="margin-top:14px"><button class="btn" data-fp="fpc" data-lbl="Send to #" onclick="const f=fpIds('fpc');if(!f.length)return toast('Pick at least one family');pgAct('sendCheckins',{fids:f},(r)=>'Check-in sent to '+r.sent+' famil'+(r.sent==1?'y':'ies'))">Send to ${on.length} famil${on.length == 1 ? 'y' : 'ies'}</button><button class="btn g" onclick="closeM()">Cancel</button></div>`);
}
function pgFocus() {
  return `<div class="card"><h2>The HandsFree Player Pathway</h2><p class="sub" style="margin:0 0 10px">Six skill areas, each rated on the same 4 steps, so parents always know what to look for. Every monthly report uses this.</p>
    <div class="pg-steps">${[1, 2, 3, 4].map((v) => `<div><b>${v}</b><span>${PG.scale[v]}</span></div>`).join('')}</div>
    <table style="margin-top:10px">${PG.areas.map(([, n, d]) => `<tr><td style="width:30%"><b>${esc(n)}</b></td><td>${esc(d)}</td></tr>`).join('')}</table></div>
  <h2 style="margin-top:20px">Monthly focus</h2><p class="sub">What parents see at the top of their portal and in the weekly template. Edit any month and save.</p>
  <div class="grid g2">${PG.months.map((m, i) => `<div class="card"><h2 style="margin:0 0 6px">${new Date(m.month + '-15T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}${i == 0 ? ' <span class="tag speed">Now</span>' : ''}</h2>
    <label>Focus</label><input id="ft${i}" value="${esc(m.theme)}"><label>What we work on (separate with ·)</label><textarea id="fw${i}" rows="2">${esc(m.work)}</textarea><label>What to look for at home</label><textarea id="fh${i}" rows="2">${esc(m.tip)}</textarea>
    <button class="btn g sm" style="margin-top:8px" onclick="pgAct('saveFocus',{month:'${m.month}',theme:$('#ft${i}').value,work:$('#fw${i}').value,tip:$('#fh${i}').value},()=>'Focus saved')">Save</button></div>`).join('')}</div>`;
}
// Pick-up debrief from a session (Schedule → session → Post recap)
function recapForm(sid) {
  const s = sess(sid), f = PG?.months?.[0], rfam = [...new Set(s.roster.map((r) => r.fid))].map(fam).filter(Boolean);
  modal(`<h2>Session recap — ${dlabel(s.date)} ${t12(s.time)}</h2><p class="sub">Your 5-minute pick-up debrief, in writing. Sent by text and email to the families you pick from this roster, and saved in their portal.</p>
  <label for="rf">Today's focus</label><input id="rf" maxlength="300" value="${esc(f?.theme || '')}" placeholder="e.g. Beating a defender with a change of pace">
  <label for="rw">Win of the day</label><input id="rw" maxlength="400" placeholder="e.g. Everyone tried the step-over in the 1v1 game">
  <label for="rh">Home challenge</label><input id="rh" maxlength="400" placeholder="e.g. 20 step-overs each foot before Thursday">
  <label for="rvv">Video link (optional)</label><input id="rvv" placeholder="Short clip from today">
  <label>Who gets it</label>${famPicker('fpr', rfam, rfam.map((f) => f.id))}
  <div class="row" style="margin-top:12px"><button class="btn" data-fp="fpr" data-lbl="Send recap to #" onclick="const f=fpIds('fpr');if(!f.length)return toast('Pick at least one family');pgAct('postRecap',{sid:${sid},focus:$('#rf').value,win:$('#rw').value,home:$('#rh').value,video:$('#rvv').value,fids:f},(r)=>'Recap sent to '+r.sent+' famil'+(r.sent==1?'y':'ies'))">Send recap to ${rfam.length} famil${rfam.length == 1 ? 'y' : 'ies'}</button><button class="btn g" onclick="adminSess(${sid})">Back</button></div>`);
  if (!PG) fetch('/api/progress').then((r) => r.json()).then((j) => { PG = j; if (!$('#rf').value) $('#rf').value = j.months?.[0]?.theme || ''; }).catch(() => {});
}

/* ---------- Parent portal ---------- */
R.prog = function () {
  if (PG?.error) return `<h1>Progress</h1><p class="sub">${esc(PG.error)} <button class="link" onclick="PG=null;render()">Try again</button></p>`;
  if (!PG || !PG.kids) { loadPG(); return '<h1>Progress</h1><p class="sub">Loading…</p>'; }
  const f = PG.focus, n = PG.next, ci = PG.checkin;
  return `<h1>Progress</h1><p class="sub">Your window into training — attendance, coach notes, monthly reports and what we're working on.</p>
  <div class="grid g2"><div class="card pg-focus"><small>${esc(new Date(f.month + '-15T12:00:00').toLocaleDateString('en-US', { month: 'long' }))} focus</small><h2>${esc(f.theme)}</h2>${ul(f.work)}<div class="note"><b>What to look for at home:</b> ${esc(f.tip)}</div><p class="sub" style="margin:10px 0 0;font-size:13px">Next month: <b>${esc(n.theme)}</b></p></div>
  <div class="card"><h2>${esc(ci.label.split(' ')[0])} check-in</h2>${ci.done ? '<p style="margin:0"><span class="pill ok">Received — thank you</span></p><p class="sub" style="margin:8px 0 12px">You can update your answers any time this month.</p>' : `<p class="sub" style="margin:0 0 12px">What changes have you noticed at home? It takes 1 minute and helps ${COACH} plan training.</p>`}<a class="btn ${ci.done ? 'g sm' : ''}" style="display:inline-block;text-decoration:none" href="${esc(ci.url)}">${ci.done ? 'Update my answers' : 'Start the check-in'}</a>
    <h2 style="margin-top:18px">What to expect from us</h2>${RHYTHM.map(([a, b]) => `<div class="msg"><b>${a}</b><br><small>${b}</small></div>`).join('')}</div></div>
  ${PG.kids.map((k) => `<div class="card" style="margin-top:16px"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px"><h2 style="margin:0">${esc(k.name)}</h2><div class="pg-att"><span><b>${k.month}</b> this month</span><span><b>${k.total}</b> total sessions</span></div></div>
    <div class="grid g2" style="margin-top:10px"><div><h3 class="pg-h">${k.report ? esc(k.report.label) + ' report' : 'Progress report'}</h3>${k.report ? `${PG.areas.map(([key, nm]) => `<div class="pg-row"><span>${esc(nm)}</span>${meter(k.report.ratings[key] || 0)}<small>${PG.scale[k.report.ratings[key]] || ''}</small></div>`).join('')}<div class="msg"><b>Strengths:</b> ${esc(k.report.strengths)}</div><div class="msg"><b>Next focus:</b> ${esc(k.report.next)}</div>${vlink(k.report.video)}` : '<p class="sub">Your first monthly report will appear here by the end of the month.</p>'}</div>
    <div><h3 class="pg-h">Recent sessions</h3>${k.recent.map((a) => `<div class="msg">${dlabel(a.d)} · ${t12(a.time)}${a.kind != 'group' ? kindTag(a.kind) : ''}${a.in ? ' <span class="pill ok" style="float:right">Attended</span>' : ''}</div>`).join('') || '<p class="sub">No sessions yet.</p>'}
    <h3 class="pg-h" style="margin-top:14px">Coach notes</h3>${k.notes.filter((r) => r.kind == 'note').map((r) => `<div class="msg"><small style="color:var(--mut)">${r.d}</small><br>${esc(r.body)} ${vlink(r.video)}</div>`).join('') || '<p class="sub">Notes from Coach will show up here.</p>'}</div></div></div>`).join('')}
  <div class="card" style="margin-top:16px"><h2>Updates & session recaps</h2>${PG.updates.map((u) => `<div class="msg"><span class="tag ${u.kind == 'weekly' ? 'speed' : 'private'}" style="margin:0 6px 0 0">${u.kind == 'weekly' ? 'Weekly' : 'Recap'}</span><b>${esc(u.title)}</b> <small style="color:var(--mut)">${u.d}</small><div class="pg-pre">${esc(u.body)}</div>${vlink(u.video)}</div>`).join('') || '<p class="sub">Weekly updates and session recaps will appear here.</p>'}</div>
  <details class="card" style="margin-top:16px"><summary><b>How we measure progress — the HandsFree Player Pathway</b></summary><p class="sub">Every month ${COACH} rates six skill areas on the same 4 steps:</p><div class="pg-steps">${[1, 2, 3, 4].map((v) => `<div><b>${v}</b><span>${PG.scale[v]}</span></div>`).join('')}</div><table style="margin-top:10px">${PG.areas.map(([, nm, d]) => `<tr><td style="width:32%"><b>${esc(nm)}</b></td><td>${esc(d)}</td></tr>`).join('')}</table></details>`;
};
