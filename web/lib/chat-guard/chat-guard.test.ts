import { describe, expect, it } from "vitest";

import { parseChatGuardEnv } from "./env";
import {
  extractClientIp,
  hashIdentifier,
  resolveAnonymousSession,
  validateRequestOrigin,
} from "./identity";
import { enforceChatGuard } from "./guard";
import { MemoryRateLimitStore } from "./memory-store";


function testConfig(overrides: Record<string, string> = {}) {
  return parseChatGuardEnv({
    NODE_ENV: "test",
    CHAT_ALLOW_TEST_IP_HEADER: "true",
    CHAT_REQUIRE_ORIGIN: "true",
    CHAT_ALLOWED_ORIGINS: "http://localhost:3000",
    CHAT_HASH_SECRET: "test-secret",
    ...overrides,
  });
}

function chatRequest(headers: HeadersInit = {}) {
  return new Request("http://localhost:3000/api/chat", {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      "x-test-client-ip": "203.0.113.10",
      ...headers,
    },
  });
}

describe("chat guard environment", () => {
  it("applies deterministic test defaults", () => {
    const config = testConfig();
    expect(config.store).toBe("memory");
    expect(config.sessionMinuteLimit).toBe(10);
    expect(config.ipMinuteLimit).toBe(20);
  });

  it("requires Upstash, origins, and a strong hash secret in production", () => {
    expect(() =>
      parseChatGuardEnv({
        NODE_ENV: "production",
        CHAT_RATE_LIMIT_STORE: "memory",
      }),
    ).toThrow(/Upstash/);
    expect(() =>
      parseChatGuardEnv({
        NODE_ENV: "production",
        CHAT_RATE_LIMIT_STORE: "upstash",
        UPSTASH_REDIS_REST_URL: "https://redis.example",
        UPSTASH_REDIS_REST_TOKEN: "token",
        CHAT_HASH_SECRET: "x".repeat(32),
      }),
    ).toThrow(/origins/);
  });

  it("rejects unsafe production test hooks", () => {
    expect(() =>
      parseChatGuardEnv({
        NODE_ENV: "production",
        CHAT_RATE_LIMIT_STORE: "upstash",
        UPSTASH_REDIS_REST_URL: "https://redis.example",
        UPSTASH_REDIS_REST_TOKEN: "token",
        CHAT_ALLOWED_ORIGINS: "https://asterly.example",
        CHAT_HASH_SECRET: "x".repeat(32),
        CHAT_ALLOW_TEST_IP_HEADER: "true",
      }),
    ).toThrow(/test IP/);
  });
});

