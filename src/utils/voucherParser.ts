import type { ParsedBarcodeResult, StorePreset, Voucher } from '../types/voucher';
import { parseAldiCode } from './issueDate';
import { isQrFormat } from './qrMatrix';

export const STORE_PRESETS: StorePreset[] = [
  { name: 'Biedronka', short: 'BI', accentBg: '#FEF3C7', accentText: '#92400E', validityDays: 120, validityLabel: '120 dni' },
  { name: 'Lidl', short: 'LI', accentBg: '#DBEAFE', accentText: '#1E40AF', validityDays: 100, validityLabel: '100 dni' },
  { name: 'Kaufland', short: 'KA', accentBg: '#FEE2E2', accentText: '#991B1B', validityDays: 100, validityLabel: '100 dni' },
  { name: 'Żabka', short: 'ŻA', accentBg: '#DCFCE7', accentText: '#166534', validityDays: 30, validityLabel: '30 dni' },
  { name: 'Netto', short: 'NE', accentBg: '#FEF9C3', accentText: '#854D0E', validityDays: 90, validityLabel: '90 dni' },
  { name: 'Auchan', short: 'AU', accentBg: '#FFE4E6', accentText: '#9F1239', validityDays: null, validityLabel: 'Bezterminowo' },
  { name: 'Carrefour', short: 'CA', accentBg: '#E0E7FF', accentText: '#3730A3', validityDays: 60, validityLabel: '60 dni' },
  { name: 'Dino', short: 'DI', accentBg: '#ECFCCB', accentText: '#3F6212', validityDays: null, validityLabel: 'Bezterminowo' },
  { name: 'Stokrotka', short: 'ST', accentBg: '#F3E8FF', accentText: '#6B21A8', validityDays: 90, validityLabel: '90 dni' },
  { name: 'Polomarket', short: 'PM', accentBg: '#FFEDD5', accentText: '#9A3412', validityDays: 1095, validityLabel: '3 lata' },
  { name: 'Aldi', short: 'AL', accentBg: '#E0F2FE', accentText: '#075985', validityDays: 30, validityLabel: '30 dni' },
  { name: 'Inny sklep', short: 'SK', accentBg: '#E5E7EB', accentText: '#374151', validityDays: 30, validityLabel: '30 dni' },
];

export function getStorePreset(storeName: string): StorePreset {
  const normalized = storeName.trim().toLowerCase();
  const match = STORE_PRESETS.find((s) => s.name.toLowerCase() === normalized);
  if (match) return match;
  const initials = storeName
    .trim()
    .split(/\s+/)
    .map((w) => w[0] || '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return {
    name: storeName || 'Inny sklep',
    short: initials || 'SK',
    accentBg: '#E5ECE9',
    accentText: '#1F3A2E',
    validityDays: 30,
    validityLabel: '30 dni',
  };
}

/**
 * Calculates local YYYY-MM-DD expiry date from scan timestamp and store rules.
 * Returns null when the store issues non-expiring vouchers (e.g., Auchan, Dino).
 */
