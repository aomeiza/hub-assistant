// Vercel Cron (vercel.json) runs daily 22:00 UTC (~5 PM Central):
//  1) books standing weekly spots into the next 2 weeks of sessions
//  2) texts tomorrow's players a reminder
//  4) parent partnership: monthly check-in on the 1st; on the last day of the month, draft reports go out (owner reminders: api/cron-owner.js)
//  5) leads: welcome series + the weekly tip on newsletter day (api/_lib/leads.js)
//  3) bills custom-rate families (monthly on their bill day; weekly + per-session on Mondays) and collects
import { sql } from './_lib/db.js';
import { notifyFamily, sendEmail } from './_lib/notify.js';
import { migrate } from './_lib/migrate.js';
import { confirmUrl } from './_lib/confirm.js';
import { applyStanding } from './_lib/booking.js';
import { runBilling } from './_lib/billing.js';
import { t12, dl, locOf } from './_lib/catalog.js';
import { progressCron } from './_lib/progress.js';
import { leadsCron } from './_lib/leads.js';
import { campRemindCron } from './_lib/camp.js';

export async function GET(request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return new Response('Unauthorized', { status: 401 });
  const standing = await applyStanding({ days: 14 });
  await migrate();
  const rows = await sql`SELECT f.*, b.id AS bid, p.name AS kid, s.time, s.kind, s.loc, to_char(s.date,'YYYY-MM-DD') AS d FROM bookings b
    JOIN families f ON f.id=b.family_id JOIN players p ON p.id=b.player_id JOIN sessions s ON s.id=b.session_id
    WHERE s.date=(now() AT TIME ZONE 'America/Chicago')::date + 1 AND NOT s.cancelled AND b.reminded_at IS NULL`;
  for (const r of rows) {
    const l = locOf(r.loc), what = `${r.kid} has ${r.kind === 'private' ? '1-on-1 ' : ''}training tomorrow (${dl(r.d)}) at ${t12(r.time)} at ${l.name}, ${l.addr}.`;
    await notifyFamily(r, `Please confirm: ${r.kid} — training tomorrow at ${t12(r.time)}`, `Reminder: ${what} Map: ${l.map} Please reply YES to confirm or NO if ${r.kid} can't make it. Bring water and ${r.loc === 'celebration' ? 'cleats or turf shoes' : 'turf shoes or sneakers'}.`, 'SMS');
    if (r.email) await sendEmail(r.email, `Please confirm: ${r.kid} — training tomorrow at ${t12(r.time)}`, `Reminder: ${what}\n\nMap: ${l.map}\n\nPlease confirm:\n  Yes, ${r.kid} will be there: ${confirmUrl(r.bid, 'yes')}\n  No, ${r.kid} can't make it: ${confirmUrl(r.bid, 'no')}\n\n(You can also reply YES or NO to our text.)\n\nBring water and ${r.loc === 'celebration' ? 'cleats or turf shoes' : 'turf shoes or sneakers'}. Please arrive 10 minutes early if possible.\n\nHandsFree Soccer Academy · (469) 288-2265`);
    await sql`UPDATE bookings SET reminded_at=now() WHERE id=${r.bid}`;
  }
  let camp = {};
  try { camp = await campRemindCron(); } catch (e) { console.error('camp reminders', e); }
  let billing = {};
  try { billing = await runBilling(); } catch (e) { console.error('billing', e); billing = { error: e.message }; }
  let progress = {};
  try { progress = await progressCron(); } catch (e) { console.error('progress cron', e); progress = { error: e.message }; }
  let leads = {};
  try { leads = await leadsCron(); } catch (e) { console.error('leads cron', e); leads = { error: e.message }; }
  if (standing.skipped.length) await sql`INSERT INTO messages (direction,channel,body) VALUES ('in','System',${'Weekly spots that could not be booked:\n' + standing.skipped.join('\n')})`;
  return Response.json({ reminders: rows.length, standing, billing, progress, leads, camp });
}
