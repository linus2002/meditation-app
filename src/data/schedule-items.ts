import type { StaticImageData } from 'next/image';

import { photos } from '@/data/images';
import { mixCatalogue, mixItemDetails } from '@/data/mix-items';
import { findSavedSoundscape, savedSoundscapes } from '@/hooks/use-soundscapes';
import { toDateKey } from '@/lib/date';
import { DAILY_SOUNDSCAPE_ID } from '@/lib/schedule';
import { durationLabel, sessionSeconds, type Soundscape, type SoundscapeDraft } from '@/lib/sound-studio';
import { dailySoundscape } from '@/lib/sound-studio-picks';
import { getYogaSession, yogaSessions } from '@/data/yoga';
import { totalSeconds } from '@/lib/yoga';
import type { ScheduleKind } from '@/lib/schedule';

/** What the calendar shows for a scheduled item, whichever kind it is. */
export interface ScheduleItemDetails {
  kind: ScheduleKind;
  id: string;
  title: string;
  seconds: number;
  image: StaticImageData;
}

export const scheduleKindLabel: Record<ScheduleKind, string> = {
  meditation: 'Meditation',
  story: 'Story',
  yoga: 'Yoga',
  soundscape: 'Soundscape',
};

/** A soundscape on the calendar: its scene, or a forest by default. */
function soundscapeDetails(id: string, soundscape: Soundscape | SoundscapeDraft): ScheduleItemDetails {
  return {
    kind: 'soundscape',
    id,
    title: soundscape.name || 'Soundscape',
    // An open-ended one is shown as half an hour, the usual sit.
    seconds: sessionSeconds(soundscape.settings) ?? 30 * 60,
    image: photos[soundscape.extras.scene ?? 'forestLight'],
  };
}

/** For a label like "Soundscape · Continuous" where a length isn't fixed. */
export function soundscapeLength(id: string): string | null {
  const soundscape = id === DAILY_SOUNDSCAPE_ID ? dailySoundscape(toDateKey(new Date())) : findSavedSoundscape(id);
  return soundscape ? durationLabel(soundscape.settings) : null;
}

/** Null when the item is no longer in the catalogue. */
export function scheduleItemDetails(kind: ScheduleKind, id: string): ScheduleItemDetails | null {
  if (kind === 'soundscape') {
    if (id === DAILY_SOUNDSCAPE_ID) {
      return { ...soundscapeDetails(id, dailySoundscape(toDateKey(new Date()))), title: 'Soundscape of the day' };
    }
    const saved = findSavedSoundscape(id);
    return saved ? soundscapeDetails(id, saved) : null;
  }
  if (kind === 'yoga') {
    const session = getYogaSession(id);
    if (!session) return null;
    return { kind, id, title: session.title, seconds: totalSeconds(session.poses), image: session.image };
  }
  const details = mixItemDetails({ kind, id });
  return details ? { kind, id, title: details.title, seconds: details.seconds, image: details.image } : null;
}

/** Everything that can be scheduled, for the picker. */
export function scheduleCatalogue(kind: ScheduleKind): ScheduleItemDetails[] {
  if (kind === 'soundscape') {
    return [
      scheduleItemDetails('soundscape', DAILY_SOUNDSCAPE_ID)!,
      ...savedSoundscapes().map((soundscape) => soundscapeDetails(soundscape.id, soundscape)),
    ];
  }
  if (kind === 'yoga') {
    return yogaSessions.map((session) => ({
      kind,
      id: session.id,
      title: session.title,
      seconds: totalSeconds(session.poses),
      image: session.image,
    }));
  }
  return mixCatalogue(kind).map((item) => ({
    kind,
    id: item.item.id,
    title: item.title,
    seconds: item.seconds,
    image: item.image,
  }));
}
