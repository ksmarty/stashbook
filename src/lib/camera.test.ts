import { describe, expect, it, vi } from 'vitest';
import { focusCameraAt } from './camera';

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
