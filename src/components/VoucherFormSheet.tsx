import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, ImageUp, Loader2, Plus, Wand2, X } from 'lucide-react';
import type { ParsedBarcodeResult, Voucher } from '../types/voucher';
import { useSheetDrag } from '../hooks/useSheetDrag';
import { sanitizeBarcodeText } from '../utils/barcodeDecoder';
import { extractReceiptDataFromBlob } from '../utils/receiptOcr';
import {
  STORE_PRESETS,
  calculateExpiryDate,
  formatDateTimePL,
  formatPLN,
  getStorePreset,
  parseDepositBarcode,
} from '../utils/voucherParser';
import { BarcodeCanvas } from './BarcodeCanvas';

interface VoucherFormSheetProps {
  isOpen: boolean;
  initialScan?: ParsedBarcodeResult | null;
  editingVoucher?: Voucher | null;
  duplicateVoucher?: Voucher;
  onClose: () => void;
  onSave: (data: {
    code: string;
    format: string;
    store: string;
    amount: number;
    bottlesCount?: number;
    note?: string;
    scannedAt: string;
    expiresAt: string | null;
  }) => void;
}

function toDateTimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const FOUND_PREFIX = 'Rozpoznano: ';

/** Names the store also when it comes from the barcode, because the store buttons are further down */
function describeFound(store: string | undefined, amount: number | undefined): string {
  const found = [store, amount === undefined ? undefined : formatPLN(amount)].filter(Boolean).join(' · ');
  return found && `${FOUND_PREFIX}${found}`;
}

