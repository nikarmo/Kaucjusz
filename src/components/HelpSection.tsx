import { Capacitor } from '@capacitor/core';
import React, { useState } from 'react';
import { APP_VERSION_INFO } from '../lib/appVersion';
import { isCounterOn, setCounterOn } from '../utils/openCounter';

/** Opens the form from .github/ISSUE_TEMPLATE/problem.yml with the version filled in. */
function reportUrl(): string {
  const where = Capacitor.isNativePlatform() ? 'APK' : 'strona';
  const query = new URLSearchParams({ template: 'problem.yml', wersja: `${APP_VERSION_INFO.label}, ${where}` });
  return `https://github.com/nikarmo/Kaucjusz/issues/new?${query}`;
}

const CounterSwitch: React.FC = () => {
  const [on, setOn] = useState(isCounterOn);
  return (
    <label className="mt-3 flex items-center justify-between gap-4 min-h-[48px]">
      <span>
        <span className="block text-sm font-medium text-ink">Liczenie otwarć strony</span>
        <span className="block text-xs text-muted leading-relaxed">
          Najwyżej raz dziennie wysyła do licznika GoatCounter „ktoś otworzył Kaucjusza”, bez identyfikatora i
          bez Twoich kuponów.
        </span>
      </span>
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          setCounterOn(e.target.checked);
          setOn(e.target.checked);
        }}
        className="w-6 h-6 shrink-0 accent-brand-ink"
      />
    </label>
  );
};

export const HelpSection: React.FC = () => (
  <section className="bg-surface border border-line rounded-2xl p-5 space-y-4">
    <div>
      <h2 className="font-display text-base font-semibold text-ink">Prywatność</h2>
      <ul className="mt-2 list-disc pl-4 space-y-1.5 text-xs text-muted leading-relaxed">
        <li>Kupony zostają na tym urządzeniu. Nie ma konta, reklam ani śledzenia osób.</li>
        <li>Zdjęcia paragonów odczytuje sam telefon, nie żaden serwer. Kaucjusz ich nie przechowuje.</li>
        <li>Kupon trafia do kogoś innego tylko wtedy, gdy go udostępnisz.</li>
        {Capacitor.isNativePlatform() && (
          <>
            <li>Aplikacja łączy się z GitHubem, żeby sprawdzić, czy jest nowa wersja.</li>
            <li>Android może dołączyć kupony do kopii zapasowej telefonu na Twoim koncie Google.</li>
          </>
        )}
      </ul>
      {!Capacitor.isNativePlatform() && <CounterSwitch />}
    </div>
    <div className="border-t border-line-soft pt-4">
      <h2 className="font-display text-base font-semibold text-ink">Coś nie działa?</h2>
      <p className="mt-1 text-xs text-muted leading-relaxed">
        Zgłoszenia są publiczne i wymagają konta na GitHubie. Na zdjęciach zasłoń kod kreskowy i numer kuponu, bo każdy
        mógłby go użyć.
      </p>
      <a
        href={reportUrl()}
        target="_blank"
        rel="noreferrer"
        className="mt-3 inline-flex items-center min-h-[48px] px-4 rounded-xl border border-line-strong bg-surface text-sm font-medium text-ink hover:bg-surface-hover transition-colors"
      >
        Zgłoś problem
      </a>
    </div>
  </section>
);
