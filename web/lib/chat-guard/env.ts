import { z } from "zod";

import type { ChatGuardConfig } from "./types";


const positiveInteger = z.coerce.number().int().positive();

function booleanValue(value: string | undefined, fallback: boolean) {
  if (value === undefined) return fallback;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`Expected boolean environment value, received "${value}".`);
}

function integerValue(
  value: string | undefined,
  fallback: number,
  name: string,
) {
  const parsed = positiveInteger.safeParse(value ?? fallback);
  if (!parsed.success) throw new Error(`${name} must be a positive integer.`);
  return parsed.data;
}

function normalizedOrigins(value: string | undefined) {
  const origins = (value ?? "http://localhost:3000,http://127.0.0.1:3000")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      try {
        return new URL(item).origin;
      } catch {
        throw new Error(`Invalid chat origin: ${item}`);
      }
    });
  return new Set(origins);
}

export function parseChatGuardEnv(
  source: Record<string, string | undefined> = process.env,
): ChatGuardConfig {
  const environment =
    source.NODE_ENV === "production"
      ? "production"
      : source.NODE_ENV === "test"
        ? "test"
        : "development";
  const store =
    source.CHAT_RATE_LIMIT_STORE === "upstash" ? "upstash" : "memory";
  const requireOrigin = booleanValue(
    source.CHAT_REQUIRE_ORIGIN,
    environment === "production",
  );
  const allowTestIpHeader = booleanValue(
    source.CHAT_ALLOW_TEST_IP_HEADER,
    false,
  );
  const allowedOrigins = normalizedOrigins(source.CHAT_ALLOWED_ORIGINS);
  const hashSecret =
    source.CHAT_HASH_SECRET ??
    (environment === "production" ? "" : "local-development-only-secret");

  if (environment === "production") {
    if (store !== "upstash") {
      throw new Error("Production chat rate limiting requires Upstash.");
    }
    if (!source.UPSTASH_REDIS_REST_URL || !source.UPSTASH_REDIS_REST_TOKEN) {
      throw new Error("Production chat rate limiting requires Upstash credentials.");
    }
    if (!source.CHAT_ALLOWED_ORIGINS) {
      throw new Error("Production chat requires explicit allowed origins.");
    }
    if (!requireOrigin) {
      throw new Error("Production chat origin validation cannot be disabled.");
    }
    if (allowTestIpHeader) {
      throw new Error("The test IP header cannot be enabled in production.");
    }
    if (hashSecret.length < 32) {
      throw new Error("CHAT_HASH_SECRET must contain at least 32 characters.");
    }
  }

  return {
    environment,
    store,
    allowedOrigins,
    requireOrigin,
    trustProxy: booleanValue(source.CHAT_TRUST_PROXY, true),
    allowTestIpHeader:
      environment === "test" ? allowTestIpHeader : false,
    cookieName:
      source.CHAT_SESSION_COOKIE_NAME ??
      (environment === "production" ? "__Host-asterly_sid" : "asterly_sid"),
    cookieSecure: environment === "production",
    sessionTtlSeconds: integerValue(
      source.CHAT_SESSION_TTL_SECONDS,
      86_400,
      "CHAT_SESSION_TTL_SECONDS",
    ),
    hashSecret,
    upstashUrl: source.UPSTASH_REDIS_REST_URL,
    upstashToken: source.UPSTASH_REDIS_REST_TOKEN,
    ipMinuteLimit: integerValue(
      source.CHAT_IP_LIMIT_PER_MINUTE,
      20,
      "CHAT_IP_LIMIT_PER_MINUTE",
    ),
    ipHourLimit: integerValue(
      source.CHAT_IP_LIMIT_PER_HOUR,
      100,
      "CHAT_IP_LIMIT_PER_HOUR",
    ),
    sessionMinuteLimit: integerValue(
      source.CHAT_SESSION_LIMIT_PER_MINUTE,
      10,
      "CHAT_SESSION_LIMIT_PER_MINUTE",
    ),
    sessionHourLimit: integerValue(
      source.CHAT_SESSION_LIMIT_PER_HOUR,
      40,
      "CHAT_SESSION_LIMIT_PER_HOUR",
    ),
    ipConcurrencyLimit: integerValue(
      source.CHAT_MAX_CONCURRENT_PER_IP,
      3,
      "CHAT_MAX_CONCURRENT_PER_IP",
    ),
    sessionConcurrencyLimit: integerValue(
      source.CHAT_MAX_CONCURRENT_PER_SESSION,
      2,
      "CHAT_MAX_CONCURRENT_PER_SESSION",
    ),
    concurrencyLeaseMs: integerValue(
      source.CHAT_CONCURRENCY_LEASE_MS,
      90_000,
      "CHAT_CONCURRENCY_LEASE_MS",
    ),
  };
}
