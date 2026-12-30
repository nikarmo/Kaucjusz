import { createWorker, type Worker } from 'tesseract.js';
import {
  decodeBarcodeFromCanvas,
  estimateBarcodeDeskewAngles,
  findBarcodeBox,
  findBarcodeLean,
} from './barcodeDecoder';
import { toIsoDate } from './dates';
import { tracePaper } from './paperOutline';
import { findIssueDate } from './issueDate';

export interface ReceiptOcrResult {
  store?: string;
  amount?: number;
  bottlesCount?: number;
  expiryDate?: string; // YYYY-MM-DD if explicitly printed on receipt
  issuedDate?: string; // YYYY-MM-DD the voucher was printed
  validityDays?: number; // e.g. 30 from "ważny 30 dni od daty wydania"
  rawText: string;
}

// OCR often glues the company form to a short name ("ALDISp.z o.o."), hence (?:\b|sp)
const STORE_OCR_PATTERNS: Array<{ name: string; patterns: RegExp[] }> = [
  { name: 'Lidl', patterns: [/\blidl(?:\b|sp)/i, /lidl\.pl/i, /7811897358/, /jankowice/i] },
  {
    name: 'Biedronka',
    patterns: [
      /b[ie]{1,2}dronk/i,
      /jeronimo/i,
      /martins/i,
      /kost[rz][iy]n/i,
      /[zż]niwna/i,
      /7791011327/,
      /biedronka\.pl/i,
    ],
  },
  { name: 'Kaufland', patterns: [/kaufland/i, /8992367273/] },
  { name: 'Żabka', patterns: [/[zż]abk/i, /5223071241/] },
  { name: 'Netto', patterns: [/\bnetto(?:\b|sp)/i, /8510005425/] },
  { name: 'Auchan', patterns: [/auchan/i, /5260309174/] },
  { name: 'Carrefour', patterns: [/carrefour/i, /9370008168/] },
  { name: 'Dino', patterns: [/\bdino(?:\b|sp|polska)/i, /marketdino/i, /6211766191/] },
  { name: 'Stokrotka', patterns: [/stokrotk/i, /7122215623/] },
  { name: 'Polomarket', patterns: [/polomarket/i, /5562755674/] },
  { name: 'Aldi', patterns: [/\baldi(?:\b|sp)/i, /aldi\.pl/i, /1070002973/, /nied[zź]wiedziniec/i] },
  { name: 'Lewiatan', patterns: [/lewiatan/i] },
  { name: 'Intermarché', patterns: [/intermarch/i] },
  { name: 'E.Leclerc', patterns: [/leclerc/i] },
  { name: 'Rossmann', patterns: [/rossmann/i] },
];

const OCR_LONG_SIDE = 1300;
/** A long, narrow receipt may be longer, so that its small print stays readable */
const OCR_SHORT_SIDE = 850;
const OCR_MAX_SIDE = 2200;

function canUseTwoWorkers(): boolean {
  if (typeof navigator === 'undefined') return false;
  // Only Chrome tells the memory (in GB)
  const { hardwareConcurrency = 1, deviceMemory = 4 } = navigator as Navigator & { deviceMemory?: number };
  return hardwareConcurrency >= 4 && deviceMemory >= 4;
}

/** The text above and below the barcode is read at the same time where the phone can do it */
const WORKERS = canUseTwoWorkers() ? 2 : 1;
const workerPromises: Array<Promise<Worker> | null> = [null, null];

// Smallest module using SIMD (from the wasm-feature-detect package)
const SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15,
  253, 98, 11,
]);

/** Files bundled with the app by the `bundle-ocr` plugin in vite.config.ts. */
function ocrAssetOptions() {
  const base = new URL(`${import.meta.env.BASE_URL}ocr`, window.location.href).href;
  const core = WebAssembly.validate(SIMD_PROBE)
    ? 'tesseract-core-simd-lstm.wasm.js'
    : 'tesseract-core-lstm.wasm.js';
  return {
    workerPath: `${base}/worker.min.js`,
    corePath: `${base}/${core}`,
    langPath: base,
    // The file is gzipped, but Android packaging mangles assets named *.gz
    gzip: false,
  };
}

