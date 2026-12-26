import React, { useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { parseLocalDate, toDateInputValue } from '../../utils/budget';
import { cn } from '../../utils/cn';
import { Popover } from './Popover';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

const formatDay = (day: string, options: Intl.DateTimeFormatOptions) =>
  parseLocalDate(day).toLocaleDateString('en-GB', options);

const Calendar: React.FC<{
  value: string;
  max?: string;
  onSelect: (day: string) => void;
}> = ({ value, max, onSelect }) => {
  const today = toDateInputValue(new Date());
  const [month, setMonth] = useState(() => {
    const d = parseLocalDate(value || today);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const leadingDays = (month.getDay() + 6) % 7;
  // Always six weeks, so the panel doesn't change height between months.
  const days = Array.from({ length: 42 }, (_, i) => new Date(year, monthIndex, i - leadingDays + 1));
  const nextDisabled = max !== undefined && toDateInputValue(new Date(year, monthIndex + 1, 1)) > max;
  const navClass =
    'w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer transition-colors disabled:opacity-30 disabled:pointer-events-none';

  return (
    <div className="w-[17.5rem] max-w-full p-1.5">
      <div className="flex items-center justify-between mb-1">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => setMonth(new Date(year, monthIndex - 1, 1))}
          className={navClass}
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-sm font-bold text-slate-900" aria-live="polite">
          {month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
        </span>
        <button
          type="button"
          aria-label="Next month"
          disabled={nextDisabled}
          onClick={() => setMonth(new Date(year, monthIndex + 1, 1))}
          className={navClass}
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-7">
        {WEEKDAYS.map((d) => (
          <span key={d} className="py-1 text-center text-[10px] font-semibold text-slate-400">
            {d}
          </span>
        ))}
        {days.map((date) => {
          const day = toDateInputValue(date);
          const selected = day === value;
          return (
            <button
              key={day}
              type="button"
              disabled={max !== undefined && day > max}
              aria-label={formatDay(day, { day: 'numeric', month: 'long', year: 'numeric' })}
              aria-pressed={selected}
              onClick={() => onSelect(day)}
              className={cn(
                'h-9 rounded-xl text-xs font-mono font-semibold cursor-pointer transition-colors disabled:opacity-30 disabled:pointer-events-none',
                selected
                  ? 'bg-emerald-600 text-white'
                  : day === today
                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : date.getMonth() === monthIndex
                      ? 'text-slate-700 hover:bg-slate-100'
                      : 'text-slate-400 hover:bg-slate-50'
              )}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>

      {(max === undefined || today <= max) && (
        <button
          type="button"
          onClick={() => onSelect(today)}
          className="w-full mt-1 py-2 rounded-xl text-xs font-bold text-emerald-700 hover:bg-emerald-50 cursor-pointer transition-colors"
        >
          Today
        </button>
      )}
    </div>
  );
};

/** Dates are YYYY-MM-DD strings, as with a native date input. */
export const DatePicker: React.FC<{
  value: string;
  onChange: (day: string) => void;
  label: string;
  max?: string;
  className?: string;
}> = ({ value, onChange, label, max, className }) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const text = value
    ? formatDay(value, { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Pick a date';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${text}`}
        onClick={() => setOpen(true)}
        className={cn(
          'w-full min-w-0 flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-mono font-semibold text-slate-900 text-left cursor-pointer transition-colors hover:border-slate-300 focus:outline-none focus-visible:border-emerald-500',
          open && 'border-emerald-500',
          className
        )}
      >
        <CalendarDays className="w-3.5 h-3.5 shrink-0 opacity-60" />
        <span className="flex-1 truncate">{text}</span>
      </button>

      {open && (
        <Popover anchorRef={triggerRef} onClose={() => setOpen(false)} label={label}>
          <Calendar
            value={value}
            max={max}
            onSelect={(day) => {
              onChange(day);
              setOpen(false);
            }}
          />
        </Popover>
      )}
    </>
  );
};
