import {
  prepareZXingModule,
  readBarcodes,
  type ReadInputBarcodeFormat,
  type ReaderOptions,
} from 'zxing-wasm/reader';
import zxingWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { isQrFormat } from './qrMatrix';

export interface DecodedBarcode {
  text: string;
  format: string;
  /** Clockwise turn of the photo that makes the voucher upright, from -180 to 180 */
  rotationDeg?: number;
}

const ZXING_FORMATS: ReadInputBarcodeFormat[] = [
  'Code128',
  'EAN13',
  'EAN8',
  'ITF',
  'Code39',
  'UPCA',
  'UPCE',
  'QRCode',
  'DataBar',
  'DataBarExp',
];

const NATIVE_FORMATS = [
  'code_128',
  'ean_13',
  'ean_8',
  'itf',
  'code_39',
  'upc_a',
  'upc_e',
  'qr_code',
];

let wasmPrepared = false;

export function ensureZXingReady(): void {
  if (wasmPrepared) return;
  wasmPrepared = true;
  prepareZXingModule({
    overrides: {
      locateFile: (fileName: string) => {
        if (fileName.endsWith('.wasm')) return zxingWasmUrl;
        return fileName;
      },
    },
  });
}

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue: string; format: string }>>;
}

let cachedNativeDetector: NativeBarcodeDetector | null | undefined;

function getNativeBarcodeDetector(): NativeBarcodeDetector | null {
  if (cachedNativeDetector !== undefined) return cachedNativeDetector;
  try {
    const Ctor = (window as unknown as { BarcodeDetector?: new (opts?: { formats?: string[] }) => NativeBarcodeDetector })
      .BarcodeDetector;
    if (typeof Ctor === 'function') {
      cachedNativeDetector = new Ctor({ formats: NATIVE_FORMATS });
      return cachedNativeDetector;
    }
  } catch {
    // Fallback to ZXing WASM
  }
  cachedNativeDetector = null;
  return null;
}

function normalizeFormatName(raw: string): string {
  const upper = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (upper.includes('CODE128')) return 'CODE_128';
  if (upper.includes('EAN13')) return 'EAN_13';
  if (upper.includes('EAN8')) return 'EAN_8';
  if (upper.includes('CODE39')) return 'CODE_39';
  if (upper.includes('ITF')) return 'ITF';
  if (upper.includes('UPCA')) return 'UPC_A';
  if (upper.includes('UPCE')) return 'UPC_E';
  if (upper.includes('QR')) return 'QR_CODE';
  return raw.toUpperCase();
}

/**
 * Strips AIM symbology identifiers (e.g. "]C1", "]C0", "]E0", "]I0", "]Q1")
 * returned by Android BarcodeDetector / GS1-128 scanners, ASCII FNC1/GS control
 * characters, and GS1 HRI parentheses around numeric application identifiers.
 * QR payloads keep everything after the AIM prefix, so they can be redrawn unchanged.
 */
export function sanitizeBarcodeText(raw: string, format?: string): string {
  let clean = raw.trim();
  // Remove AIM Symbology Identifier prefix like ]C1, ]C0, ]E0, ]I0, ]Q1, ]d2
  clean = clean.replace(/^\][A-Za-z][0-9A-Za-z]/, '');
  if (isQrFormat(format)) return clean.trim();
  // Remove ASCII control characters (including GS 0x1D / FNC1)
  clean = clean.replace(/[\u0000-\u001F\u007F]/g, '');
  // If GS1 HRI formatted purely with digits & parentheses e.g. "(20)10(00)002000501125216299"
  if (/^[\d()]+$/.test(clean) && clean.includes('(')) {
    clean = clean.replace(/[()]/g, '');
  }
  return clean.trim();
}

interface RectBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * Automatically locates dense 1D barcode bands on thermal receipts by finding
 * regions with strong horizontal edges (vertical bars) and low vertical edges.
 */
