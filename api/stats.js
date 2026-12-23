import { isLoggedIn } from '../lib/auth.js';
import { isDate, json } from '../lib/http.js';
import { readStats, setStat } from '../lib/store.js';

const MAX = { weight: 999, bf: 100, bench: 999 };

export async function GET(request) {
  if (!isLoggedIn(request)) return json({ error: 'login' }, 401);
  return json(await readStats());
}

// value: a number, or null to remove that date's entry.
export async function PUT(request) {
  if (!isLoggedIn(request)) return json({ error: 'login' }, 401);
  const { name, date, value } = (await request.json().catch(() => null)) ?? {};
  const nameOk = typeof name === 'string' && Object.hasOwn(MAX, name);
  const valueOk = value === null || (Number.isFinite(value) && value > 0 && value <= MAX[name]);
  if (!nameOk || !isDate(date) || !valueOk) return json({ error: 'invalid' }, 400);
  return json(await setStat(name, date, value));
}
