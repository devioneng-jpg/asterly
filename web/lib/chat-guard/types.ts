export type RateLimitScope = "ip" | "session" | "concurrency";

export type RateLimitDecision = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfter: number;
  scope?: RateLimitScope;
};

export interface RateLimitStore {
  consume(input: {
    key: string;
    limit: number;
    windowMs: number;
    nowMs: number;
  }): Promise<RateLimitDecision>;
  tryAcquireConcurrency(input: {
    key: string;
    limit: number;
    leaseMs: number;
    nowMs: number;
  }): Promise<RateLimitDecision>;
  releaseConcurrency(input: { key: string }): Promise<void>;
  reset?(): Promise<void>;
}

export type ChatGuardConfig = {
  environment: "development" | "test" | "production";
  store: "memory" | "upstash";
  allowedOrigins: Set<string>;
  requireOrigin: boolean;
  trustProxy: boolean;
  allowTestIpHeader: boolean;
  cookieName: string;
  cookieSecure: boolean;
  sessionTtlSeconds: number;
  hashSecret: string;
  upstashUrl?: string;
  upstashToken?: string;
  ipMinuteLimit: number;
  ipHourLimit: number;
  sessionMinuteLimit: number;
  sessionHourLimit: number;
  ipConcurrencyLimit: number;
  sessionConcurrencyLimit: number;
  concurrencyLeaseMs: number;
};
