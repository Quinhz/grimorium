import React, { useEffect, useState } from 'react';

interface NumericDraftInputProps {
  value: number;
  min?: number;
  max?: number;
  className?: string;
  inputMode?: 'numeric' | 'decimal';
  ariaLabel?: string;
  placeholder?: string;
  fallbackValue?: number;
  onCommit: (next: number) => void;
}

/**
 * Mobile-friendly numeric input: keeps a string draft while focused so users
 * can completely clear the previous number before typing a new one.
 */
export const NumericDraftInput: React.FC<NumericDraftInputProps> = ({
  value,
  min,
  max,
  className = '',
  inputMode = 'numeric',
  ariaLabel,
  placeholder,
  fallbackValue,
  onCommit,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>(String(value ?? ''));

  useEffect(() => {
    if (!focused) {
      setDraft(String(value ?? ''));
    }
  }, [value, focused]);

  const clamp = (n: number) => {
    let out = n;
    if (typeof min === 'number') out = Math.max(min, out);
    if (typeof max === 'number') out = Math.min(max, out);
    return out;
  };

  return (
    <input
      type="text"
      inputMode={inputMode}
      pattern={inputMode === 'numeric' ? '-?[0-9]*' : undefined}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={focused ? draft : String(value ?? '')}
      onFocus={(e) => {
        setFocused(true);
        setDraft(String(value ?? ''));
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^0-9.\-]/g, '');
        setDraft(raw);
        if (raw === '' || raw === '-') return;
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          onCommit(clamp(parsed));
        }
      }}
      onBlur={() => {
        setFocused(false);
        const trimmed = draft.trim();
        if (trimmed === '' || trimmed === '-') {
          const fallback = fallbackValue ?? (typeof min === 'number' ? min : 0);
          setDraft(String(fallback));
          onCommit(fallback);
          return;
        }
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed)) {
          const fallback = fallbackValue ?? (typeof min === 'number' ? min : 0);
          setDraft(String(fallback));
          onCommit(fallback);
          return;
        }
        const finalVal = clamp(parsed);
        setDraft(String(finalVal));
        onCommit(finalVal);
      }}
      className={className}
    />
  );
};
