import { describe, expect, it } from "vitest";

import { caseFactsSchema, supportAnalysisSchema } from "./support-schema";


const completeFacts = {
  issue_type: "credential_exposure",
  unauthorized_access: false,
  credential_exposed: true,
  pii_exposure: false,
  production_impact: null,
  duration_hours: null,
  data_loss_suspected: false,
  duplicate_records: false,
  oauth_reconnection_failed: false,
  webhook_retries_exhausted: false,
  refund_requested: false,
  billing_exception: false,
  double_charged: false,
  invoice_contract_mismatch: false,
  churn_risk: false,
  owner_unavailable: false,
  sso_access_failure: false,
  removed_user_has_access: false,
  urgent_domain_restriction: false,
  integration_name: null,
  evidence: ["API key was posted publicly"],
} as const;

describe("caseFactsSchema", () => {
  it("preserves unknown facts as null", () => {
    const result = caseFactsSchema.parse(completeFacts);
    expect(result.production_impact).toBeNull();
  });

  it("rejects missing facts instead of defaulting them to false", () => {
    const incomplete = { ...completeFacts, production_impact: undefined };
    expect(caseFactsSchema.safeParse(incomplete).success).toBe(false);
  });

  it("rejects model-supplied policy decisions", () => {
    const modelControlledDecision = {
      ...completeFacts,
      team: "No Review",
      severity: "low",
      escalate: false,
    };
    expect(caseFactsSchema.safeParse(modelControlledDecision).success).toBe(false);
  });

  it("requires short customer evidence", () => {
    expect(
      caseFactsSchema.safeParse({ ...completeFacts, evidence: [] }).success,
    ).toBe(false);
    expect(
      caseFactsSchema.safeParse({
        ...completeFacts,
        evidence: ["x".repeat(241)],
      }).success,
    ).toBe(false);
  });
});

describe("supportAnalysisSchema", () => {
  it("requires deterministic policy metadata in analyzer output", () => {
    const result = supportAnalysisSchema.safeParse({
      issue: "Our API key was posted publicly.",
      facts: completeFacts,
      classification: {
        category: "security",
        priority: "high",
        escalation_needed: true,
        escalation_reasons: ["Production impact is unknown."],
        source: "llm_extracted_facts",
      },
      answer: {
        summary: "Security guidance applies.",
        recommended_steps: ["Revoke the key."],
        safety_boundaries: ["Do not share the replacement key."],
      },
      source: {
        document: "security.md",
        path: "docs/security.md",
        section: "Exposed API key",
      },
      tool_result: null,
      escalation: {
        needed: true,
        reasons: ["Production impact is unknown."],
        destination: "Security",
        rule_id: "SEC-004",
        reason: "Credential exposure is confirmed but production impact is unknown.",
        requires_clarification: true,
      },
    });
    expect(result.success).toBe(true);
  });
});
