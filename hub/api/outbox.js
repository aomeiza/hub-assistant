// Sent messages log (owner only). GET ?before=ISO&ch=SMS|Email&q=text&owner=0  ·  POST {op:'importTwilio'}
import { json, err, getUser } from './_lib/http.js';
import { outboxState, importTwilio } from './_lib/outbox.js';

export async function GET(request) {
  if (getUser(request)?.role !== 'admin') return err('Owner only', 403);
  const q = new URL(request.url).searchParams;
  try { return json(await outboxState({ before: q.get('before'), ch: q.get('ch'), q: q.get('q'), owner: q.get('owner') })); }
  catch (e) { console.error(e); return err('Could not load sent messages', 500); }
}
export async function POST(request) {
  if (getUser(request)?.role !== 'admin') return err('Owner only', 403);
  const b = await request.json().catch(() => ({}));
  try {
    if (b.op === 'importTwilio') return json(await importTwilio());
    return err('Unknown action');
  } catch (e) { console.error(e); return err(e.expose ? e.message : 'Something went wrong', 500); }
}
