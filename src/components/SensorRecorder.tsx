import { Capacitor } from '@capacitor/core';
import React, { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useKeepAwake } from '../hooks/useKeepAwake';
import { APP_VERSION_INFO } from '../lib/appVersion';
import { requestMotionAccess } from '../utils/flipSetting';
import { formatSensorReport, recordSensors } from '../utils/sensorReport';

const SECONDS = 10;

const BUTTON_CLASS =
  'w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2.5 rounded-xl border border-line-strong text-sm font-medium text-ink hover:bg-surface-hover transition-colors';

const Recording: React.FC<{ onDone: (report: string) => void }> = ({ onDone }) => {
  const [left, setLeft] = useState(SECONDS);
  // As on the screen with the code
  useKeepAwake();

  useEffect(() => {
    const recorder = recordSensors();
    const countdown = window.setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    const end = window.setTimeout(() => {
      const device = `${APP_VERSION_INFO.label}, ${Capacitor.isNativePlatform() ? 'APK' : 'strona'}, ${navigator.userAgent}`;
      onDone(formatSensorReport(recorder.stop(), device));
    }, SECONDS * 1000);
    return () => {
      window.clearInterval(countdown);
      window.clearTimeout(end);
      recorder.stop();
    };
  }, []);

  return (
    <p role="status" className="rounded-xl bg-brand-soft text-brand-ink text-sm font-medium p-3.5">
      Nagrywam, jeszcze {left} s. Połóż telefon ekranem w dół, policz do trzech i podnieś.
    </p>
  );
};

/** Records the motion sensor, so that a gesture that is not recognized can be examined. */
export const SensorRecorder: React.FC = () => {
  const [recording, setRecording] = useState(false);
  const [report, setReport] = useState('');
  const [copied, setCopied] = useState(false);

  const start = async () => {
    setReport('');
    setCopied(false);
    // A refusal is worth recording too: the report will say that there were no readings
    await requestMotionAccess();
    setRecording(true);
  };

  return (
    <details className="border-t border-line-soft pt-2">
      <summary className="min-h-[44px] flex items-center text-sm font-medium text-brand-ink cursor-pointer">
        Nie działa? Nagraj gest
      </summary>
      <div className="space-y-3 pt-1">
        {recording ? (
          <Recording
            onDone={(text) => {
              setReport(text);
              setRecording(false);
            }}
          />
        ) : (
          <button type="button" onClick={() => void start()} className={BUTTON_CLASS}>
            {report ? 'Nagraj jeszcze raz' : `Nagraj ${SECONDS} sekund`}
          </button>
        )}
        {report && (
          <>
            <textarea
              readOnly
              value={report}
              rows={6}
              aria-label="Wynik nagrania"
              className="w-full rounded-xl border border-line bg-surface-alt p-3 font-mono text-[11px] text-ink"
            />
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(report).then(
                  () => setCopied(true),
                  () => setCopied(false)
                );
              }}
              className={BUTTON_CLASS}
            >
              {copied ? <Check className="w-4 h-4 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
              <span>{copied ? 'Skopiowano' : 'Kopiuj wynik'}</span>
            </button>
          </>
        )}
        <p className="text-xs text-muted">
          Wynik zawiera odczyty czujnika, wersję apki i model przeglądarki lub telefonu. Nie ma w nim kuponów i nic nie
          jest wysyłane.
        </p>
      </div>
    </details>
  );
};
