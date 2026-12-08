/*
 * Tests for the Studio's support server (studio/api). They live outside src/
 * so the app's own type check, which runs on Vercel without the Studio's
 * packages installed, never follows them into studio/.
 */
import { describe, expect, it } from 'vitest';

import { createSupport } from '../studio/api/_lib/support';
import {
  createImageStore,
  createSanityImages,
  decodeImage,
  IMAGE_LIMITS,
  imageSize,
  isImagePath,
  newImagePath,
  signedAddress,
  sniff,
  SUPPORT_BUCKET,
} from '../studio/api/_lib/support-images';

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const WEBP = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ');
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

const SUPABASE = 'https://abc.supabase.co';
const UUID_PATH = /^support-[0-9a-f-]{36}\.jpg$/;

describe('checking a picture on the server', () => {
  it('knows JPEG, PNG and WebP by their first bytes', () => {
    expect(sniff(JPEG)).toBe('image/jpeg');
    expect(sniff(PNG)).toBe('image/png');
    expect(sniff(WEBP)).toBe('image/webp');
    expect(sniff(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
  });

  it('decodes base64 and data URLs', () => {
    expect(decodeImage(`data:image/jpeg;base64,${b64(JPEG)}`)).toMatchObject({ type: 'image/jpeg' });
    expect(decodeImage(b64(PNG))).toMatchObject({ type: 'image/png' });
  });

  it('refuses what isn’t a picture, or is too large', () => {
    expect(decodeImage(b64(new TextEncoder().encode('%PDF-1.7')))).toEqual({
      error: 'Only photos and screenshots (JPEG, PNG or WebP) can be sent.',
    });
    expect(decodeImage('not base64!')).toHaveProperty('error');
    expect(decodeImage(undefined)).toHaveProperty('error');
    const huge = new Uint8Array(IMAGE_LIMITS.bytes + 10);
    huge.set(JPEG);
    expect(decodeImage(b64(huge))).toEqual({ error: 'That picture is too large.' });
  });

  it('reads the size from the header', () => {
    // PNG: IHDR width and height, big-endian, at bytes 16 and 20.
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
    png.set([0, 0, 0x02, 0xe3, 0, 0, 0x06, 0x40], 16);
    expect(imageSize(png, 'image/png')).toEqual({ width: 739, height: 1600 });
    // JPEG: an APP0 segment, then SOF0 with height 1600 and width 739.
    const jpeg = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x06, 0x40, 0x02, 0xe3, 3, 0, 0, 0, 0,
    ]);
    expect(imageSize(jpeg, 'image/jpeg')).toEqual({ width: 739, height: 1600 });
    expect(imageSize(JPEG, 'image/jpeg')).toEqual({ width: 0, height: 0 });
  });
});

describe('picture names in the private bucket', () => {
  it('are random, carry nothing about the person, and only ours are accepted', () => {
    const name = newImagePath('image/jpeg');
    expect(name).toMatch(UUID_PATH);
    expect(isImagePath(name)).toBe(true);
    expect(newImagePath('image/png', '00000000-0000-4000-8000-000000000000')).toBe(
      'support-00000000-0000-4000-8000-000000000000.png',
    );
    for (const bad of ['../secret.jpg', 'support-x.jpg', 'other/support-00000000-0000-4000-8000-000000000000.jpg', '', 3]) {
      expect(isImagePath(bad)).toBe(false);
    }
  });

  it('turns Storage’s relative signed address into a whole one', () => {
    const base = `${SUPABASE}/storage/v1`;
    expect(signedAddress(base, '/object/sign/support-images/a.jpg?token=t')).toBe(
      `${SUPABASE}/storage/v1/object/sign/support-images/a.jpg?token=t`,
    );
    expect(signedAddress(base, 'https://x.example/a?token=t')).toBe('https://x.example/a?token=t');
  });
});

/** A stand-in for Supabase Storage and Auth: records calls, answers like the REST API. */
function fakeStorage(options: { bucketMissing?: boolean } = {}) {
  const calls: { url: string; method: string; headers: Record<string, string>; body: unknown }[] = [];
  let bucketMissing = options.bucketMissing ?? false;
  const http = (async (url: string, init: RequestInit = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ url, method, headers, body });
    if (url.endsWith('/storage/v1/bucket')) {
      bucketMissing = false;
      return new Response('{}');
    }
    if (url.includes(`/object/sign/${SUPPORT_BUCKET}`)) {
      const { paths } = body as { paths: string[] };
      return new Response(
        JSON.stringify(paths.map((path) => ({ path, signedURL: `/object/sign/${SUPPORT_BUCKET}/${path}?token=t`, error: null }))),
      );
    }
    if (url.includes(`/object/${SUPPORT_BUCKET}/`) && method === 'POST') {
      if (bucketMissing) {
        return new Response('{"statusCode":"404","error":"Bucket not found","message":"Bucket not found"}', { status: 400 });
      }
      return new Response('{"Key":"x"}');
    }
    if (url.endsWith(`/object/${SUPPORT_BUCKET}`) && method === 'DELETE') return new Response('[]');
    if (url.endsWith('/auth/v1/user')) return new Response(JSON.stringify({ id: 'u1', email: 'a@b.c' }));
    if (url.includes('sanity.io')) return new Response('{}');
    return new Response('{}', { status: 404 });
  }) as unknown as typeof fetch;
  return { http, calls };
}

