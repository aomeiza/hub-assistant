// Player & Parent Questionnaire (replaces the Google Form; all answers are checkboxes).
import { addLead } from './leads.js';
import { sql } from './db.js';
import { normPhone } from './catalog.js';
import { notifyOwner } from './notify.js';

// [key, question, options, max picks (1 = pick one), allowOther]
export const QUESTIONS = [
  ['level', "What is your player's current level?", ['New to soccer', 'Recreational', 'Competitive / Club', 'Select / Premier'], 1],
  ['goal', 'What is the main goal for training?', ['Have fun and build confidence', 'Earn more playing time', 'Make a team or prepare for tryouts', 'Long-term development (high school / college path)'], 4],
  ['skills', 'Which skills matter most right now?', ['First touch / ball control', 'Dribbling & 1v1', 'Passing', 'Shooting', 'Weak foot', 'Speed & footwork', 'Game IQ', 'Goalkeeping'], 3],
  ['success', 'What would success look like after 3 months?', ['More confident on the ball', 'Comfortable using the weak foot', 'Scoring or creating more goals', 'More playing time', 'Made the team they tried out for', 'Faster and fitter', 'Better decisions in games'], 7, true],
  ['format', 'Which training format?', ['Small group (max 5)', '1-on-1', 'Mix of both'], 1],
  ['freq', 'How often per week?', ['1x per week', '2x per week', '3x+ per week'], 1],
  ['budget', 'What is your monthly training budget?', ['$150–$200', '$200–$300', '$300–$400', '$400+'], 1],
];

let ready;
export const ensureSurvey = () => (ready ??= sql`CREATE TABLE IF NOT EXISTS questionnaires (id SERIAL PRIMARY KEY, family_id INT, player TEXT, age INT, parent TEXT, phone TEXT, email TEXT, answers JSONB, other TEXT, created_at TIMESTAMPTZ DEFAULT now())`.catch((e) => { ready = null; throw e; }));
const fail = (m) => Object.assign(new Error(m), { expose: true, status: 400 });

export async function submitSurvey(b, fid = null) {
  await ensureSurvey();
  const s = (v, n) => String(v || '').trim().slice(0, n);
  const player = s(b.player, 80), parent = s(b.parent, 80), email = s(b.email, 120), phone = normPhone(b.phone), age = Number(b.age);
  if (!player) throw fail("Enter your player's name");
  if (!(age >= 3 && age <= 18)) throw fail("Enter your player's age");
  if (!parent) throw fail('Enter the parent name');
  if (!phone && !email) throw fail('Enter a phone number or email');
  const ans = {}, a = b.answers || {};
  for (const [k, q, opts, max] of QUESTIONS) {
    const picked = [...new Set((Array.isArray(a[k]) ? a[k] : []).filter((x) => opts.includes(x)))];
    if (picked.length > max) throw fail(`“${q}” — pick ${max == 1 ? 'one' : 'up to ' + max}`);
    ans[k] = picked;
  }
  const other = s(b.other, 500);
  const missing = QUESTIONS.filter(([k]) => !ans[k].length && !(k == 'success' && other));
  if (missing.length) throw fail(`Please answer: ${missing[0][1]}`);
  if (!fid) { const [f] = await sql`SELECT id FROM families WHERE (${phone}::text IS NOT NULL AND phone=${phone}) OR (${email || null}::text IS NOT NULL AND lower(email)=lower(${email || null})) LIMIT 1`; fid = f?.id ?? null; }
  await sql`INSERT INTO questionnaires (family_id, player, age, parent, phone, email, answers, other) VALUES (${fid}, ${player}, ${age}, ${parent}, ${phone}, ${email || null}, ${JSON.stringify(ans)}, ${other || null})`;
  // Not a family yet -> add as a lead (email follow-ups; texts only with tips consent). Welcome waits for the evening run so bookers aren't messaged.
  if (!fid) await addLead({ parent, phone, email, kid: player, age, source: 'Questionnaire', sms_ok: false }, { welcomeNow: false }).catch((e) => console.error('lead from questionnaire', e.message));
  const line = (k) => ans[k].join(', ') || '—';
  await notifyOwner(`Questionnaire: ${player}, ${age}`, [
    `${parent} filled out the player questionnaire for ${player} (age ${age}).`,
    `Level: ${line('level')}`, `Goal: ${line('goal')}`, `Skills: ${line('skills')}`,
    `Success in 3 months: ${[...ans.success, other].filter(Boolean).join(', ') || '—'}`,
    `Format: ${line('format')} · ${line('freq')}`, `Budget: ${line('budget')}`, '',
    `Phone: ${phone ? phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3') : 'not given'}`, `Email: ${email || 'not given'}`,
  ]);
  return { ok: true };
}

export async function listSurveys() {
  await ensureSurvey();
  const r = await sql`SELECT * FROM questionnaires ORDER BY created_at DESC LIMIT 300`;
  return r.map((x) => ({ id: x.id, fid: x.family_id, player: x.player, age: x.age, parent: x.parent, phone: x.phone, email: x.email, a: typeof x.answers == 'string' ? JSON.parse(x.answers) : x.answers, other: x.other, d: new Date(x.created_at).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' }) }));
}
export async function deleteSurvey(id) { await ensureSurvey(); await sql`DELETE FROM questionnaires WHERE id=${Number(id)}`; return { ok: true }; }

// First-time families must fill out the questionnaire before their first booking.
// A family counts as returning once it has any booking, any paid payment, or a questionnaire on file.
export const SURVEY_MSG = 'Please fill out the quick player questionnaire before your first booking';
export const needSurvey = (msg = SURVEY_MSG) => Object.assign(new Error(msg), { expose: true, status: 409, need: 'survey' });
async function byContact(phone, email) {
  if (!phone && !email) return null;
  const [q] = await sql`SELECT id FROM questionnaires WHERE (${phone}::text IS NOT NULL AND phone=${phone}) OR (${email}::text IS NOT NULL AND lower(email)=lower(${email})) ORDER BY id DESC LIMIT 1`;
  return q || null;
}
export async function surveyDone({ fid = null, phone = null, email = null } = {}) {
  await ensureSurvey();
  if (fid) {
    const [x] = await sql`SELECT (EXISTS (SELECT 1 FROM questionnaires WHERE family_id=${fid})
      OR EXISTS (SELECT 1 FROM bookings WHERE family_id=${fid})
      OR EXISTS (SELECT 1 FROM payments WHERE family_id=${fid} AND status='Paid')) AS ok`;
    if (x?.ok) return true;
    const [f] = await sql`SELECT phone, email FROM families WHERE id=${fid}`;
    phone = phone || f?.phone || null; email = email || f?.email || null;
  }
  const q = await byContact(phone, email);
  if (q && fid) await sql`UPDATE questionnaires SET family_id=${fid} WHERE id=${q.id} AND family_id IS NULL`;
  return !!q;
}
export async function requireSurvey(opts) { if (!(await surveyDone(opts))) throw needSurvey(); }
