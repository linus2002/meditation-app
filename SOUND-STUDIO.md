# Sound Studio

Sound Studio lets a reader build a soundscape by layering sounds from a library, set each layer's level, choose a length and fades, save it, and play it as a session. The session counts toward their practice.

## Screens

| Route | What it is |
| --- | --- |
| `/sound-studio` | Home: what's playing, *My soundscapes*, *Recently played*, *Recommended for now*, *Featured collections*, *Create new* and *Describe it*. Inside the tab shell. Guests can browse it; playing asks them to sign in. |
| `/soundscape-mixer` | The mixer. Shows whatever soundscape is loaded. `?id=` opens a saved one, `?preset=` a featured one, `?recent=` one played recently, and `?new=1` an empty one. The last three switch back to the plain address once loaded, so Back never discards edits. Members only. |
| `/soundscape-player` | The session screen: countdown, pause, resume, end, and levels. Members only. |

You can reach it from the Discover shortcut, *Sleep → Sleep Sounds → Make your own*, and the app menu's shortcut list (`data/shortcuts.ts`). A mini player (`components/sound-studio/mini-player.tsx`) sits above the tab bar while a soundscape plays.

## How the pieces fit

```
data/sound-library.ts        36 entries (35 sounds + composed music): id, name, category, icon, default level, keywords, synth
data/sound-collections.ts    12 presets, 4 collections, time-of-day recommendations
lib/sound-studio.ts          The model (pure): drafts, layers, settings, saving, parsing storage
lib/sound-studio-assistant.ts  "Describe it": rule-based text → layers/levels/length/fades (pure)
lib/audio/studio-synths.ts   The 20 sounds that are new in Sound Studio, synthesized live
lib/audio/mix-levels.ts      Level math: slider curve, gain staging, fade envelope (pure)
lib/audio/engine.ts          The app's one AudioEngine, which now also has a mix bus
hooks/use-soundscapes.ts     The saved soundscapes, favourite sounds and recent plays (localStorage)
providers/sound-studio-provider.tsx  The loaded soundscape, live mix and session clock (root level)
components/sound-studio/*    Screens and controls
```

### Audio

The studio has no audio engine of its own. It adds a **mix bus** to the existing `AudioEngine`:

```
layer gains ─┐
layer gains ─┼─▶ trim (headroom) ─▶ studio master ─▶ fade ─▶ duck ─▶ bus ─▶ limiter ─▶ app volume ─▶ out
layer gains ─┘
```

- **Layers** are reconciled by key (`startMix` / `updateMix`). A new sound fades in and a removed sound fades out. Every other layer keeps playing; nothing restarts.
- **Levels:** the slider is squared (`perceptualGain`). The `trim` divides by √(number of audible layers), so the sum stays near the level of one sound. It then adds a fixed make-up gain (`MIX_MAKEUP`), so a typical mix plays about as loud as one of the app's soundscapes on its own. The engine's existing compressor catches any remaining peaks.
- **Master volume** scales the mix and leaves each layer's level unchanged. **Mute** and **solo** don't change the saved levels either.
- **Fades** are planned up front by `mixEnvelope` and scheduled on the audio clock. A session's fade-out therefore ends on time even when the page's timers are throttled or the screen is locked.
- **Pause** removes the layers from the graph. The sounds are generated, so there's no playback position to lose, and a paused phone does no audio work. **Resume** rebuilds them with a short fade-in and reschedules the fade-out for the time left.
- **One sound source at a time:** if a guided session or a soundscape starts elsewhere (`engine.play` / `playMusic`), the mix stops and `onMixPreempted` fires. The studio then records what was heard and ends its session. Starting a studio session in turn stops the single soundscape and any music.
- **Library previews** (`previewSound`) play over the mix, which ducks under them. A preview stops by itself after 12 seconds.

### Sounds

All 35 sounds are generated in real time with the Web Audio API: filtered noise, oscillators and scheduled one-shot events. It's the same approach the app's 16 existing soundscapes use. Because of this:

- No audio files are shipped, downloaded or licensed.
- A sound loops endlessly with no audible seam, because nothing repeats.
- Every sound works offline and in the APK.

