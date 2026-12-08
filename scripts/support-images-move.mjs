/**
 * Moves support pictures out of Sanity's public dataset into the private
 * Supabase Storage bucket `support-images` (see
 * studio/api/_lib/support-images.ts and SETUP-SECURITY.md).
 *
 * Run once, by the owner, after the bucket migration and the Studio deploy:
 *
 *   node scripts/support-images-move.mjs --dry-run   # lists what it would do
 *   node scripts/support-images-move.mjs             # does it
 *
 * For each support picture still in Sanity (a support_images row with an
 * asset_id and no storage_path) it:
 *   1. downloads the file from Sanity and checks it is a picture;
 *   2. uploads it to the bucket under a new random name;
 *   3. writes that name into the row (from then on the app and Studio show
 *      the private copy);
 *   4. deletes the Sanity asset, and clears the row's asset_id and url.
 * Then it deletes any `support-<uuid>` Sanity image no row points to (pictures
 * picked but never sent). Safe to run again: each step is skipped once done.
 *
 * Reads, without printing them: DATABASE_URL (or POSTGRES_URL) for the support
 * database, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SANITY_API_WRITE_TOKEN,
 * from the environment, studio/.env.local or .env.local.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const DRY_RUN = process.argv.includes('--dry-run');
const PROJECT_ID = 'jn0rojao';
const DATASET = 'production';
const SANITY_API = `https://${PROJECT_ID}.api.sanity.io/v2021-06-07`;
const BUCKET = 'support-images';
const SUPPORT_NAME = /^support-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/i;

/** One value from the environment or an env file, never printed. */
function envValue(name) {
  if (process.env[name]?.trim()) return process.env[name].trim();
  for (const file of [path.join(ROOT, 'studio/.env.local'), path.join(ROOT, '.env.local')]) {
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .find((entry) => entry.startsWith(`${name}=`));
    const value = line?.slice(name.length + 1).trim().replace(/^["']|["']$/g, '');
    if (value) return value;
  }
  return undefined;
}

const databaseUrl = envValue('DATABASE_URL') ?? envValue('POSTGRES_URL');
const supabaseUrl = envValue('SUPABASE_URL')?.replace(/\/$/, '');
const serviceKey = envValue('SUPABASE_SERVICE_ROLE_KEY');
const sanityToken = envValue('SANITY_API_WRITE_TOKEN');

const missing = Object.entries({ DATABASE_URL: databaseUrl, SUPABASE_URL: supabaseUrl, SUPABASE_SERVICE_ROLE_KEY: serviceKey, SANITY_API_WRITE_TOKEN: sanityToken })
  .filter(([, value]) => !value)
  .map(([name]) => name);
if (missing.length > 0) {
  console.error(`Missing: ${missing.join(', ')}. Set them in the environment or studio/.env.local.`);
  process.exit(1);
}

// The Neon driver is the Studio's dependency.
const requireFromStudio = createRequire(path.join(ROOT, 'studio/package.json'));
const { neon } = await import(pathToFileURL(requireFromStudio.resolve('@neondatabase/serverless')).href);
const sql = neon(databaseUrl);

const storage = `${supabaseUrl}/storage/v1`;
const storageHeaders = (extra = {}) => ({ apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, ...extra });

function sniff(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return ['image/jpeg', 'jpg'];
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return ['image/png', 'png'];
  if (String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') {
    return ['image/webp', 'webp'];
  }
  return null;
}

async function ensureBucket() {
  const res = await fetch(`${storage}/bucket`, {
    method: 'POST',
    headers: storageHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
  });
  if (!res.ok && res.status !== 409 && res.status !== 400) throw new Error(`Creating the bucket answered ${res.status}`);
  const check = await fetch(`${storage}/bucket/${BUCKET}`, { headers: storageHeaders() });
  if (!check.ok) throw new Error(`Reading the bucket answered ${check.status}`);
  const bucket = await check.json();
  if (bucket.public !== false) throw new Error('The support-images bucket is public. Make it private first.');
}

async function upload(bytes, type, ext) {
  const name = `support-${randomUUID()}.${ext}`;
  const res = await fetch(`${storage}/object/${BUCKET}/${name}`, {
    method: 'POST',
    headers: storageHeaders({ 'Content-Type': type, 'x-upsert': 'false' }),
    body: new Blob([bytes], { type }),
  });
  if (!res.ok) throw new Error(`Uploading answered ${res.status}`);
  return name;
}

async function deleteSanityAssets(ids) {
  if (ids.length === 0) return;
  const res = await fetch(`${SANITY_API}/data/mutate/${DATASET}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sanityToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ mutations: ids.map((id) => ({ delete: { id } })) }),
  });
  if (!res.ok) throw new Error(`Sanity delete answered ${res.status}`);
}

async function sanitySupportAssets() {
  const query = '*[_type == "sanity.imageAsset" && originalFilename match "support-*"]{_id, originalFilename, url}';
  const res = await fetch(`${SANITY_API}/data/query/${DATASET}?query=${encodeURIComponent(query)}`, {
    headers: { Authorization: `Bearer ${sanityToken}` },
  });
  if (!res.ok) throw new Error(`Sanity query answered ${res.status}`);
  const { result } = await res.json();
  return (result ?? []).filter((asset) => SUPPORT_NAME.test(asset.originalFilename ?? ''));
}

// ---------------------------------------------------------------------------

const hasStoragePath = (
  await sql`select 1 from information_schema.columns where table_name = 'support_images' and column_name = 'storage_path'`
).length > 0;
if (!hasStoragePath && !DRY_RUN) {
  // The Studio adds it on its first request after deploying; add it here too.
  await sql`alter table support_images add column if not exists storage_path text`;
  await sql`alter table support_images alter column asset_id drop not null`;
  await sql`alter table support_images alter column url drop not null`;
}

const rows =
  hasStoragePath || !DRY_RUN
    ? await sql`select id, asset_id, url, storage_path from support_images where asset_id is not null order by created_at`
    : (await sql`select id, asset_id, url from support_images where asset_id is not null order by created_at`).map((row) => ({
        ...row,
        storage_path: null,
      }));
const toCopy = rows.filter((row) => !row.storage_path);
const toForget = rows.filter((row) => row.storage_path);
const referenced = new Set(rows.map((row) => row.asset_id));
const orphans = (await sanitySupportAssets()).filter((asset) => !referenced.has(asset._id));

console.log(`${toCopy.length} picture(s) to copy into the private bucket and delete from Sanity.`);
console.log(`${toForget.length} picture(s) already copied whose Sanity copy is still to delete.`);
console.log(`${orphans.length} unused support picture(s) in Sanity to delete.`);
if (DRY_RUN) {
  console.log('Dry run: nothing was changed.');
  process.exit(0);
}

await ensureBucket();

let moved = 0;
let failed = 0;
for (const row of toCopy) {
  try {
    if (typeof row.url !== 'string' || !row.url.startsWith('https://cdn.sanity.io/')) throw new Error('no Sanity address');
    const res = await fetch(row.url);
    if (!res.ok) throw new Error(`download answered ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const kind = sniff(bytes);
    if (!kind) throw new Error('not a picture');
    const name = await upload(bytes, ...kind);
    await sql`update support_images set storage_path = ${name} where id = ${row.id}`;
    await deleteSanityAssets([row.asset_id]);
    await sql`update support_images set asset_id = null, url = null where id = ${row.id}`;
    moved += 1;
  } catch (error) {
    failed += 1;
    console.error(`Row ${row.id}: ${error instanceof Error ? error.message : error}`);
  }
}

for (const row of toForget) {
  try {
    await deleteSanityAssets([row.asset_id]);
    await sql`update support_images set asset_id = null, url = null where id = ${row.id}`;
    moved += 1;
  } catch (error) {
    failed += 1;
    console.error(`Row ${row.id}: ${error instanceof Error ? error.message : error}`);
  }
}

try {
  for (let i = 0; i < orphans.length; i += 50) await deleteSanityAssets(orphans.slice(i, i + 50).map((a) => a._id));
} catch (error) {
  failed += 1;
  console.error(`Unused pictures: ${error instanceof Error ? error.message : error}`);
}

console.log(`Done: ${moved} moved, ${orphans.length} unused deleted, ${failed} failed.${failed ? ' Run again to retry.' : ''}`);
process.exit(failed ? 1 : 0);
