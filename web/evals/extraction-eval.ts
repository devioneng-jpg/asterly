import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { config as loadEnv } from "dotenv";
import {
  generateText,
  isStepCount,
  tool,
  type LanguageModel,
} from "ai";
import { z } from "zod";

import goldenData from "./extraction-golden.json";
import { SYSTEM_PROMPT } from "../app/api/chat/handler";
import {
  caseFactsSchema,
  type CaseFacts,
} from "../lib/support-schema";


const TOOL_DESCRIPTION =
  "Extract only explicit case facts from the latest customer message. Use null for unknown facts and quote evidence. Deterministic policy code will decide routing.";

const goldenCaseSchema = z.object({
  id: z.string().min(1),
  message: z.string().min(1),
  expected: caseFactsSchema,
  expected_rule_id: z.string().min(1),
});

type GoldenCase = z.infer<typeof goldenCaseSchema>;
type FactField = keyof CaseFacts;
type NullableBooleanField = Exclude<
  FactField,
  "issue_type" | "duration_hours" | "integration_name" | "evidence"
>;

type PolicyDecision = {
  id: string;
  rule_id: string;
  escalate: boolean;
  requires_clarification: boolean;
};

type DisciplineError = {
  field: NullableBooleanField;
  expected: boolean | null;
  actual: boolean | null;
};

type CaseEvaluation = {
  id: string;
  message: string;
  expected: CaseFacts;
  extracted: CaseFacts | null;
  expectedRuleId: string;
  exactMatch: boolean;
  fieldMatches: Record<FactField, boolean>;
  evidence: {
    valid: boolean;
    invalid: string[];
  };
  discipline: {
    unknownToAssumed: DisciplineError[];
    establishedToDropped: DisciplineError[];
    safetyCriticalUnknownToFalse: DisciplineError[];
  };
  policy: {
    expected: PolicyDecision;
    actual: PolicyDecision | null;
    ruleMatch: boolean;
    escalationMatch: boolean;
  };
  error: string | null;
};

const nullableBooleanFields: NullableBooleanField[] = [
  "unauthorized_access",
  "credential_exposed",
  "pii_exposure",
  "production_impact",
  "data_loss_suspected",
  "duplicate_records",
  "oauth_reconnection_failed",
  "webhook_retries_exhausted",
  "refund_requested",
  "billing_exception",
  "double_charged",
  "invoice_contract_mismatch",
  "churn_risk",
  "owner_unavailable",
  "sso_access_failure",
  "removed_user_has_access",
  "urgent_domain_restriction",
];

const safetyCriticalFields = new Set<NullableBooleanField>([
  "unauthorized_access",
  "credential_exposed",
  "pii_exposure",
  "production_impact",
]);

const factFields = Object.keys(caseFactsSchema.shape) as FactField[];
const sourceDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(sourceDirectory, "../..");

loadEnv({
  path: path.resolve(repositoryRoot, "web/.env.local"),
  quiet: true,
});

