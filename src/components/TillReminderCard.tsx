import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { TillReminderState } from '../hooks/useTillReminder';
import { TILL_SHOPS, TILL_VIBRATIONS, TillReminder } from '../utils/tillReminder';

const BUTTON =
  'min-h-[44px] px-4 py-2 rounded-xl border border-line-strong bg-surface text-sm font-medium text-ink hover:bg-surface-hover transition-colors';

/** Switches for the reminder shown when Lidl Plus or Biedronka is opened. */
export const TillReminderCard: React.FC<{ state: TillReminderState }> = ({ state }) => {
  const { settings, allowed, installed, error } = state;
  return (
    <section className="bg-surface border border-line rounded-2xl p-5 space-y-3">
      <label className="flex items-center justify-between gap-4 min-h-[44px]">
        <span>
          <span className="block font-display text-base font-semibold text-ink">Przypomnienie przy kasie</span>
          <span className="block text-xs text-muted mt-0.5">
            Gdy otworzysz aplikację sklepu, a masz do niego ważny kupon, przyjdzie powiadomienie.
          </span>
        </span>
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={(e) => void state.setEnabled(e.target.checked)}
          className="w-6 h-6 shrink-0 accent-brand-ink"
        />
      </label>
      {error && <p className="text-xs font-medium text-danger">{error}</p>}

      {settings.enabled && (
        <div className="divide-y divide-line-soft border-t border-line-soft">
          {TILL_SHOPS.map(({ store, app, appName }) => (
            <label key={store} className="flex items-center justify-between gap-4 min-h-[48px] py-1.5">
              <span>
                <span className="block text-sm font-medium text-ink">{store}</span>
                <span className="block text-xs text-muted">
                  Aplikacja {appName}
                  {allowed !== null && !installed.includes(app) && ': nie ma jej na tym telefonie'}
                </span>
              </span>
              <input
                type="checkbox"
                checked={!settings.muted.includes(store)}
                onChange={(e) => state.setStore(store, e.target.checked)}
                className="w-6 h-6 shrink-0 accent-brand-ink"
              />
            </label>
          ))}
          <label className="flex items-center justify-between gap-4 min-h-[48px] py-1.5">
            <span>
              <span className="block text-sm font-medium text-ink">Przypomnij jeszcze raz przy wyjściu</span>
              <span className="block text-xs text-muted">
                Gdy wyjdziesz z aplikacji sklepu lub zgasisz ekran, a kupon nadal jest aktywny.
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.onLeave}
              onChange={(e) => state.setOnLeave(e.target.checked)}
              className="w-6 h-6 shrink-0 accent-brand-ink"
            />
          </label>
        </div>
      )}

      {settings.enabled && (
        <div className="space-y-2">
          <p id="till-vibration" className="text-sm font-medium text-ink">
            Wibracja
          </p>
          <div role="group" aria-labelledby="till-vibration" className="flex p-1 rounded-xl bg-track">
            {TILL_VIBRATIONS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={settings.vibration === value}
                onClick={() => state.setVibration(value)}
                className={`flex-1 min-h-[44px] px-1 rounded-lg text-xs font-medium transition-colors ${
                  settings.vibration === value ? 'bg-segment text-ink shadow-xs' : 'text-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">Zwykła działa według ustawień telefonu.</p>
        </div>
      )}

      {settings.enabled && allowed && (
        <p className="flex items-center gap-2 text-xs font-medium text-brand-ink">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          Zgoda jest włączona, przypomnienia działają.
        </p>
      )}

      {settings.enabled && allowed === false && (
        <div className="rounded-xl bg-warn-soft border border-warn-line text-warn text-xs leading-relaxed p-3.5 space-y-2.5">
          <p className="font-semibold">Został jeszcze jeden krok: zgoda w telefonie</p>
          <p>
            W ustawieniach ułatwień dostępu znajdź „Kaucjusz: kupony przy kasie” (na Samsungu w „Zainstalowane
            aplikacje”) i włącz. Kaucjusz dowie się tylko, że otwarto jedną z tych aplikacji albo ekran główny. Nie widzi ich treści.
          </p>
          <button type="button" onClick={() => void TillReminder.openAccessibilitySettings()} className={BUTTON}>
            Otwórz ułatwienia dostępu
          </button>
          <p className="font-semibold pt-1">Widzisz „Aplikacja nie otrzymała dostępu”?</p>
          <p>
            Android blokuje tak aplikacje spoza Sklepu Play. Odblokowujesz to raz:
          </p>
          <ol className="list-decimal pl-4 space-y-1">
            <li>Zamknij komunikat, wróć tutaj i dotknij „Informacje o aplikacji”.</li>
            <li>
              Dotknij ⋮ w prawym górnym rogu i wybierz „Zezwól na ustawienia z ograniczeniami”. Ta opcja pojawia się
              dopiero po komunikacie.
            </li>
            <li>Wróć tutaj, otwórz ułatwienia dostępu i włącz przełącznik jeszcze raz.</li>
          </ol>
          <button type="button" onClick={() => void TillReminder.openAppInfo()} className={BUTTON}>
            Informacje o aplikacji
          </button>
        </div>
      )}

      {!settings.enabled && allowed && (
        <p className="text-xs text-muted leading-relaxed">
          Wyłączone. Zgoda w telefonie nadal jest włączona, cofniesz ją w{' '}
          <button
            type="button"
            onClick={() => void TillReminder.openAccessibilitySettings()}
            className="font-medium text-brand-ink underline"
          >
            ułatwieniach dostępu
          </button>
          .
        </p>
      )}
    </section>
  );
};
