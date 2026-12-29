import { useCallback, useEffect, useRef, useState } from 'react';
import {
  loadStorePoints,
  nearestStores,
  storesAround,
  USEFUL_ACCURACY_M,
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

/** Compares the position with the built-in list of shops. The position is neither saved nor sent. */
export function useNearbyStore(hasVouchers: boolean) {
  const supported = 'geolocation' in navigator;
  const [enabled, setEnabledState] = useState(() => supported && readSetting());
  const [stores, setStores] = useState<string[]>([]);
  const [status, setStatus] = useState<NearbyStatus>({ kind: 'idle' });
  const stopWatching = useRef<() => void>(() => {});
  const foundAt = useRef(-Infinity);

  const save = (on: boolean) => {
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off');
    } catch {
      // Works until the app is closed
    }
    setEnabledState(on);
  };

  const locate = useCallback(() => {
    stopWatching.current();
    if (Date.now() - foundAt.current > STALE_MS) setStores([]);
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
      if (!found) setStatus({ kind });
    };
    const timer = window.setTimeout(() => giveUp('unavailable'), WATCH_MS);
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) =>
        void loadStorePoints().then(
          (points) => {
            if (stopped) return;
            const nearest = nearestStores(points, coords);
            found = true;
            foundAt.current = Date.now();
            setStores(storesAround(nearest, coords.accuracy));
            setStatus(
              coords.accuracy > USEFUL_ACCURACY_M ? { kind: 'inaccurate' } : { kind: 'found', nearest: nearest[0] }
            );
            if (coords.accuracy <= GOOD_ACCURACY_M) stop();
          },
          () => giveUp('failed')
        ),
      (err) => {
        // Without a permission nothing will change, other problems may still pass
        if (err.code !== err.PERMISSION_DENIED) return;
        setStores([]);
        giveUp('denied');
      },
      { enableHighAccuracy: true, maximumAge: 0 }
    );
    stopWatching.current = stop;
  }, []);

  const setEnabled = (on: boolean) => {
    save(on);
    if (on) {
      // With vouchers the effect below does it
      if (!hasVouchers) locate();
      return;
    }
    stopWatching.current();
    foundAt.current = -Infinity;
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

  useEffect(() => () => stopWatching.current(), []);

  return { supported, enabled, setEnabled, locate, stores, status };
}

export type NearbyStoreState = ReturnType<typeof useNearbyStore>;
