import { describe, expect, it } from 'vitest';
import { tracePaper } from './paperOutline';

const width = 600;
const height = 900;
const code = { x0: 220, x1: 380, y0: 300, y1: 380 };

function photo(brightness: (x: number, y: number) => number): ImageData {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) data.fill(brightness(x, y), (y * width + x) * 4, (y * width + x) * 4 + 3);
  return { width, height, data, colorSpace: 'srgb' } as ImageData;
}

const isPaper = (x: number, y: number) => x >= 180 && x < 420 && y >= 60 && y < 860;

describe('tracePaper', () => {
  it('finds the edges of a narrow receipt on a dark background, also over a shadow and a black bar', () => {
    const paper = tracePaper(
      photo((x, y) => (!isPaper(x, y) ? 60 : y > 260 && y < 295 ? 10 : y > 700 ? 175 : 220)),
      code
    );
    expect(paper).not.toBeNull();
    expect(Math.abs(paper!.from - 180)).toBeLessThanOrEqual(15);
    expect(Math.abs(paper!.to - 420)).toBeLessThanOrEqual(15);
  });

  it('does not follow a light place behind the receipt', () => {
    const paper = tracePaper(
      photo((x, y) => (isPaper(x, y) ? 220 : y < 200 && x >= 420 ? 200 : 60)),
      code
    );
    expect(Math.abs(paper!.to - 420)).toBeLessThanOrEqual(15);
  });

  it('gives nothing when the background is as light as the paper', () => {
    expect(tracePaper(photo(() => 215), code)).toBeNull();
  });
});
