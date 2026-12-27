import React, { useState } from 'react';
import { CheckCircle2, ChevronDown } from 'lucide-react';
import type { TillReminderState } from '../hooks/useTillReminder';
import { DelayPicker } from './DelayPicker';
import { TILL_SHOPS, TILL_VIBRATIONS, TillReminder } from '../utils/tillReminder';

const BUTTON =
  'min-h-[44px] px-4 py-2 rounded-xl border border-line-strong bg-surface text-sm font-medium text-ink hover:bg-surface-hover transition-colors';

interface ChoiceProps<T> {
  labelledBy: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

function Choice<T extends string | number>({ labelledBy, options, value, onChange }: ChoiceProps<T>) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="flex p-1 rounded-xl bg-track">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`flex-1 min-h-[44px] px-1 rounded-lg text-xs font-medium transition-colors ${
            value === option.value ? 'bg-segment text-ink shadow-xs' : 'text-muted'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Switches for the reminder shown when a shop's app is opened. */
export const TillReminderCard: React.FC<{ state: TillReminderState }> = ({ state }) => {
  const { settings, allowed, installed, samsung, error } = state;
  const [open, setOpen] = useState(false);
  // Until the phone answers which apps it has, nothing is hidden
  const shown = TILL_SHOPS.filter((s) => allowed === null || installed.includes(s.app));
  const missing = TILL_SHOPS.filter((s) => !shown.includes(s));
  const active = shown.filter((s) => !settings.muted.includes(s.store));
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
        <div className="space-y-2 border-t border-line-soft pt-3">
          <p id="till-vibration" className="text-sm font-medium text-ink">
            Wibracja
          </p>
          <Choice
            labelledBy="till-vibration"
            options={TILL_VIBRATIONS}
            value={settings.vibration}
            onChange={state.setVibration}
          />
          <p className="text-xs text-muted">Zwykła działa według ustawień telefonu.</p>
        </div>
      )}

      {settings.enabled && (
        <div className="divide-y divide-line-soft border-t border-line-soft">
          <div>
            <label className="flex items-center justify-between gap-4 min-h-[48px] py-1.5">
              <span>
                <span className="block text-sm font-medium text-ink">Przypomnij jeszcze raz po wyłączeniu</span>
                <span className="block text-xs text-muted">
                  Gdy wyłączysz aplikację sklepu lub zgasisz ekran, a kupon nadal jest aktywny.
                </span>
              </span>
              <input
                type="checkbox"
                checked={settings.onLeave}
                onChange={(e) => state.setOnLeave(e.target.checked)}
                className="w-6 h-6 shrink-0 accent-brand-ink"
              />
            </label>
            {settings.onLeave && (
              <div className="pb-3 space-y-2">
                <DelayPicker
                  label="Ile czasu od wyłączenia?"
                  value={settings.leaveDelay}
                  onChange={state.setLeaveDelay}
                />
                {settings.leaveDelay > 0 && (
                  <p className="text-xs text-muted">Powrót do aplikacji sklepu przerywa odliczanie. Gdy otworzysz Kaucjusza, ruszy ono od nowa po wyjściu z niego.</p>
                )}
              </div>
            )}
          </div>
          {shown.length > 0 && (
            <div className="flex items-center justify-between gap-4">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className="flex-1 min-h-[52px] py-1.5 flex items-center justify-between gap-2 text-left"
              >
                <span>
                  <span className="block text-sm font-medium text-ink">Wszystkie sklepy</span>
                  <span className="block text-xs text-muted">
                    {active.length} z {shown.length} włączone
                  </span>
                </span>
                <ChevronDown className={`w-5 h-5 shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
              </button>
              <input
                type="checkbox"
                aria-label="Wszystkie sklepy"
                ref={(box) => {
                  if (box) box.indeterminate = active.length > 0 && active.length < shown.length;
                }}
                checked={active.length === shown.length}
                onChange={() =>
                  state.setStores(
                    shown.map((s) => s.store),
                    active.length < shown.length
                  )
                }
                className="w-6 h-6 shrink-0 accent-brand-ink"
              />
            </div>
          )}
          {open &&
            shown.map(({ store, appName }) => (
            <label
              key={store}
              className="flex items-center justify-between gap-4 min-h-[48px] py-1.5 pl-4"
            >
              <span>
                <span className="block text-sm font-medium text-ink">{store}</span>
                <span className="block text-xs text-muted">Aplikacja {appName}</span>
              </span>
              <input
                type="checkbox"
                checked={!settings.muted.includes(store)}
                onChange={(e) => state.setStores([store], e.target.checked)}
                className="w-6 h-6 shrink-0 accent-brand-ink"
              />
            </label>
          ))}
          {shown.length === 0 && (
            <p className="py-3 text-sm text-ink">Nie masz na telefonie aplikacji żadnego z obsługiwanych sklepów.</p>
          )}
          {(open || shown.length === 0) && missing.length > 0 && (
            <details className="text-xs text-muted">
              <summary className="min-h-[44px] flex items-center cursor-pointer font-medium text-brand-ink">
                Pokaż sklepy bez aplikacji na telefonie ({missing.length})
              </summary>
              <p className="pb-3 leading-relaxed">
                {missing.map((s) => (s.store === s.appName ? s.store : `${s.store} (${s.appName})`)).join(', ')}. Po
                zainstalowaniu aplikacji sklep sam pojawi się na liście.
              </p>
            </details>
          )}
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
            W ustawieniach ułatwień dostępu znajdź „Kaucjusz: kupony przy kasie”{samsung && ' (w „Zainstalowane aplikacje”)'} i włącz. Kaucjusz dowie się tylko, że otwarto jedną z tych aplikacji albo ekran główny. Nie widzi ich treści.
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

      {samsung && settings.enabled && allowed === false && (
        <details className="text-xs text-muted border-t border-line-soft">
          <summary className="min-h-[44px] flex items-center cursor-pointer font-medium text-brand-ink">
            Nie chcesz dawać zgody? Użyj procedury Samsunga
          </summary>
          <div className="pb-1 space-y-2 leading-relaxed">
            <p>Telefon może sam otwierać Kaucjusza razem z aplikacją sklepu:</p>
            <ol className="list-decimal pl-4 space-y-1">
              <li>Otwórz Ustawienia → „Tryby i procedury” → „Procedury” i dotknij +.</li>
              <li>W „Jeśli” wybierz otwarcie aplikacji i zaznacz aplikacje sklepów.</li>
              <li>W „Wtedy” wybierz otwarcie aplikacji i wskaż Kaucjusza.</li>
              <li>Zapisz i wyłącz przypomnienie w tej karcie, żeby nie działały oba naraz.</li>
            </ol>
            <p>
              Procedura nie wie, czy masz kupon, więc otworzy Kaucjusza za każdym razem. Nazwy w menu mogą się trochę różnić.
            </p>
          </div>
        </details>
      )}
    </section>
  );
};
