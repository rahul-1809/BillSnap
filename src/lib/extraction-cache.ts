export interface CachedExtraction {
  billDate: string | null;
  vendorName: string | null;
  amountPaise: number | null;
  suggestedCategories: string[];
  expiresAt: number;
}

const TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_ENTRIES = 500;

const globalForCache = globalThis as unknown as {
  extractionCache?: Map<string, CachedExtraction>;
};

function getCache(): Map<string, CachedExtraction> {
  if (!globalForCache.extractionCache) {
    globalForCache.extractionCache = new Map();
  }
  return globalForCache.extractionCache;
}

export function setCachedExtraction(
  fileKey: string,
  data: Omit<CachedExtraction, "expiresAt">
): void {
  const cache = getCache();
  const now = Date.now();
  // Prune expired entries when nearing cap
  if (cache.size >= MAX_ENTRIES) {
    for (const [key, entry] of cache.entries()) {
      if (entry.expiresAt <= now) {
        cache.delete(key);
      }
    }
    if (cache.size >= MAX_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
  }
  cache.set(fileKey, { ...data, expiresAt: now + TTL_MS });
}

export function consumeCachedExtraction(
  fileKey: string
): Omit<CachedExtraction, "expiresAt"> | null {
  const cache = getCache();
  const entry = cache.get(fileKey);
  if (!entry) return null;
  cache.delete(fileKey);
  if (entry.expiresAt <= Date.now()) {
    return null;
  }
  return {
    billDate: entry.billDate,
    vendorName: entry.vendorName,
    amountPaise: entry.amountPaise,
    suggestedCategories: entry.suggestedCategories,
  };
}
