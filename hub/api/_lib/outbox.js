// Sent-messages log: every text and email the Hub sends (automatic or manual), with delivery status.
import { sql } from './db.js';

let ready = false;
export async function ensureOutbox() {
  if (ready) return;
  await sql`CREATE TABLE IF NOT EXISTS outbox (id SERIAL PRIMARY KEY, channel TEXT NOT NULL, to_addr TEXT, subject TEXT, body TEXT,
    status TEXT, error TEXT, sid TEXT UNIQUE, source TEXT NOT NULL DEFAULT 'hub', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`CREATE INDEX IF NOT EXISTS outbox_created ON outbox (created_at DESC)`;
  ready = true;
}

// Login codes are never stored.
export const redact = (s) => (s == null ? s : String(s).replace(/(login code is:?\s*)\d{4,8}/gi, '$1••••••'));

export async function logOut({ channel, to, subject = null, body, status, error = null, sid = null }) {
  try {
    await ensureOutbox();
    await sql`INSERT INTO outbox (channel,to_addr,subject,body,status,error,sid) VALUES (${channel}, ${to ? String(to) : null}, ${subject ? redact(subject).slice(0, 300) : null},
      ${redact(String(body ?? '')).slice(0, 5000)}, ${status || null}, ${error ? String(error).slice(0, 300) : null}, ${sid || null}) ON CONFLICT (sid) DO NOTHING`;
  } catch (e) { console.error('outbox log', e.message); }
}

export async function updateSmsStatus(sid, status, code) {
  try { await ensureOutbox(); await sql`UPDATE outbox SET status=${status || null}, error=COALESCE(${code ? `Carrier error ${code}` : null}, error), updated_at=now() WHERE sid=${sid}`; }
  catch (e) { console.error('outbox status', e.message); }
}

const d10 = (p) => String(p || '').replace(/\D/g, '').slice(-10);

// One-time (re-runnable) import of texts already sent through Twilio before this log existed.
export async function importTwilio(maxPages = 15) {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: tok, TWILIO_FROM_NUMBER: from } = process.env;
  if (!sid || !tok || !from) return { imported: 0, skipped: 'Texting is not set up' };
  await ensureOutbox();
  const auth = 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64');
  let url = `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json?From=${encodeURIComponent(from)}&PageSize=200`, n = 0;
  for (let p = 0; url && p < maxPages; p++) {
    const r = await fetch(url, { headers: { Authorization: auth } });
    if (!r.ok) throw Object.assign(new Error('Could not read Twilio history'), { expose: true });
    const j = await r.json();
    for (const m of j.messages || []) {
      if (!String(m.direction || '').startsWith('outbound')) continue;
      const at = new Date(m.date_sent || m.date_created).toISOString();
      const res = await sql`INSERT INTO outbox (channel,to_addr,body,status,error,sid,source,created_at,updated_at) VALUES ('SMS', ${d10(m.to)}, ${redact(m.body || '').slice(0, 5000)},
        ${m.status || null}, ${m.error_code ? `Carrier error ${m.error_code}` : null}, ${m.sid}, 'twilio', ${at}, ${at}) ON CONFLICT (sid) DO NOTHING RETURNING id`;
      n += res.length;
    }
    url = j.next_page_uri ? `https://api.twilio.com${j.next_page_uri}` : null;
  }
  await sql`INSERT INTO settings (key,value) VALUES ('outbox_twilio_import', ${new Date().toISOString()}) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`;
  return { imported: n };
}