export const VoucherFormSheet: React.FC<VoucherFormSheetProps> = ({
  isOpen,
  initialScan,
  editingVoucher,
  duplicateVoucher,
  onClose,
  onSave,
}) => {
  const { sheetStyle, dragProps } = useSheetDrag(onClose);
  const [code, setCode] = useState('');
  const [format, setFormat] = useState('CODE_128');
  const [store, setStore] = useState('');
  const [customStore, setCustomStore] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [bottlesInput, setBottlesInput] = useState('');
  const [note, setNote] = useState('');
  const [dateInput, setDateInput] = useState('');
  const [expiresAtInput, setExpiresAtInput] = useState('');
  const [expiryFromOcr, setExpiryFromOcr] = useState(false);
  // Validity counts from the day the voucher was printed, when it is known
  const [issuedDate, setIssuedDate] = useState('');
  const [printedValidity, setPrintedValidity] = useState<number | undefined>();
  // Lidl (100 days) and Biedronka (120 days) extended their vouchers in autumn 2026;
  // older receipts still say 30
  const validityDays = store === 'Lidl' || store === 'Biedronka' ? undefined : printedValidity;
  const [formError, setFormError] = useState('');

  // OCR state
  const [ocrBusy, setOcrBusy] = useState(false);
  const [isOcrSlow, setIsOcrSlow] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<string>('');
  const storeSectionRef = useRef<HTMLDivElement | null>(null);
  const ocrFileInputRef = useRef<HTMLInputElement | null>(null);
  // Results of an older OCR run must not land in another voucher
  const ocrRunRef = useRef(0);
  const userTouchedStoreRef = useRef(false);
  const userTouchedAmountRef = useRef(false);
  const userTouchedBottlesRef = useRef(false);
  const userTouchedExpiryRef = useRef(false);

  const applyStoreValue = (name: string) => {
    const isPreset = STORE_PRESETS.some((s) => s.name === name);
    if (isPreset) {
      setStore(name);
      setCustomStore('');
    } else {
      setStore('Inny sklep');
      setCustomStore(name);
    }
  };

  const runReceiptOcr = async (
    blob: Blob,
    forceOverwrite = false,
    rotationDeg?: number
  ) => {
    const run = ++ocrRunRef.current;
    setOcrBusy(true);
    setOcrStatus('Odczytywanie sklepu i kwoty ze zdjęcia...');
    try {
      const res = await extractReceiptDataFromBlob(blob, rotationDeg);
      if (run !== ocrRunRef.current) return;

      // What the barcode says is more reliable than text read from a photo
      const fromCode = forceOverwrite ? null : initialScan;
      let foundStore = userTouchedStoreRef.current ? undefined : initialScan?.detectedStore;
      let foundAmount = fromCode?.detectedAmount;

      if (
        res.store &&
        (!fromCode?.detectedStore || fromCode.storeIsGuess) &&
        (forceOverwrite || !userTouchedStoreRef.current)
      ) {
        applyStoreValue(res.store);
        foundStore = res.store;
      }
      if (
        res.amount !== undefined &&
        fromCode?.detectedAmount === undefined &&
        (forceOverwrite || !userTouchedAmountRef.current)
      ) {
        setAmountInput(res.amount.toFixed(2).replace('.', ','));
        foundAmount = res.amount;
      }
      if (res.bottlesCount !== undefined && (forceOverwrite || !userTouchedBottlesRef.current)) {
        setBottlesInput(String(res.bottlesCount));
      }
      if (res.validityDays) setPrintedValidity(res.validityDays);
      if (res.expiryDate && (forceOverwrite || !userTouchedExpiryRef.current)) {
        setExpiresAtInput(res.expiryDate);
        setExpiryFromOcr(true);
      } else if (
        res.issuedDate &&
        !fromCode?.detectedIssuedDate &&
        (forceOverwrite || !userTouchedExpiryRef.current)
      ) {
        userTouchedExpiryRef.current = false;
        setExpiryFromOcr(false);
        setIssuedDate(res.issuedDate);
      }

      const isPhotoUseful = res.store !== undefined || res.amount !== undefined;
      if (isPhotoUseful || (!forceOverwrite && (foundStore || foundAmount !== undefined))) {
        setOcrStatus(describeFound(foundStore, foundAmount));
      } else if (forceOverwrite) {
        setOcrStatus('Nie udało się odczytać sklepu ani kwoty ze zdjęcia — wpisz je ręcznie.');
      } else {
        setOcrStatus('');
      }
    } catch {
      if (run !== ocrRunRef.current) return;
      setOcrStatus(forceOverwrite ? 'Nie udało się przeanalizować zdjęcia.' : '');
    } finally {
      if (run === ocrRunRef.current) setOcrBusy(false);
    }
  };

  useEffect(() => {
    ocrRunRef.current += 1;
    if (!isOpen) return;
    setFormError('');
    setOcrStatus('');
    setOcrBusy(false);
    setExpiryFromOcr(false);
    setIssuedDate(initialScan?.detectedIssuedDate ?? '');
    setPrintedValidity(undefined);
    userTouchedStoreRef.current = false;
    userTouchedAmountRef.current = false;
    userTouchedBottlesRef.current = false;
    userTouchedExpiryRef.current = false;

    if (editingVoucher) {
      setIssuedDate('');
      setPrintedValidity(undefined);
      setCode(editingVoucher.code);
      setFormat(editingVoucher.format);
      applyStoreValue(editingVoucher.store);
      setAmountInput(editingVoucher.amount.toFixed(2).replace('.', ','));
      setBottlesInput(editingVoucher.bottlesCount ? String(editingVoucher.bottlesCount) : '');
      setNote(editingVoucher.note || '');
      setDateInput(toDateTimeLocalValue(editingVoucher.scannedAt));
      const calculatedExp = calculateExpiryDate(editingVoucher.scannedAt, editingVoucher.store);
      const existingExp =
        editingVoucher.expiresAt === undefined ? calculatedExp : editingVoucher.expiresAt;
      // A date taken from the receipt or typed in must survive editing other fields
      userTouchedExpiryRef.current = existingExp !== calculatedExp;
      setExpiresAtInput(existingExp || '');
      return;
    }

    if (initialScan) {
      const cleanCode = sanitizeBarcodeText(initialScan.code, initialScan.format);
      setCode(cleanCode);
      setFormat(initialScan.format || 'CODE_128');
      const suggestedStore = initialScan.detectedStore;
      if (suggestedStore) {
        applyStoreValue(suggestedStore);
      } else {
        // Never guess: the store decides how long the voucher is valid
        setStore('');
        setCustomStore('');
      }
      setAmountInput(
        initialScan.detectedAmount !== undefined
          ? initialScan.detectedAmount.toFixed(2).replace('.', ',')
          : ''
      );
      setBottlesInput(
        initialScan.detectedBottles !== undefined
          ? String(initialScan.detectedBottles)
          : initialScan.detectedAmount !== undefined && initialScan.detectedAmount >= 0.5
          ? String(Math.round(initialScan.detectedAmount / 0.5))
          : ''
      );
      setNote('');
      const nowIso = new Date().toISOString();
      setDateInput(toDateTimeLocalValue(nowIso));

      // The photo fills in what the code lacks: store, amount, issue or expiry date
      if (initialScan.receiptImageBlob) {
        void runReceiptOcr(initialScan.receiptImageBlob, false, initialScan.receiptRotationDeg);
      }
    }
  }, [isOpen, initialScan, editingVoucher]);

  // Reading a photo must never block saving for good
  useEffect(() => {
    setIsOcrSlow(false);
    if (!ocrBusy) return;
    const timer = window.setTimeout(() => setIsOcrSlow(true), 6000);
    return () => window.clearTimeout(timer);
  }, [ocrBusy]);

  // An error about a field that has just been filled in is out of date
  useEffect(() => setFormError(''), [code, store, amountInput]);

  // Recalculate expiry date automatically when store or scan date changes (unless user manually edited expiry)
  useEffect(() => {
    if (!isOpen || userTouchedExpiryRef.current || expiryFromOcr) return;
    if (!store) {
      setExpiresAtInput('');
      return;
    }
    const effectiveStore = store === 'Inny sklep' ? customStore.trim() || 'Inny sklep' : store;
    const base = issuedDate ? `${issuedDate}T12:00` : dateInput;
    const baseIso = base ? new Date(base).toISOString() : new Date().toISOString();
    setExpiresAtInput(calculateExpiryDate(baseIso, effectiveStore, validityDays) || '');
  }, [isOpen, store, customStore, dateInput, issuedDate, validityDays, expiryFromOcr]);

  if (!isOpen) return null;

  const parseAmount = (raw: string): number => {
    const cleaned = raw.replace(/\s+/g, '').replace(',', '.');
    const val = Number.parseFloat(cleaned);
    return Number.isFinite(val) ? val : 0;
  };

  const addQuickAmount = (delta: number) => {
    userTouchedAmountRef.current = true;
    const current = parseAmount(amountInput);
    const next = Math.round((current + delta) * 100) / 100;
    setAmountInput(next.toFixed(2).replace('.', ','));
  };

  const handleCodeChange = (value: string) => {
    setCode(value);
    if (editingVoucher || userTouchedStoreRef.current) return;
    const { detectedStore } = parseDepositBarcode(value, format);
    if (detectedStore) applyStoreValue(detectedStore);
  };

  const handleManualOcrFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await runReceiptOcr(file, true);
  };

  const storeName = store === 'Inny sklep' ? customStore.trim() || 'Inny sklep' : store;
  const isPastExpiry =
    expiresAtInput !== '' && expiresAtInput < toDateTimeLocalValue(new Date().toISOString()).slice(0, 10);
  // Saving earlier would count the validity from today instead of the printed date
  const isReading = ocrBusy && !isOcrSlow;

  const missingHint = !ocrStatus.startsWith(FOUND_PREFIX)
    ? ''
    : !store
      ? '. Sklep zaznacz niżej.'
      : !amountInput.trim()
        ? '. Kwotę wpisz niżej.'
        : '';

  const sanitizedCandidate = sanitizeBarcodeText(code, format);
  const hasAimPrefix = code.trim() !== sanitizedCandidate;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCode = code.trim();
    if (!trimmedCode) {
      setFormError('Wpisz lub zeskanuj numer kodu kreskowego.');
      return;
    }

    if (!store) {
      setFormError('Wybierz sklep — od niego zależy termin ważności kuponu.');
      storeSectionRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }

    const parsedAmount = parseAmount(amountInput);
    if (parsedAmount <= 0 || parsedAmount > 5000) {
      setFormError('Podaj poprawną kwotę zwrotu kaucji (np. 0,50 zł lub 4,50 zł).');
      return;
    }

    const parsedBottles = bottlesInput.trim() ? Number.parseInt(bottlesInput, 10) : undefined;
    const scannedAtIso = dateInput ? new Date(dateInput).toISOString() : new Date().toISOString();

    onSave({
      code: trimmedCode,
      format,
      store: storeName,
      amount: Math.round(parsedAmount * 100) / 100,
      bottlesCount: parsedBottles && parsedBottles > 0 ? parsedBottles : undefined,
      note: note.trim() || undefined,
      scannedAt: scannedAtIso,
      expiresAt: expiresAtInput ? expiresAtInput : null,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voucher-form-title"
    >
      <input
        ref={ocrFileInputRef}
        type="file"
        accept="image/*"
        onChange={handleManualOcrFile}
        className="hidden"
      />

      <div
        style={sheetStyle}
        className="w-full sm:max-w-lg sheet-safe bg-surface rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Pulled down by this part, so scrolling the form never closes it */}
        <div {...dragProps} className="shrink-0 border-b border-line select-none">
          <div className="sm:hidden pt-3 pb-1 flex justify-center">
            <div className="w-10 h-1.5 rounded-full bg-handle" />
          </div>

          <div className="flex items-center justify-between px-5 py-3.5">
            <h2 id="voucher-form-title" className="text-lg font-semibold text-ink">
              {editingVoucher ? 'Edytuj kupon kaucyjny' : 'Zapisz zeskanowany kupon'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Zamknij"
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-muted hover:bg-surface-hover transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          {/* Scrollable body */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 space-y-5">
          {/* Live Barcode preview + Editable code input */}
          <div className="border border-line rounded-2xl p-3 bg-surface-alt space-y-2.5">
            {code.trim() ? (
              <BarcodeCanvas code={code} format={format} height={58} qrSize={140} displayValue={false} />
            ) : (
              <div className="h-[68px] flex items-center justify-center text-xs text-faint bg-surface rounded-xl">
                Wpisz kod kreskowy poniżej
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="voucher-code-input" className="text-xs font-medium text-muted">
                  Kod kreskowy (możesz poprawić ręcznie)
                </label>
                <span className="text-[11px] text-faint">{format.replace('_', '-')}</span>
              </div>
              <input
                id="voucher-code-input"
                type="text"
                inputMode="text"
                autoComplete="off"
                spellCheck={false}
                value={code}
                onChange={(e) => handleCodeChange(e.target.value)}
                placeholder="np. 201000002000500000000001"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-line-strong bg-surface font-mono tabular-nums text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-brand-ink focus:border-brand-ink"
              />
              {hasAimPrefix && (
                <button
                  type="button"
                  onClick={() => setCode(sanitizedCandidate)}
                  className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-brand-ink hover:underline"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Usuń prefiks skanera ({sanitizedCandidate})</span>
                </button>
              )}
            </div>
          </div>

          {/* OCR Status & Photo Auto-Fill Trigger */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-hover border border-line rounded-xl px-3.5 py-2.5">
            <div className="flex items-center gap-2 min-w-0 text-xs text-ink-soft">
              {ocrBusy && <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-ink shrink-0" />}
              <span>
                {(ocrStatus && ocrStatus + missingHint) ||
                  initialScan?.detectedHint ||
                  'Możesz automatycznie odczytać sklep i kwotę ze zdjęcia paragonu'}
              </span>
            </div>
            <button
              type="button"
              disabled={ocrBusy}
              onClick={() => ocrFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-surface border border-line-strong text-xs font-medium text-brand-ink hover:bg-brand-soft disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <ImageUp className="w-3.5 h-3.5 shrink-0" />
              <span>{ocrBusy ? 'Odczytuję...' : 'Odczytaj ze zdjęcia'}</span>
            </button>
          </div>

          {/* Duplicate warning */}
          {duplicateVoucher && !editingVoucher && (
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-warn-soft border border-warn-line text-warn">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <p className="font-semibold">Ten kod został już wcześniej zapisany</p>
                <p className="mt-0.5">
                  {duplicateVoucher.store} · {duplicateVoucher.amount.toFixed(2).replace('.', ',')} zł ·{' '}
                  {formatDateTimePL(duplicateVoucher.scannedAt)}
                </p>
              </div>
            </div>
          )}

          {/* Amount input + Polish deposit quick buttons */}
          <div>
            <label htmlFor="voucher-amount" className="block text-sm font-medium text-ink mb-1.5">
              Kwota zwrotu (PLN)
            </label>
            <div className="relative">
              <input
                id="voucher-amount"
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => {
                  userTouchedAmountRef.current = true;
                  setAmountInput(e.target.value);
                }}
                placeholder="0,00"
                className="w-full min-h-[52px] pl-4 pr-14 py-2.5 rounded-xl border border-line-strong bg-surface font-mono tabular-nums text-2xl font-semibold text-ink placeholder:text-placeholder focus:outline-none focus:ring-2 focus:ring-brand-ink focus:border-brand-ink"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-base font-semibold text-muted">
                zł
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-2">
              {[
                { label: '+0,10 zł', val: 0.1 },
                { label: '+0,50 zł', val: 0.5 },
                { label: '+1,00 zł', val: 1.0 },
                { label: '+5,00 zł', val: 5.0 },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => addQuickAmount(btn.val)}
                  className="inline-flex items-center gap-1 min-h-[40px] px-3 py-1.5 rounded-lg border border-line-strong bg-surface-alt text-xs font-medium font-mono tabular-nums text-ink hover:border-brand-ink hover:text-brand-ink transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {btn.label.slice(1)}
                </button>
              ))}
              {amountInput && (
                <button
                  type="button"
                  onClick={() => {
                    userTouchedAmountRef.current = true;
                    setAmountInput('');
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium text-muted hover:text-ink transition-colors whitespace-nowrap"
                >
                  Wyczyść
                </button>
              )}
            </div>
          </div>

          {/* Store picker */}
          <div ref={storeSectionRef}>
            <span className="block text-sm font-medium text-ink mb-2">Sklep / sieć</span>
            {!store && !ocrBusy && (
              <p className="-mt-1 mb-2 text-xs text-warn">
                Nie rozpoznano sklepu — wybierz go, aby ustalić termin ważności.
              </p>
            )}
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {STORE_PRESETS.map((preset) => {
                const selected = store === preset.name;
                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      userTouchedStoreRef.current = true;
                      setStore(preset.name);
                    }}
                    className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-medium transition-colors truncate ${
                      selected
                        ? 'bg-brand border-brand-ink text-white'
                        : 'bg-surface border-line-strong text-ink hover:border-brand-ink/60'
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}
            </div>

            {store === 'Inny sklep' && (
              <input
                type="text"
                value={customStore}
                onChange={(e) => {
                  userTouchedStoreRef.current = true;
                  setCustomStore(e.target.value);
                }}
                placeholder="Wpisz nazwę sklepu..."
                className="mt-2.5 w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-line-strong text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-ink"
              />
            )}
          </div>

          {/* Scan date + calculated expiry date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="voucher-date" className="block text-xs font-medium text-muted mb-1">
                Data zrobienia zdjęcia / skanu
              </label>
              <input
                id="voucher-date"
                type="datetime-local"
                value={dateInput}
                onChange={(e) => {
                  setExpiryFromOcr(false);
                  setIssuedDate('');
                  setDateInput(e.target.value);
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-line-strong text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-ink"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="voucher-expiry" className="text-xs font-medium text-muted">
                  Ważny do
                </label>
                <span className="text-[11px] font-medium text-brand-ink">
                  {expiryFromOcr
                    ? 'Z paragonu'
                    : !store
                    ? ''
                    : (validityDays
                        ? `${validityDays} dni`
                        : getStorePreset(store === 'Inny sklep' ? customStore || 'Inny sklep' : store)
                            .validityLabel) +
                      (issuedDate && expiresAtInput && !userTouchedExpiryRef.current
                        ? ` od ${issuedDate.split('-').reverse().join('.')}`
                        : '')}
                </span>
              </div>
              <input
                id="voucher-expiry"
                type="date"
                value={expiresAtInput}
                onChange={(e) => {
                  userTouchedExpiryRef.current = true;
                  setExpiryFromOcr(false);
                  setExpiresAtInput(e.target.value);
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-line-strong text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-ink"
              />
              {isPastExpiry && (
                <p className="mt-1 text-[11px] font-medium text-danger">
                  Ten termin już minął. Sprawdź datę na paragonie.
                </p>
              )}
              {store && !expiresAtInput && (
                <p className="mt-1 text-[11px] text-muted">
                  Brak daty = kupon bezterminowy (np. Auchan, Dino)
                </p>
              )}
            </div>
          </div>

          {/* Optional metadata: bottles count & note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="voucher-bottles" className="block text-xs font-medium text-muted mb-1">
                Liczba opakowań (opcjonalnie)
              </label>
              <input
                id="voucher-bottles"
                type="number"
                min={1}
                max={999}
                inputMode="numeric"
                value={bottlesInput}
                onChange={(e) => {
                  userTouchedBottlesRef.current = true;
                  setBottlesInput(e.target.value);
                }}
                placeholder="np. 12"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-line-strong font-mono tabular-nums text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-ink"
              />
            </div>

            <div>
              <label htmlFor="voucher-note" className="block text-xs font-medium text-muted mb-1">
                Notatka (opcjonalnie)
              </label>
              <input
                id="voucher-note"
                type="text"
                maxLength={80}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="np. butelki PET, puszki"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-line-strong text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-ink"
              />
            </div>
          </div>

          </div>

          {/* Always in sight, so a voucher that was read correctly is saved without scrolling */}
          <div className="border-t border-line px-5 pt-2.5 pb-3 space-y-2.5">
            {formError ? (
              <p
                role="alert"
                className="text-xs font-medium text-danger bg-danger-soft border border-danger-line rounded-xl px-3.5 py-2.5"
              >
                {formError}
              </p>
            ) : (
              store && (
                <p className="text-xs text-center">
                  <span className="text-ink-soft">
                    {storeName}
                    {parseAmount(amountInput) > 0 && ` · ${formatPLN(parseAmount(amountInput))}`}
                  </span>
                  <span className={isPastExpiry ? 'font-medium text-danger' : 'text-ink-soft'}>
                    {!expiresAtInput
                      ? ' · bezterminowy'
                      : ` · ${isPastExpiry ? 'termin minął' : 'ważny do'} ${expiresAtInput.split('-').reverse().join('.')}`}
                  </span>
                </p>
              )
            )}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[48px] px-4 py-2.5 rounded-xl border border-line-strong text-sm font-medium text-muted hover:text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
              >
                Anuluj
              </button>
              <button
                type="submit"
                disabled={isReading}
                className="flex-1 inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-hover active:scale-[0.99] disabled:opacity-60 transition-all whitespace-nowrap"
              >
                {isReading ? (
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                ) : (
                  <Check className="w-4 h-4 shrink-0" />
                )}
                <span>{isReading ? 'Odczytuję…' : editingVoucher ? 'Zapisz zmiany' : 'Zapisz kupon'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
