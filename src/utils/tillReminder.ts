import { registerPlugin } from '@capacitor/core';
import type { Voucher } from '../types/voucher';
import { getVoucherExpiryInfo } from './voucherParser';

/** Loyalty apps opened at the till; also listed in scripts/native/res/xml/till_reminder_service.xml */
export const TILL_SHOPS = [
  { store: 'Lidl', app: 'com.lidl.eci.lidlplus', appName: 'Lidl Plus' },
  { store: 'Biedronka', app: 'pl.jmpolska.clos0.mojabiedronka', appName: 'Biedronka' },
] as const;

export type TillStore = (typeof TILL_SHOPS)[number]['store'];

/** Values are also known to scripts/native/TillVibration.java */
export const TILL_VIBRATIONS = [
  { value: 'short', label: 'Krótka' },
  { value: 'normal', label: 'Zwykła' },
  { value: 'long', label: 'Długa' },
  { value: 'off', label: 'Wyłączona' },
] as const;

export type TillVibration = (typeof TILL_VIBRATIONS)[number]['value'];

export interface TillReminderSettings {
  enabled: boolean;
  /** Stores switched off one by one */
  muted: TillStore[];
  vibration: TillVibration;
  /** Second reminder after leaving the shop's app */
  onLeave: boolean;
}

interface ShopReminder {
  app: string;
  store: string;
  vouchers: { grosze: number; expires: string }[];
}

interface TillReminderPlugin {
  sync(options: { shops: ShopReminder[]; vibration: TillVibration; onLeave: boolean }): Promise<void>;
  previewVibration(options: { vibration: TillVibration }): Promise<void>;
  status(options: { apps: string[] }): Promise<{ allowed: boolean; installed: string[] }>;
  openAccessibilitySettings(): Promise<void>;
  openAppInfo(): Promise<void>;
}

export const TillReminder = registerPlugin<TillReminderPlugin>('TillReminder');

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
