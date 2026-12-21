import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMemoryImage, isImageLoaded, markImageLoaded, rememberImage } from './imageCache';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

function imageResponse() {
  return new Response(new Blob(['image-bytes'], { type: 'image/jpeg' }), { status: 200 });
}

describe('imageCache', () => {
  it('fetches once and reuses the in-memory blob url', async () => {
    const fetchMock = vi.fn().mockResolvedValue(imageResponse());
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const src = 'https://cdn.shopify.com/test-once.jpg?width=500';

    const first = await rememberImage(src);
    expect(first).toMatch(/^blob:/);
    expect(getMemoryImage(src)).toBe(first);

    const second = await rememberImage(src);
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('dedupes concurrent requests for the same url', async () => {
    const fetchMock = vi.fn().mockResolvedValue(imageResponse());
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const src = 'https://cdn.shopify.com/test-concurrent.jpg?width=500';

    const [a, b] = await Promise.all([rememberImage(src), rememberImage(src)]);
    expect(a).toBe(b);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns null when the image cannot be fetched', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const src = 'https://cdn.shopify.com/test-failure.jpg?width=500';

    await expect(rememberImage(src)).resolves.toBeNull();
    expect(getMemoryImage(src)).toBeNull();
  });

  it('tracks which urls have loaded in this session', () => {
    const src = 'https://cdn.shopify.com/test-loaded.jpg?width=500';
    expect(isImageLoaded(src)).toBe(false);
    markImageLoaded(src);
    expect(isImageLoaded(src)).toBe(true);
  });
});
