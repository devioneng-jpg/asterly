import type { RateLimitDecision, RateLimitStore } from "./types";


type Counter = { count: number; expiresAt: number };

/**
 * Process-local only. This is deterministic for tests and convenient in
 * development, but it is not durable or safe for multi-instance production.
 */
export class MemoryRateLimitStore implements RateLimitStore {
  private counters = new Map<string, Counter>();
  private concurrency = new Map<string, Counter>();

  async consume({
    key,
    limit,
    windowMs,
    nowMs,
  }: {
    key: string;
    limit: number;
    windowMs: number;
    nowMs: number;
  }): Promise<RateLimitDecision> {
    const windowId = Math.floor(nowMs / windowMs);
    const bucketKey = `${key}:${windowId}`;
    const expiresAt = (windowId + 1) * windowMs;
    const current = this.counters.get(bucketKey);
    const count = (current?.count ?? 0) + 1;
    this.counters.set(bucketKey, { count, expiresAt });
    const allowed = count <= limit;
    return {
      allowed,
      limit,
      remaining: Math.max(0, limit - count),
      resetAt: Math.ceil(expiresAt / 1000),
      retryAfter: Math.max(1, Math.ceil((expiresAt - nowMs) / 1000)),
    };
  }

  async tryAcquireConcurrency({
    key,
    limit,
    leaseMs,
    nowMs,
  }: {
    key: string;
    limit: number;
    leaseMs: number;
    nowMs: number;
  }): Promise<RateLimitDecision> {
    const existing = this.concurrency.get(key);
    const current =
      existing && existing.expiresAt > nowMs ? existing : { count: 0, expiresAt: 0 };
    if (current.count >= limit) {
      return {
        allowed: false,
        limit,
        remaining: 0,
        resetAt: Math.ceil(current.expiresAt / 1000),
        retryAfter: Math.max(1, Math.ceil((current.expiresAt - nowMs) / 1000)),
        scope: "concurrency",
      };
    }
    const count = current.count + 1;
    const expiresAt = nowMs + leaseMs;
    this.concurrency.set(key, { count, expiresAt });
    return {
      allowed: true,
      limit,
      remaining: limit - count,
      resetAt: Math.ceil(expiresAt / 1000),
      retryAfter: Math.ceil(leaseMs / 1000),
      scope: "concurrency",
    };
  }

  async releaseConcurrency({ key }: { key: string }) {
    const current = this.concurrency.get(key);
    if (!current) return;
    if (current.count <= 1) this.concurrency.delete(key);
    else this.concurrency.set(key, { ...current, count: current.count - 1 });
  }

  async reset() {
    this.counters.clear();
    this.concurrency.clear();
  }
}
