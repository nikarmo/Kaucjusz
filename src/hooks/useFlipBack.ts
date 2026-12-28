import { useEffect, useRef } from 'react';
import { createFlipDetector } from '../utils/flipDetector';
import { motionAccess, onIOS } from '../utils/flipSetting';

const GRAVITY = 9.81;
const RADIANS = Math.PI / 180;

/** Reports where the screen faces, from 1 (ceiling) to -1 (floor). */
function watchScreen(report: (screenUp: number) => void): () => void {
  if (onIOS()) {
    // Gravity has the opposite sign on iOS, but the angles mean the same everywhere
    const onTurn = ({ beta, gamma }: DeviceOrientationEvent) => {
      if (beta !== null && gamma !== null) report(Math.cos(beta * RADIANS) * Math.cos(gamma * RADIANS));
    };
    window.addEventListener('deviceorientation', onTurn);
    return () => window.removeEventListener('deviceorientation', onTurn);
  }
  // Unlike the angles, gravity is known also to phones without a gyroscope
  const onMotion = (e: DeviceMotionEvent) => {
    const z = e.accelerationIncludingGravity?.z;
    if (typeof z === 'number') report(z / GRAVITY);
  };
  window.addEventListener('devicemotion', onMotion);
  return () => window.removeEventListener('devicemotion', onMotion);
}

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