function find1DBarcodeCandidates(img: ImageData): RectBox[] {
  const { width, height, data } = img;
  if (width < 80 || height < 40) return [];

  const stepY = Math.max(2, Math.floor(height / 220));
  const gh = Math.floor(height / stepY);
  const binW = Math.max(2, Math.floor(width / 380));
  const gw = Math.floor(width / binW);
  if (gh < 6 || gw < 16) return [];

  const grid = new Float32Array(gw * gh);

  const luma = (x: number, y: number): number => {
    const i = (y * width + x) * 4;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };

  for (let gy = 1; gy < gh - 1; gy++) {
    const y = gy * stepY;
    for (let x = 2; x < width - 2; x++) {
      const gxDiff = Math.abs(luma(x + 1, y) - luma(x - 1, y));
      const gyDiff = Math.abs(luma(x, y + stepY) - luma(x, y - stepY));
      const s = gxDiff - gyDiff * 1.4;
      if (s > 18) {
        const bx = Math.min(gw - 1, Math.floor(x / binW));
        grid[gy * gw + bx] += s;
      }
    }
  }

  const rowScore = new Float32Array(gh);
  let peakRow = 0;
  let peakVal = 0;
  for (let gy = 0; gy < gh; gy++) {
    let sum = 0;
    const rowOff = gy * gw;
    for (let gx = 0; gx < gw; gx++) sum += grid[rowOff + gx];
    rowScore[gy] = sum;
    if (sum > peakVal) {
      peakVal = sum;
      peakRow = gy;
    }
  }

  if (peakVal <= 0) return [];

  let topRow = peakRow;
  let botRow = peakRow;
  while (topRow > 0 && rowScore[topRow - 1] >= peakVal * 0.4) topRow--;
  while (botRow < gh - 1 && rowScore[botRow + 1] >= peakVal * 0.4) botRow++;

  const spanRows = Math.max(2, botRow - topRow + 1);
  const midTop = topRow + Math.floor(spanRows * 0.2);
  const midBot = Math.max(midTop + 1, botRow - Math.floor(spanRows * 0.2));

  const colScore = new Float32Array(gw);
  let rawPeak = 0;
  for (let gx = 0; gx < gw; gx++) {
    let s = 0;
    for (let gy = midTop; gy <= midBot; gy++) s += grid[gy * gw + gx];
    colScore[gx] = s;
    if (s > rawPeak) rawPeak = s;
  }

  const rad = Math.max(5, Math.floor(gw * 0.02));
  const smooth = new Float32Array(gw);
  let maxSmooth = 0;
  for (let gx = 0; gx < gw; gx++) {
    let s = 0;
    let cnt = 0;
    for (let d = -rad; d <= rad; d++) {
      const j = gx + d;
      if (j >= 0 && j < gw) {
        s += colScore[j];
        cnt++;
      }
    }
    smooth[gx] = s / cnt;
    if (smooth[gx] > maxSmooth) maxSmooth = smooth[gx];
  }

  const thresh = maxSmooth * 0.16;
  let bestX0 = 0;
  let bestX1 = gw - 1;
  let bestSpan = 0;
  let curStart = -1;
  for (let gx = 0; gx < gw; gx++) {
    if (smooth[gx] >= thresh) {
      if (curStart === -1) curStart = gx;
    } else if (curStart !== -1) {
      if (gx - curStart > bestSpan) {
        bestSpan = gx - curStart;
        bestX0 = curStart;
        bestX1 = gx;
      }
      curStart = -1;
    }
  }
  if (curStart !== -1 && gw - curStart > bestSpan) {
    bestX0 = curStart;
    bestX1 = gw - 1;
  }

  const edgeThresh = rawPeak * 0.15;
  let tightX0 = bestX0;
  let tightX1 = bestX1;
  while (tightX0 < tightX1 && colScore[tightX0] < edgeThresh) tightX0++;
  while (tightX1 > tightX0 && colScore[tightX1] < edgeThresh) tightX1--;

  const x0 = Math.max(0, (tightX0 - 1) * binW);
  const x1 = Math.min(width, (tightX1 + 2) * binW);
  const fullY0 = topRow * stepY;
  const fullY1 = (botRow + 1) * stepY;
  const bh = Math.max(12, fullY1 - fullY0);

  if (x1 - x0 < 40) return [];

  return [
    { x0, x1, y0: Math.round(fullY0 + bh * 0.2), y1: Math.round(fullY0 + bh * 0.8) },
    { x0, x1, y0: Math.round(fullY0 + bh * 0.1), y1: Math.round(fullY0 + bh * 0.5) },
    { x0, x1, y0: Math.round(fullY0 + bh * 0.45), y1: Math.round(fullY0 + bh * 0.85) },
  ];
}

