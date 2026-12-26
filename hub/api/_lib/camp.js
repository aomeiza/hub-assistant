// Seasonal camps (Christmas Week Camp; past: Thanksgiving). Families sign up per player + group, pay by card or Zelle/Venmo.
import { randomBytes } from 'node:crypto';
import { sql } from './db.js';
import { notifyFamily, notifyOwner } from './notify.js';
import { money, normPhone } from './catalog.js';
import { getSettings, stripe } from './billing.js';

export const CAMPS = {
  thanksgiving26: {
    id: 'thanksgiving26', name: 'Thanksgiving Week Soccer Camp', sub: 'Player Development Lab · HandsFree Soccer Academy',
    dates: 'Mon–Wed & Fri, Nov 23, 24, 25 & 27, 2026', closedNote: 'Closed Thursday, Nov 26 for Thanksgiving', start: '2026-11-23', end: '2026-11-27', price: 5000, cancelled: true, // cancelled Nov 17 (not enough sign-ups)
    priceNote: '4 days',
    where: 'Indoor turf · 3342 FM 1827 Ste 3D, McKinney, TX 75071',
    groups: [
      { id: 'g1', name: 'Group 1', ages: [4, 6], time: '9:30–10:30 AM', cap: 10 },
      { id: 'g2', name: 'Group 2', ages: [7, 9], time: '11:00 AM–12:00 PM', cap: 10 },
      { id: 'g3', name: 'Group 3', ages: [10, 14], time: '12:30–1:30 PM', cap: 10 },
    ],
  },
  // Re-launch Nov 17: 2 days, $25 per day per player, groups by level.
  thanksgiving26b: {
    id: 'thanksgiving26b', name: 'Thanksgiving Week Soccer Camp', sub: 'Player Development Lab · HandsFree Soccer Academy',
    // Nov 24: Mon/Tue are done; Wed & Fri opened to everyone at $25/day ($50 for both).
    dates: 'Wed & Fri, Nov 25 & 27, 2026', closedNote: 'No camp Thursday, Nov 26 (Thanksgiving)', start: '2026-11-25', end: '2026-11-27', price: 2500, perDay: true,
    priceNote: 'per day · per player', dealNote: 'Come 1 day ($25) or both days ($50)',
    // hidden: past days kept for existing sign-ups, no longer offered
    days: [{ id: 'mon', label: 'Mon, Nov 23', date: '2026-11-23', hidden: true }, { id: 'tue', label: 'Tue, Nov 24', date: '2026-11-24', hidden: true },
      { id: 'wed', label: 'Wed, Nov 25', date: '2026-11-25' }, { id: 'fri', label: 'Fri, Nov 27', date: '2026-11-27' }],
    // Owner-only deals (added from the Camp tab; never shown publicly). Same groups/times; spots shared per day.
    deals: { '4day': { days: ['mon', 'tue', 'wed', 'fri'], price: 5000, dates: 'Mon, Tue, Wed & Fri, Nov 23, 24, 25 & 27, 2026', priceNote: 'for all 4 days · per player', dealNote: 'Special 4-day offer · no camp Thanksgiving Day (Thu)' } },
    where: 'Indoor turf · 3342 FM 1827 Ste 3D, McKinney, TX 75071',
    groups: [
      { id: 'g1', name: 'Group 1', title: 'Little Kickers', level: 'All levels', ages: [4, 6], time: '9:00–10:00 AM', cap: 10 },
      { id: 'g2', name: 'Group 2', title: 'Developing', level: 'New & rec players', ages: [7, 14], time: '10:30–11:30 AM', cap: 10 },
      { id: 'g3', name: 'Group 3', title: 'Advanced', level: 'Club & competitive', ages: [7, 14], time: '12:00–1:00 PM', cap: 10 },
    ],
  },
  // Christmas Week camp: Mon–Wed, Dec 21–23, 2026. Same format as Thanksgiving: $25/day per player, 3 groups by level, 8 per group.
  christmas26: {
    id: 'christmas26', name: 'Christmas Week Soccer Camp', sub: 'Player Development Lab · HandsFree Soccer Academy',
    dates: 'Mon, Tue & Wed, Dec 21, 22 & 23, 2026', start: '2026-12-21', end: '2026-12-23', price: 2500, perDay: true, maxPrice: 5000, // Dec 2: all 3 days $50
    priceNote: 'per day · per player', maxNote: 'for all 3 days · per player', dealNote: 'Or come for just 1 day: $25',
    days: [{ id: 'mon', label: 'Mon, Dec 21', date: '2026-12-21' }, { id: 'tue', label: 'Tue, Dec 22', date: '2026-12-22' }, { id: 'wed', label: 'Wed, Dec 23', date: '2026-12-23' }],
    where: 'Indoor turf · 3342 FM 1827 Ste 3D, McKinney, TX 75071',
    groups: [
      { id: 'g1', name: 'Group 1', title: 'Little Kickers', level: 'All levels', fit: 'Any experience, including first-timers.', ages: [4, 6], time: '10:00–11:00 AM', cap: 8 },
      { id: 'g2', name: 'Group 2', title: 'Developing', level: 'New & rec players', fit: 'Rec experience, still building confidence on the ball.', ages: [7, 14], time: '11:30 AM–12:30 PM', cap: 8 },
      { id: 'g3', name: 'Group 3', title: 'Advanced', level: 'Club & competitive', fit: 'Club/select level, 2 or more years in club.', ages: [7, 14], time: '1:00–2:00 PM', cap: 8 },
    ],
  },
};
export const CURRENT = 'christmas26';
const dayIds = (c) => (c.days || []).map((d) => d.id);
const rowDays = (c, r) => (r.days ? r.days.split(',') : dayIds(c));
export function daysText(c, ids) {
  if (!c.days) return c.dates;
  const deal = Object.values(c.deals || {}).find((x) => x.days.length === ids.length && x.days.every((d) => ids.includes(d)));
  if (deal) return deal.dates;
  const l = c.days.filter((d) => ids.includes(d.id)).map((d) => d.label);
  return (l.length > 1 ? l.slice(0, -1).join(', ') + ' & ' + l.at(-1) : l[0]) + ', 2026';
}
const dealFor = (c, ids) => Object.values(c.deals || {}).find((x) => x.days.length === ids.length && x.days.every((d) => ids.includes(d)));
const fail = (m) => Object.assign(new Error(m), { expose: true, status: 400 });

