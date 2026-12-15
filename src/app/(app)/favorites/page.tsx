'use client';

import Link from 'next/link';
import { HeartOff } from 'lucide-react';

import { ScreenHeader } from '@/components/layout/screen-header';
import { EmptyState } from '@/components/shared/empty-state';
import { GradientButton } from '@/components/shared/gradient-button';
import { MeditationCard } from '@/components/shared/meditation-card';
import { SectionTitle } from '@/components/shared/section-title';
import { SkeletonList } from '@/components/shared/skeleton';
import { StoryCard } from '@/components/stories/story-card';
import { getMeditation, meditations } from '@/data/meditations';
import { getStory } from '@/data/stories';
import { suggestSessions } from '@/lib/suggestions';
import { useApp } from '@/providers/app-provider';

export default function FavoritesPage() {
  const { favorites, favoriteStories, recents, hydrated } = useApp();

  const saved = favorites
    .map((id) => getMeditation(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  // Stories are saved separately (their ids could clash with sessions'), but belong here too.
  const savedStories = favoriteStories
    .map((id) => getStory(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const total = saved.length + savedStories.length;

  const recent = recents
    .map((id) => getMeditation(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const suggested = suggestSessions(meditations, { saved: favorites, recent: recents });

  return (
    <div className="pb-4">
      <ScreenHeader
        eyebrow={
          hydrated ? `${total} saved` : 'Your saves'
        }
        title="Saved"
      />

      <div className="mt-6 px-5">
        {!hydrated ? (
          <SkeletonList count={3} />
        ) : total > 0 ? (
          <>
            {saved.length > 0 ? (
              <ul className="space-y-2.5">
                {saved.map((meditation) => (
                  <MeditationCard key={meditation.id} meditation={meditation} />
                ))}
              </ul>
            ) : null}
            {savedStories.length > 0 ? (
              <div className={saved.length > 0 ? 'mt-7' : undefined}>
                <SectionTitle>Stories</SectionTitle>
                <ul className="mt-3 space-y-2.5">
                  {savedStories.map((story) => (
                    <StoryCard key={story.id} story={story} />
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : (
          <EmptyState
            icon={HeartOff}
            title="Nothing saved yet"
            body="Tap the heart on any session or story and it will wait for you here."
            action={
              <GradientButton asChild className="mt-6 h-11 px-7 text-body-sm">
                <Link href="/discover">Browse sessions</Link>
              </GradientButton>
            }
          />
        )}
      </div>

      {recent.length > 0 ? (
        <div className="mt-7 px-5">
          <SectionTitle>Recently played</SectionTitle>
          <ul className="mt-3 space-y-2.5">
            {recent.map((meditation) => (
              <MeditationCard key={meditation.id} meditation={meditation} />
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-7 px-5">
        <SectionTitle actionHref="/discover" actionLabel="See all">
          {total > 0 || recent.length > 0 ? 'You might like' : 'Good places to start'}
        </SectionTitle>
        <ul className="mt-3 space-y-2.5">
          {suggested.map((meditation) => (
            <MeditationCard key={meditation.id} meditation={meditation} />
          ))}
        </ul>
      </div>
    </div>
  );
}
