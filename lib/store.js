import { BlobPreconditionFailedError, get, put } from '@vercel/blob';

const DAYS = 'days.json';
const STATS = 'stats.json';

async function load(path) {
  const result = await get(path, { access: 'private', useCache: false });
  if (!result) return { data: {} };
  return { data: await new Response(result.stream).json(), etag: result.blob.etag };
}

// The etag check stops two saves at once from overwriting each other.
async function update(path, change) {
  for (let attempt = 0; ; attempt++) {
    const { data, etag } = await load(path);
    change(data);
    try {
      await put(path, JSON.stringify(data), {
        access: 'private',
        contentType: 'application/json',
        ...(etag ? { allowOverwrite: true, ifMatch: etag } : {}),
      });
      return data;
    } catch (error) {
      if (!(error instanceof BlobPreconditionFailedError) || attempt >= 4) throw error;
    }
  }
}

function assign(entries, date, value) {
  if (value === null) delete entries[date];
  else entries[date] = value;
}

export const readDays = async () => (await load(DAYS)).data;
export const setDay = (date, value) => update(DAYS, (days) => assign(days, date, value));

// Shape: { weight: { "2026-12-22": 80.5 }, bf: {...}, bench: {...} }
export const readStats = async () => (await load(STATS)).data;
export const setStat = (name, date, value) =>
  update(STATS, (stats) => assign((stats[name] ??= {}), date, value));
