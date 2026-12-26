/* ---------- Owner: facility rentals (clubs, coaches, parties, events) ---------- */
const RS = () => ({ rates: S.rates || [], renters: S.renters || [], invoices: S.invoices || [], rentals: S.rentals || [], reqs: S.rentalRequests || [] });
const renter = (id) => RS().renters.find((r) => r.id == id) || { name: 'Renter' };
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const rspan = (start, min) => `${t12(start)}–${t12(fromMin(toMin(start) + min))}`;
const unitTxt = (u) => (u == 'flat' ? 'flat' : '/hr');
const phoneTxt = (p) => (p ? String(p).replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3') : '');
// Effective rate for a renter: custom rate first, then their default rate.
function rateFor(r) {
  if (r && r.camt != null) return { amt: r.camt, unit: r.cunit || 'hour', name: 'Custom rate' };
  const x = RS().rates.find((q) => q.id == r?.rate) || RS().rates[0];
  return x ? { amt: x.amt, unit: x.unit, name: x.name } : { amt: 35, unit: 'hour', name: 'Coach rental' };
}
function rentCards(d) {
  return RS().rentals.filter((x) => x.date == d).map((x) => `<div class="sess rental" style="order:${toMin(x.start)}" onclick="rentalModal(${x.id})"><b>${rspan(x.start, x.min)}<span class="tag rental">Rental</span></b>${esc(renter(x.rid).name)}${x.label ? ` · ${esc(x.label)}` : ''}${invBadge(x.inv)}</div>`).join('');
}
function invBadge(id) {
  const i = RS().invoices.find((v) => v.id == id); if (!i) return '';
  return `<div style="margin-top:6px"><span class="pill ${i.st == 'Paid' ? 'ok' : i.st == 'Void' ? 'n' : 'w'}">${i.st == 'Due' ? 'Unpaid' : i.st}</span></div>`;
}

R.rent = function () {
  const { rates, renters, invoices, rentals, reqs } = RS();
  const due = invoices.filter((i) => i.st == 'Due'), up = rentals.filter((x) => x.date >= TD);
  const month = TD.slice(0, 7);
  return `<div class="toolbar"><div><h1>Rentals</h1><p class="sub" style="margin:0">Rent the space to clubs, coaches, parties and events. Every rental blocks the floor on the schedule and gets a pay link with the rental agreement.</p></div><span style="flex:1"></span><button class="btn g" onclick="copyRentPage()">Copy public rental page link</button><button class="btn g" onclick="renterModal()">+ Renter</button><button class="btn" onclick="newRental()">+ New rental</button></div>
  <div class="grid g4"><div class="card kpi"><b>${up.length}</b><span>Upcoming rental slots</span></div><div class="card kpi"><b>${fmt(due.reduce((a, i) => a + i.amt, 0))}</b><span>Rental balance due</span></div><div class="card kpi"><b>${fmt(invoices.filter((i) => i.st == 'Paid').reduce((a, i) => a + i.amt, 0))}</b><span>Rentals collected (120 days)</span></div><div class="card kpi"><b>${reqs.length}</b><span>Open rental requests</span></div></div>
  ${reqs.length ? `<div class="card" style="margin-top:16px"><h2>Rental requests</h2>${reqs.map((q) => `<div class="msg"><b>${esc(q.name)}</b> · ${esc(q.kind || 'Rental')} <small>· ${q.d}</small><br>${[q.date && 'Date: ' + esc(q.date), q.start && 'Start: ' + esc(q.start), q.hours && 'Hours: ' + esc(q.hours), q.guests && 'Guests: ' + esc(q.guests)].filter(Boolean).join(' · ')}${q.note ? `<br>${esc(q.note)}` : ''}<br><small>${esc(phoneTxt(q.phone))}${q.phone && q.email ? ' · ' : ''}${esc(q.email || '')}</small><div class="row" style="margin-top:8px;justify-content:flex-start;gap:8px"><button class="btn sm" onclick="reqToRenter(${q.id})">Add as renter & book</button><button class="btn g sm" onclick="closeRentReq(${q.id})">Dismiss</button></div></div>`).join('')}</div>` : ''}
  <div class="grid g2" style="margin-top:16px">
    <div class="card" style="overflow:auto"><h2>Invoices</h2><table><tr><th>Date</th><th>Renter</th><th>For</th><th>Amount</th><th>Status</th><th></th></tr>${invoices.map((i) => `<tr><td>${i.d}</td><td>${esc(renter(i.rid).name)}</td><td style="max-width:260px">${esc(i.desc)}${i.signed ? `<br><small style="color:var(--ok)">Agreement signed: ${esc(i.signed)}</small>` : i.st == 'Due' ? (renter(i.rid).signed ? '<br><small style="color:var(--ok)">Agreement on file</small>' : '<br><small style="color:var(--warn)">Agreement not signed yet</small>') : ''}</td><td><b>${fmt(i.amt)}</b></td><td><span class="pill ${i.st == 'Paid' ? 'ok' : i.st == 'Void' ? 'n' : 'w'}">${i.st}${i.m ? ' · ' + esc(i.m) : ''}</span></td><td style="white-space:nowrap">${i.st == 'Due' ? `<button class="btn g sm" onclick="copyTxt('${i.url}','Pay link copied')">Copy link</button> <button class="btn g sm" onclick="resendInv(${i.id})">Resend</button> <button class="btn sm" onclick="rentPaidModal(${i.id})">Mark paid</button> <button class="link" onclick="voidInv(${i.id})">Void</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="sub">No rental invoices yet.</td></tr>'}</table>
      <button class="btn g sm" style="margin-top:12px" onclick="invModal()">+ Invoice without booking (deposit, fee, adjustment)</button></div>
    <div class="grid" style="align-content:start">
      <div class="card"><h2>Renters</h2>${renters.map((r) => { const x = rateFor(r); return `<div class="msg" style="cursor:pointer" onclick="renterModal(${r.id})"><b>${esc(r.name)}</b>${r.contact ? ` · ${esc(r.contact)}` : ''} <span class="pill" style="float:right">${fmt(x.amt)}${unitTxt(x.unit)}</span><br><small>${esc(phoneTxt(r.phone)) || '<span style="color:var(--warn)">No phone</span>'} · ${esc(r.email) || '<span style="color:var(--warn)">No email</span>'}${r.signed ? ' · Agreement on file' : ''}</small></div>`; }).join('') || '<p class="sub">No renters yet.</p>'}</div>
      <div class="card"><h2>Rates</h2><p class="sub" style="margin:0 0 8px">Click a rate to change it. Public rates show on the rental page.</p>${rates.map((x) => `<div class="msg" style="cursor:pointer" onclick="rateModal(${x.id})"><b>${esc(x.name)}</b> <span class="pill" style="float:right">${fmt(x.amt)} ${unitTxt(x.unit)}</span>${x.note ? `<br><small>${esc(x.note)}</small>` : ''}${x.pub ? '' : '<br><small>Private (not on public page)</small>'}</div>`).join('')}<button class="btn g sm" style="margin-top:10px" onclick="rateModal()">+ Rate</button></div>
      <div class="card"><h2>Upcoming rentals</h2>${up.slice(0, 12).map((x) => `<div class="msg" style="cursor:pointer" onclick="rentalModal(${x.id})"><b>${dlabel(x.date)} · ${rspan(x.start, x.min)}</b> · ${esc(renter(x.rid).name)}${x.label ? ` · ${esc(x.label)}` : ''}</div>`).join('') || '<p class="sub">None booked.</p>'}</div>
    </div></div>`;
};

function copyTxt(t, ok) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast(ok), () => prompt('Copy this link:', t)); }
function copyRentPage() { copyTxt(location.origin + '/rent.html', 'Rental page link copied'); }
const chk = (id, label, on = true) => `<label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="${id}" style="width:auto" ${on ? 'checked' : ''}> ${label}</label>`;