/**
 * Vertically averages a 1D barcode strip to eliminate thermal-printer grain,
 * strips dark hand/background outside the white paper edge, adds clean white
 * quiet-zone margins, and upscales horizontally for sub-pixel bar precision.
 */
function buildEnhanced1DStrip(
  img: ImageData,
  box: RectBox,
  scaleX = 2.5,
  trimOutsidePaper = true
): ImageData {
  const { width, data } = img;
  const cw = Math.max(10, box.x1 - box.x0);
  const ch = Math.max(6, box.y1 - box.y0);

  const colAvg = new Float32Array(cw);
  let minV = 255;
  let maxV = 0;

  for (let x = 0; x < cw; x++) {
    let sum = 0;
    for (let y = 0; y < ch; y++) {
      const i = ((box.y0 + y) * width + (box.x0 + x)) * 4;
      sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    const v = sum / ch;
    colAvg[x] = v;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }

  let left = 0;
  let right = cw - 1;
  if (trimOutsidePaper) {
    const whiteLevel = minV + (maxV - minV) * 0.72;
    const maxEdgeScan = Math.floor(cw * 0.15);
    if (colAvg[0] < whiteLevel) {
      for (let x = 0; x < maxEdgeScan; x++) {
        if (colAvg[x] >= whiteLevel) {
          left = x;
          break;
        }
      }
    }
    if (colAvg[cw - 1] < whiteLevel) {
      for (let x = cw - 1; x >= cw - 1 - maxEdgeScan; x--) {
        if (colAvg[x] >= whiteLevel) {
          right = x;
          break;
        }
      }
    }
  }

  const subW = Math.max(10, right - left + 1);
  const padX = Math.max(70, Math.round(subW * scaleX * 0.14));
  const scaledW = Math.round(subW * scaleX);
  const nw = scaledW + padX * 2;
  const nh = 68;
  const range = Math.max(1, maxV - minV);
  const out = new Uint8ClampedArray(nw * nh * 4);
  out.fill(255);

  for (let x = 0; x < scaledW; x++) {
    const sx = left + x / scaleX;
    const ix = Math.min(cw - 2, Math.floor(sx));
    const fx = sx - ix;
    const v = colAvg[ix] * (1 - fx) + colAvg[ix + 1] * fx;
    const byte = Math.round(Math.max(0, Math.min(1, (v - minV) / range)) * 255);
    for (let y = 8; y < nh - 8; y++) {
      const di = (y * nw + (padX + x)) * 4;
      out[di] = byte;
      out[di + 1] = byte;
      out[di + 2] = byte;
    }
  }

  return new ImageData(out, nw, nh);
}

/** A photo as it lies on a canvas: turned around the middle and scaled to `width` x `height` */
interface PlacedPhoto {
  image: CanvasImageSource;
  width: number;
  height: number;
  turn: number;
  /** Pixels of the photo in one pixel of the canvas */
  detail: number;
}

/** The turn, up to 15 degrees, at which the bars added up along their length are the sharpest. */
function findLean(img: ImageData): number {
  const { width, height, data } = img;
  const sums = new Float32Array(width);
  const counts = new Uint16Array(width);
  let best = 0;
  let bestScore = 0;
  for (let lean = -15; lean <= 15; lean += 0.5) {
    const slope = Math.tan((lean * Math.PI) / 180);
    sums.fill(0);
    counts.fill(0);
    for (let y = Math.floor(height * 0.15); y < height * 0.85; y += 2) {
      const shift = Math.round((y - height / 2) * slope);
      for (let x = Math.max(0, shift); x < Math.min(width, width + shift); x++) {
        sums[x - shift] += data[(y * width + x) * 4 + 1];
        counts[x - shift]++;
      }
    }
    let score = 0;
    for (let x = Math.round(width * 0.15); x < width * 0.85; x++) {
      const step = sums[x] / (counts[x] || 1) - sums[x - 1] / (counts[x - 1] || 1);
      score += step * step;
    }
    if (score > bestScore) {
      bestScore = score;
      best = lean;
    }
  }
  return best;
}

/** The turn that straightens the bars, even when the code itself cannot be read. */
export function findBarcodeLean(canvas: HTMLCanvasElement): number | undefined {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return undefined;
  const box = findBarcodeBox(ctx.getImageData(0, 0, canvas.width, canvas.height));
  return box ? findLean(ctx.getImageData(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0)) : undefined;
}

/** Cuts the barcode out of the original photo, with all its detail and with upright bars. */
function cutOutBarcode(view: HTMLCanvasElement, box: RectBox, photo: PlacedPhoto): { image: ImageData; lean: number } | null {
  const boxWidth = box.x1 - box.x0;
  const boxHeight = box.y1 - box.y0;
  const small = view.getContext('2d', { willReadFrequently: true })?.getImageData(box.x0, box.y0, boxWidth, boxHeight);
  if (!small) return null;
  const lean = findLean(small);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(boxWidth * 1.24 * photo.detail);
  canvas.height = Math.round(boxHeight * photo.detail);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(photo.detail, photo.detail);
  ctx.rotate((lean * Math.PI) / 180);
  ctx.translate(view.width / 2 - (box.x0 + box.x1) / 2, view.height / 2 - (box.y0 + box.y1) / 2);
  ctx.rotate((photo.turn * Math.PI) / 180);
  ctx.drawImage(photo.image, -photo.width / 2, -photo.height / 2, photo.width, photo.height);
  return { image: ctx.getImageData(0, 0, canvas.width, canvas.height), lean };
}

/**
 * One row of a barcode as if seen from closer. In a photo of a whole receipt the thinnest bars
 * take about two pixels and blur into each other: averaging a few rows removes the grain,
 * comparing with the neighbourhood removes shadows, and sharpening separates the bars again.
 */
function buildSharpStrip(img: ImageData, position: number, share: number): ImageData {
  const scale = 4;
  const outHeight = 40;
  const { width } = img;
  const rows = Math.min(img.height, Math.max(3, Math.round(img.height * share)));
  const top = Math.min(img.height - rows, Math.max(0, Math.round(img.height * position - rows / 2)));

  const mean = new Float32Array(width);
  for (let y = top; y < top + rows; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      mean[x] += (0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2]) / rows;
    }
  }

  const near = Math.round(width * 0.016) + 2;
  const even = mean.map((value, x) => {
    const around = mean.subarray(Math.max(0, x - near), x + near + 1);
    const dark = Math.min(...around);
    const light = Math.max(...around);
    return light - dark < 30 ? 1 : (value - dark) / (light - dark);
  });
  const at = (values: Float32Array, x: number) => values[Math.min(width - 1, Math.max(0, x))];
  // About the width of the thinnest bar in the longest codes (28 digits)
  const reach = Math.max(1, width / 370);
  const between = (x: number) => {
    const left = Math.floor(x);
    return at(even, left) * (1 - x + left) + at(even, left + 1) * (x - left);
  };
  const sharp = even.map((value, x) => value + 2.5 * (value - (between(x - reach) + value + between(x + reach)) / 3));

  const outWidth = width * scale;
  const out = new Uint8ClampedArray(outWidth * outHeight * 4).fill(255);
  for (let x = 0; x < outWidth; x++) {
    const position = (x + 0.5) / scale - 0.5;
    const left = Math.floor(position);
    const t = position - left;
    const [a, b, c, d] = [left - 1, left, left + 1, left + 2].map((k) => at(sharp, k));
    // Cubic interpolation keeps the edges steep
    const value = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    for (let y = 0; y < outHeight; y++) out.fill(value * 255, (y * outWidth + x) * 4, (y * outWidth + x) * 4 + 3);
  }
  return new ImageData(out, outWidth, outHeight);
}

