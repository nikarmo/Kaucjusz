import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Plus,
  ReceiptText,
  ScanBarcode,
  Search,
  Smartphone,
  X,
} from 'lucide-react';
import { DamagedDataNotice } from './components/DamagedDataNotice';
import { AppUpdateNotice } from './components/AppUpdatePanel';
import { BackupNotice } from './components/BackupNotice';
import { BarcodeScanner } from './components/BarcodeScanner';
import { MonthlyStatsView } from './components/MonthlyStatsView';
import { AppSettingsView, OfflineIndicator, PWAInstallButton } from './components/PWAInstallPanel';
import { SharedVoucherSheet } from './components/SharedVoucherSheet';
import type { TillQuestion } from './components/AcceptedQuestion';
import { TillView } from './components/TillView';
import { TillStoreButtons } from './components/TillStoreButtons';
import { VoucherDetailSheet } from './components/VoucherDetailSheet';
import { VoucherFormSheet } from './components/VoucherFormSheet';
import { useAppUpdate } from './hooks/useAppUpdate';
import { useBackButton } from './hooks/useBackButton';
import { useExpiryReminders } from './hooks/useExpiryReminders';
import { useTheme } from './hooks/useTheme';
import { useBackup } from './hooks/useBackup';
import { useNearbyStore } from './hooks/useNearbyStore';
import { useTillReminder } from './hooks/useTillReminder';
import { SAVE_ERROR, useVouchers } from './hooks/useVouchers';
import type { AppTab, ParsedBarcodeResult, Voucher } from './types/voucher';
import {
  formatBarcodeDisplay,
  formatDateTimePL,
  formatPLN,
  getCurrentMonthKey,
  getMonthKey,
  getStorePreset,
  getVoucherExpiryInfo,
} from './utils/voucherParser';
import { readVoucherLink, type SharedVoucher } from './utils/voucherLink';
import { listenForSharedContent } from './utils/sharedContent';
import { getAutoSeconds, isAutoRedeemOn, isFlipQuestionOn, requestMotionAccess } from './utils/flipSetting';
import { shareVoucher, type ShareKind } from './utils/voucherShare';
import { usableVouchers } from './utils/tillReminder';
import { listTillStores, listVouchers, summarizeVouchers, type StatusFilter } from './utils/voucherList';

/** A code shown for less time was only looked at, not scanned at a till */
const TILL_QUESTION_AFTER_MS = 5000;