The instruments (piano, harp, guitar, flute, strings, bells) are **generative**. They pick notes from consonant sets (mostly pentatonic) as they play, so any combination of them stays in tune together. They are synthesized approximations, not recordings of the real instruments.

**Adding a sound:**
1. If none of the existing synths fits, write a builder in `lib/audio/studio-synths.ts` and register it in `STUDIO_BUILDERS`. Use `finish(...)` so the sound fades in and tears itself down cleanly.
2. Add an entry to `STUDIO_SOUNDS` in `data/sound-library.ts`, with a stable `id` and the keywords the assistant should recognise.
3. Run `npm test`. The library test checks that every entry has a real synth.

Never rename a sound `id` or a preset `id`. They are stored in readers' saved soundscapes and in Recently Played.

**Using recorded audio instead:** the mix bus takes any `AudioNode` source. To add file-based sounds, give `StudioSound` a `src` and build a looping `AudioBufferSourceNode` from `fetch` + `decodeAudioData` alongside `buildSynth`. Don't use `<audio loop>`, which leaves a gap at the loop point. Keep media out of `public/` and git; see the Quiet Hours notes on Sanity hosting.

## Composed meditation music

The mixer's **Music** section lets a reader compose their own meditation music, in the spirit of the Quiet Hours sessions. It doesn't use the Quiet Hours recordings, which remain in the Meditations library. The music plays as a normal layer (id `music`), so it has its own volume, mute and solo. Nature sounds can go under it, as in "Alpha Calm by the River".

The composer has these choices:

| Choice | Options |
| --- | --- |
| Style | Inner stillness, Deep sleep, Alpha calm, Open heart, Morning light. Choosing a style also loads its default key, tuning and so on, as a starting point. |
| Key | C, D, E, F, G, A, B♭ |
| Tuning | 432 Hz (as Quiet Hours uses) or 440 Hz |
| Pace | Very slow, slow, flowing: 14, 11 or 8 seconds per chord |
| Lead instrument | None, piano, harp, flute, bells |
| Deep bass | On or off |
| Brainwave tone | Off, delta 2.5 Hz, theta 6 Hz, alpha 10 Hz. These are binaural, so they need headphones. |

How it's built:

- `lib/music-composer.ts` (pure, tested) holds the music theory: chord progressions, pentatonic lead scales, tuning, keys and pace. The voicings come from the story-music composer in `scripts/music/compose.mjs`.
- `lib/audio/composer.ts` plays the music live:
  - Pad chords cross-fade into each other. They use the same soft harmonic tone as the story music: three detuned copies, a low-pass filter and a room.
  - A slow bass sits underneath, and some styles add a sub-bass an octave lower.
  - The lead takes a slow walk through the scale and sometimes lands on a tone of the current chord.
  - The optional binaural tone adds a slightly different pitch in each ear.

  Because the music is composed as it plays, an hour of it never repeats and no file is needed.
- The settings are stored on the layer (`StudioLayer.music`), so they're saved with the soundscape. Changing any of them while the music plays cross-fades to a newly built piece.
- **Describe it** understands requests like "432 Hz music to fall asleep with a soft river" (sleep style, 432 Hz, plus a river) and "alpha music for work". "Soft piano music" still means the piano instrument.
- The featured collection **Meditation music** has five hour-long starting points: Still water 432 Hz, Riverside calm, Sleep stream, Alpha calm, and Alpha calm with a river.
- The output level was set by measurement: a piece alone at its default level plays about as loud as one of the app's soundscapes.

## Building a meditation: the mixer's other sections

Everything in this section is saved with the soundscape (`SoundscapeDraft.extras`, cleaned by `cleanExtras` in `lib/sound-studio-extras.ts`). It's all pure and tested.

