import { rentalState } from './_lib/rentals.js';
import { campAdminState } from './_lib/camp.js';
import { migrate } from './_lib/migrate.js';
// Returns everything the UI needs, scoped to the logged-in user.
import { sql } from './_lib/db.js';
import { json, err, getUser } from './_lib/http.js';
import { payUrl, setupUrl, getSettings, planStatus } from './_lib/billing.js';
import { ensureReq } from './_lib/requests.js';

export async function GET(request) {
  await migrate();
  const u = getUser(request);
  if (!u) return guest();
  const admin = u.role === 'admin';
  const fid = u.fid ?? 0;
  const fams = admin ? await sql`SELECT * FROM families ORDER BY parent` : await sql`SELECT * FROM families WHERE id=${fid}`;
  const players = await sql`SELECT * FROM players WHERE ${admin} OR family_id=${fid} ORDER BY name`;
  const standing = await sql`SELECT * FROM standing WHERE ${admin} OR family_id=${fid} ORDER BY weekday, time`;
  const sessions = await sql`SELECT id, to_char(date,'YYYY-MM-DD') AS date, time, dur, kind, age_group AS age, room, coach, cap, loc, team_fid
                             FROM sessions WHERE NOT cancelled AND date >= (now() AT TIME ZONE 'America/Chicago')::date - 1
                             AND date < GREATEST((now() AT TIME ZONE 'America/Chicago')::date + ${admin ? 63 : 28}::int, (date_trunc('month', now() AT TIME ZONE 'America/Chicago') + interval '2 months')::date) ORDER BY date, time`;
  const bookings = await sql`SELECT b.*, p.name FROM bookings b JOIN players p ON p.id=b.player_id
                             JOIN sessions s ON s.id=b.session_id WHERE s.date >= (now() AT TIME ZONE 'America/Chicago')::date - 1`;
  const payments = admin ? await sql`SELECT * FROM payments ORDER BY created_at` : await sql`SELECT * FROM payments WHERE family_id=${fid} ORDER BY created_at`;
  const out = await sql`SELECT * FROM messages WHERE direction='out' AND (${admin} OR family_id IS NULL OR family_id=${fid}) ORDER BY created_at DESC LIMIT 50`;
  const inbox = admin ? await sql`SELECT * FROM messages WHERE direction='in' ORDER BY created_at DESC LIMIT 100` : [];
  const tasks = admin ? await sql`SELECT * FROM tasks ORDER BY id` : [];
  await ensureReq();
  const reqs = await sql`SELECT r.*, p.name AS kid FROM time_requests r LEFT JOIN players p ON p.id=r.player_id WHERE r.status='open' AND (${admin} OR r.family_id=${fid}) ORDER BY r.created_at`;
  const settings = await getSettings();
  const when = (d) => new Date(d).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const day = (d) => d.toISOString?.().slice(0, 10) ?? String(d).slice(0, 10);
  const plans = {};
  if (admin) for (const f of fams) {
    if (f.no_bill) plans[f.id] = { mode: 'never' };
    else if (f.bill_after && f.bill_start && f.rate_cents != null) plans[f.id] = { mode: 'sessions', ...(await planStatus(f)) };
    else if (f.bill_start && f.rate_cents != null) plans[f.id] = { mode: 'monthly', start: day(f.bill_start) };
  }

  const rent = admin ? { ...(await rentalState()), ...(await campAdminState()) } : {};
  return json({
    role: u.role, me: u.fid ?? null, ...rent,
    settings: { zelle: settings.zelle ?? '469-288-2265 (HandsFree Soccer Academy LLC)', venmo: settings.venmo ?? 'handsfree' },
    families: fams.map((f) => ({
      id: f.id, parent: f.parent, phone: f.phone || '', phone2: admin ? f.phone2 || '' : undefined, phone2Name: admin ? f.phone2_name || '' : undefined, phone2Stop: admin ? f.phone2_sms === false : undefined, email: f.email || '', credits: f.credits, pcredits: f.private_credits, scredits: f.speed_credits || 0, waiver: f.waiver,
      rate: f.rate_cents == null ? null : f.rate_cents / 100, period: f.rate_period, method: f.pay_method, billDay: f.bill_day,
      plan: admin ? plans[f.id] || null : undefined,
      card: f.stripe_pm ? (f.card_label || 'Card on file') : '', notes: admin ? f.notes : undefined,
      setupUrl: process.env.APP_URL ? setupUrl(f.id) : '',
      kids: players.filter((p) => p.family_id === f.id).map((p) => ({ id: p.id, n: p.name, a: p.age })),
      standing: standing.filter((s) => s.family_id === f.id).map((s) => ({ id: s.id, pid: s.player_id, wd: s.weekday, time: s.time })),
    })),
    sessions: sessions.map(({ team_fid, ...s }) => ({ ...s, team: !team_fid ? null : admin ? team_fid : team_fid === u.fid ? 'mine' : 'other', roster: bookings.filter((b) => b.session_id === s.id)
      .map((b) => admin || b.family_id === u.fid ? { bid: b.id, fid: b.family_id, pid: b.player_id, kid: b.name, in: b.checked_in, pay: b.pay, st: !!b.standing_id, cf: b.confirm || null } : { fid: 0, kid: 'Reserved' }) })),
    payments: payments.map((p) => ({ id: p.id, d: day(p.created_at), fid: p.family_id, item: p.item, amt: p.amount_cents / 100, st: p.status, m: p.method || '',
      url: p.status === 'Due' && process.env.APP_URL ? payUrl(p.id) : undefined })),
    messages: out.reverse().map((m) => ({ d: when(m.created_at), to: m.audience, ch: m.channel, body: m.body })),
    inbox: inbox.reverse().map((m) => ({ id: m.id, from: m.family_id, body: m.body, d: when(m.created_at), read: m.read })),
    tasks: tasks.map((t) => ({ id: t.id, t: t.title, done: t.done })),
    requests: reqs.map((r) => ({ id: r.id, kind: r.kind || 'private', fid: r.family_id, pid: r.player_id, kid: r.kid || '', days: r.days || '', times: r.times || '', note: r.note || '', d: when(r.created_at) })),
  });
}

// Public view for visitors who aren't logged in: open sessions (no names) + settings.
async function guest() {
  const sessions = await sql`SELECT s.id, to_char(s.date,'YYYY-MM-DD') AS date, s.time, s.dur, s.kind, s.age_group AS age, s.room, s.coach, s.cap, s.loc, s.team_fid,
      (SELECT count(*)::int FROM bookings b WHERE b.session_id=s.id) AS n
    FROM sessions s WHERE NOT s.cancelled AND s.date >= (now() AT TIME ZONE 'America/Chicago')::date
    AND s.date < GREATEST((now() AT TIME ZONE 'America/Chicago')::date + 28, (date_trunc('month', now() AT TIME ZONE 'America/Chicago') + interval '2 months')::date) ORDER BY s.date, s.time`;
  const settings = await getSettings();
  return json({
    role: 'guest', me: null,
    settings: { zelle: settings.zelle ?? '', venmo: settings.venmo ?? '' },
    families: [], payments: [], messages: [], inbox: [], tasks: [],
    sessions: sessions.map(({ n, team_fid, ...s }) => ({ ...s, team: team_fid ? 'other' : null, roster: Array.from({ length: n }, () => ({ fid: 0, kid: 'Reserved' })) })),
  });
}
