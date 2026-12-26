// Email confirm links: /api/confirm?b=BOOKING&a=yes|no&t=TOKEN -> simple page.
import { sql } from './_lib/db.js';
import { migrate } from './_lib/migrate.js';
import { checkConfirm, answer } from './_lib/confirm.js';
const page = (title, msg) => new Response(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font-family:system-ui,sans-serif;background:#f6f4f1;margin:0;padding:40px 18px"><div style="max-width:520px;margin:auto;background:#fff;border:1px solid #e6e2dc;border-radius:14px;padding:24px"><img src="/logo.png" alt="HandsFree Soccer Academy" style="height:56px"><h1 style="font-size:22px">${title}</h1><p style="font-size:16px;line-height:1.5">${msg}</p><a href="/" style="display:inline-block;background:#a81414;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:700">Open the Training Hub</a></div></body>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function GET(request) {
  await migrate();
  const q = new URL(request.url).searchParams, bid = Number(q.get('b')), ans = q.get('a') === 'no' ? 'no' : 'yes';
  if (!bid || !checkConfirm(bid, q.get('t'))) return page('Link not valid', 'Please reply to our text or call (469) 288-2265.');
  const [r] = await sql`SELECT b.id, b.confirm, b.family_id, p.name AS kid, s.time, s.loc, to_char(s.date,'YYYY-MM-DD') AS d, ((s.date + s.time::time) AT TIME ZONE 'America/Chicago') < now() AS past
    FROM bookings b JOIN players p ON p.id=b.player_id JOIN sessions s ON s.id=b.session_id WHERE b.id=${bid} AND NOT s.cancelled`;
  if (!r) return page('Session not found', 'This session may have been changed or cancelled. Please call or text (469) 288-2265.');
  if (r.past) return page('This session already started', 'Please call or text (469) 288-2265.');
  const [f] = await sql`SELECT * FROM families WHERE id=${r.family_id}`;
  if (r.confirm === ans) return page(ans === 'yes' ? 'Already confirmed' : 'Already noted', ans === 'yes' ? `${esc(r.kid)} is confirmed. See you there.` : 'Coach Omeiza already knows. Thanks.');
  const msg = await answer(f, [r], ans);
  return page(ans === 'yes' ? "You're confirmed" : 'Thanks for letting us know', esc(msg));
}
