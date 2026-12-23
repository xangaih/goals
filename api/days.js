import { isLoggedIn } from '../lib/auth.js';
import { readDays, setDay } from '../lib/store.js';

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

const isDate = (text) => {
  if (typeof text !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !isNaN(date) && date.toISOString().startsWith(text);
};

export async function GET(request) {
  if (!isLoggedIn(request)) return json({ error: 'login' }, 401);
  return json(await readDays());
}

// value: positive = deficit, negative = surplus, null = clear the day.
export async function PUT(request) {
  if (!isLoggedIn(request)) return json({ error: 'login' }, 401);
  const { date, value } = (await request.json().catch(() => null)) ?? {};
  const valueOk = value === null || (Number.isInteger(value) && Math.abs(value) <= 99999);
  if (!isDate(date) || !valueOk) return json({ error: 'invalid' }, 400);
  return json(await setDay(date, value));
}
