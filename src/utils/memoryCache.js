const store = new Map();
const inflight = new Map();

/** Cap in-memory entries so Starter RAM cannot grow without bound */
function getMaxEntries() {
  // High enough that normal interactive traffic is not evicted early
  const n = parseInt(process.env.MEMORY_CACHE_MAX_ENTRIES || '2000', 10);
  return Number.isFinite(n) && n > 0 ? n : 2000;
}

function evictIfNeeded() {
  const max = getMaxEntries();
  while (store.size > max) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
}

/**
 * Get a cached value or compute it once (single-flight).
 * Concurrent callers with the same key share one fetcher invocation.
 * Failed fetchers are not cached.
 *
 * @param {string} key
 * @param {number} ttlMs
 * @param {() => Promise<any> | any} fetcher
 * @param {{ force?: boolean }} [options]
 */
async function getCached(key, ttlMs, fetcher, options = {}) {
  if (!options.force) {
    const entry = store.get(key);
    if (entry && Date.now() < entry.expiresAt) {
      // refresh insertion order (simple LRU-ish)
      store.delete(key);
      store.set(key, entry);
      return entry.value;
    }
  } else {
    store.delete(key);
  }

  if (inflight.has(key)) {
    return inflight.get(key);
  }

  const promise = Promise.resolve()
    .then(() => fetcher())
    .then(value => {
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
      evictIfNeeded();
      inflight.delete(key);
      return value;
    })
    .catch(err => {
      inflight.delete(key);
      throw err;
    });

  inflight.set(key, promise);
  return promise;
}

function peekCached(key) {
  const entry = store.get(key);
  if (entry && Date.now() < entry.expiresAt) {
    return { value: entry.value, expiresAt: entry.expiresAt };
  }
  return null;
}

function setCached(key, value, ttlMs) {
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
  evictIfNeeded();
}

function invalidate(keyPrefix) {
  for (const key of [...store.keys()]) {
    if (key.startsWith(keyPrefix)) {
      store.delete(key);
    }
  }
  for (const key of [...inflight.keys()]) {
    if (key.startsWith(keyPrefix)) {
      inflight.delete(key);
    }
  }
}

function getCacheStats() {
  return {
    size: store.size,
    maxEntries: getMaxEntries(),
    inflight: inflight.size
  };
}

module.exports = {
  getCached,
  peekCached,
  setCached,
  invalidate,
  getCacheStats
};
