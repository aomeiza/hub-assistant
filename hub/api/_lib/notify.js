import { logOut } from './outbox.js';
const d10 = (p) => String(p || '').replace(/\D/g, '').slice(-10);
// Twilio SMS + Cloudflare Email Service. Both no-op (log only) if env vars are missing.
export async function sendSMS(to, body) {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: tok, TWILIO_FROM_NUMBER: from } = process.env;
  if (!sid || !tok || !from || !to) { console.log('[sms skipped]', to, body); if (to) await logOut({ channel: 'SMS', to: d10(to), body, status: 'not sent', error: 'Texting is not set up' }); return { skipped: true }; }
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: toE164(to), From: from, Body: body, ...(process.env.APP_URL ? { StatusCallback: process.env.APP_URL.replace(/\/$/, '') + '/api/twilio-status' } : {}) }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) console.error('twilio error', r.status, JSON.stringify(j));
  try {
    const { sql } = await import('./db.js');
    await sql`INSERT INTO sms_log (sid,to_last4,status,error_code,error_msg) VALUES (${j.sid || null}, ${String(to).replace(/\D/g, '').slice(-4)},
      ${r.ok ? j.status || 'queued' : 'rejected'}, ${j.code != null ? String(j.code) : j.error_code != null ? String(j.error_code) : null}, ${r.ok ? null : String(j.message || r.status).slice(0, 300)})`;
  } catch (e) { console.error('sms_log', e.message); }
  await logOut({ channel: 'SMS', to: d10(to), body, sid: j.sid || null, status: r.ok ? j.status || 'queued' : 'rejected', error: r.ok ? null : String(j.message || r.status) });
  return { ok: r.ok };
}
let gmail = null;
export const emailReady = () => !!((process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) || process.env.CF_EMAIL_API_TOKEN);
export async function sendEmail(to, subject, text) {
  const { CF_ACCOUNT_ID: acct, CF_EMAIL_API_TOKEN: tok, EMAIL_FROM: from, EMAIL_REPLY_TO: replyTo, GMAIL_USER: gUser, GMAIL_APP_PASSWORD: gPass } = process.env;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto">
    <div style="background:#17171a;padding:16px;text-align:center"><img src="${process.env.APP_URL}/logo.png" width="72" alt="HandsFree Soccer"></div>
    <div style="padding:20px;font-size:15px;line-height:1.5;color:#17171a">${esc(text).replace(/\n/g, '<br>')}</div>
    <div style="padding:12px 20px;font-size:12px;color:#777">HandsFree Soccer Academy · (469) 288-2265</div></div>`;
  if (!to) return { skipped: true };
  if (gUser && gPass) {
    try {
      if (!gmail) {
        const nodemailer = (await import('nodemailer')).default;
        gmail = nodemailer.createTransport({ service: 'gmail', auth: { user: gUser, pass: gPass.replace(/\s/g, '') } });
      }
      await gmail.sendMail({ from: `"HandsFree Soccer Academy" <${gUser}>`, to, subject, text, html, replyTo: replyTo || gUser });
      await logOut({ channel: 'Email', to, subject, body: text, status: 'sent' });
      return { ok: true };
    } catch (e) { console.error('gmail error', e.message); await logOut({ channel: 'Email', to, subject, body: text, status: 'failed', error: e.message }); return { ok: false, error: e.message }; }
  }
  if (!acct || !tok || !from) { console.log('[email skipped]', to, subject); await logOut({ channel: 'Email', to, subject, body: text, status: 'not sent', error: 'Email is not set up' }); return { skipped: true }; }
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acct}/email/sending/send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tok}`, 'content-type': 'application/json' },
    body: JSON.stringify({ to, from, subject, text, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  const etxt = r.ok ? '' : await r.text();
  if (!r.ok) console.error('cloudflare email error', r.status, etxt);
  await logOut({ channel: 'Email', to, subject, body: text, status: r.ok ? 'sent' : 'failed', error: r.ok ? null : `${r.status} ${etxt}` });
  return { ok: r.ok };
}
// Every number a family gets texts on: the main phone and the optional second phone (each with its own STOP).
export const famPhones = (f) => [f.sms_opt_in !== false && f.phone, f.phone2_sms !== false && f.phone2 && f.phone2 !== f.phone && f.phone2].filter(Boolean);
export async function notifyFamily(f, subject, body, channel = 'SMS + Email') {
  const jobs = [];
  if (channel.includes('SMS')) for (const ph of famPhones(f)) jobs.push(sendSMS(ph, `HandsFree Soccer: ${body} Reply STOP to opt out.`));
  if (channel.includes('Email') && f.email) jobs.push(sendEmail(f.email, subject, body));
  return Promise.allSettled(jobs);
}
// Alerts for the owner (Coach Omeiza). Email goes to OWNER_EMAIL, or the Gmail account that sends codes.
// Also texts OWNER_PHONE (default the academy number 469-288-2265; set OWNER_PHONE=off to stop). Never throws — a failed alert must not break a booking.
export async function notifyOwner(subject, lines) {
  const text = (Array.isArray(lines) ? lines.filter(Boolean).join('\n') : String(lines)) + `\n\nOpen the hub: ${process.env.APP_URL || 'https://hub.handsfreesoccer.com'}`;
  const to = process.env.OWNER_EMAIL || process.env.GMAIL_USER || 'handsfreesoccer@gmail.com';
  const jobs = [sendEmail(to, `[Hub] ${subject}`, text)];
  const ownerPhone = process.env.OWNER_PHONE || '4692882265';
  if (ownerPhone !== 'off') {
    const brief = (Array.isArray(lines) ? lines.filter(Boolean).filter((l) => !/^Open the hub|^Schedule it from|^Reply from the|^\(Catch-up/.test(l)) : [String(lines)]).join(' | ');
    jobs.push(sendSMS(ownerPhone, `HandsFree Hub: ${subject}. ${brief}`.slice(0, 600)));
  }
  try {
    const r = await Promise.allSettled(jobs);
    const em = r[0].value || {};
    try {
      const { sql } = await import('./db.js');
      await sql`CREATE TABLE IF NOT EXISTS owner_alerts (id SERIAL PRIMARY KEY, subject TEXT, ok BOOLEAN, error TEXT, created_at TIMESTAMPTZ DEFAULT now())`;
      await sql`INSERT INTO owner_alerts (subject, ok, error) VALUES (${subject.slice(0, 300)}, ${!!em.ok}, ${em.error ? String(em.error).slice(0, 300) : null})`;
    } catch (e) { console.error('owner_alerts log', e.message); }
    if (!em.ok) console.error('owner alert email failed', subject, em.error || '');
    return em;
  } catch (e) { console.error('owner alert', e.message); return { ok: false }; }
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const toE164 = (p) => { const d = String(p).replace(/\D/g, ''); return d.length === 10 ? '+1' + d : '+' + d; };
