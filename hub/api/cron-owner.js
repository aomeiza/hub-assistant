// Vercel Cron (vercel.json) runs daily 14:00 UTC (8 AM CST / 9 AM CDT): reminders to the owner by text + email.
//  Friday (and a Saturday follow-up): send the weekly parent update.
//  Newsletter day: add a new tip if leads have run out.
//  25th and the last day of the month: monthly progress reports still to send.
//  Every day: morning brief (today's sessions, payments due, inbox, requests, leads, camp, feedback).
import { ownerNudges } from './_lib/progress.js';
import { leadsOwnerNudge } from './_lib/leads.js';
import { migrate } from './_lib/migrate.js';
import { offerFollowUps } from './_lib/offers.js';
import { briefData, briefLines } from './_lib/brief.js';
import { notifyOwner } from './_lib/notify.js';

export async function GET(request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return new Response('Unauthorized', { status: 401 });
  await migrate();
  let leads = null;
  try { leads = await leadsOwnerNudge(); } catch (e) { console.error('leads nudge', e); }
  try { await offerFollowUps(); } catch (e) { console.error('offer follow-ups', e); }
  let brief = null;
  try { const d = await briefData(); await notifyOwner(`Morning brief · ${d.label}`, briefLines(d)); brief = true; } catch (e) { console.error('morning brief', e); brief = false; }
  try { return Response.json({ ...(await ownerNudges()), leads, brief }); }
  catch (e) { console.error('owner nudges', e); return Response.json({ error: e.message }, { status: 500 }); }
}
