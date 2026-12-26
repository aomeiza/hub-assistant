// Monthly parent check-in. Works from the texted/emailed link (?f=&t=) with no login, or for a logged-in parent.
import { json, err, getUser } from './_lib/http.js';
import { sql } from './_lib/db.js';
import { CHECKIN, checkinOk, submitCheckin, ensureProgress, monthKey, monthName } from './_lib/progress.js';

function who(request, q) {
  const u = getUser(request);
  if (u?.role === 'parent') return u.fid;
  const f = Number(q.f);
  return f && checkinOk(f, q.t) ? f : null;
}
export async function GET(request) {
  const q = Object.fromEntries(new URL(request.url).searchParams), fid = who(request, q);
  if (!fid) return err('This check-in link is not valid. Please use the latest link from your text or email.', 403);
  try {
    await ensureProgress();
    const [f] = await sql`SELECT parent FROM families WHERE id=${fid}`;
    if (!f) return err('Family not found', 404);
    const kids = await sql`SELECT name FROM players WHERE family_id=${fid} ORDER BY name`;
    const [done] = await sql`SELECT 1 FROM checkins WHERE family_id=${fid} AND month=${monthKey()}`;
    return json({ parent: f.parent, kids: kids.map((k) => k.name), questions: CHECKIN, label: monthName(monthKey()), done: !!done });
  } catch (e) { console.error(e); return err('Something went wrong', 500); }
}
export async function POST(request) {
  const b = await request.json().catch(() => ({})), fid = who(request, b);
  if (!fid) return err('This check-in link is not valid. Please use the latest link from your text or email.', 403);
  try { return json(await submitCheckin(fid, b)); }
  catch (e) { console.error(e); return err(e.expose ? e.message : 'Something went wrong', e.status || 500); }
}
