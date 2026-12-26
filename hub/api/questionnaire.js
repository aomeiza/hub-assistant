// GET               -> questions (+ prefill for a logged-in parent)
// GET ?list=1       -> all responses (owner only)
// POST {player, age, parent, phone, email, answers, other} -> save + alert owner
// POST {op:'delete', id} (owner only)
import { json, err, getUser } from './_lib/http.js';
import { sql } from './_lib/db.js';
import { QUESTIONS, submitSurvey, listSurveys, deleteSurvey } from './_lib/survey.js';

export async function GET(request) {
  const u = getUser(request), q = new URL(request.url).searchParams;
  try {
    if (q.get('list')) return u?.role === 'admin' ? json({ list: await listSurveys(), questions: QUESTIONS }) : err('Owner only', 403);
    let me = null;
    if (u?.fid) {
      const [f] = await sql`SELECT parent, phone, email FROM families WHERE id=${u.fid}`;
      const kids = await sql`SELECT name, age FROM players WHERE family_id=${u.fid} ORDER BY name`;
      if (f) me = { parent: f.parent, phone: f.phone || '', email: f.email || '', kids: kids.map((k) => ({ name: k.name, age: k.age })) };
    }
    return json({ questions: QUESTIONS, me });
  } catch (e) { console.error(e); return err('Something went wrong', 500); }
}

export async function POST(request) {
  const u = getUser(request), b = await request.json().catch(() => ({}));
  try {
    if (b.op === 'delete') return u?.role === 'admin' ? json(await deleteSurvey(b.id)) : err('Owner only', 403);
    return json(await submitSurvey(b, u?.fid ?? null));
  } catch (e) { console.error(e); return err(e.expose ? e.message : 'Something went wrong', e.status || 500); }
}
