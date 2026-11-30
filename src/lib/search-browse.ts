import type { StaticImageData } from 'next/image';

import { content } from '@/content';
import { getMeditation, meditations } from '@/data/meditations';
import { featuredPrograms, getProgram, programs, type Program } from '@/data/programs';
import { recommended } from '@/data/recommended';
import { featuredStories, getStory, stories } from '@/data/stories';
import type { Meditation, Story } from '@/types';

/**
 * What the search screen shows before anything is typed: the slider and the
 * two rows. Kept apart from the page so the choices can be tested.
 */

/** One slide or tile: a session, a story or a programme, ready to draw. */
export interface BrowseItem {
  key: string;
  href: string;
  image: StaticImageData;
  /** The kind, e.g. "Sleep story": the slider's small line. */
  eyebrow: string;
  title: string;
  /**
   * Whether to set the title over the artwork. Off where the artwork already
   * has the title printed on it (sessions and stories), so it isn't shown twice.
   */
  showTitle: boolean;
}

export interface Browse {
  slides: BrowseItem[];
  /** Empty until the list is filled in the Studio; the row is then hidden. */
  mostPlayed: BrowseItem[];
  recommendations: BrowseItem[];
}

/** How many tiles each row shows. */
export const ROW_LENGTH = 10;

type Pick =
  | { kind: 'session'; item: Meditation }
  | { kind: 'story'; item: Story }
  | { kind: 'program'; item: Program };

const sessionPick = (item: Meditation): Pick => ({ kind: 'session', item });
const storyPick = (item: Story): Pick => ({ kind: 'story', item });
const programPick = (item: Program): Pick => ({ kind: 'program', item });
const pickKey = (pick: Pick) => `${pick.kind}-${pick.item.id}`;

const EYEBROW: Record<Pick['kind'], string> = {
  session: 'Meditation',
  story: 'Sleep story',
  program: 'Program',
};

function toItem(pick: Pick): BrowseItem {
  return {
    key: pickKey(pick),
    href:
      pick.kind === 'session'
        ? `/player/${pick.item.id}`
        : pick.kind === 'story'
          ? `/stories/${pick.item.id}`
          : pick.item.href,
    // Each item's own artwork: a session's card art and a story's poster, both
    // made for that title. Only programmes use photography.
    image: pick.kind === 'story' ? (pick.item.cover ?? pick.item.image) : pick.item.image,
    eyebrow: EYEBROW[pick.kind],
    title: pick.item.title,
    showTitle: pick.kind === 'program',
  };
}

/**
 * Search's "Most people played" row, as picked in the Studio (Home screen →
 * Search: Most people played). The app doesn't count plays across people, so
 * it is only what someone has filled in there.
 */
function mostPlayedPicks(): Pick[] {
  return (content.home.mostPlayed ?? []).flatMap((ref): Pick[] => {
    if (ref.kind === 'meditation') {
      const item = getMeditation(ref.id);
      return item ? [sessionPick(item)] : [];
    }
    if (ref.kind === 'story') {
      const item = getStory(ref.id);
      return item ? [storyPick(item)] : [];
    }
    const item = getProgram(ref.id);
    return item ? [programPick(item)] : [];
  });
}

export function buildBrowse(): Browse {
  // The slider: two sessions, three stories, two programmes, favouring the
  // ones picked for the home screen.
  const slidePicks = [
    ...(recommended.length ? recommended.map((pick) => pick.meditation) : meditations)
      .slice(0, 2)
      .map(sessionPick),
    ...(featuredStories.length >= 3 ? featuredStories : stories).slice(0, 3).map(storyPick),
    ...(featuredPrograms.length >= 2 ? featuredPrograms : programs).slice(0, 2).map(programPick),
  ];
  const popular = mostPlayedPicks().slice(0, ROW_LENGTH);
  const taken = new Set([...slidePicks, ...popular].map(pickKey));
  const notTaken = (pick: Pick) => !taken.has(pickKey(pick));

  // Recommendations: everything else, taking a session, a story and a
  // programme in turn so the row isn't all one kind.
  const queues = [
    meditations.map(sessionPick).filter(notTaken),
    stories.map(storyPick).filter(notTaken),
    programs.map(programPick).filter(notTaken),
  ];
  const mixed: Pick[] = [];
  while (mixed.length < ROW_LENGTH && queues.some((queue) => queue.length)) {
    for (const queue of queues) {
      const next = queue.shift();
      if (next && mixed.length < ROW_LENGTH) mixed.push(next);
    }
  }

  return {
    slides: slidePicks.map(toItem),
    mostPlayed: popular.map(toItem),
    recommendations: mixed.map(toItem),
  };
}
