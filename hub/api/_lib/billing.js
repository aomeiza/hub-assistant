// Custom-rate billing + collecting money three ways: saved card, texted pay link, or Zelle/Venmo reminder.
import crypto from 'node:crypto';
import Stripe from 'stripe';
import { sql } from './db.js';
import { notifyFamily, notifyOwner } from './notify.js';
import { money, dl } from './catalog.js';
import { today } from './booking.js';
import { migrate } from './migrate.js';
import { settleChoice } from './choices.js';

const SECRET = () => process.env.SESSION_SECRET || 'dev-secret';
export const mac = (s) => crypto.createHmac('sha256', SECRET()).update(s).digest('base64url').slice(0, 22);
export const checkMac = (s, t) => { const g = mac(s); return !!t && t.length === g.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(g)); };
export const payUrl = (id) => `${process.env.APP_URL}/api/pay?p=${id}&t=${mac('p' + id)}`;
export const setupUrl = (fid) => `${process.env.APP_URL}/api/pay?setup=${fid}&t=${mac('s' + fid)}`;
export const stripe = () => (process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null);

export async function getSettings() {
  const rows = await sql`SELECT key, value FROM settings`;
  return { zelle: '469-288-2265 (HandsFree Soccer Academy LLC)', venmo: 'handsfree', ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}
export async function ensureCustomer(st, f) {
  if (f.stripe_customer) return f.stripe_customer;
  const c = await st.customers.create({ email: f.email || undefined, name: f.parent, phone: f.phone ? '+1' + f.phone : undefined, metadata: { family_id: String(f.id) } });
  await sql`UPDATE families SET stripe_customer=${c.id} WHERE id=${f.id}`;
  return c.id;
}
// Custom charges can include session credits, added once when the charge is paid (any method).
let colsReady = false;
export async function ensurePayCols() {
  if (colsReady) return;
  await sql`ALTER TABLE payments ADD COLUMN IF NOT EXISTS grant_credits INT NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE payments ADD COLUMN IF NOT EXISTS grant_pcredits INT NOT NULL DEFAULT 0`;
  colsReady = true;
}
export async function markPaid(id, method, pi = null, ref = null) {
  await ensurePayCols();
  const p = await markPaidRow(id, method, pi, ref);
  if (p && (p.grant_credits > 0 || p.grant_pcredits > 0))
    await sql`UPDATE families SET credits=credits+${p.grant_credits}, private_credits=private_credits+${p.grant_pcredits} WHERE id=${p.family_id}`;
  if (p) await settleChoice(p.id);   // paid one option on a /choose page -> drop the other unpaid options
  return p;
}
async function markPaidRow(id, method, pi, ref) {
  const [p] = await sql`UPDATE payments SET status='Paid', method=${method}, stripe_payment_intent=COALESCE(${pi},stripe_payment_intent),
    stripe_ref=COALESCE(${ref},stripe_ref) WHERE id=${id} AND status='Due' RETURNING *`;
  return p;
}

function zelleVenmo(s) {
  const parts = [];
  if (s.zelle) parts.push(`Zelle: ${s.zelle}`);
  if (s.venmo) parts.push(`Venmo: ${s.venmo.startsWith('@') ? s.venmo : '@' + s.venmo}`);
  return parts.join(' or ');
}

// Collect a Due payment. how = 'card' | 'link' | 'outside' (default: the family's pay method)
export async function collect(id, how) {
  const [p] = await sql`SELECT * FROM payments WHERE id=${id}`;
  if (!p || p.status !== 'Due') return { ok: false, reason: 'not due' };
  const [f] = await sql`SELECT * FROM families WHERE id=${p.family_id}`;
  how = how || f.pay_method;
  const amt = money(p.amount_cents);
  let note = '';
  if (how === 'card') {
    const st = stripe();
    if (!st || !f.stripe_pm) how = 'link';
    else {
      try {
        const pi = await st.paymentIntents.create({
          amount: p.amount_cents, currency: 'usd', customer: await ensureCustomer(st, f), payment_method: f.stripe_pm,
          off_session: true, confirm: true, description: `HandsFree Soccer — ${p.item}`, metadata: { payment_id: String(p.id), family_id: String(f.id) },
        });
        if (pi.status === 'succeeded') {
          await markPaid(p.id, 'Card', pi.id, pi.id);
          await notifyFamily(f, 'Payment received', `Thanks! ${amt} for ${p.item} was charged to your card on file.`);
          return { ok: true, charged: true };
        }
        note = 'Your card needs attention. ';
      } catch (e) { console.error('charge failed', e.message); note = "We couldn't charge your card on file. "; }
      how = 'link';
    }
  }
  const s = await getSettings();
  const zv = zelleVenmo(s);
  const body = how === 'outside' && zv
    ? `${note}Your payment of ${amt} for ${p.item} is due. Pay by ${zv}. Or pay by card: ${payUrl(p.id)}`
    : `${note}Your payment of ${amt} for ${p.item} is due. Pay securely here: ${payUrl(p.id)}${zv ? ` (or by ${zv})` : ''}`;
  await notifyFamily(f, 'Payment due — HandsFree Soccer', body);
  await sql`UPDATE payments SET last_notice=now() WHERE id=${p.id}`;
  return { ok: true, sent: how, failed: !!note && f.pay_method === 'card' };
}

const fmt = (d) => dl(d).replace(/^\w+, /, '');
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const mondayOf = (d) => { const x = new Date(d + 'T12:00:00Z'); return addDays(d, -((x.getUTCDay() + 6) % 7)); };

// Create the bill for one family for the period containing `day` (or, per-session: all unbilled past sessions).
export async function billFamily(f, day = today(), { force = false } = {}) {
  if (f.rate_cents == null) return null;
  let item, amount, key, ids = null;
  if (f.rate_period === 'month') {
    const m = new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    item = `Monthly training — ${m}`; amount = f.rate_cents; key = 'm:' + day.slice(0, 7);
  } else if (f.rate_period === 'week') {
    const mon = mondayOf(day);
    item = `Weekly training — week of ${fmt(mon)}`; amount = f.rate_cents; key = 'w:' + mon;
  } else {
    const rows = await sql`SELECT b.id, to_char(s.date,'YYYY-MM-DD') AS d FROM bookings b JOIN sessions s ON s.id=b.session_id
      WHERE b.family_id=${f.id} AND b.pay='plan' AND NOT b.billed AND NOT s.cancelled AND s.date < ${day}::date ORDER BY s.date`;
    if (!rows.length) return null;
    ids = rows.map((r) => r.id);
    item = `${rows.length} session${rows.length > 1 ? 's' : ''} (${fmt(rows[0].d)}${rows.length > 1 ? '–' + fmt(rows.at(-1).d) : ''}) × ${money(f.rate_cents)}`;
    amount = rows.length * f.rate_cents; key = (force ? 'x:' : 's:') + day + (force ? ':' + Date.now() : '');
  }
  const [p] = await sql`INSERT INTO payments (family_id,item,amount_cents,status,period_key) VALUES (${f.id},${item},${amount},'Due',${key})
    ON CONFLICT (family_id, period_key) DO NOTHING RETURNING id`;
  if (!p) return null;
  if (ids) await sql`UPDATE bookings SET billed=true WHERE id = ANY(${ids}::int[])`;
  return p.id;
}

// Daily: monthly families on their bill day; weekly + per-session families on Mondays. Then collect.
export async function runBilling(day = today()) {
  const dow = new Date(day + 'T12:00:00Z').getUTCDay(), dom = +day.slice(8, 10);
  await migrate();
  const fams = await sql`SELECT * FROM families WHERE rate_cents IS NOT NULL AND NOT no_bill`;
  const created = [];
  for (const f of fams) {
    if (f.bill_start && day < ymd(f.bill_start)) continue;               // plan starts later (prepaid until then)
    if (f.bill_after && f.bill_start) { const id = await billPlan(f, day); if (id) created.push(id); continue; }
    if (f.bill_after) { const id = await billBlock(f, day); if (id) created.push(id); continue; }
    const due = f.rate_period === 'month' ? f.bill_day === dom : dow === 1;
    if (!due) continue;
    const id = await billFamily(f, day);
    if (id) created.push(id);
  }
  // Owner-only: new bills and still-unpaid bills go to the owner (text + email). Nothing is sent to families.
  const line = (p) => `- ${p.parent}: ${money(p.amount_cents)} for ${p.item}. Pay link: ${payUrl(p.id)}`;
  if (created.length) {
    const rows = await sql`SELECT p.*, f.parent FROM payments p JOIN families f ON f.id=p.family_id WHERE p.id = ANY(${created}::int[]) ORDER BY f.parent`;
    await notifyOwner(`${rows.length} new bill${rows.length > 1 ? 's' : ''} ready (not sent to families)`, [...rows.map(line), '', 'Nothing was sent to these families. Send a link from Payments, or ask your assistant.']);
    await sql`UPDATE payments SET last_notice=now() WHERE id = ANY(${created}::int[])`;
  }
  const old = await sql`SELECT p.*, f.parent FROM payments p JOIN families f ON f.id=p.family_id WHERE p.status='Due' AND p.last_notice IS NOT NULL
    AND p.last_notice < now() - interval '3 days' AND p.created_at > now() - interval '9 days' ORDER BY f.parent`;
  if (old.length) {
    await notifyOwner(`Still unpaid: ${old.length} bill${old.length > 1 ? 's' : ''}`, [...old.map(line), '', 'No reminder was sent to these families.']);
    await sql`UPDATE payments SET last_notice=now() WHERE id = ANY(${old.map((p) => p.id)}::int[])`;
  }
  return { billed: created.length, reminders: old.length };
}

// ---------- Session plans: "pay $X for every N sessions" ----------
// families.bill_after = N, rate_cents = price of N sessions, bill_start = date sessions are counted from,
// bill_covered = sessions already paid for at bill_start (default N). A session = a day with any of the family's
// 'plan' bookings (siblings the same day count once). The next bill is created the day after the last covered session.
const ymd = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));
export async function planStatus(f, day = today()) {
  const start = ymd(f.bill_start);
  const [{ used }] = await sql`SELECT count(DISTINCT s.date)::int AS used FROM bookings b JOIN sessions s ON s.id=b.session_id
    WHERE b.family_id=${f.id} AND b.pay='plan' AND NOT s.cancelled AND s.date >= ${start}::date AND s.date < ${day}::date`;
  const up = await sql`SELECT DISTINCT to_char(s.date,'YYYY-MM-DD') AS d FROM bookings b JOIN sessions s ON s.id=b.session_id
    WHERE b.family_id=${f.id} AND b.pay='plan' AND NOT s.cancelled AND s.date >= ${day}::date ORDER BY 1`;
  const blocks = await sql`SELECT status, amount_cents FROM payments WHERE family_id=${f.id} AND period_key LIKE 'plan:%' AND status IN ('Paid','Due')`;
  const covered = (f.bill_covered ?? f.bill_after) + blocks.length * f.bill_after, left = covered - used;
  // the session day that uses up the last covered session (the bill goes out the day after it)
  const lastCovered = left > 0 ? up.map((r) => r.d)[left - 1] || null : null;
  return { every: f.bill_after, start, used, covered, left, lastCovered, upcoming: start > day, due: blocks.filter((b) => b.status === 'Due').length };
}
export async function billPlan(f, day = today(), { force = false } = {}) {
  if (!f.bill_after || !f.bill_start || f.rate_cents == null || f.no_bill) return null;
  const st = await planStatus(f, day);
  if (st.upcoming && !force) return null;
  if (st.left > 0 && !force) return null;
  const item = `Training — next ${f.bill_after} sessions`;
  const [p] = await sql`INSERT INTO payments (family_id,item,amount_cents,status,period_key) VALUES (${f.id},${item},${f.rate_cents},'Due',${'plan:' + st.covered + (force ? ':' + Date.now() : '')})
    ON CONFLICT (family_id, period_key) DO NOTHING RETURNING id`;
  return p?.id || null;
}

