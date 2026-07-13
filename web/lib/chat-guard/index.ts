import { parseChatGuardEnv } from "./env";
import { MemoryRateLimitStore } from "./memory-store";
import type { ChatGuardConfig, RateLimitStore } from "./types";
import { UpstashRateLimitStore } from "./upstash-store";

export { enforceChatGuard, releaseOnStreamEnd } from "./guard";
export { parseChatGuardEnv } from "./env";
export {
  extractClientIp,
  hashIdentifier,
  resolveAnonymousSession,
  validateRequestOrigin,
} from "./identity";
export { MemoryRateLimitStore } from "./memory-store";
export type {
  ChatGuardConfig,
  RateLimitDecision,
  RateLimitStore,
} from "./types";

export function createRateLimitStore(config: ChatGuardConfig): RateLimitStore {
  if (config.store === "upstash") {
    if (!config.upstashUrl || !config.upstashToken) {
      throw new Error("Upstash credentials are required.");
    }
    return new UpstashRateLimitStore(config.upstashUrl, config.upstashToken);
  }
  return new MemoryRateLimitStore();
}

let runtime: { config: ChatGuardConfig; store: RateLimitStore } | null = null;

export function getChatGuardRuntime() {
  if (!runtime) {
    const config = parseChatGuardEnv();
    runtime = { config, store: createRateLimitStore(config) };
  }
  return runtime;
}
