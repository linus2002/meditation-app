'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles, X } from 'lucide-react';

import { GradientButton } from '@/components/shared/gradient-button';
import { SoundIcon } from '@/components/sound-studio/sound-art';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Slider } from '@/components/ui/slider';
import { getStudioSound } from '@/data/sound-library';
import { localSuggester, type AssistantSuggestion } from '@/lib/sound-studio-assistant';
import { durationLabel, emptyDraft, layerName, layerDetail, type StudioLayer } from '@/lib/sound-studio';
import { useSoundStudio } from '@/providers/sound-studio-provider';

const EXAMPLES = [
  'Beside a peaceful lake in light rain, with soft piano in the background',
  'A cabin in a thunderstorm, fire crackling, for 30 minutes',
  'Something to help me fall asleep, no music',
  'Steady focus sound for an hour of work',
];

const fadeText = (seconds: number) => (seconds === 0 ? 'no fade' : seconds < 60 ? `${seconds}s` : `${seconds / 60} min`);

/**
 * "Describe your soundscape": the reader writes what they'd like to hear,
 * reviews the suggested sounds and levels (changing any of them), and takes
 * it into the mixer. Nothing plays and nothing is saved until they choose to.
 */
export function AssistantSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const { loadDraft } = useSoundStudio();
  const [text, setText] = React.useState('');
  const [suggestion, setSuggestion] = React.useState<AssistantSuggestion | null>(null);
  const [layers, setLayers] = React.useState<StudioLayer[]>([]);
  const [busy, setBusy] = React.useState(false);

  const suggest = async (description: string) => {
    if (!description.trim()) return;
    setBusy(true);
    try {
      const result = await localSuggester.suggest(description);
      setSuggestion(result);
      setLayers(result.layers);
    } finally {
      setBusy(false);
    }
  };

  const apply = () => {
    if (!suggestion || layers.length === 0) return;
    loadDraft({
      ...emptyDraft(),
      name: suggestion.name,
      description: text.trim().slice(0, 140),
      layers,
      settings: suggestion.settings,
    });
    onOpenChange(false);
    router.push('/soundscape-mixer');
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setSuggestion(null);
          setLayers([]);
        }
      }}
    >
      <SheetContent
        side="bottom"
        className="mx-auto max-h-[92dvh] max-w-[430px] overflow-y-auto border-none bg-canvas px-5 pb-[calc(env(safe-area-inset-bottom,0px)+24px)] pt-3 text-ink"
      >
        <div aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-overlay/30" />
        <SheetTitle className="mt-5 text-[1.25rem] font-medium leading-tight">Describe your soundscape</SheetTitle>
        <SheetDescription className="mt-1 text-caption leading-relaxed text-ink-muted">
          Say where you’d like to be or how you want to feel. You’ll see the sounds and levels to change before anything plays.
        </SheetDescription>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void suggest(text);
          }}
          className="mt-5"
        >
          <label htmlFor="assistant-text" className="sr-only">
            What would you like to hear?
          </label>
          <textarea
            id="assistant-text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={3}
            maxLength={400}
            placeholder="For example: a forest at dawn with birds and a gentle flute"
            className="w-full resize-none rounded-2xl bg-surface px-4 py-3 text-body-sm leading-relaxed text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          />
          <GradientButton type="submit" disabled={!text.trim() || busy} className="mt-3 h-11 w-full">
            <Sparkles className="mr-2 h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            Suggest sounds
          </GradientButton>
        </form>

        {!suggestion ? (
          <div className="mt-5">
            <p className="text-label text-ink-faint">Try one of these</p>
            <ul className="mt-2 space-y-1.5">
              {EXAMPLES.map((example) => (
                <li key={example}>
                  <button
                    type="button"
                    onClick={() => {
                      setText(example);
                      void suggest(example);
                    }}
                    className="w-full rounded-xl bg-overlay/[0.05] px-3.5 py-2.5 text-left text-caption leading-snug text-ink-soft transition-colors hover:bg-overlay/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
                  >
                    {example}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : !suggestion.understood ? (
          <p role="status" className="mt-5 rounded-2xl bg-surface p-4 text-caption leading-relaxed text-ink-muted">
            I couldn’t find sounds in that. Try naming a place or a sound, like “rain on a tent”, “ocean at night” or “singing
            bowls”.
          </p>
        ) : (
          <section aria-label="Suggested soundscape" className="mt-6 animate-fade-in">
            <p className="text-[0.9375rem] font-medium text-ink">{suggestion.name}</p>
            <p className="mt-0.5 text-label text-ink-muted">
              {durationLabel(suggestion.settings)} · fade in {fadeText(suggestion.settings.fadeInSeconds)}
              {suggestion.settings.mode !== 'continuous' ? ` · fade out ${fadeText(suggestion.settings.fadeOutSeconds)}` : ''}
            </p>

            <ul className="mt-3 space-y-2">
              {layers.map((layer) => {
                const sound = getStudioSound(layer.soundId);
                if (!sound) return null;
                return (
                  <li key={layer.soundId} className="rounded-2xl bg-surface px-3 pb-1 pt-2.5">
                    <div className="flex items-center gap-3">
                      <SoundIcon soundId={sound.id} className="h-9 w-9 rounded-lg [&_svg]:h-4 [&_svg]:w-4" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body-sm font-medium leading-tight text-ink">{layerName(layer)}</span>
                        <span className="mt-0.5 block truncate text-label leading-tight text-ink-faint">
                          {layerDetail(layer) ?? `From ${suggestion.reasons[layer.soundId] ?? 'your description'}`}
                        </span>
                      </span>
                      <span className="text-caption tabular-nums text-ink-muted">{Math.round(layer.volume * 100)}%</span>
                      <button
                        type="button"
                        onClick={() => setLayers((current) => current.filter((item) => item.soundId !== layer.soundId))}
                        aria-label={`Leave out ${layerName(layer)}`}
                        className="tap-target flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-overlay/[0.06] hover:text-ink"
                      >
                        <X className="h-4 w-4" strokeWidth={1.8} />
                      </button>
                    </div>
                    <Slider
                      value={[Math.round(layer.volume * 100)]}
                      min={0}
                      max={100}
                      step={5}
                      onValueChange={([value]) =>
                        setLayers((current) =>
                          current.map((item) => (item.soundId === layer.soundId ? { ...item, volume: value / 100 } : item)),
                        )
                      }
                      aria-label={`${layerName(layer)} volume`}
                      aria-valuetext={`${Math.round(layer.volume * 100)}%`}
                    />
                  </li>
                );
              })}
            </ul>

            {suggestion.notes.length > 0 ? (
              <ul className="mt-3 space-y-1 text-label leading-relaxed text-ink-muted">
                {suggestion.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            ) : null}

            <GradientButton onClick={apply} disabled={layers.length === 0} className="mt-5 h-12 w-full">
              Open in the mixer
            </GradientButton>
            <p className="mt-2 text-center text-label text-ink-faint">
              Suggestions are made on your phone from the words you use.
            </p>
          </section>
        )}
      </SheetContent>
    </Sheet>
  );
}
