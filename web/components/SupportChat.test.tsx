// @vitest-environment jsdom

import { DefaultChatTransport } from "ai";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";

import SupportChat from "./SupportChat";
import { createChatHandler } from "@/app/api/chat/handler";
import { parseChatGuardEnv } from "@/lib/chat-guard/env";
import { MemoryRateLimitStore } from "@/lib/chat-guard/memory-store";
import { supportAnalysisFixture } from "@/test/fixtures";
import { createScriptedSupportModel } from "@/test/mock-support-model";


beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

function transport({
  delay = 0,
  fail = false,
}: {
  delay?: number;
  fail?: boolean;
} = {}) {
  const post = createChatHandler({
    isConfigured: () => true,
    getModel: () => createScriptedSupportModel({ chunkDelayInMs: delay }),
    analyzeIssue: async () => supportAnalysisFixture(),
    getGuardRuntime: () => ({
      config: parseChatGuardEnv({
        NODE_ENV: "test",
        CHAT_ALLOW_TEST_IP_HEADER: "true",
        CHAT_ALLOWED_ORIGINS: "http://localhost:3000",
        CHAT_REQUIRE_ORIGIN: "true",
        CHAT_HASH_SECRET: "component-test-secret",
      }),
      store: new MemoryRateLimitStore(),
    }),
  });
  const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (fail) {
      return Response.json(
        { error: { code: "provider_failed", message: "Unavailable" } },
        { status: 503 },
      );
    }
    const headers = new Headers(init?.headers);
    headers.set("origin", "http://localhost:3000");
    headers.set("x-test-client-ip", "203.0.113.30");
    return post(
      new Request("http://localhost:3000/api/chat", {
        method: "POST",
        headers,
        body: init?.body,
        signal: init?.signal ?? null,
      }),
    );
  });
  return {
    fetchImpl,
    value: new DefaultChatTransport({
      api: "/api/chat",
      fetch: fetchImpl as typeof fetch,
    }),
  };
}

describe("SupportChat", () => {
  it("opens accessibly and restores focus after close", async () => {
    const user = userEvent.setup();
    render(<SupportChat transport={transport().value} />);
    const trigger = screen.getByRole("button", { name: /need help/i });
    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: /asterly support/i })).toBeInTheDocument();
    const close = screen.getByRole("button", { name: /close support chat/i });
    expect(close).toHaveFocus();
    await user.click(close);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("keeps submit disabled for empty input", async () => {
    const user = userEvent.setup();
    render(<SupportChat transport={transport().value} />);
    await user.click(screen.getByRole("button", { name: /need help/i }));
    expect(screen.getByRole("button", { name: /send message/i })).toBeDisabled();
  });

  it("shows loading, disables input, and hides internal analysis metadata", async () => {
    const user = userEvent.setup();
    render(<SupportChat transport={transport({ delay: 30 }).value} />);
    await user.click(screen.getByRole("button", { name: /need help/i }));
    const input = screen.getByLabelText(/describe your issue/i);
    await user.type(input, "I was double charged.");
    await user.click(screen.getByRole("button", { name: /send message/i }));
    expect(input).toBeDisabled();
    expect(await screen.findByLabelText(/asterly is analyzing/i)).toBeInTheDocument();
    expect(
      [...document.querySelectorAll(".message-row.assistant")].every(
        (row) => row.querySelector(".message-bubble, .typing-indicator"),
      ),
    ).toBe(true);
    expect(
      await screen.findByText(/escalating this billing issue/i, {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText("BILL-001")).not.toBeInTheDocument();
    expect(screen.queryByText("billing.md")).not.toBeInTheDocument();
    await waitFor(() => expect(input).not.toBeDisabled());
  });

  it("shows an error banner and retries failed requests", async () => {
    const user = userEvent.setup();
    const failing = transport({ fail: true });
    render(<SupportChat transport={failing.value} />);
    await user.click(screen.getByRole("button", { name: /need help/i }));
    await user.type(screen.getByLabelText(/describe your issue/i), "Help");
    await user.click(screen.getByRole("button", { name: /send message/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn’t complete/i);
    await user.click(screen.getByRole("button", { name: /try again/i }));
    await waitFor(() => expect(failing.fetchImpl).toHaveBeenCalledTimes(2));
  });
});
