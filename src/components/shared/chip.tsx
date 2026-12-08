'use client';

import * as React from 'react';

import { handleRovingKey } from '@/lib/roving';
import { cn } from '@/lib/utils';

/**
 * The app's one chip: a 40px-tall pill in caption type. Selected chips use the
 * deep brand blue so their small white label clears 4.5:1 (5.0:1); resting
 * chips are a faint overlay tint with muted ink.
 */
export function chipClass(selected: boolean, className?: string) {
  return cn(
    'inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-caption font-medium leading-none transition-colors duration-150',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70 disabled:opacity-50',
    selected ? 'bg-aurora-blue-strong text-white' : 'bg-overlay/[0.06] text-ink-muted hover:text-ink',
    className,
  );
}

interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected: boolean;
}

/**
 * A chip that switches something on or off on its own (a multi-select filter,
 * say). It announces its state with aria-pressed; its label stays fixed.
 */
export const Chip = React.forwardRef<HTMLButtonElement, ChipProps>(
  ({ selected, className, type = 'button', ...props }, ref) => (
    <button ref={ref} type={type} aria-pressed={selected} className={chipClass(selected, className)} {...props} />
  ),
);
Chip.displayName = 'Chip';

export interface ChipOption<T> {
  value: T;
  label: React.ReactNode;
  /** A fuller name for screen readers, when the visible label is terse. */
  ariaLabel?: string;
}

interface ChipGroupProps<T> {
  options: readonly ChipOption<T>[];
  /** The chosen value; when nothing matches, the first chip takes the Tab stop. */
  value: T | null | undefined;
  onChange: (value: T) => void;
  /** Name the group with one of these. */
  label?: string;
  labelledBy?: string;
  /** Let a long row scroll sideways rather than wrap. */
  scroll?: boolean;
  className?: string;
  chipClassName?: string;
  disabled?: boolean;
}

/**
 * A single-choice row of chips: a radiogroup with a roving tabindex, so Tab
 * lands on the chosen chip and the arrow keys (plus Home / End) move between
 * them.
 */
export function ChipGroup<T extends string | number | null>({
  options,
  value,
  onChange,
  label,
  labelledBy,
  scroll = false,
  className,
  chipClassName,
  disabled,
}: ChipGroupProps<T>) {
  const selectedIndex = options.findIndex((option) => option.value === value);
  return (
    <div
      role="radiogroup"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      className={cn('flex gap-2', scroll ? 'rail -mx-5 overflow-x-auto px-5' : 'flex-wrap', className)}
    >
      {options.map((option, index) => {
        const selected = index === selectedIndex;
        const tabbable = selectedIndex === -1 ? index === 0 : selected;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={option.ariaLabel}
            tabIndex={tabbable ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) =>
              handleRovingKey(event, index, options.length, (next) => onChange(options[next].value))
            }
            className={chipClass(selected, chipClassName)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
