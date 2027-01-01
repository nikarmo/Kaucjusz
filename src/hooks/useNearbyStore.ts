import { useCallback, useEffect, useRef, useState } from 'react';
import { IS_PLAY_BUILD } from '../lib/appVersion';
import {
  loadStorePoints,
  nearestStores,
  planRecheck,
  storesAround,
  USEFUL_ACCURACY_M,
  type Position,
  type StoreDistance,
} from '../utils/nearbyStore';

const KEY = 'kaucjusz_nearby_store_v1';
/** The first position is often poor, better ones follow for a while */
const WATCH_MS = 25_000;
const GOOD_ACCURACY_M = 30;
/** Coming back to the app sooner does not ask for the position again */
const FRESH_MS = 60_000;
/** After this time the phone is probably somewhere else */
const STALE_MS = 5 * 60_000;
/** With the list open: a cheap look at the position, GPS only when it is needed */
const RECHECK_MS = 60_000;
const TICK_MS = 10_000;

export type NearbyStatus =
  | { kind: 'idle' | 'searching' | 'denied' | 'unavailable' | 'failed' | 'inaccurate' }
  | { kind: 'found'; nearest: StoreDistance };

function readSetting(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

/** Compares the position with the built-in list of shops. The position is neither stored nor sent. */
export function useNearbyStore(hasVouchers: boolean, listOpen: boolean) {
  const supported = 'geolocation' in navigator && !IS_PLAY_BUILD;
  const [enabled, setEnabledState] = useState(() => supported && readSetting());
  const [stores, setStores] = useState<string[]>([]);
  const [status, setStatus] = useState<NearbyStatus>({ kind: 'idle' });
  const stopWatching = useRef<() => void>(() => {});
  const foundAt = useRef(-Infinity);
  const checkedAt = useRef(-Infinity);
  const gpsAt = useRef(-Infinity);
  const last = useRef<Position | null>(null);
  const denied = useRef(false);

  const save = (on: boolean) => {
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off');
    } catch {
      // Works until the app is closed
    }
    setEnabledState(on);
  };

  const apply = useCallback((points: Uint16Array, position: Position) => {
    const nearest = nearestStores(points, position);
    last.current = position;
    foundAt.current = Date.now();
    setStores(storesAround(nearest, position.accuracy));
    setStatus(
      position.accuracy > USEFUL_ACCURACY_M ? { kind: 'inaccurate' } : { kind: 'found', nearest: nearest[0] }
    );
  }, []);

  const locate = useCallback(() => {
    stopWatching.current();
    checkedAt.current = gpsAt.current = Date.now();
    denied.current = false;
    setStatus({ kind: 'searching' });
    let stopped = false;
    let found = false;

    const stop = () => {
      stopped = true;
      window.clearTimeout(timer);
      navigator.geolocation.clearWatch(watch);
    };
    const giveUp = (kind: 'denied' | 'unavailable' | 'failed') => {
      if (stopped) return;
      stop();
      if (found) return;
      if (Date.now() - foundAt.current > STALE_MS) setStores([]);
      setStatus({ kind });
    };
    const timer = window.setTimeout(() => giveUp('unavailable'), WATCH_MS);
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) =>
        void loadStorePoints().then(
          (points) => {
            if (stopped) return;
            found = true;
            apply(points, coords);
            if (coords.accuracy <= GOOD_ACCURACY_M) stop();
          },
          () => giveUp('failed')
        ),
      (err) => {
        // Without a permission nothing will change, other problems may still pass
        if (err.code !== err.PERMISSION_DENIED) return;
        denied.current = true;
        setStores([]);
        giveUp('denied');
      },
      { enableHighAccuracy: true, maximumAge: 0 }
    );
    stopWatching.current = stop;
  }, [apply]);

  const setEnabled = (on: boolean) => {
    save(on);
    if (on) {
      // With vouchers the effect below does it
      if (!hasVouchers) locate();
      return;
    }
    stopWatching.current();
    foundAt.current = -Infinity;
    last.current = null;
    setStores([]);
    setStatus({ kind: 'idle' });
  };

  const active = enabled && hasVouchers;
  useEffect(() => {
    if (!active) return;
    const locateIfVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - foundAt.current > FRESH_MS) locate();
      else if (document.visibilityState === 'hidden') stopWatching.current();
    };
    locateIfVisible();
    document.addEventListener('visibilitychange', locateIfVisible);
    return () => document.removeEventListener('visibilitychange', locateIfVisible);
  }, [active, locate]);

  useEffect(() => {
    if (!active || !listOpen) return;
    let ended = false;
    const decide = (rough: Position | null, askedAt: number) => {
      // The app was hidden, or a full check has begun in the meantime
      if (ended || document.visibilityState !== 'visible' || gpsAt.current > askedAt) return;
      const plan = planRecheck(last.current, rough, Date.now() - gpsAt.current);
      if (plan === 'precise') locate();
      else if (plan === 'use' && rough) {
        void loadStorePoints().then(
          (points) => !ended && apply(points, rough),
          () => {} // Tried again with the next check
        );
      } else if (rough && rough.accuracy <= USEFUL_ACCURACY_M && last.current) foundAt.current = Date.now();
    };
    const timer = window.setInterval(() => {
      const now = Date.now();
      if (denied.current || document.visibilityState !== 'visible' || now - checkedAt.current < RECHECK_MS) return;
      checkedAt.current = now;
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => decide(coords, now),
        () => decide(null, now),
        { enableHighAccuracy: false, maximumAge: TICK_MS, timeout: 15_000 }
      );
    }, TICK_MS);
    return () => {
      ended = true;
      window.clearInterval(timer);
    };
  }, [active, listOpen, locate, apply]);

  useEffect(() => () => stopWatching.current(), []);

  return { supported, enabled, setEnabled, locate, stores, status };
}

export type NearbyStoreState = ReturnType<typeof useNearbyStore>;