// Session-block billing (families.bill_after = N, e.g. 4 or 8): one bill of rate_cents covers the family's next N session days.
// The next bill is only made once the last covered session day has passed AND the next N session days are booked.
// A "session day" is a date with any of the family's group/homeschool plan bookings (all kids that day count as one).
export const blockDays = async (fid) => sql`SELECT to_char(s.date,'YYYY-MM-DD') AS d, bool_and(b.billed) AS billed, array_agg(b.id) AS ids
  FROM bookings b JOIN sessions s ON s.id=b.session_id
  WHERE b.family_id=${fid} AND b.pay='plan' AND NOT s.cancelled AND s.kind IN ('group','homeschool') GROUP BY s.date ORDER BY s.date`;
export async function billBlock(f, day = today()) {
  const n = f.bill_after; if (!n || f.rate_cents == null) return null;
  const days = await blockDays(f.id);
  const lastBilled = days.filter((x) => x.billed).at(-1)?.d || null;
  if (lastBilled && lastBilled >= day) return null;                       // current block still running
  const next = days.filter((x) => !x.billed && (!lastBilled || x.d > lastBilled) && x.d >= (lastBilled ? '0' : day)).slice(0, n);
  if (next.length < n) return null;                                       // wait until the next block is booked
  const kids = (await sql`SELECT DISTINCT p.name FROM bookings b JOIN players p ON p.id=b.player_id WHERE b.id = ANY(${next.flatMap((x) => x.ids)}::int[]) ORDER BY 1`).map((r) => r.name);
  const item = `${n} sessions — ${next.map((x) => fmt(x.d)).join(', ')}${kids.length ? ` (${kids.join(', ')})` : ''}`;
  const [p] = await sql`INSERT INTO payments (family_id,item,amount_cents,status,period_key) VALUES (${f.id},${item},${f.rate_cents},'Due',${'blk:' + next[0].d})
    ON CONFLICT (family_id, period_key) DO NOTHING RETURNING id`;
  if (!p) return null;
  await sql`UPDATE bookings SET billed=true WHERE id = ANY(${next.flatMap((x) => x.ids)}::int[])`;
  return p.id;
}
