// Leads + automatic follow-ups.
// GET (owner) -> Leads tab data.  GET ?u=ID&t=MAC -> email unsubscribe (public).
// POST {op:'signup', ...} -> public tips sign-up (tips.html).  POST {op, ...} (owner) -> lead actions.
import { json, err, getUser } from './_lib/http.js';
import { migrate } from './_lib/migrate.js';
import { leadsState, LEADS_ADMIN, publicSignup, unsubscribe, famUnsubscribe } from './_lib/leads.js';

const page = (msg) => new Response(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>HandsFree Soccer</title><body style="font-family:Arial,sans-serif;max-width:480px;margin:60px auto;padding:0 20px;text-align:center;color:#17171a"><img src="/logo.png" width="80" alt="HandsFree Soccer"><h2>${msg}</h2><p><a href="/" style="color:#c8102e">HandsFree Soccer Training Hub</a></p></body>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  try {
    if (q.get('fu')) return page((await famUnsubscribe(q.get('fu'), q.get('t'))) ? "You're unsubscribed from the HandsFree Soccer weekly tips emails. You'll still get your session reminders and payment notices." : 'That unsubscribe link is not valid.');
    if (q.get('u')) return page((await unsubscribe(q.get('u'), q.get('t'))) ? "You're unsubscribed from HandsFree Soccer tips emails." : 'That unsubscribe link is not valid.');
    const u = getUser(request);
    if (u?.role !== 'admin') return err('Owner only', 403);
    await migrate();
    return json(await leadsState());
  } catch (e) { console.error(e); return err('Something went wrong', 500); }
}
export async function POST(request) {
  const b = await request.json().catch(() => ({}));
  try {
    await migrate();
    if (b.op === 'signup') { if (b.website) return json({ ok: true }); await publicSignup(b); return json({ ok: true }); }
    const u = getUser(request);
    if (u?.role !== 'admin') return err('Owner only', 403);
    const fn = LEADS_ADMIN[b.op];
    if (!fn) return err('Unknown action');
    return json((await fn(b)) || { ok: true });
  } catch (e) { console.error(e); return err(e.expose ? e.message : 'Something went wrong', e.status || 500); }
}
