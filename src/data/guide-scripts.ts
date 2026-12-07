/**
 * The blocks of a guided meditation built in Sound Studio. Each is a short
 * script, spoken by the phone's own voice at even moments through the block,
 * with the music dipping while it speaks.
 *
 * STATUS: draft. Written for Sound Studio and not yet reviewed by whoever
 * reviews Kapwa's practices (see data/kapwa-knowledge). Keep the language
 * plain, kind and free of promises: no claims to treat or cure anything.
 *
 * `type` is stored in readers' saved soundscapes: never rename one.
 */

export type GuideBlockType =
  | 'arrive'
  | 'breath-count'
  | 'body-scan'
  | 'loving-kindness'
  | 'visualisation'
  | 'open-awareness'
  | 'intention'
  | 'grounding'
  | 'silence'
  | 'return';

export interface GuideBlockInfo {
  type: GuideBlockType;
  name: string;
  description: string;
  defaultMinutes: number;
  /** Spoken in order, spread through the block. */
  lines: string[];
}

export const GUIDE_BLOCKS: GuideBlockInfo[] = [
  {
    type: 'arrive',
    name: 'Arriving',
    description: 'Settling in and letting the day go',
    defaultMinutes: 2,
    lines: [
      'Welcome. Find a position that lets you be relaxed, and still a little awake.',
      'Let your eyes close, or rest your gaze softly on the floor in front of you.',
      'Take a few slower breaths, and let each out-breath be a little longer than the one before.',
      'There is nowhere else you need to be for now.',
    ],
  },
  {
    type: 'breath-count',
    name: 'Counting the breath',
    description: 'A simple anchor for a busy mind',
    defaultMinutes: 5,
    lines: [
      'Now let the breath breathe itself. You don’t need to change it.',
      'Silently count each out-breath, from one up to ten, and then begin again at one.',
      'If you lose count, or find you’ve counted past ten, that’s fine. Simply begin again at one.',
      'Keep counting softly, one breath at a time.',
      'Each time you notice your mind has wandered, that noticing is the practice. Come back to one.',
    ],
  },
  {
    type: 'body-scan',
    name: 'Body scan',
    description: 'Moving attention slowly through the body',
    defaultMinutes: 10,
    lines: [
      'Bring your attention to the top of your head. Notice whatever is there, without needing to change it.',
      'Now your forehead and the muscles around your eyes. Let them soften.',
      'Your jaw. Let your teeth part a little, and your tongue rest.',
      'Your neck and your shoulders. If they’re holding on, let them drop a little.',
      'Down through your arms, to your hands and fingertips.',
      'Your chest, rising and falling with each breath.',
      'Your belly, softening as you breathe out.',
      'Your lower back and your hips, resting into whatever is holding you.',
      'Down through your legs, your knees, your calves.',
      'Your feet, all the way to the tips of your toes.',
      'Now feel your whole body at once, resting here, breathing.',
    ],
  },
  {
    type: 'loving-kindness',
    name: 'Loving-kindness',
    description: 'Wishing others, and yourself, well',
    defaultMinutes: 8,
    lines: [
      'Bring to mind someone who makes you smile easily. Picture their face.',
      'Silently offer them these words. May you be safe. May you be well. May you be at ease.',
      'Now turn the same words toward yourself. May I be safe. May I be well. May I be at ease.',
      'If that feels hard, that’s alright. Simply let the words be there.',
      'Now someone you see but don’t know well. May you be safe. May you be well. May you be at ease.',
      'And finally, let the wish spread to everyone, everywhere. May all beings be at ease.',
    ],
  },
  {
    type: 'visualisation',
    name: 'A safe place',
    description: 'Imagining somewhere you feel completely at ease',
    defaultMinutes: 5,
    lines: [
      'Imagine a place where you feel completely safe and at ease. It can be real, or one you make up.',
      'Notice what you can see there. The light, the colours, what is near and what is far.',
      'What can you hear in this place?',
      'Feel the air on your skin, and the ground beneath you.',
      'Rest here for a while. This place is yours, and you can return to it whenever you like.',
    ],
  },
  {
    type: 'open-awareness',
    name: 'Open awareness',
    description: 'Letting thoughts and sounds come and go',
    defaultMinutes: 4,
    lines: [
      'Now let go of any focus.',
      'Notice whatever arises. Sounds, sensations, thoughts. Let each one come, and let it go, like weather passing.',
      'There is nothing to hold on to, and nothing to push away.',
    ],
  },
  {
    type: 'intention',
    name: 'Intention',
    description: 'A few words to carry with you',
    defaultMinutes: 2,
    lines: [
      'Think of a short, kind intention, a few words, as if it is already true. For example: I am at peace.',
      'Repeat it silently to yourself three times, and then let it go.',
    ],
  },
  {
    type: 'grounding',
    name: 'Grounding',
    description: 'For when feelings are strong and fast',
    defaultMinutes: 3,
    lines: [
      'You’re here, and this feeling is strong. It will pass, as feelings do.',
      'Press your feet into the floor. Feel the ground holding you.',
      'Look around and name five things you can see.',
      'Now four things you can feel. Your clothes, the chair, the air.',
      'Three things you can hear.',
      'Now breathe in for four, and out for six, slowly. You’re doing well.',
    ],
  },
  {
    type: 'silence',
    name: 'Silence',
    description: 'Resting with only the sound',
    defaultMinutes: 5,
    lines: ['We’ll rest here in silence for a while.'],
  },
  {
    type: 'return',
    name: 'Returning',
    description: 'Coming gently back',
    defaultMinutes: 2,
    lines: [
      'Slowly, begin to bring your awareness back to the room around you.',
      'Gently move your fingers and your toes. Stretch if you’d like to.',
      'When you’re ready, open your eyes. Take some of this calm with you.',
    ],
  },
];

export function getGuideBlock(type: GuideBlockType): GuideBlockInfo {
  return GUIDE_BLOCKS.find((block) => block.type === type) ?? GUIDE_BLOCKS[0];
}
