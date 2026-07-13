import { describe, expect, it, vi } from "vitest";

import { createAnalyzeIssueClient } from "./analyze-issue";
import { supportAnalysisFixture } from "@/test/fixtures";
import { completeFacts } from "@/test/mock-support-model";


describe("createAnalyzeIssueClient", () => {
  it("posts the server-derived issue and facts", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json(supportAnalysisFixture()),
    );
    const client = createAnalyzeIssueClient({
      baseUrl: "http://support.test/",
      fetchImpl: fetchImpl as typeof fetch,
    });
    const result = await client(
      "I was double charged.",
      completeFacts(),
      new AbortController().signal,
    );
    expect(result.escalation.rule_id).toBe("BILL-001");
    expect(fetchImpl).toHaveBeenCalledWith(
      "http://support.test/analyze",
      expect.objectContaining({ method: "POST", cache: "no-store" }),
    );
    const request = fetchImpl.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(request.body as string)).toMatchObject({
      issue: "I was double charged.",
      facts: { double_charged: true },
    });
  });

  it("rejects non-JSON and schema-invalid responses safely", async () => {
    const invalidJson = createAnalyzeIssueClient({
      baseUrl: "http://support.test",
      fetchImpl: (async () =>
        new Response("not-json", { status: 200 })) as typeof fetch,
    });
    await expect(
      invalidJson("Issue", completeFacts(), new AbortController().signal),
    ).rejects.toThrow(/invalid JSON/);

    const invalidSchema = createAnalyzeIssueClient({
      baseUrl: "http://support.test",
      fetchImpl: (async () => Response.json({ ok: true })) as typeof fetch,
    });
    await expect(
      invalidSchema("Issue", completeFacts(), new AbortController().signal),
    ).rejects.toThrow(/invalid response/);
  });

  it("maps provider rejection and network failure to safe errors", async () => {
    const rejected = createAnalyzeIssueClient({
      baseUrl: "http://support.test",
      fetchImpl: (async () =>
        Response.json({ detail: "private" }, { status: 500 })) as typeof fetch,
    });
    await expect(
      rejected("Issue", completeFacts(), new AbortController().signal),
    ).rejects.toThrow(/rejected/);

    const unavailable = createAnalyzeIssueClient({
      baseUrl: "http://support.test",
      fetchImpl: (async () => {
        throw new Error("private network detail");
      }) as typeof fetch,
    });
    await expect(
      unavailable("Issue", completeFacts(), new AbortController().signal),
    ).rejects.toThrow("The support analysis service is unavailable.");
  });
});
