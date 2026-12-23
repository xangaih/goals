import { checkLogin, sessionCookie } from '../lib/auth.js';

export async function POST(request) {
  const body = await request.json().catch(() => null);
  const { name, password } = body ?? {};
  if (typeof name !== 'string' || typeof password !== 'string' || password.length > 200 || !checkLogin(name, password)) {
    return Response.json({ error: 'wrong' }, { status: 401 });
  }
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': sessionCookie() } });
}
