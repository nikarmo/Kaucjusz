import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { clampLeaveDelay, formatDelay } from '../utils/tillReminder';

const PRESETS = [0, 10, 20, 30, 60, 120];
const HOLD_MS = 400;
const REPEAT_MS = 80;
/** After this many repeats a held button moves by 5 seconds */
const FASTER_AFTER = 20;
const SAVE_AFTER_MS = 200;

interface StepButtonProps {
  label: string;
  icon: typeof Plus;
  onStep: (size: number) => void;
}

/** One second per tap; held down, it keeps going. */
const StepButton: React.FC<StepButtonProps> = ({ label, icon: Icon, onStep }) => {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);

  const start = () => {
    held.current = false;
    let repeats = 0;
    const repeat = () => {
      held.current = true;
      onStep(++repeats > FASTER_AFTER ? 5 : 1);
      timer.current = setTimeout(repeat, REPEAT_MS);
    };
    stop();
    timer.current = setTimeout(repeat, HOLD_MS);
  };

  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        // The click that ends a hold is not another step
        if (!held.current) onStep(1);
        held.current = false;
      }}
      className="w-14 h-12 shrink-0 flex items-center justify-center rounded-xl border border-line-strong bg-surface-alt text-ink select-none touch-manipulation active:bg-surface-hover transition-colors"
    >
      <Icon className="w-5 h-5" />
    </button>
  );
};

interface DelayPickerProps {
  label: string;
  value: number;
  onChange: (seconds: number) => void;
}

/** Common delays in one tap, any other to the second. */
export const DelayPicker: React.FC<DelayPickerProps> = ({ label, value, onChange }) => {
  const [shown, setShown] = useState(value);
  const save = useRef(() => {});
  save.current = () => {
    if (shown !== value) onChange(shown);
  };

  // Saved once the value settles, or when the picker disappears before that
  useEffect(() => {
    const timer = setTimeout(() => save.current(), SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [shown]);
  useEffect(() => () => save.current(), []);

  const step = (seconds: number) => setShown((s) => clampLeaveDelay(s + seconds));

  return (
    <div role="group" aria-label={label} className="space-y-3 pt-1">
      <p className="text-sm font-medium text-ink">{label}</p>
      <div className="flex items-center justify-between gap-3">
        <StepButton label="Sekunda mniej" icon={Minus} onStep={(size) => step(-size)} />
        <output aria-live="polite" className="font-mono tabular-nums text-xl font-semibold text-ink">
          {shown === 0 ? formatDelay(0) : `po ${formatDelay(shown)}`}
        </output>
        <StepButton label="Sekunda więcej" icon={Plus} onStep={step} />
      </div>
      <div className="grid grid-cols-3 gap-2">
        {PRESETS.map((seconds) => (
          <button
            key={seconds}
            type="button"
            aria-pressed={shown === seconds}
            onClick={() => setShown(seconds)}
            className={`min-h-[48px] px-2 rounded-xl border text-sm font-medium transition-colors ${
              shown === seconds
                ? 'border-brand-ink bg-segment text-ink'
                : 'border-line bg-surface-alt text-muted'
            }`}
          >
            {formatDelay(seconds)}
          </button>
        ))}
      </div>
    </div>
  );
};
