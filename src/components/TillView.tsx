import React, { useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { useAutoAnswer } from '../hooks/useAutoAnswer';
import { useFlipBack } from '../hooks/useFlipBack';
import { useKeepAwake } from '../hooks/useKeepAwake';
import { useShortHold } from '../hooks/useShortHold';
import type { Voucher } from '../types/voucher';
import { isAutoRedeemOn, isFlipQuestionOn } from '../utils/flipSetting';
import { formatPLN } from '../utils/voucherParser';
import { BarcodeCanvas } from './BarcodeCanvas';

interface TillViewProps {
  voucher: Voucher;
  /** Asks whether the voucher was accepted, with the code still ready for another try */
  asking: boolean;
  onFlipBack: () => void;
  onNotYet: () => void;
  onClose: () => void;
  onRedeem: () => void;
}

/** Full-screen code for the till; always white for the scanner, and the screen stays on. */
export const TillView: React.FC<TillViewProps> = ({
  voucher,
  asking,
  onFlipBack,
  onNotYet,
  onClose,
  onRedeem,
}) => {
  useKeepAwake();
  const { isScreenDown, wasTurnedSince } = useFlipBack(isFlipQuestionOn(), onFlipBack);
  const [auto] = useState(isAutoRedeemOn);
  const secondsLeft = useAutoAnswer(asking && auto && voucher.status === 'active', isScreenDown, onRedeem);
  // A finger on the screen of a phone laid on a scanner only holds the phone
  const holdProps = useShortHold((pressedAt) => {
    if (!wasTurnedSince(pressedAt)) onClose();
  });

  return (
    <div
      {...holdProps}
      role="dialog"
      data-theme="light"
      aria-modal="true"
      aria-label={`Kod do kasy: ${voucher.store}`}
      className="fixed inset-0 z-50 bg-surface text-ink flex flex-col select-none"
      style={{
        paddingTop: 'var(--inset-top)',
        paddingBottom: 'max(1rem, var(--inset-bottom))',
      }}
    >
      <div className="flex items-center justify-between gap-3 pl-5 pr-3 py-3">
        <div className="min-w-0">
          <p className="text-base font-semibold truncate">{voucher.store}</p>
          <p className="font-display text-2xl font-bold tabular-nums">{formatPLN(voucher.amount)}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Zamknij kod"
          className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-muted hover:bg-surface-hover"
        >
          <X className="w-6 h-6" />
        </button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3">
        <BarcodeCanvas
          code={voucher.code}
          format={voucher.format}
          height={Math.min(220, Math.round(window.innerHeight * 0.3))}
          qrSize="min(92vw, 58vh)"
          displayValue={false}
        />
        <p className="px-5 text-center font-mono text-sm break-all">{voucher.code}</p>
        <p className="px-5 text-center text-xs text-muted">Przytrzymaj chwilę ekran, aby zamknąć</p>
      </div>

      {voucher.status === 'active' && asking && (
        <div role="group" aria-labelledby="till-asking" className="px-5 pt-3 w-full sm:max-w-md mx-auto">
          <h2 id="till-asking" role="status" className="text-center font-display text-lg font-bold">
            Kasa przyjęła kupon?
          </h2>
          <p className="mb-3 text-center text-xs text-muted">
            {auto && `Bez odpowiedzi oznaczę go za ${secondsLeft} s`}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onNotYet}
              className="flex-1 min-h-[52px] px-2 rounded-xl border border-line-strong text-sm font-medium hover:bg-surface-hover"
            >
              Jeszcze nie
            </button>
            <button
              type="button"
              onClick={onRedeem}
              className="flex-[1.4] inline-flex items-center justify-center gap-2 min-h-[52px] px-2 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-hover whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Tak, wykorzystany</span>
            </button>
          </div>
        </div>
      )}

      {voucher.status === 'active' && !asking && (
        <div className="px-5 pt-3">
          <button
            type="button"
            onClick={onRedeem}
            className="w-full sm:max-w-md mx-auto flex items-center justify-center gap-2 min-h-[52px] rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-hover"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Oznacz jako zrealizowany</span>
          </button>
        </div>
      )}
    </div>
  );
};
