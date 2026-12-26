// Texted links (no login needed, signed):
//   GET /api/pay?p=<paymentId>&t=..   -> Stripe Checkout for that exact amount
//   GET /api/pay?setup=<familyId>&t=..-> Stripe Checkout (setup mode) to save a card for automatic payments
import { sql } from './_lib/db.js';
import { checkMac, ensureCustomer, stripe } from './_lib/billing.js';

const go = (url) => new Response(null, { status: 303, headers: { location: url } });
const page = (msg) => new Response(`<!doctype html><meta name=viewport content="width=device-width"><body style="font-family:sans-serif;padding:40px;text-align:center"><img src="/logo.png" width=90><p>${msg}</p><a href="/">Go to HandsFree Soccer</a>`, { status: 200, headers: { 'content-type': 'text/html' } });

export async function GET(request) {
  const q = new URL(request.url).searchParams, base = process.env.APP_URL;
  const st = stripe();
  if (!st) return page('Card payments are not available right now.');
  if (q.get('p')) {
    const id = Number(q.get('p'));
    if (!checkMac('p' + id, q.get('t'))) return page('This payment link is not valid.');
    const [p] = await sql`SELECT * FROM payments WHERE id=${id}`;
    if (!p) return page('This payment could not be found.');
    if (p.status !== 'Due') return page('This payment is already taken care of. Thank you!');
    const [f] = await sql`SELECT * FROM families WHERE id=${p.family_id}`;
    const meta = { payment_id: String(p.id), family_id: String(f.id) };
    const s = await st.checkout.sessions.create({
      mode: 'payment', customer: await ensureCustomer(st, f),
      line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: p.amount_cents, product_data: { name: `HandsFree Soccer — ${p.item}` } } }],
      metadata: meta,
      payment_intent_data: { metadata: meta, ...(f.pay_method === 'card' && !f.stripe_pm ? { setup_future_usage: 'off_session' } : {}) },
      success_url: `${base}/?paid=1`, cancel_url: `${base}/?canceled=1`,
    });
    return go(s.url);
  }
  if (q.get('setup')) {
    const fid = Number(q.get('setup'));
    if (!checkMac('s' + fid, q.get('t'))) return page('This link is not valid.');
    const [f] = await sql`SELECT * FROM families WHERE id=${fid}`;
    if (!f) return page('Account not found.');
    const s = await st.checkout.sessions.create({
      mode: 'setup', customer: await ensureCustomer(st, f), payment_method_types: ['card'],
      metadata: { family_id: String(f.id), setup: '1' }, setup_intent_data: { metadata: { family_id: String(f.id) } },
      success_url: `${base}/?card=1`, cancel_url: `${base}/?canceled=1`,
    });
    return go(s.url);
  }
  return page('Missing link details.');
}
