import type { UIMessage } from "ai";

export function messageText(message: UIMessage) {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("")
    .replace(/\s*\*{0,2}source:\*{0,2}[\s\S]*$/i, "")
    .trimEnd();
}
