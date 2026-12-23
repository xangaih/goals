import { BlobPreconditionFailedError, get, put } from '@vercel/blob';

const PATH = 'days.json';

async function load() {
  const result = await get(PATH, { access: 'private', useCache: false });
  if (!result) return { days: {} };
  return { days: await new Response(result.stream).json(), etag: result.blob.etag };
}

export async function readDays() {
  return (await load()).days;
}

// The etag check stops two saves at once from overwriting each other.
export async function setDay(date, value) {
  for (let attempt = 0; ; attempt++) {
    const { days, etag } = await load();
    if (value === null) delete days[date];
    else days[date] = value;
    try {
      await put(PATH, JSON.stringify(days), {
        access: 'private',
        contentType: 'application/json',
        ...(etag ? { allowOverwrite: true, ifMatch: etag } : {}),
      });
      return days;
    } catch (error) {
      if (!(error instanceof BlobPreconditionFailedError) || attempt >= 4) throw error;
    }
  }
}
