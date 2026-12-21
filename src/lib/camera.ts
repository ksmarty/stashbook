const CAMERA_KEY = 'stashbook.camera.v1';

const BASE_VIDEO: MediaTrackConstraints = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
};

export type CameraPermissionState = 'granted' | 'denied' | 'prompt' | 'unknown';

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
