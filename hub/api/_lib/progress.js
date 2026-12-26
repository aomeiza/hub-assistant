// Parent partnership: monthly focus + milestones, weekly updates, session recaps,
// monthly progress reports, coach notes and the monthly parent check-in.
import { sql } from './db.js';
import { sendSMS, sendEmail, notifyOwner, famPhones } from './notify.js';
import { mac, checkMac } from './billing.js';
import { dl, t12 } from './catalog.js';

const APP = () => (process.env.APP_URL || 'https://hub.handsfreesoccer.com').replace(/\/$/, '');
export const PORTAL = () => `${APP()}/?v=progress`;
export const fail = (m, status = 400) => Object.assign(new Error(m), { expose: true, status });
export const chiToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
export const monthKey = (d = chiToday()) => d.slice(0, 7);
export const monthName = (k) => new Date(k + '-15T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

// The HandsFree Player Pathway: 6 skill areas, each rated on the same 4-step scale.
export const AREAS = [
  ['touch', 'Ball Mastery & First Touch', 'Controls the ball with both feet and sets up the next action with the first touch'],
  ['dribble', 'Dribbling & 1v1', 'Uses change of pace, change of direction and go-to moves to beat a defender'],
  ['pass', 'Passing & Receiving', 'Passes accurately with both feet and checks the space before receiving'],
  ['finish', 'Finishing', 'Picks a spot, strikes cleanly with laces and inside foot, reacts to rebounds'],
  ['speed', 'Speed & Agility', 'Accelerates quickly, changes direction with balance, lands and turns under control'],
  ['iq', 'Game IQ & Confidence', 'Makes good decisions, communicates, stays positive after mistakes'],
];
export const SCALE = ['', 'Learning it', 'Getting there', 'Got it', 'Game-ready'];

// Default monthly focus (owner can edit any month in the hub).
const DEFAULT_FOCUS = {
  1: ['Ball Mastery & Weak Foot', 'Sole rolls and inside–outside touches · Weak-foot passing and dribbling · 100-touch daily challenge', 'Five minutes a day of weak-foot touches at home makes a visible difference within a month — count them together.'],
  2: ['Passing & Vision', 'Inside-foot accuracy with both feet · Passing to space vs. to feet · Head up before the pass', 'Ask what they look at before they pass. A wall and a ball is all they need: 50 passes each foot.'],
  3: ['Speed & Functional Agility', 'Explosive first 5 steps · Change of direction with the ball · Balance, landing and deceleration', 'Look for quicker starts and fewer slips when they turn. Short sprints and cone weaves at the park help.'],
  4: ['Finishing', 'Placement over power · First-time finishes · Following shots for rebounds', 'Notice whether they pick a corner instead of blasting it. Ask them where they aimed.'],
  5: ['Game IQ & 1v1 Defending', 'Body shape and patience when defending · Recognising 2v1s · Talking to teammates', 'In games, watch whether they stay on their feet when defending and call for the ball.'],
  6: ['Summer Small-Sided Games', 'Applying skills in 2v2–4v4 games · Quick decisions under pressure · Playing with joy', 'Ask about their favourite game of the week and the best moment they had in it.'],
  7: ['Creativity & Moves', 'Building a personal move library · Combining moves · Using moves at the right time', 'Have them teach you one new move — explaining it locks it in.'],
  8: ['Pre-Season Sharpness', 'Match fitness and repeat sprints · Sharp touches at speed · Tryout and season readiness', 'Rest and hydration matter this month. Look for energy late in sessions.'],
  9: ['Combination Play', 'Give-and-go and wall passes · Movement off the ball · Third-player runs', 'In games, watch for passing and moving instead of standing after a pass.'],
  10: ['Confidence Under Pressure', 'Receiving with defenders close · Shielding the ball · Bouncing back from mistakes', 'Praise effort and bravery, not just goals. Ask what they tried that was hard.'],
  11: ['1v1 Attacking', 'Change of pace and direction · Two go-to moves (scissors, step-over, cut) · Attacking space with the first touch', 'Ask your player to show you their go-to move. Look for them taking on defenders instead of passing away under pressure.'],
  12: ['First Touch & Receiving', 'Receiving across the body · Cushioning balls out of the air · Scanning before the ball arrives', 'Watch whether the first touch sets them up to play forward. Wall passes with both feet help a lot.'],
};

// Monthly parent check-in (all checkbox answers). [key, question, options, max picks]
export const CHECKIN = [
  ['conf', "What changes have you noticed in your child's confidence this month?", ['More confident with the ball', 'Talks about training at home', 'Practices on their own', 'Tries new moves in games', 'More confident in games', 'Not much change yet', 'Seems less confident lately'], 7],
  ['enjoy', 'How much is your child enjoying training?', ['Loves it', 'Likes it', "It's okay", 'Not enjoying it'], 1],
  ['comms', 'How are our updates?', ['Just right', 'I want more updates', 'Too many messages'], 1],
  ['want', 'What should Coach focus on next?', AREAS.map((a) => a[1]), 2],
];

let ready;
export function ensureProgress() {
  return (ready ??= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS focus (month TEXT PRIMARY KEY, theme TEXT NOT NULL, work TEXT, tip TEXT)`;
    await sql`CREATE TABLE IF NOT EXISTS parent_updates (id SERIAL PRIMARY KEY, kind TEXT NOT NULL, session_id INT, family_ids INT[] NOT NULL DEFAULT '{}', title TEXT, body TEXT, video TEXT, sent INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS progress_reports (id SERIAL PRIMARY KEY, player_id INT NOT NULL, family_id INT NOT NULL, kind TEXT NOT NULL DEFAULT 'report', month TEXT, ratings JSONB, strengths TEXT, next_steps TEXT, body TEXT, video TEXT, sent_at TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS checkins (id SERIAL PRIMARY KEY, family_id INT NOT NULL, month TEXT NOT NULL, answers JSONB, note TEXT, created_at TIMESTAMPTZ DEFAULT now())`;
  })().catch((e) => { ready = null; throw e; }));
}

const s = (v, n) => String(v ?? '').trim().slice(0, n);
const okUrl = (u) => { u = s(u, 500); if (!u) return null; if (!/^https?:\/\//i.test(u)) u = 'https://' + u; try { new URL(u); return u; } catch { throw fail('That video link does not look right'); } };
export const checkinUrl = (fid) => `${APP()}/checkin.html?f=${fid}&t=${mac('k' + fid)}`;
export const checkinOk = (fid, t) => checkMac('k' + fid, t);

// Send a short text + a full email, respecting text opt-outs.
async function tell(f, subject, smsText, emailText) {
  const jobs = [];
  smsText = String(smsText).trim(); if (!/[.!?]$|https?:\/\/\S+$/.test(smsText)) smsText += '.';
  for (const ph of famPhones(f)) jobs.push(sendSMS(ph, `HandsFree Soccer: ${smsText} Reply STOP to opt out.`));
  if (f.email) jobs.push(sendEmail(f.email, subject, emailText));
  await Promise.allSettled(jobs);
  return jobs.length ? 1 : 0;
}

export async function getFocus(month = monthKey()) {
  await ensureProgress();
  const [r] = await sql`SELECT * FROM focus WHERE month=${month}`;
  if (r) return { month, theme: r.theme, work: r.work || '', tip: r.tip || '', custom: true };
  const d = DEFAULT_FOCUS[+month.slice(5, 7)];
  return { month, theme: d[0], work: d[1], tip: d[2], custom: false };
}
const nextMonths = (n) => { const out = []; const [y, m] = monthKey().split('-').map(Number); for (let i = 0; i < n; i++) { const d = new Date(Date.UTC(y, m - 1 + i, 15)); out.push(d.toISOString().slice(0, 7)); } return out; };

// Families training with us lately: a booking in the last 45 days or the next 30.
export async function activeFamilies() {
  return sql`SELECT DISTINCT f.* FROM families f JOIN bookings b ON b.family_id=f.id JOIN sessions s ON s.id=b.session_id
    WHERE NOT s.cancelled AND s.date >= (now() AT TIME ZONE 'America/Chicago')::date - 45 AND s.date <= (now() AT TIME ZONE 'America/Chicago')::date + 30 ORDER BY f.parent`;
}
// Owner-picked recipients (family ids) or, when none are given, every active family.
async function pickFams(fids) {
  if (!Array.isArray(fids)) return activeFamilies();
  const ids = [...new Set(fids.map(Number).filter((n) => n > 0))];
  if (!ids.length) throw fail('Pick at least one family');
  return sql`SELECT * FROM families WHERE id = ANY(${ids}) ORDER BY parent`;
}
async function activePlayers() {
  return sql`SELECT DISTINCT p.id, p.name, p.age, p.family_id, f.parent FROM players p JOIN families f ON f.id=p.family_id JOIN bookings b ON b.player_id=p.id JOIN sessions s ON s.id=b.session_id
    WHERE NOT s.cancelled AND s.date >= (now() AT TIME ZONE 'America/Chicago')::date - 45 AND s.date <= (now() AT TIME ZONE 'America/Chicago')::date + 30 ORDER BY f.parent, p.name`;
}
const vid = (v) => (v ? `\n\nVideo: ${v}` : '');
const portalLine = () => `\n\nSee all updates and your player's progress in the parent portal: ${PORTAL()}`;

// ---------- Personalised messages: {{child}} / {{parent}} ----------
const joinNames = (a) => (a.length <= 1 ? a[0] || '' : a.slice(0, -1).join(', ') + ' & ' + a[a.length - 1]);
// Kids who are training now (booked in the window); falls back to every kid in the family.
async function kidNames(fids) {
  const act = await activePlayers(), all = await sql`SELECT family_id, name FROM players WHERE family_id = ANY(${fids}) ORDER BY name`, out = {};
  for (const id of fids) { const a = act.filter((p) => p.family_id === id).map((p) => p.name); out[id] = a.length ? a : all.filter((p) => p.family_id === id).map((p) => p.name); }
  return out;
}
export function personalize(text, parent, kids) {
  const child = joinNames(kids || []) || 'your player', first = String(parent || '').trim().split(/\s+/)[0] || 'there';
  return String(text || '').replace(/\{\{\s*(child|children|kid|kids|player|name)\s*\}\}/gi, child).replace(/\{\{\s*parent\s*\}\}/gi, first);
}
const smsCut = (t, n = 300) => { t = t.replace(/\s*\n+\s*/g, ' ').trim(); if (t.length <= n) return t; const c = t.slice(0, n); return c.slice(0, Math.max(c.lastIndexOf(' '), n - 40)).replace(/[,;:\s]+$/, '') + '…'; };

// ---------- Parent portal ----------
export async function parentProgress(fid) {
  await ensureProgress();
  const month = monthKey();
  const kids = await sql`SELECT id, name, age FROM players WHERE family_id=${fid} ORDER BY name`;
  const att = await sql`SELECT b.player_id, to_char(s.date,'YYYY-MM-DD') AS d, s.time, s.kind, b.checked_in FROM bookings b JOIN sessions s ON s.id=b.session_id
    WHERE b.family_id=${fid} AND NOT s.cancelled AND s.date < (now() AT TIME ZONE 'America/Chicago')::date + 1 ORDER BY s.date DESC, s.time DESC LIMIT 200`;
  const reps = await sql`SELECT * FROM progress_reports WHERE family_id=${fid} AND sent_at IS NOT NULL ORDER BY created_at DESC LIMIT 60`;
  const ups = await sql`SELECT u.*, to_char(s.date,'YYYY-MM-DD') AS sd, s.time AS st FROM parent_updates u LEFT JOIN sessions s ON s.id=u.session_id WHERE ${fid} = ANY(u.family_ids) ORDER BY u.created_at DESC LIMIT 30`;
  const [ci] = await sql`SELECT id FROM checkins WHERE family_id=${fid} AND month=${month} LIMIT 1`;
  const [fam] = await sql`SELECT parent FROM families WHERE id=${fid}`, myKids = (await kidNames([fid]))[fid];
  const today = chiToday();
  return {
    focus: await getFocus(month), next: await getFocus(nextMonths(2)[1]), areas: AREAS, scale: SCALE,
    kids: kids.map((k) => {
      const mine = att.filter((a) => a.player_id === k.id && a.d <= today);
      const latest = reps.find((r) => r.player_id === k.id && r.kind === 'report');
      return {
        id: k.id, name: k.name, age: k.age,
        month: mine.filter((a) => a.d.startsWith(month)).length, total: mine.length, checked: mine.filter((a) => a.checked_in).length,
        recent: mine.slice(0, 6).map((a) => ({ d: a.d, time: a.time, kind: a.kind, in: a.checked_in })),
        report: latest ? repOut(latest) : null,
        notes: reps.filter((r) => r.player_id === k.id).slice(0, 12).map(repOut),
      };
    }),
    updates: ups.map(upOut).map((u) => ({ ...u, title: personalize(u.title, fam?.parent, myKids), body: personalize(u.body, fam?.parent, myKids) })),
    checkin: { month, label: monthName(month), done: !!ci, url: checkinUrl(fid) },
  };
}
const repOut = (r) => ({ id: r.id, kind: r.kind, month: r.month, label: r.month ? monthName(r.month) : '', ratings: r.ratings || {}, strengths: r.strengths || '', next: r.next_steps || '', body: r.body || '', video: r.video || '', d: new Date(r.created_at).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' }), sent: !!r.sent_at, pid: r.player_id, fid: r.family_id });
const upOut = (u) => ({ id: u.id, kind: u.kind, title: u.title || '', body: u.body || '', video: u.video || '', sent: u.sent, n: (u.family_ids || []).length, sd: u.sd || null, st: u.st || null, d: new Date(u.created_at).toLocaleDateString('en-US', { timeZone: 'America/Chicago', weekday: 'short', month: 'short', day: 'numeric' }) });

// ---------- Owner view ----------
export async function adminProgress() {
  await ensureProgress();
  const month = monthKey();
  const months = await Promise.all(nextMonths(6).map((m) => getFocus(m)));
  const players = await activePlayers();
  const reps = await sql`SELECT * FROM progress_reports ORDER BY created_at DESC LIMIT 300`;
  const ups = await sql`SELECT u.*, to_char(s.date,'YYYY-MM-DD') AS sd, s.time AS st FROM parent_updates u LEFT JOIN sessions s ON s.id=u.session_id ORDER BY u.created_at DESC LIMIT 40`;
  const cis = await sql`SELECT c.*, f.parent FROM checkins c JOIN families f ON f.id=c.family_id ORDER BY c.created_at DESC LIMIT 200`;
  const fams = await activeFamilies();
  const [auto] = await sql`SELECT value FROM settings WHERE key='checkin_auto'`;
  const [ciSent] = await sql`SELECT value FROM settings WHERE key=${'checkin_sent_' + month}`;
  return {
    month, label: monthName(month), months, areas: AREAS, scale: SCALE, checkinQ: CHECKIN,
    activeFamilies: fams.length, activeFids: fams.map((f) => f.id), auto: (auto?.value ?? 'on') === 'on', checkinSent: ciSent?.value || null,
    weeklyDraft: await getWeeklyDraft(),
    weeklySent: await weeklySentThisWeek(), reportAuto: ((await sql`SELECT value FROM settings WHERE key='report_autosend'`)[0]?.value ?? 'on') === 'on',
    players: players.map((p) => { const r = reps.find((x) => x.player_id === p.id && x.kind === 'report' && x.month === month); return { id: p.id, name: p.name, age: p.age, fid: p.family_id, parent: p.parent, report: r ? repOut(r) : null }; }),
    reports: reps.slice(0, 60).map(repOut),
    updates: ups.map(upOut),
    checkins: cis.map((c) => ({ id: c.id, fid: c.family_id, parent: c.parent, month: c.month, label: monthName(c.month), a: c.answers || {}, note: c.note || '', d: new Date(c.created_at).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' }) })),
  };
}

export const PROGRESS_ADMIN = {
  async saveFocus({ month, theme, work, tip }) {
    await ensureProgress();
    if (!/^\d{4}-\d{2}$/.test(month || '')) throw fail('Pick a month');
    if (!s(theme, 120)) throw fail('Enter the focus for the month');
    await sql`INSERT INTO focus (month, theme, work, tip) VALUES (${month}, ${s(theme, 120)}, ${s(work, 600)}, ${s(tip, 600)})
      ON CONFLICT (month) DO UPDATE SET theme=EXCLUDED.theme, work=EXCLUDED.work, tip=EXCLUDED.tip`;
    return { ok: true };
  },
  // A saved (unsent) weekly update. Prefills the Weekly update form; cleared when an update is sent.
  async saveWeeklyDraft({ title, body, video }) {
    await ensureProgress();
    title = s(title, 120); body = s(body, 4000);
    if (!title || !body) throw fail('Add a title and the update');
    const v = JSON.stringify({ title, body, video: okUrl(video) || '', at: new Date().toISOString() });
    await sql`INSERT INTO settings (key, value) VALUES ('weekly_draft', ${v}) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`;
    return { ok: true };
  },
  async clearWeeklyDraft() { await sql`DELETE FROM settings WHERE key='weekly_draft'`; return { ok: true }; },
  async sendWeekly({ title, body, video, fids }) {
    await ensureProgress();
    title = s(title, 120); body = s(body, 4000); video = okUrl(video);
    if (!title || !body) throw fail('Add a title and the update');
    const fams = await pickFams(fids);
    if (!fams.length) throw fail('No active families to send to yet (nobody has booked in the last 45 days)');
    let sent = 0;
    const names = await kidNames(fams.map((f) => f.id));
    for (const f of fams) {
      const t = personalize(title, f.parent, names[f.id]), b = personalize(body, f.parent, names[f.id]);
      const lead = b.replace(/^\s*(hi|hello|hey)\b[^\n]*\n+/i, '');
      sent += await tell(f, `This week at HandsFree Soccer: ${t}`, `${smsCut(lead)} Full update: ${PORTAL()}`, `${b}${vid(video)}${portalLine()}`);
    }
    await sql`INSERT INTO parent_updates (kind, family_ids, title, body, video, sent) VALUES ('weekly', ${fams.map((f) => f.id)}, ${title}, ${body}, ${video}, ${sent})`;
    await sql`DELETE FROM settings WHERE key='weekly_draft'`;
    return { ok: true, sent };
  },
  // Pick-up debrief: today's focus, one win, one home challenge -> every family on the roster.
  async postRecap({ sid, focus, win, home, video, fids }) {
    await ensureProgress();
    focus = s(focus, 300); win = s(win, 400); home = s(home, 400); video = okUrl(video);
    if (!focus) throw fail("Add today's focus");
    const [ss] = await sql`SELECT *, to_char(date,'YYYY-MM-DD') AS d FROM sessions WHERE id=${Number(sid)}`;
    if (!ss) throw fail('Session not found', 404);
    let fams = await sql`SELECT DISTINCT f.* FROM bookings b JOIN families f ON f.id=b.family_id WHERE b.session_id=${ss.id}`;
    if (!fams.length) throw fail('Nobody is booked in this session');
    if (Array.isArray(fids)) { const ids = fids.map(Number); fams = fams.filter((f) => ids.includes(f.id)); if (!fams.length) throw fail('Pick at least one family'); }
    const when = `${dl(ss.d)} ${t12(ss.time)}`;
    const body = [`Today's focus: ${focus}`, win && `Win of the day: ${win}`, home && `Home challenge: ${home}`].filter(Boolean).join('\n');
    let sent = 0;
    const names = await kidNames(fams.map((f) => f.id));
    for (const f of fams) { const b = personalize(body, f.parent, names[f.id]); sent += await tell(f, `Session recap — ${when}`, `Session recap (${when}). ${b.replace(/\n/g, '. ')}${video ? ` Video: ${video}` : ''}`, `Session recap — ${when}\n\n${b}${vid(video)}${portalLine()}`); }
    await sql`INSERT INTO parent_updates (kind, session_id, family_ids, title, body, video, sent) VALUES ('recap', ${ss.id}, ${fams.map((f) => f.id)}, ${'Session recap — ' + when}, ${body}, ${video}, ${sent})`;
    return { ok: true, sent };
  },
  // New report for this month, or edit any existing report by id. notify=false saves without messaging the family.
  async saveReport({ id, pid, ratings, strengths, next, video, send = true, notify }) {
    await ensureProgress();
    let old = null;
    if (id) { [old] = await sql`SELECT * FROM progress_reports WHERE id=${Number(id)} AND kind='report'`; if (!old) throw fail('Report not found', 404); pid = old.player_id; }
    const [p] = await sql`SELECT p.*, f.parent FROM players p JOIN families f ON f.id=p.family_id WHERE p.id=${Number(pid)}`;
    if (!p) throw fail('Player not found', 404);
    const r = {}; for (const [k] of AREAS) { const v = Number(ratings?.[k]); if (v >= 1 && v <= 4) r[k] = v; }
    if (Object.keys(r).length < AREAS.length) throw fail('Rate every skill area');
    strengths = s(strengths, 800); next = s(next, 800); video = okUrl(video);
    if (!strengths || !next) throw fail('Add a strength and a next step');
    const tellIt = notify ?? send;
    let row, month;
    if (old) {
      month = old.month;
      const sentAt = old.sent_at || (send ? new Date() : null);
      [row] = await sql`UPDATE progress_reports SET ratings=${JSON.stringify(r)}, strengths=${strengths}, next_steps=${next}, video=${video}, sent_at=${sentAt} WHERE id=${old.id} RETURNING id`;
    } else {
      month = monthKey();
      await sql`DELETE FROM progress_reports WHERE player_id=${p.id} AND kind='report' AND month=${month}`;
      [row] = await sql`INSERT INTO progress_reports (player_id, family_id, kind, month, ratings, strengths, next_steps, video, sent_at)
        VALUES (${p.id}, ${p.family_id}, 'report', ${month}, ${JSON.stringify(r)}, ${strengths}, ${next}, ${video}, ${send ? new Date() : null}) RETURNING id`;
    }
    if (send && tellIt) {
      const [f] = await sql`SELECT * FROM families WHERE id=${p.family_id}`;
      const lines = AREAS.map(([k, n]) => `• ${n}: ${SCALE[r[k]]}`).join('\n'), upd = old?.sent_at ? ' (updated)' : '';
      await tell(f, `${p.name}'s ${monthName(month)} progress report${upd}`, `${p.name}'s ${monthName(month)} progress report${upd ? ' was updated' : ' is ready'}: ${PORTAL()}`,
        `${p.name}'s progress report — ${monthName(month)}${upd}\n\n${lines}\n\nStrengths: ${strengths}\nNext focus: ${next}${vid(video)}\n\nScale: Learning it → Getting there → Got it → Game-ready${portalLine()}`);
    }
    return { ok: true, id: row.id };
  },
  async editNote({ id, body, video }) {
    await ensureProgress();
    body = s(body, 1500); video = okUrl(video);
    if (!body) throw fail('Write the note');
    const [row] = await sql`UPDATE progress_reports SET body=${body}, video=${video} WHERE id=${Number(id)} AND kind='note' RETURNING id`;
    if (!row) throw fail('Note not found', 404);
    return { ok: true };
  },
  async addNote({ pid, body, video, send = true }) {
    await ensureProgress();
    const [p] = await sql`SELECT * FROM players WHERE id=${Number(pid)}`;
    if (!p) throw fail('Player not found', 404);
    body = s(body, 1500); video = okUrl(video);
    if (!body) throw fail('Write the note');
    await sql`INSERT INTO progress_reports (player_id, family_id, kind, body, video, sent_at) VALUES (${p.id}, ${p.family_id}, 'note', ${body}, ${video}, now())`;
    if (send) { const [f] = await sql`SELECT * FROM families WHERE id=${p.family_id}`; await tell(f, `A note from Coach Omeiza about ${p.name}`, `Coach note about ${p.name}: ${body.slice(0, 300)}${video ? ` Video: ${video}` : ''}`, `${body}${vid(video)}${portalLine()}`); }
    return { ok: true };
  },
  async deleteUpdate({ id }) { await ensureProgress(); await sql`DELETE FROM parent_updates WHERE id=${Number(id)}`; return { ok: true }; },
  async deleteReport({ id }) { await ensureProgress(); await sql`DELETE FROM progress_reports WHERE id=${Number(id)}`; return { ok: true }; },
  async sendCheckins({ fids }) { return sendCheckins(true, fids); },
  async setReportAuto({ on }) { await sql`INSERT INTO settings (key, value) VALUES ('report_autosend', ${on ? 'on' : 'off'}) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`; return { ok: true }; },
  async setCheckinAuto({ on }) { await sql`INSERT INTO settings (key, value) VALUES ('checkin_auto', ${on ? 'on' : 'off'}) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`; return { ok: true }; },
};

// Monthly check-in to every active family (auto on the 1st, or by the owner).
export async function sendCheckins(manual = false, fids) {
  await ensureProgress();
  const month = monthKey();
  const fams = await pickFams(fids);
  if (!fams.length) { if (manual) throw fail('No active families to send to yet'); return { sent: 0 }; }
  const kids = await sql`SELECT family_id, name FROM players`;
  let sent = 0;
  for (const f of fams) {
    const [done] = await sql`SELECT 1 FROM checkins WHERE family_id=${f.id} AND month=${month}`;
    if (done && !Array.isArray(fids)) continue;
    const names = kids.filter((k) => k.family_id === f.id).map((k) => k.name).join(' & ') || 'your player';
    sent += await tell(f, `Quick ${monthName(month).split(' ')[0]} check-in about ${names}`, `Quick monthly check-in (1 minute): what changes have you noticed in ${names}'s confidence this month? ${checkinUrl(f.id)}`,
      `Hi ${f.parent.split(' ')[0]},\n\nYou see things at home we never get to see. This 1-minute check-in helps Coach Omeiza plan ${names}'s training:\n\n${checkinUrl(f.id)}\n\nThank you for being part of the team.`);
  }
  await sql`INSERT INTO settings (key, value) VALUES (${'checkin_sent_' + month}, ${chiToday()}) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`;
  return { ok: true, sent };
}

export async function submitCheckin(fid, b) {
  await ensureProgress();
  const [f] = await sql`SELECT * FROM families WHERE id=${Number(fid)}`;
  if (!f) throw fail('Family not found', 404);
  const ans = {}, a = b.answers || {};
  for (const [k, q, opts, max] of CHECKIN) {
    const picked = [...new Set((Array.isArray(a[k]) ? a[k] : []).filter((x) => opts.includes(x)))];
    if (picked.length > max) throw fail(`“${q}” — pick ${max == 1 ? 'one' : 'up to ' + max}`);
    if (!picked.length) throw fail(`Please answer: ${q}`);
    ans[k] = picked;
  }
  const note = s(b.note, 1000), month = monthKey();
  await sql`DELETE FROM checkins WHERE family_id=${f.id} AND month=${month}`;
  await sql`INSERT INTO checkins (family_id, month, answers, note) VALUES (${f.id}, ${month}, ${JSON.stringify(ans)}, ${note || null})`;
  const flag = ans.enjoy.includes('Not enjoying it') || ans.conf.includes('Seems less confident lately') || ans.comms.includes('I want more updates');
  await notifyOwner(`${flag ? 'Needs attention — ' : ''}Parent check-in: ${f.parent}`, [
    `${f.parent} sent their ${monthName(month)} check-in.`, `Confidence: ${ans.conf.join(', ')}`, `Enjoyment: ${ans.enjoy[0]}`, `Updates: ${ans.comms[0]}`, `Focus next: ${ans.want.join(', ')}`, note ? `Note: ${note}` : '',
    flag ? 'Tip: a quick call or a word at pick-up this week goes a long way.' : '',
  ]);
  return { ok: true };
}

// Called by the daily 5 PM cron: auto check-ins on the 1st; on the last day of the month, saved draft reports go out.
export async function progressCron() {
  await ensureProgress();
  const today = chiToday(), day = +today.slice(8, 10), out = {};
  const [auto] = await sql`SELECT value FROM settings WHERE key='checkin_auto'`;
  const [sentMark] = await sql`SELECT value FROM settings WHERE key=${'checkin_sent_' + monthKey()}`;
  if (day === 1 && (auto?.value ?? 'on') === 'on' && !sentMark) out.checkins = (await sendCheckins()).sent;
  if (isLastDay(today)) {
    const [as] = await sql`SELECT value FROM settings WHERE key='report_autosend'`;
    if ((as?.value ?? 'on') === 'on') {
      const drafts = await sql`SELECT * FROM progress_reports WHERE kind='report' AND month=${monthKey()} AND sent_at IS NULL`;
      for (const r of drafts) {
        try { await PROGRESS_ADMIN.saveReport({ id: r.id, ratings: r.ratings, strengths: r.strengths, next: r.next_steps, video: r.video, send: true }); }
        catch (e) { console.error('autosend report', r.id, e.message); }
      }
      if (drafts.length) out.draftsSent = drafts.length;
    }
  }
  return out;
}
const isLastDay = (d) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); return t.getUTCDate() === 1; };
const HUBP = () => `${APP()}/?v=parents`;
async function getWeeklyDraft() {
  const [r] = await sql`SELECT value FROM settings WHERE key='weekly_draft'`;
  if (!r) return null;
  try { const d = JSON.parse(r.value); return { title: d.title || '', body: d.body || '', video: d.video || '', d: new Date(d.at).toLocaleString('en-US', { timeZone: 'America/Chicago', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) }; } catch { return null; }
}
async function weeklySentThisWeek() {
  const [w] = await sql`SELECT 1 FROM parent_updates WHERE kind='weekly' AND created_at >= (date_trunc('week', now() AT TIME ZONE 'America/Chicago') AT TIME ZONE 'America/Chicago')`;
  return !!w;
}
// Called by the morning cron (8 AM Central): reminders to the owner by text + email.
//  Friday: send this week's update today. Saturday: follow-up if it still hasn't gone out.
//  25th: heads-up on reports. Last day of the month: reports are due today (drafts go out automatically at 5 PM).
export async function ownerNudges() {
  await ensureProgress();
  const today = chiToday(), day = +today.slice(8, 10), wd = new Date(today + 'T12:00:00').getDay(), out = {};
  if (wd === 5 || wd === 6) {
    if (!(await weeklySentThisWeek())) {
      const f = await getFocus(), fams = await activeFamilies();
      await notifyOwner(wd === 5 ? 'Friday: send the weekly parent update today' : 'Weekly parent update still not sent', [
        `This month's focus: ${f.theme}. ${fams.length} active famil${fams.length === 1 ? 'y' : 'ies'}.`,
        `Open Parents → Weekly update — it's pre-filled with each child's name ({{child}}). Takes 2 minutes: ${HUBP()}`,
      ]);
      out.weekly = wd === 5 ? 'friday' : 'saturday';
    }
  }
  const last = isLastDay(today);
  if (day === 25 || last) {
    const players = await activePlayers();
    const reps = await sql`SELECT player_id, sent_at FROM progress_reports WHERE kind='report' AND month=${monthKey()}`;
    const sent = (id) => reps.some((r) => r.player_id === id && r.sent_at), draft = (id) => reps.some((r) => r.player_id === id && !r.sent_at);
    const left = players.filter((p) => !sent(p.id)), drafts = left.filter((p) => draft(p.id)), todo = left.filter((p) => !draft(p.id));
    if (left.length) {
      await notifyOwner(last ? `Monthly progress reports are due today (${left.length} left)` : `${left.length} monthly progress report${left.length > 1 ? 's' : ''} due by the end of the month`, [
        todo.length ? `Not written yet: ${todo.map((p) => p.name).join(', ')}.` : '',
        drafts.length ? `Saved as drafts: ${drafts.map((p) => p.name).join(', ')}${last ? ' — these go to parents automatically at 5 PM today' : ''}.` : '',
        `Open Parents → Progress reports: ${HUBP()}`,
      ]);
      out.reports = left.length;
    }
  }
  return out;
}
