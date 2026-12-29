import { useMemo, useState } from 'react';
import type { Voucher } from '../types/voucher';
import {
  afterCopy,
  afterImport,
  postpone,
  readBackupState,
  shouldRemind,
  withoutCopy,
  writeBackupState,
  type BackupState,
} from '../utils/backup';
import { exportTextFile, type ExportOutcome } from '../utils/fileExport';

/** Copies of the vouchers in a JSON file and the reminder about them. */
export function useBackup(vouchers: Voucher[]) {
  const [state, setState] = useState(readBackupState);
  const missing = useMemo(() => withoutCopy(vouchers, state), [vouchers, state]);

  const update = (change: (current: BackupState) => BackupState) => {
    // Read anew, because another tab could have changed it
    const next = change(readBackupState());
    writeBackupState(next);
    setState(next);
  };

  const save = async (): Promise<ExportOutcome> => {
    const now = new Date().toISOString();
    const outcome = await exportTextFile(
      JSON.stringify({ exportedAt: now, vouchers }, null, 2),
      `kaucjusz-kopia-${now.slice(0, 10)}.json`,
      'application/json'
    );
    if (outcome !== 'cancelled') update((current) => afterCopy(current, vouchers));
    return outcome;
  };

  return {
    remind: state.remind,
    setRemind: (remind: boolean) => update((current) => ({ ...current, remind, postponedUntil: undefined })),
    savedAt: state.savedAt,
    missing,
    showNotice: shouldRemind(missing, state),
    save,
    postpone: () => update((current) => postpone(current)),
    noteImport: (jsonText: string) => update((current) => afterImport(current, jsonText)),
  };
}

export type VoucherBackup = ReturnType<typeof useBackup>;
