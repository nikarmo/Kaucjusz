import { onIOS } from './flipSetting';

const GRAVITY = 9.81;
const RADIANS = Math.PI / 180;

/** Reports where the screen faces, from 1 (ceiling) to -1 (floor). */
export function watchScreen(report: (screenUp: number) => void): () => void {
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
