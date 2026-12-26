import crypto from 'node:crypto';
const SECRET = () => process.env.SESSION_SECRET || 'dev-secret';
export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } });
export const err = (msg, status = 400) => json({ error: msg }, status);

// Signed cookie session: base64(payload).hmac
export function sign(payload) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 1000 * 60 * 60 * 24 * 30 })).toString('base64url');
  const mac = crypto.createHmac('sha256', SECRET()).update(body).digest('base64url');
  return `${body}.${mac}`;
}
export function verify(token) {
  if (!token) return null;
  const [body, mac] = token.split('.');
  const good = crypto.createHmac('sha256', SECRET()).update(body || '').digest('base64url');
  if (!mac || mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return null;
  const p = JSON.parse(Buffer.from(body, 'base64url').toString());
  return p.exp > Date.now() ? p : null;
}
export function getUser(request) {
  const m = (request.headers.get('cookie') || '').match(/hfs_session=([^;]+)/);
  return verify(m && m[1]);
}
export const setCookie = (token) =>
  `hfs_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${token ? 2592000 : 0}`;
export const hash = (s) => crypto.createHash('sha256').update(s + SECRET()).digest('hex');
