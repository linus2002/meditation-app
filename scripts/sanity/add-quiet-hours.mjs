/**
 * Adds the Quiet Hours category to Sanity: five hour-long music sessions,
 * each with its recording and artwork, the category itself (listed first on
 * the Meditations tab), and the five at the front of Home → Recommended.
 *
 * Run with: node scripts/sanity/add-quiet-hours.mjs [--dry-run] [--only=6-10]
 * Then `npm run content:pull` to bring it into the app.
 *
 * `--only=6-10` adds just those sessions (counted from 1, in the order below)
 * and leaves everything else as it is: the earlier sessions and any Studio
 * edits to them, the category's art, and Home → Recommended. Only the
 * category's session count is brought up to date.
 *
 * Reads the originals from audio-originals/quiet-hours/ (kept out of git and
 * out of public/, so none of it ships inside the APK). The recordings are
 * re-encoded to 160 kbps MP3 (about 72 MB an hour instead of 144 MB) and
 * stream from Sanity's CDN. The 16:9 thumbnails become the Recommended banner
 * art; a square version (the whole thumbnail, with its sky and water carried
 * on above and below) is made for the session tiles, which crop to a square.
 *
 * Safe to run again: documents have fixed ids and Sanity de-duplicates
 * identical uploads. A re-run does overwrite edits made to these five
 * sessions and the category in the Studio. `--dry-run` writes the encoded
 * audio and artwork to .content-preview/quiet-hours/ and touches nothing in
 * Sanity.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { createClient } from '@sanity/client';
import sharp from 'sharp';

const PROJECT_ID = 'jn0rojao';
const DATASET = 'production';
const ROOT = process.cwd();
const SOURCE = path.join(ROOT, 'audio-originals/quiet-hours');
const WORK = path.join(ROOT, '.content-preview/quiet-hours');
const DRY_RUN = process.argv.includes('--dry-run');
const BITRATE = '160k';
/** `--only=6-10`: just those sessions, leaving the rest of Quiet Hours untouched. */
const ONLY = (() => {
  const match = process.argv.find((arg) => arg.startsWith('--only='))?.match(/^--only=(\d+)(?:-(\d+))?$/);
  if (!match) return null;
  const from = Number(match[1]);
  return { from, to: Number(match[2] ?? from) };
})();
const COLLECTION = 'Quiet Hours';

