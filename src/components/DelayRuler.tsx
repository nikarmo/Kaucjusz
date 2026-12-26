import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clampLeaveDelay, formatDelay, MAX_LEAVE_DELAY } from '../utils/tillReminder';

const SECOND_PX = 10;
const SAVE_AFTER_MS = 200;
const SECONDS = Array.from({ length: MAX_LEAVE_DELAY + 1 }, (_, s) => s);
const KEYS: Record<string, number> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 10,
  PageDown: -10,
  Home: -MAX_LEAVE_DELAY,
  End: MAX_LEAVE_DELAY,
};

const mark = (s: number) => (s < 60 ? String(s) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

interface DelayRulerProps {
  label: string;
  value: number;
  onChange: (seconds: number) => void;
}

/** Ruler dragged under a fixed pointer: labels every 10 seconds, stops at every second. */
export const DelayRuler: React.FC<DelayRulerProps> = ({ label, value, onChange }) => {
  const scroller = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(value);
  const save = useRef(() => {});
  save.current = () => {
    if (shown !== value) onChange(shown);
  };

  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = value * SECOND_PX;
    // Later the ruler leads and the value follows
  }, []);

  // Saved once the ruler stops, or when it disappears before that
  useEffect(() => {
    const timer = setTimeout(() => save.current(), SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [shown]);
  useEffect(() => () => save.current(), []);

  const moveTo = (seconds: number, behavior: ScrollBehavior) =>
    scroller.current?.scrollTo({ left: clampLeaveDelay(seconds) * SECOND_PX, behavior });

  return (
    <div>
      <p className="text-center font-mono tabular-nums text-lg font-semibold text-ink">{formatDelay(shown)}</p>
      <div className="relative mt-1 rounded-xl bg-track overflow-hidden">
        <div
          ref={scroller}
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={MAX_LEAVE_DELAY}
          aria-valuenow={shown}
          aria-valuetext={formatDelay(shown)}
          onScroll={(e) => setShown(clampLeaveDelay(Math.round(e.currentTarget.scrollLeft / SECOND_PX)))}
          onClick={(e) => {
            const seconds = (e.target as HTMLElement).dataset.seconds;
            if (seconds) moveTo(Number(seconds), 'smooth');
          }}
          onKeyDown={(e) => {
            if (!(e.key in KEYS)) return;
            e.preventDefault();
            moveTo(shown + KEYS[e.key], 'auto');
          }}
          className="ruler flex h-16 overflow-x-auto overscroll-x-contain snap-x snap-mandatory cursor-pointer"
        >
          <span className="shrink-0" style={{ width: `calc(50% - ${SECOND_PX / 2}px)` }} />
          {SECONDS.map((s) => (
            <span
              key={s}
              className="relative shrink-0 snap-center flex justify-center"
              style={{ width: SECOND_PX }}
            >
              <span className={`w-px mt-2 bg-muted ${s % 10 === 0 ? 'h-5' : s % 5 === 0 ? 'h-3.5' : 'h-2 opacity-60'}`} />
              {s % 10 === 0 && (
                <span
                  data-seconds={s}
                  className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-14 flex items-end justify-center pb-2 text-xs font-medium tabular-nums text-muted"
                >
                  {mark(s)}
                </span>
              )}
            </span>
          ))}
          <span className="shrink-0" style={{ width: `calc(50% - ${SECOND_PX / 2}px)` }} />
        </div>
        <span className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-0.5 h-8 rounded-b bg-brand-ink" />
      </div>
    </div>
  );
};