async function getOcrWorker(index = 0): Promise<Worker> {
  let promise = workerPromises[index];
  if (!promise) {
    promise = createWorker('eng', undefined, ocrAssetOptions())
      .then(async (worker) => {
        try {
          await worker.setParameters({
            user_defined_dpi: '150',
            // Every line would be read again in inverted colours; black bars are cut out below
            invert_threshold: '0',
          });
        } catch {
          // Ignore optional parameter failure
        }
        return worker;
      })
      .catch((err) => {
        workerPromises[index] = null;
        throw err;
      });
    workerPromises[index] = promise;
  }
  return promise;
}

/**
 * Quietly initializes the offline Tesseract WASM worker in the background so
 * receipt OCR runs with zero cold-start delay once the user snaps a photo.
 */
export function prewarmReceiptOcr(): void {
  if (typeof window === 'undefined') return;
  for (let i = 0; i < WORKERS; i++) {
    void getOcrWorker(i).catch(() => {
      // Ignore prewarm failures (e.g., offline without cached tessdata yet)
    });
  }
}

const TOTAL_LINE = /(?:suma|razem|zwrot|kwota|warto[sś][cć]|do\s*wyp|rabat|\bpln\b)/i;

function parsePlnNumber(raw: string): number | null {
  const normalized = raw.replace(/\s+/g, '').replace(',', '.');
  const val = Number.parseFloat(normalized);
  if (!Number.isFinite(val) || val <= 0 || val > 500) return null;
  return Math.round(val * 100) / 100;
}

/**
 * Normalizes common thermal-printer OCR artifacts where "zł" / "zl" glued directly after
 * a decimal amount is misread as "21", "2!", "2l", "zt", "z1" (e.g., "5.0021" -> "5.00 zł").
 */
function normalizeCurrencyArtifacts(line: string): string {
  return line
    .replace(/(\d{1,3}[.,]\d{2})(?:2[1lI!łt]|z[1lI!łt]|zł|zl)(?=$|[^a-zA-Z0-9])/gi, '$1 zł ')
    .replace(/(suma|razem|zwrot|kwota|pln)\s*[:;.]?\s*(\d{1,3}[.,]\d{2})/gi, '$1 $2');
}

