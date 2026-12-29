import React, { useState } from 'react';
import { useFlipBack } from '../hooks/useFlipBack';
import {
  AUTO_SECONDS,
  type AutoCase,
  getAutoSeconds,
  isAutoRedeemOn,
  isFlipQuestionOn,
  onIOS,
  requestMotionAccess,
  saveAutoRedeem,
  saveFlipQuestion,
  saveAutoSeconds,
} from '../utils/flipSetting';
import { SensorRecorder } from './SensorRecorder';

const SecondsPicker: React.FC<{ which: AutoCase; label: string }> = ({ which, label }) => {
  const [value, setValue] = useState(() => getAutoSeconds(which));
  return (
    <div className="space-y-1.5">
      <p id={`auto-${which}`} className="text-sm font-medium text-ink">
        {label}
      </p>
      <div role="group" aria-labelledby={`auto-${which}`} className="flex p-1 rounded-xl bg-track">
        {AUTO_SECONDS.map((seconds) => (
          <button
            key={seconds}
            type="button"
            aria-pressed={value === seconds}
            onClick={() => {
              saveAutoSeconds(which, seconds);
              setValue(seconds);
            }}
            className={`flex-1 min-h-[44px] px-2 rounded-lg text-sm font-medium tabular-nums transition-colors ${
              value === seconds ? 'bg-segment text-ink shadow-xs' : 'text-muted'
            }`}
          >
            {seconds} s
          </button>
        ))}
      </div>
    </div>
  );
};

/** Turns on the question asked after the phone is picked up from a till scanner. */
export const FlipQuestionCard: React.FC = () => {
  const [on, setOn] = useState(isFlipQuestionOn);
  const [auto, setAuto] = useState(isAutoRedeemOn);
  const [error, setError] = useState('');
  const [worked, setWorked] = useState(false);
  // After a restart iOS gives no readings until the next permission
  const [canTry, setCanTry] = useState(!onIOS());
  useFlipBack(on, () => setWorked(true));

  const change = async (next: boolean) => {
    setError('');
    setWorked(false);
    // Asked before anything else, because iOS wants it to be the direct effect of a tap
    if (next && !(await requestMotionAccess())) {
      setError('iPhone nie dał zgody na czujnik ruchu. Zamknij całkiem Kaucjusza, otwórz go i spróbuj jeszcze raz.');
      return;
    }
    saveFlipQuestion(next);
    if (next) setCanTry(true);
    setOn(next);
  };

  return (
    <section className="bg-surface border border-line rounded-2xl p-5 space-y-2">
      <label className="flex items-center justify-between gap-4 min-h-[44px]">
        <span>
          <span className="block font-display text-base font-semibold text-ink">
            Pytanie po podniesieniu z czytnika
          </span>
          <span className="block text-xs text-muted mt-0.5">
            Gdy położysz telefon z kodem ekranem w dół i go podniesiesz, Kaucjusz zapyta, czy kasa przyjęła kupon.
          </span>
        </span>
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => void change(e.target.checked)}
          className="w-6 h-6 shrink-0 accent-brand-ink"
        />
      </label>
      {onIOS() && (
        <p className="text-xs text-muted">
          iPhone poprosi o zgodę na czujnik ruchu. Może zapytać ponownie, gdy po ponownym otwarciu apki pokażesz kod.
        </p>
      )}
      {on && canTry && (
        <p role="status" className={`text-xs ${worked ? 'font-medium text-brand-ink' : 'text-muted'}`}>
          {worked
            ? 'Działa, podniesienie telefonu zostało wykryte.'
            : 'Wypróbuj teraz: połóż telefon ekranem w dół na sekundę i podnieś.'}
        </p>
      )}
      {error && <p className="text-xs font-medium text-danger">{error}</p>}
      {on && (
        <label className="flex items-center justify-between gap-4 min-h-[48px] border-t border-line-soft pt-3 pb-1">
          <span>
            <span className="block text-sm font-medium text-ink">Oznaczaj automatycznie</span>
            <span className="block text-xs text-muted">
              Od razu pokaże się następny kod z tego sklepu, a ten po chwili sam trafi do użytych. Pomyłkę
              cofnie „Cofnij”. Sprawdzaj kwotę na kasie, bo Kaucjusz jej nie widzi.
            </span>
          </span>
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => {
              saveAutoRedeem(e.target.checked);
              setAuto(e.target.checked);
            }}
            className="w-6 h-6 shrink-0 accent-brand-ink"
          />
        </label>
      )}
      {on && auto && (
        <div className="space-y-3 pb-2">
          <SecondsPicker which="next" label="Gdy czeka następny kupon, oznacz po" />
          <SecondsPicker which="last" label="Ostatni lub jedyny kupon oznacz po" />
          <p className="text-xs text-muted">Tyle masz czasu, żeby dotknąć „Kasa nie przyjęła”.</p>
        </div>
      )}
      <SensorRecorder />
    </section>
  );
};