function rateModal(id) {
  const x = RS().rates.find((q) => q.id == id) || { name: '', amt: '', unit: 'hour', note: '', pub: true };
  modal(`<h2>${id ? 'Edit rate' : 'New rate'}</h2><label>Name</label><input id="rn" value="${esc(x.name)}" placeholder="Team training rental">
  <div class="row"><div><label>Price ($)</label><input id="ra" type="number" min="0" step="1" value="${x.amt}"></div><div><label>Charged</label><select id="ru"><option value="hour" ${x.unit == 'hour' ? 'selected' : ''}>Per hour</option><option value="flat" ${x.unit == 'flat' ? 'selected' : ''}>Flat (per booking)</option></select></div></div>
  <label>Details (shown to renters)</label><input id="rno" value="${esc(x.note)}">${chk('rp', 'Show on the public rental page', x.pub)}
  <div class="row" style="margin-top:14px">${id ? `<button class="link" onclick="saveRate(${id},true)">Remove</button>` : '<span></span>'}<span style="flex:1"></span><button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="saveRate(${id || 0})">Save</button></div>`);
}
async function saveRate(id, remove) {
  if (remove && !confirm('Remove this rate?')) return;
  const r = await act('saveRate', remove ? { id, remove: true } : { id: id || undefined, name: $('#rn').value, amt: $('#ra').value, unit: $('#ru').value, note: $('#rno').value, pub: $('#rp').checked });
  if (!r.error) { closeM(); toast('Rate saved'); }
}