export function parseReceiptOcrText(rawText: string): ReceiptOcrResult {
  const result: ReceiptOcrResult = { rawText };
  const cleanText = rawText.replace(/\r/g, '');
  const lines = cleanText
    .split('\n')
    .map((l) => normalizeCurrencyArtifacts(l.trim()))
    .filter(Boolean);

  // 1. Detect store name
  for (const entry of STORE_OCR_PATTERNS) {
    if (entry.patterns.some((re) => re.test(cleanText))) {
      result.store = entry.name;
      break;
    }
  }

  // 2. Detect bottle/item count (e.g. "1x Butelka kaucja", "10 x Puszka", "10 « Puszka")
  let bottlesSum = 0;
  for (const line of lines) {
    const itemMatch = line.match(
      /\b(\d{1,3})\s*[x×*«%]\s*(?:butelk|buicl|puszk|opakow|szkl|pet|kauc|but\b)/i
    );
    if (itemMatch) {
      const n = Number.parseInt(itemMatch[1], 10);
      if (n > 0 && n <= 500) bottlesSum += n;
    }
  }
  if (bottlesSum > 0) {
    result.bottlesCount = bottlesSum;
  }

  // 2b. Detect explicit printed expiry date (e.g. "Do wykorzystania do dnia: 2027-04-16" or "Ważny do 16.04.2027")
  for (let i = 0; i < lines.length; i++) {
    if (/wykorzyst|wa[zż]n[yia]\s*do|data\s*wa[zż]no/i.test(lines[i])) {
      const windowText = `${lines[i]} ${lines[i + 1] || ''}`;
      const isoMatch = windowText.match(/\b(20\d{2})[-./](\d{2})[-./](\d{2})\b/);
      if (isoMatch) {
        result.expiryDate = toIsoDate(isoMatch[1], isoMatch[2], isoMatch[3]);
        if (result.expiryDate) break;
      }
      const plMatch = windowText.match(/\b(\d{2})[-./](\d{2})[-./](20\d{2})\b/);
      if (plMatch) {
        result.expiryDate = toIsoDate(plMatch[3], plMatch[2], plMatch[1]);
        if (result.expiryDate) break;
      }
    }
  }

  const issuedDate = findIssueDate(cleanText, result.expiryDate);
  if (issuedDate) result.issuedDate = issuedDate;

  // Only periods stores really use, so a misread digit (20 for 30) is not taken seriously
  const validity = Number(cleanText.match(/wa[zż]n[yia]\s+(?:przez\s+)?(\d{2,3})\s*dni/i)?.[1]);
  if ([14, 30, 60, 90, 100, 120, 180, 365].includes(validity)) result.validityDays = validity;

  // 3. Detect refund amount (explicitly ignore T&C lines like "zakupy za 2 zł + wartość" or dates/NIPs)
  const isBoilerplateLine = (line: string) =>
    /regulamin|wa[zż]ny|zakup|dni\s+od|wykorzyst|wydruk|do\s*dnia|www\.|nip|bdo|ul\.|tel\.|20\d{2}/i.test(
      line
    );

  const amountRegex = /(?:^|[^\d])(\d{1,3}[.,]\d{2})(?=$|[^\d])/g;

  // Priority A: Lines with explicit total keywords (SUMA, RAZEM, ZWROT, KWOTA, RABAT, DO WYPŁATY, PLN)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (isBoilerplateLine(line)) continue;
    if (TOTAL_LINE.test(line)) {
      const matches = [...line.matchAll(amountRegex)];
      if (matches.length > 0) {
        const val = parsePlnNumber(matches[matches.length - 1][1]);
        if (val !== null) {
          result.amount = val;
          return result;
        }
      }
      // Check immediate next line if total value sits on the line below "SUMA:"
      const nextLine = lines[i + 1];
      if (nextLine && !isBoilerplateLine(nextLine)) {
        const nextMatches = [...nextLine.matchAll(amountRegex)];
        if (nextMatches.length > 0) {
          const val = parsePlnNumber(nextMatches[nextMatches.length - 1][1]);
          if (val !== null) {
            result.amount = val;
            return result;
          }
        }
      }
    }
  }

  // Summary row under the items: "145   72.50", where 145 is the number of items
  for (const line of lines) {
    const m = line.match(/^(\d{1,3})\s+(\d{1,3}[.,]\d{2})(?:\s*z\S{0,2})?$/i);
    if (!m || bottlesSum === 0 || Number(m[1]) !== bottlesSum) continue;
    const val = parsePlnNumber(m[2]);
    if (val !== null) {
      result.amount = val;
      return result;
    }
  }

  // Priority B: Deposit item lines ("10 x Puszka 0.50zl 5,00zl", "1x Butelka kaucja 0.50")
  const itemAmounts: number[] = [];
  for (const line of lines) {
    if (isBoilerplateLine(line)) continue;
    if (/(?:butelk|buicl|but\b|plastik|puszk|kauc|opakow|pet|szkl)/i.test(line)) {
      const matches = [...line.matchAll(amountRegex)];
      if (matches.length >= 2) {
        // Line has both unit price and subtotal (e.g. "0.50" and "5.00") -> take last (subtotal)
        const val = parsePlnNumber(matches[matches.length - 1][1]);
        if (val !== null) itemAmounts.push(val);
      } else if (matches.length === 1) {
        const val = parsePlnNumber(matches[0][1]);
        if (val !== null) {
          // If line has an explicit quantity multiplier and single unit price (e.g. "10 x Puszka 0.50"), multiply
          const qtyMatch = line.match(
            /\b(\d{1,3})\s*[x×*«%]\s*(?:butelk|buicl|puszk|opakow|szkl|pet|kauc)/i
          );
          const qty = qtyMatch ? Number.parseInt(qtyMatch[1], 10) : 1;
          if (qty > 1 && qty <= 200 && (val === 0.5 || val === 1.0 || val === 0.05)) {
            itemAmounts.push(Math.round(qty * val * 100) / 100);
          } else {
            itemAmounts.push(val);
          }
        }
      }
    }
  }
  if (itemAmounts.length > 0) {
    const total = itemAmounts.reduce((a, b) => a + b, 0);
    result.amount = Math.round(total * 100) / 100;
    return result;
  }

  // Priority C: Standalone decimal PLN amounts on non-boilerplate lines (e.g. summary row "1   0.50")
  const fallbackAmounts: number[] = [];
  for (const line of lines) {
    if (isBoilerplateLine(line)) continue;
    // Skip lines that look like long barcodes or dates
    if (/\d{8,}/.test(line) || /\d{2}\.\d{2}\.\d{4}/.test(line)) continue;
    const matches = [...line.matchAll(amountRegex)];
    for (const m of matches) {
      const val = parsePlnNumber(m[1]);
      if (val !== null) fallbackAmounts.push(val);
    }
  }
  if (fallbackAmounts.length > 0) {
    result.amount = Math.max(...fallbackAmounts);
  }

  return result;
}

