// Public facility-rental endpoints (no login).
// GET  ?rates=1                    -> public rate card
// GET  ?i=ID&t=TOKEN               -> invoice + agreement
// POST {op:'sign', i, t, name, org, agree}
// POST {op:'pay',  i, t}           -> {url} Stripe Checkout (agreement must be signed first)
// POST {op:'request', name, phone, email, kind, date, start, hours, guests, note}
import { json, err } from './_lib/http.js';
import { stripe } from './_lib/billing.js';
import { publicInvoice, signInvoice, checkInv, rentalRequest, publicRates, TERMS, TERMS_VERSION } from './_lib/rentals.js';

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  try {
    if (q.get('rates')) return json({ rates: await publicRates(), terms: TERMS, version: TERMS_VERSION });
    const id = Number(q.get('i'));
    if (!id || !checkInv(id, q.get('t'))) return err('This rental link is not valid', 404);
    const inv = await publicInvoice(id);
    return inv ? json(inv) : err('Invoice not found', 404);
  } catch (e) { console.error(e); return err('Something went wrong', 500); }
}

export async function POST(request) {
  const b = await request.json().catch(() => ({}));
  try {
    if (b.op === 'request') return json(await rentalRequest(b));
    const id = Number(b.i);
    if (!id || !checkInv(id, b.t)) return err('This rental link is not valid', 404);
    if (b.op === 'sign') return json(await signInvoice(id, b, (request.headers.get('x-forwarded-for') || '').split(',')[0].trim()));
    if (b.op === 'pay') {
      const inv = await publicInvoice(id);
      if (!inv) return err('Invoice not found', 404);
      if (inv.status !== 'Due') return err('This invoice is already taken care of. Thank you!');
      if (!inv.signed) return err('Please sign the rental agreement first');
      const st = stripe(); if (!st) return err('Card payments are not available right now', 503);
      const base = process.env.APP_URL, back = `${base}/rent.html?i=${id}&t=${encodeURIComponent(b.t)}`;
      const s = await st.checkout.sessions.create({
        mode: 'payment',
        line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: Math.round(inv.amount * 100), product_data: { name: `HandsFree Soccer facility rental — ${inv.renter}`, description: inv.desc.slice(0, 250) } } }],
        metadata: { rental_invoice: String(id) }, payment_intent_data: { metadata: { rental_invoice: String(id) } },
        success_url: `${back}&paid=1`, cancel_url: back,
      });
      return json({ url: s.url });
    }
    return err('Unknown request');
  } catch (e) { console.error(e); return err(e.expose ? e.message : 'Something went wrong', e.status || 500); }
}
