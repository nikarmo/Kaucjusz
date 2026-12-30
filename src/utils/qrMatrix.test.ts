import fs from 'node:fs';
import { createRequire } from 'node:module';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { beforeAll, describe, expect, it } from 'vitest';
import { sanitizeBarcodeText } from './barcodeDecoder';
import { buildQrMatrix, isQrFormat } from './qrMatrix';
import { parseDepositBarcode } from './voucherParser';

beforeAll(async () => {
  const wasm = fs.readFileSync(
    createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm')
  );
  await prepareZXingModule({
    overrides: { wasmBinary: new Uint8Array(wasm).buffer },
    fireImmediately: true,
  });
});

async function scan(text: string) {
  const qr = buildQrMatrix(text)!;
  const scale = 4;
  const side = qr.size * scale;
  const data = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const v = qr.isDark(Math.floor(x / scale), Math.floor(y / scale)) ? 0 : 255;
      data.set([v, v, v, 255], (y * side + x) * 4);
    }
  }
  return readBarcodes({ data, width: side, height: side } as ImageData, { formats: ['QRCode'] });
}

describe('QR vouchers', () => {
  it.each([
    'PLN:6.50;LIDL;ABC123',
    '9812345678901234567890123452',
    'https://example.com/kupon?id=1&kwota=4,50',
    'Żabka: zwrot 2,50 zł',
    '(20)10(00)002',
    'LIDL\nPLN:6.50',
  ])('survives scan → save → redraw → scan: %j', async (original) => {
    const parsed = parseDepositBarcode(sanitizeBarcodeText(original, 'QRCode'), 'QR_CODE');
    const saved = sanitizeBarcodeText(parsed.code, parsed.format);
    const [hit] = await scan(saved);
    expect(hit?.isValid).toBe(true);
    expect(hit.text).toBe(original);
  });

  it('returns null for text that cannot be encoded', () => {
    expect(buildQrMatrix('')).toBeNull();
    expect(buildQrMatrix('ż'.repeat(3000))).toBeNull();
  });

  it('recognises QR formats only', () => {
    expect(['QR_CODE', 'QRCode', 'qr_code'].every(isQrFormat)).toBe(true);
    expect(['EAN_13', 'CODE_128', '', undefined].some(isQrFormat)).toBe(false);
  });

  it('still cleans 1D codes', () => {
    expect(sanitizeBarcodeText(']C1(20)10\u001d(00)002', 'CODE_128')).toBe('201000002');
    expect(parseDepositBarcode(']C1201000002000500000000001', 'CODE_128')).toMatchObject({
      code: '201000002000500000000001',
      detectedAmount: 0.5,
    });
  });
});
