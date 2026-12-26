// Shared booking logic: parent booking, owner booking, standing weekly spots, Stripe pay-at-booking.
import { sql } from './db.js';
import { notifyFamily, notifyOwner } from './notify.js';
import { fitsAge, PACKAGES, money, t12, dl, where, locOf, poolOf, POOL_PKG, POOL_LABEL } from './catalog.js';
import { migrate } from './migrate.js';

export const fail = (m, status = 400) => Object.assign(new Error(m), { expose: true, status });
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });

// mode: 'auto' (parent books) | 'standing' | 'credit' | 'plan' | 'free' | 'owed' (owner picks)
export async function bookPlayer(fid, sid, pid, { mode = 'auto', notify = true, standingId = null, skipAge = false, byOwner = false, paidNote = '' } = {}) {
  await migrate();
  const [p] = await sql`SELECT * FROM players WHERE id=${pid} AND family_id=${fid}`;
  const [s] = await sql`SELECT *, to_char(date,'YYYY-MM-DD') AS d,
    ((date + time::time) AT TIME ZONE 'America/Chicago') < now() AS started FROM sessions WHERE id=${sid} AND NOT cancelled`;
  const [f] = await sql`SELECT * FROM families WHERE id=${fid}`;
  if (!p || !s || !f) throw fail('Session or player not found', 404);
  if (s.started) throw fail('This session has already started');
  if (!skipAge && !fitsAge(p.age, s.age_group)) throw fail(`${p.name} is not in this session's age group`);
  const [dupe] = await sql`SELECT id FROM bookings WHERE session_id=${sid} AND player_id=${pid}`;
  if (dupe) throw fail(`${p.name} is already booked for this session`);
  if (s.team_fid && s.team_fid !== fid && !byOwner) throw fail('This session is reserved for a private group. Please pick another time.', 409);
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM bookings WHERE session_id=${sid}`;
  if (n >= s.cap) throw fail('Sorry — that session is full.', 409);

  const priv = s.kind === 'private', pool = poolOf(s.kind), PL = POOL_LABEL[pool];
  const hasRate = f.rate_cents != null;
  let pay = mode;
  if (f.no_bill && ['auto', 'standing', 'owed', 'credit'].includes(mode)) pay = mode = 'free';   // family is never charged
  if (mode === 'auto' || mode === 'standing') {
    if (hasRate && pool === 'group') pay = 'plan';                 // covered by their custom rate
    else pay = 'credit';
  }
  if (pay === 'credit') {
    const ok = await takeCredit(fid, pool);
    if (!ok) {
      if (mode === 'auto') return { needPayment: true, pkg: pool === 'group' ? null : POOL_PKG[pool] };
      if (mode === 'standing') pay = 'owed';
      else throw fail(`${f.parent} has no ${PL}credits left`);
    }
  }
  const [bk] = await sql`INSERT INTO bookings (session_id,player_id,family_id,pay,standing_id)
    SELECT ${sid},${pid},${fid},${pay},${standingId} WHERE (SELECT count(*) FROM bookings WHERE session_id=${sid}) < ${s.cap}
    ON CONFLICT DO NOTHING RETURNING id`;
  if (!bk) {
    if (pay === 'credit') await refundCredit(fid, pool);
    throw fail('Sorry — that session just filled up.' + (pay === 'credit' ? ' Your credit is still on your account.' : ''), 409);
  }
  // Owner rule (Dec 2026): adding a player to a session never creates a payment by itself. 'owed' bookings are only
  // marked unpaid on the roster; the owner bills them (or the family's billing plan does).
  if (notify) await notifyFamily(f, 'Booking confirmed', `${p.name} is booked for ${PL}training on ${dl(s.d)} at ${t12(s.time)} at ${where(s.loc)}. Map: ${locOf(s.loc).map} Please arrive 10 minutes early if possible.`);
  if (!byOwner) {
    const [{ n: now }] = await sql`SELECT count(*)::int AS n FROM bookings WHERE session_id=${sid}`;
    const how = paidNote || { credit: `used a ${PL}credit (${(pool === 'private' ? f.private_credits : pool === 'speed' ? f.speed_credits : f.credits) - 1} left)`, plan: `custom rate ($${(f.rate_cents / 100).toFixed(0)}/session)`, owed: 'payment due' }[pay] || pay;
    await notifyOwner(`New booking: ${p.name}, ${dl(s.d)} ${t12(s.time)}`, [
      `${p.name} (age ${p.age}) booked ${priv ? 'a 1-on-1' : pool === 'speed' ? 'Speed & Agility' : 'small-group'} training on ${dl(s.d)} at ${t12(s.time)}.`,
      `Spots filled: ${now} of ${s.cap}`, '',
      `Parent: ${f.parent}`, f.phone ? `Phone: ${f.phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3')}` : '', f.email ? `Email: ${f.email}` : 'Email: not given',
      `Payment: ${how}`,
    ]);
  }
  return { ok: true, booking: bk.id, pay };
}

