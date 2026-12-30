interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** A line that a few wrong points do not move (Theil and Sen). */
function fitLine(points: Array<[number, number]>): (x: number) => number {
  const half = Math.floor(points.length / 2);
  const slope = median(points.slice(half).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0])));
  const offset = median(points.map(([x, y]) => y - slope * x));
  return (x) => offset + slope * x;
}

/**
 * Follows the paper from the place under the barcode outwards, as long as its brightness changes
 * only a little (folds and shadows), and stops where it drops at the edge. Returns the columns
 * the paper takes, or null when it does not differ from the background.
 */
export function tracePaper(img: ImageData, code: Box): { from: number; to: number } | null {
  const { width, height, data } = img;
  const cell = Math.max(4, Math.round(width / 120));
  const cols = Math.floor(width / cell);
  const rows = Math.floor(height / cell);

  // Bright pixels of a cell are the paper between letters
  const light = new Float32Array(cols * rows);
  const values: number[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      values.length = 0;
      for (let y = row * cell; y < (row + 1) * cell; y++) {
        for (let x = col * cell; x < (col + 1) * cell; x++) {
          const i = (y * width + x) * 4;
          values.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
        }
      }
      values.sort((a, b) => a - b);
      light[row * cols + col] = values[Math.floor(values.length * 0.75)];
    }
  }

  const start: number[] = [];
  const firstRow = Math.min(rows - 1, Math.ceil(code.y1 / cell));
  const lastRow = Math.min(rows - 1, firstRow + Math.ceil((code.y1 - code.y0) / cell / 2));
  for (let row = firstRow; row <= lastRow; row++) {
    for (let col = Math.ceil(code.x0 / cell); col < Math.floor(code.x1 / cell); col++) start.push(row * cols + col);
  }
  if (start.length === 0) return null;
  const paper = start.map((at) => light[at]).sort((a, b) => a - b)[Math.floor(start.length * 0.7)];

  const seen = new Uint8Array(cols * rows);
  const queue = start.filter((at) => light[at] > paper * 0.85);
  for (const at of queue) seen[at] = 1;
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    const col = next % cols;
    for (const at of [col > 0 ? next - 1 : -1, col < cols - 1 ? next + 1 : -1, next - cols, next + cols]) {
      if (at < 0 || at >= light.length || seen[at]) continue;
      if (light[at] < light[next] * 0.72 || light[at] < paper * 0.45) continue;
      seen[at] = 1;
      queue.push(at);
    }
  }

  const reached = Array.from({ length: rows }, (_, row) => {
    const cells = seen.subarray(row * cols, (row + 1) * cols);
    const from = cells.indexOf(1);
    return from < 0 ? null : { from, to: cells.lastIndexOf(1) + 1 };
  });
  const widths = reached.flatMap((r) => (r ? [r.to - r.from] : [])).sort((a, b) => a - b);
  const usual = widths[Math.floor(widths.length / 2)] ?? 0;
  if (usual * cell < code.x1 - code.x0 || usual > cols * 0.95) return null;

  // The edges are nearly straight. Lines through them leave out places where the background is
  // as light as the paper, and reach over black bars and deep shadows.
  const good = reached.flatMap((r, row) => {
    const share = r ? (r.to - r.from) / usual : 0;
    return r && share >= 0.8 && share <= 1.25 ? [{ ...r, row }] : [];
  });
  if (good.length < rows * 0.15) return null;
  const left = fitLine(good.map(({ row, from }) => [row, from]));
  const right = fitLine(good.map(({ row, to }) => [row, to]));
  const ends = [0, rows - 1];
  const from = Math.max(0, Math.floor(Math.min(...ends.map(left)) - 1) * cell);
  const to = Math.min(width, Math.ceil(Math.max(...ends.map(right)) + 1) * cell);
  // The barcode takes most of the width of a receipt; anything else is a mistake
  const isPaper = from <= code.x0 && to >= code.x1 && to - from <= (code.x1 - code.x0) * 2.5;
  return isPaper ? { from, to } : null;
}
