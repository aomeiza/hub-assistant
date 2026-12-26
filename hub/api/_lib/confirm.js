// Attendance confirmation: parents reply YES/NO to the reminder text, or tap the link in the email.
import { sql } from './db.js';
import { mac } from './billing.js';
import { notifyOwner } from './notify.js';
import { t12, dl, where } from './catalog.js';

export const YES = ['YES', 'Y', 'C', 'CONFIRM', 'CONFIRMED', 'OK', 'OKAY', 'YEP', 'YEAH', 'SI', 'SÍ'];
export const NO = ['NO', 'N', 'NOPE', "CAN'T", 'CANT', 'CANNOT', 'X'];
export const confirmUrl = (bid, ans) => `${process.env.APP_URL || 'https://hub.handsfreesoccer.com'}/api/confirm?b=${bid}&a=${ans}&t=${mac('c' + bid)}`;
export const checkConfirm = (bid, t) => t && t === mac('c' + bid);

// Upcoming bookings (today → 2 days out) for a family, soonest first.
export async function upcoming(fid) {
  return sql`SELECT b.id, b.confirm, p.name AS kid, s.time, s.loc, to_char(s.date,'YYYY-MM-DD') AS d FROM bookings b
    JOIN players p ON p.id=b.player_id JOIN sessions s ON s.id=b.session_id
    WHERE b.family_id=${fid} AND NOT s.cancelled AND s.date BETWEEN (now() AT TIME ZONE 'America/Chicago')::date AND (now() AT TIME ZONE 'America/Chicago')::date + 2
      AND ((s.date + s.time::time) AT TIME ZONE 'America/Chicago') > now() ORDER BY s.date, s.time`;
}
// Mark bookings yes/no. Returns a short text for the parent.
export async function answer(fam, rows, ans) {
  if (!rows.length) return null;
  const ids = rows.map((r) => r.id);
  await sql`UPDATE bookings SET confirm=${ans}, confirm_at=now() WHERE id = ANY(${ids})`;
  const list = rows.map((r) => `${r.kid} — ${dl(r.d)} ${t12(r.time)}`).join('; ');
  if (ans === 'yes') return `Thanks! Confirmed: ${list} at ${where(rows[0].loc)}. See you there.`;
  await notifyOwner(`Can't make it: ${rows.map((r) => r.kid).join(', ')}`, [`${fam.parent} replied that they can't make it: ${list}.`, 'Open the session in the hub to cancel the booking (returns their credit) or reach out about a make-up.']);
  return `Thanks for letting us know. Coach Omeiza has been told that ${rows.map((r) => r.kid).join(' & ')} can't make it (${list}) and will follow up about a make-up.`;
}
