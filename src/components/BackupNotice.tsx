import React, { useState } from 'react';
import type { VoucherBackup } from '../hooks/useBackup';
import { formatPLN, pluralVouchers } from '../utils/voucherParser';

const DONE = {
  shared: 'Przekazano kopię. Sprawdź, czy jest zapisana w wybranej aplikacji.',
  downloaded: 'Kopia jest w pobranych plikach. Przenieś ją poza telefon, np. na dysk w chmurze.',
};

/** Reminds about a copy once a few vouchers would be lost with the phone. */
export const BackupNotice: React.FC<{ backup: VoucherBackup }> = ({ backup }) => {
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  if (!done && !backup.showNotice) return null;

  const save = async () => {
    setError('');
    try {
      const outcome = await backup.save();
      if (outcome !== 'cancelled') setDone(DONE[outcome]);
    } catch {
      setError('Nie udało się zapisać kopii. Spróbuj ponownie.');
    }
  };

  const { missing } = backup;
  const amount = missing.reduce((sum, v) => sum + v.amount, 0);

  return (
    <section aria-label="Kopia kuponów" className="p-4 rounded-2xl bg-surface border border-line space-y-3">
      {done ? (
        <p role="status" className="text-sm text-ink">
          {done}
        </p>
      ) : (
        <div>
          <p className="text-sm font-semibold text-ink">Zrób kopię kuponów</p>
          <p className="text-xs text-muted mt-0.5">
            Bez kopii: {missing.length} {pluralVouchers(missing.length)} na {formatPLN(amount)}. Gdy zgubisz telefon, mogą
            przepaść.
          </p>
          {error && <p className="mt-1 text-xs font-medium text-danger">{error}</p>}
        </div>
      )}
      <div className="flex gap-2">
        {done ? (
          <button
            type="button"
            onClick={() => setDone('')}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-line-strong text-sm font-medium text-ink"
          >
            OK
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void save()}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-line-strong text-sm font-semibold text-brand-ink hover:bg-surface-hover transition-colors"
            >
              Zapisz kopię
            </button>
            <button
              type="button"
              onClick={backup.postpone}
              className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-muted"
            >
              Nie teraz
            </button>
          </>
        )}
      </div>
    </section>
  );
};
