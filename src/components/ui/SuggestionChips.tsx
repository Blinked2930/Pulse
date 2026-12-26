import React from 'react';

export const SuggestionChips: React.FC<{
  options: string[];
  value: string;
  onSelect: (value: string) => void;
}> = ({ options, value, onSelect }) => {
  const q = value.trim().toLowerCase();
  const filtered = options
    .filter((opt) => {
      const lower = opt.toLowerCase();
      return q ? lower.includes(q) && lower !== q : true;
    })
    .slice(0, 6);

  if (filtered.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {filtered.map((opt) => (
        <button
          key={opt}
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onSelect(opt)}
          className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer transition-colors"
        >
          {opt}
        </button>
      ))}
    </div>
  );
};