async function runZxing(imageData: ImageData, extra?: Partial<ReaderOptions>): Promise<DecodedBarcode | null> {
  ensureZXingReady();
  const results = await readBarcodes(imageData, {
    tryHarder: true,
    tryRotate: true,
    tryInvert: true,
    tryDownscale: true,
    textMode: 'Plain',
    formats: ZXING_FORMATS,
    maxNumberOfSymbols: 1,
    ...extra,
  });

  const valid = results.find((r) => r.isValid && r.text.trim().length > 0);
  if (!valid) return null;
  const cleaned = sanitizeBarcodeText(valid.text, valid.format);
  if (!cleaned) return null;
  return {
    text: cleaned,
    format: normalizeFormatName(valid.format),
    rotationDeg: -valid.orientation,
  };
}

const normalizeAngle = (deg: number) => {
  const norm = ((deg % 360) + 360) % 360;
  return norm > 180 ? norm - 360 : norm;
};

/**
 * A linear code read by ZXing says only which way up the photo is (in steps of 90°),
 * and the tilt of the bars only how much it leans. Together they give the exact turn.
 */
export function uprightAngle(turn: number, barAngles: number[]): number {
  for (const bar of barAngles) {
    const lean = ((((bar - turn) % 180) + 270) % 180) - 90;
    if (Math.abs(lean) <= 45) return normalizeAngle(turn + lean);
  }
  return normalizeAngle(turn);
}

