/**
 * Pictures sent with a support message: screenshots of a problem, mostly.
 *
 * The app shrinks each picture and re-saves it as a JPEG before sending (which
 * also drops the camera's hidden details, such as location), then posts it
 * here as base64. The server checks it really is an image, uploads it to a
 * PRIVATE Supabase Storage bucket (`support-images`) with the service role
 * key, and keeps a row in Neon saying whose it is and which message it
 * belongs to.
 *
 * Nothing in the bucket is public. Whoever may see a picture (the person who
 * sent it, and Studio editors) is given a signed address that stops working
 * after an hour; a new one is made each time the conversation is read.
 *
 * Pictures sent before the move were stored as public Sanity assets
 * (`support-<uuid>.jpg` in the production dataset). Their rows still carry the
 * Sanity asset id and address; scripts/support-images-move.mjs moves them into
 * the bucket. Until it is run they are shown and deleted as before.
 */

export const IMAGE_LIMITS = {
  /** After the app's resizing a screenshot is a few hundred KB; this allows a lot more. */
  bytes: 3_000_000,
  perMessage: 3,
  perDay: 30,
  /** Pictures picked but never sent are cleared after this long. */
  orphanHours: 24,
};

/** The private bucket, and how long a signed address works. */
export const SUPPORT_BUCKET = 'support-images';
export const SIGNED_URL_SECONDS = 60 * 60;

const SANITY_PROJECT_ID = 'jn0rojao';
const SANITY_DATASET = 'production';
const SANITY_API = `https://${SANITY_PROJECT_ID}.api.sanity.io/v2021-06-07`;

export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';
const EXTENSIONS: Record<ImageType, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** What a file is, from its first bytes rather than its name or claimed type. */
export function sniff(bytes: Uint8Array): ImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/** A picture sent as base64 (a data: URL is fine too), checked and decoded. */
export function decodeImage(data: unknown): { bytes: Uint8Array; type: ImageType } | { error: string } {
  if (typeof data !== 'string' || !data) return { error: 'Choose a picture to send.' };
  const base64 = data.replace(/^data:[^;,]*;base64,/, '');
  // Base64 is a third larger than the file; refuse oversized ones before decoding.
  if (base64.length > Math.ceil((IMAGE_LIMITS.bytes * 4) / 3) + 8) return { error: 'That picture is too large.' };
  if (!/^[A-Za-z0-9+/]+=*$/.test(base64)) return { error: 'That picture couldn’t be read.' };
  const bytes = new Uint8Array(Buffer.from(base64, 'base64'));
  if (bytes.length > IMAGE_LIMITS.bytes) return { error: 'That picture is too large.' };
  const type = sniff(bytes);
  if (!type) return { error: 'Only photos and screenshots (JPEG, PNG or WebP) can be sent.' };
  return { bytes, type };
}

/**
 * A picture's width and height from its header, or 0 × 0 when it can't be
 * told. The app uses them only to keep space for the picture while it loads.
 */
export function imageSize(bytes: Uint8Array, type: ImageType): { width: number; height: number } {
  const none = { width: 0, height: 0 };
  const u16be = (at: number) => (bytes[at] << 8) | bytes[at + 1];
  const u16le = (at: number) => bytes[at] | (bytes[at + 1] << 8);
  const u24le = (at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
  const u32be = (at: number) => bytes[at] * 2 ** 24 + ((bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]);
  if (type === 'image/png') {
    if (bytes.length < 24) return none;
    return { width: u32be(16), height: u32be(20) };
  }
  if (type === 'image/webp') {
    const chunk = String.fromCharCode(...bytes.slice(12, 16));
    if (chunk === 'VP8X' && bytes.length >= 30) return { width: u24le(24) + 1, height: u24le(27) + 1 };
    if (chunk === 'VP8 ' && bytes.length >= 30) return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    if (chunk === 'VP8L' && bytes.length >= 25) {
      const [b0, b1, b2, b3] = bytes.slice(21, 25);
      return {
        width: 1 + (((b1 & 0x3f) << 8) | b0),
        height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
      };
    }
    return none;
  }
  // JPEG: walk the markers to the first start-of-frame.
  let at = 2;
  while (at + 8 < bytes.length) {
    if (bytes[at] !== 0xff) return none;
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += 2;
      continue;
    }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) return { width: u16be(at + 7), height: u16be(at + 5) };
    at += 2 + u16be(at + 2);
  }
  return none;
}

/** A new object's name in the bucket: random, with nothing about the person in it. */
export function newImagePath(type: ImageType, uuid: string = crypto.randomUUID()): string {
  return `support-${uuid}.${EXTENSIONS[type]}`;
}

/** Only names this server makes are ever signed or deleted. */
export function isImagePath(path: unknown): path is string {
  return typeof path === 'string' && /^support-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/.test(path);
}

export interface UploadedImage {
  path: string;
  width: number;
  height: number;
}

