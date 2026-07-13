import {
  completeFacts,
} from "@/test/mock-support-model";
import type { SupportAnalysis } from "@/lib/support-schema";


export function supportAnalysisFixture(
  overrides: Partial<SupportAnalysis> = {},
): SupportAnalysis {
  return {
    issue: "I was double charged.",
    facts: completeFacts(),
    classification: {
      category: "billing",
      priority: "high",
      escalation_needed: true,
      escalation_reasons: ["A reported duplicate charge requires Billing Support review."],
      source: "llm_extracted_facts",
    },
    answer: {
      summary: "Billing guidance applies.",
      recommended_steps: ["Review the duplicate charge."],
      safety_boundaries: ["Do not share payment card details."],
    },
    source: {
      document: "billing.md",
      path: "docs/billing.md",
      section: "Escalation Rules",
    },
    tool_result: {
      tool: "create_escalation",
      queue: "Billing Support",
      priority: "high",
      rule_id: "BILL-001",
      mocked: true,
    },
    escalation: {
      needed: true,
      reasons: ["A reported duplicate charge requires Billing Support review."],
      destination: "Billing Support",
      rule_id: "BILL-001",
      reason: "A reported duplicate charge requires Billing Support review.",
      requires_clarification: false,
    },
    ...overrides,
  };
}

export function chatRequest(
  text = "I was double charged.",
  headers: HeadersInit = {},
) {
  return new Request("http://localhost:3000/api/chat", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      "x-test-client-ip": "203.0.113.20",
      ...headers,
    },
    body: JSON.stringify({
      messages: [
        {
          id: "user-1",
          role: "user",
          parts: [{ type: "text", text }],
        },
      ],
    }),
  });
}
