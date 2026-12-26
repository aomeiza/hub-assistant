// Morning brief for the owner: today's sessions, money due, inbox, requests, leads, camp, feedback.
// Used by the 8 AM owner cron (sent by text + email) and by the assistant API (GET /api/assistant?target=brief).
import { sql } from './db.js';
import { KINDS } from './catalog.js';
import { CAMPS, CURRENT } from './camp.js';
import { planStatus } from './billing.js';

const TZ = 'America/Chicago';
const money = (c) => '$' + (Number(c || 0) / 100).toFixed(Number(c || 0) % 100 ? 2 : 0);
const safe = async (fn, fallback) => { try { return await fn(); } catch (e) { console.error('brief', e.message); return fallback; } };
const t12 = (t) => { const [h, m] = String(t).split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`; };

export async function briefData() {
  const [{ today, label }] = await sql`SELECT to_char((now() AT TIME ZONE ${TZ})::date,'YYYY-MM-DD') AS today,
                                              to_char((now() AT TIME ZONE ${TZ})::date,'Dy Mon FMDD') AS label`;
  const sessions = await safe(() => sql`
    SELECT s.id, s.time, s.kind, s.age_group AS age, s.cap,
           COALESCE(json_agg(json_build_object('name', p.name, 'in', b.checked_in) ORDER BY p.name) FILTER (WHERE b.id IS NOT NULL), '[]') AS players
    FROM sessions s LEFT JOIN bookings b ON b.session_id = s.id LEFT JOIN players p ON p.id = b.player_id
    WHERE NOT s.cancelled AND s.date = ${today}::date GROUP BY s.id ORDER BY s.time`, []);
  const [tomorrow] = await safe(() => sql`
    SELECT count(DISTINCT s.id)::int AS sessions, count(b.id)::int AS players
    FROM sessions s LEFT JOIN bookings b ON b.session_id = s.id
    WHERE NOT s.cancelled AND s.date = ${today}::date + 1`, [{ sessions: 0, players: 0 }]);
  const due = await safe(() => sql`
    SELECT p.id, f.parent, p.item, p.amount_cents, (now()::date - p.created_at::date) AS days
    FROM payments p JOIN families f ON f.id = p.family_id WHERE p.status = 'Due' ORDER BY p.created_at`, []);
  const paidYesterday = await safe(() => sql`
    SELECT count(*)::int AS n, COALESCE(sum(amount_cents),0)::int AS cents FROM payments
    WHERE status = 'Paid' AND created_at >= now() - interval '24 hours'`, [{ n: 0, cents: 0 }]);
  const inbox = await safe(() => sql`
    SELECT m.body, f.parent, m.created_at FROM messages m LEFT JOIN families f ON f.id = m.family_id
    WHERE m.direction = 'in' AND NOT m.read ORDER BY m.created_at DESC LIMIT 5`, []);
  const [unread] = await safe(() => sql`SELECT count(*)::int AS n FROM messages WHERE direction='in' AND NOT read`, [{ n: 0 }]);
  const requests = await safe(() => sql`
    SELECT r.id, f.parent, p.name AS kid, r.kind FROM time_requests r
    LEFT JOIN families f ON f.id = r.family_id LEFT JOIN players p ON p.id = r.player_id
    WHERE r.status = 'open' ORDER BY r.created_at`, []);
  const leads = await safe(() => sql`
    SELECT id, parent, kid, age, source, status, created_at FROM leads
    WHERE status NOT IN ('joined','notnow','lost') AND created_at >= now() - interval '7 days' ORDER BY created_at DESC LIMIT 10`, []);
  const surveys = await safe(() => sql`
    SELECT parent, player, created_at FROM questionnaires WHERE created_at >= now() - interval '24 hours' ORDER BY created_at DESC`, []);
  const tasks = await safe(() => sql`SELECT id, title FROM tasks WHERE NOT done ORDER BY id`, []);
  // Session plans running low (1 paid session left, or used up)
  const plans = await safe(async () => {
    const fams = await sql`SELECT * FROM families WHERE bill_after IS NOT NULL AND bill_start IS NOT NULL AND rate_cents IS NOT NULL AND NOT no_bill ORDER BY parent`;
    const out = [];
    for (const f of fams) { const st = await planStatus(f, today); if (!st.upcoming && st.left <= 1) out.push({ parent: f.parent, left: st.left, every: st.every, amount_cents: f.rate_cents, last: st.lastCovered }); }
    return out;
  }, []);
  const camp = CAMPS[CURRENT];
  const campRows = camp && !camp.cancelled && today <= camp.end ? await safe(() => sql`
    SELECT grp, status, count(*)::int AS n FROM camp_signups WHERE camp = ${CURRENT} GROUP BY grp, status`, []) : [];
  return {
    today, label,
    sessions: sessions.map((s) => ({ ...s, kindLabel: KINDS[s.kind] || s.kind })),
    tomorrow, due, paidLast24h: paidYesterday[0], unread: unread.n, inbox, requests, leads, surveys, tasks, plans,
    camp: camp && campRows.length ? { name: camp.name, dates: camp.dates, groups: camp.groups.map((g) => ({ title: g.title || g.name, paid: campRows.filter((r) => r.grp === g.id && r.status === 'Paid').reduce((a, r) => a + r.n, 0), pending: campRows.filter((r) => r.grp === g.id && r.status !== 'Paid').reduce((a, r) => a + r.n, 0), cap: g.cap })) } : null,
  };
}

// Short lines for the owner text + email. First lines are the most important (the text is cut at 600 chars).
export function briefLines(d) {
  const L = [];
  const booked = d.sessions.reduce((a, s) => a + s.players.length, 0);
  if (!d.sessions.length) L.push('Today: no sessions.');
  else {
    L.push(`Today: ${d.sessions.length} session${d.sessions.length == 1 ? '' : 's'}, ${booked} player${booked == 1 ? '' : 's'}.`);
    for (const s of d.sessions) L.push(`- ${t12(s.time)} ${s.kindLabel} ${s.age} (${s.players.length}/${s.cap}): ${s.players.map((p) => p.name).join(', ') || 'no one booked'}`);
  }
  if (d.due.length) {
    const total = d.due.reduce((a, p) => a + p.amount_cents, 0);
    L.push(`Payments due: ${d.due.length} (${money(total)}).`);
    for (const p of d.due.slice(0, 5)) L.push(`- ${p.parent}: ${money(p.amount_cents)} ${p.item}${p.days > 0 ? `, ${p.days} day${p.days == 1 ? '' : 's'}` : ''}`);
    if (d.due.length > 5) L.push(`- …and ${d.due.length - 5} more`);
  } else L.push('Payments due: none.');
  if (d.plans?.length) L.push(`Session plans: ${d.plans.map((p) => `${p.parent} ${p.left > 0 ? `1 session left (next ${money(p.amount_cents)} bill after ${p.last})` : `used up, ${money(p.amount_cents)} bill going out`}`).join(' · ')}.`);
  if (d.paidLast24h.n) L.push(`Paid in the last 24h: ${d.paidLast24h.n} (${money(d.paidLast24h.cents)}).`);
  if (d.unread) L.push(`Unread parent messages: ${d.unread}${d.inbox[0] ? ` (latest from ${d.inbox[0].parent || 'unknown'}: "${String(d.inbox[0].body).slice(0, 80)}")` : ''}.`);
  if (d.requests.length) L.push(`Open time requests: ${d.requests.length} (${d.requests.slice(0, 3).map((r) => r.kid || r.parent).join(', ')}).`);
  if (d.leads.length) L.push(`Active leads this week: ${d.leads.length} (${d.leads.slice(0, 3).map((l) => l.parent).join(', ')}).`);
  if (d.surveys.length) L.push(`New feedback forms: ${d.surveys.length} (${d.surveys.map((s) => s.parent || s.player).join(', ')}).`);
  if (d.camp) L.push(`${d.camp.name}: ${d.camp.groups.map((g) => `${g.title} ${g.paid} paid${g.pending ? ` + ${g.pending} pending` : ''}`).join(' · ')}.`);
  if (d.tasks.length) L.push(`Open tasks: ${d.tasks.length} (${d.tasks.slice(0, 3).map((t) => t.title).join('; ')}).`);
  L.push(`Tomorrow: ${d.tomorrow.sessions} session${d.tomorrow.sessions == 1 ? '' : 's'}, ${d.tomorrow.players} player${d.tomorrow.players == 1 ? '' : 's'}.`);
  return L;
}
