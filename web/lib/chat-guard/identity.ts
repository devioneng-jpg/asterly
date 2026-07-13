import { createHmac, randomUUID } from "node:crypto";
import { isIP } from "node:net";

import type { ChatGuardConfig } from "./types";


const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function cookiesFromHeader(header: string | null) {
  const values = new Map<string, string>();
  for (const item of (header ?? "").split(";")) {
    const separator = item.indexOf("=");
    if (separator < 0) continue;
    const key = item.slice(0, separator).trim();
    const value = item.slice(separator + 1).trim();
    if (key) values.set(key, decodeURIComponent(value));
  }
  return values;
}

export function resolveAnonymousSession(
  request: Request,
  config: ChatGuardConfig,
) {
  const existing = cookiesFromHeader(request.headers.get("cookie")).get(
    config.cookieName,
  );
  if (existing && UUID_V4.test(existing)) {
    return { id: existing.toLowerCase(), setCookie: null };
  }

  const id = randomUUID();
  const parts = [
    `${config.cookieName}=${encodeURIComponent(id)}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${config.sessionTtlSeconds}`,
  ];
  if (config.cookieSecure) parts.push("Secure");
  return { id, setCookie: parts.join("; ") };
}

function firstForwardedValue(value: string | null) {
  return value?.split(",")[0]?.trim().replace(/^\[|\]$/g, "") ?? null;
}

export function extractClientIp(request: Request, config: ChatGuardConfig) {
  if (
    config.environment === "test" &&
    config.allowTestIpHeader
  ) {
    const testIp = firstForwardedValue(request.headers.get("x-test-client-ip"));
    if (testIp && isIP(testIp)) return testIp.toLowerCase();
  }

  if (!config.trustProxy) return "direct";
  const candidate =
    firstForwardedValue(request.headers.get("x-vercel-forwarded-for")) ??
    firstForwardedValue(request.headers.get("x-forwarded-for")) ??
    firstForwardedValue(request.headers.get("x-real-ip"));
  return candidate && isIP(candidate) ? candidate.toLowerCase() : "invalid";
}

export function validateRequestOrigin(
  request: Request,
  config: ChatGuardConfig,
) {
  const originHeader = request.headers.get("origin");
  const refererHeader = request.headers.get("referer");
  let origin: string | null = null;
  try {
    if (originHeader) origin = new URL(originHeader).origin;
    else if (refererHeader) origin = new URL(refererHeader).origin;
  } catch {
    return false;
  }
  if (!origin) return !config.requireOrigin;
  return config.allowedOrigins.has(origin);
}

export function hashIdentifier(value: string, secret: string) {
  return createHmac("sha256", secret).update(value).digest("hex");
}