| Section | What it does | Where |
| --- | --- | --- |
| **Journey** | How the session changes over its length. *Steady* stays as mixed. *Gentle arc* deepens on its own: a little quieter, slower music, and the brainwave moving to theta (delta for a sleep timer). *My stages* is up to 6 named stages, each with its own levels and optional music style, pace and brainwave; the last stage runs to the end. **Gentle wake-up** replaces the fade-out: the last minutes brighten with birdsong and morning-light music. | `stageAt`, `layersForStage`. The provider glides levels over 8 s when a stage changes. "Shape its levels" makes the mixer sliders edit that stage, and plays it if previewing. |
| **Breathing** | Calm 4-6, coherent 5.5-5.5, box 4-4-4-4, or 4-7-8. With *Sound follows the breath*, the mix swells about 3 dB on each in-breath, scheduled ahead on the audio clock. With *A soft tone on each breath*, a tone marks each in- and out-breath. The session screen shows the app's breathing circle. | `breathEnvelope`, `engine.setBreathGuide` |
| **Bells and words** | *Interval bells* every 5–20 minutes. *Words*: up to 6 lines, heard at the start, middle or end. A line is either spoken by the phone's own voice (speech synthesis, the voice stories use) or recorded by the reader. The mix dips while a line plays. | `cueSeconds`. Recordings use `lib/voice-clips.ts`. |
| **Room and scene** | A shared reverb (dry, small room, temple, open air) that glides between settings. *Place each sound* adds a left–right slider to every layer. *Scene* sets one of the app's photos behind the session screen. | engine `buildSpace`, per-layer `StereoPannerNode` |

**Voice recordings**
- They're recorded with the microphone, up to 60 s, and stored in IndexedDB under the account's own key.
- They're never uploaded and never included in a shared recipe.
- Deleting the account deletes them (`deleteAccountClips` in `account-deletion.ts`).
- Android now declares `RECORD_AUDIO` and `MODIFY_AUDIO_SETTINGS`; Capacitor asks the reader for permission the first time.

**More composer options** (`MusicSettings`)
- *Chords*: as the style, warm, bittersweet, floating or earthy, each with its own lead scale.
- *Second instrument*, which takes turns with the first in short phrases.
- *Notes* (few, some or more) and *Melody range* (low, middle or high).
- *Frequency tone*: a soft steady sine at 174–852 Hz, the "solfeggio" tones. The app makes no health claims for it.
- A *seed*: the same seed and settings always play the same melody, and *New melody* changes only the seed.

**Recording a session** (*Record this session*, on the session screen)
- The engine sends its output to a `MediaStreamAudioDestinationNode`, and `MediaRecorder` records it in real time, pausing when the session pauses.
- Afterwards the reader can listen, then *Save or share* (Web Share with files), *Download* (web only) or *Discard*.
- In the phone app without file sharing, saving isn't offered yet and the screen says so. A Capacitor Filesystem plugin would be needed for that.

**Sharing**
- *Share this soundscape* turns the soundscape into a recipe code (`encodeRecipe`). It holds settings only.
- On the web the reader shares a link, `/soundscape-mixer?recipe=…`. In the phone app they share the code, unless `NEXT_PUBLIC_SITE_URL` is set, in which case they share a link to that site.
- *Open a shared soundscape* on Sound Studio's home screen takes either a link or a code.

**Home screen**
- *Today's soundscape*: composed music over one natural sound. It's chosen from the date, so it's the same for everyone all day.
- *How are you feeling?*: one tap suggests a preset. It isn't logged; the mood check-ins before and after a session are, through the existing mood pairs.
- *Made for you*: ranked from Recently Played. Finished listens count double, then plays at the same time of day, with recent plays weighted more (`madeForYou`).
- *From the Serenity team*: team picks (see below).

**Calendar**
- Soundscapes are a fourth schedule type, beside meditation, story and yoga: any saved soundscape, or *Soundscape of the day*.
- Reminders open the mixer with it loaded. A saved soundscape's menu has *Schedule in Calendar*.

**Team picks from Sanity**
- In the Studio, *Sound Studio soundscapes* (`studio/schemaTypes/soundscape.ts`) holds name, description, up to 8 sounds with levels, optional composed music, mode and length.
- They reach the app through the usual content pull and live update (`studioSoundscapes`), and appear as *From the Serenity team* on Sound Studio's home screen.
- Their ids are prefixed `team-`. Anything the app doesn't know is dropped.
- After deploying the Studio, publish one and run `npm run content:pull` to include it in the next build.

