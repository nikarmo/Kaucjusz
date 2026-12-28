import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { Voucher } from '../types/voucher';
import { formatPLN } from '../utils/voucherParser';

interface TillQuestionProps {
  voucher: Voucher;
  onAccepted: () => void;
  onNotYet: () => void;
}

/** Asked after the till code is closed, so that a used voucher is not left active. */
export const TillQuestion: React.FC<TillQuestionProps> = ({ voucher, onAccepted, onNotYet }) => (
  <div
    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs"
    role="dialog"
    aria-modal="true"
    aria-labelledby="till-question-title"
  >
    <div className="w-full sm:max-w-md sheet-safe bg-surface rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-y-auto">
      <div className="px-5 pt-6 pb-5 space-y-5">
        <div className="text-center">
          <h2 id="till-question-title" className="font-display text-xl font-bold text-ink">
            Kasa przyjęła kupon?
          </h2>
          <p className="mt-1 text-sm text-muted">
            {voucher.store} · {formatPLN(voucher.amount)}
          </p>
        </div>
        <div className="space-y-2">
          <button
            type="button"
            onClick={onAccepted}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[52px] px-4 py-2.5 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-hover transition-colors"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Tak, wykorzystany</span>
          </button>
          <button
            type="button"
            onClick={onNotYet}
            className="w-full min-h-[52px] px-4 py-2.5 rounded-xl border border-line-strong text-sm font-medium text-ink hover:bg-surface-hover transition-colors"
          >
            Jeszcze nie
          </button>
        </div>
      </div>
    </div>
  </div>
);
