import { Capacitor } from '@capacitor/core';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  Smartphone,
  Trash2,
  WifiOff,
} from 'lucide-react';
import type { AppUpdateState } from '../hooks/useAppUpdate';
import type { VoucherBackup } from '../hooks/useBackup';
import type { NearbyStoreState } from '../hooks/useNearbyStore';
import type { TillReminderState } from '../hooks/useTillReminder';
import { AppUpdateCard } from './AppUpdatePanel';
import { FlipQuestionCard } from './FlipQuestionCard';
import { HelpSection } from './HelpSection';
import { NearbyStoreCard } from './NearbyStoreCard';
import { ShortcutsReminderCard } from './ShortcutsReminderCard';
import { TillReminderCard } from './TillReminderCard';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import type { Voucher } from '../types/voucher';
import type { ThemeSetting } from '../utils/theme';
import { onIOS } from '../utils/flipSetting';
import { exportTextFile, type ExportOutcome } from '../utils/fileExport';
import { REMIND_FROM } from '../utils/backup';
import { exportVouchersToCSV, pluralVouchers } from '../utils/voucherParser';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-[calc(4.5rem+var(--inset-bottom))] lg:bottom-5 left-4 z-40 flex items-center gap-2 rounded-xl bg-inverse px-3.5 py-2 text-xs font-medium text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
      <span>Tryb offline — zapis lokalny w telefonie aktywny</span>
    </div>
  );
};

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center rounded-xl bg-brand text-white font-semibold hover:bg-brand-hover transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[40px] gap-1.5 px-3.5 py-2 text-xs' : 'min-h-[48px] gap-2 px-5 py-2.5 text-sm w-full sm:w-auto'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? 'Zainstaluj' : 'Zainstaluj na telefonie'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center rounded-xl border border-line-strong bg-surface text-ink font-medium hover:bg-surface-hover transition-colors whitespace-nowrap shrink-0 ${
            compact ? 'min-h-[40px] gap-1.5 px-3.5 py-2 text-xs' : 'min-h-[44px] gap-2 px-4 py-2 text-sm'
          }`}
        >
          <Smartphone className="w-4 h-4 text-brand-ink shrink-0" />
          <span>{compact ? 'Zainstaluj' : 'Dodaj na ekran główny'}</span>
        </button>
        {showIOSGuide && <IOSInstallGuide onClose={() => setShowIOSGuide(false)} />}
      </>
    );
  }

  return null;
};

const IOSInstallSteps: React.FC = () => (
  <div className="text-sm text-muted leading-relaxed space-y-3">
    <ol className="space-y-2 list-decimal list-outside pl-5">
      <li>
        Otwórz tę stronę w <strong>Safari</strong>, a nie w oknie WhatsAppa czy Messengera.
      </li>
      <li>
        Dotknij <strong>Udostępnij</strong> (kwadrat ze strzałką w górę). Jeśli go nie widać, najpierw
        dotknij <strong>⋯</strong>.
      </li>
      <li>
        Przewiń i wybierz <strong>Do ekranu początkowego</strong>, a potem <strong>Dodaj</strong>.
      </li>
    </ol>
    <p className="rounded-xl bg-warn-soft border border-warn-line text-warn text-xs p-3">
      Zainstalowany Kaucjusz ma osobną pamięć. Kupony zapisane w Safari przenieś przez „Kopia JSON”
      i „Import JSON” w zakładce „Aplikacja”.
    </p>
  </div>
);

const IOSInstallGuide: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Outside the top bar: its blur would otherwise confine the window to the bar
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-install-title"
    >
      <div className="w-full max-w-sm max-h-full overflow-y-auto rounded-2xl bg-surface p-6 shadow-xl space-y-4">
        <h3 id="ios-install-title" className="font-display text-lg font-semibold text-ink">
          Instalacja na iPhonie i iPadzie
        </h3>
        <IOSInstallSteps />
        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-hover transition-colors"
        >
          Rozumiem
        </button>
      </div>
    </div>,
    document.body
  );
};

const THEME_OPTIONS: { value: ThemeSetting; label: string }[] = [
  { value: 'system', label: 'Systemowy' },
  { value: 'light', label: 'Jasny' },
  { value: 'dark', label: 'Ciemny' },
];

interface AppSettingsViewProps {
  appUpdate: AppUpdateState;
  tillReminder: TillReminderState;
  nearbyStore: NearbyStoreState;
  backup: VoucherBackup;
  vouchers: Voucher[];
  reminders: {
    supported: boolean;
    enabled: boolean;
    setEnabled: (enabled: boolean) => Promise<boolean>;
  };
  theme: { setting: ThemeSetting; setSetting: (setting: ThemeSetting) => void };
  onImportJSON: (text: string) => { added: number; skipped: number; error?: string };
  onClearAll: () => boolean;
}

export const AppSettingsView: React.FC<AppSettingsViewProps> = ({
  appUpdate,
  tillReminder,
  nearbyStore,
  backup,
  vouchers,
  reminders,
  theme,
  onImportJSON,
  onClearAll,
}) => {
  const { isInstalled, isInstallable, isAndroid, isIOS } = usePWAInstall();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [reminderError, setReminderError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const runExport = async (run: () => Promise<ExportOutcome>, downloadedText: string) => {
    setFeedback(null);
    try {
      const outcome = await run();
      if (outcome === 'cancelled') {
        setFeedback({ type: 'err', text: 'Anulowano — plik nie został zapisany.' });
      } else {
        setFeedback({
          type: 'ok',
          text:
            outcome === 'shared'
              ? 'Przekazano plik do wybranej aplikacji. Sprawdź, czy jest tam zapisany.'
              : downloadedText,
        });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Nie udało się wyeksportować pliku. Spróbuj ponownie.' });
    }
  };

  const handleExportCSV = () => {
    const csv = '\uFEFF' + exportVouchersToCSV(vouchers);
    const dateStamp = new Date().toISOString().slice(0, 10);
    void runExport(
      () => exportTextFile(csv, `kaucjusz-kupony-${dateStamp}.csv`, 'text/csv;charset=utf-8;'),
      'Pobrano zestawienie w formacie CSV (Excel).'
    );
  };

  const handleExportJSON = () => void runExport(backup.save, 'Zapisano kopię zapasową JSON na urządzeniu.');

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = onImportJSON(text);
    if (res.error) {
      setFeedback({ type: 'err', text: res.error });
    } else {
      setFeedback({
        type: 'ok',
        text:
          `Dodane kupony: ${res.added}.` +
          (res.skipped > 0 ? ` Pominięte, bo już są zapisane: ${res.skipped}.` : ''),
      });
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      {/* Install on Android / Mobile PWA section */}
      <section className="bg-surface border border-line rounded-2xl p-5 space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-brand-soft text-brand-ink flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-ink">
              Kaucjusz na telefonie
            </h2>
            <p className="text-sm text-muted leading-relaxed">
              Kaucjusz działa w trybie samodzielnej aplikacji bez przeglądarki i zapisuje wszystkie kupony lokalnie w pamięci telefonu — nawet bez dostępu do internetu w sklepie.
            </p>
          </div>
        </div>

        {isInstalled || Capacitor.isNativePlatform() ? (
          <div className="flex items-center gap-2 text-sm font-medium text-brand-ink bg-brand-soft rounded-xl px-4 py-3">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Aplikacja jest już zainstalowana na tym urządzeniu.</span>
          </div>
        ) : isIOS ? (
          <IOSInstallSteps />
        ) : (
          <div className="space-y-3">
            <PWAInstallButton />
            {!isInstallable && (
              <div className="rounded-xl bg-surface-alt border border-line p-4 text-xs text-muted space-y-2 leading-relaxed">
                <p className="font-semibold text-ink">
                  Jak zainstalować na Androidzie (Chrome):
                </p>
                <ol className="list-decimal list-inside space-y-1">
                  <li>Otwórz adres aplikacji w przeglądarce Google Chrome na telefonie.</li>
                  <li>Dotknij ikony menu (trzy kropki w prawym górnym rogu).</li>
                  <li>Wybierz <strong>Zainstaluj aplikację</strong> lub <strong>Dodaj do ekranu głównego</strong>.</li>
                </ol>
              </div>
            )}
          </div>
        )}
      </section>

      {isAndroid && !Capacitor.isNativePlatform() && (
        <section className="bg-surface border border-line rounded-2xl p-5 space-y-3">
          <div>
            <h2 className="font-display text-base font-semibold text-ink">Aplikacja na Androida (APK)</h2>
            <p className="text-xs text-muted mt-1 leading-relaxed">
              Dodatkowo przypomina o terminach i odbiera kupony z menu „Udostępnij”. Telefon poprosi
              o zgodę na instalację z tego źródła. Kupony zapisane na stronie przenieś kopią JSON.
            </p>
          </div>
          <a
            href={`${import.meta.env.BASE_URL}Kaucjusz.apk`}
            download="Kaucjusz.apk"
            className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-line-strong text-sm font-medium text-ink hover:bg-surface-hover transition-colors"
          >
            <Download className="w-4 h-4 text-brand-ink shrink-0" />
            <span>Pobierz najnowszy APK</span>
          </a>
        </section>
      )}

      {appUpdate.supported && <AppUpdateCard state={appUpdate} />}

      <section className="bg-surface border border-line rounded-2xl p-5 space-y-3">
        <h2 id="theme-heading" className="font-display text-base font-semibold text-ink">
          Motyw
        </h2>
        <div
          role="group"
          aria-labelledby="theme-heading"
          className="flex p-1 rounded-xl bg-track"
        >
          {THEME_OPTIONS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={theme.setting === value}
              onClick={() => theme.setSetting(value)}
              className={`flex-1 min-h-[44px] px-2 rounded-lg text-sm font-medium transition-colors ${
                theme.setting === value ? 'bg-segment text-ink shadow-xs' : 'text-muted'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {reminders.supported && (
        <section className="bg-surface border border-line rounded-2xl p-5 space-y-2">
          <label className="flex items-center justify-between gap-4 min-h-[44px]">
            <span>
              <span className="block font-display text-base font-semibold text-ink">
                Przypomnienia o terminie ważności
              </span>
              <span className="block text-xs text-muted mt-0.5">
                Powiadomienie 3 dni przed końcem i w ostatnim dniu, około 10:00.
              </span>
            </span>
            <input
              type="checkbox"
              checked={reminders.enabled}
              onChange={async (e) => {
                setReminderError('');
                if (!(await reminders.setEnabled(e.target.checked))) {
                  setReminderError(
                    'Android blokuje powiadomienia. Włącz je dla Kaucjusza w ustawieniach telefonu.'
                  );
                }
              }}
              className="w-6 h-6 shrink-0 accent-brand-ink"
            />
          </label>
          {reminderError && <p className="text-xs font-medium text-danger">{reminderError}</p>}
        </section>
      )}

      {tillReminder.supported && <TillReminderCard state={tillReminder} />}
      {onIOS() && <ShortcutsReminderCard />}
      {navigator.maxTouchPoints > 0 && nearbyStore.supported && <NearbyStoreCard state={nearbyStore} />}
      {navigator.maxTouchPoints > 0 && <FlipQuestionCard />}

      {/* Backup & Export */}
      <section className="bg-surface border border-line rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-ink">
            Eksport i kopia zapasowa danych
          </h2>
          <p className="text-xs text-muted mt-1 tabular-nums">
            Aktualnie zapisane w telefonie: {vouchers.length}{' '}
            {pluralVouchers(vouchers.length)}.{' '}
            {backup.savedAt
              ? `Ostatnia kopia: ${new Date(backup.savedAt).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })}.`
              : 'Nie masz jeszcze kopii.'}
          </p>
          <p className="mt-3 rounded-xl bg-warn-soft border border-warn-line text-warn text-xs leading-relaxed p-3.5">
            {Capacitor.isNativePlatform()
              ? 'Kupony są tylko w tym telefonie. Po odinstalowaniu aplikacji lub zgubieniu telefonu przepadną.'
              : 'Kupony są tylko w tej przeglądarce. Po wyczyszczeniu jej danych lub zgubieniu telefonu przepadną.'}{' '}
            Co jakiś czas zrób „Kopię JSON” i zapisz ją gdzie indziej.
          </p>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportFile}
          className="hidden"
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={vouchers.length === 0}
            onClick={handleExportCSV}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-line-strong bg-surface text-sm font-medium text-ink hover:bg-surface-hover disabled:opacity-45 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-brand-ink shrink-0" />
            <span>Eksport CSV</span>
          </button>

          <button
            type="button"
            disabled={vouchers.length === 0}
            onClick={handleExportJSON}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-line-strong bg-surface text-sm font-medium text-ink hover:bg-surface-hover disabled:opacity-45 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-brand-ink shrink-0" />
            <span>Kopia JSON</span>
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-line-strong bg-surface text-sm font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
          >
            <FileUp className="w-4 h-4 text-brand-ink shrink-0" />
            <span>Import JSON</span>
          </button>
        </div>

        {feedback && (
          <p
            className={`text-xs font-medium rounded-xl px-3.5 py-2.5 ${
              feedback.type === 'ok'
                ? 'bg-brand-soft text-brand-ink'
                : 'bg-danger-soft text-danger'
            }`}
          >
            {feedback.text}
          </p>
        )}

        <label className="flex items-center justify-between gap-4 min-h-[44px] border-t border-line-soft pt-3">
          <span>
            <span className="block text-sm font-medium text-ink">Przypominaj o kopii</span>
            <span className="block text-xs text-muted mt-0.5">
              Gdy uzbiera się {REMIND_FROM} ważnych kuponów bez kopii, zobaczysz to na liście kuponów.
            </span>
          </span>
          <input
            type="checkbox"
            checked={backup.remind}
            onChange={(e) => backup.setRemind(e.target.checked)}
            className="w-6 h-6 shrink-0 accent-brand-ink"
          />
        </label>
      </section>

      <HelpSection />

      {vouchers.length > 0 && (
        <section className="bg-surface border border-line rounded-2xl p-5 space-y-3">
          <h2 className="font-display text-base font-semibold text-ink">Czyszczenie pamięci</h2>
          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-danger-line text-sm font-medium text-danger-strong hover:bg-danger-soft transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>Wyczyść wszystkie dane</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setConfirmClear(false);
                if (onClearAll()) setFeedback({ type: 'ok', text: 'Wyczyszczono wszystkie zapisane kupony.' });
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#DC2626] text-sm font-semibold text-white hover:bg-[#B91C1C] transition-colors whitespace-nowrap"
            >
              Potwierdź usunięcie wszystkiego
            </button>
          )}
        </section>
      )}
    </div>
  );
};
