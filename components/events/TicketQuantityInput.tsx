'use client';

import { useEffect, useState } from 'react';

type TicketQuantityInputProps = {
  value: number;
  onChange: (value: number) => void;
  className?: string;
  min?: number;
  max?: number;
};

/**
 * Ticket count field that can be cleared and retyped. A number input that snaps back to the
 * minimum on every keystroke cannot be backspaced on mobile, so the typed text is kept as a draft
 * and only a valid count is reported; an empty or invalid field falls back to the last count on blur.
 */
export default function TicketQuantityInput({ value, onChange, className, min = 1, max = 10 }: TicketQuantityInputProps) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft((current) => (Number.parseInt(current, 10) === value ? current : String(value)));
  }, [value]);

  return (
    <input
      className={className}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      aria-label="Number of tickets"
      value={draft}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, '').slice(0, String(max).length);
        const parsed = Number.parseInt(digits, 10);
        if (!digits || !Number.isFinite(parsed) || parsed < min) {
          setDraft(digits);
          return;
        }
        const next = Math.min(max, parsed);
        setDraft(String(next));
        if (next !== value) onChange(next);
      }}
      onBlur={() => {
        const parsed = Number.parseInt(draft, 10);
        if (!Number.isFinite(parsed) || parsed < min) setDraft(String(value));
      }}
    />
  );
}
