/* ---------- Owner: Player & Parent Questionnaire responses ---------- */
let SV = null;
function loadSurveys() { fetch('/api/questionnaire?list=1').then((r) => r.json()).then((j) => { SV = j; if (view == 'surv' || view == 'parents') render(); }).catch(() => toast('Could not load questionnaires')); }
const svLine = (a, k) => (a?.[k] || []).map(esc).join(', ') || '—';
R.surv = function () {
  if (!SV) { loadSurveys(); return '<h1>Questionnaires</h1><p class="sub">Loading…</p>'; }
  const L = SV.list || [], url = location.origin + '/questionnaire.html';
  return `<div class="toolbar"><div><h1>Questionnaires</h1><p class="sub" style="margin:0">Answers from the Player & Parent Questionnaire. You get a text and email for each new one.</p></div><span style="flex:1"></span><button class="btn g" onclick="copyTxt('${url}','Questionnaire link copied')">Copy questionnaire link</button><a class="btn g" href="/questionnaire.html" target="_blank">Open form</a><button class="btn g" onclick="SV=null;render()">Refresh</button></div>
  ${L.length ? `<div class="grid g2" style="margin-top:12px">${L.map((x) => `<div class="card"><div style="display:flex;justify-content:space-between;gap:10px"><div><h2 style="margin:0">${esc(x.player)}, ${x.age}</h2><small class="sub">${esc(x.parent)} · ${esc(phoneTxt(x.phone)) || ''}${x.phone && x.email ? ' · ' : ''}${esc(x.email || '')}</small></div><small class="sub" style="white-space:nowrap">${x.d}</small></div>
    <table style="margin-top:10px"><tr><td><b>Level</b></td><td>${svLine(x.a, 'level')}</td></tr><tr><td><b>Goal</b></td><td>${svLine(x.a, 'goal')}</td></tr><tr><td><b>Skills</b></td><td>${svLine(x.a, 'skills')}</td></tr><tr><td><b>Success (3 mo.)</b></td><td>${[svLine(x.a, 'success'), x.other ? esc(x.other) : ''].filter((v) => v && v != '—').join(', ') || '—'}</td></tr><tr><td><b>Format</b></td><td>${svLine(x.a, 'format')} · ${svLine(x.a, 'freq')}</td></tr><tr><td><b>Budget</b></td><td>${svLine(x.a, 'budget')}</td></tr></table>
    <div style="margin-top:10px;text-align:right"><button class="link" onclick="delSurvey(${x.id})">Delete</button></div></div>`).join('')}</div>`
    : `<div class="card" style="margin-top:12px"><p class="sub" style="margin:0">No responses yet. Share the questionnaire link with families: <a href="/questionnaire.html" target="_blank">${esc(url)}</a></p></div>`}`;
};
function delSurvey(id) { if (!confirm('Delete this questionnaire response?')) return; fetch('/api/questionnaire', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'delete', id }) }).then(() => { SV = null; render(); }); }

/* ---------- First booking: questionnaire step (shown when the server says it's needed) ---------- */
let SVQ = null;
const famPrefill = (k) => { const f = fam(S.me) || {}; return { parent: f.parent, phone: f.phone, email: f.email, kid: k?.n, age: k?.a }; };
async function surveyGate(g, next, nextLabel = 'Submit and book') {
  if (!SVQ) { try { SVQ = (await (await fetch('/api/questionnaire')).json()).questions; } catch { return toast('Could not load the questionnaire. Please try again.'); } }
  const hint = (max, n) => (max == 1 ? 'Check one' : max >= n ? 'Check all that apply' : `Check up to ${max}`);
  modal(`<h2>Quick player questionnaire</h2><p class="sub">First time with us? Help ${COACH} plan the right training. It takes about 2 minutes, and you only do it once.</p>
  <div class="row"><div><label for="qn">Player name</label><input id="qn" value="${esc(g.kid)}"></div><div style="max-width:110px"><label for="qa">Age</label><input id="qa" type="number" min="3" max="18" inputmode="numeric" value="${esc(g.age)}"></div></div>
  ${SVQ.map(([k, q, opts, max, other], i) => `<div class="svq"><b>${i + 1}. ${esc(q)}</b><small>${hint(max, opts.length)}</small>
    <div class="sv-opts" data-k="${k}" data-max="${max}">${opts.map((o) => `<label class="sv-opt"><input type="checkbox" value="${esc(o)}" onchange="svTick(this)"><span>${esc(o)}</span></label>`).join('')}</div>
    ${other ? '<input id="qo" maxlength="500" placeholder="Something else (optional)" style="margin-top:8px">' : ''}</div>`).join('')}
  <button class="btn" id="qbtn" style="width:100%;margin-top:16px">${esc(nextLabel)}</button>
  <button class="btn g" style="width:100%;margin-top:8px" onclick="closeM()">Cancel</button>`);
  $('#qbtn').onclick = async () => {
    const answers = {}; document.querySelectorAll('.sv-opts').forEach((d) => (answers[d.dataset.k] = [...d.querySelectorAll('input:checked')].map((x) => x.value)));
    const btn = $('#qbtn'); btn.disabled = true;
    try {
      await post('/api/questionnaire', { player: $('#qn').value, age: $('#qa').value, parent: g.parent, phone: g.phone, email: g.email, answers, other: $('#qo')?.value || '' });
      btn.textContent = 'Saved — continuing…'; await next();
    } catch (e) { toast(e.message); btn.disabled = false; }
  };
}
function svTick(el) {
  const d = el.closest('.sv-opts'), max = +d.dataset.max, all = [...d.querySelectorAll('input')];
  if (max == 1 && el.checked) all.forEach((x) => x !== el && (x.checked = false));
  if (max > 1 && max < all.length) { const n = all.filter((x) => x.checked).length; all.forEach((x) => (x.disabled = !x.checked && n >= max)); }
}