/** The sessions, in the order they are listed. */
const SESSIONS = [
  {
    id: 'quiet-hours-inner-stillness',
    // Where the scene's light is, for the player background (thumbnail pixels).
    focusX: 640,
    title: 'Inner Stillness',
    audio: 'Inner Stillness.mp3',
    thumbnail: '01 - Inner Stillness - thumbnail 1280x720.png',
    subtitle: 'Meditation music · 432 Hz',
    description: 'An hour of soft, slow 432 Hz tones to settle into and simply be still.',
    imageAlt: 'A full moon rising over violet mountains, reflected in a still lake',
    soundscape: 'pad',
  },
  {
    id: 'quiet-hours-riverside-stillness',
    // Where the scene's light is, for the player background (thumbnail pixels).
    focusX: 400,
    title: 'Riverside Stillness',
    audio: 'Riverside Stillness.mp3',
    thumbnail: '02 - Riverside Stillness - thumbnail 1280x720.png',
    subtitle: 'Meditation music · Gentle stream',
    description: 'Calm music over a gentle stream, for an hour of quiet at the water’s edge.',
    imageAlt: 'Teal mountains at dusk above a calm river',
    soundscape: 'stream',
  },
  {
    id: 'quiet-hours-deep-sleep-stream',
    // Where the scene's light is, for the player background (thumbnail pixels).
    focusX: 900,
    title: 'Deep Sleep Stream',
    audio: 'Deep Sleep Stream.mp3',
    thumbnail: '03 - Deep Sleep Stream - thumbnail 1280x720.png',
    subtitle: 'Sleep music · Soft water',
    description: 'Low, unhurried music and soft water to drift off to. Made to be left playing.',
    imageAlt: 'A crescent moon in a starry night sky over dark hills and water',
    soundscape: 'night',
    isSleep: true,
  },
  {
    id: 'quiet-hours-alpha-calm',
    // Where the scene's light is, for the player background (thumbnail pixels).
    focusX: 640,
    title: 'Alpha Calm',
    audio: 'Alpha Calm.mp3',
    thumbnail: '04 - Alpha Calm - thumbnail 1280x720.png',
    subtitle: 'Calm music · Deep bass',
    description: 'Warm, deep tones for an hour of steady calm, at rest or while you work.',
    imageAlt: 'A rose-gold sunset glowing between mountains over a lake',
    soundscape: 'drone',
  },
  {
    id: 'quiet-hours-alpha-calm-river',
    // Where the scene's light is, for the player background (thumbnail pixels).
    focusX: 700,
    title: 'Alpha Calm by the River',
    audio: 'Alpha Calm by the River.mp3',
    thumbnail: '05 - Alpha Calm by the River - thumbnail 1280x720.png',
    subtitle: 'Calm music · Soft river',
    description: 'Deep, calming music with a soft river beneath it, for an unhurried hour.',
    imageAlt: 'Green mountains at first light above a quiet river',
    soundscape: 'stream',
  },
  // Added 2026-12-07, with `--only=6-10`.
  {
    id: 'quiet-hours-himalayan-bowls',
    focusX: 896,
    title: 'Himalayan Bowls',
    audio: 'Himalayan Bowls.mp3',
    thumbnail: '06 - Himalayan Bowls - thumbnail 1280x720.png',
    subtitle: 'Meditation music · Singing bowls',
    description: 'An hour of singing bowls ringing out and fading, to rest in between the tones.',
    imageAlt: 'A full moon over snowy mountain peaks at dusk, reflected in a still lake',
    soundscape: 'bowl',
  },
  {
    id: 'quiet-hours-manifest-light',
    focusX: 640,
    title: 'Manifest Light',
    audio: 'Manifest Light.mp3',
    thumbnail: '07 - Manifest Light - thumbnail 1280x720.png',
    subtitle: 'Meditation music · 432 Hz',
    description: 'Bright, warm 432 Hz music for an hour of setting an intention and letting it settle.',
    imageAlt: 'A glowing sun rising over pink mountains, reflected in a lake',
    soundscape: 'pad',
  },
  {
    id: 'quiet-hours-focus-flow',
    focusX: 410,
    title: 'Focus Flow',
    audio: 'Focus Flow.mp3',
    thumbnail: '08 - Focus Flow - thumbnail 1280x720.png',
    subtitle: 'Study music · Focus piano',
    description: 'Steady, gentle piano for an hour of study or deep work.',
    imageAlt: 'A pale sun over blue mountains and a calm lake',
    soundscape: 'pad',
  },
  {
    id: 'quiet-hours-quiet-mind',
    focusX: 794,
    title: 'Quiet Mind',
    audio: 'Quiet Mind.mp3',
    thumbnail: '09 - Quiet Mind - thumbnail 1280x720.png',
    subtitle: 'Relaxing piano · Unwind',
    description: 'Soft, unhurried piano for an hour of letting a busy mind slow down.',
    imageAlt: 'A soft sunset glow over lilac hills and a still lake',
    soundscape: 'pad',
  },
  {
    id: 'quiet-hours-mountain-flute',
    focusX: 922,
    title: 'Mountain Flute',
    audio: 'Mountain Flute.mp3',
    thumbnail: '10 - Mountain Flute - thumbnail 1280x720.png',
    subtitle: 'Meditation music · Flute and bowls',
    description: 'Gentle flute and singing bowls for an hour among the mountains.',
    imageAlt: 'A full moon over pale green mountain peaks, reflected in a lake',
    soundscape: 'wind',
  },
];

/** The sessions this run works on: all of them, or the `--only` range. */
const SELECTED = SESSIONS.map((session, index) => ({ session, index })).filter(
  ({ index }) => !ONLY || (index + 1 >= ONLY.from && index + 1 <= ONLY.to),
);

/** Reads one value from .env.local without printing anything. */
function envValue(name) {
  if (process.env[name]) return process.env[name];
  const file = path.join(ROOT, '.env.local');
  if (!existsSync(file)) return undefined;
  const line = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .find((entry) => entry.startsWith(`${name}=`));
  return line?.slice(name.length + 1).trim().replace(/^["']|["']$/g, '') || undefined;
}

/** Length in seconds, measured from the file with ffprobe. */
function measure(file) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
    encoding: 'utf8',
  });
  const seconds = Number.parseFloat(out.trim());
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(`could not measure ${path.basename(file)}`);
  return Math.round(seconds * 1000) / 1000;
}