function renterModal(id, pre = {}) {
  const r = { name: '', contact: '', phone: '', email: '', rate: null, camt: null, cunit: 'hour', notes: '', ...(RS().renters.find((q) => q.id == id) || {}), ...pre };
  modal(`<h2>${id ? 'Edit renter' : 'New renter'}</h2><div class="row"><div><label>Club / business / name</label><input id="en" value="${esc(r.name)}" placeholder="FC Allen"></div><div><label>Contact person</label><input id="ec" value="${esc(r.contact)}" placeholder="Gill"></div></div>
  <div class="row"><div><label>Mobile</label><input id="ep" value="${esc(phoneTxt(r.phone))}" inputmode="tel" oninput="this.value=fmtTyping(this.value)"></div><div><label>Email</label><input id="ee" type="email" value="${esc(r.email)}"></div></div>
  <label>Default rate</label><select id="er">${RS().rates.map((x) => `<option value="${x.id}" ${r.rate == x.id ? 'selected' : ''}>${esc(x.name)} · ${fmt(x.amt)} ${unitTxt(x.unit)}</option>`).join('')}</select>
  <div class="row"><div><label>Custom rate for this renter ($, optional)</label><input id="ea" type="number" min="0" value="${r.camt ?? ''}" placeholder="e.g. 25"></div><div><label>Charged</label><select id="eu"><option value="hour" ${r.cunit != 'flat' ? 'selected' : ''}>Per hour</option><option value="flat" ${r.cunit == 'flat' ? 'selected' : ''}>Flat</option></select></div></div>
  <p class="hint" style="margin-top:4px">The custom rate overrides the default rate. Leave it blank to use the default.</p>
  <label>Notes</label><textarea id="eo" rows="2">${esc(r.notes)}</textarea>
  ${r.signed ? `<div class="note">Rental agreement on file: ${esc(r.signed)}</div>` : ''}
  <div class="row" style="margin-top:14px"><button class="btn g" onclick="closeM()">Cancel</button><span style="flex:1"></span>${id ? `<button class="btn g" onclick="invModal(${id})">Invoice</button><button class="btn g" onclick="saveRenter(${id},true)">Save & book</button>` : ''}<button class="btn" onclick="saveRenter(${id || 0}${id ? '' : ',true'})">${id ? 'Save' : 'Save & book'}</button></div>`);
}
async function saveRenter(id, thenBook) {
  const a = { id: id || undefined, name: $('#en').value, contact: $('#ec').value, phone: $('#ep').value, email: $('#ee').value, rate: $('#er').value, camt: $('#ea').value, cunit: $('#eu').value, notes: $('#eo').value };
  const r = await act('saveRenter', a);
  if (!r.error) { toast('Renter saved'); if (thenBook) newRental(r.id || id); else closeM(); }
}
async function reqToRenter(qid) {
  const q = RS().reqs.find((x) => x.id == qid);
  const party = /party|birthday/i.test(q.kind || ''), ev = /event/i.test(q.kind || '');
  const rate = RS().rates.find((x) => (party ? /birthday/i : ev ? /half-day/i : /coach/i).test(x.name));
  renterModal(0, { name: q.name, phone: q.phone || '', email: q.email || '', rate: rate?.id, notes: [q.kind, q.date, q.start, q.hours && q.hours + ' hrs', q.guests && q.guests + ' guests', q.note].filter(Boolean).join(' · ') });
  await act('closeRentalRequest', { id: qid }).catch(() => {});
}
async function closeRentReq(id) { const r = await act('closeRentalRequest', { id }); if (!r.error) toast('Request dismissed'); }

