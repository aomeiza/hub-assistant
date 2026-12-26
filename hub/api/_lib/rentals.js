// Facility rentals: rates, renters, bookings that block the space, invoices with a signed agreement + pay link.
import { sql } from './db.js';
import { mac, checkMac, getSettings } from './billing.js';
import { sendEmail, sendSMS, notifyOwner } from './notify.js';
import { money, dl, t12, normPhone } from './catalog.js';

export const TERMS_VERSION = '2026-11-02';
export const TERMS = [
  ['Use of the space', 'The renter may use the HandsFree Soccer Academy indoor training space (about 1,300 sq ft of turf, McKinney, TX) only during the reserved time. Arrival and setup happen inside the reserved time unless agreed otherwise. The space fits one group at a time: small-sided play up to 4v4, about 10–12 players for training, or up to about 20 guests for a party or event.'],
  ['Supervision', 'The renter is responsible for the conduct and safety of everyone they bring, including players, parents, guests and staff. Children must be supervised by an adult from the renter\'s group at all times.'],
  ['Facility rules', 'Turf shoes, flats or clean sneakers only — no metal cleats or outdoor-muddy shoes. No gum, glitter, confetti, silly string, open flames, alcohol, smoking or vaping. Food and drinks (other than water) stay in the area chosen by HandsFree Soccer, not on the turf. No tape, nails or adhesives on walls, nets or turf. Music at a reasonable volume.'],
  ['Equipment and damage', 'The renter may use goals, balls and cones only as directed and must return them where they were found. The renter is responsible for any damage, loss or extra cleaning caused by their group beyond normal wear, and agrees to pay the reasonable cost of repair, replacement or cleaning.'],
  ['Clean-up', 'Leave the space as you found it: trash bagged, equipment put away, spills wiped. Parties and events that need extra cleaning may be charged a cleaning fee of up to $75.'],
  ['Payment', 'Payment is due before the rental starts, by card through the payment link, Zelle or Venmo. Reservations are not final until paid. Recurring renters pay for each billing period in advance.'],
  ['Cancellations and changes', 'Cancel or reschedule at least 48 hours before the start time for a full credit or refund. Cancellations within 48 hours, or no-shows, are not refunded. Parties and events cancelled less than 7 days ahead are not refunded but may be rescheduled once within 60 days if space is available. If HandsFree Soccer must cancel (for example a power outage or emergency), you receive a full refund or a new time.'],
  ['Assumption of risk and release', 'Soccer, training and active play involve a risk of injury. The renter, for themselves and on behalf of everyone in their group, voluntarily assumes those risks and releases HandsFree Soccer Academy LLC, its owners, coaches and staff from claims for injury, loss or damage arising from use of the space, except where caused by HandsFree Soccer\'s gross negligence or willful misconduct.'],
  ['Indemnity and insurance', 'The renter agrees to indemnify and hold harmless HandsFree Soccer Academy LLC from claims made by members of the renter\'s group arising from the rental. Clubs, teams and coaches should carry their own general liability insurance and provide a certificate on request. The renter is responsible for any waivers their own organization requires from its participants.'],
  ['Conduct and ending a rental', 'HandsFree Soccer may end a rental early, without refund, for unsafe behavior, rule violations or damage to the facility.'],
  ['Agreement', 'By typing their name and checking the box, the renter agrees to these terms for this rental and any future rentals billed under the same agreement version. This agreement is governed by the laws of the State of Texas.'],
];

