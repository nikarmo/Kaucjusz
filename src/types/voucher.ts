export type VoucherStatus = 'active' | 'redeemed';

export type AppTab = 'vouchers' | 'scanner' | 'stats' | 'app';

export interface Voucher {
  id: string;
  code: string;
  format: string;
  store: string;
  amount: number; // in PLN, e.g., 6.50
  bottlesCount?: number;
  note?: string;
  scannedAt: string; // ISO 8601 timestamp
  expiresAt?: string | null; // YYYY-MM-DD local date, or null for unlimited (e.g. Auchan, Dino)
  status: VoucherStatus;
  redeemedAt?: string;
}

export interface StorePreset {
  name: string;
  short: string;
  accentBg: string;
  accentText: string;
  validityDays: number | null; // null = bezterminowo
  validityLabel: string;
}

export interface ParsedBarcodeResult {
  code: string;
  format: string;
  detectedStore?: string;
  storeIsGuess?: boolean; // the receipt text may replace detectedStore
  detectedAmount?: number;
  detectedBottles?: number;
  detectedHint?: string;
  detectedIssuedDate?: string; // YYYY-MM-DD
  receiptImageBlob?: Blob;
  receiptRotationDeg?: number;
}

export interface MonthSummary {
  monthKey: string; // YYYY-MM
  label: string;
  totalAmount: number;
  activeAmount: number;
  redeemedAmount: number;
  count: number;
  activeCount: number;
  redeemedCount: number;
  bottlesTotal: number;
}
