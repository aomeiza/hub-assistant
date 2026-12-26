// POST {pkg, sid?, pid?} -> {url} Stripe Checkout for a package (logged-in parent).
// POST {pkg, sid?, guest:{parent, phone, email?, kid, age, sms, waiver}} -> same, no login needed.
//   New families are created (and logged in); returning families (same phone/email) get the purchase on their account.
//   sid = book that session automatically after paying.
import { sql } from './_lib/db.js';
import { json, err, getUser, sign, setCookie } from './_lib/http.js';
import { cleanReq, addReq } from './_lib/requests.js';
import { PACKAGES, normPhone, fitsAge, poolOf, pkgPool } from './_lib/catalog.js';
import { migrate } from './_lib/migrate.js';
import { ensureCustomer, stripe } from './_lib/billing.js';
import { surveyDone, SURVEY_MSG } from './_lib/survey.js';

const isEmail = (s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);

export async function POST(request) {
  const u = getUser(request);
  const b = await request.json().catch(() => ({}));
  const p = PACKAGES[b.pkg]; if (!p) return err('Unknown package');
  const st = stripe(); if (!st) return err('Card payments are not set up yet', 503);
  await migrate();
  if (p.team && !b.sid) return err('Pick a Speed & Agility session to reserve for your group');
  let f, pid = b.pid ? Number(b.pid) : null, cookie = null;
  const sid = b.sid ? Number(b.sid) : null;
  let sess = null;
  if (sid) {
    [sess] = await sql`SELECT s.*, (SELECT count(*)::int FROM bookings x WHERE x.session_id=s.id) AS n FROM sessions s WHERE s.id=${sid} AND NOT s.cancelled`;
    if (!sess) return err('That session is no longer available');
    const sp = poolOf(sess.kind), pp = pkgPool(p);
    if (sp !== pp) return err(sp === 'private' ? 'Please choose the 1-on-1 session option' : sp === 'speed' ? 'Please choose the Speed & Agility option for this session' : pp === 'speed' ? 'That option is for Speed & Agility sessions only' : '1-on-1 credits are for private sessions only');
    if (sess.team_fid) return err('This session is reserved for a private group. Please pick another time.');
    if (p.team && sess.n > 0) return err('Players have already booked this session, so the full group can’t be reserved. Pick an open Speed & Agility time, or book individual spots at $20.');
    if (sess.n >= sess.cap) return err('Sorry — that session just filled up. Please pick another time.');
  }

  const booking = !!(sid || b.request); // first booking needs the questionnaire; buying a pack alone does not
  const survey = () => json({ error: SURVEY_MSG, need: 'survey' }, 409);
  if (u?.role === 'parent') {
    [f] = await sql`SELECT * FROM families WHERE id=${u.fid}`;
    if (booking && f && !(await surveyDone({ fid: f.id }))) return survey();
  } else {
    const g = b.guest || {};
    const parent = String(g.parent || '').trim(), kid = String(g.kid || '').trim(), age = Number(g.age);
    const phone = normPhone(g.phone), email = String(g.email || '').trim().toLowerCase() || null;
    if (!parent) return err("Please enter the parent or guardian's name");
    if (!phone) return err('Please enter a 10-digit mobile number');
    if (email && !isEmail(email)) return err('That email doesn\'t look right — fix it or leave it blank');
    if (!kid || !(age >= 5 && age <= 14)) return err("Please enter your player's name and age (5–14)");
    if (!g.waiver) return err('Please agree to the participation waiver');
    if (sess && !fitsAge(age, sess.age_group)) return err(`That session is for a different age group than ${kid} (${age}). Please pick another time.`);
    await migrate();
    [f] = await sql`SELECT * FROM families WHERE phone=${phone} OR phone2=${phone} ORDER BY (phone=${phone}) DESC LIMIT 1`;
    if (!f && email) [f] = await sql`SELECT * FROM families WHERE email=${email}`;
    if (booking && !(await surveyDone({ fid: f?.id ?? null, phone, email }))) return survey();
    if (!f) {
      try {
        [f] = await sql`INSERT INTO families (parent,email,phone,sms_opt_in,waiver,waiver_signed_at,waiver_name)
          VALUES (${parent},${email},${phone},${!!g.sms},true,now(),${parent}) RETURNING *`;
      } catch { return err('That phone or email is already registered — please log in'); }
      cookie = setCookie(sign({ role: 'parent', fid: f.id }));
      await sql`UPDATE questionnaires SET family_id=${f.id} WHERE family_id IS NULL AND (phone=${phone} OR (${email}::text IS NOT NULL AND lower(email)=${email}))`.catch(() => {});
    } else {
      if (!f.waiver) await sql`UPDATE families SET waiver=true, waiver_signed_at=now(), waiver_name=${parent} WHERE id=${f.id}`;
      if (!f.email && email) await sql`UPDATE families SET email=${email} WHERE id=${f.id} AND NOT EXISTS (SELECT 1 FROM families WHERE email=${email})`;
    }
    const [pl] = await sql`SELECT * FROM players WHERE family_id=${f.id} AND lower(name)=lower(${kid})`;
    pid = pl ? pl.id : (await sql`INSERT INTO players (family_id,name,age) VALUES (${f.id},${kid},${age}) RETURNING id`)[0].id;
  }

  let reqId = null;
  if (p.private && !sid && b.request) {
    const r = cleanReq(b.request);
    if (!r) return err('Pick at least one day and one time that work for the 1-on-1 (or add a note)');
    if (pid) { const [pl] = await sql`SELECT id FROM players WHERE id=${pid} AND family_id=${f.id}`; if (!pl) pid = null; }
    reqId = await addReq(f.id, pid, r, 'unpaid');
  }

  if (sess) {
    const [pl] = await sql`SELECT * FROM players WHERE id=${pid} AND family_id=${f.id}`;
    if (!pl) return err('Player not found');
    if (!fitsAge(pl.age, sess.age_group)) return err(`That session is for a different age group than ${pl.name} (${pl.age}). Please pick another time.`);
    const [dup] = await sql`SELECT 1 FROM bookings WHERE session_id=${sid} AND player_id=${pid}`;
    if (dup) return err(`${pl.name} is already booked in that session`);
  }

  const customer = await ensureCustomer(st, f);
  const meta = { family_id: String(f.id), pkg: b.pkg, ...(sid && pid ? { sid: String(sid), pid: String(pid) } : {}), ...(reqId ? { req: String(reqId) } : {}) };
  const s = await st.checkout.sessions.create({
    mode: 'payment', customer,
    line_items: [p.price && process.env.STRIPE_USE_PRICE_IDS !== 'false'
      ? { quantity: 1, price: p.price }
      : { quantity: 1, price_data: { currency: 'usd', unit_amount: p.amount, product_data: { name: `HandsFree Soccer — ${p.name}` } } }],
    metadata: meta, payment_intent_data: { metadata: meta },
    allow_promotion_codes: true,
    success_url: `${process.env.APP_URL}/?paid=1`, cancel_url: `${process.env.APP_URL}/?canceled=1`,
  });
  return json({ url: s.url }, 200, cookie ? { 'set-cookie': cookie } : {});
}
