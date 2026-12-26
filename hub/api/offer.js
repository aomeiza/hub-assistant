// Private special-offer page: /offer/<code> (rewritten to /api/offer?i=<code>). POST {i} = accept the offer.
import { json, err } from './_lib/http.js';
import { getOffer, offerView, acceptOffer } from './_lib/offers.js';
import { money } from './_lib/catalog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const html = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

const CSS = `:root{--red:#a81414;--red2:#7e0e0e;--ink:#17171a;--mut:#6b6b73;--bg:#f6f4f1;--line:#e6e2dc;--ok:#1f7a4a}
*{box-sizing:border-box}body{margin:0;font-family:Satoshi,system-ui,sans-serif;background:var(--bg);color:var(--ink);font-size:16px;line-height:1.5}
header{background:var(--ink);color:#fff;display:flex;align-items:center;gap:12px;padding:12px 20px}header b{font-weight:900;letter-spacing:.3px}header small{display:block;color:#bbb;font-size:11px;font-weight:500}
main{max-width:640px;margin:0 auto;padding:20px 16px 48px}
.hero{background:linear-gradient(120deg,var(--ink),#3a0c0c);color:#fff;border-radius:16px;padding:24px}.hero .tag{display:inline-block;background:#ffffff1f;border-radius:999px;padding:4px 10px;font-size:12px;font-weight:700;letter-spacing:.4px;text-transform:uppercase}
.hero h1{font-size:26px;line-height:1.2;margin:12px 0 6px}.hero p{color:#e4e4e4;margin:0}
.price{display:flex;align-items:baseline;gap:8px;margin-top:16px}.price b{font-size:40px;font-weight:900}.price span{color:#ddd}
.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:18px;margin-top:14px}.card h2{font-size:17px;margin:0 0 10px}
.note{white-space:pre-line}.sig{margin-top:10px;font-weight:700}
.facts{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;font-size:15px}.facts dt{color:var(--mut)}.facts dd{margin:0;font-weight:500}
.mo{border-top:1px solid var(--line);padding-top:14px;margin-top:14px}.mo:first-of-type{border:0;padding-top:0;margin-top:0}
.mo h3{display:flex;justify-content:space-between;align-items:center;font-size:16px;margin:0 0 8px}
.dates{display:flex;flex-wrap:wrap;gap:6px}.dates span{border:1px solid var(--line);border-radius:999px;padding:4px 10px;font-size:13px}.dates span.past{opacity:.45;text-decoration:line-through}.dates span.bk{border-color:#bfe0cc;background:#eef7f1;color:var(--ok)}
.pill{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;background:#fbf1de;color:#8a5a12}.pill.ok{background:#e5f3ea;color:var(--ok)}
.btn{display:block;width:100%;text-align:center;background:var(--red);color:#fff;border:0;padding:14px;border-radius:11px;font:inherit;font-weight:700;font-size:16px;cursor:pointer;text-decoration:none;margin-top:12px}.btn:hover{background:var(--red2)}.btn:disabled{opacity:.5}
.btn.g{background:#fff;color:var(--ink);border:1px solid var(--line)}
.alt{font-size:14px;color:var(--mut);margin-top:8px}.alt b{color:var(--ink)}
.small{font-size:13px;color:var(--mut)}.ok{color:var(--ok);font-weight:700}
.err{color:var(--red);font-weight:700;margin-top:8px}
footer{text-align:center;font-size:13px;color:var(--mut);margin-top:24px}footer a{color:var(--red)}`;