/**
 * Quickly locates the bright thermal receipt paper region to trim dark backgrounds
 * (table, carpet, basket, hand). Eliminating textured background pixels makes
 * Tesseract 2–3x faster and dramatically reduces OCR noise.
 */
function findReceiptPaperCrop(
  img: ImageData
): { x: number; y: number; w: number; h: number } | null {
  const { width, height, data } = img;
  if (width < 120 || height < 120) return null;

  const step = 4;
  const cols = Math.floor(width / step);
  const rows = Math.floor(height / step);
  const colBright = new Uint16Array(cols);
  const rowBright = new Uint16Array(rows);

  // Estimate bright-paper threshold from the 85th percentile brightness sample
  const samples: number[] = [];
  for (let y = 0; y < height; y += step * 2) {
    for (let x = 0; x < width; x += step * 2) {
      const i = (y * width + x) * 4;
      samples.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    }
  }
  if (samples.length < 32) return null;
  samples.sort((a, b) => a - b);
  const p20 = samples[Math.floor(samples.length * 0.2)];
  const p85 = samples[Math.floor(samples.length * 0.85)];

  // Only crop when there is a meaningful contrast between bright paper and darker background
  if (p85 - p20 < 40) return null;
  const thresh = p20 + (p85 - p20) * 0.62;

  for (let ry = 0; ry < rows; ry++) {
    const y = ry * step;
    for (let cx = 0; cx < cols; cx++) {
      const x = cx * step;
      const i = (y * width + x) * 4;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum >= thresh) {
        colBright[cx]++;
        rowBright[ry]++;
      }
    }
  }

  let maxCol = 0;
  let maxRow = 0;
  for (let cx = 0; cx < cols; cx++) if (colBright[cx] > maxCol) maxCol = colBright[cx];
  for (let ry = 0; ry < rows; ry++) if (rowBright[ry] > maxRow) maxRow = rowBright[ry];
  if (maxCol < rows * 0.12 || maxRow < cols * 0.12) return null;

  const colCut = maxCol * 0.22;
  const rowCut = maxRow * 0.22;

  let x0 = 0;
  let x1 = cols - 1;
  let y0 = 0;
  let y1 = rows - 1;
  while (x0 < x1 && colBright[x0] < colCut) x0++;
  while (x1 > x0 && colBright[x1] < colCut) x1--;
  while (y0 < y1 && rowBright[y0] < rowCut) y0++;
  while (y1 > y0 && rowBright[y1] < rowCut) y1--;

  // Keep the shaded part of the paper, e.g. below a finger or a pen lying across it
  const shaded = p20 + (p85 - p20) * 0.3;
  const isPaperRow = (ry: number) => {
    let sum = 0;
    for (let cx = x0; cx <= x1; cx++) {
      const i = (ry * step * width + cx * step) * 4;
      sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    return sum / (x1 - x0 + 1) >= shaded;
  };
  const maxGap = Math.round(rows * 0.04);
  for (let ry = y1 + 1; ry < rows && ry - y1 <= maxGap; ry++) if (isPaperRow(ry)) y1 = ry;

  // Paper filling the whole width often fades into shadow at one end; keep that part
  if (x1 - x0 >= cols * 0.9) {
    const meanLuma = (from: number, to: number) => {
      let sum = 0;
      let n = 0;
      for (let ry = from; ry < to; ry++) {
        for (let cx = 0; cx < cols; cx++) {
          const i = (ry * step * width + cx * step) * 4;
          sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          n++;
        }
      }
      return n > 0 ? sum / n : 0;
    };
    if (meanLuma(0, y0) >= p85 * 0.55) y0 = 0;
    if (meanLuma(y1 + 1, rows) >= p85 * 0.55) y1 = rows - 1;
  }

  const padX = Math.round(width * 0.06);
  const padY = Math.round(height * 0.05);
  const rx0 = Math.max(0, x0 * step - padX);
  const rx1 = Math.min(width, (x1 + 1) * step + padX);
  const ry0 = Math.max(0, y0 * step - padY);
  const ry1 = Math.min(height, (y1 + 1) * step + padY);
  const rw = rx1 - rx0;
  const rh = ry1 - ry0;

  // Apply crop only if it meaningfully trims background (>= 12% area saved) and keeps a valid region
  const areaRatio = (rw * rh) / (width * height);
  if (areaRatio < 0.16 || areaRatio > 0.88 || rw < 140 || rh < 140) return null;

  return { x: rx0, y: ry0, w: rw, h: rh };
}

