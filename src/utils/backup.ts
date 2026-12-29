import type { Voucher } from '../types/voucher';
import { getVoucherExpiryInfo } from './voucherParser';

const KEY = 'kaucjusz_backup_v1';
/** So many vouchers without a copy are worth a reminder */
export const REMIND_FROM = 5;
const POSTPONE_MS = 14 * 24 * 60 * 60 * 1000;

export interface BackupState {
  remind: boolean;
  /** When the last copy was made */
  savedAt?: string;
  /** Vouchers that are in some copy */
  savedIds: string[];
  postponedUntil?: number;
}

export function readBackupState(): BackupState {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<BackupState>;
    return {
      remind: saved.remind !== false,
      savedAt: typeof saved.savedAt === 'string' ? saved.savedAt : undefined,
      savedIds: Array.isArray(saved.savedIds) ? saved.savedIds : [],
      postponedUntil: typeof saved.postponedUntil === 'number' ? saved.postponedUntil : undefined,
    };
  } catch {
    return { remind: true, savedIds: [] };
  }
}

export function writeBackupState(state: BackupState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Works until the app is closed
  }
}

/** Vouchers that can still be used and would be lost with the phone. */
export function withoutCopy(vouchers: Voucher[], state: BackupState): Voucher[] {
  const saved = new Set(state.savedIds);
  return vouchers.filter(
    (v) => v.status === 'active' && !saved.has(v.id) && getVoucherExpiryInfo(v).state !== 'expired'
  );
}

export function shouldRemind(missing: Voucher[], state: BackupState, now = Date.now()): boolean {
  return state.remind && missing.length >= REMIND_FROM && now >= (state.postponedUntil ?? 0);
}

export function afterCopy(state: BackupState, vouchers: Voucher[], now = new Date()): BackupState {
  return {
    ...state,
    savedAt: now.toISOString(),
    // Used vouchers need no copy any more, so the list does not grow for ever
    savedIds: vouchers.filter((v) => v.status === 'active').map((v) => v.id),
    postponedUntil: undefined,
  };
}

/** Restored vouchers have their copy in the file they came from. */
export function afterImport(state: BackupState, jsonText: string): BackupState {
  const parsed = JSON.parse(jsonText);
  const list: { id?: unknown }[] = Array.isArray(parsed) ? parsed : parsed.vouchers;
  const ids = list.map((v) => v?.id).filter((id) => typeof id === 'string');
  return { ...state, savedIds: [...new Set([...state.savedIds, ...ids])] };
}

export const postpone = (state: BackupState, now = Date.now()): BackupState => ({
  ...state,
  postponedUntil: now + POSTPONE_MS,
});
