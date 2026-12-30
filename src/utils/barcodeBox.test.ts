import { describe, expect, it, vi } from 'vitest';

vi.mock('zxing-wasm/reader', () => ({ prepareZXingModule: vi.fn(), readBarcodes: vi.fn() }));
vi.mock('zxing-wasm/reader/zxing_reader.wasm?url', () => ({ default: '' }));

import { findBarcodeBox } from './barcodeDecoder';

function picture(width: number, height: number, isDark: (x: number, y: number) => boolean): ImageData {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) if (isDark(x, y)) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  return { width, height, data, colorSpace: 'srgb' } as ImageData;
}

describe('findBarcodeBox', () => {
  it('finds the rows with bars, so that only the text around them is read', () => {
    const bars = (x: number) => x > 60 && x < 440 && Math.floor(x / 4) % 2 === 0;
    const band = findBarcodeBox(picture(500, 800, (x, y) => y >= 300 && y < 420 && bars(x)));
    expect(band!.y0).toBeGreaterThanOrEqual(290);
    expect(band!.y0).toBeLessThanOrEqual(310);
    expect(band!.y1).toBeGreaterThanOrEqual(410);
    expect(band!.y1).toBeLessThanOrEqual(430);
  });

  it('is not misled by lines of small print and a woven background', () => {
    const box = findBarcodeBox(
      picture(500, 800, (x, y) => {
        if (y >= 300 && y < 400 && x > 180 && x < 340) return Math.floor(x / 3) % 2 === 0;
        if (x > 150 && x < 370) return y > 450 && y % 14 < 6 && (x * 7 + y * 5) % 11 < 4;
        return (Math.floor(x / 5) + Math.floor(y / 5)) % 2 === 0;
      })
    );
    expect(Math.abs(box!.x0 - 180)).toBeLessThanOrEqual(20);
    expect(Math.abs(box!.x1 - 340)).toBeLessThanOrEqual(20);
    expect(Math.abs(box!.y0 - 300)).toBeLessThanOrEqual(15);
    expect(Math.abs(box!.y1 - 400)).toBeLessThanOrEqual(15);
  });

  it('finds nothing on an empty page', () => {
    expect(findBarcodeBox(picture(500, 800, () => false))).toBeNull();
  });
});
