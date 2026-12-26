// Stripe -> https://YOUR_DOMAIN/api/stripe-webhook
// Events: checkout.session.completed, charge.refunded (invoice.paid is ignored now — no monthly subscriptions)
import Stripe from 'stripe';
import { sql } from './_lib/db.js';
import { PACKAGES, money } from './_lib/catalog.js';
import { bookPlayer, addCredits } from './_lib/booking.js';
import { pkgPool, t12, dl } from './_lib/catalog.js';
import { migrate } from './_lib/migrate.js';
import { notifyFamily, notifyOwner } from './_lib/notify.js';
import { markPaid } from './_lib/billing.js';
import { alertNewReq } from './_lib/requests.js';
import { rentalPaid } from './_lib/rentals.js';
import { campPaid } from './_lib/camp.js';

export async function POST(request) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const raw = await request.text();
  let event;
  try { event = await stripe.webhooks.constructEventAsync(raw, request.headers.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET); }
  catch (e) { return new Response(`Bad signature: ${e.message}`, { status: 400 }); }

  const o = event.data.object;
  if (event.type === 'checkout.session.completed') {
    const m = o.metadata || {};
    if (o.mode === 'payment' && o.payment_status === 'paid' && m.camp_signup) await campPaid(Number(m.camp_signup), 'Card', o.payment_intent || o.id);
    else if (o.mode === 'payment' && o.payment_status === 'paid' && m.rental_invoice) await rentalPaid(Number(m.rental_invoice), 'Card', o.payment_intent || o.id, o.amount_total);
    else if (o.mode === 'setup' && m.family_id) await saveCard(stripe, Number(m.family_id), o.setup_intent);
    else if (o.mode === 'payment' && o.payment_status === 'paid' && m.payment_id) await paidBill(stripe, o);
    else if (o.mode === 'payment' && o.payment_status === 'paid' && m.pkg) { await saveEmail(Number(m.family_id), o.customer_details?.email); await credit(m, o.id, o.amount_total, o.payment_intent); }
  }
  if (event.type === 'charge.refunded' && o.payment_intent) {
    await sql`UPDATE payments SET status='Refunded' WHERE stripe_payment_intent=${o.payment_intent}`;
    await sql`UPDATE camp_signups SET status='Refunded' WHERE stripe_ref=${o.payment_intent}`;
  }
  return new Response('ok');
}

async function saveCard(stripe, fid, setupIntent) {
  const si = typeof setupIntent === 'string' ? await stripe.setupIntents.retrieve(setupIntent) : setupIntent;
  const pmId = typeof si.payment_method === 'string' ? si.payment_method : si.payment_method?.id;
  if (!pmId) return;
  const pm = await stripe.paymentMethods.retrieve(pmId);
  const label = pm.card ? `${pm.card.brand[0].toUpperCase() + pm.card.brand.slice(1)} •••• ${pm.card.last4}` : 'Card on file';
  const [f] = await sql`UPDATE families SET stripe_pm=${pmId}, card_label=${label}, pay_method='card' WHERE id=${fid} RETURNING *`;
  if (f) await notifyFamily(f, 'Card saved', `Thanks! Your ${label} is saved for automatic training payments.`);
}

async function paidBill(stripe, o) {
  const pi = typeof o.payment_intent === 'string' ? o.payment_intent : o.payment_intent?.id;
  const p = await markPaid(Number(o.metadata.payment_id), 'Card', pi, o.id);
  if (!p) return; // already handled (Stripe retry)
  const [f] = await sql`SELECT * FROM families WHERE id=${p.family_id}`;
  if (f.pay_method === 'card' && !f.stripe_pm && pi) try {
    const intent = await stripe.paymentIntents.retrieve(pi);
    if (intent.setup_future_usage && intent.payment_method) {
      const pm = await stripe.paymentMethods.retrieve(intent.payment_method);
      const label = pm.card ? `${pm.card.brand[0].toUpperCase() + pm.card.brand.slice(1)} •••• ${pm.card.last4}` : 'Card on file';
      await sql`UPDATE families SET stripe_pm=${pm.id}, card_label=${label} WHERE id=${f.id}`;
    }
  } catch (e) { console.error('save card from payment', e.message); }
  await notifyFamily(f, 'Payment received', `Thanks! We received your ${money(p.amount_cents)} payment for ${p.item}.`);
  await notifyOwner(`Payment received: ${money(p.amount_cents)} from ${f.parent}`, [`${f.parent} paid ${money(p.amount_cents)} by card for ${p.item}.`]);
}

