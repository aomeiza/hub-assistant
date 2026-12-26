// Leads + automatic follow-up ("tips newsletter").
// A lead = a parent who is interested but hasn't joined yet. Every lead gets:
//   1) a short welcome series (day 0, 2, 5 — editable), then
//   2) one weekly tip / youth-soccer news text on the newsletter day (default Wednesday, ~5 PM with the daily cron).
// Texts need the lead's text consent AND the global "lead texts" switch; email always works (with an unsubscribe link).
// Leads who become families (same phone or email + a booking or payment) are marked Joined and the follow-ups stop.
import { sql } from './db.js';
import { sendSMS, sendEmail, notifyOwner, toE164 } from './notify.js';
import { mac, checkMac } from './billing.js';
import { normPhone, locOf } from './catalog.js';
import { inviteForLead, endOfDayCentral, CAMPS, CURRENT } from './camp.js';

const APP = () => (process.env.APP_URL || 'https://hub.handsfreesoccer.com').replace(/\/$/, '');
const fail = (m, status = 400) => Object.assign(new Error(m), { expose: true, status });
const s = (v, n) => String(v ?? '').trim().slice(0, n);
const chiDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const chiWeekday = () => new Date(chiDay() + 'T12:00:00').getDay();
export const STATUSES = { new: 'New', contacted: 'Contacted', trial: 'Trial booked', joined: 'Joined', notnow: 'Not now' };
export const SOURCES = ['Tips sign-up form', 'Questionnaire', 'Referral', 'Event / clinic', 'Instagram / Facebook', 'Google', 'Walk-in / call', 'Other'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const unsubUrl = (id) => `${APP()}/api/leads?u=${id}&t=${mac('L' + id)}`;
export const SIGNUP_URL = () => `${APP()}/tips.html`;
export const CONSENT = 'Yes, text me weekly youth soccer tips, news and training offers from HandsFree Soccer Academy. About 1-2 messages per week. Msg & data rates may apply. Reply HELP for help, STOP to opt out. Consent is not required to buy anything.';

// Pre-written follow-ups. kind 'welcome' = sent `day` days after the lead is added (only while not joined).
// kind 'tip' / 'news' = the weekly rotation, in order. Tokens: {{parent}} {{child}} {{link}}.
const SEED = [
  ['welcome', 0, 'Welcome to HandsFree Soccer', "Hi {{parent}}, thanks for your interest in HandsFree Soccer! We coach ages 5-14 in small groups of 4-5 players at our indoor facility in McKinney, Tue/Thu/Fri/Sat evenings. Each week we'll send you one quick tip to help {{child}} grow. See times: {{link}}"],
  ['welcome', 2, 'A 5-minute drill for {{child}}', 'Quick tip for {{child}}: 5 minutes of ball touches every day beats one long session a week. Tonight try 50 sole rolls and 50 inside-outside touches with each foot. Count them together and try to beat it tomorrow.'],
  ['welcome', 5, 'Come see {{child}} train', '{{parent}}, want to see {{child}} train with us? Groups are 4-5 players, so every player gets lots of touches and coaching. Drop-in $40, 4 sessions $150, 8 sessions $250. Pick a time: {{link}}'],
  ['tip', 0, 'Tip of the week: the weak foot', "Tip of the week: make the weak foot a weapon. Have {{child}} start every home drill with the weaker foot. Players who use both feet beat defenders more easily and stand out at tryouts."],
  ['tip', 0, 'Tip of the week: a wall and a ball', 'Tip of the week: no partner needed. A wall and a ball is enough: 50 passes with each foot using the inside of the foot, ankle locked. Then try one-touch passes. 10 minutes, 3 times a week.'],
  ['tip', 0, 'Tip of the week: the ride home', "Tip of the week: the ride home matters. Instead of \"What went wrong?\" try \"What did you enjoy?\" and \"What's one thing you tried today?\" Kids who feel safe making mistakes try more and improve faster."],
  ['news', 0, 'Youth soccer: why small groups work', "Youth soccer insight: US Youth Soccer recommends small-sided games for young players because every child touches the ball far more often than in big games. That's why we keep our groups at 4-5 players."],
  ['tip', 0, 'Tip of the week: scanning', "Tip of the week: teach {{child}} to look over the shoulder before the ball arrives. Game: before you pass to them, hold up some fingers and have them call out the number before their first touch."],
  ['news', 0, 'Youth soccer: heading guidelines', 'Youth soccer insight parents often ask about: US Soccer guidelines say no heading for players 10 and under, and limited heading practice for ages 11-13. We follow those guidelines in every session.'],
  ['tip', 0, 'Tip of the week: sleep and water', 'Tip of the week: recovery is training too. Kids 6-12 need about 9-12 hours of sleep and teens about 8-10. Water before, during and after practice; regular practices do not need sugary sports drinks.'],
  ['news', 0, 'Youth soccer: play more than one sport', 'Youth soccer insight: pediatric experts recommend kids avoid specializing in one sport too early. Basketball, swimming and running build balance, coordination and agility that carry straight into soccer.'],
  ['tip', 0, 'Tip of the week: the right gear', 'Tip of the week: right-size gear. Size 3 ball for ages 8 and under, size 4 for about 8-12, size 5 for 13+. For indoor training: turf shoes or flat sneakers and a water bottle.'],
  ['tip', 0, 'Tip of the week: praise effort', 'Tip of the week: praise the effort, not just the goal. "I loved how you kept trying that move" builds the confidence {{child}} needs to take on defenders.'],
  ['tip', 0, 'Juggling challenge', "This week's challenge: have {{child}} write down their juggling record and try to beat it each day. Beginners can let the ball bounce once between touches. Feet and thighs only."],
  ['news', 0, 'Youth soccer: watch like a pro', "Watch a pro game together this week and pick one player in {{child}}'s position. Count how many times they look around before they get the ball. The best players scan all the time."],
  ['tip', 0, 'Tip of the week: first touch', 'Tip of the week: first touch. Have {{child}} receive the ball across the body with the back foot so they turn and face forward in one touch. Practice it off a wall: receive, turn, go.'],
  ['news', 0, 'Youth soccer: heel pain in growing players', "Youth soccer insight: heel pain in active kids about 8-14 is often Sever's disease, which is common during growth spurts. If {{child}} limps or has heel pain after practice, rest and check with your pediatrician."],
];

let ready;
export function ensureLeads() {
  return (ready ??= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS leads (id SERIAL PRIMARY KEY, parent TEXT NOT NULL, phone TEXT, email TEXT, kid TEXT, age INT, source TEXT, status TEXT NOT NULL DEFAULT 'new',
      notes TEXT, sms_ok BOOLEAN NOT NULL DEFAULT FALSE, sms_stop BOOLEAN NOT NULL DEFAULT FALSE, email_ok BOOLEAN NOT NULL DEFAULT TRUE, auto BOOLEAN NOT NULL DEFAULT TRUE,
      sent_ids INT[] NOT NULL DEFAULT '{}', last_auto DATE, last_nl DATE, family_id INT, consent_text TEXT, created_at TIMESTAMPTZ DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS lead_msgs (id SERIAL PRIMARY KEY, lead_id INT NOT NULL, dir TEXT NOT NULL DEFAULT 'out', channel TEXT, body TEXT, item_id INT, created_at TIMESTAMPTZ DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS lead_library (id SERIAL PRIMARY KEY, kind TEXT NOT NULL, day INT NOT NULL DEFAULT 0, title TEXT NOT NULL, body TEXT NOT NULL, pos INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ DEFAULT now())`;
    // Families on the weekly newsletter (email only; their text consent covers reminders/payments, not tips).
    await sql`ALTER TABLE families ADD COLUMN IF NOT EXISTS nl BOOLEAN NOT NULL DEFAULT true`;
    await sql`ALTER TABLE families ALTER COLUMN nl SET DEFAULT true`; // Dec 2: every new family joins the weekly tips (sent only if they have an email)
    await sql`ALTER TABLE families ADD COLUMN IF NOT EXISTS nl_email_ok BOOLEAN NOT NULL DEFAULT true`;
    await sql`ALTER TABLE families ADD COLUMN IF NOT EXISTS nl_sent INT[] NOT NULL DEFAULT '{}'`;
    await sql`ALTER TABLE families ADD COLUMN IF NOT EXISTS nl_last DATE`;
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM lead_library`;
    if (!n) for (let i = 0; i < SEED.length; i++) { const [kind, day, title, body] = SEED[i]; await sql`INSERT INTO lead_library (kind, day, title, body, pos) VALUES (${kind}, ${day}, ${title}, ${body}, ${i})`; }
  })().catch((e) => { ready = null; throw e; }));
}

async function setting(k, d) { const [r] = await sql`SELECT value FROM settings WHERE key=${k}`; return r ? r.value : d; }
const put = (k, v) => sql`INSERT INTO settings (key, value) VALUES (${k}, ${String(v)}) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`;
export async function leadConfig() { return { sms: (await setting('lead_sms', 'off')) === 'on', day: +(await setting('lead_nl_day', '3')), auto: (await setting('lead_auto', 'on')) === 'on' }; }

const first = (n) => String(n || '').trim().split(/\s+/)[0] || 'there';
export const fill = (t, l) => String(t).replace(/\{\{\s*parent\s*\}\}/gi, first(l.parent)).replace(/\{\{\s*child\s*\}\}/gi, l.kid ? first(l.kid) : 'your player').replace(/\{\{\s*link\s*\}\}/gi, APP());
const textable = (l, cfg) => cfg.sms && l.sms_ok && !l.sms_stop && !!l.phone;
const emailable = (l) => l.email_ok && !!l.email;

// Send one message to one lead (text if allowed + email if allowed). Returns the channels used.
async function deliver(l, title, body, cfg, itemId = null) {
  const txt = fill(body, l), subj = fill(title, l), used = [];
  if (textable(l, cfg)) { const r = await sendSMS(l.phone, `HandsFree Soccer: ${txt} Reply STOP to opt out.`).catch(() => ({})); if (r.ok || r.skipped) used.push('SMS'); }
  if (emailable(l)) {
    const fac = locOf('facility');
    const r = await sendEmail(l.email, subj, `${txt}\n\nBook a session or see the schedule: ${APP()}\n\nCoach Omeiza\nHandsFree Soccer Academy · ${fac.addr} · (469) 288-2265\n\nDon't want these tips? Unsubscribe: ${unsubUrl(l.id)}`).catch(() => ({}));
    if (r.ok || r.skipped) used.push('Email');
  }
  if (used.length) await sql`INSERT INTO lead_msgs (lead_id, dir, channel, body, item_id) VALUES (${l.id}, 'out', ${used.join(' + ')}, ${txt}, ${itemId})`;
  return used;
}

function leadFields(x) {
  const parent = s(x.parent, 80); if (!parent) throw fail('Parent name is required');
  const phone = x.phone ? normPhone(x.phone) : null; if (x.phone && !phone) throw fail('Phone should be 10 digits');
  const email = s(x.email, 120).toLowerCase() || null; if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw fail('That email does not look right');
  if (!phone && !email) throw fail('Enter a phone number or email');
  const age = x.age === '' || x.age == null ? null : Number(x.age); if (age != null && !(age >= 3 && age <= 18)) throw fail('Age should be 3-18');
  return { parent, phone, email, kid: s(x.kid, 80) || null, age, source: s(x.source, 60) || 'Other', notes: s(x.notes, 1000) || null, sms_ok: !!x.sms_ok, auto: x.auto !== false };
}

// Create (or update the existing lead with the same phone/email). Sends the day-0 welcome right away.
export async function addLead(x, { notify = false, consentText = null, welcomeNow = true } = {}) {
  await ensureLeads();
  const v = leadFields(x);
  const fam = await sql`SELECT id FROM families WHERE (${v.phone}::text IS NOT NULL AND (phone=${v.phone} OR phone2=${v.phone})) OR (${v.email}::text IS NOT NULL AND lower(email)=${v.email}) LIMIT 1`.catch(() => []);
  const [dup] = await sql`SELECT * FROM leads WHERE (${v.phone}::text IS NOT NULL AND phone=${v.phone}) OR (${v.email}::text IS NOT NULL AND lower(email)=${v.email}) LIMIT 1`;
  let l;
  if (dup) {
    [l] = await sql`UPDATE leads SET parent=${v.parent}, phone=COALESCE(${v.phone}, phone), email=COALESCE(${v.email}, email), kid=COALESCE(${v.kid}, kid), age=COALESCE(${v.age}, age),
      sms_ok = sms_ok OR ${v.sms_ok}, sms_stop = sms_stop AND NOT ${v.sms_ok}, email_ok = true, consent_text=COALESCE(${consentText}, consent_text),
      notes = CASE WHEN ${v.notes}::text IS NULL THEN notes ELSE concat_ws(E'\n', notes, ${v.notes}::text) END WHERE id=${dup.id} RETURNING *`;
  } else {
    [l] = await sql`INSERT INTO leads (parent, phone, email, kid, age, source, notes, sms_ok, auto, consent_text, family_id, status)
      VALUES (${v.parent}, ${v.phone}, ${v.email}, ${v.kid}, ${v.age}, ${v.source}, ${v.notes}, ${v.sms_ok}, ${v.auto}, ${consentText}, ${fam[0]?.id ?? null}, ${fam.length ? 'joined' : 'new'}) RETURNING *`;
  }
  let welcomed = [];
  if (!dup && welcomeNow && l.auto && l.status !== 'joined' && (await leadConfig()).auto) welcomed = await runLead(l, await leadConfig(), { now: true });
  if (notify) await notifyOwner(`New lead: ${v.parent}${v.kid ? ` (${v.kid}${v.age ? ', ' + v.age : ''})` : ''}`, [
    `${v.parent} ${dup ? 'signed up again' : 'signed up'} via ${v.source}.`, v.kid ? `Player: ${v.kid}${v.age ? `, age ${v.age}` : ''}` : '',
    `Phone: ${v.phone ? v.phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3') : 'not given'}${v.sms_ok ? ' (agreed to texts)' : ''}`, `Email: ${v.email || 'not given'}`,
    v.notes ? `Note: ${v.notes}` : '', fam.length ? 'This contact is already a family in the hub.' : 'They get the welcome message now and weekly tips automatically. Open the Leads tab to follow up.']);
  return { ok: true, id: l.id, updated: !!dup, welcomed };
}

// Next automatic message for one lead (max one per day). Welcome series first, then the weekly rotation on newsletter day.
async function runLead(l, cfg, { now = false, items = null, today = chiDay(), weekday = chiWeekday() } = {}) {
  if (!l.auto || l.status === 'joined') return [];
  if (!textable(l, cfg) && !emailable(l)) return [];
  if (!now && l.last_auto && String(l.last_auto instanceof Date ? l.last_auto.toISOString() : l.last_auto).slice(0, 10) === today) return [];
  items ??= await sql`SELECT * FROM lead_library WHERE active ORDER BY pos, id`;
  const sent = new Set(l.sent_ids || []);
  const ageDays = Math.floor((Date.parse(today + 'T12:00:00Z') - Date.parse(new Date(l.created_at).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }) + 'T12:00:00Z')) / 86400000);
  const welcome = items.filter((i) => i.kind === 'welcome' && !sent.has(i.id)).sort((a, b) => a.day - b.day || a.pos - b.pos);
  let pick = l.status === 'notnow' ? null : welcome.find((i) => i.day <= ageDays);
  const welcomeLeft = l.status !== 'notnow' && welcome.length > 0;
  if (!pick && !welcomeLeft && !now && weekday === cfg.day && ageDays >= 3) {
    const lastNl = l.last_nl ? String(l.last_nl instanceof Date ? l.last_nl.toISOString() : l.last_nl).slice(0, 10) : null;
    if (!lastNl || Date.parse(today) - Date.parse(lastNl) >= 5 * 86400000) pick = items.find((i) => i.kind !== 'welcome' && !sent.has(i.id));
  }
  if (!pick) return [];
  const used = await deliver(l, pick.title, pick.body, cfg, pick.id);
  if (used.length) await sql`UPDATE leads SET sent_ids = array_append(sent_ids, ${pick.id}), last_auto=${today}, last_nl = CASE WHEN ${pick.kind !== 'welcome'} THEN ${today}::date ELSE last_nl END WHERE id=${l.id}`;
  return used;
}

