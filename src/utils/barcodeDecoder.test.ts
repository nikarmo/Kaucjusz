import { describe, expect, it, vi } from 'vitest';

vi.mock('zxing-wasm/reader', () => ({ prepareZXingModule: vi.fn(), readBarcodes: vi.fn() }));
vi.mock('zxing-wasm/reader/zxing_reader.wasm?url', () => ({ default: '' }));

import { uprightAngle } from './barcodeDecoder';

describe('uprightAngle', () => {
  // Bar angles are the ones measured on photos of real vouchers
  it('adds the tilt of the bars to the side the photo lies on', () => {
    expect(uprightAngle(0, [12, -79, -11])).toBe(12);
    expect(uprightAngle(90, [-78, 11, 81])).toBe(102);
    expect(uprightAngle(180, [12, -79, -14])).toBe(-168);
    expect(uprightAngle(-180, [12, -79, -14])).toBe(-168);
    expect(uprightAngle(-90, [-78, 11, 77])).toBe(-78);
  });

  it('ignores edges across the bars, such as lines of text', () => {
    expect(uprightAngle(0, [90, -79, 12])).toBe(12);
    expect(uprightAngle(90, [-1, 89])).toBe(89);
  });

  it('trusts the code alone when no bars were measured', () => {
    expect(uprightAngle(180, [])).toBe(180);
    expect(uprightAngle(-180, [])).toBe(180);
    expect(uprightAngle(0, [])).toBe(0);
  });
});
