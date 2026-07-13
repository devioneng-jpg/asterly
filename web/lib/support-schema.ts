import { z } from "zod";


export const caseFactsSchema = z
  .object({
    issue_type: z.enum([
      "unauthorized_access",
      "suspicious_login",
      "credential_exposure",
      "api_failure",
      "integration_failure",
      "billing",
      "workspace_access",
      "other",
    ]),
    unauthorized_access: z.boolean().nullable(),
    credential_exposed: z.boolean().nullable(),
    pii_exposure: z.boolean().nullable(),
    production_impact: z.boolean().nullable(),
    duration_hours: z.number().min(0).max(8760).nullable(),
    data_loss_suspected: z.boolean().nullable(),
    duplicate_records: z.boolean().nullable(),
    oauth_reconnection_failed: z.boolean().nullable(),
    webhook_retries_exhausted: z.boolean().nullable(),
    refund_requested: z.boolean().nullable(),
    billing_exception: z.boolean().nullable(),
    double_charged: z.boolean().nullable(),
    invoice_contract_mismatch: z.boolean().nullable(),
    churn_risk: z.boolean().nullable(),
    owner_unavailable: z.boolean().nullable(),
    sso_access_failure: z.boolean().nullable(),
    removed_user_has_access: z.boolean().nullable(),
    urgent_domain_restriction: z.boolean().nullable(),
    integration_name: z.string().max(80).nullable(),
    evidence: z.array(z.string().min(1).max(240)).min(1).max(5),
  })
  .strict();

export const supportAnalysisSchema = z.object({
  issue: z.string(),
  facts: caseFactsSchema,
  classification: z.object({
    category: z.string(),
    priority: z.enum(["low", "normal", "high", "critical"]),
    escalation_needed: z.boolean(),
    escalation_reasons: z.array(z.string()),
    source: z.literal("llm_extracted_facts"),
  }),
  answer: z.object({
    summary: z.string(),
    recommended_steps: z.array(z.string()),
    safety_boundaries: z.array(z.string()),
  }),
  source: z.object({
    document: z.string(),
    path: z.string(),
    section: z.string(),
  }),
  tool_result: z.record(z.string(), z.unknown()).nullable(),
  escalation: z.object({
    needed: z.boolean(),
    reasons: z.array(z.string()),
    destination: z.string().nullable(),
    rule_id: z.string(),
    reason: z.string(),
    requires_clarification: z.boolean(),
  }),
});

export type CaseFacts = z.infer<typeof caseFactsSchema>;
export type SupportAnalysis = z.infer<typeof supportAnalysisSchema>;
