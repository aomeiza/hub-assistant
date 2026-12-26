// Private special offers for one family: hub.handsfreesoccer.com/offer/<code>
// Fixed offers: set weekly slots (e.g. Tue + Sat 6 PM) over some months at a flat monthly price.
// Choice offers (plans set): the family picks a plan (e.g. once a week $100/mo or twice a week $200/mo) and their weekly day(s)/time(s).
// Accepting books the players into every matching session (up to per_month a month) and adds one "Due" payment per month.
import { sql } from './db.js';
import { bookPlayer, today, fail } from './booking.js';
import { notifyFamily, notifyOwner } from './notify.js';
import { money, t12, dl } from './catalog.js';
import { payUrl, getSettings } from './billing.js';
import { migrate } from './migrate.js';

let ready = false;
export async function ensureOffers() {
  if (ready) return;
  await sql`CREATE TABLE IF NOT EXISTS offers (
    code TEXT PRIMARY KEY, family_id INT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    players INT[] NOT NULL, kids TEXT NOT NULL, title TEXT NOT NULL, message TEXT NOT NULL DEFAULT '',
    price_cents INT NOT NULL, months TEXT[] NOT NULL, weekdays INT[] NOT NULL, time TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT true, accepted_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`ALTER TABLE offers ADD COLUMN IF NOT EXISTS per_month INT`; // max sessions counted per month (e.g. 8); the next one starts a new month
  await sql`ALTER TABLE offers ADD COLUMN IF NOT EXISTS plans JSONB`;   // [{n, label, price, per}] — family chooses
  await sql`ALTER TABLE offers ADD COLUMN IF NOT EXISTS slots JSONB`;   // [{wd, time}] chosen weekly slots
  await sql`ALTER TABLE offers ADD COLUMN IF NOT EXISTS follow_up DATE`;            // owner reminder on this day if not accepted yet
  await sql`ALTER TABLE offers ADD COLUMN IF NOT EXISTS follow_up_sent TIMESTAMPTZ`;
  await sql`ALTER TABLE offers ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'offer'`; // 'offer' | 'summary' (schedule + payment, nothing to accept)
  ready = true;
}
const MON = (m) => new Date(m + '-15T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// Regular weekly small-group times a family can pick from (Mon & Wed 4 PM; Tue/Thu/Fri/Sat 4–7 PM starts).
export const WEEKLY = [[1, ['16:00']], [2, ['16:00', '17:00', '18:00', '19:00']], [3, ['16:00']], [4, ['16:00', '17:00', '18:00', '19:00']], [5, ['16:00', '17:00', '18:00', '19:00']], [6, ['16:00', '17:00', '18:00', '19:00']]];
const SKIP = ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-31', '2027-01-01', '2027-01-20', '2027-01-21', '2027-01-22']; // closed days (no new sessions are made here)
const slotsOf = (o) => (o.slots?.length ? o.slots : o.weekdays.map((wd) => ({ wd, time: o.time })));
const sk = (s) => `${s.wd}-${s.time}`;
export const slotText = (o) => {
  const sl = slotsOf(o);
  return sl.every((s) => s.time === sl[0].time) ? `${sl.map((s) => DAY[s.wd] + 's').join(' & ')} at ${t12(sl[0].time)}` : sl.map((s) => `${DAY[s.wd]}s at ${t12(s.time)}`).join(' & ');
};
const itemFor = (o, m) => `Special offer — ${MON(m)} (${o.kids}, ${slotText(o)})`;
const keyFor = (o, m) => `offer:${o.code}:${m}`;
const dow = (d) => new Date(d + 'T12:00:00Z').getUTCDay();

export async function getOffer(code) {
  await ensureOffers();
  const [o] = await sql`SELECT * FROM offers WHERE code=${String(code || '').toLowerCase()} AND active`;
  return o || null;
}
const range = (o) => [o.months[0] + '-01', monthEnd(o.months.at(-1))];
// Booked/fixed sessions for the offer's slots (not cancelled). Each: {id, d, time, n, cap, mine, past}
async function allSessions(o) {
  const [first, last] = range(o), sl = slotsOf(o), keys = new Set(sl.map(sk));
  const rows = await sql`SELECT s.id, to_char(s.date,'YYYY-MM-DD') AS d, s.time, s.cap,
      (SELECT count(*)::int FROM bookings b WHERE b.session_id=s.id) AS n,
      (SELECT count(*)::int FROM bookings b WHERE b.session_id=s.id AND b.player_id = ANY(${o.players}::int[])) AS mine,
      s.date < ${today()}::date AS past
    FROM sessions s WHERE NOT s.cancelled AND s.kind IN ('group','homeschool') AND (s.team_fid IS NULL OR s.team_fid=${o.family_id})
      AND s.date BETWEEN ${first}::date AND ${last}::date
      AND s.time = ANY(${[...new Set(sl.map((s) => s.time))]}::text[]) ORDER BY s.date, s.time`;
  return rows.filter((r) => keys.has(`${dow(r.d)}-${r.time}`) && !SKIP.includes(r.d));
}
// Each month keeps its first per_month sessions; extra ones are listed as "starts a new month".
function capMonths(o, all, per) {
  if (!per) return { inc: all, extra: [] };
  const inc = [], extra = [];
  for (const m of o.months) { const ms = all.filter((s) => s.d.startsWith(m)); inc.push(...ms.slice(0, per)); extra.push(...ms.slice(per)); }
  return { inc, extra };
}
async function sessionsFor(o, withExtra = false) {
  const r = capMonths(o, await allSessions(o), o.per_month);
  return withExtra ? r : r.inc;
}
// Choice offers: every regular weekly slot with its upcoming dates and whether the players fit.
// st: 'ok' (open), 'new' (no session yet — made on accept), 'full', 'na' (closed / private / reserved)
async function candidates(o) {
  const [first, last] = range(o), t = today(), from = t > first ? t : first, need = o.players.length;
  const rows = await sql`SELECT s.id, to_char(s.date,'YYYY-MM-DD') AS d, s.time, s.kind, s.cap, s.cancelled, s.team_fid,
      (SELECT count(*)::int FROM bookings b WHERE b.session_id=s.id) AS n,
      (SELECT count(*)::int FROM bookings b WHERE b.session_id=s.id AND b.player_id = ANY(${o.players}::int[])) AS mine
    FROM sessions s WHERE s.date BETWEEN ${from}::date AND ${last}::date`;
  const at = new Map(rows.map((r) => [`${r.d}|${r.time}`, r]));
  const out = {};
  for (const [wd, times] of WEEKLY) for (const time of times) {
    const list = [];
    for (let d = new Date(from + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= last; d.setUTCDate(d.getUTCDate() + 1)) {
      if (d.getUTCDay() !== wd) continue;
      const ds = d.toISOString().slice(0, 10), r = at.get(`${ds}|${time}`);
      const st = !r ? (SKIP.includes(ds) ? 'na' : 'new') : SKIP.includes(ds) || r.cancelled || !['group', 'homeschool'].includes(r.kind) || r.team_fid ? 'na' : r.cap - r.n + r.mine >= need ? 'ok' : 'full';
      list.push({ d: ds, l: dl(ds), st, sid: r?.id || null });
    }
    out[`${wd}-${time}`] = list;
  }
  return out;
}
export async function offerView(o) {
  const st = await getSettings();
  const [f] = await sql`SELECT parent FROM families WHERE id=${o.family_id}`;
  const base = { code: o.code, title: o.title, message: o.message, kids: o.kids, parent: f?.parent || '', nKids: o.players.length, zelle: st.zelle, venmo: st.venmo, monthsList: o.months.map((m) => ({ m, label: MON(m) })) };
  if (o.kind === 'summary') return { ...base, summary: true, ...(await summaryView(o)) };
  if (o.plans && !o.accepted_at) {
    return { ...base, choose: true, plans: o.plans, weekly: WEEKLY.map(([wd, times]) => ({ wd, day: DAY[wd], times: times.map((t) => ({ t, l: t12(t) })) })), cand: await candidates(o) };
  }
  const { inc: ss, extra } = await sessionsFor(o, true);
  const pays = await sql`SELECT id, period_key, status, amount_cents, method FROM payments WHERE family_id=${o.family_id} AND period_key LIKE ${'offer:' + o.code + ':%'}`;
  return {
    ...base, price: o.price_cents, slot: slotText(o), accepted: !!o.accepted_at, perMonth: o.per_month || null,
    planLabel: o.plans ? (o.plans.find((p) => p.n === slotsOf(o).length)?.label || '') : '',
    next: extra[0] ? dl(extra[0].d) : null,
    months: o.months.map((m) => {
      const p = pays.find((x) => x.period_key === keyFor(o, m));
      return {
        m, label: MON(m),
        dates: ss.filter((s) => s.d.startsWith(m)).map((s) => ({ d: dl(s.d), past: s.past, booked: s.mine >= o.players.length, open: s.cap - s.n })),
        pay: p ? { status: p.status, method: p.method, url: p.status === 'Due' ? payUrl(p.id) : null } : null,
      };
    }),
  };
}
// Choice offers: lock in the family's plan + weekly slots, creating any missing regular sessions.
async function choose(o, planN, picks) {
  const plan = (o.plans || []).find((p) => p.n === Number(planN)); if (!plan) throw fail('Pick once or twice a week');
  const ok = new Set(WEEKLY.flatMap(([wd, ts]) => ts.map((t) => `${wd}-${t}`)));
  const sl = (Array.isArray(picks) ? picks : []).map((s) => ({ wd: Number(s.wd), time: String(s.time) })).filter((s) => ok.has(sk(s)));
  if (sl.length !== plan.n) throw fail(plan.n === 1 ? 'Pick a day and time' : `Pick ${plan.n} different days and a time for each`);
  if (new Set(sl.map((s) => s.wd)).size !== sl.length) throw fail('Pick different days');
  sl.sort((a, b) => a.wd - b.wd);
  const cand = await candidates(o);
  const dates = sl.flatMap((s) => cand[sk(s)].map((c) => ({ ...c, time: s.time }))).filter((c) => c.st === 'ok' || c.st === 'new').sort((a, b) => a.d.localeCompare(b.d) || a.time.localeCompare(b.time));
  const { inc } = capMonths(o, dates, plan.per);
  if (!inc.length) throw fail('Those times are full — please pick another time or call (469) 288-2265');
  for (const c of inc) if (c.st === 'new') await sql`INSERT INTO sessions (date,time,kind,age_group,cap,loc) VALUES (${c.d},${c.time},'group','all',5,'facility') ON CONFLICT (date,time,room) DO NOTHING`;
  const [u] = await sql`UPDATE offers SET slots=${JSON.stringify(sl)}::jsonb, weekdays=${sl.map((s) => s.wd)}::int[], time=${sl[0].time}, price_cents=${plan.price}, per_month=${plan.per}
    WHERE code=${o.code} AND accepted_at IS NULL RETURNING *`;
  if (!u) throw fail('This offer was already accepted — refresh the page');
  return u;
}
export async function acceptOffer(o, b = {}) {
  await migrate(); await ensureOffers();
  if (o.kind === 'summary') throw fail('Nothing to accept on this page');
  if (o.plans && !o.accepted_at) o = await choose(o, b.plan, b.slots);
  const [f] = await sql`SELECT * FROM families WHERE id=${o.family_id}`;
  const ss = (await sessionsFor(o)).filter((s) => !s.past);
  let booked = 0; const skipped = [];
  for (const s of ss) for (const pid of o.players) {
    try { await bookPlayer(o.family_id, s.id, pid, { mode: 'plan', notify: false, skipAge: true, byOwner: true }); booked++; }
    catch (e) { if (!/already booked/.test(e.message)) skipped.push(`${dl(s.d)}: ${e.expose ? e.message : 'error'}`); }
  }
  for (const m of o.months) if (monthEnd(m) >= today())
    await sql`INSERT INTO payments (family_id,item,amount_cents,status,period_key) VALUES (${o.family_id},${itemFor(o, m)},${o.price_cents},'Due',${keyFor(o, m)}) ON CONFLICT (family_id, period_key) DO NOTHING`;
  const first = !o.accepted_at;
  await sql`UPDATE offers SET accepted_at=coalesce(accepted_at, now()) WHERE code=${o.code}`;
  if (first) {
    const link = `${process.env.APP_URL || 'https://hub.handsfreesoccer.com'}/offer/${o.code}`;
    const both = o.players.length > 1;
    await notifyFamily(f, `${o.kids} ${both ? 'are' : 'is'} booked — ${slotText(o)}`, `${o.kids} ${both ? 'are' : 'is'} booked for ${slotText(o)} in ${o.months.map((m) => MON(m).split(' ')[0]).join(' and ')} at 3342 FM 1827 Ste 3D, McKinney. Your rate is ${money(o.price_cents)} a month${both ? ' for both' : ''}. Pay each month by card, Zelle or Venmo here: ${link}`);
    await notifyOwner(`Special offer accepted: ${f.parent}`, [
      `${f.parent} accepted the special offer: ${o.kids}, ${slotText(o)}, ${o.months.map(MON).join(' & ')}, ${money(o.price_cents)}/month${o.per_month ? ` (${o.per_month} sessions a month)` : ''}.`,
      `Spots booked: ${booked}.`, skipped.length ? `Could not book: ${skipped.join('; ')}` : '',
      `Payments added as Due: ${o.months.map(MON).join(', ')} (${money(o.price_cents)} each). Mark Zelle/Venmo payments paid in the Payments tab.`,
    ]);
  }
  return { booked, skipped };
}

// Schedule summary link: the family's upcoming sessions (grouped by day) + their open session-block bill.
async function summaryView(o) {
  const rows = await sql`SELECT to_char(s.date,'YYYY-MM-DD') AS d, s.time, p.name FROM bookings b JOIN sessions s ON s.id=b.session_id JOIN players p ON p.id=b.player_id
    WHERE b.family_id=${o.family_id} AND NOT s.cancelled AND s.date >= ${today()}::date ORDER BY s.date, s.time, p.id`;
  const days = [];
  for (const r of rows) {
    let d = days.find((x) => x.d === r.d); if (!d) days.push(d = { d: r.d, l: dl(r.d), slots: [] });
    let sl = d.slots.find((x) => x.time === r.time); if (!sl) d.slots.push(sl = { time: r.time, t: t12(r.time).replace(':00', ''), kids: [] });
    sl.kids.push(r.name);
  }
  const [f] = await sql`SELECT rate_cents, bill_after FROM families WHERE id=${o.family_id}`;
  const pays = await sql`SELECT id, item, amount_cents, status, method FROM payments WHERE family_id=${o.family_id} AND status IN ('Due','Paid') AND (period_key LIKE 'blk:%' OR status='Due') ORDER BY id DESC LIMIT 3`;
  const p = pays.find((x) => x.status === 'Due') || pays[0] || null;
  return { days, perBlock: f?.bill_after || null, price: f?.rate_cents ?? o.price_cents,
    pay: p ? { status: p.status, method: p.method, item: p.item, amount: p.amount_cents, url: p.status === 'Due' ? payUrl(p.id) : null } : null };
}

// Daily (cron-owner): remind the owner to follow up on offers that still aren't accepted by their follow-up day. Owner only — nothing goes to families.
export async function offerFollowUps() {
  await ensureOffers();
  const due = await sql`SELECT o.code, o.kids, o.accepted_at, f.parent, f.phone FROM offers o JOIN families f ON f.id=o.family_id
    WHERE o.active AND o.follow_up IS NOT NULL AND o.follow_up <= ${today()}::date AND o.follow_up_sent IS NULL`;
  const open = due.filter((o) => !o.accepted_at);
  if (open.length) await notifyOwner(`Follow up: ${open.length} offer${open.length > 1 ? 's' : ''} not accepted yet`, [
    ...open.map((o) => `${o.kids} (${o.parent}${o.phone ? ', ' + o.phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3') : ''}) has not accepted yet: ${process.env.APP_URL || 'https://hub.handsfreesoccer.com'}/offer/${o.code}`),
    '', 'Reach out with a quick follow-up text.']);
  if (due.length) await sql`UPDATE offers SET follow_up_sent=now() WHERE code = ANY(${due.map((o) => o.code)}::text[])`;
  return { reminded: open.length };
}