describe('storing pictures in the private bucket', () => {
  it('uploads with the service role under a random name and reads the size', async () => {
    const { http, calls } = fakeStorage();
    const stored = await createImageStore(SUPABASE, 'service', http).upload(JPEG, 'image/jpeg');
    expect(stored.path).toMatch(UUID_PATH);
    expect(calls[0].url).toBe(`${SUPABASE}/storage/v1/object/${SUPPORT_BUCKET}/${stored.path}`);
    expect(calls[0].headers.Authorization).toBe('Bearer service');
    expect(calls[0].headers['x-upsert']).toBe('false');
  });

  it('makes the bucket, private, when it doesn’t exist yet', async () => {
    const { http, calls } = fakeStorage({ bucketMissing: true });
    const stored = await createImageStore(SUPABASE, 'service', http).upload(JPEG, 'image/jpeg');
    expect(stored.path).toMatch(UUID_PATH);
    const create = calls.find((call) => call.url.endsWith('/storage/v1/bucket'));
    expect(create?.body).toEqual({ id: SUPPORT_BUCKET, name: SUPPORT_BUCKET, public: false });
    expect(calls.filter((call) => call.url.includes(`/object/${SUPPORT_BUCKET}/`))).toHaveLength(2);
  });

  it('signs addresses for an hour, only for names it made', async () => {
    const { http, calls } = fakeStorage();
    const good = 'support-00000000-0000-4000-8000-000000000000.jpg';
    const signed = await createImageStore(SUPABASE, 'service', http).sign([good, '../etc/passwd', good]);
    expect(calls[0].body).toEqual({ expiresIn: 3600, paths: [good] });
    expect(signed.get(good)).toBe(`${SUPABASE}/storage/v1/object/sign/${SUPPORT_BUCKET}/${good}?token=t`);
  });

  it('deletes objects in one request, and does nothing without any', async () => {
    const { http, calls } = fakeStorage();
    const store = createImageStore(SUPABASE, 'service', http);
    await store.remove([]);
    const good = 'support-00000000-0000-4000-8000-000000000000.png';
    await store.remove([good, 'not-ours.png']);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: 'DELETE', body: { prefixes: [good] } });
  });

  it('is off without the service role key', async () => {
    const store = createImageStore(SUPABASE, undefined);
    expect(store.configured).toBe(false);
    await expect(store.upload(JPEG, 'image/jpeg')).rejects.toThrow('images-not-configured');
  });
});

describe('old pictures still in Sanity', () => {
  it('are deleted in one request, and nothing without any', async () => {
    const bodies: string[] = [];
    const http = (async (_url: string, init: RequestInit) => {
      bodies.push(String(init.body));
      return new Response('{}');
    }) as unknown as typeof fetch;
    const store = createSanityImages('token', http);
    await store.remove([]);
    await store.remove(['image-a', 'image-b', 'drafts.something']);
    expect(bodies).toEqual([JSON.stringify({ mutations: [{ delete: { id: 'image-a' } }, { delete: { id: 'image-b' } }] })]);
  });
});

