import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useAutoAnswer } from '../hooks/useAutoAnswer';

export interface TillQuestion {
  voucherId: string;
  /** Amount of the previous voucher, when the next one is already on the screen */
  previous?: string;
  /** Without an answer the voucher is marked as used after this many seconds */
  autoAfter?: number;
  onAccepted: () => void;
  onNotYet: () => void;
}

interface AcceptedQuestionProps {
  question: TillQuestion;
  isScreenDown: () => boolean;
}

/** Takes the place of the buttons under a code that has just been shown at a till. */
export const AcceptedQuestion: React.FC<AcceptedQuestionProps> = ({ question, isScreenDown }) => {
  const { previous, autoAfter, onAccepted, onNotYet } = question;
  const secondsLeft = useAutoAnswer(autoAfter, onAccepted, isScreenDown);

  return (
    <div role="group" aria-labelledby="accepted-question">
      <h2 id="accepted-question" role="status" className="text-center font-display text-lg font-bold text-ink">
        {previous ? 'Kasa przyjęła poprzedni?' : 'Kasa przyjęła kupon?'}
      </h2>
      {autoAfter && (
        <p className="text-center text-xs text-muted">
          {previous ? `Kupon ${previous} oznaczę` : 'Oznaczę go'} jako wykorzystany za {secondsLeft} s
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={onNotYet}
          className="flex-1 min-h-[52px] px-2 rounded-xl border border-line-strong text-sm font-medium text-ink hover:bg-surface-hover transition-colors"
        >
          {autoAfter ? 'Kasa nie przyjęła' : 'Jeszcze nie'}
        </button>
        <button
          type="button"
          onClick={onAccepted}
          className="flex-[1.2] inline-flex items-center justify-center gap-2 min-h-[52px] px-2 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-hover transition-colors whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Tak, wykorzystany</span>
        </button>
      </div>
    </div>
  );
};
