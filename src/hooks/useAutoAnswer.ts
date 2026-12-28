import { useEffect, useRef, useState } from 'react';

const SECONDS = 5;

/**
 * Counts down while `active` and then runs `onAnswer`. Starts anew while `isPaused` says so,
 * and does not wait when the phone is put away.
 */
export function useAutoAnswer(active: boolean, isPaused: () => boolean, onAnswer: () => void): number {
  const [left, setLeft] = useState(SECONDS);
  const latest = useRef({ isPaused, onAnswer });
  latest.current = { isPaused, onAnswer };

  useEffect(() => {
    if (!active) return;
    let remaining = SECONDS;
    setLeft(remaining);
    const answer = () => {
      stop();
      latest.current.onAnswer();
    };
    const timer = window.setInterval(() => {
      remaining = latest.current.isPaused() ? SECONDS : remaining - 1;
      setLeft(remaining);
      if (remaining <= 0) answer();
    }, 1000);
    const onHidden = () => {
      if (document.visibilityState === 'hidden' && !latest.current.isPaused()) answer();
    };
    document.addEventListener('visibilitychange', onHidden);
    const stop = () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHidden);
    };
    return stop;
  }, [active]);

  return left;
}
