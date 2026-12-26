// POST {op:'request', id, signup?:{parent,phone,email,kid,age}} -> texts/emails a 6-digit code (id = email OR mobile number)
// POST {op:'verify', id, code}  -> parent session cookie
// POST {op:'admin', password}   -> owner session cookie
// POST {op:'logout'}
import crypto from 'node:crypto';
import { sql } from './_lib/db.js';
import { json, err, sign, setCookie, hash } from './_lib/http.js';
import { sendEmail, sendSMS } from './_lib/notify.js';
import { normPhone } from './_lib/catalog.js';
import { migrate } from './_lib/migrate.js';

const isEmail = (s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);

export async function POST(request) {
  const b = await request.json().catch(() => ({}));
  if (b.op === 'logout') return json({ ok: true }, 200, { 'set-cookie': setCookie('') });

  if (b.op === 'admin') {
    const a = Buffer.from(String(b.password || '')), e = Buffer.from(process.env.ADMIN_PASSWORD || crypto.randomUUID());
    if (a.length !== e.length || !crypto.timingSafeEqual(a, e)) return err('Wrong password', 401);
    return json({ ok: true }, 200, { 'set-cookie': setCookie(sign({ role: 'admin' })) });
  }

  const raw = String(b.id ?? b.email ?? '').trim().toLowerCase();
  const ident = isEmail(raw) ? raw : normPhone(raw);
  if (!ident) return err('Enter your email or 10-digit mobile number');
  const find = async () => (await (ident.includes('@') ? sql`SELECT * FROM families WHERE email=${ident}` : sql`SELECT * FROM families WHERE phone=${ident} OR phone2=${ident} ORDER BY (phone=${ident}) DESC`))[0];

  if (b.op === 'request') {
    await migrate();
    let fam = await find();
    if (!fam && b.signup) {
      const s = b.signup, age = Number(s.age);
      const phone = normPhone(s.phone) || (ident.includes('@') ? null : ident);
      const email = ident.includes('@') ? ident : (isEmail(String(s.email || '').trim().toLowerCase()) ? s.email.trim().toLowerCase() : null);
      if (!s.parent || !s.kid || !(age >= 5 && age <= 14)) return err('Parent name, player name and age (5–14) are required');
      if (!phone) return err('A mobile number is required so we can text you reminders');
      try { [fam] = await sql`INSERT INTO families (parent,email,phone,sms_opt_in) VALUES (${s.parent},${email},${phone},${s.sms !== false}) RETURNING *`; }
      catch { return err('That phone or email is already registered — log in instead'); }
      await sql`INSERT INTO players (family_id,name,age) VALUES (${fam.id},${s.kid},${age})`;
    }
    if (!fam) return json({ needSignup: true });
    const code = String(crypto.randomInt(100000, 999999));
    await sql`INSERT INTO login_codes (ident,code_hash,expires_at) VALUES (${ident},${hash(code)},now()+interval '10 minutes')
              ON CONFLICT (ident) DO UPDATE SET code_hash=EXCLUDED.code_hash, attempts=0, expires_at=EXCLUDED.expires_at`;
    const [em, tx] = await Promise.all([
      fam.email ? sendEmail(fam.email, 'Your HandsFree Soccer login code', `Your login code is ${code}. It expires in 10 minutes.`).catch(() => ({})) : {},
      (ident.includes('@') ? fam.phone : ident) ? sendSMS(ident.includes('@') ? fam.phone : ident, `HandsFree Soccer Academy: your login code is ${code}. Reply STOP to opt out.`).catch(() => ({})) : {},
    ]);
    const via = [tx.ok && 'text', em.ok && 'email'].filter(Boolean);
    if (!via.length) return err("We couldn't send your login code right now. Please call or text (469) 288-2265 and we'll get you booked.", 503);
    return json({ sent: true, via });
  }

  if (b.op === 'verify') {
    const [row] = await sql`UPDATE login_codes SET attempts=attempts+1 WHERE ident=${ident} AND expires_at>now() RETURNING *`;
    if (!row || row.attempts > 5 || row.code_hash !== hash(String(b.code || '').trim())) return err('Invalid or expired code', 401);
    await sql`DELETE FROM login_codes WHERE ident=${ident}`;
    await migrate();
    const fam = await find();
    return json({ ok: true }, 200, { 'set-cookie': setCookie(sign({ role: 'parent', fid: fam.id })) });
  }
  return err('Unknown op');
}
