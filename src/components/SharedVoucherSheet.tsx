import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { AlertTriangle, Copy, Download, Smartphone, X } from 'lucide-react';
import { isIOSDevice, isStandalone } from '../utils/platform';
import { buildAppIntentUrl, buildVoucherLink, type SharedVoucher } from '../utils/voucherLink';
import { formatPLN, getStorePreset, getVoucherExpiryInfo } from '../utils/voucherParser';
import { BarcodeCanvas } from './BarcodeCanvas';

interface SharedVoucherSheetProps {
  voucher: SharedVoucher;
  alreadySaved: boolean;
  onSave: () => void;
  onClose: () => void;
}

/**
 * iOS always opens links in the browser, whose storage is separate from the home screen
 * app, so there the voucher can only be carried over by the clipboard.
 */
const CopyToHomeScreenApp: React.FC<{ voucher: SharedVoucher }> = ({ voucher }) => {
  const [result, setResult] = useState<'copied' | 'failed'>();
  const statusRef = useRef<HTMLParagraphElement>(null);
  // On a small screen the instruction is below the edge
  useEffect(() => {
    if (result) statusRef.current?.scrollIntoView({ block: 'end' });
  }, [result]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(buildVoucherLink(voucher));
      setResult('copied');
    } catch {
      setResult('failed');
    }
  };
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => void copy()}
        className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-line-strong text-sm font-medium text-ink hover:bg-surface-hover transition-colors"
      >
        <Copy className="w-4 h-4 text-muted shrink-0" />
        <span>Skopiuj do apki Kaucjusz</span>
      </button>
      <p ref={statusRef} role="status" className="text-xs text-muted leading-relaxed text-center">
        {result === 'copied' ? (
          <span className="font-medium text-brand-ink">
            Skopiowano. Otwórz Kaucjusza z ekranu początkowego i wybierz Skanuj → Wpisz kod → Wklej link.
          </span>
        ) : result === 'failed' ? (
          'Nie udało się skopiować. Skopiuj link z wiadomości i wklej go w apce.'
        ) : (
          'Masz Kaucjusza na ekranie początkowym? Ma osobną listę kuponów, więc zapis tutaj się w nim nie pokaże.'
        )}
      </p>
    </div>
  );
};

/** Preview of a voucher opened from a link; nothing is saved without a tap. */
export const SharedVoucherSheet: React.FC<SharedVoucherSheetProps> = ({
  voucher,
  alreadySaved,
  onSave,
  onClose,
}) => {
  const preset = getStorePreset(voucher.store);
  const expiry = getVoucherExpiryInfo(voucher);
  const canOpenApp = !Capacitor.isNativePlatform() && /android/i.test(navigator.userAgent);
  const isIOSBrowser = isIOSDevice(navigator.userAgent, navigator.maxTouchPoints) && !isStandalone();
  const warning = alreadySaved
    ? 'Masz już ten kupon w portfelu.'
    : expiry.state === 'expired'
    ? `Termin ważności minął (${expiry.shortDate}).`
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shared-voucher-title"
    >
      <div className="w-full sm:max-w-md sheet-safe bg-surface rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0"
              style={{ backgroundColor: preset.accentBg, color: preset.accentText }}
            >
              {preset.short}
            </div>
            <div className="min-w-0">
              <h2 id="shared-voucher-title" className="text-base font-semibold text-ink truncate">
                {voucher.store}
              </h2>
              <p className="text-xs text-muted">Ktoś udostępnił Ci kupon</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-muted hover:bg-surface-hover transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {warning && (
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border bg-warn-soft border-warn-line text-warn text-xs font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{warning}</span>
            </div>
          )}
          <div className="text-center">
            <p className="text-xs font-medium text-muted">Kwota zwrotu</p>
            <p className="mt-1 font-display text-4xl font-bold tabular-nums text-ink">
              {formatPLN(voucher.amount)}
            </p>
            <p className="mt-2 text-sm text-muted">Ważny do: {expiry.detailStatus}</p>
          </div>
          <div className="border border-line-strong rounded-2xl p-3 bg-surface">
            <BarcodeCanvas code={voucher.code} format={voucher.format} height={92} />
          </div>
          <p className="text-xs text-muted text-center">
            Kupon można zrealizować tylko raz. Upewnij się, że osoba, która go wysłała, już go nie użyje.
          </p>
          <button
            type="button"
            onClick={alreadySaved ? onClose : onSave}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2.5 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-hover transition-colors"
          >
            {!alreadySaved && <Download className="w-4 h-4 shrink-0" />}
            <span>{alreadySaved ? 'Zamknij' : 'Zapisz u siebie'}</span>
          </button>
          {canOpenApp && (
            <a
              href={buildAppIntentUrl(voucher)}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-line-strong text-sm font-medium text-ink hover:bg-surface-hover transition-colors"
            >
              <Smartphone className="w-4 h-4 text-muted shrink-0" />
              <span>Otwórz w zainstalowanej aplikacji</span>
            </a>
          )}
          {isIOSBrowser && <CopyToHomeScreenApp voucher={voucher} />}
        </div>
      </div>
    </div>
  );
};