/** Deposits are multiples of 5 groszy; anything else is a misread digit */
export function withDepositOnly(parsed: ReceiptOcrResult): ReceiptOcrResult {
  const isDeposit = parsed.amount === undefined || Math.round(parsed.amount * 100) % 5 === 0;
  return isDeposit ? parsed : { ...parsed, amount: undefined };
}

const gapTo = (a: { y0: number; y1: number }, b: { y0: number; y1: number }) =>
  Math.max(0, a.y0 - b.y1, b.y0 - a.y1);

/**
 * Finds solid black bars with white text (the total on most vouchers) and returns them
 * inverted, so that each can be read on its own.
 */
function cutOutBanners(canvas: HTMLCanvasElement): HTMLCanvasElement[] {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  const { data } = ctx.getImageData(0, 0, width, height);
  // Next to the barcode there is only paper, so the background cannot be taken for a bar
  const code = findBarcodeBox(ctx.getImageData(0, 0, width, height));
  const reach = code ? Math.round((code.x1 - code.x0) * 0.04) : 0;
  const fromX = code ? Math.max(0, code.x0 - reach) : 0;
  const toX = code ? Math.min(width, code.x1 + reach) : width;
  const minRun = Math.round((toX - fromX) * 0.07);

  // Long dark runs inside the paper; bars of a barcode are far too narrow to count
  const bands: Array<{ y0: number; y1: number; x0: number; x1: number }> = [];
  for (let y = 0; y < height; y++) {
    let start = -1;
    let left = width;
    let right = -1;
    for (let x = fromX; x <= toX; x++) {
      if (x < toX && data[(y * width + x) * 4] < 110) {
        if (start < 0) start = x;
      } else if (start >= 0) {
        // Without a barcode a run touching the edge is the background, not the receipt
        if ((code || (start > 0 && x < width)) && x - start >= minRun) {
          left = Math.min(left, start);
          right = x;
        }
        start = -1;
      }
    }
    if (right < 0) continue;
    const last = bands[bands.length - 1];
    if (last && y - last.y1 <= 3) {
      last.y1 = y;
      last.x0 = Math.min(last.x0, left);
      last.x1 = Math.max(last.x1, right);
    } else {
      bands.push({ y0: y, y1: y, x0: left, x1: right });
    }
  }

  return bands
    .filter((b) => {
      const h = b.y1 - b.y0 + 1;
      return h >= 16 && h <= height * 0.14 && b.x1 - b.x0 >= Math.max((toX - fromX) * 0.2, h * 2);
    })
    // The total is usually printed right above or below the barcode
    .sort((a, b) => (code ? gapTo(a, code) - gapTo(b, code) : 0))
    .slice(0, 4)
    .map((b) => {
      const w = b.x1 - b.x0;
      const h = b.y1 - b.y0 + 1;
      const scale = Math.min(3, Math.max(0.5, 60 / h));
      const out = document.createElement('canvas');
      out.width = Math.round(w * scale) + 40;
      out.height = Math.round(h * scale) + 40;
      const octx = out.getContext('2d');
      if (!octx) return out;
      octx.fillStyle = '#FFFFFF';
      octx.fillRect(0, 0, out.width, out.height);
      octx.filter = 'invert(100%)';
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(canvas, b.x0, b.y0, w, h, 20, 20, out.width - 40, out.height - 40);
      return out;
    });
}

/** The parts of an upright voucher above and below its barcode, or the whole when there is none. */
function cutAtBarcode(canvas: HTMLCanvasElement): HTMLCanvasElement[] {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [canvas];
  const band = findBarcodeBox(ctx.getImageData(0, 0, width, height));
  if (!band || band.y1 - band.y0 < height * 0.04 || band.y1 - band.y0 > height * 0.5) return [canvas];
  return [
    [0, band.y0],
    [band.y1, height],
  ]
    .filter(([from, to]) => to - from >= 40)
    .map(([from, to]) => {
      const part = document.createElement('canvas');
      part.width = width;
      part.height = to - from;
      part.getContext('2d')?.drawImage(canvas, 0, -from);
      return part;
    });
}