describe("anonymous identity and request origin", () => {
  it("mints and then reuses a valid anonymous session", () => {
    const config = testConfig();
    const first = resolveAnonymousSession(chatRequest(), config);
    expect(first.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(first.setCookie).toContain("HttpOnly");
    expect(first.setCookie).toContain("SameSite=Lax");

    const second = resolveAnonymousSession(
      chatRequest({ cookie: `${config.cookieName}=${first.id}` }),
      config,
    );
    expect(second.id).toBe(first.id);
    expect(second.setCookie).toBeNull();
  });

  it("replaces malformed session cookies", () => {
    const config = testConfig();
    const session = resolveAnonymousSession(
      chatRequest({ cookie: `${config.cookieName}=not-valid` }),
      config,
    );
    expect(session.id).not.toBe("not-valid");
    expect(session.setCookie).not.toBeNull();
  });

  it("extracts only allowed test and proxy IP headers", () => {
    const config = testConfig();
    expect(extractClientIp(chatRequest(), config)).toBe("203.0.113.10");
    const productionLike = { ...config, environment: "development" as const, allowTestIpHeader: false };
    expect(
      extractClientIp(
        chatRequest({
          "x-test-client-ip": "203.0.113.10",
          "x-forwarded-for": "198.51.100.4, 10.0.0.1",
        }),
        productionLike,
      ),
    ).toBe("198.51.100.4");
  });

  it("validates origin and referer exactly", () => {
    const config = testConfig();
    expect(validateRequestOrigin(chatRequest(), config)).toBe(true);
    expect(
      validateRequestOrigin(
        chatRequest({ origin: "https://evil.example" }),
        config,
      ),
    ).toBe(false);
    expect(
      validateRequestOrigin(
        chatRequest({
          origin: "",
          referer: "http://localhost:3000/support",
        }),
        config,
      ),
    ).toBe(true);
  });

  it("HMAC-hashes identifiers deterministically without exposing input", () => {
    const hash = hashIdentifier("203.0.113.10", "secret");
    expect(hash).toBe(hashIdentifier("203.0.113.10", "secret"));
    expect(hash).not.toContain("203.0.113.10");
  });
});

describe("in-memory fixed windows and concurrency", () => {
  it("allows through the limit, blocks the next request, then resets", async () => {
    const store = new MemoryRateLimitStore();
    const first = await store.consume({ key: "k", limit: 2, windowMs: 60_000, nowMs: 0 });
    const second = await store.consume({ key: "k", limit: 2, windowMs: 60_000, nowMs: 0 });
    const blocked = await store.consume({ key: "k", limit: 2, windowMs: 60_000, nowMs: 0 });
    const reset = await store.consume({ key: "k", limit: 2, windowMs: 60_000, nowMs: 60_000 });
    expect(first.remaining).toBe(1);
    expect(second.remaining).toBe(0);
    expect(blocked.allowed).toBe(false);
    expect(reset.allowed).toBe(true);
  });

  it("allows exactly the configured number under parallel pressure", async () => {
    const store = new MemoryRateLimitStore();
    const decisions = await Promise.all(
      Array.from({ length: 10 }, () =>
        store.consume({ key: "parallel", limit: 5, windowMs: 60_000, nowMs: 1 }),
      ),
    );
    expect(decisions.filter((item) => item.allowed)).toHaveLength(5);
  });

  it("releases and expires concurrency leases", async () => {
    const store = new MemoryRateLimitStore();
    expect(
      (await store.tryAcquireConcurrency({ key: "c", limit: 1, leaseMs: 1000, nowMs: 0 })).allowed,
    ).toBe(true);
    expect(
      (await store.tryAcquireConcurrency({ key: "c", limit: 1, leaseMs: 1000, nowMs: 1 })).allowed,
    ).toBe(false);
    await store.releaseConcurrency({ key: "c" });
    expect(
      (await store.tryAcquireConcurrency({ key: "c", limit: 1, leaseMs: 1000, nowMs: 2 })).allowed,
    ).toBe(true);
    expect(
      (await store.tryAcquireConcurrency({ key: "c", limit: 1, leaseMs: 1000, nowMs: 1003 })).allowed,
    ).toBe(true);
  });
});

describe("combined chat guard", () => {
  it("rejects bad origins before consuming limits", async () => {
    const result = await enforceChatGuard(
      chatRequest({ origin: "https://evil.example" }),
      { config: testConfig(), store: new MemoryRateLimitStore(), nowMs: 0 },
    );
    expect(result).toMatchObject({ ok: false, status: 403, code: "invalid_origin" });
  });

  it("sets a session cookie and releases concurrency idempotently", async () => {
    const store = new MemoryRateLimitStore();
    const result = await enforceChatGuard(chatRequest(), {
      config: testConfig(),
      store,
      nowMs: 0,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.headers.get("set-cookie")).toContain("asterly_sid");
    await result.release();
    await result.release();
    const again = await enforceChatGuard(chatRequest(), {
      config: testConfig(),
      store,
      nowMs: 1,
    });
    expect(again.ok).toBe(true);
  });

  it("enforces IP limits and returns retry metadata", async () => {
    const store = new MemoryRateLimitStore();
    const config = testConfig({
      CHAT_IP_LIMIT_PER_MINUTE: "1",
      CHAT_IP_LIMIT_PER_HOUR: "10",
      CHAT_SESSION_LIMIT_PER_MINUTE: "10",
      CHAT_SESSION_LIMIT_PER_HOUR: "10",
    });
    const first = await enforceChatGuard(chatRequest(), { config, store, nowMs: 0 });
    if (first.ok) await first.release();
    const blocked = await enforceChatGuard(chatRequest(), { config, store, nowMs: 1 });
    expect(blocked).toMatchObject({ ok: false, status: 429, code: "rate_limited" });
    if (!blocked.ok) {
      expect(blocked.headers.get("retry-after")).toBeTruthy();
      expect(blocked.headers.get("x-ratelimit-scope")).toBe("ip");
    }
  });
});
