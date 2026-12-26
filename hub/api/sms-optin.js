import { json, err } from './_lib/http.js';
import { sql } from './_lib/db.js';
import { normPhone } from './_lib/catalog.js';
import { notifyOwner } from './_lib/notify.js';

// Public "Text Alerts" opt-in form (text-alerts.html). Saves consent with the exact wording shown.
export const CONSENT = "Yes, text me HandsFree Soccer Academy appointment reminders for my child's training sessions, booking confirmations, schedule changes and cancellations, payment due reminders with payment links, and login verification codes. Message frequency varies (about 1-8 per week). Msg & data rates may apply. Reply HELP for help, STOP to opt out. Consent is not required to book.";

export async function POST(request) {
  let b; try { b = await request.json(); } catch { return err('Bad request'); }
  const name = String(b.name || '').trim().slice(0, 80);
  const phone = normPhone(b.phone);
  if (!name) return err("Please enter the parent or guardian's name");
  if (!phone) return err('Please enter a valid 10-digit US mobile number');
  if (b.consent !== true) return err('Please check the box to agree to receive texts');
  await sql`CREATE TABLE IF NOT EXISTS sms_optins (id SERIAL PRIMARY KEY, name TEXT, phone TEXT, consent_text TEXT, source TEXT, ip TEXT, created_at TIMESTAMPTZ DEFAULT now())`;
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  await sql`INSERT INTO sms_optins (name, phone, consent_text, source, ip) VALUES (${name}, ${phone}, ${CONSENT}, 'text-alerts form', ${ip})`;
  await sql`UPDATE families SET sms_opt_in=true WHERE phone=${phone}`;
  await notifyOwner(`Text alerts sign-up: ${name}`, [`${name} signed up for text alerts.`, `Phone: ${phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3')}`]);
  return json({ ok: true });
}