// Who each phone / email belongs to (families, second phones, leads, renters, the owner).
async function directory() {
  const map = {};
  const put = (k, v) => { if (k && !map[k]) map[k] = v; };
  const ownerPhone = d10(process.env.OWNER_PHONE || '4692882265');
  const ownerEmail = (process.env.OWNER_EMAIL || process.env.GMAIL_USER || 'handsfreesoccer@gmail.com').toLowerCase();
  put(ownerPhone, { name: 'You (owner alert)', kind: 'owner' }); put(ownerEmail, { name: 'You (owner alert)', kind: 'owner' });
  const safe = async (q) => { try { return await q(); } catch { return []; } };
  for (const f of await safe(() => sql`SELECT id,parent,phone,phone2,phone2_name,email FROM families`)) {
    put(d10(f.phone), { name: f.parent, kind: 'family', fid: f.id });
    put(d10(f.phone2), { name: f.phone2_name ? `${f.phone2_name} (${f.parent})` : f.parent, kind: 'family', fid: f.id });
    put((f.email || '').toLowerCase(), { name: f.parent, kind: 'family', fid: f.id });
  }
  for (const l of await safe(() => sql`SELECT parent,phone,email FROM leads`)) { put(d10(l.phone), { name: l.parent, kind: 'lead' }); put((l.email || '').toLowerCase(), { name: l.parent, kind: 'lead' }); }
  for (const r of await safe(() => sql`SELECT name,contact,phone,email FROM renters`)) { const nm = r.contact ? `${r.contact} (${r.name})` : r.name; put(d10(r.phone), { name: nm, kind: 'renter' }); put((r.email || '').toLowerCase(), { name: nm, kind: 'renter' }); }
  for (const r of await safe(() => sql`SELECT name,phone,email FROM rental_requests`)) { put(d10(r.phone), { name: r.name, kind: 'renter' }); put((r.email || '').toLowerCase(), { name: r.name, kind: 'renter' }); }
  return map;
}

const KIND = (m) => {
  const t = `${m.subject || ''} ${m.body || ''}`;
  if (/login code/i.test(t)) return 'Login code';
  if (/^HandsFree Hub:|^\[Hub\]/.test(m.body || '') || /^\[Hub\]/.test(m.subject || '')) return 'Owner alert';
  if (/please confirm|reminder|tomorrow at/i.test(t)) return 'Reminder';
  if (/camp/i.test(t)) return 'Camp';
  if (/receipt|received \$|payment|balance|due|zelle|venmo|pay here|checkout/i.test(t)) return 'Payment';
  if (/progress|report card|skills update/i.test(t)) return 'Progress';
  if (/booked|confirmed|cancel|moved|waitlist|spot/i.test(t)) return 'Booking';
  if (/tip|unsubscribe/i.test(t)) return 'Lead tip';
  return 'Message';
};

export async function outboxState({ before, ch, q, owner } = {}) {
  await ensureOutbox();
  const [{ value: imported } = {}] = await sql`SELECT value FROM settings WHERE key='outbox_twilio_import'`;
  if (!imported) { try { await importTwilio(); } catch (e) { console.error('twilio import', e.message); } }
  const bts = before && !isNaN(Date.parse(before)) ? new Date(before).toISOString() : null, chan = ch === 'SMS' || ch === 'Email' ? ch : null;
  const lim = q || owner === '0' ? 3000 : 301;
  const rows = await sql`SELECT id,channel,to_addr,subject,body,status,error,created_at FROM outbox WHERE (${bts}::timestamptz IS NULL OR created_at < ${bts}::timestamptz)
    AND (${chan}::text IS NULL OR channel=${chan}) ORDER BY created_at DESC, id DESC LIMIT ${lim}`;
  const dir = await directory();
  const [tot] = await sql`SELECT count(*)::int AS n, count(*) FILTER (WHERE channel='SMS')::int AS sms, count(*) FILTER (WHERE channel='Email')::int AS email,
    count(*) FILTER (WHERE status IN ('failed','undelivered','rejected','error'))::int AS failed, count(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS week FROM outbox`;
  let out = rows.map((m) => {
    const who = dir[m.channel === 'SMS' ? d10(m.to_addr) : String(m.to_addr || '').toLowerCase()] || null;
    return { id: m.id, ch: m.channel, to: m.to_addr, who: who?.name || null, wk: who?.kind || null, fid: who?.fid || null, subj: m.subject, body: m.body, st: m.status, err: m.error, at: m.created_at, kind: KIND(m) };
  });
  if (q) { const s = String(q).toLowerCase().trim(), dq = s.replace(/\D/g, ''); out = out.filter((m) => `${m.who || ''} ${m.subj || ''} ${m.body || ''} ${m.to || ''} ${m.kind}`.toLowerCase().includes(s) || (dq.length >= 4 && String(m.to || '').includes(dq))); }
  if (owner === '0') out = out.filter((m) => m.wk !== 'owner');
  const page = out.slice(0, 300);
  return { msgs: page, more: out.length > 300 || rows.length === lim, totals: tot, importedAt: imported || new Date().toISOString() };
}
