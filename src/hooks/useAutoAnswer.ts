import { useEffect, useRef, useState } from 'react';

const TICK_MS = 100;

/**
 * Counts down from `seconds` and then runs `onAnswer`; does nothing without them. Starts anew
 * whenever the question could not be seen: in the background or while `isPaused` says so.
 */
export function useAutoAnswer(seconds: number | undefined, onAnswer: () => void, isPaused: () => boolean): number {
  const [left, setLeft] = useState(seconds ?? 0);
  const latest = useRef({ isPaused, onAnswer });
  latest.current = { isPaused, onAnswer };

  useEffect(() => {
    if (!seconds) return;
    let seenSince = performance.now();
    const tick = () => {
      if (document.visibilityState === 'hidden' || latest.current.isPaused()) seenSince = performance.now();
      const remaining = seconds - (performance.now() - seenSince) / 1000;
      setLeft(Math.max(1, Math.ceil(remaining)));
      if (remaining > 0) return;
      stop();
      latest.current.onAnswer();
    };
    // Timers may stand still in the background, so the return starts the count as well
    const onVisibility = () => {
      seenSince = performance.now();
      tick();
    };
    const timer = window.setInterval(tick, TICK_MS);
    document.addEventListener('visibilitychange', onVisibility);
    const stop = () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    return stop;
  }, [seconds]);

  return left;
}
