import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface ThemedSelectOption {
  value: string;
  label: string;
  hint?: string;
  fontFamily?: string;
}

interface ThemedSelectProps {
  id?: string;
  ariaLabel?: string;
  value: string;
  onChange: (value: string) => void;
  options: ThemedSelectOption[];
  prefixLabel?: string;
  menuTitle?: string;
  placeholder?: string;
  disabled?: boolean;
  align?: 'left' | 'right';
  menuMinWidth?: number;
  className?: string;
  triggerClassName?: string;
  valueClassName?: string;
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

export function ThemedSelect({
  id,
  ariaLabel,
  value,
  onChange,
  options,
  prefixLabel,
  menuTitle,
  placeholder = 'Pilih opsi',
  disabled = false,
  align = 'left',
  menuMinWidth = 220,
  className = '',
  triggerClassName = '',
  valueClassName = '',
}: ThemedSelectProps) {
  const generatedId = useId();
  const controlId = id || `themed-select-${generatedId}`;
  const listboxId = `${controlId}-listbox`;

  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const selectedIndex = options.findIndex((opt) => opt.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null;

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 6;
    const edgePadding = 10;

    const desiredWidth = Math.min(
      Math.max(rect.width, menuMinWidth),
      vw - edgePadding * 2
    );

    let left = align === 'right' ? rect.right - desiredWidth : rect.left;
    if (left + desiredWidth > vw - edgePadding) {
      left = vw - desiredWidth - edgePadding;
    }
    if (left < edgePadding) {
      left = edgePadding;
    }

    const spaceBelow = vh - rect.bottom - gap - edgePadding;
    const spaceAbove = rect.top - gap - edgePadding;
    const openUpward = spaceBelow < 210 && spaceAbove > spaceBelow;
    const placement: 'bottom' | 'top' = openUpward ? 'top' : 'bottom';
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(150, Math.min(310, availableSpace));

    const top = openUpward
      ? Math.max(edgePadding, rect.top - gap)
      : rect.bottom + gap;

    setMenuPos({
      top,
      left,
      width: desiredWidth,
      maxHeight,
      placement,
    });
  }, [align, menuMinWidth]);

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
  }, [open, updateMenuPosition]);

  useEffect(() => {
    if (!open) return;
    setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : 0);
  }, [open, selectedIndex]);

  useEffect(() => {
    if (!open || highlightedIndex < 0) return;
    const target = optionRefs.current[highlightedIndex];
    if (target) {
      target.scrollIntoView({ block: 'nearest' });
    }
  }, [open, highlightedIndex]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      const targetNode = event.target as Node;
      const inTrigger = triggerRef.current?.contains(targetNode) ?? false;
      const inMenu = menuRef.current?.contains(targetNode) ?? false;
      if (!inTrigger && !inMenu) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleReposition = (event: Event) => {
      // Ignore scrolling inside the dropdown list itself
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) {
        return;
      }
      updateMenuPosition();
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updateMenuPosition]);

  const handleSelectOption = useCallback(
    (optionValue: string) => {
      onChange(optionValue);
      setOpen(false);
      requestAnimationFrame(() => {
        triggerRef.current?.focus();
      });
    },
    [onChange]
  );

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (!open) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }

    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault();
        setHighlightedIndex((prev) =>
          options.length === 0 ? -1 : (prev + 1) % options.length
        );
        break;
      }
      case 'ArrowUp': {
        event.preventDefault();
        setHighlightedIndex((prev) =>
          options.length === 0 ? -1 : (prev - 1 + options.length) % options.length
        );
        break;
      }
      case 'Home': {
        event.preventDefault();
        if (options.length > 0) setHighlightedIndex(0);
        break;
      }
      case 'End': {
        event.preventDefault();
        if (options.length > 0) setHighlightedIndex(options.length - 1);
        break;
      }
      case 'Enter':
      case ' ': {
        event.preventDefault();
        const chosen = options[highlightedIndex];
        if (chosen) {
          handleSelectOption(chosen.value);
        } else {
          setOpen(false);
        }
        break;
      }
      case 'Tab': {
        setOpen(false);
        break;
      }
    }
  };

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={`w-full ui-input flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          open ? '!border-[var(--accent)] shadow-[0_0_0_3px_var(--accent-soft)]' : ''
        } ${triggerClassName}`}
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          {prefixLabel && (
            <span className="text-xs sm:text-sm text-[var(--text-muted)] whitespace-nowrap shrink-0">
              {prefixLabel}
            </span>
          )}
          <span
            style={
              selectedOption?.fontFamily
                ? { fontFamily: selectedOption.fontFamily }
                : undefined
            }
            className={`truncate text-[var(--text-primary)] ${valueClassName}`}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180 text-[var(--accent)]' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel || menuTitle || prefixLabel || 'Pilihan'}
            style={{
              position: 'fixed',
              top: menuPos.placement === 'bottom' ? `${menuPos.top}px` : undefined,
              bottom:
                menuPos.placement === 'top'
                  ? `${window.innerHeight - menuPos.top}px`
                  : undefined,
              left: `${menuPos.left}px`,
              width: `${menuPos.width}px`,
              zIndex: 90,
            }}
            className="ui-dropdown rounded-2xl p-1.5 animate-fade-in"
          >
            {menuTitle && (
              <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-muted)] border-b ui-divider mb-1">
                {menuTitle}
              </div>
            )}
            <div
              style={{ maxHeight: `${menuPos.maxHeight}px` }}
              className="overflow-y-auto ui-dropdown-scroll space-y-0.5 pr-0.5"
            >
              {options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelectOption(opt.value)}
                    className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : isHighlighted
                        ? 'bg-[var(--accent-soft)]/70 text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]/60 hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div
                        style={
                          opt.fontFamily ? { fontFamily: opt.fontFamily } : undefined
                        }
                        className={`text-xs sm:text-[13px] truncate ${
                          isSelected
                            ? 'font-semibold text-[var(--text-primary)]'
                            : 'font-medium'
                        }`}
                      >
                        {opt.label}
                      </div>
                      {opt.hint && (
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {opt.hint}
                        </div>
                      )}
                    </div>
                    {isSelected && (
                      <Check
                        className="w-4 h-4 text-[var(--accent)] shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
