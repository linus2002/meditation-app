'use client';

import { ChipGroup } from '@/components/shared/chip';

interface OptionRowProps<T> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Lets a long list scroll sideways rather than wrap. */
  scroll?: boolean;
  className?: string;
}

/**
 * A labelled row of chips, used for the timer's length, bells and ambience.
 * Rendered as a radiogroup with arrow-key support.
 */
export function OptionRow<T extends string | number | null>({
  label,
  options,
  value,
  onChange,
  scroll = false,
  className,
}: OptionRowProps<T>) {
  const groupId = `option-${label.toLowerCase().replace(/\s+/g, '-')}`;

  return (
    <div className={className}>
      <p id={groupId} className="text-label leading-none text-ink-muted">
        {label}
      </p>
      <ChipGroup
        labelledBy={groupId}
        options={options}
        value={value}
        onChange={onChange}
        scroll={scroll}
        className="mt-2.5"
      />
    </div>
  );
}
