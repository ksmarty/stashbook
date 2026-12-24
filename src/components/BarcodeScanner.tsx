import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { CameraOff, ImagePlus, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { decodeBarcodeFromFrame, decodeBarcodeFromPhoto } from '../lib/barcodeImage';
import {
  cameraZoomRange,
  focusCameraAt,
  queryCameraPermission,
  rememberCameraId,
  requestCameraStream,
  setCameraZoom,
  type CameraFocusResult,
  type CameraPermissionState,
} from '../lib/camera';

const MAX_LIVE_EDGE = 1280;
const MIN_ZOOM = 1;
const MAX_SOFTWARE_ZOOM = 4;
const ZOOM_ROUNDING = 10;
const TAP_SLOP = 10;

function formatZoom(value: number): string {
  return `${Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)}×`;
}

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

type FocusRing = {
  x: number;
  y: number;
  phase: 'focusing' | CameraFocusResult;
  id: number;
};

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
  const [focusRing, setFocusRing] = useState<FocusRing | null>(null);
  const [focusNote, setFocusNote] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const focusRingTimer = useRef<number | null>(null);
  const focusNoteTimer = useRef<number | null>(null);
  const focusRingId = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const streamRef = useRef<MediaStream | null>(null);
  const lastCodeRef = useRef<{ value: string; at: number } | null>(null);
  const retryStreamRef = useRef<Promise<MediaStream> | null>(null);
  const onCloseRef = useRef(onClose);
  const onDetectedRef = useRef(onDetected);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [maxZoom, setMaxZoom] = useState(MAX_SOFTWARE_ZOOM);
  const [hardwareZoom, setHardwareZoom] = useState(false);
  const zoomRef = useRef(MIN_ZOOM);
  const maxZoomRef = useRef(MAX_SOFTWARE_ZOOM);
  const hardwareZoomRef = useRef(false);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const tapRef = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
    onDetectedRef.current = onDetected;
  }, [onClose, onDetected]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (focusRingTimer.current) window.clearTimeout(focusRingTimer.current);
      if (focusNoteTimer.current) window.clearTimeout(focusNoteTimer.current);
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

    let scanTimer: number | null = null;

    const stopStream = () => {
      if (scanTimer !== null) {
        window.clearTimeout(scanTimer);
        scanTimer = null;
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      video.srcObject = null;
    };

    const start = async () => {
      // The first attempt uses the stream already requested inside the click
      // handler, which keeps the permission prompt tied to a user gesture on
      // iOS. Retries request a fresh stream in their own click handler.
      const initial = await (attempt === 0 && initialStream ? initialStream : retryStreamRef.current ?? requestCameraStream());
      // React StrictMode (dev) runs this effect, its cleanup, then the effect
      // again. Cleanup stops the tracks of the shared first-run stream, leaving
      // the second run looking at ended tracks (a 2x2 static video). Detect
      // that and open a fresh stream instead of scanning a dead preview.
      let stream = initial;
      if (stream.getVideoTracks().every((track) => track.readyState === 'ended')) {
        stream = await requestCameraStream();
      }
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      rememberCameraId(stream);
      setPermission('granted');

      const zoomRange = cameraZoomRange(stream);
      const nativeMax = zoomRange ? Math.min(MAX_SOFTWARE_ZOOM, zoomRange.max) : MIN_ZOOM;
      const hasNativeZoom = zoomRange !== null && nativeMax > MIN_ZOOM;
      hardwareZoomRef.current = hasNativeZoom;
      setHardwareZoom(hasNativeZoom);
      const nextMax = hasNativeZoom ? nativeMax : MAX_SOFTWARE_ZOOM;
      maxZoomRef.current = nextMax;
      setMaxZoom(nextMax);
      const currentZoom = Math.min(zoomRef.current, nextMax);
      zoomRef.current = currentZoom;
      setZoom(currentZoom);
      if (hasNativeZoom && currentZoom > MIN_ZOOM) {
        void setCameraZoom(stream, currentZoom).then((applied) => {
          if (applied || cancelled || !mountedRef.current) return;
          hardwareZoomRef.current = false;
          setHardwareZoom(false);
          maxZoomRef.current = MAX_SOFTWARE_ZOOM;
          setMaxZoom(MAX_SOFTWARE_ZOOM);
        });
      }

      streamRef.current = stream;
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // A rejected early play resolves once the painted frame arrives; the
        // video element is muted and playsInline, so retry a moment later.
      }
      if (cancelled) return;

      if (!video.videoWidth || !video.videoHeight) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(waitTimer);
            video.removeEventListener('loadedmetadata', finish);
            resolve();
          };
          const waitTimer = window.setTimeout(finish, 1200);
          video.addEventListener('loadedmetadata', finish);
        });
      }
      if (cancelled) return;
      if (!video.videoWidth || !video.videoHeight) {
        throw new Error('The camera opened, but its preview is not ready yet. Tap Try again.');
      }

      // Live frames use the same bundled zxing-wasm engine as photo upload,
      // which reads QR codes and the dense GS1 Data Matrix / DataBar package
      // codes used on OCS products. Decoding is asynchronous; each frame waits
      // for the previous decode before sampling the next one.
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('This browser cannot read the camera preview.');

      const scheduleScan = (delay = 120) => {
        if (cancelled) return;
        scanTimer = window.setTimeout(() => {
          void scanFrame();
        }, delay);
      };

      const scanFrame = async () => {
        if (cancelled) return;
        try {
          const frameWidth = video.videoWidth;
          const frameHeight = video.videoHeight;
          if (!frameWidth || !frameHeight) {
            scheduleScan(160);
            return;
          }
          const scale = Math.min(1, MAX_LIVE_EDGE / Math.max(frameWidth, frameHeight));
          const width = Math.max(1, Math.round(frameWidth * scale));
          const height = Math.max(1, Math.round(frameHeight * scale));
          if (canvas.width !== width) canvas.width = width;
          if (canvas.height !== height) canvas.height = height;

          // Native track zoom changes the camera frame itself. When the device
          // has no zoom control (iOS Safari, most laptops), crop the centre of
          // the frame to the same zoom factor and scale it back up. The preview
          // mirrors that crop with a CSS transform, so both views agree.
          const zoomFactor = hardwareZoomRef.current ? MIN_ZOOM : zoomRef.current;
          const sourceWidth = frameWidth / zoomFactor;
          const sourceHeight = frameHeight / zoomFactor;
          const sourceX = (frameWidth - sourceWidth) / 2;
          const sourceY = (frameHeight - sourceHeight) / 2;
          context.drawImage(video, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, width, height);
          const image = context.getImageData(0, 0, width, height);
          const raw = await decodeBarcodeFromFrame(image);
          if (cancelled) return;
          if (raw) handleCode(raw);
          scheduleScan();
        } catch (caught: unknown) {
          if (cancelled) return;
          setStarting(false);
          setError(
            caught instanceof Error && caught.message
              ? caught.message
              : 'The camera opened, but barcode scanning could not start. Tap Try again.',
          );
        }
      };

      setStarting(false);
      setError(null);
      scheduleScan();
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

  const clearFocusTimers = () => {
    if (focusRingTimer.current) window.clearTimeout(focusRingTimer.current);
    if (focusNoteTimer.current) window.clearTimeout(focusNoteTimer.current);
  };

  const applyZoom = (value: number) => {
    const limit = maxZoomRef.current;
    const clamped = Math.min(limit, Math.max(MIN_ZOOM, value));
    const next = Math.round(clamped * ZOOM_ROUNDING) / ZOOM_ROUNDING;
    if (Math.abs(next - zoomRef.current) < 0.001) return;
    zoomRef.current = next;
    setZoom(next);

    if (!hardwareZoomRef.current) return;
    const stream = streamRef.current;
    void setCameraZoom(stream, next).then((applied) => {
      if (applied || !mountedRef.current || streamRef.current !== stream) return;
      // The native zoom call was rejected mid-session. Keep the chosen zoom
      // with the centre-crop fallback instead of snapping back to 1×.
      hardwareZoomRef.current = false;
      setHardwareZoom(false);
      maxZoomRef.current = MAX_SOFTWARE_ZOOM;
      setMaxZoom(MAX_SOFTWARE_ZOOM);
    });
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (starting || error || photoBusy) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is a convenience for drags off the preview; taps still work.
    }
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    const count = pointersRef.current.size;
    if (count === 1) {
      tapRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
      pinchRef.current = null;
      return;
    }

    tapRef.current = null;
    if (count !== 2) return;
    const points = Array.from(pointersRef.current.values());
    const first = points[0];
    const second = points[1];
    if (!first || !second) return;
    pinchRef.current = {
      distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
      zoom: zoomRef.current,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const tracked = pointersRef.current.get(event.pointerId);
    if (!tracked) return;
    const nextPoint = { x: event.clientX, y: event.clientY };
    pointersRef.current.set(event.pointerId, nextPoint);

    const tap = tapRef.current;
    if (tap && tap.id === event.pointerId && !pinchRef.current) {
      if (Math.hypot(nextPoint.x - tap.x, nextPoint.y - tap.y) > TAP_SLOP) tap.moved = true;
    }

    const pinch = pinchRef.current;
    if (!pinch || pointersRef.current.size < 2) return;
    const points = Array.from(pointersRef.current.values());
    const first = points[0];
    const second = points[1];
    if (!first || !second) return;
    const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
    applyZoom(pinch.zoom * (distance / pinch.distance));
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!pointersRef.current.delete(event.pointerId)) return;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // The browser already released capture when the pointer lifted.
    }

    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (pointersRef.current.size > 0) return;

    const tap = tapRef.current;
    tapRef.current = null;
    if (tap && tap.id === event.pointerId && !tap.moved) {
      handleFocusTap(event.clientX, event.clientY);
    }
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLButtonElement>) => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    const tap = tapRef.current;
    if (tap && tap.id === event.pointerId) tapRef.current = null;
    if (pointersRef.current.size === 0) tapRef.current = null;
  };

  const handleFocusTap = (clientX: number | null, clientY: number | null) => {
    const stage = stageRef.current;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!stage || !video || !stream || starting || error) return;

    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const localX = clientX === null ? rect.width / 2 : Math.min(rect.width, Math.max(0, clientX - rect.left));
    const localY = clientY === null ? rect.height / 2 : Math.min(rect.height, Math.max(0, clientY - rect.top));

    // The preview uses object-fit: cover, so map the tap through the same crop
    // before handing normalized coordinates to the camera track.
    let pointX = localX / rect.width;
    let pointY = localY / rect.height;
    const frameWidth = video.videoWidth;
    const frameHeight = video.videoHeight;
    if (frameWidth > 0 && frameHeight > 0) {
      const scale = Math.max(rect.width / frameWidth, rect.height / frameHeight);
      const shownWidth = frameWidth * scale;
      const shownHeight = frameHeight * scale;
      pointX = (localX - (rect.width - shownWidth) / 2) / shownWidth;
      pointY = (localY - (rect.height - shownHeight) / 2) / shownHeight;
    }

    // Software zoom magnifies the centre of the preview, so map the tapped
    // point back into the unscaled camera frame before asking for focus.
    if (!hardwareZoomRef.current && zoomRef.current > MIN_ZOOM) {
      pointX = 0.5 + (pointX - 0.5) / zoomRef.current;
      pointY = 0.5 + (pointY - 0.5) / zoomRef.current;
    }
    pointX = Math.min(1, Math.max(0, pointX));
    pointY = Math.min(1, Math.max(0, pointY));

    focusRingId.current += 1;
    const id = focusRingId.current;
    clearFocusTimers();
    setFocusRing({ x: localX, y: localY, phase: 'focusing', id });
    setFocusNote(null);

    void focusCameraAt(stream, pointX, pointY).then((result) => {
      if (!mountedRef.current || focusRingId.current !== id) return;
      setFocusRing((current) => (current && current.id === id ? { ...current, phase: result } : current));
      if (result !== 'focused') {
        setFocusNote(
          result === 'automatic'
            ? 'This camera focuses automatically.'
            : 'Could not adjust focus there — try again.',
        );
      }
      focusRingTimer.current = window.setTimeout(() => {
        if (mountedRef.current) setFocusRing(null);
      }, result === 'failed' ? 1200 : 900);
      if (result !== 'focused') {
        focusNoteTimer.current = window.setTimeout(() => {
          if (mountedRef.current) setFocusNote(null);
        }, 1800);
      }
    });
  };

  const retry = () => {
    setError(null);
    setStarting(true);
    setFocusRing(null);
    setFocusNote(null);
    clearFocusTimers();
    lastCodeRef.current = null;
    hardwareZoomRef.current = false;
    setHardwareZoom(false);
    zoomRef.current = MIN_ZOOM;
    setZoom(MIN_ZOOM);
    maxZoomRef.current = MAX_SOFTWARE_ZOOM;
    setMaxZoom(MAX_SOFTWARE_ZOOM);
    pointersRef.current.clear();
    tapRef.current = null;
    pinchRef.current = null;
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
          'No barcode or QR code found in that photo. Get closer, keep the whole code in frame, and try again.',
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
            <h2 id="scanner-title">Scan a barcode or QR code</h2>
            <p>Point at the code — tap the preview to focus, pinch or slide to zoom, or choose a photo of one.</p>
          </div>
          <button type="button" className="icon-btn scanner-close" onClick={onClose} aria-label="Close scanner">
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="scanner-stage" ref={stageRef} aria-busy={photoBusy}>
          <video
            ref={videoRef}
            className={`scanner-video${photoBusy ? ' is-hidden' : ''}`}
            muted
            playsInline
            autoPlay
            aria-label="Camera preview"
            style={!hardwareZoom && zoom > MIN_ZOOM ? { transform: `scale(${zoom})` } : undefined}
          />
          {photoBusy ? (
            <div className="scanner-photo-loading" role="status" aria-live="polite">
              <span className="scanner-spinner" aria-hidden="true" />
              <strong>Reading your photo…</strong>
              <p>Searching the image for a barcode or QR code. This can take a few seconds.</p>
            </div>
          ) : (
            <>
              {!starting && !error && (
                <button
                  type="button"
                  className="scanner-focus-layer"
                  aria-label="Tap the preview to focus. Pinch to zoom."
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerCancel}
                  onClick={(event) => {
                    // Keyboard and assistive-tech activation has no pointer
                    // coordinates (detail 0); focus the center of the frame.
                    if (event.detail === 0) handleFocusTap(null, null);
                  }}
                >
                  {focusRing && (
                    <span
                      key={focusRing.id}
                      className="scanner-focus-ring"
                      data-phase={focusRing.phase}
                      style={{ left: focusRing.x, top: focusRing.y }}
                      aria-hidden="true"
                    />
                  )}
                </button>
              )}
              {focusNote && (
                <p className="scanner-focus-note" role="status">
                  {focusNote}
                </p>
              )}
              {!starting && !error && (
                <div className="scanner-zoom" role="group" aria-label="Camera zoom controls">
                  <ZoomOut size={15} aria-hidden="true" className="scanner-zoom-icon" />
                  <input
                    className="scanner-zoom-range"
                    type="range"
                    min={MIN_ZOOM}
                    max={maxZoom}
                    step={1 / ZOOM_ROUNDING}
                    value={zoom}
                    aria-label="Camera zoom"
                    aria-valuetext={formatZoom(zoom)}
                    onChange={(event) => applyZoom(Number(event.target.value))}
                  />
                  <span className="scanner-zoom-value" aria-hidden="true">
                    {formatZoom(zoom)}
                  </span>
                  <ZoomIn size={15} aria-hidden="true" className="scanner-zoom-icon" />
                </div>
              )}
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
            </>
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