/** The 160 kbps MP3 to upload, encoded once and kept for re-runs. */
function encode(source, id) {
  const out = path.join(WORK, `${id}.mp3`);
  if (existsSync(out) && statSync(out).mtimeMs > statSync(source).mtimeMs) return out;
  execFileSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-i', source, '-vn', '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-b:a', BITRATE, out],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  return out;
}

/**
 * The whole 16:9 thumbnail, lettering included, made square: a thin strip of
 * its top and bottom edges is stretched into soft bands above and below, so
 * the sky and water simply carry on, with nothing repeated.
 */
async function squareArt(thumbnail) {
  const size = 1200;
  const art = await sharp(thumbnail).resize({ width: size }).toBuffer();
  const { height } = await sharp(art).metadata();
  const top = Math.floor((size - height) / 2);
  const bottom = size - height - top;
  const band = (edgeTop, bandHeight) =>
    sharp(art)
      .extract({ left: 0, top: edgeTop, width: size, height: 12 })
      .resize(size, bandHeight, { fit: 'fill' })
      .blur(24)
      .toBuffer();
  return sharp({ create: { width: size, height: size, channels: 3, background: '#000' } })
    .composite([
      { input: await band(0, top), top: 0, left: 0 },
      { input: await band(height - 12, bottom), top: top + height, left: 0 },
      { input: art, top, left: 0 },
    ])
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}

/**
 * A square of the scene above the lettering, centred on its light: the
 * player background (the player sets its own title over it) and, for the
 * first session, the category tile.
 */
async function sceneOnly(thumbnail, focusX) {
  const left = Math.min(1280 - 450, Math.max(0, focusX - 225));
  return sharp(thumbnail)
    .extract({ left, top: 0, width: 450, height: 450 })
    .resize(1200, 1200)
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}

/** The category tile: the moonrise from Inner Stillness, without its lettering. */
async function categoryTile(thumbnail) {
  return sharp(thumbnail)
    .extract({ left: 415, top: 0, width: 450, height: 450 })
    .resize(900, 900)
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}

/** Retries a call through Sanity's occasional 5xx and dropped connections. */
async function withRetry(label, call, attempts = 4) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      const status = error.statusCode ?? error.response?.statusCode;
      const transient = !status || status >= 500 || status === 429;
      if (!transient || attempt >= attempts) throw error;
      const wait = 3000 * 2 ** (attempt - 1);
      console.warn(`${label}: ${error.message}; retrying in ${wait / 1000}s`);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

const imageRef = (asset) => ({ _type: 'image', asset: { _type: 'reference', _ref: asset._id } });

