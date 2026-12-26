import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Voucher } from '../types/voucher';
import { STORE_PRESETS } from './voucherParser';
import { clampLeaveDelay, formatDelay, planTillReminders, readTillAddress, setMuted, TILL_SHOPS, TILL_VIBRATIONS } from './tillReminder';

const v = (store: string, patch: Partial<Voucher> = {}): Voucher => ({
  id: store,
  code: '1',
  format: 'CODE_128',
  store,
  amount: 2.8,
  scannedAt: '2026-12-20T10:00:00.000Z',
  expiresAt: '2999-01-02',
  status: 'active',
  ...patch,
});
const on = { enabled: true, muted: [], vibration: 'normal' as const, onLeave: false, leaveDelay: 0 };

describe('planTillReminders', () => {
  it('passes only vouchers the till would accept', () => {
    const plan = planTillReminders(
      [v('Lidl'), v('Lidl', { status: 'redeemed' }), v('Lidl', { expiresAt: '2020-01-01' }), v('Dino')],
      on
    );
    expect(plan.find((s) => s.store === 'Lidl')).toEqual({
      app: 'com.lidl.eci.lidlplus',
      store: 'Lidl',
      vouchers: [{ grosze: 280, expires: '2999-01-02' }],
    });
    expect(plan.find((s) => s.store === 'Biedronka')?.vouchers).toEqual([]);
  });

  it('passes nothing when turned off, and skips muted stores', () => {
    expect(planTillReminders([v('Lidl')], { ...on, enabled: false })).toEqual([]);
    const stores = planTillReminders([v('Lidl')], { ...on, muted: ['Lidl'] }).map((s) => s.store);
    expect(stores).toContain('Biedronka');
    expect(stores).not.toContain('Lidl');
  });
});

it('reads the store from the address of a reminder', () => {
  expect(readTillAddress('kaucjusz://kasa?sklep=Lidl')).toBe('Lidl');
  expect(readTillAddress('kaucjusz://kupon?x=1')).toBeUndefined();
  expect(readTillAddress('lista zakupów')).toBeUndefined();
});

it('lists the same apps in the Android service', () => {
  const xml = readFileSync('scripts/native/res/xml/till_reminder_service.xml', 'utf8');
  expect(/packageNames="([^"]+)"/.exec(xml)?.[1].split(',')).toEqual(TILL_SHOPS.map((s) => s.app));
});

it('offers the same vibrations as the Android service', () => {
  const java = readFileSync('scripts/native/TillVibration.java', 'utf8');
  const names = [...java.matchAll(/^ {4}([A-Z]+)\("till/gm)].map((m) => m[1].toLowerCase());
  expect(names.sort()).toEqual(TILL_VIBRATIONS.map((v) => v.value as string).sort());
});

it('uses the store names of saved vouchers', () => {
  const known = STORE_PRESETS.map((s) => s.name);
  for (const { store } of TILL_SHOPS) expect(known).toContain(store);
});

it('switches several stores at once without touching the others', () => {
  expect(setMuted(['Lidl', 'Aldi'], ['Lidl', 'Biedronka'], true)).toEqual(['Aldi']);
  expect(setMuted(['Lidl', 'Aldi'], ['Lidl', 'Biedronka'], false)).toEqual(['Aldi', 'Lidl', 'Biedronka']);
});

it('keeps the delay within range and describes it', () => {
  expect([20, 300, -5, 'x', undefined, 7.4].map(clampLeaveDelay)).toEqual([20, 180, 0, 0, 0, 7]);
  expect([0, 20, 60, 65, 180].map(formatDelay)).toEqual(['Od razu', '20 s', '1 min', '1 min 5 s', '3 min']);
});
