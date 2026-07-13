import { Redis } from "@upstash/redis";

import type { RateLimitDecision, RateLimitStore } from "./types";


const CONSUME_SCRIPT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("PEXPIRE", KEYS[1], ARGV[2]) end
local ttl = redis.call("PTTL", KEYS[1])
return {count, ttl}
`;

const ACQUIRE_SCRIPT = `
local count = tonumber(redis.call("GET", KEYS[1]) or "0")
if count >= tonumber(ARGV[1]) then
  return {0, count, redis.call("PTTL", KEYS[1])}
end
count = redis.call("INCR", KEYS[1])
redis.call("PEXPIRE", KEYS[1], ARGV[2])
return {1, count, tonumber(ARGV[2])}
`;

const RELEASE_SCRIPT = `
local count = tonumber(redis.call("GET", KEYS[1]) or "0")
if count <= 1 then
  redis.call("DEL", KEYS[1])
  return 0
end
return redis.call("DECR", KEYS[1])
`;

export class UpstashRateLimitStore implements RateLimitStore {
  private readonly redis: Redis;

  constructor(url: string, token: string) {
    this.redis = new Redis({ url, token });
  }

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
    const [count, ttl] = await this.redis.eval<string[], [number, number]>(
      CONSUME_SCRIPT,
      [`${key}:${windowId}`],
      [String(limit), String(windowMs)],
    );
    const retryMs = Math.max(1, Number(ttl));
    return {
      allowed: Number(count) <= limit,
      limit,
      remaining: Math.max(0, limit - Number(count)),
      resetAt: Math.ceil((nowMs + retryMs) / 1000),
      retryAfter: Math.max(1, Math.ceil(retryMs / 1000)),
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
    const [allowed, count, ttl] = await this.redis.eval<
      string[],
      [number, number, number]
    >(
      ACQUIRE_SCRIPT,
      [key],
      [String(limit), String(leaseMs)],
    );
    const retryMs = Math.max(1, Number(ttl));
    return {
      allowed: Number(allowed) === 1,
      limit,
      remaining: Math.max(0, limit - Number(count)),
      resetAt: Math.ceil((nowMs + retryMs) / 1000),
      retryAfter: Math.max(1, Math.ceil(retryMs / 1000)),
      scope: "concurrency",
    };
  }

  async releaseConcurrency({ key }: { key: string }) {
    await this.redis.eval(RELEASE_SCRIPT, [key], []);
  }
}
