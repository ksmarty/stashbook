import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { CameraOff, ImagePlus, RotateCcw, X } from 'lucide-react';
import type { IScannerControls } from '@zxing/browser';
import type { DecodeHintType } from '@zxing/library';
import { decodeBarcodeFromPhoto } from '../lib/barcodeImage';
import {
  queryCameraPermission,
  rememberCameraId,
  requestCameraStream,
  type CameraPermissionState,
} from '../lib/camera';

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
  initialStream?: Promise<MediaStream> | null;
};

export function BarcodeScanner({ onClose, onDetected, message, initialStream }: BarcodeScannerProps) {
  const [attempt, setAttempt] = useState(0);
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [permission, setPermission] = useState<CameraPermissionState>('unknown');
  const videoRef = useRef<HTMLVideoElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const lastCodeRef = useRef<{ value: string; at: number } | null>(null);
  const retryStreamRef = useRef<Promise<MediaStream> | null>(null);
  const onCloseRef = useRef(onClose);
  const onDetectedRef = useRef(onDetected);

  useEffect(() => {
    onCloseRef.current = onClose;
    onDetectedRef.current = onDetected;
  }, [onClose, onDetected]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Move focus to the dialog itself rather than the close button so opening the
  // scanner doesn't light up the X with a focus ring.
  useEffect(() => {
    sheetRef.current?.focus();
  }, []);

  useEffect(() => {
    let alive = true;
    void queryCameraPermission().then((state) => {
      if (alive) setPermission(state);
    });
    return () => {
      alive = false;
    };
  }, [attempt]);

  useEffect(() => {
    let cancelled = false;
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
      // The first attempt uses the stream already requested inside the click
      // handler, which keeps the permission prompt tied to a user gesture on
      // iOS. Retries request a fresh stream in their own click handler.
      const streamPromise =
        attempt === 0 && initialStream ? initialStream : retryStreamRef.current ?? requestCameraStream();
      const stream = await streamPromise;
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      rememberCameraId(stream);
      setPermission('granted');
      streamRef.current = stream;
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // ZXing attaches the stream and starts playback itself; a rejected early play is not fatal.
      }
      if (cancelled) return;

      // ZXing covers every package code OCS uses, including 2D DataMatrix and
      // GS1 DataBar, which the native BarcodeDetector API does not support.
      const [browser, library] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
      if (cancelled) return;

      const hints = new Map<DecodeHintType, unknown>();
      hints.set(library.DecodeHintType.POSSIBLE_FORMATS, [
        library.BarcodeFormat.EAN_13,
        library.BarcodeFormat.EAN_8,
        library.BarcodeFormat.UPC_A,
        library.BarcodeFormat.UPC_E,
        library.BarcodeFormat.CODE_128,
        library.BarcodeFormat.DATA_MATRIX,
        library.BarcodeFormat.QR_CODE,
        library.BarcodeFormat.RSS_14,
        library.BarcodeFormat.RSS_EXPANDED,
      ]);
      // GS1-128 encodes FNC1 as a separator; without this ZXing drops it and
      // the GTIN can run into the batch number.
      hints.set(library.DecodeHintType.ASSUME_GS1, true);
      hints.set(library.DecodeHintType.TRY_HARDER, true);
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
      if (caught instanceof DOMException && (caught.name === 'NotAllowedError' || caught.name === 'SecurityError')) {
        setPermission('denied');
      }
    });

    return () => {
      cancelled = true;
      window.removeEventListener('keydown', handleKeyDown);
      stopStream();
      document.body.style.overflow = previousOverflow;
    };
  }, [attempt, initialStream]);

  const retry = () => {
    setError(null);
    setStarting(true);
    lastCodeRef.current = null;
    const nextStream = requestCameraStream();
    void nextStream.catch(() => {});
    retryStreamRef.current = nextStream;
    setAttempt((value) => value + 1);
  };

  const choosePhoto = () => {
    setPhotoError(null);
    fileInputRef.current?.click();
  };

  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const raw = await decodeBarcodeFromPhoto(file);
      if (!mountedRef.current) return;
      if (!raw) {
        setPhotoError(
          'No barcode found in that photo. Get closer, keep the whole barcode in frame, and try again.',
        );
        return;
      }
      onDetectedRef.current(raw);
    } catch (caught: unknown) {
      if (!mountedRef.current) return;
      setPhotoError(caught instanceof Error ? caught.message : 'That photo could not be read.');
    } finally {
      if (mountedRef.current) setPhotoBusy(false);
    }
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
      <div className="scanner-sheet" ref={sheetRef} tabIndex={-1}>
        <header className="scanner-head">
          <div>
            <h2 id="scanner-title">Scan a barcode</h2>
            <p>Point at the barcode on the package — or pick a photo of one instead.</p>
          </div>
          <button type="button" className="icon-btn scanner-close" onClick={onClose} aria-label="Close scanner">
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="scanner-stage">
          <video ref={videoRef} className="scanner-video" muted playsInline autoPlay aria-label="Camera preview" />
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

        <div className="scanner-photo-row">
          <input
            ref={fileInputRef}
            className="scanner-file-input"
            type="file"
            accept="image/*"
            onChange={(event) => void handlePhotoChange(event)}
            tabIndex={-1}
            aria-hidden="true"
          />
          <button
            type="button"
            className="btn btn-secondary scanner-photo-btn"
            onClick={choosePhoto}
            disabled={photoBusy}
          >
            <ImagePlus size={16} aria-hidden="true" />
            {photoBusy ? 'Reading photo…' : 'Choose a photo'}
          </button>
        </div>

        {photoError && (
          <p className="scanner-feedback" role="alert">
            {photoError}
          </p>
        )}

        {message && (
          <p className="scanner-feedback" role="status">
            {message}
          </p>
        )}
        {permission === 'denied' ? (
          <p className="scanner-permission-note">
            Camera is blocked for this site. Set Camera to Allow in your browser’s site settings, then tap Try again.
          </p>
        ) : permission !== 'granted' ? (
          <p className="scanner-permission-note">Allow camera access once — your browser remembers it for Stashbook.</p>
        ) : null}
        <p className="scanner-hint">A match opens the log form with that product and size selected.</p>
      </div>
    </div>,
    document.body,
  );
}
