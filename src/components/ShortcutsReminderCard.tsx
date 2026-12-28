import { ChevronDown } from 'lucide-react';
import React from 'react';

/** iOS tells no app which others are opened, but its own Shortcuts can remind about vouchers. */
export const ShortcutsReminderCard: React.FC = () => (
  <section className="bg-surface border border-line rounded-2xl p-5 space-y-2">
    <h2 className="font-display text-base font-semibold text-ink">Przypomnienie przy kasie</h2>
    <p className="text-xs text-muted">
      Kaucjusz nie widzi, kiedy otwierasz apkę sklepu, ale iPhone może przypomnieć o kuponach za niego. Ustawiasz to
      raz, w apce <strong>Skróty</strong> od Apple.
    </p>
    <details className="group text-xs text-muted border-t border-line-soft">
      <summary className="cursor-pointer flex items-center justify-between min-h-[44px] font-medium text-brand-ink">
        Jak to ustawić
        <ChevronDown className="w-5 h-5 shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 pb-1 leading-relaxed">
        <ol className="space-y-2 list-decimal list-outside pl-5">
          <li>
            Otwórz apkę <strong>Skróty</strong> i wybierz na dole <strong>Automatyzacja</strong>.
          </li>
          <li>
            Dotknij <strong>+</strong> i wybierz <strong>Aplikacja</strong>.
          </li>
          <li>
            Zaznacz apki sklepów, np. Lidl Plus i Biedronka, oraz <strong>Jest otwierana</strong>.
          </li>
          <li>
            Wybierz <strong>Uruchamiaj natychmiast</strong>, żeby iPhone nie pytał za każdym razem, i dotknij{' '}
            <strong>Dalej</strong>.
          </li>
          <li>
            Wybierz <strong>Nowa pusta automatyzacja</strong> i dodaj czynność <strong>Pokaż powiadomienie</strong>.
          </li>
          <li>Wpisz treść, np. „Masz kupony z butelkomatu? Otwórz Kaucjusza”, i zatwierdź.</li>
        </ol>
        <p>
          Przypomnienie pojawi się przy każdym otwarciu tych apek, także gdy nie masz żadnego kuponu. Wyłączysz je w tym
          samym miejscu.
        </p>
        <p>Nazwy przycisków mogą się trochę różnić zależnie od wersji iOS.</p>
      </div>
    </details>
  </section>
);
