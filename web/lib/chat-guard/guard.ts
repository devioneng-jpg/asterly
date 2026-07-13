import {
  extractClientIp,
  hashIdentifier,
  resolveAnonymousSession,
  validateRequestOrigin,
} from "./identity";
import type {
  ChatGuardConfig,
  RateLimitDecision,
  RateLimitScope,
  RateLimitStore,
} from "./types";


type GuardDenied = {
  ok: false;
  status: 403 | 429 | 503;
  code: string;
  message: string;
  headers: Headers;
};

type GuardAllowed = {
  ok: true;
  headers: Headers;
  release: () => Promise<void>;
};

export type ChatGuardResult = GuardDenied | GuardAllowed;

function decisionHeaders(decision: RateLimitDecision, scope: RateLimitScope) {
  const headers = new Headers({
    "retry-after": String(decision.retryAfter),
    "x-ratelimit-limit": String(decision.limit),
    "x-ratelimit-remaining": String(decision.remaining),
    "x-ratelimit-reset": String(decision.resetAt),
    "x-ratelimit-scope": scope,
  });
  return headers;
}

export async function enforceChatGuard(
  request: Request,
  {
    config,
    store,
    nowMs = Date.now(),
  }: {
    config: ChatGuardConfig;
    store: RateLimitStore;
    nowMs?: number;
  },
): Promise<ChatGuardResult> {
  if (!validateRequestOrigin(request, config)) {
    return {
      ok: false,
      status: 403,
      code: "invalid_origin",
      message: "This chat request did not come from an allowed origin.",
      headers: new Headers(),
    };
  }

  const session = resolveAnonymousSession(request, config);
  const ip = extractClientIp(request, config);
  const ipKey = hashIdentifier(`ip:${ip}`, config.hashSecret);
  const sessionKey = hashIdentifier(`session:${session.id}`, config.hashSecret);

  const windows = [
    { key: `rl:ip:${ipKey}:minute`, limit: config.ipMinuteLimit, windowMs: 60_000, scope: "ip" as const },
    { key: `rl:ip:${ipKey}:hour`, limit: config.ipHourLimit, windowMs: 3_600_000, scope: "ip" as const },
    { key: `rl:session:${sessionKey}:minute`, limit: config.sessionMinuteLimit, windowMs: 60_000, scope: "session" as const },
    { key: `rl:session:${sessionKey}:hour`, limit: config.sessionHourLimit, windowMs: 3_600_000, scope: "session" as const },
  ];

  try {
    for (const window of windows) {
      const decision = await store.consume({ ...window, nowMs });
      if (!decision.allowed) {
        return {
          ok: false,
          status: 429,
          code: "rate_limited",
          message: "Too many support requests. Try again shortly.",
          headers: decisionHeaders(decision, window.scope),
        };
      }
    }

    const ipConcurrencyKey = `concurrency:ip:${ipKey}`;
    const sessionConcurrencyKey = `concurrency:session:${sessionKey}`;
    const ipConcurrency = await store.tryAcquireConcurrency({
      key: ipConcurrencyKey,
      limit: config.ipConcurrencyLimit,
      leaseMs: config.concurrencyLeaseMs,
      nowMs,
    });
    if (!ipConcurrency.allowed) {
      return {
        ok: false,
        status: 429,
        code: "too_many_concurrent",
        message: "Too many support responses are already running.",
        headers: decisionHeaders(ipConcurrency, "concurrency"),
      };
    }

    const sessionConcurrency = await store.tryAcquireConcurrency({
      key: sessionConcurrencyKey,
      limit: config.sessionConcurrencyLimit,
      leaseMs: config.concurrencyLeaseMs,
      nowMs,
    });
    if (!sessionConcurrency.allowed) {
      await store.releaseConcurrency({ key: ipConcurrencyKey });
      return {
        ok: false,
        status: 429,
        code: "too_many_concurrent",
        message: "This support session already has a response running.",
        headers: decisionHeaders(sessionConcurrency, "concurrency"),
      };
    }

    let released = false;
    return {
      ok: true,
      headers: session.setCookie
        ? new Headers({ "set-cookie": session.setCookie })
        : new Headers(),
      release: async () => {
        if (released) return;
        released = true;
        await Promise.all([
          store.releaseConcurrency({ key: ipConcurrencyKey }),
          store.releaseConcurrency({ key: sessionConcurrencyKey }),
        ]);
      },
    };
  } catch {
    return {
      ok: false,
      status: 503,
      code: "rate_limit_unavailable",
      message: "Chat protection is temporarily unavailable.",
      headers: new Headers({ "retry-after": "30" }),
    };
  }
}

export function releaseOnStreamEnd<T>(
  stream: ReadableStream<T>,
  release: () => Promise<void>,
) {
  const reader = stream.getReader();
  let released = false;
  const releaseOnce = async () => {
    if (released) return;
    released = true;
    await release();
  };

  return new ReadableStream<T>({
    async pull(controller) {
      try {
        const result = await reader.read();
        if (result.done) {
          await releaseOnce();
          controller.close();
        } else {
          controller.enqueue(result.value);
        }
      } catch (error) {
        await releaseOnce();
        controller.error(error);
      }
    },
    async cancel(reason) {
      try {
        await reader.cancel(reason);
      } finally {
        await releaseOnce();
      }
    },
  });
}