/**
 * Decodes a barcode from an HTMLCanvasElement using:
 * 1. Native hardware BarcodeDetector (if available on Android Chrome/WebView)
 * 2. ZXing-C++ WASM direct scan
 * 3. Thermal Receipt 1D Booster (auto-locates dense 1D bars, trims dark background,
 *    adds white quiet-zone padding, averages vertical noise, and upscales)
 */
export async function decodeBarcodeFromCanvas(
  canvas: HTMLCanvasElement,
  options?: { runThermalBooster?: boolean; photo?: PlacedPhoto }
): Promise<DecodedBarcode | null> {
  // 1. Hardware BarcodeDetector (Android ML Kit / Chrome)
  const nativeDetector = getNativeBarcodeDetector();
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  let imageData: ImageData | undefined;
  const pixels = () => (imageData ??= ctx.getImageData(0, 0, canvas.width, canvas.height));
  const withAngle = (hit: DecodedBarcode): DecodedBarcode =>
    hit.rotationDeg === undefined
      ? hit
      : { ...hit, rotationDeg: uprightAngle(hit.rotationDeg, barAnglesOf(canvas)) };

  if (nativeDetector) {
    try {
      const detected = await nativeDetector.detect(canvas);
      const hit = detected.find((d) => d.rawValue && d.rawValue.trim().length > 0);
      if (hit) {
        const cleaned = sanitizeBarcodeText(hit.rawValue, hit.format);
        if (cleaned) {
          // It does not tell reliably which way up the code is
          const rotationDeg = (await runZxing(pixels()).catch(() => null))?.rotationDeg;
          return withAngle({ text: cleaned, format: normalizeFormatName(hit.format), rotationDeg });
        }
      }
    } catch {
      // Fall through to ZXing WASM
    }
  }

  // 2. Direct ZXing-C++ WASM pass
  const direct = await runZxing(pixels());
  if (direct) return withAngle(direct);

  // 3. Thermal Receipt 1D Booster (handles dense 19-digit Lidl/RVM CODE-128 barcodes)
  if (options?.runThermalBooster !== false) {
    const box = findBarcodeBox(pixels());
    const photo = options?.photo ?? { image: canvas, width: canvas.width, height: canvas.height, turn: 0, detail: 1 };
    const bars = box && cutOutBarcode(canvas, box, photo);
    if (bars) {
      for (const share of [0.12, 0.06]) {
        for (const position of [0.3, 0.5, 0.7, 0.2, 0.85]) {
          const strip = buildSharpStrip(bars.image, position, share);
          const hit = await runZxing(strip, { tryRotate: false, tryDownscale: false });
          // The strip is already straightened, so it only tells whether the photo is upside down
          if (hit) return { ...hit, rotationDeg: normalizeAngle(bars.lean + (Math.abs(hit.rotationDeg ?? 0) > 90 ? 180 : 0)) };
        }
      }
    }

    const candidates = find1DBarcodeCandidates(pixels());
    for (const box of candidates) {
      for (const trimOutsidePaper of [true, false]) {
        const strip = buildEnhanced1DStrip(pixels(), box, 2.5, trimOutsidePaper);
        const hit = await runZxing(strip, { tryRotate: false, tryDownscale: false, minLineCount: 2 });
        if (hit) return withAngle(hit);
      }
    }
  }

  return null;
}