function hasTotalLine(rawText = ''): boolean {
  return rawText.split('\n').some((l) => TOTAL_LINE.test(l) && /\d[.,]\d{2}/.test(l));
}

/** How much was read; a lone number without any other sign of a voucher is likely noise */
function readingScore(result: ReceiptOcrResult): number {
  if (result.store !== undefined) return result.amount !== undefined ? 3 : 2;
  const isVoucher =
    result.bottlesCount !== undefined ||
    result.expiryDate !== undefined ||
    result.issuedDate !== undefined ||
    result.validityDays !== undefined ||
    hasTotalLine(result.rawText);
  return isVoucher ? 1 : 0;
}

async function findRotation(img: HTMLImageElement): Promise<number | undefined> {
  const scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  canvas.getContext('2d', { willReadFrequently: true })?.drawImage(img, 0, 0, canvas.width, canvas.height);
  return (await decodeBarcodeFromCanvas(canvas).catch(() => null))?.rotationDeg ?? findBarcodeLean(canvas);
}

/**
 * Prepares a deskewed, auto-cropped, contrast-enhanced grayscale image (~960px) and runs
 * client-side Tesseract OCR to extract store name, refund amount, and bottle count.
 * Runs a compact inverted fallback pass only if the amount was missed (white-on-black banners).
 */
