// 1-on-1 time requests: parents ask for a time when no private session fits.
import { sql } from './db.js';

export const REQ_DAYS = ['Tue', 'Thu', 'Fri', 'Sat'];
export const REQ_TIMES = ['4–5 PM', '5–6 PM', '6–7 PM', '7–8 PM'];
let ready = false;
export async function ensureReq() {
  if (ready) return;
  await sql`CREATE TABLE IF NOT EXISTS time_requests (
    id SERIAL PRIMARY KEY, family_id INT REFERENCES families(id) ON DELETE CASCADE, player_id INT REFERENCES players(id) ON DELETE CASCADE,
    days TEXT, times TEXT, note TEXT, status TEXT NOT NULL DEFAULT 'open', session_id INT, created_at TIMESTAMPTZ DEFAULT now())`;
  await sql`ALTER TABLE time_requests ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'private'`; // 'private' (1-on-1) | 'speed' (Speed & Agility)
  ready = true;
}
// Validate + normalize what the parent picked. Returns null if nothing usable.
export function cleanReq(r) {
  if (!r || typeof r !== 'object') return null;
  const days = (Array.isArray(r.days) ? r.days : []).filter((d) => REQ_DAYS.includes(d));
  const times = (Array.isArray(r.times) ? r.times : []).filter((t) => REQ_TIMES.includes(t));
  const note = String(r.note || '').trim().slice(0, 500);
  if (!note && (!days.length || !times.length)) return null;
  return { days: days.join(', '), times: times.join(', '), note };
}
export const reqText = (r) => [r.days && `Days: ${r.days}`, r.times && `Times: ${r.times}`, r.note && `Note: ${r.note}`].filter(Boolean).join('\n');
export async function addReq(fid, pid, r, status = 'open', kind = 'private') {
  await ensureReq();
  const [row] = await sql`INSERT INTO time_requests (family_id, player_id, days, times, note, status, kind) VALUES (${fid}, ${pid}, ${r.days}, ${r.times}, ${r.note}, ${status}, ${kind === 'speed' ? 'speed' : 'private'}) RETURNING id`;
  return row.id;
}
export async function getReq(id) {
  await ensureReq();
  const [r] = await sql`SELECT r.*, f.parent, f.phone, f.email, f.private_credits, f.speed_credits, p.name AS kid, p.age FROM time_requests r
    JOIN families f ON f.id=r.family_id LEFT JOIN players p ON p.id=r.player_id WHERE r.id=${id}`;
  return r;
}
export const phoneFmt = (p) => (p ? p.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3') : 'not given');
export async function alertNewReq(id, paidNote = '') {
  const { notifyOwner, notifyFamily } = await import('./notify.js');
  const r = await getReq(id); if (!r) return;
  const sp = r.kind === 'speed', K = sp ? 'Speed & Agility' : '1-on-1';
  await notifyOwner(`${K} time request: ${r.kid || 'player'}, ${r.parent}`, [
    `${r.parent} wants ${sp ? 'a Speed & Agility session' : 'a 1-on-1'} for ${r.kid || 'their player'}${r.age ? ` (age ${r.age})` : ''}.`, paidNote,
    reqText(r), sp ? `Speed & Agility credits on account: ${r.speed_credits || 0} (otherwise $20 is added as due when you schedule it)` : `1-on-1 credits on account: ${r.private_credits}`, '',
    `Phone: ${phoneFmt(r.phone)}`, `Email: ${r.email || 'not given'}`, '',
    `Schedule it from the Dashboard (Time requests > Schedule). The family is texted and emailed the confirmed time.`,
  ]);
  const [f] = await sql`SELECT * FROM families WHERE id=${r.family_id}`;
  await notifyFamily(f, `${K} request received`, `We got your ${K} request for ${r.kid || 'your player'} (${[r.days, r.times].filter(Boolean).join(' · ') || 'see note'}). Coach Omeiza will confirm a time with you within 24 hours.`);
}
