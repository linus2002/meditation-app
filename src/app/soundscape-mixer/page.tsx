import { Suspense } from 'react';

import { MixerView } from '@/components/sound-studio/mixer-view';

// Reads `?id=`, `?preset=`, `?recent=` or `?new=1` to choose what to load, which needs Suspense.
export default function SoundscapeMixerPage() {
  return (
    <Suspense fallback={<div className="min-h-full bg-canvas" aria-hidden="true" />}>
      <MixerView />
    </Suspense>
  );
}
