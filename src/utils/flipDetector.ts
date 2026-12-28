const DOWN_MS = 400;
const UP_MS = 200;

/**
 * Recognizes a phone laid with its screen on a till scanner and then picked up again.
 * `screenUp` is 1 when the screen faces the ceiling, 0 when upright and -1 when it faces the floor.
 */
export function createFlipDetector() {
  let downSince: number | undefined;
  let upSince: number | undefined;
  let isDown = false;

  return {
    isDown: () => isDown,
    /** True once, when the screen can be seen again. */
    update(screenUp: number, now: number): boolean {
      if (screenUp < -0.6) {
        upSince = undefined;
        downSince ??= now;
        if (now - downSince >= DOWN_MS) isDown = true;
        return false;
      }
      downSince = undefined;
      if (!isDown || screenUp < 0.1) {
        upSince = undefined;
        return false;
      }
      upSince ??= now;
      if (now - upSince < UP_MS) return false;
      isDown = false;
      upSince = undefined;
      return true;
    },
  };
}