// Suggested defaults (owner can edit every rate in Rentals > Rates).
const DEFAULT_RATES = [
  ['Coach rental', 3500, 'hour', 'Standard hourly rate for coaches and trainers'],
  ['Birthday party (2 hours)', 17500, 'flat', 'Up to 20 guests, 2 hours of turf time plus 30 minutes for setup and clean-up'],
  ['Extra party hour', 7500, 'hour', 'Add-on hour for parties and events'],
  ['Half-day event (4 hours)', 25000, 'flat', 'Clinics, camps, team parties, photo shoots'],
  ['Full-day event (up to 8 hours)', 45000, 'flat', 'Tournaments-style days, camps, private events'],
];
let ready = false;
export async function ensureRent() {
  if (ready) return;
  await sql`CREATE TABLE IF NOT EXISTS rental_rates (id SERIAL PRIMARY KEY, name TEXT NOT NULL, cents INT NOT NULL, unit TEXT NOT NULL DEFAULT 'hour', note TEXT, public BOOLEAN NOT NULL DEFAULT TRUE, active BOOLEAN NOT NULL DEFAULT TRUE)`;
  await sql`CREATE TABLE IF NOT EXISTS renters (id SERIAL PRIMARY KEY, name TEXT NOT NULL, contact TEXT, phone TEXT, email TEXT, rate_id INT, custom_cents INT, custom_unit TEXT, notes TEXT, signed_name TEXT, signed_at TIMESTAMPTZ, signed_version TEXT, created_at TIMESTAMPTZ DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS rental_invoices (id SERIAL PRIMARY KEY, renter_id INT REFERENCES renters(id) ON DELETE CASCADE, description TEXT NOT NULL, amount_cents INT NOT NULL, status TEXT NOT NULL DEFAULT 'Due', method TEXT, paid_at TIMESTAMPTZ, signed_name TEXT, signed_org TEXT, signed_at TIMESTAMPTZ, signed_ip TEXT, signed_version TEXT, stripe_ref TEXT, created_at TIMESTAMPTZ DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS rentals (id SERIAL PRIMARY KEY, renter_id INT REFERENCES renters(id) ON DELETE CASCADE, invoice_id INT REFERENCES rental_invoices(id) ON DELETE SET NULL, date DATE NOT NULL, start TEXT NOT NULL, minutes INT NOT NULL, label TEXT, cancelled BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS rental_requests (id SERIAL PRIMARY KEY, name TEXT, phone TEXT, email TEXT, kind TEXT, date TEXT, start TEXT, hours TEXT, guests TEXT, note TEXT, status TEXT NOT NULL DEFAULT 'open', created_at TIMESTAMPTZ DEFAULT now())`;
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM rental_rates`;
  if (!n) for (const [name, cents, unit, note] of DEFAULT_RATES) await sql`INSERT INTO rental_rates (name, cents, unit, note) VALUES (${name}, ${cents}, ${unit}, ${note})`;
  const [fc] = await sql`SELECT id FROM renters WHERE name ILIKE 'FC Allen%'`;
  if (!fc) await sql`INSERT INTO renters (name, contact, custom_cents, custom_unit, notes) VALUES ('FC Allen', 'Gill', 2500, 'hour', 'Agreed rate $25/hour per team. U7 and U8 one hour each (5:30–6:30 and 6:30–7:30).')`;
  ready = true;
}

const fail = (m) => Object.assign(new Error(m), { expose: true, status: 400 });
export const invUrl = (id) => `${process.env.APP_URL || 'https://hub.handsfreesoccer.com'}/rent.html?i=${id}&t=${mac('r' + id)}`;
export const checkInv = (id, t) => checkMac('r' + id, t);
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const span = (start, minutes) => `${t12(start)}–${t12(fromMin(toMin(start) + minutes))}`;
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export async function rentalState() {
  await ensureRent();
  const rates = await sql`SELECT * FROM rental_rates WHERE active ORDER BY id`;
  const renters = await sql`SELECT * FROM renters ORDER BY name`;
  const invoices = await sql`SELECT * FROM rental_invoices WHERE created_at > now() - interval '120 days' OR status='Due' ORDER BY id DESC`;
  const rentals = await sql`SELECT id, renter_id, invoice_id, to_char(date,'YYYY-MM-DD') AS date, start, minutes, label FROM rentals WHERE NOT cancelled AND date >= current_date - 30 ORDER BY date, start`;
  const requests = await sql`SELECT * FROM rental_requests WHERE status='open' ORDER BY id DESC`;
  return {
    rates: rates.map((r) => ({ id: r.id, name: r.name, amt: r.cents / 100, unit: r.unit, note: r.note || '', pub: r.public })),
    renters: renters.map((r) => ({ id: r.id, name: r.name, contact: r.contact || '', phone: r.phone || '', email: r.email || '', rate: r.rate_id, camt: r.custom_cents != null ? r.custom_cents / 100 : null, cunit: r.custom_unit || 'hour', notes: r.notes || '', signed: r.signed_at ? `${r.signed_name} · ${new Date(r.signed_at).toLocaleDateString('en-US')}` : '' })),
    invoices: invoices.map((i) => ({ id: i.id, rid: i.renter_id, desc: i.description, amt: i.amount_cents / 100, st: i.status, m: i.method || '', signed: i.signed_at ? `${i.signed_name}${i.signed_org ? ' (' + i.signed_org + ')' : ''} · ${new Date(i.signed_at).toLocaleDateString('en-US')}` : '', d: new Date(i.created_at).toLocaleDateString('en-US'), url: invUrl(i.id) })),
    rentals: rentals.map((r) => ({ id: r.id, rid: r.renter_id, inv: r.invoice_id, date: r.date, start: r.start, min: r.minutes, label: r.label || '' })),
    rentalRequests: requests.map((q) => ({ id: q.id, name: q.name, phone: q.phone, email: q.email, kind: q.kind, date: q.date, start: q.start, hours: q.hours, guests: q.guests, note: q.note, d: new Date(q.created_at).toLocaleDateString('en-US') })),
  };
}

async function sendInvoice(inv, r, { sms = true, email = true } = {}) {
  const url = invUrl(inv.id), amt = money(inv.amount_cents), out = {};
  const body = `HandsFree Soccer Academy: Your facility rental invoice (${inv.description}) for ${amt} is ready. Review the rental agreement and pay here: ${url}`;
  if (email && r.email) out.email = (await sendEmail(r.email, `Facility rental — ${amt} due`, `Hi ${r.contact || r.name},\n\n${inv.description}\nAmount due: ${amt}\n\nPlease review and sign the rental agreement, then pay by card, Zelle or Venmo here:\n${url}\n\nQuestions? Call or text (469) 288-2265.\n\nHandsFree Soccer Academy`)).ok;
  if (sms && r.phone) out.sms = !!(await sendSMS(r.phone, body + ' Reply STOP to opt out.').catch(() => null));
  return out;
}

export const RENT_ADMIN = {
  async saveRate({ id, name, amt, unit, note, pub, remove }) {
    await ensureRent();
    if (remove && id) { await sql`UPDATE rental_rates SET active=false WHERE id=${id}`; return { ok: true }; }
    const cents = Math.round(Number(amt) * 100); name = String(name || '').trim();
    if (!name || !(cents >= 0)) throw fail('Enter a name and price');
    unit = unit === 'flat' ? 'flat' : 'hour';
    if (id) await sql`UPDATE rental_rates SET name=${name}, cents=${cents}, unit=${unit}, note=${note || null}, public=${pub !== false} WHERE id=${id}`;
    else await sql`INSERT INTO rental_rates (name, cents, unit, note, public) VALUES (${name}, ${cents}, ${unit}, ${note || null}, ${pub !== false})`;
    return { ok: true };
  },
  async saveRenter({ id, name, contact, phone, email, rate, camt, cunit, notes }) {
    await ensureRent();
    name = String(name || '').trim(); if (!name) throw fail('Enter the renter or club name');
    const ph = phone ? normPhone(phone) : null; if (phone && !ph) throw fail('Enter a 10-digit phone number');
    email = String(email || '').trim().toLowerCase() || null;
    const cc = camt === '' || camt == null ? null : Math.round(Number(camt) * 100);
    const vals = [name, contact || null, ph, email, rate ? Number(rate) : null, cc, cunit === 'flat' ? 'flat' : 'hour', notes || null];
    if (id) { await sql`UPDATE renters SET name=${vals[0]}, contact=${vals[1]}, phone=${vals[2]}, email=${vals[3]}, rate_id=${vals[4]}, custom_cents=${vals[5]}, custom_unit=${vals[6]}, notes=${vals[7]} WHERE id=${id}`; return { ok: true, id }; }
    const [r] = await sql`INSERT INTO renters (name, contact, phone, email, rate_id, custom_cents, custom_unit, notes) VALUES (${vals[0]}, ${vals[1]}, ${vals[2]}, ${vals[3]}, ${vals[4]}, ${vals[5]}, ${vals[6]}, ${vals[7]}) RETURNING id`;
    return { ok: true, id: r.id };
  },
  // Book the space for a renter (optionally weekly), block overlapping sessions, and create one invoice.
  async createRental({ rid, date, start, minutes, weeks = 1, label, amount, desc, cancelEmpty = true, send = true, sms = true, email = true, invoice = true }) {
    await ensureRent();
    const [r] = await sql`SELECT * FROM renters WHERE id=${Number(rid)}`; if (!r) throw fail('Pick a renter');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{2}:\d{2}$/.test(start || '')) throw fail('Pick a date and start time');
    minutes = Number(minutes); weeks = Math.max(1, Math.min(26, Number(weeks) || 1));
    if (!(minutes >= 30 && minutes <= 16 * 60)) throw fail('Pick a length');
    const dates = Array.from({ length: weeks }, (_, i) => addDays(date, i * 7));
    const a0 = toMin(start), a1 = a0 + minutes, toCancel = [];
    for (const d of dates) {
      const ss = await sql`SELECT s.id, s.time, s.dur, s.kind, (SELECT count(*)::int FROM bookings b WHERE b.session_id=s.id) AS n FROM sessions s WHERE s.date=${d} AND NOT s.cancelled`;
      for (const s of ss) {
        const b0 = toMin(s.time), b1 = b0 + (s.dur || 60);
        if (b0 < a1 && a0 < b1) {
          if (s.n > 0) throw fail(`${dl(d)} ${t12(s.time)} already has ${s.n} player${s.n > 1 ? 's' : ''} booked. Move them or pick another time.`);
          if (!cancelEmpty) throw fail(`${dl(d)} ${t12(s.time)} has a training session. Check "close overlapping empty sessions" or pick another time.`);
          toCancel.push(s.id);
        }
      }
      const rr = await sql`SELECT start, minutes FROM rentals WHERE date=${d} AND NOT cancelled`;
      for (const x of rr) { const b0 = toMin(x.start), b1 = b0 + x.minutes; if (b0 < a1 && a0 < b1) throw fail(`${dl(d)} already has a rental at ${span(x.start, x.minutes)}`); }
    }
    let inv = null;
    if (invoice) {
      const cents = Math.round(Number(amount) * 100);
      if (!(cents > 0)) throw fail('Enter the amount to charge');
      const description = String(desc || '').trim() || `${r.name} rental: ${dates.length > 1 ? `${dates.length} weeks from ${dl(dates[0])}` : dl(dates[0])}, ${span(start, minutes)}`;
      [inv] = await sql`INSERT INTO rental_invoices (renter_id, description, amount_cents) VALUES (${r.id}, ${description.slice(0, 300)}, ${cents}) RETURNING *`;
    }
    if (toCancel.length) await sql`UPDATE sessions SET cancelled=true WHERE id = ANY(${toCancel})`;
    for (const d of dates) await sql`INSERT INTO rentals (renter_id, invoice_id, date, start, minutes, label) VALUES (${r.id}, ${inv?.id ?? null}, ${d}, ${start}, ${minutes}, ${label || null})`;
    const sent = inv && send ? await sendInvoice(inv, r, { sms, email }) : null;
    return { ok: true, invoice: inv?.id, url: inv ? invUrl(inv.id) : null, closed: toCancel.length, sent, dates: dates.length };
  },
  async newInvoice({ rid, amount, desc, send = true, sms = true, email = true }) {
    await ensureRent();
    const [r] = await sql`SELECT * FROM renters WHERE id=${Number(rid)}`; if (!r) throw fail('Pick a renter');
    const cents = Math.round(Number(amount) * 100); if (!(cents > 0)) throw fail('Enter the amount');
    if (!String(desc || '').trim()) throw fail('Enter what the invoice is for');
    const [inv] = await sql`INSERT INTO rental_invoices (renter_id, description, amount_cents) VALUES (${r.id}, ${String(desc).trim().slice(0, 300)}, ${cents}) RETURNING *`;
    const sent = send ? await sendInvoice(inv, r, { sms, email }) : null;
    return { ok: true, invoice: inv.id, url: invUrl(inv.id), sent };
  },
  async resendInvoice({ id, sms = true, email = true }) {
    await ensureRent();
    const [inv] = await sql`SELECT * FROM rental_invoices WHERE id=${Number(id)} AND status='Due'`; if (!inv) throw fail('That invoice is not due');
    const [r] = await sql`SELECT * FROM renters WHERE id=${inv.renter_id}`;
    if (!r.phone && !r.email) throw fail('Add a phone or email for this renter first');
    return { ok: true, sent: await sendInvoice(inv, r, { sms, email }) };
  },
  async markRentalPaid({ id, method }) {
    await ensureRent();
    const m = ['Zelle', 'Venmo', 'Cash', 'Check', 'Card'].includes(method) ? method : 'Cash';
    const [inv] = await sql`UPDATE rental_invoices SET status='Paid', method=${m}, paid_at=now() WHERE id=${Number(id)} AND status='Due' RETURNING *`;
    if (!inv) throw fail('That invoice is not due');
    return { ok: true };
  },
  async voidInvoice({ id }) { await ensureRent(); await sql`UPDATE rental_invoices SET status='Void' WHERE id=${Number(id)} AND status='Due'`; return { ok: true }; },
  async cancelRental({ id, all }) {
    await ensureRent();
    const [x] = await sql`SELECT * FROM rentals WHERE id=${Number(id)}`; if (!x) throw fail('Rental not found');
    if (all && x.invoice_id) await sql`UPDATE rentals SET cancelled=true WHERE invoice_id=${x.invoice_id} AND date >= current_date`;
    else await sql`UPDATE rentals SET cancelled=true WHERE id=${x.id}`;
    return { ok: true };
  },
  async closeRentalRequest({ id }) { await ensureRent(); await sql`UPDATE rental_requests SET status='closed' WHERE id=${Number(id)}`; return { ok: true }; },
};

// ---------- Public (renter-facing) ----------
export async function publicInvoice(id) {
  await ensureRent();
  const [inv] = await sql`SELECT * FROM rental_invoices WHERE id=${id}`; if (!inv) return null;
  const [r] = await sql`SELECT * FROM renters WHERE id=${inv.renter_id}`;
  const dates = await sql`SELECT to_char(date,'YYYY-MM-DD') AS date, start, minutes, label FROM rentals WHERE invoice_id=${id} AND NOT cancelled ORDER BY date, start`;
  const s = await getSettings();
  const onFile = r.signed_version === TERMS_VERSION && r.signed_at;
  return {
    id: inv.id, renter: r.name, contact: r.contact || '', desc: inv.description, amount: inv.amount_cents / 100, status: inv.status,
    signed: inv.signed_at ? { name: inv.signed_name, org: inv.signed_org, at: inv.signed_at } : onFile ? { name: r.signed_name, org: r.name, at: r.signed_at, onFile: true } : null,
    dates: dates.map((d) => ({ d: dl(d.date), t: span(d.start, d.minutes), label: d.label || '' })),
    zelle: s.zelle ?? '469-288-2265 (HandsFree Soccer Academy LLC)', venmo: s.venmo ?? 'handsfree', terms: TERMS, version: TERMS_VERSION,
  };
}
export async function signInvoice(id, { name, org, agree }, ip) {
  await ensureRent();
  name = String(name || '').trim().slice(0, 120); org = String(org || '').trim().slice(0, 120);
  if (!name) throw fail('Type your full name to sign');
  if (agree !== true) throw fail('Check the box to agree to the rental terms');
  const [inv] = await sql`UPDATE rental_invoices SET signed_name=${name}, signed_org=${org || null}, signed_at=now(), signed_ip=${ip || null}, signed_version=${TERMS_VERSION} WHERE id=${id} RETURNING *`;
  if (!inv) throw fail('Invoice not found');
  await sql`UPDATE renters SET signed_name=${name}, signed_at=now(), signed_version=${TERMS_VERSION} WHERE id=${inv.renter_id}`;
  const [r] = await sql`SELECT name FROM renters WHERE id=${inv.renter_id}`;
  await notifyOwner(`Rental agreement signed: ${r.name}`, [`${name}${org ? ` (${org})` : ''} signed the rental agreement for: ${inv.description}.`]);
  return { ok: true };
}
export async function rentalPaid(id, method, ref, amountCents) {
  await ensureRent();
  const [inv] = await sql`UPDATE rental_invoices SET status='Paid', method=${method}, paid_at=now(), stripe_ref=${ref} WHERE id=${id} AND status='Due' RETURNING *`;
  if (!inv) return;
  const [r] = await sql`SELECT * FROM renters WHERE id=${inv.renter_id}`;
  const amt = money(amountCents ?? inv.amount_cents);
  await notifyOwner(`Rental paid: ${amt} from ${r.name}`, [`${r.name} paid ${amt} by ${method.toLowerCase()} for: ${inv.description}.`]);
  if (r.email) await sendEmail(r.email, `Receipt — ${amt} facility rental`, `Thanks, ${r.contact || r.name}. We received ${amt} for: ${inv.description}.\n\nHandsFree Soccer Academy · (469) 288-2265`);
}
export async function rentalRequest(b) {
  await ensureRent();
  const name = String(b.name || '').trim().slice(0, 120), phone = normPhone(b.phone), email = String(b.email || '').trim().slice(0, 120);
  if (!name) throw fail('Enter your name');
  if (!phone && !email) throw fail('Enter a phone number or email so we can reach you');
  const f = (k, n = 200) => String(b[k] || '').trim().slice(0, n);
  await sql`INSERT INTO rental_requests (name, phone, email, kind, date, start, hours, guests, note) VALUES (${name}, ${phone}, ${email || null}, ${f('kind', 60)}, ${f('date', 20)}, ${f('start', 20)}, ${f('hours', 20)}, ${f('guests', 20)}, ${f('note', 800)})`;
  await notifyOwner(`Rental request: ${f('kind', 60) || 'Facility'} — ${name}`, [`${name} asked to rent the space.`, `Type: ${f('kind', 60) || '—'}`, `Date: ${f('date', 20) || '—'}  Start: ${f('start', 20) || '—'}  Hours: ${f('hours', 20) || '—'}  Guests: ${f('guests', 20) || '—'}`, f('note', 800) && `Note: ${f('note', 800)}`, '', `Phone: ${phone ? phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3') : 'not given'}`, `Email: ${email || 'not given'}`]);
  return { ok: true };
}
export async function publicRates() {
  await ensureRent();
  const rates = await sql`SELECT name, cents, unit, note FROM rental_rates WHERE active AND public ORDER BY id`;
  return rates.map((r) => ({ name: r.name, amt: r.cents / 100, unit: r.unit, note: r.note || '' }));
}
