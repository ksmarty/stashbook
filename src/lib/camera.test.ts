import { describe, expect, it, vi } from 'vitest';
import { cameraZoomRange, focusCameraAt, setCameraZoom } from './camera';

type FakeTrackOptions = {
  readyState?: MediaStreamTrackState;
  capabilities?: Record<string, unknown>;
  applyConstraints?: (constraints: MediaTrackConstraints) => Promise<void>;
};

function fakeStream(options: FakeTrackOptions = {}): MediaStream {
  const track = {
    readyState: options.readyState ?? 'live',
    getCapabilities: () => options.capabilities ?? {},
    applyConstraints: options.applyConstraints ?? vi.fn().mockResolvedValue(undefined),
  };
  return { getVideoTracks: () => [track] } as unknown as MediaStream;
}

describe('focusCameraAt', () => {
  it('reports automatic focus when the camera exposes no focus controls', async () => {
    const applyConstraints = vi.fn().mockResolvedValue(undefined);
    const stream = fakeStream({ applyConstraints });

    await expect(focusCameraAt(stream, 0.5, 0.5)).resolves.toBe('automatic');
    expect(applyConstraints).not.toHaveBeenCalled();
  });

  it('reports automatic focus for a missing or stopped track', async () => {
    await expect(focusCameraAt(null, 0.5, 0.5)).resolves.toBe('automatic');
    await expect(focusCameraAt(fakeStream({ readyState: 'ended' }), 0.5, 0.5)).resolves.toBe('automatic');
  });

  it('focuses at the tapped point with a single-shot focus mode', async () => {
    const applyConstraints = vi.fn().mockResolvedValue(undefined);
    const stream = fakeStream({
      capabilities: { focusMode: ['continuous', 'single-shot'], pointsOfInterest: true },
      applyConstraints,
    });

    await expect(focusCameraAt(stream, 0.25, 0.75)).resolves.toBe('focused');
    expect(applyConstraints).toHaveBeenCalledWith({
      advanced: [{ focusMode: 'single-shot', pointsOfInterest: [{ x: 0.25, y: 0.75 }] }],
    });
  });

  it('falls back to continuous focus and clamps the point into the frame', async () => {
    const applyConstraints = vi.fn().mockResolvedValue(undefined);
    const stream = fakeStream({
      capabilities: { focusMode: ['continuous'], pointsOfInterest: true },
      applyConstraints,
    });

    await expect(focusCameraAt(stream, -2, 1.4)).resolves.toBe('focused');
    expect(applyConstraints).toHaveBeenCalledWith({
      advanced: [{ focusMode: 'continuous', pointsOfInterest: [{ x: 0, y: 1 }] }],
    });
  });

  it('tries top-level constraints when advanced constraints are rejected', async () => {
    const applyConstraints = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('unsupported', 'OverconstrainedError'))
      .mockResolvedValueOnce(undefined);
    const stream = fakeStream({
      capabilities: { focusMode: ['single-shot'] },
      applyConstraints,
    });

    await expect(focusCameraAt(stream, 0.4, 0.6)).resolves.toBe('focused');
    expect(applyConstraints).toHaveBeenNthCalledWith(1, {
      advanced: [{ focusMode: 'single-shot' }],
    });
    expect(applyConstraints).toHaveBeenNthCalledWith(2, { focusMode: 'single-shot' });
  });

  it('reports failure when the camera rejects focus both ways', async () => {
    const stream = fakeStream({
      capabilities: { focusMode: ['single-shot'] },
      applyConstraints: vi.fn().mockRejectedValue(new Error('nope')),
    });

    await expect(focusCameraAt(stream, 0.4, 0.6)).resolves.toBe('failed');
  });
});

describe('cameraZoomRange', () => {
  it('reads the native zoom range and clamps zoom-out below 1×', () => {
    const stream = fakeStream({ capabilities: { zoom: { min: 0.5, max: 8, step: 0.1 } } });

    expect(cameraZoomRange(stream)).toEqual({ min: 1, max: 8, step: 0.1 });
  });

  it('defaults missing min and step values', () => {
    const stream = fakeStream({ capabilities: { zoom: { max: 3 } } });

    expect(cameraZoomRange(stream)).toEqual({ min: 1, max: 3, step: 0.1 });
  });

  it('returns null without a usable zoom-in range or a live track', () => {
    expect(cameraZoomRange(null)).toBeNull();
    expect(cameraZoomRange(fakeStream())).toBeNull();
    expect(cameraZoomRange(fakeStream({ capabilities: { zoom: { max: 0.8 } } }))).toBeNull();
    expect(cameraZoomRange(fakeStream({ capabilities: { zoom: { max: 1 } } }))).toBeNull();
    expect(
      cameraZoomRange(fakeStream({ readyState: 'ended', capabilities: { zoom: { max: 8 } } })),
    ).toBeNull();
  });
});

describe('setCameraZoom', () => {
  it('applies native zoom as an advanced constraint', async () => {
    const applyConstraints = vi.fn().mockResolvedValue(undefined);
    const stream = fakeStream({
      capabilities: { zoom: { min: 1, max: 8 } },
      applyConstraints,
    });

    await expect(setCameraZoom(stream, 2.4)).resolves.toBe(true);
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ zoom: 2.4 }] });
  });

  it('tries a top-level zoom constraint when the advanced one is rejected', async () => {
    const applyConstraints = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('unsupported', 'OverconstrainedError'))
      .mockResolvedValueOnce(undefined);
    const stream = fakeStream({
      capabilities: { zoom: { min: 1, max: 8 } },
      applyConstraints,
    });

    await expect(setCameraZoom(stream, 3)).resolves.toBe(true);
    expect(applyConstraints).toHaveBeenNthCalledWith(1, { advanced: [{ zoom: 3 }] });
    expect(applyConstraints).toHaveBeenNthCalledWith(2, { zoom: 3 });
  });

  it('reports false when zoom is rejected, unavailable, or the track is stopped', async () => {
    const rejecting = fakeStream({
      capabilities: { zoom: { min: 1, max: 8 } },
      applyConstraints: vi.fn().mockRejectedValue(new Error('nope')),
    });
    const stopped = fakeStream({
      readyState: 'ended',
      applyConstraints: vi.fn().mockResolvedValue(undefined),
    });

    await expect(setCameraZoom(rejecting, 2)).resolves.toBe(false);
    await expect(setCameraZoom(stopped, 2)).resolves.toBe(false);
    await expect(setCameraZoom(null, 2)).resolves.toBe(false);
    await expect(setCameraZoom(rejecting, Number.NaN)).resolves.toBe(false);
  });
});
