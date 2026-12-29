import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Voucher } from '../types/voucher';
import { listTillStores, listVouchers, summarizeVouchers } from './voucherList';

beforeEach(() => void vi.useFakeTimers({ now: new Date(2027, 0, 2, 12) }));
afterEach(() => void vi.useRealTimers());

const v = (id: string, patch: Partial<Voucher>): Voucher => ({
  id,
  code: id,
  format: 'CODE_128',
  store: 'Lidl',
  amount: 1,
  scannedAt: '2026-12-20T10:00:00.000Z',
  expiresAt: null,
  status: 'active',
  ...patch,
});

const vouchers = [
  v('expired', { expiresAt: '2027-01-01', amount: 10 }),
  v('unlimited', {}),
  v('later', { expiresAt: '2027-03-01', scannedAt: '2027-01-02T08:00:00.000Z' }),
  v('today', { expiresAt: '2027-01-02' }),
  v('used', { status: 'redeemed', amount: 3 }),
];
const ids = (list: Voucher[]) => list.map((x) => x.id);

describe('voucher list', () => {
  it('shows active vouchers from every month, nearest expiry first and expired last', () => {
    expect(ids(listVouchers(vouchers, 'active'))).toEqual(['today', 'later', 'unlimited', 'expired']);
  });

  it('lists redeemed only, or everything with the newest scan first', () => {
    expect(ids(listVouchers(vouchers, 'redeemed'))).toEqual(['used']);
    expect(ids(listVouchers(vouchers, 'all'))[0]).toBe('later');
    expect(listVouchers(vouchers, 'all')).toHaveLength(5);
  });

  it('leaves expired vouchers out of the amount to collect', () => {
    expect(summarizeVouchers(vouchers)).toEqual({
      count: 5,
      activeCount: 4,
      redeemedCount: 1,
      usableCount: 3,
      usableAmount: 3,
      expiredAmount: 10,
      redeemedAmount: 3,
    });
  });

  it('lists stores for the till without used and expired vouchers', () => {
    const more = [...vouchers, v('b1', { store: 'Biedronka', amount: 8 }), v('a1', { store: 'Aldi', status: 'redeemed' })];
    expect(listTillStores(more)).toEqual([
      { store: 'Biedronka', amount: 8, count: 1, firstId: 'b1' },
      { store: 'Lidl', amount: 3, count: 3, firstId: 'today' },
    ]);
    expect(listTillStores([v('old', { expiresAt: '2027-01-01' })])).toEqual([]);
  });
});