/** Storage answers with an address relative to /storage/v1; make it whole. */
export function signedAddress(storageBase: string, signed: string): string {
  if (/^https?:\/\//.test(signed)) return signed;
  return `${storageBase}${signed.startsWith('/') ? '' : '/'}${signed}`;
}

/**
 * The private bucket, through Supabase Storage's REST API with the service
 * role key (sent nowhere but Supabase).
 */
export function createImageStore(
  supabaseUrl: string | undefined,
  serviceKey: string | undefined,
  http: typeof fetch = fetch,
) {
  const base = supabaseUrl ? `${supabaseUrl.replace(/\/$/, '')}/storage/v1` : '';
  const configured = Boolean(supabaseUrl && serviceKey);
  const headers = (extra: Record<string, string> = {}) => ({
    apikey: serviceKey ?? '',
    Authorization: `Bearer ${serviceKey ?? ''}`,
    ...extra,
  });

  /** Makes the bucket, private, if the migration hasn't. Safe to repeat. */
  async function ensureBucket(): Promise<void> {
    const res = await http(`${base}/bucket`, {
      method: 'POST',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ id: SUPPORT_BUCKET, name: SUPPORT_BUCKET, public: false }),
    });
    // "Already exists" (409, or 400 on some versions) is fine.
    if (!res.ok && res.status !== 409 && res.status !== 400) throw new Error(`Storage bucket answered ${res.status}`);
  }

  function put(path: string, bytes: Uint8Array, type: ImageType): Promise<Response> {
    return http(`${base}/object/${SUPPORT_BUCKET}/${path}`, {
      method: 'POST',
      headers: headers({ 'Content-Type': type, 'x-upsert': 'false', 'Cache-Control': 'private, max-age=3600' }),
      body: new Blob([bytes as Uint8Array<ArrayBuffer>], { type }),
    });
  }

  async function upload(bytes: Uint8Array, type: ImageType): Promise<UploadedImage> {
    if (!configured) throw new Error('images-not-configured');
    const path = newImagePath(type);
    let res = await put(path, bytes, type);
    if (res.status === 404 || res.status === 400) {
      // "Bucket not found": the migration hasn't been run. Make it, private, and try once more.
      const text = await res.text().catch(() => '');
      if (/bucket/i.test(text) && /not.?found/i.test(text)) {
        await ensureBucket();
        res = await put(path, bytes, type);
      }
    }
    if (!res.ok) throw new Error(`Storage upload answered ${res.status}`);
    return { path, ...imageSize(bytes, type) };
  }

  /** Short-lived addresses for the given objects, by path. Unknown or failed ones are left out. */
  async function sign(paths: string[], seconds: number = SIGNED_URL_SECONDS): Promise<Map<string, string>> {
    const wanted = [...new Set(paths.filter(isImagePath))];
    const out = new Map<string, string>();
    if (!configured || wanted.length === 0) return out;
    const res = await http(`${base}/object/sign/${SUPPORT_BUCKET}`, {
      method: 'POST',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expiresIn: seconds, paths: wanted }),
    });
    if (!res.ok) throw new Error(`Storage signing answered ${res.status}`);
    const rows = (await res.json().catch(() => [])) as { path?: string; signedURL?: string | null; error?: string | null }[];
    for (const row of Array.isArray(rows) ? rows : []) {
      if (!row?.path || !row.signedURL || row.error) continue;
      out.set(row.path, signedAddress(base, row.signedURL));
    }
    return out;
  }

  /** Deletes the objects; ones already gone are fine. */
  async function remove(paths: string[]): Promise<void> {
    const wanted = [...new Set(paths.filter(isImagePath))];
    if (!configured || wanted.length === 0) return;
    const res = await http(`${base}/object/${SUPPORT_BUCKET}`, {
      method: 'DELETE',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes: wanted }),
    });
    if (!res.ok && res.status !== 404) throw new Error(`Storage delete answered ${res.status}`);
  }

  return { upload, sign, remove, ensureBucket, configured };
}

/**
 * The old home of support pictures: public Sanity assets. Kept only to delete
 * the ones sent before the move (account deletion, orphan cleanup) until
 * scripts/support-images-move.mjs has moved them all.
 */
export function createSanityImages(token: string | undefined, http: typeof fetch = fetch) {
  /** Deletes the assets; ones already gone are fine. */
  async function remove(assetIds: string[]): Promise<void> {
    const ids = assetIds.filter((id) => typeof id === 'string' && /^image-[A-Za-z0-9-]+$/.test(id));
    if (!token || ids.length === 0) return;
    const res = await http(`${SANITY_API}/data/mutate/${SANITY_DATASET}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ mutations: ids.map((id) => ({ delete: { id } })) }),
    });
    if (!res.ok) throw new Error(`Sanity delete answered ${res.status}`);
  }

  return { remove, configured: Boolean(token) };
}
