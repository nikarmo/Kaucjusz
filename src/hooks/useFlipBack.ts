import { useEffect, useRef } from 'react';
import { createFlipDetector } from '../utils/flipDetector';
import { isIOSDevice } from '../utils/platform';

const GRAVITY = 9.81;

/**
 * Runs `onFlipBack` after the phone was laid screen down and picked up again.
 * iOS would ask for a permission every time, in the middle of paying, so it is left out.
 */
export function useFlipBack(onFlipBack: () => void) {
  const callback = useRef(onFlipBack);
  callback.current = onFlipBack;
  const detector = useRef(createFlipDetector());

  useEffect(() => {
    // Not judged by requestPermission, because Chrome has it too
    if (isIOSDevice(navigator.userAgent, navigator.maxTouchPoints)) return;
    const onMotion = (e: DeviceMotionEvent) => {
      const z = e.accelerationIncludingGravity?.z;
      if (typeof z === 'number' && detector.current.update(z / GRAVITY, performance.now())) callback.current();
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, []);

  return { isScreenDown: () => detector.current.isDown() };
}
