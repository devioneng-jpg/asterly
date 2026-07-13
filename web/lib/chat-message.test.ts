import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";

import { messageText } from "./chat-message";


function assistantMessage(text: string): UIMessage {
  return {
    id: "assistant-message",
    role: "assistant",
    parts: [{ type: "text", text }],
  };
}

describe("messageText", () => {
  it("keeps customer-facing response text", () => {
    expect(messageText(assistantMessage("Here is the next step."))).toBe(
      "Here is the next step.",
    );
  });

  it("removes source metadata even when the model includes it inline", () => {
    expect(
      messageText(
        assistantMessage(
          "Tell me which invoice is affected. **Source:** billing.md, Payment failed",
        ),
      ),
    ).toBe("Tell me which invoice is affected.");
  });
});
