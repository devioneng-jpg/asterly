import {
  supportAnalysisSchema,
  type CaseFacts,
  type SupportAnalysis,
} from "@/lib/support-schema";


export type AnalyzeIssue = (
  issue: string,
  facts: CaseFacts,
  signal: AbortSignal,
) => Promise<SupportAnalysis>;

export function createAnalyzeIssueClient({
  baseUrl,
  fetchImpl = fetch,
  timeoutMs = 5_000,
}: {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): AnalyzeIssue {
  const normalizedBaseUrl = baseUrl.replace(/\/$/, "");

  return async (issue, facts, signal) => {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const combinedSignal = AbortSignal.any([signal, timeoutSignal]);
    let response: Response;
    try {
      response = await fetchImpl(`${normalizedBaseUrl}/analyze`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-request-id": crypto.randomUUID(),
        },
        body: JSON.stringify({ issue, facts }),
        cache: "no-store",
        signal: combinedSignal,
      });
    } catch {
      throw new Error("The support analysis service is unavailable.");
    }

    if (!response.ok) {
      throw new Error("The support analysis service rejected the request.");
    }

    let responseBody: unknown;
    try {
      responseBody = await response.json();
    } catch {
      throw new Error("The support analysis service returned invalid JSON.");
    }
    const parsed = supportAnalysisSchema.safeParse(responseBody);
    if (!parsed.success) {
      throw new Error("The support analysis service returned an invalid response.");
    }
    return parsed.data;
  };
}
