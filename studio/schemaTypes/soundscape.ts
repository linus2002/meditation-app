import { defineArrayMember, defineField, defineType } from 'sanity';

import { idField, orderField } from './fields';

/**
 * A soundscape the Serenity team puts together for Sound Studio's "From the
 * Serenity team" row. Readers open it in the mixer to play as it is or make
 * their own. Everything here is a setting: the app generates the sound itself.
 *
 * The lists mirror the app (src/data/sound-library.ts and
 * src/lib/music-composer.ts); a sound or option the app doesn't know is left out.
 */

/** `STUDIO_SOUNDS` ids in src/data/sound-library.ts. */
const SOUNDS = [
  ['ocean', 'Ocean waves'],
  ['gentle-rain', 'Gentle rain'],
  ['heavy-rain', 'Heavy rainfall'],
  ['forest', 'Forest ambience'],
  ['birds', 'Birds singing'],
  ['river', 'Flowing river'],
  ['brook', 'Brook'],
  ['lake', 'Lake shore'],
  ['waterfall', 'Waterfall'],
  ['gentle-wind', 'Gentle wind'],
  ['thunderstorm', 'Thunderstorm'],
  ['crickets', 'Night crickets'],
  ['campfire', 'Campfire'],
  ['leaves', 'Leaves rustling'],
  ['piano', 'Soft piano'],
  ['bells', 'Meditation bells'],
  ['singing-bowls', 'Tibetan singing bowls'],
  ['harp', 'Harp'],
  ['guitar', 'Ambient guitar'],
  ['flute', 'Flute'],
  ['strings', 'Soft strings'],
  ['chimes', 'Meditation chimes'],
  ['handpan', 'Handpan'],
  ['kalimba', 'Kalimba'],
  ['crystal-bowls', 'Crystal singing bowls'],
  ['gong', 'Gong bath'],
  ['tanpura', 'Tanpura drone'],
  ['kulintang', 'Kulintang-inspired gongs'],
  ['deep-atmosphere', 'Deep ambient atmosphere'],
  ['space', 'Space ambience'],
  ['drones', 'Soft atmospheric drones'],
  ['warm-textures', 'Warm background textures'],
  ['cinematic', 'Gentle cinematic ambience'],
  ['om', 'Om drone'],
  ['white-noise', 'White noise'],
  ['pink-noise', 'Pink noise'],
  ['brown-noise', 'Brown noise'],
  ['fan', 'Fan ambience'],
  ['static', 'Gentle static'],
  ['air-conditioning', 'Air conditioning'],
  ['theta', 'Theta waves'],
  ['heartbeat', 'Heartbeat'],
].map(([value, title]) => ({ value, title }));

const STYLES = [
  { value: 'stillness', title: 'Inner stillness' },
  { value: 'deep-sleep', title: 'Deep sleep' },
  { value: 'alpha-calm', title: 'Alpha calm' },
  { value: 'open-heart', title: 'Open heart' },
  { value: 'morning-light', title: 'Morning light' },
];
const KEYS = ['C', 'D', 'E', 'F', 'G', 'A', 'Bb'].map((value) => ({ value, title: value === 'Bb' ? 'B♭' : value }));
const LEADS = ['none', 'piano', 'harp', 'flute', 'bells'].map((value) => ({
  value,
  title: value[0].toUpperCase() + value.slice(1),
}));
const BRAINWAVES = [
  { value: 'none', title: 'Off' },
  { value: 'delta', title: 'Delta (sleep)' },
  { value: 'theta', title: 'Theta (deep calm)' },
  { value: 'alpha', title: 'Alpha (relaxed focus)' },
];

export const studioSoundscape = defineType({
  name: 'studioSoundscape',
  title: 'Sound Studio soundscape',
  type: 'document',
  fields: [
    defineField({ name: 'title', title: 'Name', type: 'string', validation: (r) => r.required().max(40) }),
    idField(),
    defineField({ name: 'description', title: 'One-line description', type: 'string', validation: (r) => r.required().max(140) }),
    defineField({
      name: 'sounds',
      title: 'Sounds',
      description: 'Up to 8, each with its level.',
      type: 'array',
      validation: (r) => r.max(8),
      of: [
        defineArrayMember({
          type: 'object',
          name: 'layer',
          fields: [
            defineField({ name: 'sound', title: 'Sound', type: 'string', options: { list: SOUNDS }, validation: (r) => r.required() }),
            defineField({
              name: 'volume',
              title: 'Level (%)',
              type: 'number',
              initialValue: 50,
              validation: (r) => r.required().min(5).max(100),
            }),
          ],
          preview: { select: { title: 'sound', subtitle: 'volume' } },
        }),
      ],
    }),
    defineField({
      name: 'music',
      title: 'Composed music',
      description: 'Optional: meditation music the app composes as it plays.',
      type: 'object',
      fields: [
        defineField({ name: 'enabled', title: 'Include music', type: 'boolean', initialValue: false }),
        defineField({ name: 'volume', title: 'Level (%)', type: 'number', initialValue: 60, validation: (r) => r.min(5).max(100) }),
        defineField({ name: 'style', title: 'Style', type: 'string', options: { list: STYLES }, initialValue: 'stillness' }),
        defineField({ name: 'key', title: 'Key', type: 'string', options: { list: KEYS } }),
        defineField({ name: 'tuning', title: 'Tuning', type: 'number', options: { list: [432, 440] } }),
        defineField({ name: 'lead', title: 'Lead instrument', type: 'string', options: { list: LEADS } }),
        defineField({ name: 'brainwave', title: 'Brainwave tone', type: 'string', options: { list: BRAINWAVES } }),
      ],
    }),
    defineField({
      name: 'mode',
      title: 'How it plays',
      type: 'string',
      options: {
        list: [
          { value: 'timed', title: 'Timer' },
          { value: 'continuous', title: 'Continuous' },
          { value: 'sleep', title: 'Sleep timer' },
        ],
      },
      initialValue: 'timed',
    }),
    defineField({ name: 'minutes', title: 'Length (minutes)', type: 'number', initialValue: 20, validation: (r) => r.min(1).max(240) }),
    orderField,
  ],
  orderings: [{ title: 'Order', name: 'order', by: [{ field: 'order', direction: 'asc' }] }],
  preview: { select: { title: 'title', subtitle: 'description' } },
});
