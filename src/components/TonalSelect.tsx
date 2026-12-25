import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface TonalSelectOption {
  value: string;
  label: string;
  hint?: string;
  disabled?: boolean;
}

export interface TonalSelectGroup {
  label: string;
  options: TonalSelectOption[];
}

export interface TonalSelectProps {
  value: string;
  onChange: (value: string) => void;
  options?: TonalSelectOption[];
  groups?: TonalSelectGroup[];
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  surface?: 'subtle' | 'surface';
  size?: 'xs' | 'sm' | 'md';
  align?: 'left' | 'right';
  className?: string;
  menuClassName?: string;
}

interface MenuCoords {
  left: number;
  top?: number;
  bottom?: number;
  width: number;
  maxHeight: number;
  openUp: boolean;
}

export const TonalSelect: React.FC<TonalSelectProps> = ({
  value,
  onChange,
  options,
  groups,
  placeholder = 'Selecionar...',
  disabled = false,
  ariaLabel,
  surface = 'subtle',
  size = 'sm',
  align = 'left',
  className = '',
  menuClassName = '',
}) => {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [coords, setCoords] = useState<MenuCoords | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const normalizedGroups: TonalSelectGroup[] = useMemo(() => {
    if (groups && groups.length > 0) {
      return groups.filter((g) => g.options.length > 0);
    }
    if (options && options.length > 0) {
      return [{ label: '', options }];
    }
    return [];
  }, [groups, options]);

  const flatOptions = useMemo(() => {
    return normalizedGroups.flatMap((g) => g.options);
  }, [normalizedGroups]);

  const selectedOption = useMemo(() => {
    return flatOptions.find((o) => o.value === value) ?? null;
  }, [flatOptions, value]);

  const isEffectivelyDisabled = disabled || flatOptions.length === 0;

  const computePosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const margin = 10;
    const gap = 6;
    const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - margin - gap);
    const spaceAbove = Math.max(0, rect.top - margin - gap);
    const openUp = spaceBelow < 185 && spaceAbove > spaceBelow;
    const availableSpace = openUp ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(120, Math.min(288, availableSpace));
    const desiredWidth = Math.min(
      window.innerWidth - margin * 2,
      Math.max(rect.width, 168)
    );
    let left = align === 'right' ? rect.right - desiredWidth : rect.left;
    if (left + desiredWidth > window.innerWidth - margin) {
      left = window.innerWidth - margin - desiredWidth;
    }
    if (left < margin) {
      left = margin;
    }

    setCoords({
      left,
      top: openUp ? undefined : rect.bottom + gap,
      bottom: openUp ? window.innerHeight - rect.top + gap : undefined,
      width: desiredWidth,
      maxHeight,
      openUp,
    });
  };

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    computePosition();
    // Set initial keyboard focus index to currently selected enabled item
    const selectedIdx = flatOptions.findIndex((o) => o.value === value && !o.disabled);
    if (selectedIdx >= 0) {
      setHighlightedIndex(selectedIdx);
    } else {
      const firstEnabled = flatOptions.findIndex((o) => !o.disabled);
      setHighlightedIndex(firstEnabled);
    }
  }, [open]);

  useEffect(() => {
    if (!open || highlightedIndex < 0) return;
    const el = optionRefs.current[highlightedIndex];
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [open, highlightedIndex]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      const trigger = triggerRef.current;
      if (!trigger) {
        setOpen(false);
        return;
      }
      const rect = trigger.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      computePosition();
    };

    const handleResize = () => {
      computePosition();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!open) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key === 'Tab') {
        setOpen(false);
        return;
      }
      const enabledIndices = flatOptions
        .map((opt, idx) => (!opt.disabled ? idx : -1))
        .filter((idx) => idx >= 0);
      if (enabledIndices.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const pos = enabledIndices.indexOf(highlightedIndex);
        const next =
          pos >= 0 && pos + 1 < enabledIndices.length
            ? enabledIndices[pos + 1]
            : enabledIndices[0];
        setHighlightedIndex(next);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const pos = enabledIndices.indexOf(highlightedIndex);
        const prev =
          pos > 0
            ? enabledIndices[pos - 1]
            : enabledIndices[enabledIndices.length - 1];
        setHighlightedIndex(prev);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setHighlightedIndex(enabledIndices[0]);
      } else if (e.key === 'End') {
        e.preventDefault();
        setHighlightedIndex(enabledIndices[enabledIndices.length - 1]);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const opt = flatOptions[highlightedIndex];
        if (opt && !opt.disabled) {
          onChange(opt.value);
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    };

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, flatOptions, highlightedIndex, onChange]);

  const sizeClass =
    size === 'xs'
      ? 'px-2.5 py-1.5 text-xs gap-1.5'
      : size === 'md'
      ? 'px-3 py-2 text-sm gap-2'
      : 'px-3 py-2 text-xs gap-2';

  const surfaceClass =
    surface === 'surface'
      ? open
        ? 'bg-[var(--bg-subtle-hover)] text-[var(--text-primary)]'
        : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
      : open
      ? 'bg-[var(--bg-subtle-hover)] text-[var(--text-primary)]'
      : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]';

  const hasCustomRadius = /\brounded-/.test(className);
  const radiusClass = hasCustomRadius ? '' : 'rounded-lg';

  let runningFlatIndex = -1;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={isEffectivelyDisabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (isEffectivelyDisabled) return;
          setOpen((prev) => !prev);
        }}
        onKeyDown={(e) => {
          if (isEffectivelyDisabled) return;
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`inline-flex items-center justify-between text-left transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${radiusClass} ${sizeClass} ${surfaceClass} ${className}`}
      >
        <span
          className={`min-w-0 flex-1 truncate ${
            selectedOption ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-150 ${
            open ? 'rotate-180 text-[var(--text-primary)]' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              top: coords.top !== undefined ? `${coords.top}px` : undefined,
              bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
              width: `${coords.width}px`,
              maxHeight: `${coords.maxHeight}px`,
            }}
            className={`yuki-dropdown-enter z-[110] overflow-y-auto rounded-xl bg-[var(--bg-surface)] p-1.5 shadow-[0_14px_38px_-8px_rgba(0,0,0,0.18),0_2px_8px_-2px_rgba(0,0,0,0.08)] ring-1 ring-[var(--divider)] dark:shadow-[0_18px_44px_-8px_rgba(0,0,0,0.65),0_0_0_1px_rgba(255,255,255,0.08)] ${menuClassName}`}
          >
            {normalizedGroups.map((group, gIdx) => (
              <div key={`${group.label || 'group'}-${gIdx}`} className={gIdx > 0 ? 'mt-1 pt-1 border-t border-[var(--divider)]' : ''}>
                {group.label && (
                  <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold text-[var(--text-muted)]">
                    {group.label}
                  </div>
                )}
                <div className="space-y-0.5">
                  {group.options.map((opt) => {
                    runningFlatIndex += 1;
                    const optionIdx = runningFlatIndex;
                    const isSelected = opt.value === value;
                    const isHighlighted = optionIdx === highlightedIndex;

                    return (
                      <button
                        key={`${opt.value}-${optionIdx}`}
                        ref={(el) => {
                          optionRefs.current[optionIdx] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onMouseEnter={() => {
                          if (!opt.disabled) setHighlightedIndex(optionIdx);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (opt.disabled) return;
                          onChange(opt.value);
                          setOpen(false);
                          triggerRef.current?.focus();
                        }}
                        className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors duration-100 disabled:cursor-not-allowed disabled:opacity-45 ${
                          isSelected
                            ? 'bg-[var(--bg-subtle)] font-medium text-[var(--text-primary)]'
                            : isHighlighted
                            ? 'bg-[var(--bg-subtle)]/75 text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/75 hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate">{opt.label}</div>
                          {opt.hint && (
                            <div className="truncate text-[10px] font-normal text-[var(--text-muted)]">
                              {opt.hint}
                            </div>
                          )}
                        </div>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[var(--text-primary)]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>,
          document.body
        )}
    </>
  );
};
