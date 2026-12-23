import assert from 'node:assert/strict';
import { createHmac, scryptSync } from 'node:crypto';
import { beforeEach, mock, test } from 'node:test';

process.env.AUTH_NAME = 'tester';
process.env.AUTH_PASSWORD_HASH = `aabb:${scryptSync('right', Buffer.from('aabb', 'hex'), 32).toString('hex')}`;
process.env.SESSION_SECRET = 'test-secret';

// In-memory stand-in for Vercel Blob, including its etag check.
const files = new Map();
let version = 0;
class BlobPreconditionFailedError extends Error {}
mock.module('@vercel/blob', {
  namedExports: {
    BlobPreconditionFailedError,
    get: async (path) => {
      const file = files.get(path);
      return file ? { stream: file.body, blob: { etag: file.etag } } : null;
    },
    put: async (path, body, options) => {
      await new Promise((resolve) => setTimeout(resolve, 2));
      if (files.has(path) && files.get(path).etag !== options.ifMatch) throw new BlobPreconditionFailedError();
      files.set(path, { body, etag: String(++version) });
    },
  },
});

const login = await import('../api/login.js');
const days = await import('../api/days.js');
const stats = await import('../api/stats.js');

const request = (method, body, cookie) =>
  new Request('http://test/', { method, body: typeof body === 'string' ? body : body && JSON.stringify(body), headers: cookie ? { cookie } : {} });
const signIn = async () => {
  const response = await login.POST(request('POST', { name: 'tester', password: 'right' }));
  return response.headers.get('set-cookie')?.split(';')[0];
};
const cookie = await signIn();

beforeEach(() => files.clear());

test('login accepts the right details only', async () => {
  const status = async (body) => (await login.POST(request('POST', body))).status;
  assert.equal(await status({ name: ' Tester ', password: 'right' }), 200);
  for (const body of [
    { name: 'tester', password: 'wrong' }, { name: 'other', password: 'right' }, { name: 'tester', password: '' },
    { name: 'tester' }, { name: ['tester'], password: 'right' }, { name: 'tester', password: 'x'.repeat(5000) }, 'not json', 'null',
  ]) assert.equal(await status(body), 401, JSON.stringify(body).slice(0, 60));
});

test('session cookie is locked down', async () => {
  const response = await login.POST(request('POST', { name: 'tester', password: 'right' }));
  const header = response.headers.get('set-cookie') ?? '';
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(header.includes(flag), flag);
});

test('nothing is readable or writable without a valid session', async () => {
  const past = String(Date.now() - 1000);
  const expired = `session=${past}.${createHmac('sha256', 'test-secret').update(past).digest('hex')}`;
  const later = `session=9999999999999.${cookie?.split('.')[1]}`;
  for (const bad of [undefined, 'session=', 'session=1.ab', expired, later, `${cookie}0`]) {
    for (const api of [days, stats]) {
      assert.equal((await api.GET(request('GET', undefined, bad))).status, 401);
      assert.equal((await api.PUT(request('PUT', { date: '2026-12-22', value: 1, name: 'weight' }, bad))).status, 401);
    }
  }
  assert.equal(files.size, 0);
});

test('days save, overwrite and clear', async () => {
  const put = async (date, value) => (await days.PUT(request('PUT', { date, value }, cookie))).json();
  assert.deepEqual(await (await days.GET(request('GET', undefined, cookie))).json(), {});
  assert.deepEqual(await put('2026-12-22', 500), { '2026-12-22': 500 });
  assert.deepEqual(await put('2026-12-22', -300), { '2026-12-22': -300 });
  assert.deepEqual(await put('2026-12-23', 0), { '2026-12-22': -300, '2026-12-23': 0 });
  assert.deepEqual(await put('2026-12-22', null), { '2026-12-23': 0 });
});

test('days reject bad input', async () => {
  for (const body of [
    { date: '2026-02-30', value: 1 }, { date: '2026-13-01', value: 1 }, { date: '__proto__', value: 1 }, { value: 1 },
    { date: '2026-12-22' }, { date: '2026-12-22', value: 1.5 }, { date: '2026-12-22', value: '5' }, { date: '2026-12-22', value: 100000 }, 'junk', 'null',
  ]) assert.equal((await days.PUT(request('PUT', body, cookie))).status, 400, JSON.stringify(body));
  assert.equal(files.size, 0);
});

test('stats save separately and reject bad input', async () => {
  const put = (body) => stats.PUT(request('PUT', body, cookie));
  const date = '2026-12-22';
  await put({ name: 'weight', date, value: 80.5 });
  await put({ name: 'bf', date, value: 15 });
  const response = await put({ name: 'bench', date, value: 100 });
  assert.deepEqual(await response.json(), { weight: { [date]: 80.5 }, bf: { [date]: 15 }, bench: { [date]: 100 } });
  for (const body of [
    { name: 'squat', date, value: 1 }, { name: '__proto__', date, value: 1 }, { name: 'constructor', date, value: 1 },
    { name: 'bf', date, value: 101 }, { name: 'weight', date, value: 0 }, { name: 'weight', date, value: -5 }, { name: 'weight', date: 'x', value: 5 }, { name: 'weight', date },
  ]) assert.equal((await put(body)).status, 400, JSON.stringify(body));
});

test('saves at the same moment do not lose each other', async () => {
  const dates = ['2026-12-22', '2026-12-23', '2026-12-24'];
  files.set('days.json', { body: '{}', etag: 'first' });
  const responses = await Promise.all(dates.map((date) => days.PUT(request('PUT', { date, value: 1 }, cookie))));
  assert.ok(responses.every((response) => response.ok));
  assert.deepEqual(Object.keys(JSON.parse(files.get('days.json').body)).sort(), dates);
});
