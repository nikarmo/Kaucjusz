import { registerPlugin } from '@capacitor/core';
import type { Voucher } from '../types/voucher';
import { getVoucherExpiryInfo } from './voucherParser';

/** Loyalty apps opened at the till; also listed in scripts/native/res/xml/till_reminder_service.xml */
export const TILL_SHOPS = [
  { store: 'Aldi', app: 'pl.aldi.android', appName: 'Aldi' },
  { store: 'Biedronka', app: 'pl.jmpolska.clos0.mojabiedronka', appName: 'Biedronka' },
  { store: 'Carrefour', app: 'pl.carrefour.carrefourmobile', appName: 'Mój Carrefour' },
  { store: 'Kaufland', app: 'com.kaufland.Kaufland', appName: 'Kaufland' },
  { store: 'Lidl', app: 'com.lidl.eci.lidlplus', appName: 'Lidl Plus' },
  { store: 'Żabka', app: 'pl.zabka.apb2c', appName: 'Żappka' },
] as const;

export type TillStore = (typeof TILL_SHOPS)[number]['store'];

/** Values are also known to scripts/native/TillVibration.java */
export const TILL_VIBRATIONS = [
  { value: 'short', label: 'Krótka' },
  { value: 'normal', label: 'Zwykła' },
  { value: 'long', label: 'Długa' },
  { value: 'off', label: 'Wyłączona' },
] as const;

/** Longest time in seconds between leaving the shop's app and the second reminder */
export const MAX_LEAVE_DELAY = 180;

/** Whole seconds within the range; 0 for anything that is not a number. */
export function clampLeaveDelay(seconds: unknown): number {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return 0;
  return Math.min(MAX_LEAVE_DELAY, Math.max(0, Math.round(seconds)));
}

export function formatDelay(seconds: number): string {
  if (seconds === 0) return 'Od razu';
  const min = Math.floor(seconds / 60);
  const s = seconds % 60;
  return [min && `${min} min`, s && `${s} s`].filter(Boolean).join(' ');
}

export type TillVibration = (typeof TILL_VIBRATIONS)[number]['value'];

export interface TillReminderSettings {
  enabled: boolean;
  /** Stores switched off one by one */
  muted: TillStore[];
  vibration: TillVibration;
  /** Second reminder after leaving the shop's app */
  onLeave: boolean;
  /** Seconds */
  leaveDelay: number;
}

interface ShopReminder {
  app: string;
  store: string;
  vouchers: { grosze: number; expires: string }[];
}

interface TillReminderPlugin {
  sync(options: {
    shops: ShopReminder[];
    vibration: TillVibration;
    onLeave: boolean;
    leaveDelay: number;
  }): Promise<void>;
  previewVibration(options: { vibration: TillVibration }): Promise<void>;
  status(options: { apps: string[] }): Promise<{ allowed: boolean; installed: string[]; samsung: boolean }>;
  openAccessibilitySettings(): Promise<void>;
  openAppInfo(): Promise<void>;
}

export const TillReminder = registerPlugin<TillReminderPlugin>('TillReminder');

/** Switches the given stores and leaves the others, also those whose apps are not installed, as they were. */
export function setMuted(muted: TillStore[], stores: TillStore[], on: boolean): TillStore[] {
  const others = muted.filter((s) => !stores.includes(s));
  return on ? others : [...others, ...stores];
}

/** Vouchers of the store that the till would still accept. */
export function usableVouchers(vouchers: Voucher[], store: string): Voucher[] {
  return vouchers.filter(
    (v) => v.status === 'active' && v.store === store && getVoucherExpiryInfo(v).state !== 'expired'
  );
}

/** What the Android service needs to know; empty when turned off. */
export function planTillReminders(vouchers: Voucher[], settings: TillReminderSettings): ShopReminder[] {
  if (!settings.enabled) return [];
  return TILL_SHOPS.filter(({ store }) => !settings.muted.includes(store)).map(({ app, store }) => ({
    app,
    store,
    vouchers: usableVouchers(vouchers, store).map((v) => ({
      grosze: Math.round(v.amount * 100),
      expires: getVoucherExpiryInfo(v).dateIso ?? '',
    })),
  }));
}

/** Store from the address opened by a tap on the reminder. */
export function readTillAddress(text: string): string | undefined {
  const query = /^kaucjusz:\/\/kasa\?(.+)$/.exec(text.trim())?.[1];
  return query ? new URLSearchParams(query).get('sklep') ?? undefined : undefined;
}
