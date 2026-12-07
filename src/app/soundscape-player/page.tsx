import { SessionView } from '@/components/sound-studio/session-view';

// Full screen, like the timer. The session itself lives in SoundStudioProvider,
// so leaving this screen leaves it playing.
export default function SoundscapePlayerPage() {
  return <SessionView />;
}
