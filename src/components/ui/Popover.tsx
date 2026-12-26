import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../utils/cn';
import { useLayer } from './useLayer';

const GAP = 6;
const EDGE = 8;

/** Floating panel attached to a trigger. Opens below it, or above when there's no room. */
export const Popover: React.FC<{
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  label: string;
  matchWidth?: boolean;
  className?: string;
  children: React.ReactNode;
}> = ({ anchorRef, onClose, label, matchWidth, className, children }) => {
  const layerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<React.CSSProperties>({ visibility: 'hidden' });

  useLayoutEffect(() => {
    const place = () => {
      const anchor = anchorRef.current?.getBoundingClientRect();
      const panel = panelRef.current;
      if (!anchor || !panel) return;

      const top = (window.visualViewport?.offsetTop ?? 0) + EDGE;
      const bottom = top + (window.visualViewport?.height ?? window.innerHeight) - EDGE * 2;
      const height = panel.offsetHeight;
      const width = matchWidth ? Math.max(anchor.width, panel.offsetWidth) : panel.offsetWidth;

      const below = anchor.bottom + GAP;
      const above = anchor.top - GAP - height;
      const y = below + height <= bottom ? below : above >= top ? above : bottom - height;
      const x = Math.min(anchor.left, window.innerWidth - EDGE - width);

      setStyle({
        top: Math.max(top, y),
        left: Math.max(EDGE, x),
        minWidth: matchWidth ? anchor.width : undefined,
        maxHeight: bottom - top,
      });
    };

    place();
    // Opening can close the keyboard, which moves the trigger.
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    return () => {
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
    };
  }, [anchorRef, matchWidth]);

  useLayer(layerRef, onClose);

  return createPortal(
    <div
      ref={layerRef}
      data-layer
      tabIndex={-1}
      className="fixed inset-0 z-[200] font-sans text-slate-900 outline-none"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-label={label}
        style={style}
        className={cn(
          'absolute max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain bg-white border border-slate-200 rounded-2xl shadow-xl p-1.5 ui-pop',
          className
        )}
      >
        {children}
      </div>
    </div>,
    document.body
  );
};
