/**
 * Keeps the app inside the part of the screen the on-screen keyboard leaves free.
 *
 * iOS draws the keyboard over the page without resizing it, so anything laid out
 * against the full screen ends up underneath. While the keyboard is open this
 * publishes the visible area as --vv-top / --vv-height (used by <body> and by
 * Overlay), sets data-keyboard on <html>, and scrolls the focused field into view.
 */
const MIN_KEYBOARD_PX = 120;
const FIELD_MARGIN_TOP = 32;
/** Leaves room for sticky action buttons as well as the field itself. */
const FIELD_MARGIN_BOTTOM = 88;

function isTextField(el: Element | null): el is HTMLElement {
  if (el instanceof HTMLTextAreaElement) return true;
  return (
    el instanceof HTMLInputElement &&
    !['checkbox', 'radio', 'button', 'submit', 'range', 'file', 'hidden'].includes(el.type)
  );
}

function revealFocusedField(): void {
  const field = document.activeElement;
  if (!isTextField(field)) return;

  for (let box = field.parentElement; box; box = box.parentElement) {
    if (box.scrollHeight <= box.clientHeight) continue;
    if (!/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;

    const outer = box.getBoundingClientRect();
    const inner = field.getBoundingClientRect();
    const hidden =
      inner.top < outer.top + FIELD_MARGIN_TOP || inner.bottom > outer.bottom - FIELD_MARGIN_BOTTOM;
    if (hidden) {
      // Slightly above centre, so what follows the field stays visible too.
      box.scrollTop += inner.top - outer.top - (outer.height - inner.height) * 0.4;
    }
  }
}

export function startViewportTracking(): void {
  const viewport = window.visualViewport;
  if (!viewport) return;

  const root = document.documentElement;
  const touch = window.matchMedia('(pointer: coarse)');
  let fullWidth = viewport.width;
  let fullHeight = viewport.height;

  const isKeyboardOpen = () => 'keyboard' in root.dataset;

  const update = () => {
    const zoomed = viewport.scale > 1.01;
    if (!zoomed) {
      if (viewport.width !== fullWidth) {
        fullWidth = viewport.width;
        fullHeight = viewport.height;
      }
      fullHeight = Math.max(fullHeight, viewport.height);
    }

    const open =
      touch.matches &&
      !zoomed &&
      fullHeight - viewport.height > MIN_KEYBOARD_PX &&
      // Losing focus isn't the end of it: the layout has to hold still until the
      // keyboard is gone, or a tap on a button lands where the button used to be.
      (isKeyboardOpen() || isTextField(document.activeElement));

    if (open) {
      root.dataset.keyboard = '';
      root.style.setProperty('--vv-top', `${viewport.offsetTop}px`);
      root.style.setProperty('--vv-height', `${viewport.height}px`);
    } else {
      delete root.dataset.keyboard;
      root.style.removeProperty('--vv-top');
      root.style.removeProperty('--vv-height');
    }
  };

  /** iOS can leave the page panned after the keyboard closes. */
  const resetPan = () => {
    window.scrollTo(0, 0);
    root.scrollTop = 0;
    document.body.scrollTop = 0;
  };

  viewport.addEventListener('resize', () => {
    update();
    if (isKeyboardOpen()) revealFocusedField();
    else resetPan();
  });
  viewport.addEventListener('scroll', update);

  window.addEventListener('focusin', () => {
    // Moving between fields doesn't resize the viewport.
    update();
    if (isKeyboardOpen()) revealFocusedField();
  });
  window.addEventListener('focusout', (event) => {
    if (!isTextField(event.relatedTarget as Element | null)) resetPan();
  });
}
