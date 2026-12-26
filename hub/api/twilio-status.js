// Twilio delivery status callback (POST) — records delivered / failed + carrier error code in sms_log.
import crypto from 'node:crypto';
import { sql } from './_lib/db.js';
import { updateSmsStatus } from './_lib/outbox.js';

export async function POST(request) {
  const raw = await request.text();
  const params = Object.fromEntries(new URLSearchParams(raw));
  const url = (process.env.APP_URL || '').replace(/\/$/, '') + '/api/twilio-status';
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  const expected = crypto.createHmac('sha1', process.env.TWILIO_AUTH_TOKEN || '').update(data).digest('base64');
  if (expected !== request.headers.get('x-twilio-signature')) return new Response('Forbidden', { status: 403 });
  if (params.MessageSid) await sql`UPDATE sms_log SET status=${params.MessageStatus || null}, error_code=COALESCE(${params.ErrorCode || null}, error_code), updated_at=now() WHERE sid=${params.MessageSid}`;
  if (params.MessageSid) await updateSmsStatus(params.MessageSid, params.MessageStatus, params.ErrorCode);
  return new Response('ok');
}