export default function App() {
  const {
    vouchers,
    addVoucher,
    updateVoucher,
    toggleRedeemed,
    deleteVoucher,
    restoreVoucher,
    findDuplicateByCode,
    importVouchersFromJSON,
    clearAllVouchers,
    damagedData,
    discardDamagedData,
  } = useVouchers();

  const appUpdate = useAppUpdate();
  const tillReminder = useTillReminder(vouchers);
  const latestVouchers = useRef(vouchers);
  latestVouchers.current = vouchers;
  const [activeTab, setActiveTab] = useState<AppTab>('vouchers');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthKey());
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [storeFilter, setStoreFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Sheets state
  const [pendingScan, setPendingScan] = useState<ParsedBarcodeResult | null>(null);
  const [editingVoucher, setEditingVoucher] = useState<Voucher | null>(null);
  const [selectedVoucherId, setSelectedVoucherId] = useState<string | null>(null);
  const [showAtTill, setShowAtTill] = useState(false);
  // What made the app ask whether the till accepted the voucher
  const [askedAfter, setAskedAfter] = useState<'flip' | 'closing' | null>(null);
  const autoRedeem = askedAfter === 'flip' && isAutoRedeemOn();
  // Automatic mode: the voucher just shown at the till, while the next one is already on the screen
  const [previousId, setPreviousId] = useState<string | null>(null);
  const shownAt = useRef(0);
  // Until then a tap was meant for the buttons that were there before
  const ignoreTapsUntil = useRef(0);
  const [sharedVoucher, setSharedVoucher] = useState<SharedVoucher | null>(null);
  const [incomingImage, setIncomingImage] = useState<File | null>(null);
  const clearIncomingImage = useCallback(() => setIncomingImage(null), []);
  const [toast, setToast] = useState<{ message: string; onUndo?: () => void } | null>(null);
  const toastTimerRef = useRef<number | undefined>(undefined);

  const showToast = (message: string, onUndo?: () => void) => {
    window.clearTimeout(toastTimerRef.current);
    setToast({ message, onUndo });
    toastTimerRef.current = window.setTimeout(() => setToast(null), onUndo ? 7000 : 2600);
  };

  const reminders = useExpiryReminders(vouchers);

  const openSharedVoucher = (shared: SharedVoucher | null) => {
    if (shared) setSharedVoucher(shared);
    else showToast('Ten link do kuponu jest uszkodzony lub niepełny.');
  };

  // A voucher opened from a shared link
  useEffect(() => {
    const open = () => {
      const shared = readVoucherLink(window.location.hash);
      if (shared === undefined) return;
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      openSharedVoucher(shared);
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);

  // Links and pictures that other Android apps send to Kaucjusz
  useEffect(
    () =>
      listenForSharedContent(
        (content) => {
          if (content.kind === 'voucher') return openSharedVoucher(content.voucher);
          if (content.kind === 'damaged') return openSharedVoucher(null);
          if (content.kind === 'unknown') return showToast('W tym tekście nie ma linku do kuponu.');
          setSharedVoucher(null);
          setShowAtTill(false);
          setAskedAfter(null);
          setPreviousId(null);
          setSelectedVoucherId(null);
          setPendingScan(null);
          setEditingVoucher(null);
          if (content.kind === 'till') {
            // One voucher goes straight to the till, several are listed to choose from
            const usable = usableVouchers(latestVouchers.current, content.store);
            setActiveTab('vouchers');
            setStatusFilter('active');
            setSearchQuery('');
            setStoreFilter(usable.length > 1 ? content.store : 'all');
            if (usable.length === 1) {
              setSelectedVoucherId(usable[0].id);
              setShowAtTill(true);
            } else if (usable.length === 0) {
              showToast(`Nie masz ważnego kuponu: ${content.store}.`);
            }
            return;
          }
          setIncomingImage(content.file);
          setActiveTab('scanner');
        },
        () => showToast('Nie udało się odczytać udostępnionego kuponu.')
      ),
    []
  );

  const selectedVoucher = useMemo(
    () => vouchers.find((v) => v.id === selectedVoucherId) || null,
    [vouchers, selectedVoucherId]
  );

  // Wallet view spans all months; monthly figures live in the stats tab
  const summary = useMemo(() => summarizeVouchers(vouchers), [vouchers]);
  const tillStores = useMemo(() => listTillStores(vouchers), [vouchers]);
  const backup = useBackup(vouchers);
  const nearbyStore = useNearbyStore(tillStores.length > 0, activeTab === 'vouchers' && !selectedVoucherId);
  const listedVouchers = useMemo(
    () => listVouchers(vouchers, statusFilter),
    [vouchers, statusFilter]
  );

  // Stores present in the current list (breakdown / quick filter)
  const listedStores = useMemo(() => {
    const map = new Map<string, { store: string; amount: number; count: number }>();
    for (const v of listedVouchers) {
      const cur = map.get(v.store) || { store: v.store, amount: 0, count: 0 };
      cur.amount += v.amount;
      cur.count += 1;
      map.set(v.store, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
  }, [listedVouchers]);
  const listedTotal = listedStores.reduce((sum, s) => sum + s.amount, 0);

  // Filtered list
  const filteredVouchers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return listedVouchers.filter((v) => {
      if (storeFilter !== 'all' && v.store !== storeFilter) return false;
      if (q) {
        const hay = `${v.store} ${v.code} ${v.note || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [listedVouchers, storeFilter, searchQuery]);

  const handleBarcodeDetected = (result: ParsedBarcodeResult) => {
    setEditingVoucher(null);
    setPendingScan(result);
  };

  const handleShare = async (voucher: Voucher, kind: ShareKind) => {
    try {
      const expiresAt = getVoucherExpiryInfo(voucher).dateIso;
      const outcome = await shareVoucher({ ...voucher, expiresAt }, kind);
      if (outcome === 'copied') showToast('Skopiowano link do kuponu');
      if (outcome === 'downloaded') showToast('Zapisano obrazek w pobranych plikach');
    } catch {
      showToast('Nie udało się udostępnić kuponu');
    }
  };

  const handleSaveVoucher = (data: {
    code: string;
    format: string;
    store: string;
    amount: number;
    bottlesCount?: number;
    note?: string;
    scannedAt: string;
    expiresAt: string | null;
  }) => {
    if (editingVoucher) {
      if (!updateVoucher(editingVoucher.id, data)) return showToast(SAVE_ERROR);
      setEditingVoucher(null);
      setSelectedMonth(getMonthKey(data.scannedAt));
      showToast(`Zaktualizowano kupon (${data.store} · ${formatPLN(data.amount)})`);
    } else {
      if (!addVoucher(data)) return showToast(SAVE_ERROR);
      setPendingScan(null);
      setSelectedMonth(getMonthKey(data.scannedAt));
      setStatusFilter('active');
      setStoreFilter('all');
      setSearchQuery('');
      setActiveTab('vouchers');
      if (data.expiresAt) reminders.offerOnce();
      showToast(`Zapisano kupon: ${data.store} · ${formatPLN(data.amount)}`);
    }
  };

  const navItems: Array<{ id: AppTab; label: string; icon: typeof ReceiptText }> = [
    { id: 'vouchers', label: 'Kupony', icon: ReceiptText },
    { id: 'scanner', label: 'Skanuj', icon: ScanBarcode },
    { id: 'stats', label: 'Statystyki', icon: BarChart3 },
    { id: 'app', label: 'Aplikacja', icon: Smartphone },
  ];

  const closeForm = () => {
    setPendingScan(null);
    setEditingVoucher(null);
  };

  const closeDetails = () => {
    // The next voucher was not needed, but the previous one is already done
    if (previousId) redeemPrevious();
    setShowAtTill(false);
    setAskedAfter(null);
    setSelectedVoucherId(null);
  };

  useEffect(() => {
    shownAt.current = Date.now();
  }, [showAtTill, selectedVoucherId]);

  useEffect(() => {
    ignoreTapsUntil.current = Date.now() + 500;
  }, [selectedVoucherId]);

  const openTill = () => {
    // iOS allows the question only in answer to this tap
    if (isFlipQuestionOn()) void requestMotionAccess();
    setShowAtTill(true);
  };

  const closeTill = () => {
    setShowAtTill(false);
    // The countdown goes on under the details, where it can still be stopped
    if (autoRedeem || previousId) return;
    const wasShown = Date.now() - shownAt.current >= TILL_QUESTION_AFTER_MS;
    // Closing the code while being asked means "not yet"
    setAskedAfter(!askedAfter && wasShown && selectedVoucher?.status === 'active' ? 'closing' : null);
  };

  const askAfterFlip = () => {
    if (isAutoRedeemOn() && selectedVoucher) {
      // Going on to the next voucher confirms the previous one
      if (previousId) redeemPrevious();
      // The message about it would cover the question
      setToast(null);
      const next = nextVoucher(selectedVoucher, previousId);
      if (next) {
        setPreviousId(selectedVoucher.id);
        setSelectedVoucherId(next.id);
        return;
      }
    }
    setToast(null);
    setAskedAfter('flip');
  };

  /** Vouchers for one shop are used one after another, beginning with the one that expires first. */
  const nextVoucher = (voucher: Voucher, alreadyUsedId: string | null = null) =>
    listVouchers(usableVouchers(vouchers, voucher.store), 'active').find(
      (v) => v.id !== voucher.id && v.id !== alreadyUsedId
    );

  const redeemPrevious = () => {
    setPreviousId(null);
    // The countdown can end just when somebody reaches for an answer
    ignoreTapsUntil.current = Date.now() + 1000;
    const previous = latestVouchers.current.find((v) => v.id === previousId);
    if (previous?.status !== 'active') return;
    if (!toggleRedeemed(previous.id)) return showToast(SAVE_ERROR);
    showToast(`Zrealizowano ${formatPLN(previous.amount)}`, () => {
      undoTo(previous)();
      // Still at the till, so its code is needed again
      setSelectedVoucherId((current) => current && previous.id);
    });
  };

  const returnToPrevious = () => {
    setSelectedVoucherId(previousId);
    setPreviousId(null);
  };

  const declineAtTill = () => {
    setAskedAfter(null);
    shownAt.current = Date.now();
    ignoreTapsUntil.current = Date.now() + 500;
  };

  const undoTo = (voucher: Voucher) => () =>
    showToast(restoreVoucher(voucher) ? 'Cofnięto zmianę' : SAVE_ERROR);

  /** The second tap of a double tap must not hit the button that has just appeared. */
  const hasJustAppeared = () => Date.now() < ignoreTapsUntil.current;

  const handleToggleRedeemed = (voucher: Voucher) => {
    if (hasJustAppeared()) return;
    if (!toggleRedeemed(voucher.id)) return showToast(SAVE_ERROR);
    closeDetails();
    showToast(
      voucher.status === 'active' ? 'Oznaczono jako zrealizowany' : 'Przywrócono jako aktywny',
      undoTo(voucher)
    );
  };

  const redeemAtTill = (voucher: Voucher) => {
    if (hasJustAppeared()) return;
    const next = nextVoucher(voucher);
    if (!next) return handleToggleRedeemed(voucher);
    if (!toggleRedeemed(voucher.id)) return showToast(SAVE_ERROR);
    setAskedAfter(null);
    setSelectedVoucherId(next.id);
    showToast(`Zrealizowano ${formatPLN(voucher.amount)}. To następny kupon.`, undoTo(voucher));
  };

  const saveShared = () => {
    if (!sharedVoucher) return;
    if (!addVoucher(sharedVoucher)) return showToast(SAVE_ERROR);
    setSharedVoucher(null);
    setStatusFilter('active');
    setStoreFilter('all');
    setSearchQuery('');
    setActiveTab('vouchers');
    if (sharedVoucher.expiresAt) reminders.offerOnce();
    showToast(`Zapisano kupon: ${sharedVoucher.store} · ${formatPLN(sharedVoucher.amount)}`);
  };

  const previousVoucher = vouchers.find((v) => v.id === previousId);
  let question: TillQuestion | undefined;
  if (previousVoucher) {
    question = {
      voucherId: previousVoucher.id,
      previous: formatPLN(previousVoucher.amount),
      autoAfter: getAutoSeconds('next'),
      onAccepted: redeemPrevious,
      onNotYet: returnToPrevious,
    };
  } else if (selectedVoucher && askedAfter) {
    question = {
      voucherId: selectedVoucher.id,
      autoAfter: autoRedeem ? getAutoSeconds('last') : undefined,
      // Who closed the code by themselves has finished paying
      onAccepted: () =>
        askedAfter === 'flip' ? redeemAtTill(selectedVoucher) : handleToggleRedeemed(selectedVoucher),
      onNotYet: declineAtTill,
    };
  }

  const isFormOpen = Boolean(pendingScan || editingVoucher);
  const theme = useTheme(selectedVoucher !== null && showAtTill);

  useBackButton(sharedVoucher !== null || isFormOpen || selectedVoucher !== null || activeTab !== 'vouchers', () => {
    if (sharedVoucher) setSharedVoucher(null);
    else if (isFormOpen) closeForm();
    else if (selectedVoucher && showAtTill) closeTill();
    else if (selectedVoucher && askedAfter) setAskedAfter(null);
    else if (selectedVoucher) closeDetails();
    else setActiveTab('vouchers');
  });
  const duplicateForPending = pendingScan ? findDuplicateByCode(pendingScan.code) : undefined;

  return (
    <div className="min-h-screen flex flex-col bg-page text-ink">
      {/* Desktop Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="hidden lg:block pt-safe sticky top-0 z-30 bg-surface/90 backdrop-blur-md border-b border-line">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('vouchers')}
            className="font-display text-xl font-bold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            Kaucjusz
          </button>

          <nav className="flex items-center gap-7 text-sm font-medium text-muted" aria-label="Nawigacja główna">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-brand-ink text-ink font-semibold'
                      : 'border-transparent hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('scanner')}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-hover transition-colors whitespace-nowrap shrink-0"
            >
              <ScanBarcode className="w-4 h-4 shrink-0" />
              <span>Skanuj kod</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Compact Sticky Top Bar (52px) */}
      <header className="lg:hidden pt-safe sticky top-0 z-30 bg-surface/90 backdrop-blur-md border-b border-line">
        <div className="h-[52px] px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('vouchers')}
            className="font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            Kaucjusz
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            {activeTab !== 'scanner' && (
              <button
                type="button"
                onClick={() => setActiveTab('scanner')}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-brand text-white text-xs font-semibold hover:bg-brand-hover transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Skanuj</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-[calc(6rem+var(--inset-bottom))] lg:py-8">
        {activeTab !== 'app' && activeTab !== 'scanner' && <AppUpdateNotice state={appUpdate} />}
        {/* TAB 1: KUPONY (Main Voucher Ledger + Monthly Summary) */}
        {activeTab === 'vouchers' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left / Main Column: Monthly Summary + Voucher List */}
            <div className="lg:col-span-8 space-y-5">
              {damagedData.length > 0 && (
                <DamagedDataNotice data={damagedData} onDiscard={discardDamagedData} />
              )}

              {/* Wallet Summary Hero Card */}
              <section className="bg-surface border border-line rounded-2xl p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <h1 className="text-sm font-medium text-muted">Do odebrania</h1>
                    <p className="mt-1 font-display text-4xl sm:text-5xl font-bold tabular-nums tracking-tight text-brand-ink">
                      {formatPLN(summary.usableAmount)}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-muted tabular-nums">
                      <span>
                        Ważne kupony:{' '}
                        <strong className="font-semibold text-ink">{summary.usableCount}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Zrealizowane:{' '}
                        <strong className="font-semibold text-ink">
                          {formatPLN(summary.redeemedAmount)}
                        </strong>
                      </span>
                      {summary.expiredAmount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            Przeterminowane:{' '}
                            <strong className="font-semibold text-danger-strong">
                              {formatPLN(summary.expiredAmount)}
                            </strong>
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('scanner')}
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-hover active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
                  >
                    <ScanBarcode className="w-4 h-4 shrink-0" />
                    <span>Zeskanuj kupon</span>
                  </button>
                </div>
              </section>

              <TillStoreButtons
                stores={tillStores}
                nearby={nearbyStore.stores}
                onOpen={({ firstId }) => {
                  setSelectedVoucherId(firstId);
                  openTill();
                }}
              />

              <BackupNotice backup={backup} />

              {/* Filter & Search Toolbar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="grid grid-cols-3 gap-1 p-1 bg-track rounded-xl shrink-0">
                  {(
                    [
                      { id: 'active', label: `Aktywne (${summary.activeCount})` },
                      { id: 'redeemed', label: `Użyte (${summary.redeemedCount})` },
                      { id: 'all', label: `Wszystkie (${summary.count})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap tabular-nums ${
                        statusFilter === tab.id
                          ? 'bg-segment text-ink shadow-xs'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="w-4 h-4 text-faint absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Szukaj sklepu lub kodu..."
                    className="w-full min-h-[44px] pl-10 pr-9 py-2 rounded-xl border border-line-strong bg-surface text-sm text-ink placeholder:text-placeholder focus:outline-none focus:ring-2 focus:ring-brand-ink"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Wyczyść wyszukiwanie"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-muted hover:text-ink"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Active Store Filter Notice */}
              {storeFilter !== 'all' && (
                <div className="flex items-center justify-between text-xs text-muted px-1">
                  <span>
                    Filtrowanie według sklepu:{' '}
                    <strong className="font-semibold text-ink">{storeFilter}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setStoreFilter('all')}
                    className="font-medium text-brand-ink hover:underline py-1"
                  >
                    Pokaż wszystkie sklepy
                  </button>
                </div>
              )}

              {/* Saved Vouchers List */}
              <section className="bg-surface border border-line rounded-2xl overflow-hidden">
                {filteredVouchers.length === 0 ? (
                  <div className="px-6 py-12 text-center space-y-4">
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-brand-soft text-brand-ink flex items-center justify-center">
                      <ScanBarcode className="w-6 h-6" />
                    </div>
                    <div className="space-y-1 max-w-sm mx-auto">
                      <h2 className="font-display text-base font-semibold text-ink">
                        {vouchers.length === 0
                          ? 'Brak zapisanych kuponów'
                          : listedVouchers.length === 0
                          ? statusFilter === 'active'
                            ? 'Brak aktywnych kuponów'
                            : 'Brak użytych kuponów'
                          : 'Brak kuponów spełniających kryteria'}
                      </h2>
                      <p className="text-sm text-muted">
                        {listedVouchers.length === 0
                          ? 'Zeskanuj kod kreskowy z automatu kaucyjnego, aby zapisać go w portfelu.'
                          : 'Zmień filtr statusu lub wyczyść wyszukiwanie.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setActiveTab('scanner')}
                        className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-hover transition-colors whitespace-nowrap"
                      >
                        <ScanBarcode className="w-4 h-4 shrink-0" />
                        <span>Otwórz skaner</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <ul className="divide-y divide-line-soft">
                    {filteredVouchers.map((voucher) => {
                      const preset = getStorePreset(voucher.store);
                      const isRedeemed = voucher.status === 'redeemed';
                      const expiry = getVoucherExpiryInfo(voucher);
                      return (
                        <li key={voucher.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedVoucherId(voucher.id)}
                            className="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-surface-alt active:bg-surface-hover transition-colors"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div
                                className={`w-10 h-10 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                                  isRedeemed ? 'opacity-55' : ''
                                }`}
                                style={{
                                  backgroundColor: preset.accentBg,
                                  color: preset.accentText,
                                }}
                              >
                                {preset.short}
                              </div>

                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`text-sm sm:text-base font-semibold truncate ${
                                      isRedeemed ? 'text-muted line-through' : 'text-ink'
                                    }`}
                                  >
                                    {voucher.store}
                                  </span>
                                  {isRedeemed && (
                                    <CheckCircle2
                                      className="w-4 h-4 text-brand-ink shrink-0"
                                      aria-label="Zrealizowany"
                                    />
                                  )}
                                </div>

                                <p className="mt-0.5 font-mono tabular-nums text-xs sm:text-[13px] text-ink-soft truncate">
                                  {formatBarcodeDisplay(voucher.code)}
                                </p>

                                <p className="mt-0.5 text-xs text-faint tabular-nums truncate">
                                  {isRedeemed ? (
                                    'Zrealizowany'
                                  ) : (
                                    <span
                                      className={
                                        expiry.state === 'expired'
                                          ? 'text-danger-strong font-medium'
                                          : expiry.state === 'soon'
                                          ? 'text-warn-strong font-medium'
                                          : 'text-muted'
                                      }
                                    >
                                      {expiry.shortStatus}
                                    </span>
                                  )}
                                  <span aria-hidden="true"> · </span>
                                  {formatDateTimePL(voucher.scannedAt)}
                                  {voucher.bottlesCount ? (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      {voucher.bottlesCount} szt.
                                    </>
                                  ) : null}
                                </p>
                              </div>
                            </div>

                            <div className="text-right shrink-0 pl-2">
                              <p
                                className={`font-mono tabular-nums text-base sm:text-lg font-semibold ${
                                  isRedeemed ? 'text-faint' : 'text-ink'
                                }`}
                              >
                                {formatPLN(voucher.amount)}
                              </p>
                              <p className="text-[11px] text-brand-ink font-medium mt-0.5">
                                Pokaż kod
                              </p>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>

            {/* Right Sidebar Column (Desktop + Below on Mobile): Store Breakdown & Quick Install */}
            <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
              <div className="bg-surface border border-line rounded-2xl p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-semibold text-ink">
                    Sklepy
                  </h2>
                  {storeFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setStoreFilter('all')}
                      className="text-xs font-medium text-brand-ink hover:underline"
                    >
                      Resetuj
                    </button>
                  )}
                </div>

                {listedStores.length === 0 ? (
                  <p className="mt-3 text-sm text-muted">
                    Po zeskanowaniu kuponów zobaczysz tutaj sumę zwrotów z rozbiciem na poszczególne sklepy.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-line-soft">
                    {listedStores.map((item) => {
                      const active = storeFilter === item.store;
                      const pct =
                        listedTotal > 0
                          ? Math.round((item.amount / listedTotal) * 100)
                          : 0;
                      return (
                        <button
                          key={item.store}
                          type="button"
                          onClick={() => setStoreFilter(active ? 'all' : item.store)}
                          className={`w-[calc(100%+1rem)] py-3 text-left transition-colors rounded-lg px-2 -mx-2 ${
                            active ? 'bg-brand-soft' : 'hover:bg-surface-alt'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="font-medium text-ink truncate">{item.store}</span>
                            <span className="font-mono tabular-nums font-semibold text-ink shrink-0">
                              {formatPLN(item.amount)}
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-xs text-muted tabular-nums">
                            <span>
                              {item.count}{' '}
                              {item.count === 1 ? 'kupon' : item.count <= 4 ? 'kupony' : 'kuponów'}
                            </span>
                            <span>{pct}%</span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full rounded-full bg-track overflow-hidden">
                            <div
                              className="h-full rounded-full bg-brand-ink"
                              style={{ width: `${Math.max(pct, 5)}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setActiveTab('stats')}
                  className="mt-4 w-full min-h-[44px] rounded-xl border border-line-strong text-sm font-medium text-ink hover:bg-surface-hover transition-colors"
                >
                  Pełne statystyki miesięczne
                </button>
              </div>

              {/* Quick Offline / Install Card */}
              <div className="bg-surface border border-line rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-sm font-semibold text-ink">
                  Kaucjusz na telefonie i tablecie
                </h2>
                <p className="text-xs text-muted leading-relaxed">
                  Wszystkie zeskanowane kody zapisują się lokalnie w pamięci urządzenia i są gotowe do pokazania przy kasie nawet bez zasięgu.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <PWAInstallButton compact />
                  <button
                    type="button"
                    onClick={() => setActiveTab('app')}
                    className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-brand-ink hover:bg-brand-soft transition-colors whitespace-nowrap"
                  >
                    Instrukcja i eksport
                  </button>
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* TAB 2: SKANER */}
        {activeTab === 'scanner' && (
          <div className="max-w-2xl mx-auto -mt-2 lg:mt-0 space-y-5">
            {/* On phones the space goes to the camera, so the shutter is visible without scrolling */}
            <div className="sr-only lg:not-sr-only">
              <h1 className="font-display text-2xl font-bold text-ink">Skanuj kupon z automatu</h1>
              <p className="text-sm text-muted mt-0.5">
                Skieruj aparat na kod kreskowy z butelkomatu lub wybierz zdjęcie kuponu.
              </p>
            </div>

            <BarcodeScanner
              isActive={activeTab === 'scanner' && !isFormOpen}
              onDetected={handleBarcodeDetected}
              onLink={openSharedVoucher}
              incomingImage={incomingImage}
              onIncomingDone={clearIncomingImage}
            />

            <div className="bg-surface border border-line rounded-2xl p-4 text-xs text-muted leading-relaxed">
              <p className="font-semibold text-ink mb-1">Jak działa rozpoznawanie kwot?</p>
              <p>
                Aplikacja odczytuje kody EAN-13, EAN-8, CODE-128 i QR. Dla standardowych kodów kaucyjnych zaczynających się od 20–29 automatycznie wylicza kwotę zwrotu z kodu, a następnie pozwala jednym dotknięciem potwierdzić sklep i zapisać kupon.
              </p>
            </div>
          </div>
        )}

        {/* TAB 3: STATYSTYKI */}
        {activeTab === 'stats' && (
          <div className="space-y-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-ink">
                Podsumowanie zwrotów
              </h1>
              <p className="text-sm text-muted mt-0.5">
                Miesięczne zestawienie wszystkich zeskanowanych kuponów kaucyjnych.
              </p>
            </div>

            <MonthlyStatsView
              vouchers={vouchers}
              selectedMonth={selectedMonth}
              onSelectMonth={setSelectedMonth}
              onFilterStoreAndOpenVouchers={(store) => {
                setStoreFilter(store);
                setStatusFilter('all');
                setSearchQuery('');
                setActiveTab('vouchers');
              }}
            />
          </div>
        )}

        {/* TAB 4: APLIKACJA (PWA Install + Backup) */}
        {activeTab === 'app' && (
          <div className="space-y-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-ink">
                Aplikacja i kopia danych
              </h1>
              <p className="text-sm text-muted mt-0.5">
                Instalacja na ekranie głównym telefonu oraz eksport zapisanych kuponów.
              </p>
            </div>

            <AppSettingsView
              appUpdate={appUpdate}
              tillReminder={tillReminder}
              nearbyStore={nearbyStore}
              backup={backup}
              vouchers={vouchers}
              reminders={reminders}
              theme={theme}
              onImportJSON={(text) => {
                const result = importVouchersFromJSON(text);
                if (!result.error) backup.noteImport(text);
                return result;
              }}
              onClearAll={() => {
                const ok = clearAllVouchers();
                showToast(ok ? 'Wyczyszczono pamięć kuponów' : SAVE_ERROR);
                return ok;
              }}
            />
          </div>
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (56px + safe area) */}
      <nav
        aria-label="Nawigacja dolna"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface/95 backdrop-blur-md border-t border-line pb-safe"
      >
        <div className="grid grid-cols-4 items-center h-14 max-w-lg mx-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center min-h-[48px] transition-colors ${
                  active ? 'text-brand-ink' : 'text-muted'
                }`}
              >
                <Icon className="w-[22px] h-[22px]" strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[11px] font-medium tracking-tight mt-1 whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Bottom Sheets */}
      <VoucherFormSheet
        isOpen={isFormOpen}
        initialScan={pendingScan}
        editingVoucher={editingVoucher}
        duplicateVoucher={duplicateForPending}
        onClose={closeForm}
        onSave={handleSaveVoucher}
      />

      <VoucherDetailSheet
        // Unfinished choices must not carry over to the next voucher
        key={selectedVoucher?.id}
        voucher={selectedVoucher}
        onClose={closeDetails}
        onToggleRedeemed={() => selectedVoucher && handleToggleRedeemed(selectedVoucher)}
        onShowAtTill={openTill}
        onFlipBack={showAtTill || sharedVoucher ? undefined : askAfterFlip}
        question={showAtTill ? undefined : question}
        onShare={handleShare}
        onEdit={(v) => {
          closeDetails();
          setPendingScan(null);
          setEditingVoucher(v);
        }}
        onDelete={(id) => {
          if (!selectedVoucher || !deleteVoucher(id)) return showToast(SAVE_ERROR);
          showToast('Usunięto kupon', undoTo(selectedVoucher));
        }}
      />

      {selectedVoucher && showAtTill && (
        <TillView
          // Differs from the key of the details, which are open underneath
          key={`till-${selectedVoucher.id}`}
          voucher={selectedVoucher}
          question={question}
          onFlipBack={askAfterFlip}
          onClose={closeTill}
          onRedeem={() => redeemAtTill(selectedVoucher)}
        />
      )}

      {sharedVoucher && (
        <SharedVoucherSheet
          voucher={sharedVoucher}
          alreadySaved={findDuplicateByCode(sharedVoucher.code) !== undefined}
          onSave={saveShared}
          onClose={() => setSharedVoucher(null)}
        />
      )}

      {/* Non-intrusive Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-[calc(4.5rem+var(--inset-bottom))] lg:bottom-6 right-4 left-4 sm:left-auto sm:max-w-sm z-50 bg-inverse text-white text-sm font-medium px-4 py-3 rounded-xl shadow-lg flex items-center justify-between gap-3"
        >
          <span className="flex-1">{toast.message}</span>
          {toast.onUndo && (
            <button
              type="button"
              onClick={toast.onUndo}
              className="min-h-[36px] px-2 font-semibold text-[#7FD8B8] hover:text-white"
            >
              Cofnij
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Zamknij komunikat"
            className="text-white/70 hover:text-white p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