async function takeCredit(fid, pool) {
  const [ok] = pool === 'private' ? await sql`UPDATE families SET private_credits=private_credits-1 WHERE id=${fid} AND private_credits>0 RETURNING id`
    : pool === 'speed' ? await sql`UPDATE families SET speed_credits=speed_credits-1 WHERE id=${fid} AND speed_credits>0 RETURNING id`
    : await sql`UPDATE families SET credits=credits-1 WHERE id=${fid} AND credits>0 RETURNING id`;
  return ok;
}
// pool: 'private' | 'speed' | 'group' (true/false still accepted for older callers)
export const addCredits = (fid, pool, n = 1) => (pool === 'private' || pool === true)
  ? sql`UPDATE families SET private_credits=private_credits+${n} WHERE id=${fid}`
  : pool === 'speed' ? sql`UPDATE families SET speed_credits=speed_credits+${n} WHERE id=${fid}`
  : sql`UPDATE families SET credits=credits+${n} WHERE id=${fid}`;
const refundCredit = (fid, pool) => addCredits(fid, pool, 1);

// Undo the money side of a removed booking. bk = {id, family_id, pay, kind}
export async function release(bk, { returnCredit = true } = {}) {
  if (bk.pay === 'credit' && returnCredit) await refundCredit(bk.family_id, poolOf(bk.kind));
  if (bk.pay === 'owed' && returnCredit) await sql`DELETE FROM payments WHERE booking_id=${bk.id} AND status='Due'`;
  return bk.pay === 'credit' && returnCredit;
}

// Book standing weekly spots into upcoming sessions (next `days` days). Returns {booked, skipped:[...]}
export async function applyStanding({ days = 14, standingId = null, sessionIds = null } = {}) {
  const rows = await sql`SELECT st.id AS st_id, st.family_id, st.player_id, s.id AS sid, to_char(s.date,'YYYY-MM-DD') AS d, s.time, p.name
    FROM standing st JOIN players p ON p.id=st.player_id
    JOIN sessions s ON EXTRACT(DOW FROM s.date)::int=st.weekday AND s.time=st.time
    WHERE NOT s.cancelled AND s.date >= ${today()}::date AND s.date < ${today()}::date + ${days}::int
      AND (${standingId}::int IS NULL OR st.id=${standingId})
      AND (${sessionIds ? sessionIds.length : 0}::int = 0 OR s.id = ANY(${sessionIds || []}::int[]))
      AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.session_id=s.id AND b.player_id=st.player_id)
    ORDER BY s.date, s.time`;
  let booked = 0; const skipped = [];
  for (const r of rows) {
    try { await bookPlayer(r.family_id, r.sid, r.player_id, { mode: 'standing', notify: false, standingId: r.st_id, skipAge: true, byOwner: true }); booked++; }
    catch (e) { skipped.push(`${r.name} ${dl(r.d)} ${t12(r.time)}: ${e.expose ? e.message : 'error'}`); }
  }
  return { booked, skipped };
}
export { money };
