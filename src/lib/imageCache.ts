const MAX_MEMORY_IMAGES = 200;

const memory = new Map<string, string>();
const loaded = new Set<string>();
const pending = new Map<string, Promise<string | null>>();

export function isImageLoaded(src: string): boolean {
  return loaded.has(src);
}

export function markImageLoaded(src: string): void {
  if (src) loaded.add(src);
}

export function getMemoryImage(src: string): string | null {
  const hit = memory.get(src);
  if (!hit) return null;
  memory.delete(src);
  memory.set(src, hit);
  return hit;
}

async function fetchImageBlob(src: string): Promise<Blob | null> {
  if (typeof caches !== 'undefined') {
    try {
      // The CDN sends `Vary: Accept`, so a plain cache match misses image requests.
      // Opaque entries have an unreadable body; fall through to a CORS fetch for those.
      const cached = await caches.match(src, { ignoreVary: true });
      if (cached && cached.type !== 'opaque') {
        const blob = await cached.blob();
        if (blob.size > 0) return blob;
      }
    } catch {
      // Cache Storage can be unavailable in private mode; fall through to the network.
    }
  }
  try {
    const response = await fetch(src, { mode: 'cors', credentials: 'omit' });
    if (!response.ok) return null;
    return await response.blob();
  } catch {
    return null;
  }
}

export function rememberImage(src: string): Promise<string | null> {
  if (!src) return Promise.resolve(null);
  const existing = getMemoryImage(src);
  if (existing) return Promise.resolve(existing);
  const inFlight = pending.get(src);
  if (inFlight) return inFlight;

  const task = fetchImageBlob(src)
    .then((blob) => {
      pending.delete(src);
      if (!blob || blob.size === 0) return null;
      const objectUrl = URL.createObjectURL(blob);
      memory.set(src, objectUrl);
      while (memory.size > MAX_MEMORY_IMAGES) {
        const oldest = memory.keys().next().value;
        if (oldest === undefined) break;
        const oldUrl = memory.get(oldest);
        memory.delete(oldest);
        if (oldUrl) URL.revokeObjectURL(oldUrl);
      }
      return objectUrl;
    })
    .catch(() => {
      pending.delete(src);
      return null;
    });

  pending.set(src, task);
  return task;
}
