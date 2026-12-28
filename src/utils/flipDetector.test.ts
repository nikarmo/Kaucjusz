import { describe, expect, it } from 'vitest';
import { createFlipDetector } from './flipDetector';

/** Feeds [position, duration in ms] steps every 20 ms and counts recognized flips. */
function flips(...steps: [number, number][]): number {
  const detector = createFlipDetector();
  let now = 0;
  let count = 0;
  for (const [position, duration] of steps) {
    for (const end = now + duration; now < end; now += 20) if (detector.update(position, now)) count++;
  }
  return count;
}

describe('createFlipDetector', () => {
  it('recognizes each time the phone is laid on a scanner and picked up', () => {
    expect(flips([0.6, 1000], [-1, 1500], [0.6, 1000])).toBe(1);
    expect(flips([0.6, 500], [-0.9, 800], [0.5, 500], [-0.9, 800], [0.5, 500])).toBe(2);
  });

  it('recognizes both gestures recorded on a real phone', () => {
    // Gravity along z in m/s², one reading for each 200 ms
    const recorded = [
      5.5, 6.1, 7.6, 6.7, 10.5, 7.5, -19.2, -9, -10.8, -9.3, -10, -9.8, -10.2, -12.6, 4.2, 10.1, 7.9, 7.4, 7.1, 7, 7.1,
      7.1, 7.4, 7.3, 7.3, 7.1, 7, 7, 6.9, 6.8, 6.9, -12.8, -4.4, -7.2, -11.2, -10.2, -10.5, -10.9, -9.9, -9.3, -9.3,
      -11.6, -5.5, 0.6, 7, 8.3, 8.8, 7.4, 7.1, 7.4, 7.5,
    ];
    expect(flips(...recorded.map((z): [number, number] => [z / 9.81, 200]))).toBe(2);
  });

  it('waits until the screen can be seen', () => {
    expect(flips([0.6, 500], [-1, 5000])).toBe(0);
    expect(flips([0.6, 500], [-1, 1000], [-0.3, 3000])).toBe(0);
  });

  it('ignores ordinary movements', () => {
    expect(flips([0.6, 500], [0, 2000], [1, 2000], [-0.4, 1000], [0.6, 500])).toBe(0);
    expect(flips([0.6, 500], [-1, 200], [0.6, 500])).toBe(0);
    expect(flips([0.6, 500], [-1, 1000], [0.5, 100], [-1, 500])).toBe(0);
  });
});
