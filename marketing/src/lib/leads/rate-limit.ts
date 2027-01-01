/**
 * In-memory sliding window, one per server instance.
 *
 * It stops a script or a stuck button from flooding the inbox. It is not a hard
 * limit: the host may run several instances and each keeps its own count. A
 * shared store is only worth adding if abuse actually appears.
 */
export interface RateLimiter {
  /** Records an attempt and returns whether it is allowed. */
  allow(key: string, now?: number): boolean;
}

export function createRateLimiter(max: number, windowMs: number): RateLimiter {
  const attempts = new Map<string, number[]>();

  return {
    allow(key, now = Date.now()) {
      // Drop expired keys so the map cannot grow without bound.
      for (const [storedKey, times] of attempts) {
        if (times[times.length - 1] <= now - windowMs) attempts.delete(storedKey);
      }

      const recent = (attempts.get(key) ?? []).filter((t) => t > now - windowMs);
      if (recent.length >= max) return false;

      attempts.set(key, [...recent, now]);
      return true;
    },
  };
}