/**
 * Estimates dominant clockwise deskew angles (in degrees, range (-90, 90]) that align
 * tilted 1D barcode bars vertically. Uses a 3x3 Sobel gradient orientation histogram
 * smoothed with a circular Gaussian kernel to eliminate discrete pixel-ratio bias.
 */
export function estimateBarcodeDeskewAngles(img: ImageData): number[] {
  const { width, height, data } = img;
  if (width < 40 || height < 40) return [];

  const hist = new Float64Array(180);
  const step = Math.max(1, Math.floor(Math.max(width, height) / 420));

  const luma = (x: number, y: number): number => {
    const i = (y * width + x) * 4;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };

  for (let y = 2; y < height - 2; y += step) {
    for (let x = 2; x < width - 2; x += step) {
      const tl = luma(x - 1, y - 1);
      const tc = luma(x, y - 1);
      const tr = luma(x + 1, y - 1);
      const ml = luma(x - 1, y);
      const mr = luma(x + 1, y);
      const bl = luma(x - 1, y + 1);
      const bc = luma(x, y + 1);
      const br = luma(x + 1, y + 1);

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.hypot(gx, gy);
      if (mag < 110) continue;

      let deg = (Math.atan2(gy, gx) * 180) / Math.PI;
      if (deg < 0) deg += 180;
      const bin = Math.round(deg) % 180;
      hist[bin] += mag;
    }
  }

  // Smooth circularly with 7-tap Gaussian-like weights
  const smooth = new Float64Array(180);
  const weights = [0.06, 0.12, 0.2, 0.24, 0.2, 0.12, 0.06];
  for (let i = 0; i < 180; i++) {
    let sum = 0;
    for (let d = -3; d <= 3; d++) {
      sum += hist[(i + d + 180) % 180] * weights[d + 3];
    }
    smooth[i] = sum;
  }

  const peaks: Array<{ deskew: number; score: number }> = [];
  for (let i = 0; i < 180; i++) {
    const cur = smooth[i];
    if (cur > 0 && cur >= smooth[(i + 179) % 180] && cur >= smooth[(i + 1) % 180]) {
      // Gradient angle in [-90, 90); clockwise deskew to bring bars vertical is -phi
      const phi = i >= 90 ? i - 180 : i;
      const deskew = -phi;
      peaks.push({ deskew, score: cur });
    }
  }

  peaks.sort((a, b) => b.score - a.score);

  const selected: number[] = [];
  for (const p of peaks) {
    if (selected.every((a) => Math.abs(a - p.deskew) >= 10)) {
      selected.push(p.deskew);
      if (selected.length >= 3) break;
    }
  }

  return selected;
}

/** Measured on a reduced photo, because grain and JPEG blocks mislead it in a large one. */
function barAnglesOf(source: HTMLCanvasElement): number[] {
  const scale = Math.min(1, 960 / Math.max(source.width, source.height));
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.round(source.width * scale));
  small.height = Math.max(1, Math.round(source.height * scale));
  const ctx = small.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, small.width, small.height);
  return estimateBarcodeDeskewAngles(ctx.getImageData(0, 0, small.width, small.height));
}

