import { isIOSDevice } from './platform';

const KEY = 'kaucjusz_flip_question_v1';
const AUTO_KEY = 'kaucjusz_flip_auto_v1';

/** In the automatic mode: a voucher with the next one already on the screen, and the last or only one */
export type AutoCase = 'next' | 'last';
export const AUTO_SECONDS = [1, 3, 5, 10];
const DEFAULT_SECONDS: Record<AutoCase, number> = { next: 1, last: 3 };
const secondsKey = (which: AutoCase) => `kaucjusz_flip_${which}_seconds_v1`;

export const onIOS = () => isIOSDevice(navigator.userAgent, navigator.maxTouchPoints);

/** On unless turned off; on iOS off until the user agrees to the motion sensor. */
export function isFlipQuestionOn(): boolean {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    // The default is used
  }
  return saved ? saved === 'on' : !onIOS();
}

export function saveFlipQuestion(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Works until the app is closed
  }
}

/** Whether a voucher is marked as used when the question is left without an answer. */
export function isAutoRedeemOn(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) === 'on';
  } catch {
    return false;
  }
}

export function saveAutoRedeem(on: boolean): void {
  try {
    localStorage.setItem(AUTO_KEY, on ? 'on' : 'off');
  } catch {
    // Stays off, which is the safe choice
  }
}

/** Seconds before the voucher is marked as used without an answer. */
export function getAutoSeconds(which: AutoCase): number {
  try {
    const saved = Number(localStorage.getItem(secondsKey(which)));
    return AUTO_SECONDS.includes(saved) ? saved : DEFAULT_SECONDS[which];
  } catch {
    return DEFAULT_SECONDS[which];
  }
}

export function saveAutoSeconds(which: AutoCase, seconds: number): void {
  try {
    localStorage.setItem(secondsKey(which), String(seconds));
  } catch {
    // The default stays
  }
}

let access: Promise<boolean> | undefined;

/**
 * iOS grants the sensor only in answer to a tap and forgets it when the app is closed,
 * so this has to be called directly in a click handler.
 */
export function requestMotionAccess(): Promise<boolean> {
  if (!onIOS()) return Promise.resolve(true);
  const ask = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission;
  access = ask
    ? ask.call(DeviceOrientationEvent).then(
        (answer) => answer === 'granted',
        () => false
      )
    : Promise.resolve(true);
  return access;
}

/** Listening on iOS makes sense only after the permission. */
export const motionAccess = (): Promise<boolean> => access ?? Promise.resolve(!onIOS());
