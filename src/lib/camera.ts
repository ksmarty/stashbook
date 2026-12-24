const CAMERA_KEY = 'stashbook.camera.v1';

const BASE_VIDEO: MediaTrackConstraints = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
};

export type CameraPermissionState = 'granted' | 'denied' | 'prompt' | 'unknown';
export type CameraFocusResult = 'focused' | 'automatic' | 'failed';

type FocusPoint = { x: number; y: number };

// Image Capture extensions (focusMode / pointsOfInterest) are not in the
// bundled TypeScript DOM lib yet, and Safari doesn't implement them at all.
type FocusCapabilities = MediaTrackCapabilities & {
  focusMode?: string[];
  pointsOfInterest?: boolean;
};

type FocusConstraints = {
  focusMode?: string;
  pointsOfInterest?: FocusPoint[];
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(1, Math.max(0, value));
}

/**
 * Ask the active video track to focus at a normalized point (0,0 top-left to
 * 1,1 bottom-right). Returns 'automatic' when the camera exposes no focus
 * controls, so callers can say the lens is handling focus by itself.
 */
export async function focusCameraAt(
  stream: MediaStream | null,
  x: number,
  y: number,
): Promise<CameraFocusResult> {
  const track = stream?.getVideoTracks?.()[0];
  if (!track || track.readyState !== 'live' || typeof track.applyConstraints !== 'function') {
    return 'automatic';
  }

  let capabilities: FocusCapabilities;
  try {
    capabilities = (track.getCapabilities?.() ?? {}) as FocusCapabilities;
  } catch {
    return 'automatic';
  }

  const modes = Array.isArray(capabilities.focusMode) ? capabilities.focusMode : [];
  const supportsPoint = capabilities.pointsOfInterest === true;
  const canSingleShot = modes.includes('single-shot');
  const canContinuous = modes.includes('continuous');
  if (!supportsPoint && !canSingleShot && !canContinuous) return 'automatic';

  const constraint: FocusConstraints = {};
  if (supportsPoint) constraint.pointsOfInterest = [{ x: clamp01(x), y: clamp01(y) }];
  // A tap should lock focus once where possible; continuous is the fallback.
  if (canSingleShot) constraint.focusMode = 'single-shot';
  else if (canContinuous) constraint.focusMode = 'continuous';

  try {
    await track.applyConstraints({
      advanced: [constraint as unknown as MediaTrackConstraintSet],
    } as MediaTrackConstraints);
    return 'focused';
  } catch {
    try {
      // Some engines only accept these constraints at the top level.
      await track.applyConstraints(constraint as unknown as MediaTrackConstraints);
      return 'focused';
    } catch {
      return 'failed';
    }
  }
}

function constraintsFor(deviceId?: string): MediaStreamConstraints {
  const video: MediaTrackConstraints = { ...BASE_VIDEO };
  if (deviceId) video.deviceId = { exact: deviceId };
  else video.facingMode = { ideal: 'environment' };
  return { audio: false, video };
}

export function readPreferredCameraId(): string | null {
  try {
    const value = window.localStorage.getItem(CAMERA_KEY);
    return value && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

export function rememberCameraId(stream: MediaStream): void {
  const deviceId = stream.getVideoTracks()[0]?.getSettings().deviceId;
  if (!deviceId) return;
  try {
    window.localStorage.setItem(CAMERA_KEY, deviceId);
  } catch {
    // Remembering the lens is optional; the rear camera remains the fallback.
  }
}

export function requestCameraStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(
      new DOMException(
        'Camera scanning needs a secure connection (HTTPS). Open Stashbook over HTTPS and try again.',
        'NotSupportedError',
      ),
    );
  }

  const preferred = readPreferredCameraId();
  if (!preferred) return navigator.mediaDevices.getUserMedia(constraintsFor());

  // A remembered lens can disappear (external camera unplugged, device changed).
  // Fall back to the rear camera instead of stranding the scanner.
  return navigator.mediaDevices.getUserMedia(constraintsFor(preferred)).catch((error: unknown) => {
    if (
      error instanceof DOMException &&
      (error.name === 'OverconstrainedError' || error.name === 'NotFoundError')
    ) {
      return navigator.mediaDevices.getUserMedia(constraintsFor());
    }
    throw error;
  });
}

export async function queryCameraPermission(): Promise<CameraPermissionState> {
  if (!navigator.permissions?.query) return 'unknown';
  try {
    const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
    return status.state;
  } catch {
    return 'unknown';
  }
}

export type CameraZoomRange = {
  min: number;
  max: number;
  step: number;
};

// Track zoom is a Media Capture extension (Chrome on Android, some desktop
// cameras). Safari and Firefox omit it, so callers give the slider a software
// fallback range instead of assuming native zoom exists.
type ZoomCapabilities = MediaTrackCapabilities & {
  zoom?: { min?: number; max?: number; step?: number };
};

type ZoomConstraintSet = MediaTrackConstraintSet & { zoom?: number };

function liveVideoTrack(stream: MediaStream | null): MediaStreamTrack | null {
  const track = stream?.getVideoTracks?.()[0];
  if (!track || track.readyState !== 'live') return null;
  return track;
}

export function cameraZoomRange(stream: MediaStream | null): CameraZoomRange | null {
  const track = liveVideoTrack(stream);
  if (!track || typeof track.getCapabilities !== 'function') return null;

  let capabilities: ZoomCapabilities;
  try {
    capabilities = (track.getCapabilities() ?? {}) as ZoomCapabilities;
  } catch {
    return null;
  }

  const zoom = capabilities.zoom;
  if (!zoom || typeof zoom.max !== 'number' || !Number.isFinite(zoom.max)) return null;

  const min = typeof zoom.min === 'number' && Number.isFinite(zoom.min) ? Math.max(1, zoom.min) : 1;
  const max = zoom.max;
  if (max <= min + 0.001) return null;

  const step = typeof zoom.step === 'number' && Number.isFinite(zoom.step) && zoom.step > 0 ? zoom.step : 0.1;
  return { min, max, step };
}

/**
 * Applies a native track zoom. Returns false when the camera rejects it so the
 * scanner can fall back to cropping the centre of the frame instead.
 */
export async function setCameraZoom(stream: MediaStream | null, zoom: number): Promise<boolean> {
  const track = liveVideoTrack(stream);
  if (!track || !Number.isFinite(zoom) || typeof track.applyConstraints !== 'function') {
    return false;
  }

  try {
    await track.applyConstraints({
      advanced: [{ zoom } as ZoomConstraintSet as unknown as MediaTrackConstraintSet],
    } as MediaTrackConstraints);
    return true;
  } catch {
    try {
      // Some engines only accept zoom at the top level, like focusCameraAt.
      await track.applyConstraints({ zoom } as unknown as MediaTrackConstraints);
      return true;
    } catch {
      return false;
    }
  }
}