// Full-group reservation ($150): the session is closed to everyone else; the organizer's player is booked
// and the coach adds the rest of the group from the session roster.
async function reserveTeam(fid, sid, pid, amount) {
  const [f] = await sql`SELECT * FROM families WHERE id=${fid}`;
  const [s] = await sql`UPDATE sessions SET team_fid=${fid} WHERE id=${sid} AND NOT cancelled AND team_fid IS NULL
    AND NOT EXISTS (SELECT 1 FROM bookings WHERE session_id=${sid} AND family_id<>${fid}) RETURNING *, to_char(date,'YYYY-MM-DD') AS d`;
  const contact = [f.phone ? `Phone: ${f.phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3')}` : '', f.email ? `Email: ${f.email}` : ''];
  if (!s) {
    await notifyOwner(`Paid for full group but session was taken: ${f.parent}`, [`${f.parent} paid ${money(amount)} by card to reserve a full Speed & Agility group, but another family booked that session first.`, 'Please reach out to pick another time or refund the payment in Stripe.', ...contact]);
    return notifyFamily(f, 'Payment received', `Payment received, but that session was booked by another family before checkout finished. Coach Omeiza will contact you to pick another time.`);
  }
  try { await bookPlayer(fid, sid, pid, { mode: 'free', notify: false, byOwner: true }); } catch (e) { console.error('team book', e.message); }
  await notifyFamily(f, 'Full group reserved', `Your private Speed & Agility group is reserved for ${dl(s.d)} at ${t12(s.time)} (up to ${s.cap} players). Reply with the names and ages of the other players so Coach Omeiza can add them to the roster.`);
  await notifyOwner(`Full group reserved: ${f.parent}, ${dl(s.d)} ${t12(s.time)}`, [`${f.parent} paid ${money(amount)} by card for a private Speed & Agility group on ${dl(s.d)} at ${t12(s.time)} (up to ${s.cap} players).`, 'The session is now closed to other families. Add the rest of their players from the session roster.', ...contact]);
}

async function credit(meta, ref, amount, pi) {
  const p = PACKAGES[meta.pkg]; const fid = Number(meta.family_id);
  if (!p || !fid) return;
  // Idempotent: stripe_ref is UNIQUE, so retries from Stripe do nothing
  const ins = await sql`INSERT INTO payments (family_id,item,amount_cents,status,method,stripe_ref,stripe_payment_intent)
    VALUES (${fid},${p.name},${amount},'Paid','Card',${ref},${pi}) ON CONFLICT (stripe_ref) DO NOTHING RETURNING id`;
  if (!ins.length) return;
  await migrate();
  if (p.team) return reserveTeam(fid, Number(meta.sid), Number(meta.pid), amount);
  if (p.credits) await addCredits(fid, pkgPool(p), p.credits);
  if (meta.sid && meta.pid) {
    try { await bookPlayer(fid, Number(meta.sid), Number(meta.pid), { mode: 'credit', paidNote: `paid ${money(amount)} by card (${p.name})` }); }
    catch (e) {
      const [f] = await sql`SELECT * FROM families WHERE id=${fid}`;
      await notifyFamily(f, 'Payment received', `Payment received, but that session filled up. Your credit is saved — pick another time at ${process.env.APP_URL}`);
      await notifyOwner(`Paid but session was full: ${f.parent}`, [`${f.parent} paid ${money(amount)} by card for ${p.name}, but the session filled before checkout finished.`, 'The credit is saved on their account. You may want to reach out to help them pick another time.', f.phone ? `Phone: ${f.phone}` : '', f.email ? `Email: ${f.email}` : '']);
    }
  } else if (meta.req) {
    await sql`UPDATE time_requests SET status='open' WHERE id=${Number(meta.req)} AND status='unpaid'`;
    await alertNewReq(Number(meta.req), `Paid ${money(amount)} by card for the ${p.name}.`);
  } else {
    const [f] = await sql`SELECT * FROM families WHERE id=${fid}`;
    await notifyOwner(`Package purchased: ${p.name}, ${f.parent}`, [`${f.parent} bought the ${p.name} (${money(amount)}) by card.`, `Credits added: ${p.credits}${p.private ? ' (1-on-1)' : p.speed ? ' (Speed & Agility)' : ''}`, f.phone ? `Phone: ${f.phone}` : '', f.email ? `Email: ${f.email}` : '']);
    await notifyFamily(f, 'Payment received', `Thanks! ${p.credits} ${p.private ? '1-on-1 ' : p.speed ? 'Speed & Agility ' : ''}session credit${p.credits > 1 ? 's were' : ' was'} added to your account. Book at ${process.env.APP_URL}`);
  }
}

// Families who checked out without an email: keep the one they typed into Stripe Checkout
async function saveEmail(fid, email) {
  email = String(email || '').trim().toLowerCase();
  if (!fid || !email) return;
  try { await sql`UPDATE families SET email=${email} WHERE id=${fid} AND email IS NULL AND NOT EXISTS (SELECT 1 FROM families WHERE email=${email})`; }
  catch (e) { console.error('save email', e.message); }
}
