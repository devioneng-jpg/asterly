import { describe, expect, it } from "vitest";

import { createChatHandler } from "./handler";
import { parseChatGuardEnv } from "@/lib/chat-guard/env";
import { MemoryRateLimitStore } from "@/lib/chat-guard/memory-store";
import { chatRequest, supportAnalysisFixture } from "@/test/fixtures";
import { createScriptedSupportModel } from "@/test/mock-support-model";


function config(overrides: Record<string, string> = {}) {
  return parseChatGuardEnv({
    NODE_ENV: "test",
    CHAT_ALLOW_TEST_IP_HEADER: "true",
    CHAT_REQUIRE_ORIGIN: "true",
    CHAT_ALLOWED_ORIGINS: "http://localhost:3000",
    CHAT_HASH_SECRET: "integration-secret",
    ...overrides,
  });
}

function handler({
  configured = true,
  store = new MemoryRateLimitStore(),
  env = config(),
  failProvider = false,
  analyze = async () => supportAnalysisFixture(),
}: {
  configured?: boolean;
  store?: MemoryRateLimitStore;
  env?: ReturnType<typeof config>;
  failProvider?: boolean;
  analyze?: () => Promise<ReturnType<typeof supportAnalysisFixture>>;
} = {}) {
  return createChatHandler({
    isConfigured: () => configured,
    getModel: () => createScriptedSupportModel({ fail: failProvider }),
    analyzeIssue: analyze,
    getGuardRuntime: () => ({ config: env, store }),
    nowMs: () => 1_000,
  });
}

function parseSse(body: string) {
  return body
    .split("\n\n")
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith("data: "))
    .map((entry) => entry.slice(6))
    .filter((entry) => entry !== "[DONE]")
    .map((entry) => JSON.parse(entry) as { type: string; [key: string]: unknown });
}

describe("POST /api/chat", () => {
  it("streams text and deterministic grounding metadata", async () => {
    const response = await handler()(chatRequest());
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("x-vercel-ai-ui-message-stream")).toBe("v1");
    expect(response.headers.get("set-cookie")).toContain("asterly_sid");

    const chunks = parseSse(await response.text());
    expect(chunks.some((chunk) => chunk.type === "text-delta")).toBe(true);
    const toolOutput = chunks.find((chunk) => chunk.type === "tool-output-available");
    expect(toolOutput).toBeTruthy();
    expect(JSON.stringify(toolOutput)).toContain("BILL-001");
    expect(JSON.stringify(toolOutput)).toContain("billing.md");
  });

  it("returns a safe stream error when the provider fails", async () => {
    const response = await handler({ failProvider: true })(chatRequest());
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain("Asterly could not complete this response");
    expect(body).not.toContain("Scripted provider failure");
  });

  it("sanitizes malformed downstream analyzer failures", async () => {
    const response = await handler({
      analyze: async () => {
        throw new Error("private downstream details");
      },
    })(chatRequest());
    const body = await response.text();
    expect(body).not.toContain("private downstream details");
    expect(body).toContain("tool-output-error");
  });

  it("returns configuration errors before model usage", async () => {
    const response = await handler({ configured: false })(chatRequest());
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: { code: "ai_not_configured" },
    });
  });

  it("enforces origin and IP rate limits", async () => {
    const store = new MemoryRateLimitStore();
    const limited = handler({
      store,
      env: config({
        CHAT_IP_LIMIT_PER_MINUTE: "1",
        CHAT_IP_LIMIT_PER_HOUR: "20",
        CHAT_SESSION_LIMIT_PER_MINUTE: "20",
        CHAT_SESSION_LIMIT_PER_HOUR: "20",
      }),
    });
    const first = await limited(chatRequest());
    await first.text();
    const second = await limited(chatRequest());
    expect(second.status).toBe(429);
    expect(second.headers.get("x-ratelimit-scope")).toBe("ip");

    const wrongOrigin = await handler()(
      chatRequest("Help", { origin: "https://evil.example" }),
    );
    expect(wrongOrigin.status).toBe(403);
  });

  it("releases concurrency when the client disconnects", async () => {
    const store = new MemoryRateLimitStore();
    const env = config({
      CHAT_MAX_CONCURRENT_PER_SESSION: "1",
      CHAT_MAX_CONCURRENT_PER_IP: "1",
      CHAT_IP_LIMIT_PER_MINUTE: "20",
      CHAT_SESSION_LIMIT_PER_MINUTE: "20",
    });
    const post = handler({ store, env });
    const first = await post(chatRequest());
    const setCookie = first.headers.get("set-cookie");
    expect(setCookie).toBeTruthy();
    await first.body?.cancel("test disconnect");

    const cookie = setCookie!.split(";")[0];
    const second = await post(chatRequest("Try again", { cookie }));
    expect(second.status).toBe(200);
    await second.text();
  });

  it("rejects malformed messages without consuming model capacity", async () => {
    const post = handler();
    const response = await post(
      new Request("http://localhost:3000/api/chat", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ messages: null }),
      }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: "invalid_messages" },
    });
  });
});
