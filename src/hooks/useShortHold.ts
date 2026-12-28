import { useRef, type MouseEvent, type PointerEvent } from 'react';

/** An ordinary tap takes about 100 ms */
const HOLD_MS = 250;
const MAX_MOVE_PX = 12;
/** Fingers holding the phone reach over its edges */
const EDGE_PX = 28;

/** The view closes on release; the click that follows must not press what appears underneath. */
function swallowNextClick() {
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener('click', swallow, true);
  window.setTimeout(() => window.removeEventListener('click', swallow, true), 300);
}

/**
 * Handlers for a press slightly longer than a tap, anywhere except on buttons. It counts only
 * on release, because until then the finger may just be holding a phone that is being turned over.
 */
export function useShortHold(onHold: (pressedAt: number) => void) {
  const press = useRef<{ x: number; y: number; at: number } | null>(null);
  const cancel = () => {
    press.current = null;
  };

  return {
    onPointerDown: (e: PointerEvent) => {
      cancel();
      if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest('button')) return;
      if (e.clientX < EDGE_PX || e.clientX > window.innerWidth - EDGE_PX) return;
      press.current = { x: e.clientX, y: e.clientY, at: performance.now() };
    },
    onPointerMove: (e: PointerEvent) => {
      const start = press.current;
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > MAX_MOVE_PX) cancel();
    },
    onPointerUp: () => {
      const start = press.current;
      cancel();
      if (!start || performance.now() - start.at < HOLD_MS) return;
      swallowNextClick();
      onHold(start.at);
    },
    onPointerCancel: cancel,
    onContextMenu: (e: MouseEvent) => e.preventDefault(),
  };
}
