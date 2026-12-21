import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CameraOff, RotateCcw, X } from 'lucide-react';
import type { IScannerControls } from '@zxing/browser';
import type { DecodeHintType } from '@zxing/library';

type DetectedBarcode = { rawValue: string };

type BarcodeDetectorInstance = {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>;
};

type BarcodeDetectorConstructor = {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
};

const SCAN_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
const DETECT_INTERVAL_MS = 160;

function cameraErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return 'Camera permission was denied. Allow camera access for Stashbook in your browser settings, then try again.';
    }
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
      return 'No camera was found on this device.';
    }
    if (error.name === 'NotReadableError' || error.name === 'AbortError') {
      return 'The camera is busy in another app. Close it and try again.';
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Could not start the camera.';
}

type BarcodeScannerProps = {
  onClose: () => void;
  onDetected: (raw: string) => void;
  message?: string | null;
};

export function BarcodeScanner({ onClose, onDetected, message }: BarcodeScannerProps) {
  const [attempt, setAttempt] = useState(0);
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const lastCodeRef = useRef<{ value: string; at: number } | null>(null);
  const onCloseRef = useRef(onClose);
  const onDetectedRef = useRef(onDetected);

  useEffect(() => {
    onCloseRef.current = onClose;
    onDetectedRef.current = onDetected;
  }, [onClose, onDetected]);

  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;
    const video = videoRef.current;
    if (!video) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', handleKeyDown);

    const handleCode = (raw: string) => {
      const value = raw.trim();
      if (!value) return;
      const now = Date.now();
      const last = lastCodeRef.current;
      if (last && last.value === value && now - last.at < 2500) return;
      lastCodeRef.current = { value, at: now };
      onDetectedRef.current(value);
    };

    const stopStream = () => {
      controlsRef.current?.stop();
      controlsRef.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      video.srcObject = null;
    };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera scanning needs a secure connection (HTTPS). Open Stashbook over HTTPS and try again.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // ZXing attaches the stream and starts playback itself; a rejected early play is not fatal.
      }
      if (cancelled) return;

      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
      let detector: BarcodeDetectorInstance | null = null;
      if (Detector) {
        try {
          const supported = Detector.getSupportedFormats ? await Detector.getSupportedFormats() : SCAN_FORMATS;
          const formats = SCAN_FORMATS.filter((format) => supported.includes(format));
          if (formats.length > 0) detector = new Detector({ formats });
        } catch {
          detector = null;
        }
      }

      if (detector) {
        setStarting(false);
        setError(null);
        const tick = async () => {
          if (cancelled) return;
          try {
            const codes = await detector.detect(video);
            for (const code of codes) {
              if (code.rawValue) handleCode(code.rawValue);
            }
          } catch {
            // Detection throws while the video is still warming up; keep polling.
          }
          if (!cancelled) {
            timer = window.setTimeout(() => {
              void tick();
            }, DETECT_INTERVAL_MS);
          }
        };
        void tick();
        return;
      }

      const [browser, library] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
      if (cancelled) return;

      const hints = new Map<DecodeHintType, unknown>();
      hints.set(library.DecodeHintType.POSSIBLE_FORMATS, [
        library.BarcodeFormat.EAN_13,
        library.BarcodeFormat.EAN_8,
        library.BarcodeFormat.UPC_A,
        library.BarcodeFormat.UPC_E,
      ]);
      const reader = new browser.BrowserMultiFormatReader(hints, {
        delayBetweenScanAttempts: 140,
        delayBetweenScanSuccess: 600,
      });
      const controls = await reader.decodeFromStream(stream, video, (result) => {
        if (result) handleCode(result.getText());
      });
      if (cancelled) {
        controls.stop();
        return;
      }
      controlsRef.current = controls;
      setStarting(false);
      setError(null);
    };

    start().catch((caught: unknown) => {
      if (cancelled) return;
      stopStream();
      setStarting(false);
      setError(cameraErrorMessage(caught));
    });

    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
      stopStream();
      document.body.style.overflow = previousOverflow;
    };
  }, [attempt]);

  const retry = () => {
    setError(null);
    setStarting(true);
    lastCodeRef.current = null;
    setAttempt((value) => value + 1);
  };

  return createPortal(
    <div
      className="scanner-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanner-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="scanner-sheet">
        <header className="scanner-head">
          <div>
            <h2 id="scanner-title">Scan a barcode</h2>
            <p>Point at the barcode on the package.</p>
          </div>
          <button type="button" className="icon-btn scanner-close" onClick={onClose} aria-label="Close scanner" autoFocus>
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="scanner-stage">
          <video ref={videoRef} className="scanner-video" muted playsInline autoPlay aria-label="Camera preview" />
          <div className="scanner-frame" aria-hidden="true">
            <span className="scanner-corner scanner-corner-tl" />
            <span className="scanner-corner scanner-corner-tr" />
            <span className="scanner-corner scanner-corner-bl" />
            <span className="scanner-corner scanner-corner-br" />
          </div>
          {starting && !error && <p className="scanner-status">Starting camera…</p>}
          {error && (
            <div className="scanner-error" role="alert">
              <CameraOff size={26} aria-hidden="true" />
              <p>{error}</p>
              <button type="button" className="btn btn-sm scanner-retry-btn" onClick={retry}>
                <RotateCcw size={15} aria-hidden="true" />
                Try again
              </button>
            </div>
          )}
        </div>

        {message && (
          <p className="scanner-feedback" role="status">
            {message}
          </p>
        )}
        <p className="scanner-hint">A match opens the log form with that product and size selected.</p>
      </div>
    </div>,
    document.body,
  );
}
