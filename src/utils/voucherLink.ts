import type { Voucher } from '../types/voucher';
import { toIsoDate } from './dates';

export type SharedVoucher = Pick<
  Voucher,
  'code' | 'format' | 'store' | 'amount' | 'bottlesCount' | 'scannedAt'
> & { expiresAt: string | null };

const PUBLIC_URL = 'https://nikarmo.github.io/Kaucjusz/';
const HASH_KEY = '#kupon=';

const DEFAULT_FORMAT = 'CODE_128';
const UNLIMITED = 'bezterminowo';

/**
 * The voucher travels inside the link, after "#", which browsers never send to a
 * server: #kupon=Lidl;2.80;201000302002500000000003;2027-04-04;8
 * The number of items (0 = unknown) and the code format are left out when not needed.
 * The note stays private.
 */
export function buildVoucherLink(voucher: SharedVoucher, appUrl = PUBLIC_URL): string {
  const { code, format, store, amount, bottlesCount, expiresAt } = voucher;
  const fields = [store, amount.toFixed(2), code, expiresAt ?? UNLIMITED];
  if (bottlesCount || format !== DEFAULT_FORMAT) fields.push(String(bottlesCount || 0));
  if (format !== DEFAULT_FORMAT) fields.push(format);
  return `${appUrl}${HASH_KEY}${fields.map(encodeURIComponent).join(';')}`;
}

const isText = (x: string, max: number) => x.length > 0 && x.length <= max;

function isDay(x: string): boolean {
  const m = x.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m !== null && toIsoDate(m[1], m[2], m[3]) === x;
}

/** Undefined when the address holds no voucher, null when the link is damaged. */
export function readVoucherLink(hash: string, now = new Date()): SharedVoucher | null | undefined {
  if (!hash.startsWith(HASH_KEY)) return undefined;
  try {
    let data = hash.slice(HASH_KEY.length);
    // Some messengers encode the separators too
    if (!data.includes(';')) data = decodeURIComponent(data);
    const fields = data.split(';').map((field) => decodeURIComponent(field).trim());
    if (fields.length < 4 || fields.length > 6) return null;
    const [store, amount, code, expiry, bottles = '0', format = DEFAULT_FORMAT] = fields;
    if (!isText(store, 60) || !isText(code, 200) || !/^\w{2,30}$/.test(format)) return null;
    if (!/^\d{1,4}\.\d{2}$/.test(amount) || !/^\d{1,4}$/.test(bottles)) return null;
    if (expiry !== UNLIMITED && !isDay(expiry)) return null;
    return {
      code,
      format,
      store,
      amount: Number(amount),
      bottlesCount: Number(bottles) || undefined,
      // The link does not say when the sender scanned the voucher
      scannedAt: now.toISOString(),
      expiresAt: expiry === UNLIMITED ? null : expiry,
    };
  } catch {
    return null;
  }
}

/** Finds a voucher link in any text, e.g. a whole message; results as in readVoucherLink. */
export function findSharedVoucher(text: string, now?: Date): SharedVoucher | null | undefined {
  const data = text.match(/(?:#kupon=|kaucjusz:\/\/kupon\/?\?d=)([^\s<>"]*)/)?.[1];
  // Punctuation after the link belongs to the sentence
  return data === undefined ? undefined : readVoucherLink(HASH_KEY + data.replace(/[.,!?)]+$/, ''), now);
}

/** Opens the Android app from a web page; without the app the browser returns to the link. */
export function buildAppIntentUrl(voucher: SharedVoucher): string {
  const link = buildVoucherLink(voucher);
  const data = encodeURIComponent(link.slice(link.indexOf(HASH_KEY) + HASH_KEY.length));
  const fallback = encodeURIComponent(link);
  return `intent://kupon/?d=${data}#Intent;scheme=kaucjusz;package=pl.kaucjusz.app;S.browser_fallback_url=${fallback};end`;
}
