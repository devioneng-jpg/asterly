import type { LanguageModelV4StreamPart, LanguageModelV4Usage } from "@ai-sdk/provider";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";

import type { CaseFacts } from "@/lib/support-schema";


const usage: LanguageModelV4Usage = {
  inputTokens: {
    total: 20,
    noCache: 20,
    cacheRead: 0,
    cacheWrite: 0,
  },
  outputTokens: {
    total: 20,
    text: 20,
    reasoning: 0,
  },
};

export function completeFacts(overrides: Partial<CaseFacts> = {}): CaseFacts {
  return {
    issue_type: "billing",
    unauthorized_access: false,
    credential_exposed: false,
    pii_exposure: false,
    production_impact: false,
    duration_hours: null,
    data_loss_suspected: false,
    duplicate_records: false,
    oauth_reconnection_failed: false,
    webhook_retries_exhausted: false,
    refund_requested: false,
    billing_exception: false,
    double_charged: true,
    invoice_contract_mismatch: false,
    churn_risk: false,
    owner_unavailable: false,
    sso_access_failure: false,
    removed_user_has_access: false,
    urgent_domain_restriction: false,
    integration_name: null,
    evidence: ["I was double charged"],
    ...overrides,
  };
}

export function createScriptedSupportModel({
  facts = completeFacts(),
  text = "I’m escalating this billing issue to Billing Support.",
  fail = false,
  chunkDelayInMs = 0,
}: {
  facts?: CaseFacts;
  text?: string;
  fail?: boolean;
  chunkDelayInMs?: number;
} = {}) {
  let call = 0;
  return new MockLanguageModelV4({
    provider: "asterly-test",
    modelId: "scripted-support",
    doStream: async () => {
      call += 1;
      if (fail) throw new Error("Scripted provider failure");
      const chunks: LanguageModelV4StreamPart[] =
        call === 1
          ? [
              { type: "stream-start", warnings: [] },
              {
                type: "tool-call",
                toolCallId: "support-analysis-1",
                toolName: "analyzeSupportIssue",
                input: JSON.stringify(facts),
              },
              {
                type: "finish",
                usage,
                finishReason: { unified: "tool-calls", raw: "tool_calls" },
              },
            ]
          : [
              { type: "stream-start", warnings: [] },
              { type: "text-start", id: "answer-1" },
              { type: "text-delta", id: "answer-1", delta: text },
              { type: "text-end", id: "answer-1" },
              {
                type: "finish",
                usage,
                finishReason: { unified: "stop", raw: "stop" },
              },
            ];
      return {
        stream: simulateReadableStream({ chunks, chunkDelayInMs }),
      };
    },
  });
}
