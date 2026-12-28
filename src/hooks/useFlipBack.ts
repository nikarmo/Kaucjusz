import { useEffect, useRef } from 'react';
import { createFlipDetector } from '../utils/flipDetector';
import { motionAccess } from '../utils/flipSetting';
import { watchScreen } from '../utils/screenDirection';

/** Runs `onFlipBack` after the phone was laid screen down and picked up again. */
export function useFlipBack(enabled: boolean, onFlipBack: () => void) {
  const callback = useRef(onFlipBack);
  callback.current = onFlipBack;
  const detector = useRef(createFlipDetector());
  const turnedAt = useRef(-Infinity);

  useEffect(() => {
    if (!enabled) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void motionAccess().then((granted) => {
      if (!granted || cancelled) return;
      stop = watchScreen((screenUp) => {
        if (screenUp < -0.2) turnedAt.current = performance.now();
        if (detector.current.update(screenUp, performance.now())) callback.current();
      });
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [enabled]);

  /** Whether the screen has faced the floor since the given time. */
  return {
    isScreenDown: () => detector.current.isDown(),
    wasTurnedSince: (time: number) => turnedAt.current >= time,
  };
}
