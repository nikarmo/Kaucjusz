import { useCallback, useEffect, useRef, useState } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { APP_VERSION_INFO, IS_PLAY_BUILD } from '../lib/appVersion';
import { AppUpdate, checkForUpdate, type AppUpdateInfo } from '../utils/appUpdate';

/** Opening the app can report itself several times at once */
const MIN_GAP_MS = 60 * 1000;
const DISMISSED_KEY = 'kaucjusz_update_dismissed_v1';

function readDismissed(): string | null {
  try {
    return localStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
}

/** Android app only: finds a newer APK on the Kaucjusz page and installs it on request. */
export function useAppUpdate() {
  const supported = Capacitor.isNativePlatform() && !IS_PLAY_BUILD;
  const [update, setUpdate] = useState<AppUpdateInfo | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [dismissedVersion, setDismissedVersion] = useState(readDismissed);
  const lastCheck = useRef(-Infinity);
  const installing = useRef(false);
  const known = useRef<AppUpdateInfo | null>(null);

  const check = useCallback(async () => {
    lastCheck.current = Date.now();
    if (!known.current) setStatus('Sprawdzam…');
    try {
      const found = await checkForUpdate(APP_VERSION_INFO.buildNumber);
      if (installing.current) return;
      known.current = found;
      setUpdate(found);
      setStatus(found ? '' : 'Masz najnowszą wersję.');
    } catch {
      lastCheck.current = -Infinity;
      // An update found earlier can still be installed
      if (!known.current) setStatus('Nie udało się sprawdzić. Sprawdź połączenie z internetem.');
    }
  }, []);

  useEffect(() => {
    if (!supported) return;
    // On every opening, also when Android kept the app in the background
    const checkOnOpen = () => {
      if (installing.current || document.visibilityState !== 'visible') return;
      if (Date.now() - lastCheck.current > MIN_GAP_MS) void check();
    };
    checkOnOpen();
    const resume = NativeApp.addListener('resume', checkOnOpen);
    document.addEventListener('visibilitychange', checkOnOpen);
    window.addEventListener('online', checkOnOpen);
    return () => {
      void resume.then((handle) => handle.remove());
      document.removeEventListener('visibilitychange', checkOnOpen);
      window.removeEventListener('online', checkOnOpen);
    };
  }, [supported, check]);

  const install = async () => {
    if (!update || busy) return;
    installing.current = true;
    setBusy(true);
    setStatus('Pobieranie…');
    const progress = AppUpdate.addListener('progress', ({ percent }) => setStatus(`Pobieranie… ${percent}%`));
    try {
      const { state } = await AppUpdate.install({ url: update.apkUrl });
      setStatus(
        {
          installing: 'Potwierdź instalację w okienku Androida.',
          'needs-permission': 'Zezwól Kaucjuszowi na instalowanie aplikacji i wróć tutaj.',
          'not-newer': 'Masz już tę wersję.',
        }[state]
      );
    } catch {
      setStatus('Nie udało się pobrać aktualizacji. Spróbuj ponownie.');
    } finally {
      installing.current = false;
      setBusy(false);
      void progress.then((handle) => handle.remove());
    }
  };

  const dismiss = () => {
    if (!update) return;
    setDismissedVersion(update.version);
    try {
      localStorage.setItem(DISMISSED_KEY, update.version);
    } catch {
      // Then the notice simply returns next time
    }
  };

  return {
    supported,
    update,
    status,
    busy,
    /** "Później" hides the notice for this version; it stays available in the "Aplikacja" tab. */
    showNotice: update !== null && update.version !== dismissedVersion,
    check,
    install,
    dismiss,
  };
}

export type AppUpdateState = ReturnType<typeof useAppUpdate>;