function page(v) {
  const mos = v.months.map((m) => {
    const n = m.dates.filter((d) => !d.past).length;
    const pay = !v.accepted ? '' : !m.pay ? '<p class="small">This month has passed.</p>'
      : m.pay.status === 'Paid' ? `<p class="ok">Paid${m.pay.method ? ' by ' + esc(m.pay.method) : ''} — thank you</p>`
      : `<a class="btn" href="${esc(m.pay.url)}">Pay ${esc(m.label.split(' ')[0])} ${money(v.price)} by card</a>
         <p class="alt">Or send <b>${money(v.price)}</b> by Zelle to <b>${esc(v.zelle)}</b> or Venmo <b>@${esc(v.venmo)}</b> with “${esc(v.kids)} ${esc(m.label.split(' ')[0])}” in the memo.</p>`;
    const st = !v.accepted ? '' : m.pay?.status === 'Paid' ? '<span class="pill ok">Paid</span>' : m.pay ? `<span class="pill">${money(v.price)} due</span>` : '';
    return `<div class="mo"><h3>${esc(m.label)} ${st}</h3>
      <div class="dates">${m.dates.map((d) => `<span class="${d.past ? 'past' : v.accepted && d.booked ? 'bk' : ''}">${esc(d.d)}</span>`).join('') || '<span>No sessions</span>'}</div>
      <p class="small">${n} session${n === 1 ? '' : 's'} · ${money(v.price)} for the month${v.nKids > 1 ? ' (both players)' : ''}</p>${pay}</div>`;
  }).join('');
  const total = v.months.reduce((a, m) => a + m.dates.filter((d) => !d.past).length, 0), all = v.months.reduce((a, m) => a + m.dates.length, 0);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(v.title)} — HandsFree Soccer</title><meta name="robots" content="noindex"><link rel="icon" href="/favicon.png">
<meta property="og:title" content="${esc(v.title)} — HandsFree Soccer"><meta property="og:description" content="${esc(v.kids)} · ${esc(v.slot)} · ${money(v.price)}/month"><meta property="og:image" content="https://hub.handsfreesoccer.com/logo.png">
<link href="https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,900&display=swap" rel="stylesheet"><style>${CSS}</style></head><body>
<header><img src="/logo.png" width="40" height="40" alt="HandsFree Soccer"><div><b>HandsFree Soccer Academy</b><small>Special offer · just for your family</small></div></header>
<main>
<section class="hero"><span class="tag">Special offer</span><h1>${esc(v.title)}</h1><p>${esc(v.slot)} · ${v.months.map((m) => esc(m.label.split(' ')[0])).join(' & ')}</p>
<div class="price"><b>${money(v.price)}</b><span>per month${v.nKids > 1 ? ' · both players' : ''}</span></div></section>
${v.message ? `<section class="card"><p class="note">${esc(v.message)}</p><p class="sig">– Coach Omeiza</p></section>` : ''}
<section class="card"><h2>What’s included</h2><dl class="facts">
<dt>${v.nKids > 1 ? 'Players' : 'Player'}</dt><dd>${esc(v.kids)}</dd>${v.planLabel ? `<dt>Plan</dt><dd>${esc(v.planLabel)}</dd>` : ''}<dt>When</dt><dd>${esc(v.slot)} (1 hour)</dd><dt>Months</dt><dd>${v.months.map((m) => esc(m.label)).join(' & ')}</dd>
<dt>Training</dt><dd>Small-group sessions (up to 5 players)</dd><dt>Where</dt><dd>HandsFree Soccer indoor facility, 3342 FM 1827 Ste 3D, McKinney</dd>
<dt>Sessions</dt><dd>${v.perMonth ? `${v.perMonth} a month · ${all} total` : `${all} total`}</dd><dt>Price</dt><dd>${money(v.price)} a month${v.nKids > 1 ? ' for both players' : ''}</dd></dl></section>
${v.accepted ? `<section class="card" style="border-color:#bfe0cc;background:#f3faf5"><p class="ok" style="margin:0">You’re all set — ${esc(v.kids)} ${v.nKids > 1 ? 'are' : 'is'} booked.</p><p class="small" style="margin:4px 0 0">A confirmation was sent by text and email. Pay each month below.</p></section>` : ''}
<section class="card"><h2>${v.accepted ? 'Your sessions & payments' : 'Session dates'}</h2>${mos}
${v.perMonth ? `<p class="small" style="margin-top:14px">Each month is ${v.perMonth} sessions (${all} total).${v.next ? ` Session ${all + 1} (${esc(v.next)}) starts a new month.` : ''}</p>` : ''}
${v.accepted ? `<p class="small" style="margin-top:14px">Green dates are booked${v.nKids > 1 ? ' for both players' : ''}. You’ll get a reminder the day before each session.</p>`
  : `<button class="btn" id="go">Accept offer &amp; reserve ${total ? total + ' ' : ''}sessions</button><p class="small" style="margin-top:8px">Reserves both players in every session listed. You’ll pay each month by card, Zelle or Venmo on the next screen.</p><p class="err" id="e"></p>`}
