/* ---------- Sent Log: every text and email the Hub has sent (owner) ---------- */
let SL = null, SLbusy = false, SLf = { ch: '', q: '', owner: true };
const slQS = (extra = {}) => new URLSearchParams(Object.entries({ ch: SLf.ch, q: SLf.q, owner: SLf.owner ? '' : '0', ...extra }).filter(([, v]) => v)).toString();
function loadSL(more) {
  if (SLbusy) return; SLbusy = true;
  const before = more && SL?.msgs?.length ? SL.msgs[SL.msgs.length - 1].at : '';
  fetch('/api/outbox?' + slQS({ before })).then((r) => r.json()).then((j) => {
    SLbusy = false;
    if (j.error) SL = { error: j.error };
    else SL = more ? { ...j, msgs: SL.msgs.concat(j.msgs) } : j;
    if (view == 'sent') render();
  }).catch(() => { SLbusy = false; SL = { error: 'Could not load sent messages.' }; render(); });
}
const SL_ST = { delivered: ['ok', 'Delivered'], sent: ['ok', 'Sent'], read: ['ok', 'Read'], queued: ['n', 'Sending'], accepted: ['n', 'Sending'], sending: ['n', 'Sending'], scheduled: ['n', 'Scheduled'],
  failed: ['', 'Failed'], undelivered: ['', 'Not delivered'], rejected: ['', 'Rejected'], 'not sent': ['w', 'Not sent'] };
const slSt = (m) => { const [c, n] = SL_ST[m.st] || ['n', m.st || '—']; return `<span class="pill ${c}">${n}</span>`; };
const slWhen = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: new Date(iso).getFullYear() == new Date().getFullYear() ? undefined : 'numeric', hour: 'numeric', minute: '2-digit' });
const slTo = (m) => m.who ? esc(m.who) : esc(m.ch == 'SMS' ? phoneFmt(m.to) : m.to || '—');
const slSearch = () => { clearTimeout(window._slq); window._slq = setTimeout(() => { SL = null; render(); const i = document.querySelector('#slQ'); i && (i.focus(), i.setSelectionRange(i.value.length, i.value.length)); }, 400); };

R.sent = function () {
  const head = `<h1>Sent Log</h1><p class="sub">Every text and email the Hub has sent — booking confirmations, reminders, receipts, payment notices, camp messages, progress reports, lead tips, owner alerts and the messages you send yourself. Newest first.</p>`;
  if (!LIVE) return head + '<p class="sub">The sent log is available once the Hub is connected to the live backend.</p>';
  if (SL?.error) return head + `<p class="sub">${esc(SL.error)} <button class="link" onclick="SL=null;render()">Try again</button></p>`;
  if (!SL || !SL.msgs) { loadSL(); return head + '<p class="sub">Loading…</p>'; }
  const t = SL.totals || {};
  return head + `
  <div class="pg-status">
    <div><b>${t.n || 0}</b><small>Total sent</small></div>
    <div><b>${t.week || 0}</b><small>In the last 7 days</small></div>
    <div><b>${t.sms || 0} · ${t.email || 0}</b><small>Texts · emails</small></div>
    <div class="${t.failed ? 'w' : 'ok'}"><b>${t.failed || 0}</b><small>Failed or not delivered</small></div>
  </div>
  <div style="display:flex;margin:0 0 12px;flex-wrap:wrap;gap:10px 14px;align-items:center">
    <div class="pg-tabs" style="margin:0;flex-wrap:nowrap">${[['', 'All'], ['SMS', 'Texts'], ['Email', 'Emails']].map(([k, n]) => `<button class="${SLf.ch == k ? 'on' : ''}" onclick="SLf.ch='${k}';SL=null;render()">${n}</button>`).join('')}</div>
    <label style="display:flex;align-items:center;gap:6px;margin:0;font-size:14px;flex:0 0 auto"><input type="checkbox" style="width:auto;margin:0" ${SLf.owner ? 'checked' : ''} onchange="SLf.owner=this.checked;SL=null;render()"> Include alerts sent to me</label>
    <input id="slQ" style="flex:1 1 220px;max-width:300px;margin:0 0 0 auto" placeholder="Search name, number or words" value="${esc(SLf.q)}" oninput="SLf.q=this.value;slSearch()">
  </div>
  <div class="card" style="overflow:auto"><table class="ft"><tr><th>Sent</th><th>To</th><th>Type</th><th>Message</th><th>Status</th></tr>
  ${SL.msgs.map((m, i) => `<tr style="cursor:pointer" onclick="slOpen(${i})">
    <td style="white-space:nowrap">${slWhen(m.at)}</td>
    <td><b>${slTo(m)}</b><br><small style="color:var(--mut)">${m.ch == 'SMS' ? 'Text' : 'Email'}${m.who ? ' · ' + esc(m.ch == 'SMS' ? phoneFmt(m.to) : m.to) : ''}</small></td>
    <td><span class="tag" style="background:#f1f1f1;color:#444;margin:0">${esc(m.kind)}</span></td>
    <td style="max-width:420px">${m.subj ? `<b>${esc(m.subj)}</b><br>` : ''}<span style="color:var(--mut)">${esc((m.body || '').slice(0, 140))}${(m.body || '').length > 140 ? '…' : ''}</span></td>
    <td>${slSt(m)}${m.err ? `<br><small style="color:var(--mut)">${esc(m.err.slice(0, 60))}</small>` : ''}</td></tr>`).join('') || `<tr><td colspan=5 style="color:var(--mut)">${SLf.q || SLf.ch || !SLf.owner ? 'No messages match.' : 'Nothing sent yet.'}</td></tr>`}
  </table>${SL.more ? `<div style="text-align:center;margin-top:12px"><button class="btn g sm" onclick="this.disabled=true;this.textContent='Loading…';loadSL(true)">Load older messages</button></div>` : ''}</div>
  <p class="sub" style="margin-top:10px;font-size:12.5px">Texts sent before this log was added were brought in from Twilio. Emails are logged from today forward. Login codes are hidden. <button class="link" style="color:var(--red)" onclick="slImport()">Refresh from Twilio</button></p>`;
};
function slOpen(i) {
  const m = SL.msgs[i];
  modal(`<h2 style="margin-top:0">${m.ch == 'SMS' ? 'Text' : 'Email'} to ${slTo(m)}</h2>
    <p class="sub" style="margin:0 0 10px">${slWhen(m.at)} · ${esc(m.ch == 'SMS' ? phoneFmt(m.to) : m.to)} · ${slSt(m)} <span class="tag" style="background:#f1f1f1;color:#444;margin:0">${esc(m.kind)}</span></p>
    ${m.err ? `<div class="note" style="margin:0 0 10px">${esc(m.err)}</div>` : ''}
    ${m.subj ? `<p style="margin:0 0 6px"><b>Subject:</b> ${esc(m.subj)}</p>` : ''}
    <div class="msg" style="white-space:pre-wrap;word-break:break-word">${esc(m.body || '')}</div>
    <div class="row" style="margin-top:14px;gap:8px">${m.fid ? `<button class="btn" onclick="closeM();dm(${m.fid})">Message ${esc(m.who)}</button>` : ''}<button class="btn g" onclick="closeM()">Close</button></div>`);
}
async function slImport() {
  toast('Checking Twilio…');
  try { const r = await post('/api/outbox', { op: 'importTwilio' }); toast(r.imported ? `Added ${r.imported} older text${r.imported == 1 ? '' : 's'}` : 'Already up to date'); SL = null; render(); }
  catch (e) { toast(e.message); }
}