function renderRotatedCanvas(
  source: HTMLCanvasElement,
  angleDeg: number,
  minLongSide = 0
): HTMLCanvasElement {
  const sw = source.width;
  const sh = source.height;
  const longSide = Math.max(sw, sh);
  const upscale = minLongSide > 0 && longSide < minLongSide ? Math.min(2, minLongSide / longSide) : 1;
  const w = Math.max(1, Math.round(sw * upscale));
  const h = Math.max(1, Math.round(sh * upscale));

  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const rw = Math.max(1, Math.ceil(w * cos + h * sin));
  const rh = Math.max(1, Math.ceil(w * sin + h * cos));

  const out = document.createElement('canvas');
  out.width = rw;
  out.height = rh;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, rw, rh);
  ctx.translate(rw / 2, rh / 2);
  ctx.rotate(rad);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, -w / 2, -h / 2, w, h);
  return out;
}

/**
 * Fast tilted-barcode pass for live camera frames: estimates dominant bar tilt
 * via Sobel orientation histogram and attempts a single deskewed decode.
 */
export async function decodeTiltedBarcodeFromCanvas(
  canvas: HTMLCanvasElement
): Promise<DecodedBarcode | null> {
  const peaks = barAnglesOf(canvas);
  const primary = peaks.find((deg) => Math.abs(deg) >= 6 && Math.abs(deg) <= 84);
  if (primary === undefined) return null;

  const rotCanvas = renderRotatedCanvas(canvas, primary, 1500);
  const hit = await decodeBarcodeFromCanvas(rotCanvas, { runThermalBooster: true });
  if (hit) {
    return { ...hit, rotationDeg: normalizeAngle(primary + (hit.rotationDeg ?? 0)) };
  }
  return null;
}

/**
 * Decodes a barcode from an uploaded photo:
 * 1. Upscales smaller photos (e.g. 800–1200px) so dense 24–28 digit CODE-128 bars
 *    retain sub-pixel sharpness during rotation.
 * 2. Tries upright 0° first (fast path).
 * 3. Automatically estimates dominant receipt tilt via 3x3 Sobel orientation histogram
 *    and sweeps around detected peaks + coarse fallback angles so tilted Biedronka/Lidl
 *    vouchers decode reliably.
 */
export async function decodeBarcodeFromFile(file: File): Promise<DecodedBarcode | null> {
  ensureZXingReady();

  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Nie udało się wczytać zdjęcia.'));
      el.src = imgUrl;
    });

    // Upscale low/medium-res photos up to 2x (max 1800px) so dense 28-digit CODE-128 bars
    // stay crisp under rotation; downscale huge photos to 2200px for speed.
    const longSide = Math.max(img.naturalWidth, img.naturalHeight);
    const scale = longSide < 1400 ? Math.min(2, 1800 / longSide) : Math.min(1, 2200 / longSide);
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);

    const placed = (turn: number): PlacedPhoto => ({
      image: img,
      width: w,
      height: h,
      turn,
      detail: Math.max(1, 1 / scale),
    });

    // 1. Upright pass (Native + ZXing + Thermal 1D Booster)
    const upright = await decodeBarcodeFromCanvas(canvas, { runThermalBooster: true, photo: placed(0) });
    if (upright) return upright;

    // 2. Estimate dominant bar tilt angles from Sobel gradients
    const sobelPeaks = barAnglesOf(canvas);

    const rawCandidates: number[] = [];
    if (sobelPeaks.length > 0) {
      const p0 = sobelPeaks[0];
      rawCandidates.push(p0, p0 + 5, p0 - 5);
      for (let i = 1; i < sobelPeaks.length; i++) {
        rawCandidates.push(sobelPeaks[i]);
      }
    }
    rawCandidates.push(15, -15, 25, -25, 35, -35, 45, -45, 90);

    // Deduplicate candidate angles (skip ~0° already tested, keep >= 4° apart)
    const anglesToTry: number[] = [];
    for (const deg of rawCandidates) {
      const norm = deg > 90 ? deg - 180 : deg <= -90 ? deg + 180 : deg;
      if (Math.abs(norm) < 4) continue;
      if (anglesToTry.every((existing) => Math.abs(existing - norm) >= 4)) {
        anglesToTry.push(norm);
      }
    }

    for (let idx = 0; idx < anglesToTry.length; idx++) {
      const deg = anglesToTry[idx];
      const rotCanvas = renderRotatedCanvas(canvas, deg);
      const hit = await decodeBarcodeFromCanvas(rotCanvas, {
        runThermalBooster: idx < 4,
        photo: placed(deg),
      });
      if (hit) {
        return { ...hit, rotationDeg: normalizeAngle(deg + (hit.rotationDeg ?? 0)) };
      }
    }

    return null;
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

