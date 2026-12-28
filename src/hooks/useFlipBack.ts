import { useEffect, useRef } from 'react';
import { createFlipDetector } from '../utils/flipDetector';
import { motionAccess } from '../utils/flipSetting';
import { watchScreen } from '../utils/screenDirection';

/** Runs `onFlipBack` after the phone was laid screen down and picked up again. */
export function useFlipBack(enabled: boolean, onFlipBack: () => void) {
  const callback = useRef(onFlipBack);
  callback.current = onFlipBack;
  const detector = useRef(createFlipDetector());

  useEffect(() => {
    if (!enabled) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void motionAccess().then((granted) => {
      if (!granted || cancelled) return;
      stop = watchScreen((screenUp) => {
        if (detector.current.update(screenUp, performance.now())) callback.current();
      });
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [enabled]);

  return { isScreenDown: () => detector.current.isDown() };
}
