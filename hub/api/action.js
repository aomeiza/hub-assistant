import { requireSurvey } from './_lib/survey.js';
// All writes go through here. POST {op, ...args}
import { sql } from './_lib/db.js';
import { json, err, getUser } from './_lib/http.js';
import { notifyFamily, notifyOwner } from './_lib/notify.js';
import { PACKAGES, AGES, KINDS, capFor, SPEED_CAP, normPhone, money, t12, dl } from './_lib/catalog.js';
import { bookPlayer, release, applyStanding, fail, today, addCredits } from './_lib/booking.js';
import { collect, markPaid, billFamily, billPlan, setupUrl, stripe, ensurePayCols } from './_lib/billing.js';
import { cleanReq, addReq, getReq, alertNewReq, ensureReq } from './_lib/requests.js';
import { RENT_ADMIN } from './_lib/rentals.js';
import { CAMP_ADMIN } from './_lib/camp.js';
import { migrate } from './_lib/migrate.js';
import { createChoice } from './_lib/choices.js';
import { LOCATIONS, where, pkgPool } from './_lib/catalog.js';
export { bookPlayer };

export async function POST(request) {
  const u = getUser(request);
  if (!u) return err('Not logged in', 401);
  const b = await request.json().catch(() => ({}));
  const admin = u.role === 'admin';
  await migrate();
  const fn = (admin ? (ADMIN[b.op] || RENT_ADMIN[b.op] || CAMP_ADMIN[b.op]) : null) || (!admin ? PARENT[b.op] : null);
  if (!fn) return err('Not allowed', 403);
  try { return json((await fn(b, u)) || { ok: true }); }
  catch (e) { console.error(e); return e.need ? json({ error: e.message, need: e.need }, e.status || 409) : err(e.expose ? e.message : 'Something went wrong', e.status || 500); }
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
function checkSlot({ time, kind = 'group', age }) {
  if (!TIME.test(time || '')) throw fail('Pick a valid start time');
  if (!KINDS[kind]) throw fail('Pick a session type');
  if (!AGES.includes(age)) throw fail('Pick an age group');
}
const PRIVATE_CAP = 2; // a 1-on-1 can be shared by 2 players (each pays the 1-on-1 price)
const capOf = (cap, age, kind) => Math.min(Math.max(Number(cap) || capFor(age, kind), 1), kind === 'speed' ? SPEED_CAP : kind === 'private' ? PRIVATE_CAP : 5);
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const locKey = (l) => (LOCATIONS[l] ? l : 'facility');
async function insertSession(date, { time, kind = 'group', age, cap, loc }, revive = false) {
  // A cancelled session keeps its slot (so "Build schedule" won't re-create it); creating one by hand replaces it.
  if (revive) await sql`DELETE FROM sessions WHERE date=${date} AND time=${time} AND cancelled`;
  const r = await sql`INSERT INTO sessions (date,time,kind,age_group,cap,loc) VALUES (${date}, ${time}, ${kind}, ${age}, ${capOf(cap, age, kind)}, ${locKey(loc)})
    ON CONFLICT (date,time,room) DO NOTHING RETURNING id`;
  return r[0]?.id;
}
const bookingRow = (bid) => sql`SELECT b.*, s.kind, to_char(s.date,'YYYY-MM-DD') AS d, s.time,
  ((s.date + s.time::time) AT TIME ZONE 'America/Chicago') - now() > interval '24 hours' AS early
  FROM bookings b JOIN sessions s ON s.id=b.session_id WHERE b.id=${bid}`;

// Family fields shared by add / edit / import
// A main phone can't be another family's second phone (texts + logins must map to one family).
async function phoneFree(fid, phone) {
  if (!phone) return;
  await migrate();
  const [o] = await sql`SELECT parent FROM families WHERE id<>${fid} AND phone2=${phone} LIMIT 1`;
  if (o) throw fail(`That phone is already the second phone for ${o.parent}`);
}
async function setPhone2(fid, v) {
  await migrate();
  if (v.phone2) {
    const [o] = await sql`SELECT parent FROM families WHERE id<>${fid} AND (phone=${v.phone2} OR phone2=${v.phone2}) LIMIT 1`;
    if (o) throw fail(`The second phone is already used by ${o.parent}`);
  }
  await sql`UPDATE families SET phone2_sms = (phone2 IS NOT DISTINCT FROM ${v.phone2} AND phone2_sms) OR phone2 IS DISTINCT FROM ${v.phone2}, phone2=${v.phone2}, phone2_name=${v.phone2Name} WHERE id=${fid}`;
}
function famFields(x) {
  const phone = x.phone ? normPhone(x.phone) : null;
  if (x.phone && !phone) throw fail(`"${x.phone}" isn't a valid 10-digit phone number`);
  const email = String(x.email || '').trim().toLowerCase() || null;
  if (!phone && !email) throw fail('Enter a phone number (or email)');
  const rate = x.rate === '' || x.rate == null ? null : Math.round(Number(x.rate) * 100);
  if (rate != null && !(rate > 0)) throw fail('Rate must be a dollar amount');
  const period = rate == null ? null : ['session', 'week', 'month'].includes(x.period) ? x.period : 'session';
  const method = ['card', 'link', 'outside'].includes(x.method) ? x.method : 'outside';
  const billDay = Math.min(Math.max(Number(x.billDay) || 1, 1), 28);
  if (!String(x.parent || '').trim()) throw fail('Parent name is required');
  const phone2 = x.phone2 ? normPhone(x.phone2) : null;
  if (x.phone2 && !phone2) throw fail(`"${x.phone2}" isn't a valid 10-digit phone number`);
  if (phone2 && phone2 === phone) throw fail('The second phone is the same as the main phone');
  return { parent: x.parent.trim(), phone, email, rate, period, method, billDay, notes: String(x.notes || '').slice(0, 1000), phone2, phone2Name: phone2 ? String(x.phone2Name || '').trim().slice(0, 60) || null : null };
}
const dupMsg = (e) => (String(e.message).includes('unique') || e.code === '23505' ? fail('Another family already uses that phone or email') : e);

async function addKids(fid, kids = []) {
  for (const k of kids) {
    const age = Number(k.age ?? k.a);
    if (!k.name && !k.n) continue;
    if (!(age >= 5 && age <= 14)) throw fail(`Age for ${k.name || k.n} must be 5–14`);
    const [p] = await sql`INSERT INTO players (family_id,name,age) VALUES (${fid},${(k.name || k.n).trim()},${age}) RETURNING id`;
    for (const s of k.standing || []) await addStandingRow(fid, p.id, s.wd, s.time);
  }
}
async function addStandingRow(fid, pid, wd, time) {
  wd = Number(wd); if (!(wd >= 0 && wd <= 6) || !TIME.test(time || '')) throw fail('Pick a day and time for the weekly spot');
  const [r] = await sql`INSERT INTO standing (family_id,player_id,weekday,time) VALUES (${fid},${pid},${wd},${time}) ON CONFLICT DO NOTHING RETURNING id`;
  return r?.id;
}

const PARENT = {
  async book({ sid, pid }, u) {
    const [f] = await sql`SELECT waiver FROM families WHERE id=${u.fid}`;
    if (!f?.waiver) throw fail('Please sign the waiver (My Kids tab) before booking');
    await requireSurvey({ fid: u.fid });
    return bookPlayer(u.fid, sid, pid);
  },
  async cancel({ bid }, u) {
    const [bk] = await bookingRow(bid);
    if (!bk || bk.family_id !== u.fid) throw fail('Booking not found', 404);
    await sql`DELETE FROM bookings WHERE id=${bid}`;
    const refunded = await release(bk, { returnCredit: bk.early });
    const [w] = await sql`SELECT f.parent, f.phone, pl.name FROM families f JOIN players pl ON pl.id=${bk.player_id} WHERE f.id=${bk.family_id}`;
    await notifyOwner(`Cancelled: ${w?.name || 'Player'}, ${dl(bk.d)} ${t12(bk.time)}`, [
      `${w?.parent || 'A parent'} cancelled ${w?.name || 'their player'}'s booking for ${dl(bk.d)} at ${t12(bk.time)}.`,
      bk.early ? (refunded ? 'Cancelled 24+ hours ahead: the credit was returned.' : 'Cancelled 24+ hours ahead.') : 'Late cancellation (under 24 hours): no credit returned.',
      w?.phone ? `Phone: ${w.phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3')}` : '',
    ]);
    return { ok: true, refunded };
  },
  async waiver({ name }, u) {
    if (!name?.trim()) throw fail('Type your full name to sign');
    await sql`UPDATE families SET waiver=true, waiver_signed_at=now(), waiver_name=${name.trim().slice(0, 120)} WHERE id=${u.fid}`;
  },
  async message({ body }, u) {
    if (!body?.trim()) throw fail('Empty message');
    await sql`INSERT INTO messages (direction,family_id,channel,body) VALUES ('in',${u.fid},'Portal',${body.slice(0, 2000)})`;
    const [f] = await sql`SELECT parent FROM families WHERE id=${u.fid}`;
    await notifyOwner(`Message from ${f?.parent || 'a parent'}`, [body.slice(0, 2000), '', 'Reply from the Messages tab in the hub.']);
  },
  async requestTime({ pid, days, times, note, kind }, u) {
    const r = cleanReq({ days, times, note });
    if (!r) throw fail('Pick at least one day and one time that work (or add a note)');
    const [pl] = await sql`SELECT id FROM players WHERE id=${Number(pid) || 0} AND family_id=${u.fid}`;
    if (!pl) throw fail(`Pick which player the ${kind === 'speed' ? 'session' : '1-on-1'} is for`);
    const id = await addReq(u.fid, pl.id, r, 'open', kind === 'speed' ? 'speed' : 'private');
    await alertNewReq(id);
    return { ok: true, id };
  },
  async cancelRequest({ rid }, u) { await ensureReq(); await sql`UPDATE time_requests SET status='cancelled' WHERE id=${Number(rid)} AND family_id=${u.fid} AND status='open'`; },
  async addPlayer({ name, age }, u) {
    age = Number(age); if (!name || !(age >= 5 && age <= 14)) throw fail('Name and age 5–14 required');
    await sql`INSERT INTO players (family_id,name,age) VALUES (${u.fid},${name},${age})`;
  },
};

const ADMIN = {
  // ---------- 1-on-1 time requests ----------
  async scheduleRequest({ rid, date, time }) {
    const r = await getReq(Number(rid));
    if (!r || r.status !== 'open') throw fail('That request was already handled');
    if (!DATE.test(date || '') || !TIME.test(time || '')) throw fail('Pick a date and start time');
    let pid = r.player_id;
    if (!pid) { const [pl] = await sql`SELECT id FROM players WHERE family_id=${r.family_id} ORDER BY id LIMIT 1`; pid = pl?.id; }
    if (!pid) throw fail('This family has no player on file — add one in Families first');
    const sp = r.kind === 'speed';
    let sid = await insertSession(date, sp ? { time, kind: 'speed', age: 'all', cap: SPEED_CAP } : { time, kind: 'private', age: 'all', cap: 1 }, true);
    if (!sid) {
      const [ex] = await sql`SELECT s.id, s.kind, s.cap, s.team_fid, (SELECT count(*)::int FROM bookings b WHERE b.session_id=s.id) AS n FROM sessions s WHERE s.date=${date} AND s.time=${time} AND NOT s.cancelled`;
      if (ex && !sp && ex.kind === 'private' && ex.n === 0) sid = ex.id;
      else if (ex && sp && ex.kind === 'speed' && !ex.team_fid && ex.n < ex.cap) sid = ex.id; // join an existing Speed & Agility session
      else throw fail('There is already a session in the space at that time. Pick another time.');
    }
    const res = await bookPlayer(r.family_id, sid, pid, { mode: 'standing', skipAge: true, byOwner: true });
    await sql`UPDATE time_requests SET status='scheduled', session_id=${sid} WHERE id=${r.id}`;
    return { ok: true, sid, pay: res.pay };
  },
  async dismissRequest({ rid }) { await ensureReq(); await sql`UPDATE time_requests SET status='dismissed' WHERE id=${Number(rid)}`; },
  // ---------- roster ----------
  async checkin({ bid }) { await sql`UPDATE bookings SET checked_in = NOT checked_in WHERE id=${bid}`; },
  async removeBooking({ bid }) {
    const [bk] = await bookingRow(bid);
    if (!bk) return;
    await sql`DELETE FROM bookings WHERE id=${bid}`;
    await release(bk);
  },
  async adminBook({ sid, pid, mode, notify = true }) {
    const [p] = await sql`SELECT family_id FROM players WHERE id=${pid}`;
    if (!p) throw fail('Player not found');
    if (!['credit', 'plan', 'free', 'owed', 'auto'].includes(mode)) mode = 'auto';
    const r = await bookPlayer(p.family_id, sid, pid, { mode: mode === 'auto' ? 'standing' : mode, skipAge: true, byOwner: true, notify: notify !== false });
    return r;
  },

  // ---------- schedule ----------
  async createSession({ date, time, kind, age, cap, weeks, loc }) {
    if (!DATE.test(date || '')) throw fail('Pick a date');
    checkSlot({ time, kind, age });
    let made = 0, skipped = 0; const ids = [];
    for (let i = 0; i < Math.min(Math.max(Number(weeks) || 1, 1), 12); i++) {
      const dt = new Date(date + 'T12:00:00Z'); dt.setUTCDate(dt.getUTCDate() + 7 * i);
      const id = await insertSession(dt.toISOString().slice(0, 10), { time, kind, age, cap, loc }, true);
      id ? (made++, ids.push(id)) : skipped++;
    }
    const st = ids.length ? await applyStanding({ sessionIds: ids }) : { booked: 0, skipped: [] };
    return { ok: true, made, skipped, standing: st };
  },
  // days: [0..6], slots: [{time, kind, age, cap}]
  async generateSchedule({ start, weeks, days, slots, loc }) {
    if (!DATE.test(start || '')) throw fail('Pick a start date');
    weeks = Math.min(Math.max(Number(weeks) || 1, 1), 12);
    days = (days || []).map(Number).filter((d) => d >= 0 && d <= 6);
    if (!days.length) throw fail('Pick at least one day');
    if (!slots?.length) throw fail('Add at least one time slot');
    slots.forEach(checkSlot);
    let made = 0, skipped = 0; const ids = [];
    for (let d = 0; d < weeks * 7; d++) {
      const dt = new Date(start + 'T12:00:00Z'); dt.setUTCDate(dt.getUTCDate() + d);
      if (!days.includes(dt.getUTCDay())) continue;
      for (const sl of slots) {
        const id = await insertSession(dt.toISOString().slice(0, 10), { loc, ...sl });
        id ? (made++, ids.push(id)) : skipped++;
      }
    }
    const st = ids.length ? await applyStanding({ sessionIds: ids }) : { booked: 0, skipped: [] };
    return { ok: true, made, skipped, standing: st };
  },
  // Re-open a session that was reserved as a full Speed & Agility group (refund, if any, is done in Stripe)
  async clearTeam({ sid }) { await migrate(); await sql`UPDATE sessions SET team_fid=NULL WHERE id=${Number(sid)}`; return { ok: true }; },
  async editSession({ sid, date, time, kind, age, cap, loc, notify = true }) {
    const [old] = await sql`SELECT *, to_char(date,'YYYY-MM-DD') AS d FROM sessions WHERE id=${sid} AND NOT cancelled`;
    if (!old) throw fail('Session not found', 404);
    date = date || old.d; time = time || old.time; kind = kind || old.kind; age = age || old.age_group; loc = loc ? locKey(loc) : old.loc || 'facility';
    if (!DATE.test(date)) throw fail('Pick a date');
    checkSlot({ time, kind, age });
    const c = capOf(cap, age, kind);
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM bookings WHERE session_id=${sid}`;
    if (n > c) throw fail(`${n} players are booked — remove some before lowering the size to ${c}`);
    await sql`DELETE FROM sessions WHERE date=${date} AND time=${time} AND cancelled`;
    try { await sql`UPDATE sessions SET date=${date}, time=${time}, kind=${kind}, age_group=${age}, cap=${c}, loc=${loc} WHERE id=${sid}`; }
    catch (e) { throw String(e.message).includes('unique') || e.code === '23505' ? fail('Another session is already at that date and time') : e; }
    const moved = date !== old.d || time !== old.time || loc !== (old.loc || 'facility');
    let told = 0;
    if (moved && notify) {
      const rows = await sql`SELECT f.*, p.name AS kid FROM bookings b JOIN families f ON f.id=b.family_id JOIN players p ON p.id=b.player_id WHERE b.session_id=${sid}`;
      for (const r of rows) { await notifyFamily(r, 'Schedule change', `Schedule change: ${r.kid}'s session on ${dl(old.d)} at ${t12(old.time)} is now ${dl(date)} at ${t12(time)} at ${where(loc)}. Reply if this doesn't work for you.`); told++; }
      if (told) await sql`INSERT INTO messages (direction,audience,channel,body) VALUES ('out',${`${told} booked families`},'SMS + Email',${`Session moved: ${dl(old.d)} ${t12(old.time)} → ${dl(date)} ${t12(time)}`})`;
    }
    return { ok: true, moved, told };
  },
  async cancelSession({ sid }) {
    const [s] = await sql`UPDATE sessions SET cancelled=true WHERE id=${sid} RETURNING *, to_char(date,'YYYY-MM-DD') AS d`;
    if (!s) throw fail('Session not found', 404);
    const bks = await sql`DELETE FROM bookings WHERE session_id=${sid} RETURNING *`;
    for (const bk of bks) {
      const back = await release({ ...bk, kind: s.kind });
      const [f] = await sql`SELECT * FROM families WHERE id=${bk.family_id}`;
      await notifyFamily(f, 'Session cancelled', `Your ${dl(s.d)} ${t12(s.time)} session has been cancelled.${back ? ' A credit has been returned to your account.' : ''}`);
    }
    if (bks.length) await sql`INSERT INTO messages (direction,audience,channel,body) VALUES ('out',${`${bks.length} affected families`},'SMS + Email',${`Session ${dl(s.d)} ${t12(s.time)} cancelled.`})`;
  },

  // ---------- families ----------
  async addFamily(x) {
    const v = famFields(x);
    await phoneFree(0, v.phone);
    let f;
    try { [f] = await sql`INSERT INTO families (parent,email,phone,rate_cents,rate_period,pay_method,bill_day,notes,waiver)
      VALUES (${v.parent},${v.email},${v.phone},${v.rate},${v.period},${v.method},${v.billDay},${v.notes},${!!x.waiverOnFile}) RETURNING id`; }
    catch (e) { throw dupMsg(e); }
    if (v.phone2) await setPhone2(f.id, v);
    const kids = x.kids || (x.kid ? [{ name: x.kid, age: x.age }] : []);
    await addKids(f.id, kids);
    const st = await applyStanding();
    return { ok: true, fid: f.id, standing: st };
  },
  async editFamily({ fid, ...x }) {
    const v = famFields(x);
    await phoneFree(fid, v.phone);
    try { await sql`UPDATE families SET parent=${v.parent}, email=${v.email}, phone=${v.phone}, rate_cents=${v.rate}, rate_period=${v.period},
      pay_method=${v.method}, bill_day=${v.billDay}, notes=${v.notes} WHERE id=${fid}`; }
    catch (e) { throw dupMsg(e); }
    await setPhone2(fid, v);
    for (const k of x.kids || []) {
      const age = Number(k.age);
      if (k.id && k.remove) await sql`DELETE FROM players WHERE id=${k.id} AND family_id=${fid}`;
      else if (k.id) { if (!(age >= 5 && age <= 14)) throw fail('Ages must be 5–14'); await sql`UPDATE players SET name=${k.name}, age=${age} WHERE id=${k.id} AND family_id=${fid}`; }
      else await addKids(fid, [k]);
    }
  },
  async deleteFamily({ fid }) { await sql`DELETE FROM families WHERE id=${fid}`; },
  async adjustCredits({ fid, credits, pcredits, scredits }) {
    await sql`UPDATE families SET credits=GREATEST(0,${Number(credits) || 0}), private_credits=GREATEST(0,${Number(pcredits) || 0}) WHERE id=${fid}`;
    if (scredits != null) { await migrate(); await sql`UPDATE families SET speed_credits=GREATEST(0,${Number(scredits) || 0}) WHERE id=${fid}`; }
  },
  // rows: "Parent, Phone, Child, Age[, Rate, per session|week|month[, Email]]" — same phone on several lines = siblings
  async importFamilies({ text }) {
    const lines = String(text || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^parent\b/i.test(l));
    let families = 0, kids = 0; const errors = [];
    for (const [i, line] of lines.entries()) {
      const [parent, phone, kid, age, rate, per, email] = line.split(/\t|,/).map((s) => (s || '').trim());
      try {
        const ph = normPhone(phone);
        if (!ph) throw fail('bad phone');
        await migrate();
        let [f] = await sql`SELECT id FROM families WHERE phone=${ph} OR phone2=${ph} ORDER BY (phone=${ph}) DESC LIMIT 1`;
        if (!f) {
          const v = famFields({ parent, phone, email, rate: rate ? rate.replace(/[$\s]/g, '') : '', period: /mon/i.test(per) ? 'month' : /week/i.test(per) ? 'week' : 'session' });
          [f] = await sql`INSERT INTO families (parent,email,phone,rate_cents,rate_period,waiver) VALUES (${v.parent},${v.email},${v.phone},${v.rate},${v.period},true) RETURNING id`;
          families++;
        }
        if (kid) { await addKids(f.id, [{ name: kid, age }]); kids++; }
      } catch (e) { errors.push(`Line ${i + 1}: ${e.expose ? e.message : 'could not import'}`); }
    }
    return { ok: true, families, kids, errors };
  },
  async addStanding({ pid, wd, time }) {
    const [p] = await sql`SELECT family_id FROM players WHERE id=${pid}`;
    if (!p) throw fail('Player not found');
    const id = await addStandingRow(p.family_id, pid, wd, time);
    if (!id) throw fail('That weekly spot already exists');
    const st = await applyStanding({ standingId: id });
    return { ok: true, ...st, note: st.booked ? '' : `No ${DAYS[wd]} ${t12(time)} sessions on the schedule in the next 2 weeks yet — they'll be booked automatically once you add them.` };
  },
  async removeStanding({ id }) {
    const bks = await sql`DELETE FROM bookings b USING sessions s WHERE b.standing_id=${id} AND s.id=b.session_id AND s.date >= ${today()}::date
      AND ((s.date + s.time::time) AT TIME ZONE 'America/Chicago') > now() RETURNING b.*, s.kind`;
    for (const bk of bks) await release(bk);
    await sql`DELETE FROM standing WHERE id=${id}`;
    return { ok: true, removed: bks.length };
  },

  // ---------- money ----------
  async recordPayment({ fid, pkg, status, method, item, amount, send, gc = 0, gp = 0 }) {
    const p = PACKAGES[pkg];
    await ensurePayCols();
    gc = p ? 0 : Math.max(0, Math.min(100, parseInt(gc) || 0)); gp = p ? 0 : Math.max(0, Math.min(100, parseInt(gp) || 0));
    const cents = p ? p.amount : Math.round(Number(amount) * 100);
    const name = p ? p.name : String(item || '').trim();
    if (!name || !(cents > 0)) throw fail('Enter what the charge is for and an amount');
    status = status === 'Due' ? 'Due' : 'Paid';
    const [row] = await sql`INSERT INTO payments (family_id,item,amount_cents,status,method,grant_credits,grant_pcredits) VALUES (${fid},${name},${cents},${status},${status === 'Paid' ? method || 'Cash' : null},${gc},${gp}) RETURNING id`;
    if (status === 'Paid' && (gc || gp)) await sql`UPDATE families SET credits=credits+${gc}, private_credits=private_credits+${gp} WHERE id=${fid}`;
    if (status === 'Paid' && p && p.credits) await addCredits(fid, pkgPool(p), p.credits);
    let sent = null;
    if (status === 'Due' && send) sent = await collect(row.id);
    return { ok: true, id: row.id, sent };
  },
  async markPaid({ id, method }) {
    const p = await markPaid(id, ['Zelle', 'Venmo', 'Cash', 'Card', 'Check'].includes(method) ? method : 'Cash');
    if (!p) throw fail('That payment is not due');
  },
  async voidPayment({ id }) {
    const [p] = await sql`DELETE FROM payments WHERE id=${id} AND status='Due' RETURNING *`;
    if (p?.booking_id) await sql`UPDATE bookings SET pay='free' WHERE id=${p.booking_id}`;
  },
  async sendPayLink({ id }) { const r = await collect(id, 'link'); if (!r.ok) throw fail('That payment is not due'); return r; },
  async sendReminder({ id }) { const r = await collect(id, 'outside'); if (!r.ok) throw fail('That payment is not due'); return r; },
  async chargeCard({ id }) {
    const [p] = await sql`SELECT f.stripe_pm FROM payments p JOIN families f ON f.id=p.family_id WHERE p.id=${id}`;
    if (!p?.stripe_pm) throw fail('No card saved for this family yet — text them the card setup link first');
    const r = await collect(id, 'card');
    if (!r.charged) throw fail('The card was declined — we texted them a payment link instead');
    return r;
  },
  // Billing plan for one family. plan: 'sessions' (amount every N sessions, counted from start; covered = sessions
  // already paid at start) | 'monthly' (amount on billDay, first bill on/after start) | 'never' | 'standard' (clear plan).
  async setBillPlan({ fid, plan, every, amount, start, covered, billDay }) {
    await migrate();
    const [f] = await sql`SELECT * FROM families WHERE id=${fid}`;
    if (!f) throw fail('Family not found');
    const amt = Math.round(Number(amount) * 100), d = DATE.test(start || '') ? start : null;
    if (plan === 'never') { await sql`UPDATE families SET no_bill=true, bill_after=NULL, bill_start=NULL, bill_covered=NULL WHERE id=${fid}`; return { ok: true }; }
    if (plan === 'standard') { await sql`UPDATE families SET no_bill=false, bill_after=NULL, bill_start=NULL, bill_covered=NULL WHERE id=${fid}`; return { ok: true }; }
    if (!(amt > 0)) throw fail('Enter the amount');
    if (!d) throw fail('Pick a start date');
    if (plan === 'sessions') {
      const n = parseInt(every); if (!(n >= 1 && n <= 52)) throw fail('Enter how many sessions each payment covers');
      const c = covered == null || covered === '' ? n : Math.max(0, parseInt(covered) || 0);
      await sql`UPDATE families SET no_bill=false, rate_cents=${amt}, rate_period='month', bill_after=${n}, bill_start=${d}, bill_covered=${c} WHERE id=${fid}`;
      return { ok: true };
    }
    if (plan === 'monthly') {
      const bd = Math.min(28, Math.max(1, parseInt(billDay) || +d.slice(8, 10) || 1));
      await sql`UPDATE families SET no_bill=false, rate_cents=${amt}, rate_period='month', bill_day=${bd}, bill_after=NULL, bill_start=${d}, bill_covered=NULL WHERE id=${fid}`;
      return { ok: true };
    }
    throw fail('Unknown plan');
  },
  async billNow({ fid }) {
    const [f] = await sql`SELECT * FROM families WHERE id=${fid}`;
    if (f?.bill_after && f?.bill_start) { const id = await billPlan(f, today(), { force: true }); if (!id) throw fail('Could not create the bill'); const r = await collect(id); return { ok: true, id, ...r }; }
    if (f?.rate_cents == null) throw fail('Set a custom rate for this family first');
    const id = await billFamily(f, today(), { force: true });
    if (!id) throw fail(f.rate_period === 'session' ? 'No unbilled past sessions for this family' : 'This period has already been billed');
    const r = await collect(id);
    return { ok: true, id, ...r };
  },
  async textCardSetup({ fid }) {
    const [f] = await sql`SELECT * FROM families WHERE id=${fid}`;
    await notifyFamily(f, 'Save a card for automatic payments', `To set up automatic payments for training, save your card securely here: ${setupUrl(f.id)}`);
  },
  async removeCard({ fid }) { await sql`UPDATE families SET stripe_pm=NULL, card_label=NULL WHERE id=${fid}`; },
  // One private link with several payment options: /choose/<code>. options: [{pid, label, detail}]
  async createChoice({ fid, title, message, options }) { return createChoice({ fid, title, message, options }); },
  // Remove a manually recorded payment line entered by mistake (never a card/Stripe payment, a bill or a booking charge).
  async deletePayment({ id }) {
    const [p] = await sql`DELETE FROM payments WHERE id=${id} AND stripe_payment_intent IS NULL AND stripe_ref IS NULL
      AND booking_id IS NULL AND period_key IS NULL RETURNING id`;
    if (!p) throw fail('Only manually recorded payments can be deleted');
    return { ok: true };
  },
  async refund({ id }) {
    const [p] = await sql`SELECT * FROM payments WHERE id=${id} AND status='Paid'`;
    if (!p) throw fail('Payment not found');
    if (p.stripe_payment_intent) await stripe().refunds.create({ payment_intent: p.stripe_payment_intent });
    await sql`UPDATE payments SET status='Refunded' WHERE id=${id}`;
  },
  async saveSettings({ zelle, venmo }) {
    for (const [k, v] of Object.entries({ zelle, venmo })) {
      if (v === undefined) continue;
      await sql`INSERT INTO settings (key,value) VALUES (${k},${String(v).trim().slice(0, 120)}) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`;
    }
  },

  // ---------- messages ----------
  async send({ audience, channel, body }) {
    if (!body?.trim()) throw fail('Write a message first');
    let fams;
    if (audience === 'All families') fams = await sql`SELECT * FROM families`;
    else if (audience?.startsWith('age:')) fams = await sql`SELECT DISTINCT f.* FROM families f JOIN players p ON p.family_id=f.id
        WHERE (CASE WHEN p.age<=7 THEN '5-7' WHEN p.age<=10 THEN '8-10' ELSE '11-14' END) = ${audience.slice(4)}`;
    else if (audience === 'today') fams = await sql`SELECT DISTINCT f.* FROM families f JOIN bookings b ON b.family_id=f.id JOIN sessions s ON s.id=b.session_id
        WHERE s.date=(now() AT TIME ZONE 'America/Chicago')::date AND NOT s.cancelled`;
    else if (audience === 'regulars') fams = await sql`SELECT DISTINCT f.* FROM families f JOIN standing st ON st.family_id=f.id`;
    else if (audience?.startsWith('session:')) fams = await sql`SELECT DISTINCT f.* FROM families f JOIN bookings b ON b.family_id=f.id WHERE b.session_id=${Number(audience.slice(8))}`;
    else fams = await sql`SELECT * FROM families WHERE id=${Number(audience)}`;
    await Promise.all(fams.map((f) => notifyFamily(f, 'Message from HandsFree Soccer', body, channel)));
    const one = fams.length === 1 && !isNaN(Number(audience));
    await sql`INSERT INTO messages (direction,audience,channel,body,family_id) VALUES ('out',${one ? fams[0].parent : `${fams.length} families`},${channel},${body},${one ? fams[0].id : null})`;
    return { ok: true, sent: fams.length };
  },
  async remind({ fid }) {
    const due = await sql`SELECT id FROM payments WHERE family_id=${fid} AND status='Due' ORDER BY created_at`;
    if (!due.length) throw fail('This family has nothing due');
    for (const { id } of due) await collect(id, 'outside');
    return { ok: true, sent: due.length };
  },
  async addTask({ title }) { if (title) await sql`INSERT INTO tasks (title) VALUES (${title})`; },
  async toggleTask({ id }) { await sql`UPDATE tasks SET done = NOT done WHERE id=${id}`; },
  async readInbox() { await sql`UPDATE messages SET read=true WHERE direction='in' AND NOT read`; },
};
