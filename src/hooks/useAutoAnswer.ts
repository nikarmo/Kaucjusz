import { useEffect, useRef, useState } from 'react';

const SECONDS = 5;

/**
 * Counts down while `active` and then runs `onAnswer`. Starts anew whenever the question
 * could not be seen: with the app in the background or while `isPaused` says so.
 */
export function useAutoAnswer(active: boolean, onAnswer: () => void, isPaused: () => boolean = () => false): number {
  const [left, setLeft] = useState(SECONDS);
  const latest = useRef({ isPaused, onAnswer });
  latest.current = { isPaused, onAnswer };

  useEffect(() => {
    if (!active) return;
    let remaining = SECONDS;
    setLeft(remaining);
    const timer = window.setInterval(() => {
      const unseen = document.visibilityState === 'hidden' || latest.current.isPaused();
      remaining = unseen ? SECONDS : remaining - 1;
      setLeft(remaining);
      if (remaining > 0) return;
      window.clearInterval(timer);
      latest.current.onAnswer();
    }, 1000);
    // Timers may stand still in the background, so the return starts the count as well
    const onVisibility = () => {
      remaining = SECONDS;
      setLeft(remaining);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active]);

  return left;
}