// Mark leads as Joined when they show up as a family with a booking or payment.
async function autoJoin() {
  return (await sql`UPDATE leads l SET status='joined', family_id=f.id FROM families f
    WHERE l.status <> 'joined' AND ((l.phone IS NOT NULL AND (f.phone=l.phone OR f.phone2=l.phone)) OR (l.email IS NOT NULL AND lower(f.email)=lower(l.email)))
      AND (EXISTS (SELECT 1 FROM bookings b WHERE b.family_id=f.id) OR EXISTS (SELECT 1 FROM payments p WHERE p.family_id=f.id AND p.status='Paid')) RETURNING l.id`).length;
}

export const famUnsubUrl = (id) => `${APP()}/api/leads?fu=${id}&t=${mac('F' + id)}`;
export async function famUnsubscribe(id, t) {
  if (!checkMac('F' + id, t)) return false;
  await ensureLeads();
  await sql`UPDATE families SET nl_email_ok=false WHERE id=${Number(id)}`;
  return true;
}
// Weekly newsletter for families: on newsletter day, the next tip/news item each family hasn't had, by email.
export async function familyNewsletter(cfg, items, { today = chiDay(), weekday = chiWeekday(), dry = false } = {}) {
  if (!cfg.auto || weekday !== cfg.day) return { sent: 0 };
  const pool = items.filter((i) => i.kind !== 'welcome');
  const fams = await sql`SELECT f.*, (SELECT array_agg(split_part(p.name,' ',1) ORDER BY p.id) FROM players p WHERE p.family_id=f.id) AS kidlist
    FROM families f WHERE f.nl AND f.nl_email_ok AND f.email IS NOT NULL AND (f.nl_last IS NULL OR f.nl_last <= ${today}::date - 5) ORDER BY f.id`;
  let sent = 0; const plan = [];
  for (const f of fams) {
    const kl = f.kidlist || []; f.kids = kl.length > 1 ? kl.slice(0, -1).join(', ') + ' & ' + kl.at(-1) : kl[0] || null;
    const got = new Set(f.nl_sent || []), pick = pool.find((i) => !got.has(i.id));
    if (!pick) continue;
    const who = { parent: f.parent, kid: f.kids || null };
    const kidsIn = (t) => String(t).replace(/\{\{\s*child\s*\}\}/gi, f.kids || 'your player');
    plan.push({ fid: f.id, parent: f.parent, kids: f.kids, title: fill(kidsIn(pick.title), who), body: fill(kidsIn(pick.body), who) });
    if (dry) continue;
    const fac = locOf('facility');
    const r = await sendEmail(f.email, fill(kidsIn(pick.title), who), `${fill(kidsIn(pick.body), who)}\n\nSee the schedule or book: ${APP()}\n\nCoach Omeiza\nHandsFree Soccer Academy · ${fac.addr} · (469) 288-2265\n\nDon't want these weekly tips? Unsubscribe: ${famUnsubUrl(f.id)}`).catch(() => ({}));
    if (r.ok || r.skipped) { sent++; await sql`UPDATE families SET nl_sent = array_append(nl_sent, ${pick.id}), nl_last=${today} WHERE id=${f.id}`; }
  }
  return dry ? { plan } : { sent };
}

