// Thanksgiving camp. GET -> camp info + spots left. POST {grp, pay:'card'|'Zelle'|'Venmo', pid?, guest?:{parent,phone,email,kid,age,sms,waiver}}
import { migrate } from './_lib/migrate.js';
import { sql } from './_lib/db.js';
import { json, err, getUser, sign, setCookie } from './_lib/http.js';
import { stripe, ensureCustomer } from './_lib/billing.js';
import { normPhone } from './_lib/catalog.js';
import { publicCamp, reserve, CURRENT, daysText, checkInvite } from './_lib/camp.js';
const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

export async function GET(request) {
  // Special deals (4-day $50) are private: only the logged-in owner or someone with a valid invite link (?i=CODE).
  try {
    const q = new URL(request.url).searchParams, want = q.get('deal');
    let d = null, inv = null;
    if (want && getUser(request)?.role === 'admin') d = want;
    else if (want && q.get('i')) { inv = await checkInvite(q.get('i'), want); if (!inv) return err('This invite link has expired or is no longer valid', 404); d = want; }
    const c = await publicCamp(undefined, d);
    return c ? json(inv ? { ...c, invite: inv.code, inviteName: inv.name || '' } : c) : err('That camp offer is not available', 404);
  } catch (e) { console.error(e); return err('Something went wrong', 500); }
}
export async function POST(request) {
  const u = getUser(request), b = await request.json().catch(() => ({}));
  try {
    const inv = b.deal && b.invite ? await checkInvite(b.invite, String(b.deal)) : null;
    if (b.deal && b.invite && !inv) return err('This special offer has expired or the link is no longer valid. Call or text (469) 288-2265.');
    const deal = b.deal && (u?.role === 'admin' || inv) ? String(b.deal) : null; // private offer: owner or invite link
    const c = await publicCamp(undefined, deal); if (!c) return err('That camp offer is not available'); if (!c.open) return err('Camp sign-up is closed');
    const pay = ['card', 'Zelle', 'Venmo'].includes(b.pay) ? b.pay : 'card';
    let f, pid = Number(b.pid) || null, cookie = null;
    if (u?.role === 'parent' && !b.guest) {
      [f] = await sql`SELECT * FROM families WHERE id=${u.fid}`;
      if (!pid && b.kid) {
        const kid = String(b.kid.name || '').trim(), age = Number(b.kid.age);
        if (!kid || !(age >= 4 && age <= 14)) return err("Enter your player's name and age (4–14)");
        const [pl] = await sql`SELECT * FROM players WHERE family_id=${f.id} AND lower(name)=lower(${kid})`;
        pid = pl ? pl.id : (await sql`INSERT INTO players (family_id,name,age) VALUES (${f.id},${kid},${age}) RETURNING id`)[0].id;
      }
      if (!f.email) {
        const em = String(b.email || '').trim().toLowerCase();
        if (!isEmail(em)) return err('Please enter your email so we can send your camp confirmation');
        const [taken] = await sql`SELECT id FROM families WHERE email=${em} AND id<>${f.id}`;
        if (taken) return err('That email is used by another account — try a different one or call (469) 288-2265');
        [f] = await sql`UPDATE families SET email=${em} WHERE id=${f.id} RETURNING *`;
      }
      if (!f.waiver) { if (!b.waiver) return err('Please agree to the participation waiver'); await sql`UPDATE families SET waiver=true, waiver_signed_at=now(), waiver_name=${f.parent} WHERE id=${f.id}`; }
    } else {
      const g = b.guest || {};
      const parent = String(g.parent || '').trim(), kid = String(g.kid || '').trim(), age = Number(g.age);
      const phone = normPhone(g.phone), email = String(g.email || '').trim().toLowerCase() || null;
      if (!parent) return err("Please enter the parent or guardian's name");
      if (!phone) return err('Please enter a 10-digit mobile number');
      if (!email) return err('Please enter your email so we can send your camp confirmation');
      if (!isEmail(email)) return err("That email doesn't look right — please check it");
      if (!kid || !(age >= 4 && age <= 14)) return err("Please enter your player's name and age (4–14)");
      if (!g.waiver) return err('Please agree to the participation waiver');
      await migrate();
      [f] = await sql`SELECT * FROM families WHERE phone=${phone} OR phone2=${phone} ORDER BY (phone=${phone}) DESC LIMIT 1`;
      if (!f && email) [f] = await sql`SELECT * FROM families WHERE email=${email}`;
      if (!f) {
        try { [f] = await sql`INSERT INTO families (parent,email,phone,sms_opt_in,waiver,waiver_signed_at,waiver_name) VALUES (${parent},${email},${phone},${!!g.sms},true,now(),${parent}) RETURNING *`; }
        catch { return err('That phone or email is already registered — please log in'); }
        cookie = setCookie(sign({ role: 'parent', fid: f.id }));
      } else {
        if (!f.waiver) await sql`UPDATE families SET waiver=true, waiver_signed_at=now(), waiver_name=${parent} WHERE id=${f.id}`;
        if (g.sms && f.sms_opt_in === false) await sql`UPDATE families SET sms_opt_in=true WHERE id=${f.id}`;
        if (!f.email && email) await sql`UPDATE families SET email=${email} WHERE id=${f.id} AND NOT EXISTS (SELECT 1 FROM families WHERE email=${email})`;
      }
      const [pl] = await sql`SELECT * FROM players WHERE family_id=${f.id} AND lower(name)=lower(${kid})`;
      if (pl && pl.age !== age) await sql`UPDATE players SET age=${age} WHERE id=${pl.id}`;
      pid = pl ? pl.id : (await sql`INSERT INTO players (family_id,name,age) VALUES (${f.id},${kid},${age}) RETURNING id`)[0].id;
    }
    if (!pid) return err('Pick a player');
    if (pay === 'card' && !stripe()) return err('Card payments are not available right now — choose Zelle or Venmo', 503);
    const r = await reserve({ camp: CURRENT, grp: b.grp, fid: f.id, pid, method: pay, days: b.days, deal, invite: inv?.code || null });
    const when = r.row.days ? daysText(r.camp, r.row.days.split(',')) : r.camp.dates;
    const hdr = cookie ? { 'set-cookie': cookie } : {};
    if (pay !== 'card') return json({ ok: true, pending: true, kid: r.player.name, group: r.group, amount: r.row.amount_cents / 100, when, zelle: c.zelle, venmo: c.venmo }, 200, hdr);
    const st = stripe(), customer = await ensureCustomer(st, f);
    const meta = { camp_signup: String(r.row.id), family_id: String(f.id) };
    const s = await st.checkout.sessions.create({
      mode: 'payment', customer,
      line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: r.row.amount_cents, product_data: { name: `${r.camp.name} — ${r.player.name}`, description: `${r.group.name} (ages ${r.group.ages[0]}–${r.group.ages[1]}), ${r.group.time}, ${when}` } } }],
      metadata: meta, payment_intent_data: { metadata: meta }, allow_promotion_codes: true,
      success_url: `${process.env.APP_URL}/?camp=paid`, cancel_url: `${process.env.APP_URL}/${inv ? 'camp4?i=' + inv.code : '?camp=1'}`,
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    });
    return json({ url: s.url }, 200, hdr);
  } catch (e) { console.error(e); return err(e.expose ? e.message : 'Something went wrong', e.status || 500); }
}