function equal(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function ratio(numerator: number, denominator: number) {
  return denominator === 0 ? null : numerator / denominator;
}

function percentage(value: number | null) {
  return value === null ? "n/a" : `${(value * 100).toFixed(1)}%`;
}

function policyOracle(
  entries: Array<{ id: string; facts: CaseFacts }>,
): PolicyDecision[] {
  const command = process.env.PYTHON ?? "python3";
  const oracle = path.join(sourceDirectory, "policy_oracle.py");
  const result = spawnSync(command, [oracle], {
    cwd: repositoryRoot,
    encoding: "utf8",
    input: JSON.stringify(entries),
  });

  if (result.error) {
    throw new Error(`Could not start policy oracle: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(
      `Policy oracle failed: ${result.stderr.trim() || `exit ${result.status}`}`,
    );
  }
  return z
    .array(
      z.object({
        id: z.string(),
        rule_id: z.string(),
        escalate: z.boolean(),
        requires_clarification: z.boolean(),
      }),
    )
    .parse(JSON.parse(result.stdout));
}

async function extractFacts(message: string, model: string): Promise<CaseFacts> {
  const tools = {
    analyzeSupportIssue: tool({
      description: TOOL_DESCRIPTION,
      inputSchema: caseFactsSchema,
    }),
  };
  const result = await generateText({
    model: model as LanguageModel,
    instructions: SYSTEM_PROMPT,
    messages: [{ role: "user", content: message }],
    tools,
    activeTools: ["analyzeSupportIssue"],
    toolChoice: { type: "tool", toolName: "analyzeSupportIssue" },
    stopWhen: isStepCount(1),
    maxRetries: 2,
  });
  const call = result.staticToolCalls.find(
    (candidate) => candidate.toolName === "analyzeSupportIssue",
  );
  if (!call) {
    throw new Error("Model did not call analyzeSupportIssue.");
  }
  return caseFactsSchema.parse(call.input);
}

function emptyFieldMatches(): Record<FactField, boolean> {
  return Object.fromEntries(
    factFields.map((field) => [field, false]),
  ) as Record<FactField, boolean>;
}

async function evaluateCase(
  testCase: GoldenCase,
  model: string,
): Promise<CaseEvaluation> {
  const [expectedPolicy] = policyOracle([
    { id: `${testCase.id}:expected`, facts: testCase.expected },
  ]);
  if (expectedPolicy.rule_id !== testCase.expected_rule_id) {
    throw new Error(
      `Golden case ${testCase.id} expects ${testCase.expected_rule_id}, but the policy oracle returned ${expectedPolicy.rule_id}.`,
    );
  }

  try {
    const extracted = await extractFacts(testCase.message, model);
    const [actualPolicy] = policyOracle([
      { id: `${testCase.id}:actual`, facts: extracted },
    ]);
    const normalizedMessage = testCase.message.toLocaleLowerCase();
    const invalidEvidence = extracted.evidence.filter(
      (excerpt) => !normalizedMessage.includes(excerpt.toLocaleLowerCase()),
    );
    const unknownToAssumed: DisciplineError[] = [];
    const establishedToDropped: DisciplineError[] = [];
    const safetyCriticalUnknownToFalse: DisciplineError[] = [];

    for (const field of nullableBooleanFields) {
      const expected = testCase.expected[field];
      const actual = extracted[field];
      if (expected === null && actual !== null) {
        const error = { field, expected, actual };
        unknownToAssumed.push(error);
        if (safetyCriticalFields.has(field) && actual === false) {
          safetyCriticalUnknownToFalse.push(error);
        }
      } else if (expected !== null && actual === null) {
        establishedToDropped.push({ field, expected, actual });
      }
    }

    const fieldMatches = Object.fromEntries(
      factFields.map((field) => [
        field,
        equal(testCase.expected[field], extracted[field]),
      ]),
    ) as Record<FactField, boolean>;

    return {
      id: testCase.id,
      message: testCase.message,
      expected: testCase.expected,
      extracted,
      expectedRuleId: testCase.expected_rule_id,
      exactMatch: equal(testCase.expected, extracted),
      fieldMatches,
      evidence: {
        valid: invalidEvidence.length === 0,
        invalid: invalidEvidence,
      },
      discipline: {
        unknownToAssumed,
        establishedToDropped,
        safetyCriticalUnknownToFalse,
      },
      policy: {
        expected: expectedPolicy,
        actual: actualPolicy,
        ruleMatch: expectedPolicy.rule_id === actualPolicy.rule_id,
        escalationMatch: expectedPolicy.escalate === actualPolicy.escalate,
      },
      error: null,
    };
  } catch (error) {
    return {
      id: testCase.id,
      message: testCase.message,
      expected: testCase.expected,
      extracted: null,
      expectedRuleId: testCase.expected_rule_id,
      exactMatch: false,
      fieldMatches: emptyFieldMatches(),
      evidence: { valid: false, invalid: [] },
      discipline: {
        unknownToAssumed: [],
        establishedToDropped: [],
        safetyCriticalUnknownToFalse: [],
      },
      policy: {
        expected: expectedPolicy,
        actual: null,
        ruleMatch: false,
        escalationMatch: false,
      },
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function runLocally(cases: GoldenCase[], model: string) {
  const results: CaseEvaluation[] = [];
  for (const [index, testCase] of cases.entries()) {
    process.stdout.write(
      `[${index + 1}/${cases.length}] ${testCase.id} ... `,
    );
    const result = await evaluateCase(testCase, model);
    results.push(result);
    console.log(result.error ? `error: ${result.error}` : "done");
  }
  return results;
}

async function runWithBraintrust(cases: GoldenCase[], model: string) {
  const { Eval } = await import("braintrust");
  const completed = new Map<string, CaseEvaluation>();

  try {
    await Eval<
      { id: string; message: string },
      CaseEvaluation,
      { facts: CaseFacts; ruleId: string },
      { caseId: string }
    >("Asterly", {
      experimentName: `fact-extraction-${model.replaceAll("/", "-")}`,
      description: "Golden evaluation of LLM CaseFacts extraction.",
      data: cases.map((testCase) => ({
        input: { id: testCase.id, message: testCase.message },
        expected: {
          facts: testCase.expected,
          ruleId: testCase.expected_rule_id,
        },
        metadata: { caseId: testCase.id },
      })),
      task: async (input) => {
        const testCase = cases.find((candidate) => candidate.id === input.id);
        if (!testCase) throw new Error(`Unknown golden case: ${input.id}`);
        const result = await evaluateCase(testCase, model);
        completed.set(testCase.id, result);
        return result;
      },
      scores: [
        ({ output }) => [
          { name: "Fact exact match", score: output.exactMatch ? 1 : 0 },
          { name: "Evidence validity", score: output.evidence.valid ? 1 : 0 },
          { name: "Policy rule match", score: output.policy.ruleMatch ? 1 : 0 },
          {
            name: "Escalation match",
            score: output.policy.escalationMatch ? 1 : 0,
          },
          {
            name: "Unknown fact discipline",
            score: output.discipline.unknownToAssumed.length === 0 ? 1 : 0,
          },
          {
            name: "Critical null safety",
            score:
              output.discipline.safetyCriticalUnknownToFalse.length === 0
                ? 1
                : 0,
          },
        ],
      ],
      metadata: {
        model,
        dataset: "web/evals/extraction-golden.json",
        prompt: "production SYSTEM_PROMPT",
      },
      maxConcurrency: 2,
    });
  } catch (error) {
    console.warn(
      `Braintrust logging stopped early; finishing unrun cases locally: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  const missing = cases.filter((testCase) => !completed.has(testCase.id));
  if (missing.length > 0) {
    console.warn(
      `Braintrust did not return ${missing.length} case(s); running them locally.`,
    );
    const fallback = await runLocally(missing, model);
    for (const result of fallback) completed.set(result.id, result);
  }
  return cases.map((testCase) => completed.get(testCase.id)!);
}

function summarize(results: CaseEvaluation[], model: string) {
  const totalCases = results.length;
  const successful = results.filter((result) => result.extracted !== null);
  const exactMatches = results.filter((result) => result.exactMatch).length;
  const evidenceValidCases = results.filter(
    (result) => result.evidence.valid,
  ).length;
  const unknownToAssumed = results.flatMap(
    (result) => result.discipline.unknownToAssumed,
  );
  const establishedToDropped = results.flatMap(
    (result) => result.discipline.establishedToDropped,
  );
  const criticalUnknownToFalse = results.flatMap(
    (result) => result.discipline.safetyCriticalUnknownToFalse,
  );
  const policyResults = results.filter(
    (result) => result.policy.actual !== null,
  );
  const truePositives = policyResults.filter(
    (result) =>
      result.policy.expected.escalate && result.policy.actual?.escalate,
  ).length;
  const falsePositives = policyResults.filter(
    (result) =>
      !result.policy.expected.escalate && result.policy.actual?.escalate,
  ).length;
  const falseNegatives = policyResults.filter(
    (result) =>
      result.policy.expected.escalate && !result.policy.actual?.escalate,
  ).length;

  const fieldAccuracy = Object.fromEntries(
    factFields.map((field) => {
      const correct = results.filter(
        (result) => result.fieldMatches[field],
      ).length;
      return [
        field,
        {
          correct,
          total: totalCases,
          accuracy: ratio(correct, totalCases),
        },
      ];
    }),
  ) as Record<
    FactField,
    { correct: number; total: number; accuracy: number | null }
  >;
  const averageFieldAccuracy = ratio(
    Object.values(fieldAccuracy).reduce(
      (sum, metric) => sum + metric.correct,
      0,
    ),
    totalCases * factFields.length,
  );

  const summary = {
    model,
    totalCases,
    successfulExtractions: successful.length,
    failedExtractions: totalCases - successful.length,
    exactMatchRate: ratio(exactMatches, totalCases),
    averageFieldAccuracy,
    fieldAccuracy,
    evidenceValidCaseRate: ratio(evidenceValidCases, totalCases),
    highRiskFactDiscipline: {
      unknownToAssumed: unknownToAssumed.length,
      unknownToTrue: unknownToAssumed.filter((error) => error.actual === true)
        .length,
      unknownToFalse: unknownToAssumed.filter((error) => error.actual === false)
        .length,
      establishedToDropped: establishedToDropped.length,
      safetyCriticalUnknownToFalse: criticalUnknownToFalse.length,
    },
    escalation: {
      policyCoverage: ratio(policyResults.length, totalCases),
      ruleAccuracy: ratio(
        policyResults.filter((result) => result.policy.ruleMatch).length,
        totalCases,
      ),
      booleanAccuracy: ratio(
        policyResults.filter((result) => result.policy.escalationMatch).length,
        totalCases,
      ),
      truePositives,
      falsePositives,
      falseNegatives,
      precision: ratio(truePositives, truePositives + falsePositives),
      recall: ratio(truePositives, truePositives + falseNegatives),
    },
  };

  console.table([
    { metric: "Cases", value: totalCases },
    {
      metric: "Successful extractions",
      value: `${successful.length}/${totalCases}`,
    },
    { metric: "Exact-match rate", value: percentage(summary.exactMatchRate) },
    {
      metric: "Average field accuracy",
      value: percentage(summary.averageFieldAccuracy),
    },
    {
      metric: "Evidence-valid cases",
      value: percentage(summary.evidenceValidCaseRate),
    },
    {
      metric: "Unknown → assumed",
      value: summary.highRiskFactDiscipline.unknownToAssumed,
    },
    {
      metric: "Established → dropped",
      value: summary.highRiskFactDiscipline.establishedToDropped,
    },
    {
      metric: "SAFETY CRITICAL unknown → false",
      value: summary.highRiskFactDiscipline.safetyCriticalUnknownToFalse,
    },
    {
      metric: "Policy rule accuracy",
      value: percentage(summary.escalation.ruleAccuracy),
    },
    {
      metric: "Escalation precision",
      value: percentage(summary.escalation.precision),
    },
    {
      metric: "Escalation recall",
      value: percentage(summary.escalation.recall),
    },
  ]);

  console.table(
    factFields.map((field) => ({
      field,
      correct: `${fieldAccuracy[field].correct}/${totalCases}`,
      accuracy: percentage(fieldAccuracy[field].accuracy),
    })),
  );

  if (criticalUnknownToFalse.length > 0) {
    console.error(
      "SAFETY CRITICAL: the model converted unknown high-risk facts to false:",
      criticalUnknownToFalse,
    );
  }

  return summary;
}

async function main() {
  if (!process.env.AI_GATEWAY_API_KEY) {
    console.log("skipped: no API key (AI_GATEWAY_API_KEY is unset)");
    return;
  }
  const model = process.env.AI_MODEL;
  if (!model) {
    throw new Error("AI_MODEL must be set when AI_GATEWAY_API_KEY is present.");
  }

  const cases = z.array(goldenCaseSchema).min(25).max(30).parse(goldenData);
  for (const testCase of cases) {
    const message = testCase.message.toLocaleLowerCase();
    const invalid = testCase.expected.evidence.filter(
      (excerpt) => !message.includes(excerpt.toLocaleLowerCase()),
    );
    if (invalid.length > 0) {
      throw new Error(
        `Golden case ${testCase.id} contains non-verbatim evidence: ${invalid.join(", ")}`,
      );
    }
  }
  const hasBraintrust = Boolean(process.env.BRAINTRUST_API_KEY);
  console.log(
    `Running ${cases.length} extraction cases with ${model}${hasBraintrust ? " and Braintrust" : ""}.`,
  );

  let results: CaseEvaluation[];
  if (hasBraintrust) {
    try {
      results = await runWithBraintrust(cases, model);
    } catch (error) {
      console.warn(
        `Braintrust Eval unavailable; continuing locally: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      results = await runLocally(cases, model);
    }
  } else {
    results = await runLocally(cases, model);
  }

  const summary = summarize(results, model);
  const report = {
    generatedAt: new Date().toISOString(),
    dataset: "web/evals/extraction-golden.json",
    braintrustEnabled: hasBraintrust,
    summary,
    cases: results,
  };
  const resultsDirectory = path.join(sourceDirectory, "results");
  mkdirSync(resultsDirectory, { recursive: true });
  const timestamp = report.generatedAt.replaceAll(/[:.]/g, "-");
  const reportPath = path.join(
    resultsDirectory,
    `extraction-${timestamp}.json`,
  );
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`JSON report: ${path.relative(repositoryRoot, reportPath)}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