**Heartbeat** is now in the library: 60 beats a minute. The composed music changes chord on whole seconds, so the two stay in step when they start together.

## Round three: more music, guided meditations, practice

**New instruments** (`lib/audio/studio-synths.ts`, voices in `lib/audio/instruments.ts`)

| Instrument | How it plays |
| --- | --- |
| Handpan | D Kurd, opening phrases on the "ding" |
| Kalimba | rolling high pentatonic |
| Crystal singing bowls | pure, swelling, overlapping tones |
| Gong bath | slow inharmonic washes |
| Tanpura drone | Pa–Sa–Sa–low Sa, buzzing and blooming |
| Kulintang-inspired gongs | short repeating figures on small tuned gongs, using a pentatonic set rather than a traditional tuning |

**Composer additions** (`MusicSettings`)
- *Chords played on*: organ, strings, an airy choir (the pad passed through three vowel-like resonances), or glass.
- *Tone*: warm, balanced or bright, which scales the pad's cutoff.
- *Gentle rhythm*: frame drum, shaker or ocean drum at 60 bpm. Chords change on whole seconds, so beats land on them.
- *Your own chords*: 2–6 chords named by feel (Home, Rest, Lift, Longing, Glow, Open sky, Drift, Dawn). They replace the style's chords.
- *Your melody*: a 7-key keyboard in the music's own scale, so there are no wrong notes. Tap up to 8 notes, then *Use this phrase in the music*. Changing the music rebuilds the piece, so the phrase isn't committed on every tap. The phrase returns every four chords.

**Guided meditation builder** (*Guided meditation* in the mixer)
- Up to 10 blocks: arriving, counting the breath, body scan, loving-kindness, a safe place, open awareness, intention, grounding, silence and returning, each with its own minutes.
- Lines are spread through each block (`guideTimeline`), spoken by the phone's voice, and shown as captions on the session screen.
- *Make the session N min* matches the session length to the guide.
- The scripts are in `data/guide-scripts.ts`. **Status: draft, written for Sound Studio and not yet reviewed.** Please have them checked as Kapwa's practices are.

**Templates** (`data/meditation-templates.ts`, a home-screen rail)
- *Body scan for sleep* (sleep timer, slowing breath)
- *Yoga Nidra*
- *Loving-kindness*
- *10-minute focus reset*
- *Panic pause* (grounding, calm breathing with tones and vibration)

**Mantra and mala**
- A mantra said every 10–60 s by the phone's voice, or recorded in your own voice on the phone.
- An optional 108-bead mala that counts each repetition, or that you tap, with a bell at 108.

**Journey additions**
- *Living nature*: each nature sound drifts between 60% and 115% of its level every 20 s, gliding over 15 s.
- *Brainwave journey*: the music's binaural tone moves alpha → theta → delta, a third of the session each (`stageAt`).

**Breathing additions**
- *Feel each in-breath*: `navigator.vibrate`, so Android only.
- *Slow down as you go*: the pattern is 1×, 1.15× and 1.3× as long in successive thirds, each third starting on a fresh breath (`breathingAt`).

**Session screen**
- Captions for guide and mantra lines.
- The mala counter.
- *Play along* pads (bowl, bell, handpan, kalimba, chimes) in the music's key, through `engine.playNote` and into any recording.
- *Eyes closed*: a black screen where a tap pauses or resumes and a swipe down ends the session.
- **Saving recordings in the phone app** now writes to Documents/Serenity with `@capacitor/filesystem` (new dependency, 8.x to match Capacitor 8). Run `npx cap sync` before the next APK.

**Home screen**
- *Sound Journey*: 7 days, one idea each (`data/sound-journey.ts`). A day opens the day after the previous one is finished, and finishing means completing that day's session, noted in `recordStudioPlay`.
- *What helps you sleep* (`sleepFindings`): evening and night listens are matched to the next morning's sleep log. It says nothing until 7 nights are logged and a soundscape has 3 of them, and it states that it shows what went together, not what caused it.
- *Guided meditations* rail.
- **App-icon shortcuts** in `manifest.webmanifest`: *Play my last soundscape* (`/soundscape-mixer?last=1`) and *Sound Studio*.

