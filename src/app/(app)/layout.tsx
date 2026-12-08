import AppLoading from '@/app/(app)/loading';
import { AccountHold } from '@/components/layout/account-gate';
import { BottomNav } from '@/components/layout/bottom-nav';
import { DailyMoodPrompt } from '@/components/mood/daily-mood-prompt';
import { StudioMiniPlayer } from '@/components/sound-studio/mini-player';

/**
 * Every destination reachable from the bottom bar shares this shell.
 *
 * There is one scrolling region for the whole app — the device frame in
 * `DeviceStage` — and the page simply fills it. The nav is the last thing in
 * that flow and sticks to the bottom edge of the frame, which is what keeps it
 * on screen at every scroll position without needing a nested scroller whose
 * height has to resolve correctly for the nav to stay put.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-full flex-col">
      {/* Room for the Kapwa button, which rises above the bar: without it the
          last lines of a page (Kapwa's safety note, for one) sit under it. */}
      {/* A column, so a chat screen can fill it and keep its message box at the foot. */}
      <div className="flex flex-1 flex-col pb-7">
        {/* A members-only screen waits here for the account, bar still in place. */}
        <AccountHold placeholder={<AppLoading />}>{children}</AccountHold>
      </div>
      {/* A soundscape playing from Sound Studio, reachable from every tab. */}
      <StudioMiniPlayer />
      <BottomNav />
      {/* Once a day, the mood question opens over whichever tab the app lands on. */}
      <DailyMoodPrompt />
    </div>
  );
}
