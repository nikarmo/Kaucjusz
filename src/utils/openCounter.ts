const COUNTER_URL = 'https://nikarmo.goatcounter.com/count';
const KEY = 'kaucjusz_counter_v1';

export interface CounterState {
  off?: boolean;
  /** Last counted day (YYYY-MM-DD); its beginning is the last counted month */
  day?: string;
}

export function parseCounterState(raw: string | null): CounterState {
  try {
    const saved = JSON.parse(raw ?? '{}');
    return {
      off: saved?.off === true,
      day: /^\d{4}-\d{2}-\d{2}$/.test(saved?.day) ? saved.day : undefined,
    };
  } catch {
    return {};
  }
}

/** Signals due today. They say that someone opened the page, never who. */
export function dueSignals({ off, day }: CounterState, today: string): string[] {
  if (off || day === today) return [];
  const due = ['otwarcie-dzienne'];
  if (day?.slice(0, 7) !== today.slice(0, 7)) due.push('otwarcie-miesieczne');
  if (!day) due.push('pierwsze-otwarcie');
  return due;
}

const read = () => parseCounterState(localStorage.getItem(KEY));
const write = (state: CounterState) => localStorage.setItem(KEY, JSON.stringify(state));

export function isCounterOn(): boolean {
  try {
    return !read().off;
  } catch {
    return false;
  }
}

export function setCounterOn(on: boolean): void {
  try {
    write({ ...read(), off: !on });
  } catch {
    // Without storage nothing is counted at all
  }
}

let busy = false;

async function countOpening(): Promise<void> {
  if (busy || document.visibilityState !== 'visible' || !navigator.onLine) return;
  busy = true;
  try {
    const state = read();
    const now = new Date();
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((n) => String(n).padStart(2, '0'))
      .join('-');
    const due = dueSignals(state, today);
    if (due.length === 0) return;
    // Saved first: better to miss an opening than to count it twice
    write({ ...state, day: today });
    for (const name of due) {
      await fetch(`${COUNTER_URL}?${new URLSearchParams({ p: name, e: 'true' })}`, {
        mode: 'no-cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        keepalive: true,
      });
    }
  } catch {
    // Blocked or offline; the app does not depend on it
  } finally {
    busy = false;
  }
}

/** Counts openings of the published page only, not of the Android app or a developer's copy. */
export function startOpenCounter(): void {
  if (location.hostname !== 'nikarmo.github.io') return;
  const asksForPrivacy = (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
  if (asksForPrivacy || navigator.doNotTrack === '1' || navigator.webdriver) return;
  void countOpening();
  // An installed page can stay open for days
  document.addEventListener('visibilitychange', () => void countOpening());
}