</section>
<footer>Questions? Call or text <a href="sms:+14692882265">(469) 288-2265</a><br>This link is private to your family.</footer>
</main>
${v.accepted ? '' : `<script>document.getElementById('go').onclick=async function(){this.disabled=true;this.textContent='Reserving…';
try{const r=await fetch('/api/offer',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({i:${JSON.stringify(v.code)}})});const j=await r.json();if(!r.ok)throw new Error(j.error||'Something went wrong');location.reload();}
catch(e){document.getElementById('e').textContent=e.message+' — call or text (469) 288-2265.';this.disabled=false;this.textContent='Accept offer & reserve sessions';}};</script>`}
</body></html>`;
}

const head = (v, desc) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(v.title)} — HandsFree Soccer</title><meta name="robots" content="noindex"><link rel="icon" href="/favicon.png">
<meta property="og:title" content="${esc(v.title)} — HandsFree Soccer"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="https://hub.handsfreesoccer.com/logo.png">
<link href="https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,900&display=swap" rel="stylesheet"><style>${CSS}${CSS2}</style></head><body>
<header><img src="/logo.png" width="40" height="40" alt="HandsFree Soccer"><div><b>HandsFree Soccer Academy</b><small>Special offer · just for your family</small></div></header>`;
const CSS2 = `.plans{display:grid;grid-template-columns:1fr 1fr;gap:10px}.plan{border:2px solid var(--line);border-radius:12px;padding:14px;cursor:pointer;background:#fff;text-align:left;font:inherit;color:var(--ink)}
.plan b{display:block;font-size:26px;font-weight:900}.plan span{font-size:14px;color:var(--mut)}.plan.on{border-color:var(--red);background:#fbf3f3}
.pick{border-top:1px solid var(--line);padding-top:12px;margin-top:12px}.pick:first-of-type{border:0;padding-top:0;margin-top:0}.pick h3{font-size:15px;margin:0 0 8px}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chip{border:1px solid var(--line);background:#fff;border-radius:999px;padding:8px 14px;font:inherit;font-size:14px;cursor:pointer;color:var(--ink)}
.chip.on{background:var(--ink);color:#fff;border-color:var(--ink)}.chip:disabled{opacity:.35;cursor:not-allowed}
.lbl{font-size:13px;color:var(--mut);margin:12px 0 6px}`;
const PLURAL = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function choosePage(v) {
  const plans = v.plans.map((p) => `<button class="plan" data-n="${p.n}"><span>${esc(p.label)}</span><b>${money(p.price)}</b><span>per month · ${p.per} sessions</span></button>`).join('');
  return `${head(v, v.plans.map((p) => `${p.label} ${money(p.price)}/month`).join(' · '))}
<main>
<section class="hero"><span class="tag">Special offer</span><h1>${esc(v.title)}</h1><p>${esc(v.monthsList.map((m) => m.label.split(' ')[0]).join(' & '))} · small-group training</p>
<div class="price"><b>${money(v.plans[0].price)}</b><span>a month · ${esc(v.plans[0].label.toLowerCase())}</span></div></section>
${v.message ? `<section class="card"><p class="note">${esc(v.message)}</p><p class="sig">– Coach Omeiza</p></section>` : ''}
<section class="card"><h2>1. ${v.plans.length > 1 ? 'Choose your plan' : 'Your plan'}</h2><div class="plans">${plans}</div></section>
<section class="card" id="s2" style="display:none"><h2 id="s2h">2. Pick your day and time</h2><div id="picks"></div></section>
<section class="card" id="s3" style="display:none"><h2>3. Your sessions</h2><div id="dates"></div>
<button class="btn" id="go">Accept offer</button><p class="small" style="margin-top:8px">Reserves ${esc(v.kids)} in every session listed. You’ll pay each month by card, Zelle or Venmo on the next screen.</p><p class="err" id="e"></p></section>
<section class="card"><h2>Details</h2><dl class="facts"><dt>Player</dt><dd>${esc(v.kids)}</dd><dt>Training</dt><dd>Small-group sessions (up to 5 players), 1 hour</dd>
<dt>Months</dt><dd>${v.monthsList.map((m) => esc(m.label)).join(' & ')}</dd><dt>Where</dt><dd>HandsFree Soccer indoor facility, 3342 FM 1827 Ste 3D, McKinney</dd></dl></section>
<footer>Questions? Call or text <a href="sms:+14692882265">(469) 288-2265</a><br>This link is private to your family.</footer>
</main>
<script>
const V=${JSON.stringify({ code: v.code, plans: v.plans, weekly: v.weekly, cand: v.cand, months: v.monthsList }).replace(/</g, '\\u003c')};
let plan=null, picks=[];
const $=(id)=>document.getElementById(id), money=(c)=>'$'+(c/100).toFixed(0);
document.querySelectorAll('.plan').forEach((b)=>b.onclick=()=>{plan=V.plans.find((p)=>p.n==b.dataset.n);document.querySelectorAll('.plan').forEach((x)=>x.classList.toggle('on',x===b));picks=picks.slice(0,plan.n);draw();});
if(V.plans.length===1){document.querySelector('.plan').click();document.querySelector('.plans').style.gridTemplateColumns='1fr';}
function opens(wd,t){return (V.cand[wd+'-'+t]||[]).filter((c)=>c.st==='ok'||c.st==='new').length}
function draw(){
  $('s2').style.display=plan?'':'none';
  if(!plan) return;
  $('s2h').textContent=plan.n===1?'2. Pick your day and time':'2. Pick 2 days and a time for each';
  let h='';
  for(let i=0;i<plan.n;i++){
    const p=picks[i]||{}, used=picks.filter((x,j)=>j!==i).map((x)=>x.wd);
    h+='<div class="pick"><h3>'+(plan.n>1?(i?'Second day':'First day'):'Day')+'</h3><div class="chips">'+V.weekly.map((w)=>'<button class="chip'+(p.wd===w.wd?' on':'')+'" data-i="'+i+'" data-wd="'+w.wd+'"'+(used.includes(w.wd)?' disabled':'')+'>'+w.day+'</button>').join('')+'</div>';
    if(p.wd!=null){const w=V.weekly.find((x)=>x.wd===p.wd);h+='<p class="lbl">Time</p><div class="chips">'+w.times.map((t)=>'<button class="chip'+(p.time===t.t?' on':'')+'" data-i="'+i+'" data-t="'+t.t+'"'+(opens(w.wd,t.t)?'':' disabled')+'>'+t.l+'</button>').join('')+'</div>';}
    h+='</div>';
  }
  $('picks').innerHTML=h;
  $('picks').querySelectorAll('.chip').forEach((c)=>c.onclick=()=>{const i=+c.dataset.i;if(c.dataset.wd!=null){picks[i]={wd:+c.dataset.wd};const w=V.weekly.find((x)=>x.wd===+c.dataset.wd);if(w.times.length===1&&opens(w.wd,w.times[0].t))picks[i].time=w.times[0].t;}else picks[i].time=c.dataset.t;draw();});
  const done=picks.length===plan.n&&picks.every((p)=>p&&p.time);
  $('s3').style.display=done?'':'none'; if(!done) return;
  const all=picks.flatMap((p)=>V.cand[p.wd+'-'+p.time].map((c)=>({...c,t:p.time}))).filter((c)=>c.st==='ok'||c.st==='new').sort((a,b)=>a.d.localeCompare(b.d)||a.t.localeCompare(b.t));
  let out='',tot=0,next=null;
  for(const m of V.months){const ms=all.filter((c)=>c.d.startsWith(m.m)),inc=ms.slice(0,plan.per);if(ms.length>plan.per&&!next)next=ms[plan.per];tot+=inc.length;
    out+='<div class="mo"><h3>'+m.label+' <span class="pill">'+money(plan.price)+'</span></h3><div class="dates">'+(inc.map((c)=>'<span>'+c.l+(plan.n>1?' · '+(+c.t.slice(0,2)-12)+' PM':'')+'</span>').join('')||'<span>No sessions left</span>')+'</div><p class="small">'+inc.length+' session'+(inc.length===1?'':'s')+' · '+money(plan.price)+' for the month</p></div>';}
  if(next) out+='<p class="small" style="margin-top:12px">Each month is '+plan.per+' sessions. '+next.l+' starts a new month.</p>';
  $('dates').innerHTML=out; $('go').textContent='Accept offer & reserve '+tot+' sessions';
}
$('go').onclick=async function(){this.disabled=true;const t=this.textContent;this.textContent='Reserving…';
try{const r=await fetch('/api/offer',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({i:V.code,plan:plan.n,slots:picks})});const j=await r.json();if(!r.ok)throw new Error(j.error||'Something went wrong');location.reload();}
catch(e){$('e').textContent=e.message+' — call or text (469) 288-2265.';this.disabled=false;this.textContent=t;}};
</script></body></html>`;
}
function summaryPage(v) {
  const days = v.days.map((d) => `<div class="mo"><h3>${esc(d.l)}</h3>${d.slots.map((sl) => `<p style="margin:2px 0"><b>${esc(sl.t)}</b> · ${esc(sl.kids.join(' & '))}</p>`).join('')}</div>`).join('') || '<p class="small">No upcoming sessions yet.</p>';
  const p = v.pay;
  const pay = !p ? '' : `<section class="card"><h2>Payment</h2><p style="margin:0 0 4px"><b>${money(p.amount)}</b> · ${esc(p.item)}</p>
${p.status === 'Paid' ? `<p class="ok">Paid${p.method ? ' by ' + esc(p.method) : ''} — thank you</p>` : `<a class="btn" href="${esc(p.url)}">Pay ${money(p.amount)} by card</a>
<p class="alt">Or send <b>${money(p.amount)}</b> by Zelle to <b>${esc(v.zelle)}</b> or Venmo <b>@${esc(v.venmo)}</b>.</p>`}
${v.perBlock ? `<p class="small" style="margin-top:10px">Each payment covers ${v.perBlock} sessions. The next request only comes after the last of these ${v.perBlock} sessions.</p>` : ''}</section>`;
  return `${head(v, v.kids + ' · your schedule').replace('Special offer · just for your family', 'Your schedule · just for your family')}
<main>
<section class="hero"><span class="tag">Your schedule</span><h1>${esc(v.title)}</h1><p>${esc(v.kids)} · small-group training</p></section>
${v.message ? `<section class="card"><p class="note">${esc(v.message)}</p><p class="sig">– Coach Omeiza</p></section>` : ''}
<section class="card"><h2>Upcoming sessions</h2>${days}<p class="small" style="margin-top:14px">You'll get a reminder the day before each session. Each session is 1 hour at the HandsFree Soccer indoor facility, 3342 FM 1827 Ste 3D, McKinney.</p></section>
${pay}
<footer>Questions? Call or text <a href="sms:+14692882265">(469) 288-2265</a><br>This link is private to your family.</footer>
</main></body></html>`;
}
const gone = () => html(`<!doctype html><meta name=viewport content="width=device-width"><body style="font-family:system-ui,sans-serif;padding:40px;text-align:center"><img src="/logo.png" width=90><p>This offer link is no longer available.<br>Call or text (469) 288-2265.</p><a href="/">Go to HandsFree Soccer</a>`, 404);

export async function GET(request) {
  try {
    const q = new URL(request.url).searchParams;
    const o = await getOffer(q.get('i')); if (!o) return gone();
    const v = await offerView(o);
    return q.get('json') ? json(v) : html(v.summary ? summaryPage(v) : v.choose ? choosePage(v) : page(v));
  } catch (e) { console.error(e); return html('Something went wrong. Call or text (469) 288-2265.', 500); }
}
export async function POST(request) {
  try {
    const b = await request.json().catch(() => ({}));
    const o = await getOffer(b.i); if (!o) return err('This offer is no longer available', 404);
    const r = await acceptOffer(o, b);
    return json({ ok: true, ...r });
  } catch (e) { console.error(e); return err(e.expose ? e.message : 'Something went wrong', e.status || 500); }
}
