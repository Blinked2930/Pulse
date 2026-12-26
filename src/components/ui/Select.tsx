import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '../../utils/cn';
import { Popover } from './Popover';

export interface SelectOption {
  value: string;
  label: string;
  /** Shown on the trigger instead of `label`, when that would be too long. */
  shortLabel?: string;
  hint?: string;
  icon?: React.ReactNode;
}

const OptionList: React.FC<{
  options: SelectOption[];
  value: string;
  onSelect: (value: string) => void;
}> = ({ options, value, onSelect }) => {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    const current =
      list?.querySelector<HTMLElement>('[aria-selected="true"]') ??
      list?.querySelector<HTMLElement>('[role="option"]');
    current?.focus();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const items = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []
    );
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: Math.min(index + 1, items.length - 1),
      ArrowUp: Math.max(index - 1, 0),
      Home: 0,
      End: items.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    items[next]?.focus();
  };

  return (
    <div
      ref={listRef}
      role="listbox"
      onKeyDown={handleKeyDown}
      className="max-h-72 overflow-y-auto overscroll-contain space-y-0.5"
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="option"
            aria-selected={selected}
            onClick={() => onSelect(opt.value)}
            className={cn(
              'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs font-semibold cursor-pointer transition-colors outline-none',
              selected
                ? 'bg-emerald-50 text-emerald-700'
                : 'text-slate-700 hover:bg-slate-50 focus-visible:bg-slate-100'
            )}
          >
            {opt.icon && <span className="shrink-0 min-w-5 flex justify-center">{opt.icon}</span>}
            <span className="flex-1 min-w-0">
              <span className="block truncate">{opt.label}</span>
              {opt.hint && (
                <span className="block text-[10px] font-normal text-slate-500 truncate">{opt.hint}</span>
              )}
            </span>
            <Check className={cn('w-3.5 h-3.5 shrink-0 text-emerald-600', !selected && 'invisible')} />
          </button>
        );
      })}
    </div>
  );
};

export const Select: React.FC<{
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  label: string;
  placeholder?: string;
  className?: string;
}> = ({ value, onChange, options, label, placeholder, className }) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selected = options.find((o) => o.value === value);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${selected?.label ?? placeholder ?? 'none'}`}
        onClick={() => setOpen(true)}
        className={cn(
          'w-full min-w-0 flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-900 text-left cursor-pointer transition-colors hover:border-slate-300 focus:outline-none focus-visible:border-emerald-500',
          open && 'border-emerald-500',
          className
        )}
      >
        {selected?.icon && <span className="shrink-0">{selected.icon}</span>}
        <span className={cn('flex-1 truncate', !selected && 'text-slate-400 font-medium')}>
          {selected ? (selected.shortLabel ?? selected.label) : placeholder}
        </span>
        <ChevronDown
          className={cn('w-4 h-4 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')}
        />
      </button>

      {open && (
        <Popover anchorRef={triggerRef} onClose={() => setOpen(false)} label={label} matchWidth>
          <OptionList
            options={options}
            value={value}
            onSelect={(next) => {
              onChange(next);
              setOpen(false);
            }}
          />
        </Popover>
      )}
    </>
  );
};
