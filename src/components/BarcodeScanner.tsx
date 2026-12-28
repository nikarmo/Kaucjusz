import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Camera,
  CameraOff,
  ClipboardPaste,
  Flashlight,
  ImageUp,
  Keyboard,
  Loader2,
  RefreshCw,
  RotateCcw,
  ScanBarcode,
  Zap,
  ZoomIn,
} from 'lucide-react';
import type { ParsedBarcodeResult } from '../types/voucher';
import {
  decodeBarcodeFromCanvas,
  decodeBarcodeFromFile,
  decodeTiltedBarcodeFromCanvas,
  ensureZXingReady,
} from '../utils/barcodeDecoder';
import {
  cameraErrorMessage,
  describePlatform,
  openCamera,
  queryCameraPermission,
} from '../utils/cameraAccess';
import {
  extractReceiptDataFromBlob,
  prewarmReceiptOcr,
  type ReceiptOcrResult,
} from '../utils/receiptOcr';
import { findSharedVoucher, type SharedVoucher } from '../utils/voucherLink';
import { parseDepositBarcode } from '../utils/voucherParser';

interface BarcodeScannerProps {
  onDetected: (result: ParsedBarcodeResult) => void;
  /** Link pasted instead of a code; null when it is damaged. */
  onLink: (voucher: SharedVoucher | null) => void;
  /** Picture shared from another app, read like one from the gallery. */
  incomingImage: File | null;
  onIncomingDone: () => void;
  isActive: boolean;
}

interface NativeImageCapture {
  takePhoto: () => Promise<Blob>;
}

const BLANK_POSTER =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