describe('the support server with pictures', () => {
  const user = { id: 'u1', email: 'a@b.c' };
  const path = 'support-00000000-0000-4000-8000-000000000001.jpg';
  /** A stand-in database: answers by what the query asks for. */
  function fakeSql(counts = 0, messages: Record<string, unknown>[] = []) {
    const queries: { query: string; values: unknown[] }[] = [];
    const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const query = strings.join('?');
      queries.push({ query, values });
      if (query.includes('count(*)::int as count from support_images')) return [{ count: counts }];
      if (query.includes('insert into support_images')) return [{ id: 'img-row', width: 0, height: 0 }];
      if (query.includes('update support_threads set user_seen_at')) return [{ id: 't', subject: 's' }];
      if (query.includes('from support_messages') && query.includes('where thread_id')) return messages;
      if (query.includes('select asset_id, storage_path from support_images')) {
        return [
          { asset_id: null, storage_path: path },
          { asset_id: 'image-old', storage_path: null },
        ];
      }
      return [];
    }) as unknown as Parameters<typeof createSupport>[1] extends { sql?: infer S } ? S : never;
    return { sql, queries };
  }
  const env = { DATABASE_URL: 'postgres://x', SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: 'service' };

  it('says pictures are off when Storage isn’t set up', async () => {
    const { sql } = fakeSql();
    const support = createSupport({ DATABASE_URL: 'postgres://x' }, { sql });
    const reply = await support.forUser(user, { action: 'upload', data: b64(JPEG) });
    expect(reply.status).toBe(503);
  });

  it('stores a picture privately, keeps its path, and returns a signed address', async () => {
    const { sql, queries } = fakeSql();
    const { http } = fakeStorage();
    const support = createSupport(env, { sql, fetch: http });
    const reply = await support.forUser(user, { action: 'upload', data: b64(JPEG) });
    expect(reply.status).toBe(200);
    const image = (reply.body as { image: { id: string; url: string } }).image;
    expect(image.id).toBe('img-row');
    expect(image.url).toMatch(
      new RegExp(`^${SUPABASE}/storage/v1/object/sign/${SUPPORT_BUCKET}/support-[0-9a-f-]{36}\\.jpg\\?token=t$`),
    );
    const insert = queries.find((q) => q.query.includes('insert into support_images'));
    expect(insert?.query).toContain('storage_path');
    expect(insert?.values[1]).toMatch(UUID_PATH);
    expect(queries.some((q) => q.query.includes('add column if not exists storage_path'))).toBe(true);
  });

  it('shows new pictures by signed address and old ones as they were, never the path', async () => {
    const { sql } = fakeSql(0, [
      {
        id: 'm1',
        body: 'hi',
        images: [
          { url: null, path, width: 10, height: 20 },
          { url: 'https://cdn.sanity.io/images/x/old.jpg', path: null, width: 1, height: 1 },
        ],
      },
    ]);
    const { http } = fakeStorage();
    const support = createSupport(env, { sql, fetch: http });
    const reply = await support.forUser(user, { action: 'get', id: '00000000-0000-4000-8000-000000000000' });
    const [message] = (reply.body as { messages: { images: unknown[] }[] }).messages;
    expect(message.images).toEqual([
      { url: `${SUPABASE}/storage/v1/object/sign/${SUPPORT_BUCKET}/${path}?token=t`, width: 10, height: 20 },
      { url: 'https://cdn.sanity.io/images/x/old.jpg', width: 1, height: 1 },
    ]);
    expect(JSON.stringify(reply.body)).not.toContain('"path"');
  });

  it('deletes a person’s pictures from the bucket, and old ones from Sanity, when the account goes', async () => {
    const { sql } = fakeSql();
    const { http, calls } = fakeStorage();
    const support = createSupport({ ...env, SANITY_API_WRITE_TOKEN: 'sanity' }, { sql, fetch: http });
    await support.eraseUser('u1');
    expect(calls.find((call) => call.method === 'DELETE')?.body).toEqual({ prefixes: [path] });
    expect(calls.find((call) => call.url.includes('sanity.io'))?.body).toEqual({
      mutations: [{ delete: { id: 'image-old' } }],
    });
  });

  it('holds to the daily limit', async () => {
    const { sql } = fakeSql(IMAGE_LIMITS.perDay);
    const { http } = fakeStorage();
    const support = createSupport(env, { sql, fetch: http });
    expect((await support.forUser(user, { action: 'upload', data: b64(JPEG) })).status).toBe(429);
  });

  it('refuses too many pictures, or malformed ids, on a message', async () => {
    const { sql } = fakeSql();
    const support = createSupport({ DATABASE_URL: 'postgres://x' }, { sql });
    const id = '00000000-0000-4000-8000-000000000000';
    expect((await support.forUser(user, { action: 'reply', id, body: 'hi', images: [id, id, id, id] })).status).toBe(400);
    expect((await support.forUser(user, { action: 'reply', id, body: 'hi', images: ['../etc'] })).status).toBe(400);
    expect((await support.forUser(user, { action: 'create', subject: 'Help', images: [] })).status).toBe(400);
  });
});

describe('who a support sign-in belongs to', () => {
  const env = { SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: 'k' };

  it('remembers a sign-in briefly, but always re-checks when creating something', async () => {
    const { http, calls } = fakeStorage();
    const support = createSupport(env, { fetch: http });
    const asks = () => calls.filter((call) => call.url.endsWith('/auth/v1/user')).length;
    await support.whoIs('token-1');
    await support.whoIs('token-1');
    expect(asks()).toBe(1);
    await support.whoIs('token-1', { fresh: true });
    expect(asks()).toBe(2);
  });

  it('keeps no more than a few hundred sign-ins in memory', async () => {
    const { http, calls } = fakeStorage();
    const support = createSupport(env, { fetch: http });
    for (let i = 0; i < 600; i += 1) await support.whoIs(`token-${i}`);
    const before = calls.length;
    await support.whoIs('token-0'); // pushed out, so asked again
    await support.whoIs('token-599'); // still remembered
    expect(calls.length - before).toBe(1);
  });
});