export async function extractReceiptDataFromBlob(
  blob: Blob,
  rotationDeg?: number
): Promise<ReceiptOcrResult> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Nie udało się wczytać zdjęcia do OCR.'));
      el.src = url;
    });

    // 960px long side is the optimal speed/accuracy sweet spot for Tesseract LSTM on thermal receipts
    const maxDim = 960;
    const scale = Math.min(1.25, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));

    const baseCanvas = document.createElement('canvas');
    baseCanvas.width = w;
    baseCanvas.height = h;
    const bctx = baseCanvas.getContext('2d', { willReadFrequently: true });
    if (!bctx) return { rawText: '' };
    bctx.drawImage(img, 0, 0, w, h);

    const baseImgData = bctx.getImageData(0, 0, w, h);

    // The barcode says exactly how the photo is turned; without it the angle is a guess
    const peaks = estimateBarcodeDeskewAngles(baseImgData);
    const known = rotationDeg ?? (await findRotation(img));
    const isStraight = peaks.length === 0 || Math.abs(peaks[0]) < 7;
    let angle =
      known ?? (isStraight ? 0 : (peaks.find((a) => Math.abs(a) >= 7 && Math.abs(a) <= 48) ?? 0));
    // Turning blurs small print more than such a tilt disturbs reading
    if (Math.abs(angle) < 3) angle = 0;

    const cropToOriginal = img.naturalWidth / w;
    const drawTurned = (ctx: CanvasRenderingContext2D, deg: number) => {
      ctx.rotate((deg * Math.PI) / 180);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    };

    // The paper is looked for in the upright photo, where its edges are vertical and horizontal,
    // so hardly any background (carpet, basket, hand) is left to read
    const findPaper = (deg: number) => {
      const rad = (deg * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rad));
      const sin = Math.abs(Math.sin(rad));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(w * cos + h * sin));
      canvas.height = Math.max(1, Math.ceil(w * sin + h * cos));
      const whole = { x: 0, y: 0, w: canvas.width, h: canvas.height };
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return { ...whole, centerX: whole.w / 2, centerY: whole.h / 2 };
      ctx.fillRect(0, 0, whole.w, whole.h);
      ctx.translate(whole.w / 2, whole.h / 2);
      drawTurned(ctx, deg);
      const pixels = ctx.getImageData(0, 0, whole.w, whole.h);
      const paper = { ...(findReceiptPaperCrop(pixels) ?? whole) };
      const code = findBarcodeBox(pixels);
      const outline = code && tracePaper(pixels, code);
      if (outline && outline.to - outline.from < paper.w) {
        paper.x = outline.from;
        paper.w = outline.to - outline.from;
      }
      return { ...paper, centerX: whole.w / 2 - paper.x, centerY: whole.h / 2 - paper.y };
    };

    const renderOcrCanvas = (deg: number, invert = false, scaleFactor = 1): HTMLCanvasElement => {
      const paper = findPaper(deg);
      // Drawn from the original photo, so a receipt that is small in the frame keeps readable
      // text; small photos are enlarged
      const long = Math.max(paper.w, paper.h);
      const fit = Math.max(
        OCR_LONG_SIDE / long,
        Math.min(OCR_SHORT_SIDE / Math.min(paper.w, paper.h), OCR_MAX_SIDE / long)
      );
      const ocrScale = Math.min(Math.max(2, cropToOriginal), fit) * scaleFactor;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(paper.w * ocrScale));
      canvas.height = Math.max(1, Math.round(paper.h * ocrScale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return canvas;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(ocrScale, ocrScale);
      ctx.translate(paper.centerX, paper.centerY);
      ctx.filter = invert
        ? 'grayscale(100%) invert(100%) contrast(150%)'
        : 'grayscale(100%) contrast(135%)';
      drawTurned(ctx, deg);
      return canvas;
    };

    const worker = await getOcrWorker();
    const rendered = new Map<number, HTMLCanvasElement>();
    const readAt = async (deg: number) => {
      const canvas = renderOcrCanvas(deg);
      rendered.set(deg, canvas);
      const texts = await Promise.all(
        cutAtBarcode(canvas).map(async (part, i) => {
          const reader = i % WORKERS === 0 ? worker : await getOcrWorker(i % WORKERS).catch(() => worker);
          const { data } = await reader.recognize(part);
          return data.text || '';
        })
      );
      return withDepositOnly(parseReceiptOcrText(texts.join('\n')));
    };
    let parsed = await readAt(angle);

    // Keeps the result of another angle only when it finds more
    const tryAngle = async (deg: number) => {
      const next = await readAt(deg);
      if (readingScore(next) > readingScore(parsed)) {
        parsed = next;
        angle = deg;
      }
    };

    // The estimated tilt can be wrong for a straight photo
    if (known === undefined && angle !== 0 && readingScore(parsed) < 3) await tryAngle(0);

    // Perspective can make the text tilt more than the barcode
    if (readingScore(parsed) === 0 && Math.abs(angle) >= 6 && Math.abs(angle) <= 45) {
      await tryAngle(angle + Math.sign(angle) * 7);
    }

    // Photo taken sideways or upside down
    if (readingScore(parsed) === 0) {
      const side = peaks.find((a) => Math.abs(a) > 48 && Math.abs(a) < 87) ?? 90;
      for (const deg of [side, side - 180, angle + 180]) {
        await tryAngle(deg);
        if (readingScore(parsed) > 0) break;
      }
    }

    // Without a readable total line the amount is missing or only a sum of the items that
    // were read, so look for the total in the black bar
    let isTotalKnown = hasTotalLine(parsed.rawText);
    if (parsed.amount === undefined || !isTotalKnown) {
      for (const banner of cutOutBanners(rendered.get(angle) ?? renderOcrCanvas(angle))) {
        const { data } = await worker.recognize(banner);
        const { amount } = withDepositOnly(parseReceiptOcrText(data.text || ''));
        if (amount !== undefined) {
          parsed.amount = amount;
          isTotalKnown = true;
          break;
        }
      }
    }

    // If the amount is still missing, or is a sum of items that does not match their number,
    // try a compact inverted pass to catch white-on-black total banners
    const isSumOfItems =
      parsed.bottlesCount !== undefined && Math.round((parsed.amount ?? 0) * 100) === parsed.bottlesCount * 50;
    if (parsed.amount === undefined || (!isTotalKnown && !isSumOfItems)) {
      const invPass = await worker.recognize(renderOcrCanvas(angle, true, 0.8));
      const invParsed = withDepositOnly(parseReceiptOcrText(invPass.data.text || ''));
      parsed = {
        store: parsed.store || invParsed.store,
        amount:
          parsed.amount !== undefined && !hasTotalLine(invParsed.rawText) ? parsed.amount : invParsed.amount,
        bottlesCount: parsed.bottlesCount ?? invParsed.bottlesCount,
        expiryDate: parsed.expiryDate ?? invParsed.expiryDate,
        issuedDate: parsed.issuedDate ?? invParsed.issuedDate,
        validityDays: parsed.validityDays ?? invParsed.validityDays,
        rawText: `${parsed.rawText}\n${invParsed.rawText}`.trim(),
      };
    }

    return parsed;
  } catch {
    return { rawText: '' };
  } finally {
    URL.revokeObjectURL(url);
  }
}