async function main() {
  mkdirSync(WORK, { recursive: true });
  if (SELECTED.length === 0) throw new Error('--only matches no sessions.');
  for (const { session } of SELECTED) {
    for (const name of [session.audio, session.thumbnail]) {
      if (!existsSync(path.join(SOURCE, name))) throw new Error(`missing ${path.join('audio-originals/quiet-hours', name)}`);
    }
  }

  let client;
  if (!DRY_RUN) {
    const token = envValue('SANITY_API_WRITE_TOKEN');
    if (!token) throw new Error('SANITY_API_WRITE_TOKEN is missing from .env.local.');
    client = createClient({ projectId: PROJECT_ID, dataset: DATASET, apiVersion: '2024-01-01', token, useCdn: false });
  }
  const upload = (label, kind, buffer, options) =>
    withRetry(label, () => client.assets.upload(kind, buffer, options));

  const banners = [];
  for (const { session, index } of SELECTED) {
    const label = `[${index + 1}/${SESSIONS.length}] ${session.title}`;
    const source = path.join(SOURCE, session.audio);
    const thumbnail = path.join(SOURCE, session.thumbnail);

    console.log(`${label}: encoding at ${BITRATE}…`);
    const mp3 = encode(source, session.id);
    const duration = measure(mp3);
    const square = await squareArt(thumbnail);
    const scene = await sceneOnly(thumbnail, session.focusX);
    const banner = readFileSync(thumbnail);
    console.log(`${label}: ${(statSync(mp3).size / 1e6).toFixed(1)} MB, ${(duration / 60).toFixed(1)} min`);

    if (DRY_RUN) {
      await sharp(square).toFile(path.join(WORK, `${session.id}-square.jpg`));
      await sharp(scene).toFile(path.join(WORK, `${session.id}-player.jpg`));
      continue;
    }

    const audioBuffer = readFileSync(mp3);
    const hash = createHash('sha1').update(audioBuffer).digest('hex');
    // Already in Sanity from an earlier run: keep that file rather than sending 72 MB again.
    const existing = await client.fetch('*[_id == $id][0].recording{ hash, "ref": audio.asset._ref }', {
      id: `meditation-${session.id}`,
    });
    let audioAsset;
    if (existing?.hash === hash && existing.ref) {
      audioAsset = { _id: existing.ref };
      console.log(`${label}: audio already uploaded`);
    } else {
      console.log(`${label}: uploading audio…`);
      audioAsset = await upload(label, 'file', audioBuffer, { filename: `${session.id}.mp3`, contentType: 'audio/mpeg' });
    }
    const imageAsset = await upload(label, 'image', square, { filename: `${session.id}.jpg` });
    const bannerAsset = await upload(label, 'image', banner, { filename: `${session.id}-banner.png` });
    const sceneAsset = await upload(label, 'image', scene, { filename: `${session.id}-player.jpg` });
    banners.push({ id: session.id, asset: bannerAsset });

    await withRetry(label, () =>
      client.createOrReplace({
        _id: `meditation-${session.id}`,
        _type: 'meditation',
        title: session.title,
        slug: { _type: 'slug', current: session.id },
        inLibrary: true,
        subtitle: session.subtitle,
        narrator: 'Serenity Music',
        category: 'quiet-hours',
        durationMinutes: Math.round(duration / 60),
        tone: 'relaxation',
        image: imageRef(imageAsset),
        imageAlt: session.imageAlt,
        // The tile art has the title on it; the player sets its own title, so it gets the scene alone.
        cover: imageRef(sceneAsset),
        coverFocus: '50% 50%',
        soundscape: session.soundscape,
        recording: {
          _type: 'object',
          audio: { _type: 'file', asset: { _type: 'reference', _ref: audioAsset._id } },
          duration,
          hash,
        },
        description: session.description,
        breathPattern: [
          { _key: 'in', _type: 'breathPhase', label: 'Breathe in', seconds: 4 },
          { _key: 'out', _type: 'breathPhase', label: 'Breathe out', seconds: 6 },
        ],
        isSleep: Boolean(session.isSleep),
        isDailyGoal: false,
        // Ahead of the rest of the library, in the order above.
        order: index + 1,
      }),
    );
    console.log(`${label}: saved`);
  }

  if (ONLY) {
    // Just these sessions: the category keeps its art and order; only its count changes.
    if (DRY_RUN) {
      console.log(`Dry run: previews in ${path.relative(ROOT, WORK)}`);
      return;
    }
    await withRetry('category', () => client.patch('category-quiet-hours').set({ sessionCount: SESSIONS.length }).commit());
    console.log(`Category: ${SESSIONS.length} sessions. Home → Recommended left as it was.`);
    return;
  }

  const tile = await categoryTile(path.join(SOURCE, SESSIONS[0].thumbnail));
  if (DRY_RUN) {
    await sharp(tile).toFile(path.join(WORK, 'category-tile.jpg'));
    console.log(`Dry run: previews in ${path.relative(ROOT, WORK)}`);
    return;
  }

  const tileAsset = await upload('category', 'image', tile, { filename: 'quiet-hours-category.jpg' });
  await client.createOrReplace({
    _id: 'category-quiet-hours',
    _type: 'category',
    slug: 'quiet-hours',
    name: COLLECTION,
    sessionCount: SESSIONS.length,
    icon: 'CloudMoon',
    tone: 'relaxation',
    image: imageRef(tileAsset),
    // Before Focus (10), so it is the first category on the Meditations tab.
    order: 5,
  });
  console.log('Category saved');

  // Home → Recommended: the five first, then whatever was there, without repeats.
  const home = await client.getDocument('homePage');
  const ours = new Set(SESSIONS.map((session) => `meditation-${session.id}`));
  const kept = (home?.recommended ?? []).filter((item) => !ours.has(item.meditation?._ref));
  const featured = banners.map(({ id, asset }) => ({
    _key: `qh-${id}`,
    _type: 'recommendedItem',
    meditation: { _type: 'reference', _ref: `meditation-${id}` },
    collection: COLLECTION,
    image: imageRef(asset),
  }));
  await client.patch('homePage').set({ recommended: [...featured, ...kept] }).commit();
  console.log(`Home → Recommended: ${featured.length} Quiet Hours sessions first, ${kept.length} kept after them`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