// Daily cron (~5 PM Central).
export async function leadsCron(opts = {}) {
  await ensureLeads();
  const cfg = await leadConfig(), joined = await autoJoin();
  if (!cfg.auto) return { joined, sent: 0, off: true };
  const items = await sql`SELECT * FROM lead_library WHERE active ORDER BY pos, id`;
  const leads = await sql`SELECT * FROM leads WHERE auto AND status <> 'joined' ORDER BY id`;
  let sent = 0, families = {};
  for (const l of leads) { try { if ((await runLead(l, cfg, { items, ...opts })).length) sent++; } catch (e) { console.error('lead follow-up', l.id, e.message); } }
  try { families = await familyNewsletter(cfg, items, opts); } catch (e) { console.error('family newsletter', e.message); families = { error: e.message }; }
  return { joined, sent, families };
}

// Morning owner nudge on newsletter day if some leads have no new tip left to receive.
export async function leadsOwnerNudge(weekday = chiWeekday()) {
  await ensureLeads();
  const cfg = await leadConfig();
  if (!cfg.auto || weekday !== cfg.day) return null;
  const items = await sql`SELECT id FROM lead_library WHERE active AND kind <> 'welcome'`;
  const leads = await sql`SELECT sent_ids FROM leads WHERE auto AND status NOT IN ('joined') AND (email IS NOT NULL OR (sms_ok AND NOT sms_stop))`;
  const stuck = leads.filter((l) => items.every((i) => (l.sent_ids || []).includes(i.id))).length;
  if (!stuck) return null;
  await notifyOwner(`Add a new tip for your leads today`, [`${stuck} lead${stuck == 1 ? ' has' : 's have'} received every tip in your list, so they get nothing this week.`,
    'Add a tip or a piece of youth soccer news in Leads → Follow-up messages before 5 PM and it goes out automatically.', `${APP()}/?v=leads`]);
  return { stuck };
}

