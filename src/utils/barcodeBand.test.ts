import { describe, expect, it, vi } from 'vitest';

vi.mock('zxing-wasm/reader', () => ({ prepareZXingModule: vi.fn(), readBarcodes: vi.fn() }));
vi.mock('zxing-wasm/reader/zxing_reader.wasm?url', () => ({ default: '' }));

import { findBarcodeBand } from './barcodeDecoder';

function picture(width: number, height: number, isDark: (x: number, y: number) => boolean): ImageData {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) if (isDark(x, y)) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  return { width, height, data, colorSpace: 'srgb' } as ImageData;
}

describe('findBarcodeBand', () => {
  it('finds the rows with bars, so that only the text around them is read', () => {
    const bars = (x: number) => x > 60 && x < 440 && Math.floor(x / 4) % 2 === 0;
    const band = findBarcodeBand(picture(500, 800, (x, y) => y >= 300 && y < 420 && bars(x)));
    expect(band!.y0).toBeGreaterThanOrEqual(290);
    expect(band!.y0).toBeLessThanOrEqual(310);
    expect(band!.y1).toBeGreaterThanOrEqual(410);
    expect(band!.y1).toBeLessThanOrEqual(430);
  });

  it('finds nothing on an empty page', () => {
    expect(findBarcodeBand(picture(500, 800, () => false))).toBeNull();
  });
});
