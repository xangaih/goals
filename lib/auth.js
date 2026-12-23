import { createHmac, scryptSync, timingSafeEqual } from 'node:crypto';

const MAX_AGE = 60 * 60 * 24 * 365;

function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const sign = (text) => createHmac('sha256', env('SESSION_SECRET')).update(text).digest('hex');

function equal(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// AUTH_PASSWORD_HASH is "<salt hex>:<scrypt hex>".
export function checkLogin(name, password) {
  const [salt, hash] = env('AUTH_PASSWORD_HASH').split(':');
  const passwordOk = equal(scryptSync(password, Buffer.from(salt, 'hex'), 32).toString('hex'), hash);
  return passwordOk && name.trim().toLowerCase() === env('AUTH_NAME').toLowerCase();
}

export function sessionCookie() {
  const expires = String(Date.now() + MAX_AGE * 1000);
  return `session=${expires}.${sign(expires)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`;
}

export function isLoggedIn(request) {
  const cookie = request.headers.get('cookie') ?? '';
  const match = cookie.match(/(?:^|;\s*)session=(\d+)\.([0-9a-f]+)/);
  return !!match && equal(match[2], sign(match[1])) && Number(match[1]) > Date.now();
}
