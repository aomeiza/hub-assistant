// Private "choose your option" page: /choose/<code> (rewritten to /api/choose?c=<code>).
import { getChoice } from './_lib/choices.js';
import { payUrl, getSettings } from './_lib/billing.js';
import { money } from './_lib/catalog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const html = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

const CSS = `:root{--red:#a81414;--red2:#7e0e0e;--ink:#17171a;--mut:#6b6b73;--bg:#f6f4f1;--line:#e6e2dc;--ok:#1f7a4a}
*{box-sizing:border-box}body{margin:0;font-family:Satoshi,system-ui,sans-serif;background:var(--bg);color:var(--ink);font-size:16px;line-height:1.5}
header{background:var(--ink);color:#fff;display:flex;align-items:center;gap:12px;padding:12px 20px}header b{font-weight:900;letter-spacing:.3px}header small{display:block;color:#bbb;font-size:11px;font-weight:500}
main{max-width:640px;margin:0 auto;padding:20px 16px 48px}
.hero{background:linear-gradient(120deg,var(--ink),#3a0c0c);color:#fff;border-radius:16px;padding:24px}.hero .tag{display:inline-block;background:#ffffff1f;border-radius:999px;padding:4px 10px;font-size:12px;font-weight:700;letter-spacing:.4px;text-transform:uppercase}
.hero h1{font-size:26px;line-height:1.2;margin:12px 0 6px}.hero p{color:#e4e4e4;margin:0}
.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:18px;margin-top:14px}.card h2{font-size:18px;margin:0 0 4px}
.note{white-space:pre-line;margin:0}.sig{margin:10px 0 0;font-weight:700}
.opt .price{display:flex;align-items:baseline;gap:8px;margin:6px 0}.opt .price b{font-size:34px;font-weight:900}.opt .price span{color:var(--mut)}
.opt p{margin:0;color:var(--mut)}
.btn{display:block;width:100%;text-align:center;background:var(--red);color:#fff;border:0;padding:14px;border-radius:11px;font:inherit;font-weight:700;font-size:16px;text-decoration:none;margin-top:14px}.btn:hover{background:var(--red2)}
.alt{font-size:14px;color:var(--mut);margin-top:8px}.alt b{color:var(--ink)}.ok{color:var(--ok);font-weight:700}.small{font-size:13px;color:var(--mut)}
footer{text-align:center;font-size:13px;color:var(--mut);margin-top:24px}footer a{color:var(--red)}`;

function page(c, s) {
  const zelle = s.zelle ?? '469-288-2265 (HandsFree Soccer Academy LLC)', venmo = String(s.venmo ?? 'handsfree').replace(/^@/, '');
  const paid = c.options.find((o) => o.pay?.status === 'Paid');
  const opts = (paid ? [paid] : c.options.filter((o) => o.pay)).map((o) => `<section class="card opt"><h2>${esc(o.label)}</h2>
    <div class="price"><b>${money(o.pay.amount_cents)}</b><span>${paid ? '' : 'total'}</span></div>${o.detail ? `<p>${esc(o.detail)}</p>` : ''}
    ${o.pay.status === 'Paid' ? `<p class="ok" style="margin-top:12px">Paid — thank you! Coach Omeiza will be in touch to set up the schedule.</p>`
      : `<a class="btn" href="${esc(payUrl(o.pid))}">Choose this option — pay ${money(o.pay.amount_cents)} by card</a>
         <p class="alt">Or send <b>${money(o.pay.amount_cents)}</b> by Zelle to <b>${esc(zelle)}</b> or Venmo <b>@${esc(venmo)}</b> with “${esc(o.label)}” in the memo.</p>`}</section>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(c.title)} — HandsFree Soccer</title><meta name="robots" content="noindex"><link rel="icon" href="/favicon.png">
<meta property="og:title" content="${esc(c.title)} — HandsFree Soccer"><meta property="og:image" content="https://hub.handsfreesoccer.com/logo.png">
<link href="https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,900&display=swap" rel="stylesheet"><style>${CSS}</style></head><body>
<header><img src="/logo.png" width="40" height="40" alt="HandsFree Soccer"><div><b>HandsFree Soccer Academy</b><small>Private link · just for your family</small></div></header>
<main>
<section class="hero"><span class="tag">${paid ? 'Confirmed' : 'Choose your plan'}</span><h1>${esc(c.title)}</h1><p>HandsFree Soccer indoor facility · 3342 FM 1827 Ste 3D, McKinney</p></section>
${c.message ? `<section class="card"><p class="note">${esc(c.message)}</p><p class="sig">– Coach Omeiza</p></section>` : ''}
${opts || '<section class="card"><p>These options are no longer available. Please call or text (469) 288-2265.</p></section>'}
${paid ? '' : '<p class="small" style="text-align:center;margin-top:14px">Pick one option. Card payments are secure by Stripe. Zelle and Venmo payments are confirmed by Coach Omeiza.</p>'}
<footer>Questions? Call or text <a href="sms:+14692882265">(469) 288-2265</a><br>This link is private to your family.</footer>
</main></body></html>`;
}

export async function GET(request) {
  const code = new URL(request.url).searchParams.get('c');
  try {
    const c = await getChoice(code);
    if (!c) return html('<!doctype html><meta charset="utf-8"><title>Not found</title><p style="font-family:system-ui;padding:24px">This link isn’t valid. Please call or text (469) 288-2265.</p>', 404);
    return html(page(c, await getSettings()));
  } catch (e) { console.error('choose', e); return html('<!doctype html><meta charset="utf-8"><p style="font-family:system-ui;padding:24px">Something went wrong. Please call or text (469) 288-2265.</p>', 500); }
}
