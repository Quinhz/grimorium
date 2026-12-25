import React from 'react';

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  label,
  disabled = false,
  size = 'md',
}) => {
  const isSmall = size === 'sm';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-none disabled:opacity-45 disabled:cursor-not-allowed ${
        isSmall ? 'h-5 w-9 p-0.5' : 'h-6 w-11 p-0.5'
      } ${
        checked
          ? 'bg-[var(--accent)]'
          : 'bg-[var(--text-muted)]/35 hover:bg-[var(--text-muted)]/50'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block rounded-full shadow-sm transition-transform duration-200 ease-out ${
          isSmall ? 'h-4 w-4' : 'h-5 w-5'
        } ${
          checked
            ? `${isSmall ? 'translate-x-4' : 'translate-x-5'} bg-[var(--accent-fg)]`
            : 'translate-x-0 bg-white dark:bg-zinc-200'
        }`}
      />
    </button>
  );
};
