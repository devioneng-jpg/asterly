import type { LanguageModel } from "ai";

import { createChatHandler } from "./handler";
import { createAnalyzeIssueClient } from "@/lib/analyze-issue";
import { getChatGuardRuntime } from "@/lib/chat-guard";


export const maxDuration = 30;

function supportApiUrl() {
  return process.env.SUPPORT_API_URL ?? "http://127.0.0.1:8000";
}

function isScriptedModelEnabled() {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.ASTERLY_E2E_MOCK_LLM === "true"
  );
}

export const POST = createChatHandler({
  isConfigured: () =>
    isScriptedModelEnabled() ||
    Boolean(
      process.env.AI_GATEWAY_API_KEY &&
      process.env.AI_MODEL &&
      (process.env.NODE_ENV !== "production" || process.env.SUPPORT_API_URL),
    ),
  getModel: async () => {
    if (isScriptedModelEnabled()) {
      const { createScriptedSupportModel } = await import(
        "@/test/mock-support-model"
      );
      return createScriptedSupportModel();
    }
    return process.env.AI_MODEL as LanguageModel;
  },
  analyzeIssue: (issue, facts, signal) =>
    createAnalyzeIssueClient({ baseUrl: supportApiUrl() })(issue, facts, signal),
  getGuardRuntime: getChatGuardRuntime,
});
