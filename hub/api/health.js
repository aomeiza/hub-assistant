import { json } from './_lib/http.js';
import { sql } from './_lib/db.js';
import { SCHEMA } from './_lib/schema.js';
import { emailReady } from './_lib/notify.js';

let ready = null;
function ensureSchema() {
  if (!ready) {
    const stmts = SCHEMA.split('\n').filter(l => !l.trim().startsWith('--')).join('\n')
      .split(';').map(s => s.trim()).filter(Boolean);
    ready = (async () => { for (const s of stmts) await sql(s); })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

export async function GET() {
  let db = false;
  try { await ensureSchema(); await sql('SELECT 1'); db = true; } catch (e) { console.error('db', e.message); }
  let recentTexts = [];
  if (db) try { recentTexts = await sql('SELECT to_last4, status, error_code, error_msg, created_at FROM sms_log ORDER BY id DESC LIMIT 5'); } catch {}
  let ownerAlerts = [];
  if (db) try { ownerAlerts = (await sql('SELECT ok, error, created_at FROM owner_alerts ORDER BY id DESC LIMIT 5')); } catch {}
  return json({ recentTexts, ownerAlerts, live: true, db, stripe: !!process.env.STRIPE_SECRET_KEY, webhook: !!process.env.STRIPE_WEBHOOK_SECRET, sms: !!process.env.TWILIO_ACCOUNT_SID, email: emailReady() });
}
