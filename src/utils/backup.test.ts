import { describe, expect, it } from 'vitest';
import type { Voucher } from '../types/voucher';
import { afterCopy, afterImport, postpone, shouldRemind, withoutCopy, type BackupState } from './backup';
import { pluralVouchers } from './voucherParser';

const v = (id: string, patch: Partial<Voucher> = {}): Voucher => ({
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
const fresh: BackupState = { remind: true, savedIds: [] };
const five = ['a', 'b', 'c', 'd', 'e'].map((id) => v(id));

describe('reminder about a copy', () => {
  it('counts only vouchers that would be a loss', () => {
    const list = [v('ok'), v('used', { status: 'redeemed' }), v('old', { expiresAt: '2020-01-01' }), v('saved')];
    expect(withoutCopy(list, { ...fresh, savedIds: ['saved'] }).map((x) => x.id)).toEqual(['ok']);
  });

  it('reminds from five vouchers, unless turned off or postponed', () => {
    expect(shouldRemind(five.slice(1), fresh)).toBe(false);
    expect(shouldRemind(five, fresh)).toBe(true);
    expect(shouldRemind(five, { ...fresh, remind: false })).toBe(false);
    const later = postpone(fresh, 1000);
    const day = 24 * 60 * 60 * 1000;
    expect(shouldRemind(five, later, 1000 + 13 * day)).toBe(false);
    expect(shouldRemind(five, later, 1000 + 14 * day)).toBe(true);
  });

  it('starts counting anew after a copy', () => {
    const state = afterCopy(postpone(fresh), [...five, v('used', { status: 'redeemed' })]);
    expect(state.savedIds).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(state.postponedUntil).toBeUndefined();
    expect(withoutCopy([...five, v('new')], state).map((x) => x.id)).toEqual(['new']);
  });

  it('treats restored vouchers as copied', () => {
    const file = JSON.stringify({ vouchers: [...five, { code: 'without id' }] });
    expect(withoutCopy([...five, v('mine')], afterImport(fresh, file)).map((x) => x.id)).toEqual(['mine']);
    expect(afterImport(fresh, JSON.stringify([{ id: 'x' }])).savedIds).toEqual(['x']);
  });

  it('declines the word', () => {
    expect([1, 2, 4, 5, 12, 21, 22, 25, 112].map(pluralVouchers)).toEqual([
      'kupon', 'kupony', 'kupony', 'kuponów', 'kuponów', 'kuponów', 'kupony', 'kuponów', 'kuponów',
    ]);
  });
});