export const BarcodeScanner: React.FC<BarcodeScannerProps> = ({
  onDetected,
  onLink,
  incomingImage,
  onIncomingDone,
  isActive,
}) => {
  const [mode, setMode] = useState<'camera' | 'manual'>('camera');
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'running' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [zoom2x, setZoom2x] = useState(false);
  const [autoScan, setAutoScan] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [pasteError, setPasteError] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [shutterFlash, setShutterFlash] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const decodingRef = useRef(false);
  const frameTickRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const phoneCameraInputRef = useRef<HTMLInputElement | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const mountedRef = useRef(true);
  const zoom2xRef = useRef(false);
  const autoScanRef = useRef(false);

  useEffect(() => {
    autoScanRef.current = autoScan;
  }, [autoScan]);

  useEffect(() => {
    zoom2xRef.current = zoom2x;
    const track = trackRef.current;
    if (!track) return;
    try {
      const caps = track.getCapabilities?.() as MediaTrackCapabilities & {
        zoom?: { min: number; max: number };
      };
      if (caps?.zoom) {
        const target = zoom2x ? Math.min(2, caps.zoom.max) : Math.max(1, caps.zoom.min);
        void track.applyConstraints({
          advanced: [{ zoom: target } as MediaTrackConstraintSet],
        });
      }
    } catch {
      // Digital crop zoom still works via canvas
    }
  }, [zoom2x]);

  const clearCapturedPreview = useCallback(() => {
    setCapturedPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPhotoError('');
  }, []);

  const stopAutoScanTimer = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    decodingRef.current = false;
  }, []);

  const stopCamera = useCallback(() => {
    stopAutoScanTimer();

    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
    streamRef.current = null;
    trackRef.current = null;

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    if (mountedRef.current) {
      setTorchOn(false);
      setTorchSupported(false);
      setCameraState('idle');
    }
  }, [stopAutoScanTimer]);

  const handleDecoded = useCallback(
    (
      decodedText: string,
      formatName?: string,
      receiptImageBlob?: Blob,
      receiptRotationDeg?: number,
      pendingOcrPromise?: Promise<ReceiptOcrResult>
    ) => {
      const now = Date.now();
      const trimmed = decodedText.trim();
      if (!trimmed) return;
      if (lastScanRef.current.code === trimmed && now - lastScanRef.current.at < 2500) {
        return;
      }
      lastScanRef.current = { code: trimmed, at: now };

      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(70);
      }

      const parsed = parseDepositBarcode(trimmed, formatName || 'CODE_128');
      if (receiptImageBlob) {
        parsed.receiptImageBlob = receiptImageBlob;
      }
      if (receiptRotationDeg !== undefined) {
        parsed.receiptRotationDeg = receiptRotationDeg;
      }
      if (pendingOcrPromise) {
        parsed.pendingOcrPromise = pendingOcrPromise;
      }
      clearCapturedPreview();
      onDetected(parsed);
    },
    [clearCapturedPreview, onDetected]
  );

  const scanCurrentVideoFrame = useCallback(async () => {
    if (!autoScanRef.current || decodingRef.current) return;
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }

    decodingRef.current = true;
    try {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const tick = frameTickRef.current++;

      if (!canvasRef.current) {
        canvasRef.current = document.createElement('canvas');
      }
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      const isDigitalZoom = zoom2xRef.current;
      let sx = 0;
      let sy = 0;
      let sw = vw;
      let sh = vh;

      if (isDigitalZoom) {
        sw = Math.round(vw * 0.7);
        sh = Math.round(vh * 0.7);
        sx = Math.round((vw - sw) / 2);
        sy = Math.round((vh - sh) / 2);
      }

      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      canvas.width = Math.max(1, Math.round(sw * scale));
      canvas.height = Math.max(1, Math.round(sh * scale));
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

      const runThermalBooster = tick % 2 === 1;
      let result = await decodeBarcodeFromCanvas(canvas, { runThermalBooster });
      if (!result && tick % 4 === 3) {
        result = await decodeTiltedBarcodeFromCanvas(canvas);
      }

      if (result && mountedRef.current) {
        // Capture full-resolution video frame so OCR sees the whole receipt (store + total)
        let frameBlob: Blob | undefined;
        try {
          const snapCanvas = document.createElement('canvas');
          const snapScale = Math.min(1, 1600 / Math.max(vw, vh));
          snapCanvas.width = Math.max(1, Math.round(vw * snapScale));
          snapCanvas.height = Math.max(1, Math.round(vh * snapScale));
          const sctx = snapCanvas.getContext('2d');
          if (sctx) {
            sctx.drawImage(video, 0, 0, snapCanvas.width, snapCanvas.height);
            frameBlob = await new Promise<Blob | undefined>((resolve) =>
              snapCanvas.toBlob((b) => resolve(b || undefined), 'image/jpeg', 0.92)
            );
          }
        } catch {
          frameBlob = undefined;
        }
        handleDecoded(result.text, result.format, frameBlob, result.rotationDeg);
      }
    } catch {
      // Ignore transient frame errors
    } finally {
      decodingRef.current = false;
    }
  }, [handleDecoded]);

  const startCamera = useCallback(async () => {
    if (!mountedRef.current) return;
    ensureZXingReady();
    setErrorMessage('');
    // Resets the state to idle, so it has to come first
    stopCamera();
    setCameraState('starting');

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setCameraState('error');
      setErrorMessage(
        'Ta przeglądarka nie udostępnia aparatu. Użyj przycisku galerii lub wpisz kod ręcznie.'
      );
      return;
    }

    const startedAt = performance.now();
    try {
      const stream = await openCamera();

      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      const track = stream.getVideoTracks()[0] || null;
      trackRef.current = track;

      if (track) {
        try {
          const caps = track.getCapabilities?.() as MediaTrackCapabilities & {
            torch?: boolean;
            focusMode?: string[];
          };
          setTorchSupported(Boolean(caps?.torch));
          if (caps?.focusMode && caps.focusMode.includes('continuous')) {
            await track.applyConstraints({
              advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
            });
          }
        } catch {
          setTorchSupported(false);
        }
      }

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }

      if (!mountedRef.current) {
        stopCamera();
        return;
      }

      setCameraState('running');
      frameTickRef.current = 0;
    } catch (err) {
      if (!mountedRef.current) return;
      const elapsed = performance.now() - startedAt;
      const permission = await queryCameraPermission();
      if (!mountedRef.current) return;
      setErrorMessage(cameraErrorMessage(err, permission?.state, describePlatform(), elapsed < 400));
      setCameraState('error');
    }
  }, [stopCamera]);

  // Start by itself once the user unblocks the camera in the browser settings
  useEffect(() => {
    if (cameraState !== 'error' || !isActive || mode !== 'camera') return;
    let cancelled = false;
    let status: PermissionStatus | undefined;
    const onChange = () => {
      if (status?.state === 'granted') void startCamera();
    };
    void queryCameraPermission().then((s) => {
      if (cancelled || !s) return;
      status = s;
      s.addEventListener('change', onChange);
    });
    return () => {
      cancelled = true;
      status?.removeEventListener('change', onChange);
    };
  }, [cameraState, isActive, mode, startCamera]);

  // Run auto-scan interval only when user explicitly enables Auto-skan
  useEffect(() => {
    if (cameraState === 'running' && autoScan && !capturedPreviewUrl && !photoBusy) {
      frameTickRef.current = 0;
      scanTimerRef.current = window.setInterval(() => {
        void scanCurrentVideoFrame();
      }, 280);
      return () => {
        stopAutoScanTimer();
      };
    }
    stopAutoScanTimer();
  }, [cameraState, autoScan, capturedPreviewUrl, photoBusy, scanCurrentVideoFrame, stopAutoScanTimer]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    // The camera can wait until a shared picture is read
    if (isActive && incomingImage) return;
    if (isActive && mode === 'camera') {
      const timer = window.setTimeout(() => {
        void startCamera();
      }, 100);
      // Quietly warm up the offline OCR worker in the background while user frames the receipt
      const ocrWarmTimer = window.setTimeout(() => {
        prewarmReceiptOcr();
      }, 700);
      return () => {
        window.clearTimeout(timer);
        window.clearTimeout(ocrWarmTimer);
        stopCamera();
      };
    } else {
      stopCamera();
      clearCapturedPreview();
    }
  }, [isActive, mode, incomingImage, startCamera, stopCamera, clearCapturedPreview]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchSupported) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const processReceiptFile = useCallback(
    async (file: File) => {
      setPhotoBusy(true);
      setPhotoError('');

      const previewUrl = URL.createObjectURL(file);
      setCapturedPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return previewUrl;
      });

      try {
        // Start offline OCR in parallel on the background worker while ZXing decodes the barcode
        const ocrPromise = extractReceiptDataFromBlob(file);
        const result = await decodeBarcodeFromFile(file);
        if (!mountedRef.current) return;

        if (result) {
          handleDecoded(result.text, result.format, file, result.rotationDeg, ocrPromise);
        } else {
          setPhotoError(
            'Nie udało się odczytać kodu kreskowego z tego zdjęcia. Zrób wyraźniejsze zdjęcie całego kuponu lub wpisz kod ręcznie.'
          );
        }
      } catch {
        if (!mountedRef.current) return;
        setPhotoError(
          'Nie udało się przetworzyć zdjęcia. Spróbuj ponownie albo wpisz numer kodu ręcznie.'
        );
      } finally {
        if (mountedRef.current) {
          setPhotoBusy(false);
        }
      }
    },
    [handleDecoded]
  );

  const handledImageRef = useRef<File | null>(null);
  useEffect(() => {
    if (!incomingImage || !isActive || handledImageRef.current === incomingImage) return;
    handledImageRef.current = incomingImage;
    setMode('camera');
    void processReceiptFile(incomingImage).finally(onIncomingDone);
  }, [incomingImage, isActive, processReceiptFile, onIncomingDone]);

  const capturePhotoFromCamera = async () => {
    if (photoBusy || cameraState !== 'running') return;
    const video = videoRef.current;
    const track = trackRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) return;

    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 160);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(30);
    }

    setPhotoBusy(true);
    setPhotoError('');

    try {
      let blob: Blob | null = null;

      // 1. Prefer native ImageCapture.takePhoto() for full hardware sensor resolution & sharpness
      if (track && !zoom2xRef.current) {
        try {
          const ImageCaptureCtor = (
            window as unknown as {
              ImageCapture?: new (t: MediaStreamTrack) => NativeImageCapture;
            }
          ).ImageCapture;
          if (typeof ImageCaptureCtor === 'function') {
            const ic = new ImageCaptureCtor(track);
            blob = await ic.takePhoto();
          }
        } catch {
          blob = null;
        }
      }

      // 2. Fallback: full-resolution frame capture from the active HD video stream
      if (!blob) {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const isDigitalZoom = zoom2xRef.current;
        const sw = isDigitalZoom ? Math.round(vw * 0.7) : vw;
        const sh = isDigitalZoom ? Math.round(vh * 0.7) : vh;
        const sx = Math.round((vw - sw) / 2);
        const sy = Math.round((vh - sh) / 2);

        const snapCanvas = document.createElement('canvas');
        snapCanvas.width = sw;
        snapCanvas.height = sh;
        const sctx = snapCanvas.getContext('2d');
        if (sctx) {
          sctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);
          blob = await new Promise<Blob | null>((resolve) =>
            snapCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.94)
          );
        }
      }

      if (!blob) {
        setPhotoBusy(false);
        setPhotoError('Nie udało się zapisać klatki z aparatu. Spróbuj ponownie.');
        return;
      }

      const file = new File([blob], `kupon-${Date.now()}.jpg`, {
        type: blob.type || 'image/jpeg',
      });
      await processReceiptFile(file);
    } catch {
      if (mountedRef.current) {
        setPhotoBusy(false);
        setPhotoError('Błąd podczas robienia zdjęcia. Spróbuj ponownie.');
      }
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processReceiptFile(file);
  };

  const handleRetake = () => {
    clearCapturedPreview();
    if (cameraState !== 'running' && mode === 'camera' && isActive) {
      void startCamera();
    }
  };

  const handlePaste = async () => {
    setPasteError('');
    let text: string;
    try {
      text = (await navigator.clipboard.readText()).trim();
    } catch {
      return setPasteError('Nie udało się wkleić. Przytrzymaj palec na polu powyżej i wybierz „Wklej”.');
    }
    const linked = findSharedVoucher(text);
    if (linked !== undefined) onLink(linked);
    else setPasteError('W schowku nie ma linku do kuponu.');
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    const linked = findSharedVoucher(cleaned);
    if (linked !== undefined) {
      if (linked) setManualCode('');
      onLink(linked);
      return;
    }
    const fmt = /^\d{13}$/.test(cleaned)
      ? 'EAN_13'
      : /^\d{8}$/.test(cleaned)
      ? 'EAN_8'
      : 'CODE_128';
    const parsed = parseDepositBarcode(cleaned, fmt);
    setManualCode('');
    onDetected(parsed);
  };

  return (
    <div className={`flex flex-col gap-3.5 ${mode === 'camera' ? 'scanner-screen' : ''}`}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoUpload}
        className="hidden"
      />
      {/* Opens the phone's own camera app, which needs no permission for this page */}
      <input
        ref={phoneCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handlePhotoUpload}
        className="hidden"
      />

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 bg-track rounded-xl">
        <button
          type="button"
          onClick={() => setMode('camera')}
          className={`flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
            mode === 'camera'
              ? 'bg-segment text-ink shadow-xs'
              : 'text-muted hover:text-ink'
          }`}
        >
          <Camera className="w-4 h-4 shrink-0" />
          <span>Aparat</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('manual')}
          className={`flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
            mode === 'manual'
              ? 'bg-segment text-ink shadow-xs'
              : 'text-muted hover:text-ink'
          }`}
        >
          <Keyboard className="w-4 h-4 shrink-0" />
          <span>Wpisz kod</span>
        </button>
      </div>

      {mode === 'camera' ? (
        <div data-theme="light" className="bg-camera border border-camera-line rounded-2xl overflow-hidden shadow-sm">
          {/* Tall full-frame portrait camera preview */}
          <div className="relative bg-camera scanner-preview w-full overflow-hidden flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              // Android WebView draws its own grey play icon until the first frame
              poster={BLANK_POSTER}
              className={`w-full h-full object-cover transition-transform duration-200 ${
                zoom2x ? 'scale-125' : 'scale-100'
              } ${cameraState === 'running' && !capturedPreviewUrl ? 'opacity-100' : 'opacity-0'}`}
            />

            {/* Frozen captured photo preview during decoding or retry */}
            {capturedPreviewUrl && (
              <img
                src={capturedPreviewUrl}
                alt="Zrobione zdjęcie kuponu"
                className="absolute inset-0 w-full h-full object-contain bg-camera"
              />
            )}

            {/* Shutter flash feedback */}
            {shutterFlash && (
              <div className="pointer-events-none absolute inset-0 bg-white/70 transition-opacity" />
            )}

            {/* Full-receipt framing corner guides (unobstructed view of whole receipt) */}
            {cameraState === 'running' && !capturedPreviewUrl && (
              <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="bg-black/55 backdrop-blur-xs text-white/95 text-xs font-medium px-3 py-1.5 rounded-lg max-w-[70%]">
                    {autoScan
                      ? 'Auto-skan aktywny — nakieruj na kupon'
                      : 'Ujmij cały kupon i zrób zdjęcie'}
                  </div>
                </div>

                {/* Subtle full-frame corner markers */}
                <div className="relative flex-1 my-3 mx-2">
                  <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-white/80 rounded-tl-lg" />
                  <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-white/80 rounded-tr-lg" />
                  <div className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-white/80 rounded-bl-lg" />
                  <div className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-white/80 rounded-br-lg" />
                </div>
              </div>
            )}

            {/* Top-right floating camera tools (Zoom + Torch) */}
            {cameraState === 'running' && !capturedPreviewUrl && (
              <div className="absolute top-3.5 right-3.5 flex flex-col items-end gap-2">
                <button
                  type="button"
                  onClick={() => setZoom2x((prev) => !prev)}
                  aria-label={zoom2x ? 'Wyłącz przybliżenie 2x' : 'Włącz przybliżenie 2x'}
                  className={`min-h-[44px] min-w-[44px] px-2.5 flex items-center justify-center gap-1 rounded-xl text-xs font-semibold backdrop-blur-xs transition-colors ${
                    zoom2x
                      ? 'bg-brand text-white'
                      : 'bg-black/55 text-white hover:bg-black/75'
                  }`}
                >
                  <ZoomIn className="w-4 h-4 shrink-0" />
                  <span>{zoom2x ? '2×' : '1×'}</span>
                </button>

                {torchSupported && (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    aria-label={torchOn ? 'Wyłącz latarkę' : 'Włącz latarkę'}
                    className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl backdrop-blur-xs transition-colors ${
                      torchOn
                        ? 'bg-brand text-white'
                        : 'bg-black/55 text-white hover:bg-black/75'
                    }`}
                  >
                    <Flashlight className="w-5 h-5" />
                  </button>
                )}
              </div>
            )}

            {/* Analyzing photo overlay */}
            {photoBusy && (
              <div className="absolute inset-0 bg-black/55 backdrop-blur-[2px] flex flex-col items-center justify-center gap-3 p-6 text-white text-center">
                <Loader2 className="w-9 h-9 animate-spin text-camera-accent" />
                <p className="text-sm font-medium">Odczytywanie kodu z kuponu...</p>
              </div>
            )}

            {/* Decode error overlay on captured photo */}
            {!photoBusy && photoError && capturedPreviewUrl && (
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/80 to-transparent pt-10 pb-4 px-4 text-white">
                <p className="text-xs text-white/90 leading-relaxed mb-3">{photoError}</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRetake}
                    className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white text-ink text-sm font-semibold hover:bg-white/90 transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>Zrób ponownie</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearCapturedPreview();
                      setMode('manual');
                    }}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white/15 text-white text-sm font-medium hover:bg-white/25 transition-colors whitespace-nowrap"
                  >
                    <Keyboard className="w-4 h-4 shrink-0" />
                    <span>Wpisz ręcznie</span>
                  </button>
                </div>
              </div>
            )}

            {/* Loading Camera Overlay */}
            {cameraState === 'starting' && !capturedPreviewUrl && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-camera text-white/80 gap-3 p-6">
                <Camera className="w-8 h-8 text-camera-accent" />
                <p className="text-sm font-medium">Uruchamianie aparatu...</p>
              </div>
            )}

            {/* Camera Error Overlay */}
            {cameraState === 'error' && !capturedPreviewUrl && (
              <div className="absolute inset-0 overflow-y-auto flex bg-camera-alt text-white p-4 text-center">
                <div className="m-auto flex flex-col items-center">
                  <CameraOff className="w-8 h-8 shrink-0 text-white/60 mb-3" />
                  <p className="text-sm text-white/85 max-w-xs leading-relaxed">
                    {errorMessage}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white text-ink text-sm font-medium hover:bg-white/90 transition-colors"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Spróbuj ponownie</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => phoneCameraInputRef.current?.click()}
                      className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-brand text-white text-sm font-medium hover:bg-brand-hover transition-colors"
                    >
                      <Camera className="w-4 h-4" />
                      <span>Aparat telefonu</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Native-style camera shutter dock */}
          <div className="px-4 py-4 bg-inverse border-t border-white/10 grid grid-cols-3 items-center gap-2">
            {/* Left: Gallery */}
            <div className="flex justify-start">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex flex-col items-center justify-center gap-1 min-h-[52px] min-w-[68px] px-2.5 py-1.5 rounded-xl text-white/85 hover:bg-white/10 active:scale-95 transition-all disabled:opacity-50"
              >
                <ImageUp className="w-5 h-5 text-camera-accent" />
                <span className="text-[11px] font-medium">Galeria</span>
              </button>
            </div>

            {/* Center: Tactile Shutter Button */}
            <div className="flex justify-center">
              <button
                type="button"
                disabled={photoBusy || cameraState !== 'running' || Boolean(capturedPreviewUrl)}
                onClick={() => void capturePhotoFromCamera()}
                aria-label="Zrób zdjęcie kuponu"
                className="w-[68px] h-[68px] rounded-full border-[3px] border-white p-1 flex items-center justify-center active:scale-92 transition-transform disabled:opacity-40"
              >
                <span className="w-full h-full rounded-full bg-white hover:bg-[#E7F5EE] transition-colors flex items-center justify-center">
                  <Camera className="w-6 h-6 text-brand-ink" />
                </span>
              </button>
            </div>

            {/* Right: Optional Auto-scan toggle */}
            <div className="flex justify-end">
              <button
                type="button"
                disabled={photoBusy || cameraState !== 'running'}
                onClick={() => setAutoScan((prev) => !prev)}
                aria-pressed={autoScan}
                className={`inline-flex flex-col items-center justify-center gap-1 min-h-[52px] min-w-[68px] px-2.5 py-1.5 rounded-xl transition-all disabled:opacity-40 ${
                  autoScan
                    ? 'bg-brand text-white'
                    : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                {autoScan ? (
                  <Zap className="w-5 h-5 text-camera-accent-soft" />
                ) : (
                  <ScanBarcode className="w-5 h-5" />
                )}
                <span className="text-[11px] font-medium whitespace-nowrap">
                  {autoScan ? 'Auto: Wł.' : 'Auto-skan'}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleManualSubmit}
          className="bg-surface border border-line rounded-2xl p-5 space-y-4"
        >
          <div>
            <label
              htmlFor="manual-barcode-input"
              className="block text-sm font-medium text-ink mb-1.5"
            >
              Numer kodu lub link do kuponu
            </label>
            <input
              id="manual-barcode-input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="np. 9841472552221179751907300603"
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-line-strong bg-surface-alt font-mono text-base tracking-wider text-ink placeholder:text-placeholder focus:outline-none focus:ring-2 focus:ring-brand-ink focus:border-brand-ink"
            />
            <p className="mt-2 text-xs text-muted">
              Obsługuje kody CODE-128 (Biedronka, Lidl, RVM Systems), EAN-13, EAN-8, ITF i QR oraz linki
              udostępnione z Kaucjusza.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="flex-1 min-h-[48px] px-5 py-2.5 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-hover disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              Dalej — uzupełnij sklep i kwotę
            </button>
          </div>

          {/* The Android app receives links directly */}
          {!Capacitor.isNativePlatform() && typeof navigator.clipboard?.readText === 'function' && (
            <div className="border-t border-line-soft pt-4">
              <button
                type="button"
                onClick={() => void handlePaste()}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2.5 rounded-xl border border-line-strong text-sm font-medium text-ink hover:bg-surface-hover transition-colors"
              >
                <ClipboardPaste className="w-4 h-4 text-muted shrink-0" />
                <span>Wklej link</span>
              </button>
              {pasteError && (
                <p role="alert" className="mt-2 text-xs text-danger">
                  {pasteError}
                </p>
              )}
            </div>
          )}
        </form>
      )}

      {mode === 'camera' && (
        <p className="hidden lg:block px-1 text-xs text-muted">
          Cały kupon w kadrze ułatwia automatyczny odczyt sklepu i kwoty.
        </p>
      )}
    </div>
  );
};