const TIMES = Array.from({ length: 33 }, (_, i) => fromMin(360 + i * 30)); // 6:00 AM – 10:00 PM
function newRental(rid) {
  const rs = RS().renters; if (!rs.length) return renterModal();
  rid = rid || rs[0].id;
  modal(`<h2>New rental</h2><label>Renter</label><select id="nr" onchange="rentRate()">${rs.map((r) => `<option value="${r.id}" ${r.id == rid ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
  <label>Rate</label><select id="nrt" onchange="rentRate(true)"><option value="r">Renter's rate</option>${RS().rates.map((x) => `<option value="${x.id}">${esc(x.name)} · ${fmt(x.amt)} ${unitTxt(x.unit)}</option>`).join('')}</select>
  <div class="row"><div><label>Price ($)</label><input id="na" type="number" min="0" oninput="rentTotal()"></div><div><label>Charged</label><select id="nu" onchange="rentTotal()"><option value="hour">Per hour</option><option value="flat">Flat (per date)</option></select></div></div>
  <div class="row"><div><label>Date</label><input id="nd" type="date" value="${TD}" min="${TD}" onchange="rentTotal()"></div><div><label>Start</label><select id="ns">${TIMES.map((t) => `<option value="${t}" ${t == '17:30' ? 'selected' : ''}>${t12(t)}</option>`).join('')}</select></div><div><label>Hours</label><select id="nh" onchange="rentTotal()">${[0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12].map((h) => `<option value="${h}" ${h == 1 ? 'selected' : ''}>${h}</option>`).join('')}</select></div></div>
  <div class="row"><div><label>Repeat weekly</label><select id="nw" onchange="rentTotal()">${[1, 2, 3, 4, 5, 6, 8, 10, 12].map((w) => `<option value="${w}">${w == 1 ? 'Just this date' : w + ' weeks'}</option>`).join('')}</select></div><div><label>Label (optional)</label><input id="nl" placeholder="U7 practice, Mia's 8th birthday"></div></div>
  <label>Invoice total ($)</label><input id="nt" type="number" min="0" step="0.01"><p class="hint" id="nth" style="margin-top:4px"></p>
  <label>Invoice description (optional)</label><input id="ndesc" placeholder="Filled in automatically">
  ${chk('nc', 'Close overlapping empty training sessions (sessions with players booked are never touched)')}
  ${chk('ni', 'Create an invoice with a pay link and rental agreement')}
  ${chk('nsms', 'Text the pay link')}${chk('nem', 'Email the pay link')}
  <div class="row" style="margin-top:14px"><button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="saveRental()">Book & send</button></div>`);
  rentRate();
}
function rentRate(fromSel) {
  const sel = $('#nrt').value, r = renter(+$('#nr').value);
  const x = sel == 'r' ? rateFor(r) : RS().rates.find((q) => q.id == sel);
  $('#na').value = x.amt; $('#nu').value = x.unit;
  rentTotal();
}
function rentTotal() {
  const amt = +$('#na').value || 0, unit = $('#nu').value, h = +$('#nh').value, w = +$('#nw').value;
  const each = unit == 'flat' ? amt : amt * h, tot = Math.round(each * w * 100) / 100;
  $('#nt').value = tot;
  $('#nth').textContent = `${unit == 'flat' ? fmt(amt) + ' flat' : `${fmt(amt)}/hr × ${h} hr${h == 1 ? '' : 's'}`}${w > 1 ? ` × ${w} weeks` : ''} = ${fmt(tot)}. You can change the total (discounts, deposits).`;
}
async function saveRental() {
  const rid = +$('#nr').value, r = renter(rid), inv = $('#ni').checked, sms = $('#nsms').checked, email = $('#nem').checked;
  if (inv && (sms || email) && !r.phone && !r.email) return toast(`Add a phone or email for ${r.name} first (Rentals > Renters), or uncheck text/email and copy the link.`);
  const a = { rid, date: $('#nd').value, start: $('#ns').value, minutes: Math.round(+$('#nh').value * 60), weeks: +$('#nw').value, label: $('#nl').value.trim(), amount: +$('#nt').value, desc: $('#ndesc').value.trim(), cancelEmpty: $('#nc').checked, invoice: inv, send: sms || email, sms, email };
  const res = await act('createRental', a);
  if (res.error) return;
  const sent = res.sent ? [res.sent.sms && 'texted', res.sent.email && 'emailed'].filter(Boolean).join(' and ') : '';
  modal(`<h2>Rental booked</h2><p>${res.dates} date${res.dates == 1 ? '' : 's'} blocked on the schedule${res.closed ? `; ${res.closed} empty training session${res.closed == 1 ? '' : 's'} closed` : ''}.</p>${res.url ? `<p>${sent ? `Pay link ${sent} to ${esc(r.name)}.` : 'Invoice created (not sent).'}</p><label>Pay link (agreement + payment)</label><input value="${esc(res.url)}" readonly onclick="this.select()"><div class="row" style="margin-top:14px"><button class="btn g" onclick="closeM()">Done</button><button class="btn" onclick="copyTxt('${res.url}','Pay link copied')">Copy link</button></div>` : '<div class="row" style="margin-top:14px"><button class="btn" onclick="closeM()">Done</button></div>'}`);
}
function invModal(rid) {
  const rs = RS().renters;
  modal(`<h2>New rental invoice</h2><label>Renter</label><select id="ir">${rs.map((r) => `<option value="${r.id}" ${r.id == rid ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
  <label>What for</label><input id="id2" placeholder="Refundable damage deposit — birthday party Dec 5"><label>Amount ($)</label><input id="ia" type="number" min="1">
  ${chk('isms', 'Text the pay link')}${chk('iem', 'Email the pay link')}
  <div class="row" style="margin-top:14px"><button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="saveInv()">Create</button></div>`);
}
async function saveInv() {
  const sms = $('#isms').checked, email = $('#iem').checked;
  const r = await act('newInvoice', { rid: +$('#ir').value, desc: $('#id2').value, amount: +$('#ia').value, send: sms || email, sms, email });
  if (!r.error) { closeM(); copyTxt(r.url, 'Invoice created — pay link copied'); }
}
async function resendInv(id) { const r = await act('resendInvoice', { id }); if (!r.error) toast('Pay link sent' + (r.sent ? ` (${[r.sent.sms && 'text', r.sent.email && 'email'].filter(Boolean).join(' + ') || 'no contact info'})` : '')); }
function rentPaidModal(id) {
  const i = RS().invoices.find((x) => x.id == id);
  modal(`<h2>Mark rental paid</h2><p class="sub">${esc(renter(i.rid).name)} · ${esc(i.desc)} · <b>${fmt(i.amt)}</b></p><label>Paid with</label><select id="rpm"><option>Zelle</option><option>Venmo</option><option>Cash</option><option>Check</option><option>Card</option></select><div class="row" style="margin-top:14px"><button class="btn g" onclick="closeM()">Cancel</button><button class="btn" onclick="doRentPaid(${id})">Mark paid</button></div>`);
}
async function doRentPaid(id) { const r = await act('markRentalPaid', { id, method: $('#rpm').value }); if (!r.error) { closeM(); toast('Marked paid'); } }
function voidInv(id) { if (confirm('Void this invoice? The renter will no longer owe it. Booked times stay on the schedule.')) act('voidInvoice', { id }).then((r) => !r.error && toast('Invoice voided')); }
function rentalModal(id) {
  const x = RS().rentals.find((q) => q.id == id), r = renter(x.rid), i = RS().invoices.find((v) => v.id == x.inv);
  const series = RS().rentals.filter((q) => q.inv && q.inv == x.inv).length;
  modal(`<h2>${esc(r.name)}</h2><p class="sub">${dlabel(x.date)} · ${rspan(x.start, x.min)}${x.label ? ` · ${esc(x.label)}` : ''}</p>
  ${r.contact || r.phone ? `<div class="msg">${esc(r.contact)} ${esc(phoneTxt(r.phone))} ${esc(r.email)}</div>` : ''}
  ${i ? `<div class="msg">Invoice: ${esc(i.desc)} · <b>${fmt(i.amt)}</b> <span class="pill ${i.st == 'Paid' ? 'ok' : 'w'}">${i.st}</span>${i.signed ? `<br><small>Agreement signed: ${esc(i.signed)}</small>` : ''}</div>` : ''}
  <div class="row" style="margin-top:14px;flex-wrap:wrap;gap:8px"><button class="btn g" onclick="closeM()">Close</button><span style="flex:1"></span>${i && i.st == 'Due' ? `<button class="btn g" onclick="copyTxt('${i.url}','Pay link copied')">Copy pay link</button>` : ''}<button class="btn g" onclick="cancelRent(${id},false)">Cancel this date</button>${series > 1 ? `<button class="btn g" onclick="cancelRent(${id},true)">Cancel all upcoming in series</button>` : ''}</div>`);
}
async function cancelRent(id, all) {
  if (!confirm(all ? 'Cancel all upcoming dates in this rental series?' : 'Cancel this rental date? (Adjust or void the invoice separately if needed.)')) return;
  const r = await act('cancelRental', { id, all }); if (!r.error) { closeM(); toast('Rental cancelled — the time is open again'); }
}
