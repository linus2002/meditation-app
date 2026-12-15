'use client';

import * as React from 'react';
import { useSoundStudio } from '@/providers/sound-studio-provider';

/**
 * While a session of its own is playing, a screen should not have a Sound
 * Studio mix sounding underneath it. The mix (or a preview or audition) stops
 * when `active` turns on, once per change, so the reader can start it again.
 *
 * Only the Studio is quieted: the screen's own ambient bed and music are its
 * business, and go through the audio engine as usual.
 */
export function useQuietStudioMix(active: boolean) {
  const studio = useSoundStudio();
  const latest = React.useRef(studio);
  latest.current = studio;
  React.useEffect(() => {
    if (!active) return;
    const mixer = latest.current;
    if (mixer.status === 'running' || mixer.status === 'paused' || mixer.status === 'previewing') {
      mixer.stopAll();
    } else if (mixer.auditioning) {
      mixer.stopAudition();
    }
  }, [active]);
}