// STOP / START from a lead's phone (called by the Twilio webhook). on = false (STOP) | true (START) | null (ignore)
export async function leadOptOut(e164, on) {
  if (on == null) return;
  await ensureLeads();
  const ids = (await sql`SELECT id, phone FROM leads WHERE phone IS NOT NULL`).filter((l) => toE164(l.phone) === e164).map((l) => l.id);
  for (const id of ids) await sql`UPDATE leads SET sms_stop=${!on} WHERE id=${id}`;
}
export async function leadByPhone(e164) {
  await ensureLeads();
  return (await sql`SELECT id, parent, phone FROM leads WHERE phone IS NOT NULL ORDER BY id DESC`).find((l) => toE164(l.phone) === e164) || null;
}
export async function unsubscribe(id, t) {
  if (!checkMac('L' + id, t)) return false;
  await ensureLeads();
  await sql`UPDATE leads SET email_ok=false WHERE id=${Number(id)}`;
  return true;
}

const fmtD = (d) => new Date(d).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' });
export async function leadsState() {
  await ensureLeads();
  await autoJoin();
  const cfg = await leadConfig();
  const leads = await sql`SELECT * FROM leads ORDER BY created_at DESC LIMIT 1000`;
  const items = await sql`SELECT * FROM lead_library ORDER BY (kind='welcome') DESC, CASE WHEN kind='welcome' THEN day ELSE 0 END, pos, id`;
  const msgs = await sql`SELECT * FROM lead_msgs ORDER BY created_at DESC LIMIT 3000`;
  const byLead = {}; for (const m of msgs) (byLead[m.lead_id] ||= []).push(m);
  const got = {}; for (const l of leads) for (const i of l.sent_ids || []) got[i] = (got[i] || 0) + 1;
  return {
    famNl: (await sql`SELECT count(*) FILTER (WHERE nl AND nl_email_ok AND email IS NOT NULL)::int AS on, count(*) FILTER (WHERE nl AND email IS NULL)::int AS noemail, count(*) FILTER (WHERE nl AND NOT nl_email_ok)::int AS unsub FROM families`)[0],
    cfg, statuses: STATUSES, sources: SOURCES, days: DAYS, signupUrl: SIGNUP_URL(),
    leads: leads.map((l) => ({ id: l.id, parent: l.parent, phone: l.phone || '', email: l.email || '', kid: l.kid || '', age: l.age, source: l.source || '', status: l.status, notes: l.notes || '',
      sms_ok: l.sms_ok, sms_stop: l.sms_stop, email_ok: l.email_ok, auto: l.auto, fid: l.family_id, d: fmtD(l.created_at), at: new Date(l.created_at).toISOString(), sentN: (l.sent_ids || []).length,
      last: byLead[l.id]?.[0] ? { d: fmtD(byLead[l.id][0].created_at), dir: byLead[l.id][0].dir } : null,
      history: (byLead[l.id] || []).slice(0, 30).map((m) => ({ d: fmtD(m.created_at), dir: m.dir, ch: m.channel, body: m.body })) })),
    items: items.map((i) => ({ id: i.id, kind: i.kind, day: i.day, title: i.title, body: i.body, active: i.active, got: got[i.id] || 0 })),
  };
}