export function calculateExpiryDate(
  scannedAtIso: string,
  storeName: string,
  /** Validity printed on the receipt, when it differs from the usual one */
  validityDays = getStorePreset(storeName).validityDays
): string | null {
  if (validityDays === null) return null;

  const base = new Date(scannedAtIso);
  const start = Number.isNaN(base.getTime()) ? new Date() : base;
  const exp = new Date(start.getFullYear(), start.getMonth(), start.getDate() + validityDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${exp.getFullYear()}-${pad(exp.getMonth() + 1)}-${pad(exp.getDate())}`;
}

export interface VoucherExpiryInfo {
  dateIso: string | null; // YYYY-MM-DD or null if unlimited
  state: 'unlimited' | 'valid' | 'soon' | 'expired';
  daysLeft: number | null;
  shortDate: string; // e.g. "16.04.2027"
  longDate: string; // e.g. "16 kwietnia 2027"
  shortStatus: string; // compact label for list rows
  detailStatus: string; // descriptive label for detail sheet
}

function parseLocalDateYMD(raw: string): Date | null {
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function getVoucherExpiryInfo(
  voucher: Pick<Voucher, 'scannedAt' | 'store' | 'expiresAt'>
): VoucherExpiryInfo {
  const resolvedIso =
    voucher.expiresAt === undefined
      ? calculateExpiryDate(voucher.scannedAt, voucher.store)
      : voucher.expiresAt;

  if (!resolvedIso) {
    return {
      dateIso: null,
      state: 'unlimited',
      daysLeft: null,
      shortDate: 'Bezterminowo',
      longDate: 'Bezterminowo',
      shortStatus: 'Bezterminowy',
      detailStatus: 'Bezterminowy (nie wygasa)',
    };
  }

  const expDate = parseLocalDateYMD(resolvedIso);
  if (!expDate) {
    return {
      dateIso: null,
      state: 'unlimited',
      daysLeft: null,
      shortDate: 'Bezterminowo',
      longDate: 'Bezterminowo',
      shortStatus: 'Bezterminowy',
      detailStatus: 'Bezterminowy',
    };
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.round((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  const shortDate = new Intl.DateTimeFormat('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(expDate);

  const longDate = new Intl.DateTimeFormat('pl-PL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(expDate);

  if (daysLeft < 0) {
    const ago = Math.abs(daysLeft);
    return {
      dateIso: resolvedIso.slice(0, 10),
      state: 'expired',
      daysLeft,
      shortDate,
      longDate,
      shortStatus: `Wygasł ${shortDate}`,
      detailStatus: `${longDate} (wygasł ${ago === 1 ? 'wczoraj' : `${ago} dni temu`})`,
    };
  }

  if (daysLeft === 0) {
    return {
      dateIso: resolvedIso.slice(0, 10),
      state: 'soon',
      daysLeft: 0,
      shortDate,
      longDate,
      shortStatus: 'Wygasa dziś',
      detailStatus: `${longDate} (ostatni dzień ważności)`,
    };
  }

  if (daysLeft === 1) {
    return {
      dateIso: resolvedIso.slice(0, 10),
      state: 'soon',
      daysLeft: 1,
      shortDate,
      longDate,
      shortStatus: 'Wygasa jutro',
      detailStatus: `${longDate} (został 1 dzień)`,
    };
  }

  if (daysLeft <= 7) {
    return {
      dateIso: resolvedIso.slice(0, 10),
      state: 'soon',
      daysLeft,
      shortDate,
      longDate,
      shortStatus: `Wygasa za ${daysLeft} dni`,
      detailStatus: `${longDate} (zostało ${daysLeft} dni)`,
    };
  }

  return {
    dateIso: resolvedIso.slice(0, 10),
    state: 'valid',
    daysLeft,
    shortDate,
    longDate,
    shortStatus: `Ważny do ${shortDate} (${daysLeft} dni)`,
    detailStatus: `${longDate} (zostało ${daysLeft} dni)`,
  };
}

/**
 * Attempts to recognize store name and refund amount from typical Polish / EU
 * reverse vending machine (RVM / automat kaucyjny) barcodes:
 * - EAN-13 in-store deposit vouchers starting with 20..29 (e.g., 29xxxxYYYYYc where YYYYY = grosze)
 * - Structured Code-128 / QR voucher strings containing store keywords or explicit PLN/grosze values.
 */
export function parseDepositBarcode(rawCode: string, format = 'CODE_128'): ParsedBarcodeResult {
  const withoutAimPrefix = rawCode.trim().replace(/^\][A-Za-z][0-9A-Za-z]/, '');
  // QR payloads are kept verbatim so the voucher can be redrawn as the same QR code
  const code = isQrFormat(format)
    ? withoutAimPrefix.trim()
    : withoutAimPrefix
        .replace(/[\u0000-\u001F\u007F]/g, '')
        .replace(/^(\(\d+\)[\d()]+)$/, (m) => m.replace(/[()]/g, ''))
        .trim();
  const result: ParsedBarcodeResult = { code, format };

  const aldi = parseAldiCode(code);
  if (aldi) {
    result.detectedStore = 'Aldi';
    // Other chains might use the same machines, so the receipt text may correct this
    result.storeIsGuess = true;
    result.detectedIssuedDate = aldi.issuedDate;
    result.detectedAmount = aldi.amount;
    result.detectedHint = 'Rozpoznano kupon kaucyjny (Aldi) i dane z kodu';
    return result;
  }

  const upper = code.toUpperCase();

  // 1. Check explicit store tags in alphanumeric codes / QR vouchers
  const storeMatchers: Array<[RegExp, string]> = [
    [/BIEDR|JMP|BDR/, 'Biedronka'],
    [/LIDL/, 'Lidl'],
    [/KAUF/, 'Kaufland'],
    [/ZABK|ŻABK/, 'Żabka'],
    [/NETTO/, 'Netto'],
    [/AUCHAN/, 'Auchan'],
    [/CARR/, 'Carrefour'],
    [/DINO/, 'Dino'],
    [/STOKR/, 'Stokrotka'],
    [/POLO/, 'Polomarket'],
    [/\bALDI\b/, 'Aldi'],
  ];

  for (const [pattern, name] of storeMatchers) {
    if (pattern.test(upper)) {
      result.detectedStore = name;
      break;
    }
  }

  // 2. Check explicit PLN amount in structured QR / Code128 strings (e.g., "PLN:6.50", "KWOTA=4,50", "6.50ZL")
  const explicitAmountMatch = code.match(/(?:PLN|ZL|ZŁ|AMT|KWOTA)[:=\s]*([0-9]+(?:[.,][0-9]{1,2})?)/i)
    || code.match(/([0-9]+[.,][0-9]{2})\s*(?:PLN|ZL|ZŁ)/i);

  if (explicitAmountMatch) {
    const parsed = Number.parseFloat(explicitAmountMatch[1].replace(',', '.'));
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 500) {
      result.detectedAmount = Math.round(parsed * 100) / 100;
      result.detectedHint = 'Kwota odczytana z kodu kuponu';
      return result;
    }
  }

  // 3a. Polish Lidl Tomra GS1-128 deposit voucher format (24 digits starting with 2010)
  // Examples with made-up numbers:
  // - 2010 0000 2 00050 0000000001 -> deposit packaging, 00050 groszy = 0,50 zł
  // - 2010 0010 2 00000 0000000002 -> packaging without deposit, 0010 groszy = 0,10 zł
  // - 2010 0030 2 00250 0000000003 -> both: 0,30 zł + 2,50 zł = 2,80 zł
  if (/^2010\d{20}$/.test(code)) {
    if (!result.detectedStore) {
      result.detectedStore = 'Lidl';
    }
    const withoutDeposit = Number.parseInt(code.slice(4, 8), 10);
    const deposit = Number.parseInt(code.slice(9, 14), 10);
    const total = withoutDeposit + deposit;
    if (total >= 5 && total <= 50000 && withoutDeposit % 5 === 0 && deposit % 5 === 0) {
      result.detectedAmount = total / 100;
      result.detectedHint = 'Rozpoznano kupon z butelkomatu (Lidl / Tomra) i kwotę z kodu';
      // Lidl pays 0,10 zł for each item without deposit; the usual deposit is 0,50 zł
      if (withoutDeposit > 0 && withoutDeposit % 10 === 0 && deposit % 50 === 0) {
        result.detectedBottles = withoutDeposit / 10 + deposit / 50;
      }
      return result;
    }
  }

  // 3b. Polish Lidl / RVM Systems long CODE-128 coupon format (18–20 digits starting with 20)
  // Example with made-up numbers: 2001234000001000005 -> prefix 20 + store 01234 + seq 000001 + grosze 000005 (= 0,05 zł)
  if (/^20\d{16,18}$/.test(code)) {
    const grosze6 = Number.parseInt(code.slice(-6), 10);
    if (!result.detectedStore) {
      result.detectedStore = 'Lidl';
    }
    if (grosze6 >= 5 && grosze6 <= 50000 && grosze6 % 5 === 0) {
      result.detectedAmount = grosze6 / 100;
      result.detectedHint = 'Rozpoznano kupon RVM Systems (Lidl) i kwotę z kodu';
      return result;
    }
  }

  // 3c. Polish Biedronka (Jeronimo Martins) RVM CODE-128 voucher format (28 digits starting with 98 + GS1 Mod-10 check digit)
  // Examples with made-up numbers:
  // - 9800000000000000000000000012 (check digit 2)
  // - 9812345678901234567890123452 (check digit 2)
  // Note: Biedronka's 28-digit token is a central voucher ID (does not encode PLN amount in plaintext);
  // the exact refund amount is extracted via receipt OCR.
  if (/^98\d{26}$/.test(code) && hasValidGs1Mod10CheckDigit(code)) {
    if (!result.detectedStore) {
      result.detectedStore = 'Biedronka';
    }
    result.detectedHint = 'Rozpoznano kupon kaucyjny (Biedronka)';
    return result;
  }

  // 4. Standard European/Polish RVM EAN-13 voucher format (prefixes 20..29)
  // Typical Tomra / Envipco / RVM Systems layout: PP SSSS AAAAA C
  // Digits 7..11 (index 7..12) encode value in grosze (1/100 PLN), e.g., 00450 => 4.50 zł
  if (/^2[0-9]\d{11}$/.test(code)) {
    const grosze5 = Number.parseInt(code.slice(7, 12), 10);
    const grosze4 = Number.parseInt(code.slice(8, 12), 10);

    if (grosze5 >= 5 && grosze5 <= 50000 && grosze5 % 5 === 0) {
      result.detectedAmount = grosze5 / 100;
      result.detectedHint = 'Kwota odczytana z kodu EAN-13 automatu';
    } else if (grosze4 >= 5 && grosze4 <= 9995 && grosze4 % 5 === 0) {
      result.detectedAmount = grosze4 / 100;
      result.detectedHint = 'Kwota oszacowana z kodu EAN-13';
    }

    const prefix4 = code.slice(0, 4);
    if (!result.detectedStore) {
      if (prefix4 === '2910') result.detectedStore = 'Lidl';
      else if (prefix4 === '2920') result.detectedStore = 'Biedronka';
      else if (prefix4 === '2930') result.detectedStore = 'Kaufland';
      else if (prefix4 === '2940') result.detectedStore = 'Netto';
      else if (prefix4 === '2950') result.detectedStore = 'Żabka';
    }
  }

  return result;
}

export function hasValidGs1Mod10CheckDigit(digits: string): boolean {
  if (!/^\d{8,}$/.test(digits)) return false;
  const payload = digits.slice(0, -1);
  const expected = Number(digits[digits.length - 1]);
  let sum = 0;
  for (let i = 0; i < payload.length; i++) {
    const weight = (payload.length - 1 - i) % 2 === 0 ? 3 : 1;
    sum += Number(payload[i]) * weight;
  }
  return (10 - (sum % 10)) % 10 === expected;
}

export function computeEan13CheckDigit(first12: string): string {
  const digits = first12.replace(/\D/g, '').slice(0, 12).padEnd(12, '0');
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(digits[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return String((10 - (sum % 10)) % 10);
}

export function formatPLN(amount: number): string {
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency: 'PLN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function getMonthKey(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const POLISH_MONTHS = [
  'Styczeń',
  'Luty',
  'Marzec',
  'Kwiecień',
  'Maj',
  'Czerwiec',
  'Lipiec',
  'Sierpień',
  'Wrzesień',
  'Październik',
  'Listopad',
  'Grudzień',
];

const POLISH_MONTHS_SHORT = [
  'Sty',
  'Lut',
  'Mar',
  'Kwi',
  'Maj',
  'Cze',
  'Lip',
  'Sie',
  'Wrz',
  'Paź',
  'Lis',
  'Gru',
];

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const name = POLISH_MONTHS[(m || 1) - 1] || '';
  return `${name} ${y}`;
}

export function formatMonthShort(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const name = POLISH_MONTHS_SHORT[(m || 1) - 1] || '';
  return `${name} ${String(y).slice(2)}`;
}

export function formatDateTimePL(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatFullDatePL(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('pl-PL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatBarcodeDisplay(code: string): string {
  if (/^\d{13}$/.test(code)) {
    return `${code.slice(0, 1)} ${code.slice(1, 7)} ${code.slice(7)}`;
  }
  return code;
}

export function exportVouchersToCSV(vouchers: Voucher[]): string {
  const header = [
    'Data skanu',
    'Ważny do',
    'Sklep',
    'Kod kreskowy',
    'Format',
    'Kwota zwrotu (PLN)',
    'Opakowania',
    'Status',
    'Notatka',
  ];
  const rows = vouchers.map((v) => {
    const expiry = getVoucherExpiryInfo(v);
    return [
      new Date(v.scannedAt).toLocaleString('pl-PL'),
      expiry.shortDate,
      v.store,
      `="${v.code.replace(/"/g, '""')}"`,
      v.format,
      v.amount.toFixed(2).replace('.', ','),
      v.bottlesCount ?? '',
      v.status === 'redeemed' ? 'Zrealizowany' : 'Aktywny',
      (v.note || '').replace(/"/g, '""'),
    ];
  });
  return [header, ...rows]
    .map((cols) => cols.map((c) => `"${String(c)}"`).join(';'))
    .join('\r\n');
}

/** 1 kupon, 2 kupony, 5 kuponów, 22 kupony */
export function pluralVouchers(count: number): string {
  if (count === 1) return 'kupon';
  const few = count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14);
  return few ? 'kupony' : 'kuponów';
}
