import { createFlipDetector } from './flipDetector';
import { watchScreen } from './screenDirection';

const STEP_MS = 200;

type Reading = [time: number, ...values: (number | null | undefined)[]];

export interface SensorRecording {
  duration: number;
  /** x, y and z including gravity */
  motion: Reading[];
  /** beta and gamma */
  angles: Reading[];
  notes: string[];
}

function describe(title: string, names: string[], readings: Reading[], duration: number): string[] {
  if (readings.length === 0) return [`${title}: brak odczytów`];
  const times = readings.map(([time]) => time);
  const longestGap = Math.max(...times.map((time, i) => time - (times[i - 1] ?? 0)), duration - times[times.length - 1]);
  const lines = names.map((name, column) => {
    const values: string[] = [];
    let next = 0;
    for (let time = 0; time < duration; time += STEP_MS) {
      while (next < readings.length && readings[next][0] < time) next++;
      const reading = readings[next];
      const value = reading && reading[0] < time + STEP_MS ? reading[column + 1] : undefined;
      values.push(reading && reading[0] < time + STEP_MS ? (typeof value === 'number' ? value.toFixed(1) : 'null') : '-');
    }
    return `${name}: ${values.join(' ')}`;
  });
  return [`${title}: ${readings.length} odczytów, najdłuższa przerwa ${Math.round(longestGap)} ms`, ...lines];
}

/** Text to be pasted in a bug report: one value for each 200 ms. */
export function formatSensorReport(recording: SensorRecording, device: string): string {
  return [
    `Kaucjusz, czujnik: ${device}`,
    ...describe('Ruch', ['x', 'y', 'z'], recording.motion, recording.duration),
    ...describe('Kąty', ['beta', 'gamma'], recording.angles, recording.duration),
    `Zdarzenia: ${recording.notes.join(', ') || 'brak'}`,
  ].join('\n');
}

/** Records raw readings together with what the flip detector makes of them. */
export function recordSensors(): { stop: () => SensorRecording } {
  const start = performance.now();
  const elapsed = () => performance.now() - start;
  const recording: SensorRecording = { duration: 0, motion: [], angles: [], notes: [] };
  const note = (text: string) => recording.notes.push(`${text} ${Math.round(elapsed())} ms`);

  const onMotion = ({ accelerationIncludingGravity: a }: DeviceMotionEvent) =>
    recording.motion.push([elapsed(), a?.x, a?.y, a?.z]);
  const onTurn = ({ beta, gamma }: DeviceOrientationEvent) => recording.angles.push([elapsed(), beta, gamma]);
  const onVisibility = () => note(document.visibilityState === 'visible' ? 'ekran widoczny' : 'ekran ukryty');

  const detector = createFlipDetector();
  let wasDown = false;
  const stopWatching = watchScreen((screenUp) => {
    if (detector.update(screenUp, performance.now())) note('wykryto podniesienie');
    if (detector.isDown() && !wasDown) note('wykryto położenie');
    wasDown = detector.isDown();
  });
  window.addEventListener('devicemotion', onMotion);
  window.addEventListener('deviceorientation', onTurn);
  document.addEventListener('visibilitychange', onVisibility);

  return {
    stop: () => {
      stopWatching();
      window.removeEventListener('devicemotion', onMotion);
      window.removeEventListener('deviceorientation', onTurn);
      document.removeEventListener('visibilitychange', onVisibility);
      recording.duration = elapsed();
      return recording;
    },
  };
}