/**
 * Finds the bars of an upright 1D barcode. Bars stay vertical over many rows, which neither
 * lines of small print nor a woven background do.
 */
export function findBarcodeBox(img: ImageData): RectBox | null {
  const { width, height, data } = img;
  if (width < 80 || height < 80) return null;
  const stepY = Math.max(2, Math.floor(height / 260));
  const gh = Math.floor(height / stepY);
  const binW = Math.max(2, Math.floor(width / 300));
  const gw = Math.floor(width / binW);
  const luma = (x: number, y: number): number => {
    const i = (y * width + x) * 4;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };

  // How strong the vertical edges are, smoothed along the row to join the bars
  const edges = new Float32Array(gw * gh);
  const rx = Math.max(2, Math.round(gw * 0.015));
  const row = new Float32Array(gw);
  for (let gy = 1; gy < gh - 1; gy++) {
    const y = gy * stepY;
    row.fill(0);
    for (let x = 1; x < Math.min(width - 1, gw * binW); x++) {
      const across = Math.abs(luma(x + 1, y) - luma(x - 1, y));
      const along = Math.abs(luma(x, y + stepY) - luma(x, y - stepY));
      if (across - along * 1.4 > 18) row[Math.floor(x / binW)] += Math.min(120, across - along * 1.4);
    }
    for (let gx = 0; gx < gw; gx++) {
      let sum = 0;
      for (let k = Math.max(0, gx - rx); k <= Math.min(gw - 1, gx + rx); k++) sum += row[k];
      edges[gy * gw + gx] = sum;
    }
  }

  // Only what lasts over a few percent of the height is left
  const ry = Math.max(2, Math.round(gh * 0.012));
  const lasting = new Float32Array(gw * gh);
  let peak = 0;
  for (let gy = ry; gy < gh - ry; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let min = Infinity;
      for (let k = -ry; k <= ry; k++) min = Math.min(min, edges[(gy + k) * gw + gx]);
      lasting[gy * gw + gx] = min;
      if (min > peak) peak = min;
    }
  }
  if (peak <= 0) return null;

  // The connected area with the most of it
  const limit = peak * 0.25;
  const seen = new Uint8Array(gw * gh);
  let best: (RectBox & { sum: number }) | null = null;
  for (let start = 0; start < lasting.length; start++) {
    if (seen[start] || lasting[start] < limit) continue;
    const area = { x0: gw, x1: 0, y0: gh, y1: 0, sum: 0 };
    const stack = [start];
    seen[start] = 1;
    while (stack.length > 0) {
      const at = stack.pop()!;
      const gx = at % gw;
      const gy = Math.floor(at / gw);
      area.x0 = Math.min(area.x0, gx);
      area.x1 = Math.max(area.x1, gx);
      area.y0 = Math.min(area.y0, gy);
      area.y1 = Math.max(area.y1, gy);
      area.sum += lasting[at];
      for (const next of [gx > 0 ? at - 1 : -1, gx < gw - 1 ? at + 1 : -1, at - gw, at + gw]) {
        if (next < 0 || next >= lasting.length || seen[next] || lasting[next] < limit) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    if (!best || area.sum > best.sum) best = area;
  }
  if (!best || best.x1 - best.x0 < gw * 0.12) return null;
  return {
    x0: Math.max(0, (best.x0 + rx) * binW),
    x1: Math.min(width, (best.x1 - rx + 1) * binW),
    y0: Math.max(0, (best.y0 - ry) * stepY),
    y1: Math.min(height, (best.y1 + ry + 1) * stepY),
  };
}
