// Twilio number -> Messaging webhook (POST): https://YOUR_DOMAIN/api/twilio-inbound
// Parent text replies land in the owner's inbox. STOP/START opt-outs are tracked.
import crypto from 'node:crypto';
import { sql } from './_lib/db.js';
import { toE164, notifyOwner } from './_lib/notify.js';
import { migrate } from './_lib/migrate.js';
import { YES, NO, upcoming, answer } from './_lib/confirm.js';
import { leadOptOut, leadByPhone } from './_lib/leads.js';

export async function POST(request) {
  const raw = await request.text();
  const params = Object.fromEntries(new URLSearchParams(raw));
  // Validate Twilio signature
  const url = process.env.TWILIO_WEBHOOK_URL || new URL(request.url).href; // must exactly match the URL set in Twilio
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  const expected = crypto.createHmac('sha1', process.env.TWILIO_AUTH_TOKEN || '').update(data).digest('base64');
  if (expected !== request.headers.get('x-twilio-signature')) return new Response('Forbidden', { status: 403 });

  const from = toE164(params.From || ''), body = (params.Body || '').trim();
  await migrate();
  const fams = await sql`SELECT id, phone, phone2 FROM families WHERE phone IS NOT NULL OR phone2 IS NOT NULL`;
  let fam = fams.find((f) => f.phone && toE164(f.phone) === from), second = false;
  if (!fam) { fam = fams.find((f) => f.phone2 && toE164(f.phone2) === from); second = !!fam; }
  const word = body.toUpperCase();
  const clean = word.replace(/[.!\s]+$/g, '').replace(/^\s+/, '');
  let up = [], reply = null;
  const STOPW = ['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT'], STARTW = ['START', 'UNSTOP', 'YES START'];
  await leadOptOut(from, STOPW.includes(word) ? false : STARTW.includes(word) ? true : null).catch((e) => console.error('lead opt-out', e.message));
  if (fam && STOPW.includes(word)) await (second ? sql`UPDATE families SET phone2_sms=false WHERE id=${fam.id}` : sql`UPDATE families SET sms_opt_in=false WHERE id=${fam.id}`);
  else if (fam && STARTW.includes(word)) await (second ? sql`UPDATE families SET phone2_sms=true WHERE id=${fam.id}` : sql`UPDATE families SET sms_opt_in=true WHERE id=${fam.id}`);
  else if (!fam && (STOPW.includes(word) || STARTW.includes(word))) { /* lead opt-out handled above */ }
  else if (fam && (YES.includes(clean) || NO.includes(clean)) && (up = await upcoming(fam.id)).length) {
    const [f] = await sql`SELECT * FROM families WHERE id=${fam.id}`;
    // Answer the soonest day's sessions (covers siblings booked the same day).
    reply = await answer(f, up.filter((r) => r.d === up[0].d), YES.includes(clean) ? 'yes' : 'no');
    await sql`INSERT INTO messages (direction,family_id,channel,body) VALUES ('in',${fam.id},'SMS',${body})`;
  }
  else if (!['HELP', 'INFO'].includes(word)) {
    await sql`INSERT INTO messages (direction,family_id,channel,body) VALUES ('in',${fam?.id ?? null},'SMS',${fam ? body : `[${from}] ${body}`})`;
    const [f] = fam ? await sql`SELECT parent, phone2_name FROM families WHERE id=${fam.id}` : [null];
    const lead = fam ? null : await leadByPhone(from).catch(() => null);
    if (lead) await sql`INSERT INTO lead_msgs (lead_id, dir, channel, body) VALUES (${lead.id}, 'in', 'SMS', ${body})`.catch(() => {});
    const who = f ? `${f.parent}${second ? ` (${f.phone2_name || 'second phone'})` : ''}` : lead ? `${lead.parent} (lead)` : from;
    await notifyOwner(`Text from ${who}`, [body, '', lead ? 'Reply from the Leads tab in the hub.' : 'Reply from the Messages tab in the hub.']);
  }
  const xml = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  return new Response(`<Response>${reply ? `<Message>HandsFree Soccer: ${xml(reply)}</Message>` : ''}</Response>`, { headers: { 'content-type': 'text/xml' } });
}
