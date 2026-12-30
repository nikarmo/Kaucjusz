import { describe, expect, it } from 'vitest';
import {
  calculateExpiryDate,
  computeEan13CheckDigit,
  hasValidGs1Mod10CheckDigit,
  parseDepositBarcode,
} from './voucherParser';

describe('parseDepositBarcode', () => {
  it.each([
    ['Lidl GS1-128', '201000002000500000000001', 'Lidl', 0.5],
    ['Lidl without deposit', '201000102000000000000002', 'Lidl', 0.1],
    ['Lidl with both kinds', '201000302002500000000003', 'Lidl', 2.8],
    ['Lidl RVM Systems', '2001234000001000005', 'Lidl', 0.05],
    ['EAN-13 Lidl', '2910418006502', 'Lidl', 6.5],
    ['EAN-13 with unknown store', '2100001004506', undefined, 4.5],
    ['text with amount', 'KAUFLAND KWOTA=4,50', 'Kaufland', 4.5],
  ])('%s', (_name, code, store, amount) => {
    const result = parseDepositBarcode(code);
    expect(result.code).toBe(code);
    expect(result.detectedStore).toBe(store);
    expect(result.detectedAmount).toBe(amount);
  });

  it.each(['9800000000000000000000000012', '9812345678901234567890123452'])(
    'recognises a Biedronka code without guessing the amount: %s',
    (code) => {
      const result = parseDepositBarcode(code);
      expect(result.detectedStore).toBe('Biedronka');
      expect(result.detectedAmount).toBeUndefined();
    }
  );

  it('counts the items on a Lidl voucher with both kinds', () => {
    expect(parseDepositBarcode('201000302002500000000003').detectedBottles).toBe(8);
  });

  it('reads everything from an Aldi code', () => {
    expect(parseDepositBarcode('0100000001251201120000000050')).toMatchObject({
      detectedStore: 'Aldi',
      storeIsGuess: true,
      detectedAmount: 0.5,
      detectedIssuedDate: '2025-12-01',
    });
  });

  it('does not take a mistyped or unrelated code for a voucher', () => {
    for (const code of ['9800000000000000000000000011', '5901234123457']) {
      const result = parseDepositBarcode(code);
      expect(result.detectedStore).toBeUndefined();
      expect(result.detectedAmount).toBeUndefined();
    }
  });
});

describe('check digits', () => {
  it('computes and validates them', () => {
    expect(computeEan13CheckDigit('590123412345')).toBe('7');
    expect(hasValidGs1Mod10CheckDigit('5901234123457')).toBe(true);
    expect(hasValidGs1Mod10CheckDigit('5901234123458')).toBe(false);
  });
});

describe('calculateExpiryDate', () => {
  const scanned = new Date(2026, 11, 24, 12).toISOString();

  it('adds the store validity across a year boundary', () => {
    expect(calculateExpiryDate(scanned, 'Żabka')).toBe('2027-01-23');
    expect(calculateExpiryDate(scanned, 'nieznany')).toBe('2027-01-23');
  });

  it('prefers the validity printed on the receipt', () => {
    expect(calculateExpiryDate(scanned, 'Kaufland', 30)).toBe('2027-01-23');
  });

  it('returns null for stores without a limit', () => {
    expect(calculateExpiryDate(scanned, 'Dino')).toBeNull();
  });
});
