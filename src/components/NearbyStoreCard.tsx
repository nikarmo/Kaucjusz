import { Capacitor } from '@capacitor/core';
import React from 'react';
import type { NearbyStatus, NearbyStoreState } from '../hooks/useNearbyStore';
import { onIOS } from '../utils/flipSetting';
import { formatDistance, STORE_LIST } from '../utils/nearbyStore';

const count = STORE_LIST.stores.reduce((sum, [, n]) => sum + Number(n), 0);
const listDate = new Date(`${STORE_LIST.date}T12:00:00`).toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' });

function describe(status: NearbyStatus): string {
  const where = Capacitor.isNativePlatform() ? 'dla Kaucjusza' : 'dla tej strony i przeglądarki';
  switch (status.kind) {
    case 'idle':
      return '';
    case 'searching':
      return 'Sprawdzam położenie…';
    case 'found':
      return `Działa. Najbliższy sklep z listy: ${status.nearest.store}, około ${formatDistance(status.nearest.metres)} stąd.`;
    case 'inaccurate':
      return 'Telefon podaje na razie tylko przybliżone położenie. W budynku to normalne, a jeśli nie minie, włącz w jego ustawieniach dokładną lokalizację.';
    case 'denied':
      return `Brak zgody na lokalizację. Włącz ją ${where} w ustawieniach telefonu.`;
    case 'unavailable':
      return 'Nie udało się ustalić położenia. Sprawdź, czy lokalizacja w telefonie jest włączona.';
    case 'failed':
      return 'Nie udało się wczytać listy sklepów. Połącz się z internetem i spróbuj jeszcze raz.';
  }
}

export const NearbyStoreCard: React.FC<{ state: NearbyStoreState }> = ({ state }) => {
  const { enabled, status } = state;
  const isProblem = ['denied', 'unavailable', 'failed'].includes(status.kind);

  return (
    <section className="bg-surface border border-line rounded-2xl p-5 space-y-2">
      <label className="flex items-center justify-between gap-4 min-h-[44px]">
        <span>
          <span className="block font-display text-base font-semibold text-ink">Sklep w pobliżu</span>
          <span className="block text-xs text-muted mt-0.5">
            Gdy otworzysz Kaucjusza przy sklepie, do którego masz ważny kupon, zobaczysz go na górze.
          </span>
        </span>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => state.setEnabled(e.target.checked)}
          className="w-6 h-6 shrink-0 accent-brand-ink"
        />
      </label>
      <p className="text-xs text-muted">
        Położenie porównuje z listą sklepów sam telefon. Kaucjusz go nie zapisuje ani nigdzie nie wysyła.
        {onIOS() && ' iPhone może pytać o zgodę przy każdym otwarciu.'}
      </p>
      {enabled && (
        <div className="border-t border-line-soft pt-2 space-y-1">
          <p
            role="status"
            className={`text-xs ${
              isProblem ? 'font-medium text-danger' : status.kind === 'found' ? 'font-medium text-brand-ink' : 'text-muted'
            }`}
          >
            {describe(status)}
          </p>
          <button
            type="button"
            disabled={status.kind === 'searching'}
            onClick={state.locate}
            className="min-h-[44px] text-sm font-medium text-brand-ink disabled:opacity-45"
          >
            Sprawdź teraz
          </button>
          <p className="text-xs text-muted">
            Przy otwartej liście kuponów sprawdza położenie co minutę. Dla oszczędności baterii używa GPS tylko wtedy, gdy
            Wi-Fi i sieć nie wystarczą.
          </p>
          <p className="text-xs text-muted">
            Lista: {Math.floor(count / 1000)} tys. sklepów, {listDate}. Nie wszystkie są na niej lub mogły się przenieść.
            Dane: Overture Maps.
          </p>
        </div>
      )}
    </section>
  );
};
