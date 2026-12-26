import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../utils/cn';
import { useLayer } from './useLayer';

/**
 * The one container for pop-ups. The card is centred in the area above the
 * keyboard and scrolls inside itself when it doesn't fit.
 */
export const Overlay: React.FC<{
  onClose: () => void;
  label: string;
  /** Extra classes for the card, e.g. width, padding, spacing. */
  className?: string;
  children: React.ReactNode;
}> = ({ onClose, label, className, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, onClose);

  return createPortal(
    <div
      ref={ref}
      data-layer
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      className="fixed inset-0 z-[200] bg-slate-900/40 backdrop-blur-sm font-sans text-slate-900 outline-none ui-fade"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="visible-area flex items-center justify-center p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className={cn(
            'w-full max-w-sm max-h-full overflow-y-auto overscroll-contain bg-white border border-slate-200 rounded-3xl p-5 shadow-xl space-y-4 ui-pop',
            className
          )}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
};
