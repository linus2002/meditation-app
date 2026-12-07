'use client';

import * as React from 'react';

import { SoundscapeArt } from '@/components/sound-studio/sound-art';
import { GradientButton } from '@/components/shared/gradient-button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useSoundscapes } from '@/hooks/use-soundscapes';
import {
  cleanName,
  durationLabel,
  layersSummary,
  MAX_DESCRIPTION,
  MAX_NAME,
  type Soundscape,
  type SoundscapeDraft,
} from '@/lib/sound-studio';

const sheetClass =
  'mx-auto max-h-[92dvh] max-w-[430px] overflow-y-auto border-none bg-canvas px-5 pb-[calc(env(safe-area-inset-bottom,0px)+24px)] pt-3 text-ink';
const fieldClass =
  'w-full rounded-2xl bg-surface px-4 text-body-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70';

function fadeText(seconds: number) {
  return seconds === 0 ? 'none' : seconds < 60 ? `${seconds}s` : `${seconds / 60} min`;
}

/**
 * Names and saves the soundscape in the mixer: everything in it is kept, from
 * each layer's level to the fades. A soundscape already saved can be updated
 * or saved again as a new one.
 */
export function SaveSoundscapeDialog({
  open,
  onOpenChange,
  draft,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: SoundscapeDraft;
  /** Called with the saved soundscape, so the mixer can follow it. */
  onSaved: (soundscape: Soundscape, name: string, description: string) => void;
}) {
  const { create, update, get } = useSoundscapes();
  const existing = draft.savedId ? get(draft.savedId) : undefined;
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');

  React.useEffect(() => {
    if (!open) return;
    setName(draft.name);
    setDescription(draft.description);
    // Filled in when the sheet opens, not on every change behind it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const nameMissing = !name.trim();
  const withDetails = { ...draft, name, description };

  const save = (asNew: boolean) => {
    if (nameMissing) return;
    if (existing && !asNew) {
      update(existing.id, withDetails);
      onSaved({ ...existing, name: cleanName(name) }, cleanName(name), description);
    } else {
      const created = create(withDetails);
      onSaved(created, created.name, created.description);
    }
    onOpenChange(false);
  };

  const { settings } = draft;
  const fades =
    settings.mode === 'continuous'
      ? `Fade in ${fadeText(settings.fadeInSeconds)}`
      : `Fade in ${fadeText(settings.fadeInSeconds)} · out ${fadeText(settings.fadeOutSeconds)}`;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className={sheetClass}>
        <div aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-overlay/30" />
        <SheetTitle className="mt-5 text-[1.25rem] font-medium leading-tight">
          {existing ? 'Save soundscape' : 'Save your soundscape'}
        </SheetTitle>
        <SheetDescription className="mt-1 text-caption leading-relaxed text-ink-muted">
          Every sound and its level is kept, with the length and fades, ready to play again.
        </SheetDescription>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            save(false);
          }}
          className="mt-5"
        >
          <label htmlFor="soundscape-name" className="text-label text-ink-muted">
            Name
          </label>
          <input
            id="soundscape-name"
            value={name}
            maxLength={MAX_NAME}
            onChange={(event) => setName(event.target.value)}
            placeholder="For example, Rainy afternoon"
            autoComplete="off"
            className={`${fieldClass} mt-2 h-11`}
          />

          <label htmlFor="soundscape-description" className="mt-4 block text-label text-ink-muted">
            Description <span className="text-ink-faint">(optional)</span>
          </label>
          <textarea
            id="soundscape-description"
            value={description}
            maxLength={MAX_DESCRIPTION}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="When you like to play it, or what it’s for"
            rows={2}
            className={`${fieldClass} mt-2 resize-none py-3 leading-relaxed`}
          />

          <div className="mt-4 flex items-center gap-3 rounded-2xl bg-surface p-3">
            <SoundscapeArt layers={draft.layers} className="h-12 w-12" icons={2} />
            <span className="min-w-0 flex-1 text-label leading-relaxed text-ink-muted">
              <span className="block text-caption text-ink-soft">{layersSummary(draft.layers, 3)}</span>
              {durationLabel(settings)} · {fades} · master {Math.round(draft.master * 100)}%
            </span>
          </div>

          <GradientButton type="submit" disabled={nameMissing} className="mt-6 h-12 w-full">
            {existing ? 'Save changes' : 'Save'}
          </GradientButton>
          {existing ? (
            <button
              type="button"
              onClick={() => save(true)}
              disabled={nameMissing}
              className="mt-2 w-full rounded-full py-2.5 text-caption font-medium text-ink-muted transition-colors hover:text-ink disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              Save as a new soundscape
            </button>
          ) : null}
        </form>
      </SheetContent>
    </Sheet>
  );
}

/** Gives a saved soundscape a new name. */
export function RenameSoundscapeDialog({
  soundscape,
  onOpenChange,
}: {
  soundscape: Soundscape | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { rename } = useSoundscapes();
  const [name, setName] = React.useState('');
  React.useEffect(() => {
    if (soundscape) setName(soundscape.name);
  }, [soundscape]);

  return (
    <Sheet open={soundscape !== null} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className={sheetClass}>
        <div aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-overlay/30" />
        <SheetTitle className="mt-5 text-[1.25rem] font-medium leading-tight">Rename soundscape</SheetTitle>
        <SheetDescription className="sr-only">Give this soundscape a new name.</SheetDescription>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!soundscape || !name.trim()) return;
            rename(soundscape.id, name);
            onOpenChange(false);
          }}
          className="mt-5"
        >
          <label htmlFor="soundscape-rename" className="sr-only">
            Name
          </label>
          <input
            id="soundscape-rename"
            value={name}
            maxLength={MAX_NAME}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            className={`${fieldClass} h-11`}
          />
          <GradientButton type="submit" disabled={!name.trim()} className="mt-5 h-12 w-full">
            Rename
          </GradientButton>
        </form>
      </SheetContent>
    </Sheet>
  );
}
