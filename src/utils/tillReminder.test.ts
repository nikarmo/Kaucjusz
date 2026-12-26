import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Voucher } from '../types/voucher';
import { planTillReminders, readTillAddress, TILL_SHOPS, TILL_VIBRATIONS } from './tillReminder';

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
const on = { enabled: true, muted: [], vibration: 'normal' as const, onLeave: false };

describe('planTillReminders', () => {
  it('passes only vouchers the till would accept', () => {
    const plan = planTillReminders(
      [v('Lidl'), v('Lidl', { status: 'redeemed' }), v('Lidl', { expiresAt: '2020-01-01' }), v('Aldi')],
      on
    );
    expect(plan).toEqual([
      { app: 'com.lidl.eci.lidlplus', store: 'Lidl', vouchers: [{ grosze: 280, expires: '2999-01-02' }] },
      { app: 'pl.jmpolska.clos0.mojabiedronka', store: 'Biedronka', vouchers: [] },
    ]);
  });

  it('passes nothing when turned off, and skips muted stores', () => {
    expect(planTillReminders([v('Lidl')], { ...on, enabled: false })).toEqual([]);
    expect(planTillReminders([v('Lidl')], { ...on, muted: ['Lidl'] }).map((s) => s.store)).toEqual(['Biedronka']);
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
