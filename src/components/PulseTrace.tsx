import React, { useState } from 'react';
import type { DaySpend } from '../utils/budget';
import { cn } from '../utils/cn';

const HEIGHT = 100;
const BASELINE = 84;
const PEAK = 6;

/** One heartbeat per day: flat when nothing was spent, taller the more was spent. */
function buildPath(days: DaySpend[], slot: number, max: number): string {
  let d = `M0 ${BASELINE}`;
  days.forEach((day, i) => {
    if (day.spentALL <= 0) return;
    const mid = (i + 0.5) * slot;
    const strength = day.spentALL / max;
    const top = BASELINE - strength * (BASELINE - PEAK);
    const dip = BASELINE + 3 + strength * 9;
    d += ` L${mid - slot * 0.46} ${BASELINE} L${mid - slot * 0.26} ${BASELINE + strength * 5} L${mid} ${top}`;
    d += ` L${mid + slot * 0.24} ${dip} L${mid + slot * 0.44} ${BASELINE}`;
  });
  // The line stops at today's peak or baseline; the rest of the cycle hasn't happened yet.
  return `${d} L${days.length * slot} ${BASELINE}`;
}

const dayLabel = (date: Date) =>
  date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

interface PulseTraceProps {
  days: DaySpend[];
  totalDays: number;
  dailyAllowance: number;
  format: (amountALL: number) => string;
  /** Small version without the day picker, for the log screen. */
  compact?: boolean;
}

export const PulseTrace: React.FC<PulseTraceProps> = ({
  days,
  totalDays,
  dailyAllowance,
  format,
  compact = false,
}) => {
  const [picked, setPicked] = useState<number | null>(null);
  if (days.length === 0) return null;

  // Past payday the cycle keeps running until the next one starts.
  const slots = Math.max(totalDays, days.length);
  const slot = 100 / slots;
  const allowance = Math.max(0, dailyAllowance);
  const max = Math.max(1, allowance * 1.25, ...days.map((d) => d.spentALL));
  const yFor = (amount: number) =>
    BASELINE - (Math.min(max, Math.max(0, amount)) / max) * (BASELINE - PEAK);

  const todayIndex = days.length - 1;
  const index = Math.min(picked ?? todayIndex, todayIndex);
  const day = days[index];
  const label = index === todayIndex ? 'Today' : dayLabel(day.date);
  const elapsedPct = days.length * slot;

  return (
    <div>
      <div className={cn('relative', compact ? 'h-9' : 'h-28')}>
        <svg
          viewBox={`0 0 100 ${HEIGHT}`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <line
            x1={elapsedPct}
            x2={100}
            y1={BASELINE}
            y2={BASELINE}
            stroke="currentColor"
            strokeOpacity={0.35}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          {allowance > 0 && !compact && (
            <line
              x1={0}
              x2={100}
              y1={yFor(allowance)}
              y2={yFor(allowance)}
              stroke="currentColor"
              strokeOpacity={0.6}
              strokeWidth={1.5}
              strokeDasharray="6 4"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {index !== todayIndex && (
            <line
              x1={(index + 0.5) * slot}
              x2={(index + 0.5) * slot}
              y1={0}
              y2={HEIGHT}
              stroke="currentColor"
              strokeOpacity={0.5}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        <div className="pulse-draw absolute inset-0">
          <svg
            viewBox={`0 0 100 ${HEIGHT}`}
            preserveAspectRatio="none"
            className="h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <path
              d={buildPath(days, slot, max)}
              fill="none"
              stroke="currentColor"
              strokeWidth={compact ? 1.5 : 2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span
            className={cn('absolute -translate-x-1/2 -translate-y-1/2', compact ? 'h-1.5 w-1.5' : 'h-2.5 w-2.5')}
            style={{ left: `${(index + 0.5) * slot}%`, top: `${yFor(day.spentALL)}%` }}
            aria-hidden="true"
          >
            {index === todayIndex && (
              <span key={day.spentALL} className="pulse-ring absolute inset-0 rounded-full bg-current" />
            )}
            <span className="absolute inset-0 rounded-full bg-current" />
          </span>
        </div>

        {!compact && (
          <input
            type="range"
            min={0}
            max={todayIndex}
            step={1}
            value={index}
            onChange={(e) => setPicked(Number(e.target.value))}
            onBlur={() => setPicked(null)}
            aria-label="Spending by day"
            aria-valuetext={`${label}, ${format(day.spentALL)} spent`}
            className="pulse-scrub peer absolute inset-y-0 left-0 m-0 h-full cursor-pointer touch-pan-y appearance-none opacity-0"
            style={{ width: `${elapsedPct}%`, '--scrub-thumb': `${100 / days.length}%` } as React.CSSProperties}
          />
        )}
        {!compact && (
          <div className="pointer-events-none absolute -inset-1.5 rounded-xl peer-focus-visible:ring-2 peer-focus-visible:ring-white" />
        )}
      </div>

      {!compact && (
        <div className="mt-2 flex items-center justify-between gap-3 text-[13px]">
          <span>
            {label} <span className="font-bold">{format(day.spentALL)}</span>
          </span>
          {allowance > 0 && (
            <span className="flex items-center gap-2">
              <svg width="20" height="2" aria-hidden="true">
                <line x1="0" x2="20" y1="1" y2="1" stroke="currentColor" strokeWidth="1.5" strokeDasharray="6 4" />
              </svg>
              {format(allowance)} a day
            </span>
          )}
        </div>
      )}
    </div>
  );
};