let ready = false;
export async function ensureCamp() {
  if (ready) return;
  await sql`CREATE TABLE IF NOT EXISTS camp_signups (id SERIAL PRIMARY KEY, camp TEXT NOT NULL, grp TEXT NOT NULL, family_id INT REFERENCES families(id) ON DELETE CASCADE, player_id INT REFERENCES players(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'Checkout', method TEXT, amount_cents INT NOT NULL, stripe_ref TEXT, paid_at TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT now())`;
  await sql`ALTER TABLE camp_signups ADD COLUMN IF NOT EXISTS days TEXT`;
  await sql`ALTER TABLE camp_signups ADD COLUMN IF NOT EXISTS reminded TEXT`;
  await sql`ALTER TABLE camp_signups ADD COLUMN IF NOT EXISTS invite TEXT`;
  // Private invite links for owner-only deals: hub.handsfreesoccer.com/camp4?i=CODE
  await sql`CREATE TABLE IF NOT EXISTS camp_invites (code TEXT PRIMARY KEY, camp TEXT NOT NULL, deal TEXT NOT NULL, name TEXT, active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ DEFAULT now())`;
  await sql`ALTER TABLE camp_invites ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ`;
  await sql`ALTER TABLE camp_invites ADD COLUMN IF NOT EXISTS lead_id INT`;
  // Camp Group 1 starts at age 4 — widen the players age check from 5–14 to 4–14 (idempotent).
  const [ck] = await sql`SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname='players_age_check'`;
  if (ck && !/>= 4/.test(ck.d)) { await sql`ALTER TABLE players DROP CONSTRAINT players_age_check`; await sql`ALTER TABLE players ADD CONSTRAINT players_age_check CHECK (age >= 4 AND age <= 14)`; }
  ready = true;
}
async function counts(camp) {
  // { grp: { dayId: n } } — camps without days use the single key 'all'
  const c = CAMPS[camp], out = {};
  const rows = await sql`SELECT grp, days FROM camp_signups WHERE camp=${camp} AND (status IN ('Paid','Pending') OR (status='Checkout' AND created_at > now() - interval '30 minutes'))`;
  for (const r of rows) for (const d of (c.days ? rowDays(c, r) : ['all'])) { out[r.grp] ??= {}; out[r.grp][d] = (out[r.grp][d] || 0) + 1; }
  return out;
}
export async function publicCamp(id = CURRENT, dealId = null) {
  await ensureCamp();
  const c = CAMPS[id]; if (!c) return null;
  const n = await counts(id), s = await getSettings();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const deal = dealId && c.deals?.[dealId];
  if (dealId && !deal) return null;
  const days = c.days?.filter((d) => (deal ? deal.days.includes(d.id) : !d.special && !d.hidden)).map((d) => ({ ...d, open: today <= d.date }));
  const groups = c.groups.map((g) => {
    if (!days) return { ...g, left: Math.max(0, g.cap - (n[g.id]?.all || 0)) };
    const leftDay = Object.fromEntries(days.map((d) => [d.id, d.open ? Math.max(0, g.cap - (n[g.id]?.[d.id] || 0)) : 0]));
    return { ...g, leftDay, left: deal ? Math.min(...Object.values(leftDay)) : Math.max(0, ...Object.values(leftDay)) };
  });
  const dealInfo = deal ? { deal: dealId, fixedDays: true, perDay: false, price: deal.price, dates: deal.dates, priceNote: deal.priceNote, dealNote: deal.dealNote, end: deal.days.map((x) => c.days.find((d) => d.id === x).date).sort()[0] } : {};
  const { deals, ...pub } = c;
  return { ...pub, days, groups, ...dealInfo, open: !c.cancelled && today <= (dealInfo.end || c.end), zelle: s.zelle ?? '469-288-2265 (HandsFree Soccer Academy LLC)', venmo: s.venmo ?? 'handsfree' };
}
// Valid, active invite for the current camp (or null).
export async function checkInvite(code, deal = '4day') {
  await ensureCamp();
  const k = String(code || '').trim().toUpperCase(); if (!/^[A-Z0-9]{6,12}$/.test(k)) return null;
  const [r] = await sql`SELECT * FROM camp_invites WHERE code=${k} AND camp=${CURRENT} AND deal=${deal} AND active=true AND (expires_at IS NULL OR expires_at > now())`;
  return r || null;
}
const INV_A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
// End of a Central-time day (YYYY-MM-DD) as a Date — e.g. Saturday 11:59:59 PM.
export function endOfDayCentral(ymd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ''))) return null;
  for (const off of ['-06:00', '-05:00']) {
    const d = new Date(`${ymd}T23:59:59${off}`);
    if (d.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }) === ymd && d.toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour12: false }).startsWith('23:59')) return d;
  }
  return new Date(`${ymd}T23:59:59-06:00`);
}
// Create (or reuse) a lead's personal invite link. Returns the code.
export async function inviteForLead(lead, expires = null) {
  await ensureCamp();
  const [ex] = await sql`SELECT code FROM camp_invites WHERE lead_id=${lead.id} AND camp=${CURRENT} AND deal='4day' AND active=true ORDER BY created_at DESC LIMIT 1`;
  if (ex) { await sql`UPDATE camp_invites SET expires_at=${expires} WHERE code=${ex.code}`; return ex.code; }
  for (let t = 0; t < 5; t++) {
    const code = Array.from(randomBytes(8), (b) => INV_A[b % INV_A.length]).join('');
    const [ins] = await sql`INSERT INTO camp_invites (code,camp,deal,name,lead_id,expires_at) VALUES (${code},${CURRENT},'4day',${String(lead.parent || 'Lead').slice(0, 80)},${lead.id},${expires}) ON CONFLICT (code) DO NOTHING RETURNING code`;
    if (ins) return ins.code;
  }
  throw fail('Could not create an invite link — try again');
}
// Reserve a spot. Returns the signup row + family. Caller handles payment.
export async function reserve({ camp = CURRENT, grp, fid, pid, method, days, deal, admin = false, invite = null, comp = false, quiet = false }) {
  await ensureCamp();
  const c = CAMPS[camp]; const g = c?.groups.find((x) => x.id === grp);
  if (!g) throw fail('Pick a group');
  const [pl] = await sql`SELECT * FROM players WHERE id=${pid} AND family_id=${fid}`; if (!pl) throw fail('Player not found');
  if (!(comp && admin) && (pl.age < g.ages[0] || pl.age > g.ages[1])) { // owner comp adds may place a player outside the age range
    const fit = c.groups.find((x) => pl.age >= x.ages[0] && pl.age <= x.ages[1]);
    throw fail(`${pl.name} (${pl.age}) is in ${fit ? `${fit.name} (ages ${fit.ages[0]}–${fit.ages[1]}, ${fit.time})` : 'none of the camp age groups'}.`);
  }
  const dup = await sql`SELECT 1 FROM camp_signups WHERE camp=${camp} AND player_id=${pl.id} AND (status IN ('Paid','Pending') OR (status='Checkout' AND created_at > now() - interval '30 minutes'))`;
  if (dup.length) throw fail(`${pl.name} is already signed up for camp`);
  const n = (await counts(camp))[g.id] || {};
  let pick = null, amount = c.price;
  if (c.days) {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
    const dl = deal ? c.deals?.[deal] : null;
    if (deal && !dl) throw fail('That camp offer is no longer available');
    const want = dl ? dl.days : Array.isArray(days) ? days : String(days || '').split(',');
    pick = c.days.filter((d) => want.includes(d.id) && (dl || admin || (!d.special && !d.hidden)));
    if (!pick.length) throw fail('Pick at least one camp day');
    for (const d of pick) {
      if (today > d.date) throw fail(`${d.label} has already passed`);
      if ((n[d.id] || 0) >= g.cap) throw fail(`Sorry — ${g.name} is full on ${d.label}. Call or text (469) 288-2265 to join the waitlist.`);
    }
    const match = dealFor(c, pick.map((d) => d.id));
    amount = match ? match.price : c.perDay ? Math.min(c.price * pick.length, c.maxPrice || Infinity) : c.price;
  } else if ((n.all || 0) >= g.cap) throw fail(`Sorry — ${g.name} (ages ${g.ages[0]}–${g.ages[1]}) is full. Call or text (469) 288-2265 to join the waitlist.`);
  const dstr = pick ? pick.map((d) => d.id).join(',') : null;
  // comp: owner adds a player at no charge (e.g. included in their package) — saved as Paid $0, no texts/emails.
  if (comp && admin) {
    const [row] = await sql`INSERT INTO camp_signups (camp, grp, family_id, player_id, status, method, amount_cents, days, invite, paid_at) VALUES (${camp}, ${g.id}, ${fid}, ${pl.id}, 'Paid', 'Comp', 0, ${dstr}, ${invite}, now()) RETURNING *`;
    return { row, player: pl, group: g, camp: c };
  }
  const [row] = await sql`INSERT INTO camp_signups (camp, grp, family_id, player_id, status, method, amount_cents, days, invite) VALUES (${camp}, ${g.id}, ${fid}, ${pl.id}, ${method === 'card' ? 'Checkout' : 'Pending'}, ${method === 'card' ? 'Card' : method}, ${amount}, ${dstr}, ${invite}) RETURNING *`;
  if (method !== 'card' && !(quiet && admin)) await announce(row, false); // quiet: owner sends their own message
  return { row, player: pl, group: g, camp: c };
}
async function announce(row, paid) {
  const c = CAMPS[row.camp], g = c.groups.find((x) => x.id === row.grp);
  const [f] = await sql`SELECT * FROM families WHERE id=${row.family_id}`;
  const [pl] = await sql`SELECT * FROM players WHERE id=${row.player_id}`;
  const s = await getSettings(), amt = money(row.amount_cents);
  const when = `${daysText(c, rowDays(c, row))}, ${g.time} (${g.name}${g.title ? ' ' + g.title : ''}, ages ${g.ages[0]}–${g.ages[1]}) at 3342 FM 1827 Ste 3D, McKinney`;
  if (paid) {
    await notifyFamily(f, `${pl.name} is registered for ${c.name}`, `${pl.name} is registered for the ${c.name}: ${when}. Paid ${amt}. Bring water, turf shoes or sneakers, and a ball if you have one. See you there!`);
    await notifyOwner(`Camp sign-up paid: ${pl.name} (${g.name})`, [`${f.parent} paid ${amt} by ${(row.method || 'card').toLowerCase()} for ${pl.name} (${pl.age}) — ${g.name}, ${g.time}, ${daysText(c, rowDays(c, row))}.`]);
  } else {
    await notifyFamily(f, `${pl.name}'s camp spot is held — payment needed`, `${pl.name}'s spot in the ${c.name} is held: ${when}. Please send ${amt} by Zelle to ${s.zelle ?? '469-288-2265 (HandsFree Soccer Academy LLC)'} or Venmo @${s.venmo ?? 'handsfree'} with "${pl.name} camp" in the memo. You'll get a confirmation once it's received.`);
    await notifyOwner(`Camp sign-up (Zelle/Venmo pending): ${pl.name} (${g.name})`, [`${f.parent} signed up ${pl.name} (${pl.age}) for ${g.name}, ${g.time}, ${daysText(c, rowDays(c, row))}, and will pay ${amt} by ${row.method}. Mark it paid in the Camp tab when it arrives.`]);
  }
}
export async function campPaid(id, method, ref) {
  await ensureCamp();
  const [row] = await sql`UPDATE camp_signups SET status='Paid', method=${method}, paid_at=now(), stripe_ref=coalesce(${ref},stripe_ref) WHERE id=${id} AND status IN ('Checkout','Pending') RETURNING *`;
  if (row) await announce(row, true);
  return !!row;
}
export async function campAdminState() {
  await ensureCamp();
  const rows = await sql`SELECT c.*, p.name AS kid, p.age, f.parent, f.phone, f.email FROM camp_signups c JOIN players p ON p.id=c.player_id JOIN families f ON f.id=c.family_id WHERE c.camp=${CURRENT} AND (c.status IN ('Paid','Pending') OR (c.status='Checkout' AND c.created_at > now() - interval '30 minutes')) ORDER BY c.grp, c.id`;
  const inv = await sql`SELECT i.*, (SELECT count(*)::int FROM camp_signups s WHERE s.invite=i.code AND s.status IN ('Paid','Pending')) AS uses FROM camp_invites i WHERE i.camp=${CURRENT} ORDER BY i.created_at DESC`;
  const invName = Object.fromEntries(inv.map((i) => [i.code, i.name || '']));
  return { camp: { ...CAMPS[CURRENT], invites: inv.map((i) => ({ code: i.code, name: i.name || '', active: i.active, uses: i.uses, lead: !!i.lead_id, exp: i.expires_at ? new Date(i.expires_at).toLocaleString('en-US', { timeZone: 'America/Chicago', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '', expired: !!i.expires_at && new Date(i.expires_at) < new Date(), d: new Date(i.created_at).toLocaleDateString('en-US', { timeZone: 'America/Chicago' }) })), signups: rows.map((r) => ({ inv: r.invite ? invName[r.invite] || 'invite' : '', id: r.id, grp: r.grp, fid: r.family_id, kid: r.kid, age: r.age, parent: r.parent, phone: r.phone, email: r.email || '', st: r.status, m: r.method || '', amt: r.amount_cents / 100, days: rowDays(CAMPS[CURRENT], r), d: new Date(r.created_at).toLocaleDateString('en-US') })) } };
}
// Daily cron (~5 PM Central): remind every camp family the evening before each of their camp days.
export async function campRemindCron(today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })) {
  await ensureCamp();
  const c = CAMPS[CURRENT]; if (!c || c.cancelled || !c.days) return { sent: 0 };
  const t = new Date(today + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + 1);
  const tom = c.days.find((d) => d.date === t.toISOString().slice(0, 10)); if (!tom) return { sent: 0 };
  const rows = await sql`SELECT * FROM camp_signups WHERE camp=${CURRENT} AND status IN ('Paid','Pending')`;
  const s = await getSettings(); let sent = 0;
  for (const r of rows) {
    if (!rowDays(c, r).includes(tom.id) || (r.reminded || '').split(',').includes(tom.id)) continue;
    const g = c.groups.find((x) => x.id === r.grp);
    const [f] = await sql`SELECT * FROM families WHERE id=${r.family_id}`;
    const [pl] = await sql`SELECT * FROM players WHERE id=${r.player_id}`;
    if (!f || !pl) continue;
    const owe = r.status === 'Pending' ? ` Payment of ${money(r.amount_cents)} is still open — please send it by Zelle to ${s.zelle ?? '469-288-2265 (HandsFree Soccer Academy LLC)'} or Venmo @${s.venmo ?? 'handsfree'} with "${pl.name} camp" in the memo.` : '';
    await notifyFamily(f, `Camp tomorrow: ${pl.name} at ${g.time}`, `Reminder: ${pl.name} has ${c.name} tomorrow (${tom.label}), ${g.time} — ${g.name}${g.title ? ' ' + g.title : ''} — at our indoor turf, 3342 FM 1827 Ste 3D, McKinney. Please arrive 10 minutes early if possible. Bring water, turf shoes or sneakers (no metal cleats), and a ball if you have one.${owe} Questions? Call or text (469) 288-2265.`);
    await sql`UPDATE camp_signups SET reminded=${[...(r.reminded ? r.reminded.split(',') : []), tom.id].join(',')} WHERE id=${r.id}`;
    sent++;
  }
  return { sent, day: tom.id };
}
export const CAMP_ADMIN = {
  async markCampPaid({ id, method }) {
    const m = ['Zelle', 'Venmo', 'Cash', 'Card', 'Comp'].includes(method) ? method : 'Zelle';
    if (!(await campPaid(Number(id), m, null))) throw fail('That sign-up is already paid');
    return { ok: true };
  },
  async createInvite({ name }) {
    await ensureCamp();
    const nm = String(name || '').trim().slice(0, 80); if (!nm) throw fail('Enter who this link is for');
    const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let code;
    for (let t = 0; t < 5; t++) {
      code = Array.from(randomBytes(8), (b) => A[b % A.length]).join('');
      const [ins] = await sql`INSERT INTO camp_invites (code,camp,deal,name) VALUES (${code},${CURRENT},'4day',${nm}) ON CONFLICT (code) DO NOTHING RETURNING code`;
      if (ins) return { ok: true, code };
    }
    throw fail('Could not create the link — try again');
  },
  async setInvite({ code, active }) { await ensureCamp(); await sql`UPDATE camp_invites SET active=${!!active} WHERE code=${String(code)}`; return { ok: true }; },
  // Refund a camp card payment in Stripe (owner only, no family message). Marks the row Refunded.
  async refundCampCard({ id }) {
    await ensureCamp();
    const [r] = await sql`SELECT * FROM camp_signups WHERE id=${Number(id)}`;
    if (!r) throw fail('Camp sign-up not found');
    if (!r.stripe_ref || r.status === 'Refunded') throw fail('No card payment to refund on that sign-up');
    const st = stripe(); if (!st) throw fail('Stripe is not set up');
    const rf = await st.refunds.create({ payment_intent: r.stripe_ref });
    await sql`UPDATE camp_signups SET status='Refunded' WHERE id=${r.id}`;
    return { ok: true, refund: rf.id, amount: rf.amount / 100, status: rf.status };
  },
  // Fix how a camp sign-up was paid (record only, no message).
  async setCampMethod({ id, method }) {
    await ensureCamp();
    const m = ['Zelle', 'Venmo', 'Cash', 'Card', 'Comp'].includes(method) ? method : null;
    if (!m) throw fail('Unknown method');
    await sql`UPDATE camp_signups SET method=${m} WHERE id=${Number(id)}`;
    return { ok: true };
  },
  // Undo a removal (owner only, no message). comp:true keeps the kid on the roster at $0.
  async restoreCamp({ id, comp = false }) {
    await ensureCamp();
    const [r] = comp
      ? await sql`UPDATE camp_signups SET status='Paid', method='Comp', amount_cents=0, paid_at=coalesce(paid_at, now()) WHERE id=${Number(id)} AND status='Cancelled' RETURNING id`
      : await sql`UPDATE camp_signups SET status='Paid', paid_at=coalesce(paid_at, now()) WHERE id=${Number(id)} AND status='Cancelled' RETURNING id`;
    if (!r) throw fail('No removed sign-up with that id');
    return { ok: true };
  },
  async cancelCamp({ id }) { await ensureCamp(); await sql`UPDATE camp_signups SET status='Cancelled' WHERE id=${Number(id)}`; return { ok: true }; },
  async addCamper({ fid, pid, grp, method, days, comp = false, quiet = false }) {
    if (quiet) {
      const paid = ['Zelle', 'Venmo', 'Cash', 'Card'].includes(method);
      const r = await reserve({ grp, fid: Number(fid), pid: Number(pid), method: paid ? method : 'Zelle', days, admin: true, quiet: true });
      if (paid) await sql`UPDATE camp_signups SET status='Paid', method=${method}, paid_at=now() WHERE id=${r.row.id}`;
      return { ok: true, quiet: true, paid };
    }
    if (comp) { await reserve({ grp, fid: Number(fid), pid: Number(pid), method: 'Comp', days, admin: true, comp: true }); return { ok: true, comp: true }; }
    const r = await reserve({ grp, fid: Number(fid), pid: Number(pid), method: 'Zelle', days, admin: true });
    if (method && method !== 'Unpaid') await campPaid(r.row.id, method, null);
    return { ok: true };
  },
};
export { normPhone };
