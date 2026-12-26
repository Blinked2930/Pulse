import { useEffect, useRef, type RefObject } from 'react';

/**
 * Shared behaviour for anything stacked above the page. Marks the element with
 * `data-layer`, closes the topmost one on Escape, and moves focus into it, which
 * also puts the on-screen keyboard away if a field behind it was being edited.
 */
export function useLayer(ref: RefObject<HTMLElement | null>, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const layer = ref.current;
    if (!layer) return;

    const previous = document.activeElement;
    if (!layer.contains(previous)) layer.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const layers = document.querySelectorAll('[data-layer]');
      if (layers[layers.length - 1] !== layer) return;
      event.preventDefault();
      onCloseRef.current();
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      // Not back to a text field: that would reopen the keyboard.
      if (previous instanceof HTMLButtonElement) previous.focus({ preventScroll: true });
    };
  }, [ref]);
}
