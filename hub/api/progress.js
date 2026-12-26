// Parent partnership. GET -> parent portal data (parent) or the owner's Parents tab (admin).
// POST {op, ...} -> owner actions (weekly update, recap, report, note, focus, check-ins).
import { json, err, getUser } from './_lib/http.js';
import { parentProgress, adminProgress, PROGRESS_ADMIN } from './_lib/progress.js';

export async function GET(request) {
  const u = getUser(request);
  try {
    if (u?.role === 'admin') return json(await adminProgress());
    if (u?.role === 'parent') return json(await parentProgress(u.fid));
    return err('Please log in', 401);
  } catch (e) { console.error(e); return err('Something went wrong', 500); }
}
export async function POST(request) {
  const u = getUser(request);
  if (u?.role !== 'admin') return err('Owner only', 403);
  const b = await request.json().catch(() => ({}));
  const fn = PROGRESS_ADMIN[b.op];
  if (!fn) return err('Unknown action');
  try { return json((await fn(b)) || { ok: true }); }
  catch (e) { console.error(e); return err(e.expose ? e.message : 'Something went wrong', e.status || 500); }
}
