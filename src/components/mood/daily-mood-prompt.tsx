'use client';

import * as React from 'react';

import { MoodSuggestion, sessionForMood } from '@/components/mood/mood-suggestion';
import { MoodScale } from '@/components/mood/mood-scale';
import { GradientButton } from '@/components/shared/gradient-button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { MOOD_REPLIES } from '@/data/moods';
import { useToday } from '@/hooks/use-today';
import { SPLASH_ATTRIBUTE } from '@/lib/launch-splash';
import {
  answerOnOpen,
  markAsked,
  OPEN_MOOD_PROMPT_EVENT,
  readLastAsked,
  shouldAskMood,
} from '@/lib/mood-prompt';
import { checkinOn } from '@/lib/moods';
import { useApp } from '@/providers/app-provider';

/** A beat after the app appears, so the question doesn't land before the screen does. */
const SETTLE_MS = 900;
/** How long to wait for another sheet or dialog to close before leaving it for the next launch. */
const GIVE_UP_MS = 30_000;

/**
 * The day's mood question, opening over the app once a day (lib/mood-prompt).
 * It waits for the launch animation and for any other sheet to close. The
 * answer stays on this phone, as the day's check-in that Insights reads.
 *
 * It also opens whenever `openMoodPrompt()` asks (Insights' "Today's mood"),
 * with today's answer already chosen so it can be changed. With `auto` off it
 * opens only then: for a screen outside the tabs, which has no daily prompt.
 */
export function DailyMoodPrompt({ auto = true }: { auto?: boolean } = {}) {
  const { moods, logMood, hydrated } = useApp();
  const today = useToday();
  const [open, setOpen] = React.useState(false);
  const [answer, setAnswer] = React.useState<number | null>(null);

  const checkedInToday = today ? checkinOn(moods, today) !== undefined : false;
  const checkedInRef = React.useRef(checkedInToday);
  checkedInRef.current = checkedInToday;

  // Opened on request: straight away, today's answer chosen, once-a-day rule aside.
  const latestRef = React.useRef({ moods, today });
  latestRef.current = { moods, today };
  React.useEffect(() => {
    const openNow = () => {
      const { moods: current, today: day } = latestRef.current;
      if (!day) return;
      markAsked(day);
      setAnswer(answerOnOpen({ onDemand: true, todayScore: checkinOn(current, day)?.score ?? null }));
      setOpen(true);
    };
    window.addEventListener(OPEN_MOOD_PROMPT_EVENT, openNow);
    return () => window.removeEventListener(OPEN_MOOD_PROMPT_EVENT, openNow);
  }, []);

  React.useEffect(() => {
    if (!auto || !hydrated || !today) return undefined;
    if (!shouldAskMood({ today, lastAsked: readLastAsked(), checkedInToday: checkedInRef.current })) return undefined;

    let cancelled = false;
    const started = Date.now();
    let timer = 0;

    const tryOpen = () => {
      if (cancelled) return;
      const splashing = document.documentElement.hasAttribute(SPLASH_ATTRIBUTE);
      const otherOpen = document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
      if (splashing || otherOpen) {
        // Ask once the way is clear, or leave it for the next time the app opens.
        if (Date.now() - started < GIVE_UP_MS) timer = window.setTimeout(tryOpen, 1000);
        return;
      }
      // Already answered today, or asked on request meanwhile: nothing to ask.
      if (checkedInRef.current || readLastAsked() === today) return;
      markAsked(today);
      setAnswer(answerOnOpen({ onDemand: false, todayScore: null }));
      setOpen(true);
    };
    timer = window.setTimeout(tryOpen, SETTLE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [auto, hydrated, today]);

  if (!today) return null;

  const choose = (score: number) => {
    const existing = checkinOn(moods, today);
    logMood({
      // One check-in a day: answering again replaces it.
      id: existing?.id ?? `checkin-${today}`,
      date: today,
      at: Date.now(),
      score,
      context: 'checkin',
    });
    setAnswer(score);
  };

  const suggestion = answer !== null ? sessionForMood(answer) : null;
  const close = () => setOpen(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="bottom"
        className="mx-auto max-w-[430px] rounded-t-[24px] border-none bg-canvas px-5 pb-[calc(env(safe-area-inset-bottom,0px)+24px)] pt-3 text-ink"
      >
        <div aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-overlay/30" />
        <SheetTitle className="mt-5 text-[1.25rem] font-medium leading-tight">How are you feeling today?</SheetTitle>
        <SheetDescription className="mt-1 text-caption leading-relaxed text-ink-muted">
          One tap. Only you ever see this.
        </SheetDescription>

        <MoodScale value={answer} onChange={choose} label="How are you feeling today?" hideLabel className="mt-5" />

        {answer !== null ? (
          <div className="mt-5 animate-fade-in">
            <p role="status" className="text-caption leading-relaxed text-ink-muted">
              {MOOD_REPLIES[answer]}
            </p>
            {suggestion ? <MoodSuggestion meditation={suggestion} onOpen={close} className="mt-3" /> : null}
            <GradientButton onClick={close} className="mt-5 h-12 w-full">
              Done
            </GradientButton>
          </div>
        ) : (
          <button
            type="button"
            onClick={close}
            className="mx-auto mt-5 block rounded-full px-4 py-2 text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            Not now
          </button>
        )}
      </SheetContent>
    </Sheet>
  );
}