**Kapwa builds soundscapes**
- A new topic, `soundscape-builder` ("make me a soundscape with rain and piano"), whose reply offers *Hear it in Sound Studio*. It runs the person's own words through the Describe it engine and opens the result in the mixer.
- The topic has dataset examples, Filipino and Hindi translations and a prepared question.
- Kapwa evaluation after the change (training and validation only, per its rules): training 98.7%, validation 94.2%, safety 100%.

**Not built** (they need native Android work that can't be tested without a device)
- **Morning alarm** that plays a soundscape on a locked phone. Calendar reminders already open a scheduled soundscape.
- **Home-screen widget or quick-settings tile.** The app-icon shortcut covers the installed web app.

## Sessions and tracking

- **Modes:**
  - **Timer:** ends on its own, with an optional bell. With *Stop when time is up* off, the session ends and counts, and the sound keeps playing.
  - **Continuous:** no timer. Ending it counts as completed.
  - **Sleep timer:** a long fade, then a stop, with no bell.
- The clock is measured against the wall clock and counts only time spent playing; pauses are excluded. Freeze detection (`watchForFreeze`) stops the clock if the app was frozen along with its sound.
- Sittings are recorded through the existing `useSessionRecorder` under `studio-<soundscapeId>`, or `studio-soundscape` if the soundscape was never saved. They count toward minutes, streaks, Activities, Insights and the Calendar like any other sitting, and sync to the account with the rest. Records are upserted by id, so a sitting is never saved twice. As with every sitting, one must last at least a minute to count.
- **Sleep-timer listening is not counted as meditation.** It still appears in Recently Played.
- Recently Played keeps the last 20 listens, with a snapshot of each mix, so a listen can be replayed even after its soundscape is deleted. A listen stopped within 5 seconds is dropped.

## Home screen layout

Top to bottom:
1. **Today's soundscape:** a large photo card with a play button, and the mood check ("Not quite right? Tell us how you feel") inside it.
2. **Create new** and **Describe it**, then *Open a shared soundscape*.
3. **My soundscapes**, only once something is saved. Then *Made for you* and *Recently played*, when they have anything.
4. **Sound Journey** as one line with *Begin*. Tapping the title shows the day's idea and *Open in the mixer*.
5. *What helps you sleep*, for readers who log sleep.
6. **Explore:** filter chips (Right now, Guided, From our team when there are any, Music, Sleep, Nature, Calm, Focus) over one two-across grid (`lib/sound-studio-explore.ts`). These replace the old Recommended, Guided meditations and Featured collections rails, so no soundscape is listed twice. *Right now* is the hour's picks topped up to an even 4–6.

**Photo covers** (`lib/sound-studio-art.ts`, `SoundscapePhoto` in `sound-art.tsx`): a soundscape is pictured by the place its loudest place-sound names (rain, ocean, forest, night…), then its instruments, then its music style. A soundscape with its own scene uses that. In a grid, `assignPhotos` gives neighbours different photos, falling back to a calm landscape before repeating. The photos are the app's own (`data/images`), so nothing extra is downloaded.

## Simple and All settings

The mixer opens in **Simple**: master controls, Music, Sounds and Length. **All settings** adds Guided meditation, Playback (fades and bell), Journey, Breathing, Bells and words, Mantra and mala, and Room and scene. The choice is kept per account on the phone (`hooks/use-mixer-mode.ts`).

- Hiding a section never switches it off. In Simple, a soundscape that uses hidden settings says which (`advancedInUse` in `lib/sound-studio-view.ts`), e.g. "This soundscape also uses Journey and Breathing", with *Show all settings*.
- The composer shows Style, Lead instrument and Pace, with *More music options* for the rest. It opens unfolded in All settings, or when the music already uses a further option (`musicBeyondSimple`).
- Left–right placement sliders show only in All settings.

## Persistence

Saved soundscapes, favourite sounds and recent plays are stored in one object under `personalKey('serenity.soundstudio.v1')`. That means they're per account on a shared phone, and deleting the account erases them. Reads are defensive (`parseStore`): malformed entries are dropped rather than throwing. All writes go through `save()` in `hooks/use-soundscapes.ts`.

### Account backup

A member's studio is backed up to their account (`lib/sound-studio-sync.ts`, table `studio_backups` in `supabase/migrations/20261207000001_studio_backup.sql`): one row per account holding the whole store.

- **When:** on launch and on signing in (`components/layout/cloud-sync.tsx`), and 5 seconds after any change, or at once when the app goes to the background.
- **How:** read the account's copy, merge it with the phone's (`mergeStudioStores`, pure and tested), save the result on the phone, and write it back if the account lacked anything. Writes check a `version` number, so if two phones sync at once the loser reads and merges again.
- **Merge rules:** a soundscape's later edit wins, and play counts keep the higher figure. Deletions are remembered (`removed`, the last 200), so a soundscape deleted on one phone isn't brought back by another, unless it was edited after the deletion. Favourite sounds: the list changed last wins (`favoritesChangedAt`). Recently Played: listens from both, less any cleared (`recentClearedAt`) or dropped. Sound Journey: every finished day.
- **Not included:** voice recordings stay on the phone that made them. On another phone those lines are silent.
- Guests and anonymous accounts aren't backed up. Deleting the account deletes the row (`on delete cascade`).
- The row is limited to 2 MiB. A studio larger than that stays on the phone only, and the write fails without telling the reader.
- **Before it works:** the migration must be applied to the Supabase project. Until then every sync fails quietly and the studio stays on the phone, as before. RLS checks are in `supabase/tests/studio_backup_rls.test.sql`.

## The assistant ("Describe it")

`suggestSoundscape(text)` runs on the phone and calls no outside service, in keeping with the Kapwa plan's rule against external generative AI. It works as follows:

- Sounds are matched by library keywords, longest phrase first, so "heavy rain" isn't read as "rain".
- Levels are adjusted by nearby words: *soft*, *distant* and *in the background* lower a sound; *loud* and *heavy* raise it.
- *No* or *without* leaves a sound out.
- It reads lengths such as "45 minutes", "an hour" and "half an hour".
- Mentions of sleep switch it to a sleep timer.
- If no sound is named, it falls back to the mood described.

The reader reviews and adjusts the suggestion before it goes into the mixer. To connect a model-backed service later, implement `SoundscapeSuggester` and fall back to `localSuggester` when the service can't be reached.

## Platform notes and limits

- **Navigation:** sound and timer survive moving around the app, because the provider sits above every screen.
- **Android app:** while a session or preview plays, the existing `BackgroundSound` foreground service keeps the app alive with the screen off. The lock screen and notification shade show a player card with play/pause.
- **Web/PWA:** browsers usually keep playing Web Audio in a background tab. iOS Safari and iOS home-screen apps suspend Web Audio when the screen locks. The session then pauses where it was heard last, rather than counting silent time. Background playback is not promised there.
- **Interruptions** such as a call, Siri or another app taking audio focus pause the session. Tap play to resume.
- At most 8 layers per soundscape. Instrument layers cost the most CPU on low-end phones.

## Tests

`npm test` covers:

- `lib/sound-studio.test.ts`: the model, the library and storage.
- `lib/sound-studio-assistant.test.ts`: the assistant, using the brief's lakeside example, and the presets.
- `lib/audio/mix-levels.test.ts`: the level math and fade envelope.
- `lib/audio/engine-mix.test.ts`: layer reconciliation, preemption, fade scheduling, teardown and previews.
- `lib/sound-studio-sync.test.ts`: merging two phones' studios, and the backup's create, catch-up and conflict retry.
- `lib/sound-studio-view.test.ts`: what Simple mode reports as still in use.
- `lib/sound-studio-art.test.ts`: a photo for every sound, photo choice and variety, and the Explore filters.
