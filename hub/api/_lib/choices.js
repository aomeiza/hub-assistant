// Private "choose your option" pay pages: hub.handsfreesoccer.com/choose/<code>
// One link shows several options (each an existing Due payment) with its own secure card button.
// When one option is paid, the other options' unpaid payments are removed automatically.
import crypto from 'node:crypto';
import { sql } from './db.js';

let ready = false;
export async function ensureChoices() {
  if (ready) return;
  await sql`CREATE TABLE IF NOT EXISTS pay_choices (
    code TEXT PRIMARY KEY, family_id INT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    title TEXT NOT NULL, message TEXT NOT NULL DEFAULT '', options JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  ready = true;
}
const fail = (m) => Object.assign(new Error(m), { expose: true, status: 400 });

// options: [{pid, label, detail}]
export async function createChoice({ fid, title, message, options }) {
  await ensureChoices();
  const opts = (options || []).map((o) => ({ pid: parseInt(o.pid), label: String(o.label || '').trim().slice(0, 80), detail: String(o.detail || '').trim().slice(0, 300) }));
  if (opts.length < 2 || opts.some((o) => !(o.pid > 0) || !o.label)) throw fail('Give at least two options, each with a payment and a label');
  const rows = await sql`SELECT id FROM payments WHERE id = ANY(${opts.map((o) => o.pid)}::int[]) AND family_id=${fid} AND status='Due'`;
  if (rows.length !== opts.length) throw fail('Each option must be an unpaid payment for this family');
  const [f] = await sql`SELECT parent FROM families WHERE id=${fid}`;
  const code = (String(f.parent).split(/\s+/).pop().toLowerCase().replace(/[^a-z]/g, '') || 'family') + '-' + crypto.randomBytes(4).toString('hex');
  await sql`INSERT INTO pay_choices (code, family_id, title, message, options) VALUES (${code}, ${fid}, ${String(title || 'Training options').slice(0, 120)}, ${String(message || '').slice(0, 1500)}, ${JSON.stringify(opts)}::jsonb)`;
  return { ok: true, code, url: `${process.env.APP_URL || 'https://hub.handsfreesoccer.com'}/choose/${code}` };
}

export async function getChoice(code) {
  await ensureChoices();
  const [c] = await sql`SELECT * FROM pay_choices WHERE code=${String(code || '').toLowerCase()}`;
  if (!c) return null;
  const pays = await sql`SELECT id, amount_cents, status, method FROM payments WHERE id = ANY(${c.options.map((o) => o.pid)}::int[])`;
  const [f] = await sql`SELECT parent FROM families WHERE id=${c.family_id}`;
  return { ...c, parent: f?.parent || '', options: c.options.map((o) => ({ ...o, pay: pays.find((p) => p.id === o.pid) || null })) };
}

// Called after a payment is marked paid: drop the other unpaid options from the same choice page.
export async function settleChoice(paidId) {
  try {
    await ensureChoices();
    const cs = await sql`SELECT options FROM pay_choices WHERE options @> ${JSON.stringify([{ pid: paidId }])}::jsonb`;
    const others = cs.flatMap((c) => c.options.map((o) => o.pid)).filter((id) => id !== paidId);
    if (others.length) await sql`DELETE FROM payments WHERE id = ANY(${others}::int[]) AND status='Due'`;
  } catch (e) { console.error('settleChoice', e.message); }
}
