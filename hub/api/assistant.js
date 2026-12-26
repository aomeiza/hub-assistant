// Owner's AI assistant (Claude) API. Locked by the ASSISTANT_KEY environment variable.
//   GET  /api/assistant?target=brief            -> morning brief (JSON + text lines)
//   GET  /api/assistant?target=state|progress|leads|outbox|questionnaire[&...]  -> same data the owner screens see
//   POST /api/assistant {target, op, approved:true, ...}  -> runs an existing owner action (action|leads|progress|outbox|questionnaire)
// Every POST must carry approved:true (the owner approved this exact action, incl. any message text). All calls are logged.
import crypto from 'node:crypto';
import { sql } from './_lib/db.js';
import { json, err, sign } from './_lib/http.js';
import { briefData, briefLines } from './_lib/brief.js';
import * as state from './state.js';
import * as action from './action.js';
import * as leads from './leads.js';
import * as progress from './progress.js';
import * as outbox from './outbox.js';
import * as questionnaire from './questionnaire.js';

const MODS = { state, action, leads, progress, outbox, questionnaire };

function authorized(request) {
  const key = process.env.ASSISTANT_KEY || '';
  const got = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (key.length < 24 || !got) return false;
  const a = crypto.createHash('sha256').update(got).digest(), b = crypto.createHash('sha256').update(key).digest();
  return crypto.timingSafeEqual(a, b);
}

async function log(method, target, op, ok) {
  try {
    await sql`CREATE TABLE IF NOT EXISTS assistant_log (id SERIAL PRIMARY KEY, method TEXT, target TEXT, op TEXT, ok BOOLEAN, created_at TIMESTAMPTZ DEFAULT now())`;
    await sql`INSERT INTO assistant_log (method, target, op, ok) VALUES (${method}, ${target}, ${op || null}, ${ok})`;
  } catch (e) { console.error('assistant_log', e.message); }
}

// Re-issue the request to an owner endpoint as the owner (short-lived signed session, never sent to a browser).
function asOwner(request, method, body) {
  const url = new URL(request.url);
  url.searchParams.delete('target');
  const headers = { cookie: `hfs_session=${sign({ role: 'admin', via: 'assistant' })}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  return new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

export async function GET(request) {
  if (!authorized(request)) return err('Unauthorized', 401);
  const target = new URL(request.url).searchParams.get('target') || 'brief';
  try {
    if (target === 'brief') { const d = await briefData(); await log('GET', target, null, true); return json({ ...d, lines: briefLines(d) }); }
    const mod = MODS[target];
    if (!mod?.GET) return err('Unknown target', 404);
    const res = await mod.GET(asOwner(request, 'GET'));
    await log('GET', target, null, res.ok);
    return res;
  } catch (e) { console.error('assistant GET', e); await log('GET', target, null, false); return err('Something went wrong', 500); }
}

export async function POST(request) {
  if (!authorized(request)) return err('Unauthorized', 401);
  const { target = 'action', approved, ...b } = await request.json().catch(() => ({}));
  if (approved !== true) return err('Owner approval required: resend with approved:true after the owner OKs this exact action.', 409);
  const mod = MODS[target];
  if (!mod?.POST || target === 'state') return err('Unknown target', 404);
  try {
    const res = await mod.POST(asOwner(request, 'POST', b));
    await log('POST', target, b.op, res.ok);
    return res;
  } catch (e) { console.error('assistant POST', e); await log('POST', target, b.op, false); return err('Something went wrong', 500); }
}