export const LEADS_ADMIN = {
  async addLead(x) { return addLead(x); },
  async editLead({ id, ...x }) {
    await ensureLeads();
    const v = leadFields(x);
    const st = STATUSES[x.status] ? x.status : 'new';
    await sql`UPDATE leads SET parent=${v.parent}, phone=${v.phone}, email=${v.email}, kid=${v.kid}, age=${v.age}, source=${v.source}, notes=${v.notes}, sms_ok=${v.sms_ok}, auto=${v.auto}, status=${st} WHERE id=${Number(id)}`;
    return { ok: true };
  },
  async setStatus({ id, status }) { await ensureLeads(); if (!STATUSES[status]) throw fail('Unknown status'); await sql`UPDATE leads SET status=${status} WHERE id=${Number(id)}`; return { ok: true }; },
  async setAuto({ id, on }) { await ensureLeads(); await sql`UPDATE leads SET auto=${!!on} WHERE id=${Number(id)}`; return { ok: true }; },
  async deleteLead({ id }) { await ensureLeads(); await sql`DELETE FROM lead_msgs WHERE lead_id=${Number(id)}`; await sql`DELETE FROM leads WHERE id=${Number(id)}`; return { ok: true }; },
  // rows: "Parent, Phone, Email, Child, Age" (one per line; tab or comma separated)
  async importLeads({ rows, source, sms_ok }) {
    const out = { added: 0, updated: 0, errors: [] };
    const lines = String(rows || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      const c = lines[i].split(/\t|,/).map((x) => x.trim());
      if (i === 0 && /parent|name/i.test(c[0]) && /phone|email/i.test(lines[i])) continue;
      const email = c.find((x) => x.includes('@')) || '', rest = c.filter((x) => x !== email);
      try { const r = await addLead({ parent: rest[0], phone: rest[1], email, kid: rest[2], age: rest[3] ? Number(rest[3]) : null, source: source || 'Other', sms_ok: !!sms_ok }); r.updated ? out.updated++ : out.added++; }
      catch (e) { out.errors.push(`Line ${i + 1}: ${e.expose ? e.message : 'could not add'}`); }
    }
    return out;
  },
  // A one-off message to selected leads (ids) or every subscribed lead (all: true).
  async message({ ids, all, title, body, sms, email, addToList, campExpires }) {
    await ensureLeads();
    title = s(title, 120) || 'News from HandsFree Soccer'; body = s(body, 1200);
    if (!body) throw fail('Write a message first');
    const cfg = await leadConfig(), useCfg = { ...cfg, sms: cfg.sms && sms !== false };
    let item = null;
    if (addToList) { const [{ p }] = await sql`SELECT COALESCE(max(pos), 0) + 1 AS p FROM lead_library`; [item] = await sql`INSERT INTO lead_library (kind, title, body, pos) VALUES ('news', ${title}, ${body}, ${p}) RETURNING *`; }
    const leads = all ? await sql`SELECT * FROM leads WHERE status <> 'joined' ORDER BY id` : await sql`SELECT * FROM leads WHERE id = ANY(${(ids || []).map(Number)})`;
    // {{camplink}} = this lead's own private 4-day camp invite link (created per lead, optional expiry date).
    const camp = /\{\{\s*camplink\s*\}\}/i.test(title + body);
    if (camp && !CAMPS[CURRENT]?.deals?.['4day']) throw fail('The current camp has no private multi-day offer, so {{camplink}} links are off. Remove {{camplink}} and use hub.handsfreesoccer.com/camp instead.');
    const exp = camp && campExpires ? endOfDayCentral(campExpires) : null;
    if (camp && campExpires && !exp) throw fail('Pick a valid expiry date for the camp links');
    let n = 0;
    for (const l of leads) {
      const ll = email === false ? { ...l, email_ok: false } : l;
      let b = body, tt = title;
      if (camp) {
        if (!textable(ll, useCfg) && !emailable(ll)) continue;
        const url = `${APP()}/camp4?i=${await inviteForLead(l, exp)}`;
        b = body.replace(/\{\{\s*camplink\s*\}\}/gi, url); tt = title.replace(/\{\{\s*camplink\s*\}\}/gi, url);
      }
      const used = await deliver(ll, tt, b, useCfg, item?.id ?? null);
      if (used.length) { n++; if (item) await sql`UPDATE leads SET sent_ids = array_append(sent_ids, ${item.id}) WHERE id=${l.id}`; if (l.status === 'new' && !all) await sql`UPDATE leads SET status='contacted' WHERE id=${l.id}`; }
    }
    return { ok: true, sent: n, of: leads.length };
  },
  async saveItem({ id, kind, day, title, body, active }) {
    await ensureLeads();
    kind = ['welcome', 'tip', 'news'].includes(kind) ? kind : 'tip'; title = s(title, 120); body = s(body, 1200);
    if (!title || !body) throw fail('Add a title and the message');
    day = Math.max(0, Math.min(60, Number(day) || 0));
    if (id) await sql`UPDATE lead_library SET kind=${kind}, day=${day}, title=${title}, body=${body}, active=${active !== false} WHERE id=${Number(id)}`;
    else { const [{ p }] = await sql`SELECT COALESCE(max(pos), 0) + 1 AS p FROM lead_library`; await sql`INSERT INTO lead_library (kind, day, title, body, pos) VALUES (${kind}, ${day}, ${title}, ${body}, ${p})`; }
    return { ok: true };
  },
  async deleteItem({ id }) { await ensureLeads(); await sql`DELETE FROM lead_library WHERE id=${Number(id)}`; return { ok: true }; },
  async moveItem({ id, dir }) {
    await ensureLeads();
    const list = await sql`SELECT id FROM lead_library WHERE kind <> 'welcome' ORDER BY pos, id`;
    const i = list.findIndex((x) => x.id === Number(id)), j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= list.length) return { ok: true };
    [list[i], list[j]] = [list[j], list[i]];
    for (let k = 0; k < list.length; k++) await sql`UPDATE lead_library SET pos=${100 + k} WHERE id=${list[k].id}`;
    return { ok: true };
  },
  async setConfig({ sms, day, auto }) {
    await ensureLeads();
    if (sms != null) await put('lead_sms', sms ? 'on' : 'off');
    if (day != null) await put('lead_nl_day', Math.max(0, Math.min(6, Number(day))));
    if (auto != null) await put('lead_auto', auto ? 'on' : 'off');
    return { ok: true, cfg: await leadConfig() };
  },
};

// Public sign-up from /tips.html
export async function publicSignup(b) {
  const sms = !!b.sms_ok && !!normPhone(b.phone);
  return addLead({ parent: b.parent, phone: b.phone, email: b.email, kid: b.kid, age: b.age, source: 'Tips sign-up form', notes: s(b.note, 400) || null, sms_ok: sms }, { notify: true, consentText: sms ? CONSENT : null });
}
