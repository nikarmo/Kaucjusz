import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useCallback, useEffect, useState } from 'react';
import { IS_PLAY_BUILD } from '../lib/appVersion';
import type { Voucher } from '../types/voucher';
import {
  clampLeaveDelay,
  planTillReminders,
  setMuted,
  TILL_SHOPS,
  TILL_VIBRATIONS,
  TillReminder,
  type TillReminderSettings,
  type TillStore,
  type TillVibration,
} from '../utils/tillReminder';

const SETTING_KEY = 'kaucjusz_till_reminder_v1';
const OFF: TillReminderSettings = { enabled: false, muted: [], vibration: 'normal', onLeave: false, leaveDelay: 0 };

function readSettings(): TillReminderSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTING_KEY) ?? 'null');
    if (typeof saved?.enabled !== 'boolean' || !Array.isArray(saved.muted)) return OFF;
    // Missing in settings saved before the choice existed
    const vibration = TILL_VIBRATIONS.find((v) => v.value === saved.vibration)?.value ?? OFF.vibration;
    const leaveDelay = clampLeaveDelay(saved.leaveDelay);
    return { enabled: saved.enabled, muted: saved.muted, vibration, onLeave: saved.onLeave === true, leaveDelay };
  } catch {
    return OFF;
  }
}

/** Reminder shown when a shop's loyalty app is opened; Android app only, off by default. */
export function useTillReminder(vouchers: Voucher[]) {
  const supported = Capacitor.isNativePlatform() && !IS_PLAY_BUILD;
  const [settings, setSettings] = useState(readSettings);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [installed, setInstalled] = useState<string[]>([]);
  const [samsung, setSamsung] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const status = await TillReminder.status({ apps: TILL_SHOPS.map((s) => s.app) });
      setAllowed(status.allowed);
      setInstalled(status.installed);
      setSamsung(status.samsung);
    } catch {
      setAllowed(null);
    }
  }, []);

  useEffect(() => {
    if (!supported) return;
    void refresh();
    // The permission is given in the phone settings, outside the app
    const onVisible = () => document.visibilityState === 'visible' && void refresh();
    const resume = NativeApp.addListener('resume', () => void refresh());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      void resume.then((handle) => handle.remove());
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [supported, refresh]);

  useEffect(() => {
    if (!supported) return;
    const { vibration, onLeave, leaveDelay } = settings;
    void TillReminder.sync({ shops: planTillReminders(vouchers, settings), vibration, onLeave, leaveDelay }).catch(() => {});
  }, [supported, settings, vouchers]);

  const save = (next: TillReminderSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTING_KEY, JSON.stringify(next));
    } catch {
      // Applies until the app is closed
    }
  };

  const setEnabled = async (enabled: boolean) => {
    setError('');
    if (enabled) {
      const granted = await LocalNotifications.requestPermissions()
        .then(({ display }) => display === 'granted')
        .catch(() => false);
      if (!granted) {
        setError('Android blokuje powiadomienia. Włącz je dla Kaucjusza w ustawieniach telefonu.');
        return;
      }
    }
    save({ ...settings, enabled });
  };

  const setStores = (stores: TillStore[], on: boolean) =>
    save({ ...settings, muted: setMuted(settings.muted, stores, on) });

  const setVibration = (vibration: TillVibration) => {
    save({ ...settings, vibration });
    void TillReminder.previewVibration({ vibration }).catch(() => {});
  };

  const setOnLeave = (onLeave: boolean) => save({ ...settings, onLeave });
  const setLeaveDelay = (leaveDelay: number) => save({ ...settings, leaveDelay });

  return { supported, settings, allowed, installed, samsung, error, setEnabled, setStores, setVibration, setOnLeave, setLeaveDelay };
}

export type TillReminderState = ReturnType<typeof useTillReminder>;
