import { describe, expect, it } from 'vitest';
import { QUIET_MODULES, fitModuleWidth, resolveLinearBarcode } from './barcodeModules';

describe('resolveLinearBarcode', () => {
  it('uses EAN only for codes with a valid check digit', () => {
    expect(resolveLinearBarcode('2910418006502')).toEqual({ format: 'EAN13', modules: 95 });
    expect(resolveLinearBarcode('2910418006503')?.format).toBe('CODE128');
  });

  it('knows the real width of a Biedronka code', () => {
    // start + 14 digit pairs + checksum (11 modules each) + stop (13)
    expect(resolveLinearBarcode('9812345678901234567890123452')).toEqual({
      format: 'CODE128',
      modules: 16 * 11 + 13,
    });
  });
});

describe('fitModuleWidth', () => {
  it.each([
    [360, 3],
    [412, 2.625],
    [334, 2],
  ])('fills %ipx at ratio %f with whole device pixels', (available, ratio) => {
    const width = fitModuleWidth(189, available, ratio);
    const total = width * (189 + 2 * QUIET_MODULES);
    expect(width * ratio).toBeCloseTo(Math.round(width * ratio));
    expect(total).toBeLessThanOrEqual(available);
    expect((width + 1 / ratio) * (189 + 2 * QUIET_MODULES)).toBeGreaterThan(available);
  });
});
