"use client";

import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  type ChatTransport,
  type UIMessage,
} from "ai";
import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";

import { messageText } from "@/lib/chat-message";


const defaultChatTransport = new DefaultChatTransport({ api: "/api/chat" });
const welcomeMessage: UIMessage = {
  id: "asterly-welcome",
  role: "assistant",
  parts: [
    {
      type: "text",
      text: "Hi, I’m Asterly. Tell me what’s getting in your way and I’ll help you find the next step.",
    },
  ],
};

const quickPrompts = [
  "I can’t access my workspace",
  "My integration stopped syncing",
  "I have a billing question",
];

function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 18.5 3.5 21v-4.8A8.2 8.2 0 0 1 2 11.5C2 6.8 6.5 3 12 3s10 3.8 10 8.5S17.5 20 12 20c-1.8 0-3.5-.4-5-1.1Z" />
      <path d="M7.5 11.5h.01M12 11.5h.01M16.5 11.5h.01" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m3 3 18 9-18 9 2-7 10-2-10-2-2-7Z" />
    </svg>
  );
}

export default function SupportChat({
  transport = defaultChatTransport,
}: {
  transport?: ChatTransport<UIMessage>;
}) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const {
    messages,
    sendMessage,
    regenerate,
    stop,
    status,
    error,
    clearError,
  } = useChat({
    transport,
    messages: [welcomeMessage],
  });
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isWorking = status === "submitted" || status === "streaming";
  const latestUserIndex = messages.reduce(
    (latest, message, index) => message.role === "user" ? index : latest,
    -1,
  );
  const hasCurrentResponseText = messages
    .slice(latestUserIndex + 1)
    .some((message) => message.role === "assistant" && messageText(message));
  const isWaitingForText = isWorking && !hasCurrentResponseText;

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, status]);

  const closeChat = () => {
    setOpen(false);
    window.setTimeout(() => triggerRef.current?.focus(), 0);
  };

  const submitMessage = (body: string) => {
    const trimmed = body.trim();
    if (!trimmed || isWorking) return;
    clearError();
    setInput("");
    void sendMessage({ text: trimmed });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitMessage(input);
  };

  const handleDialogKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const focusable = event.currentTarget.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    );
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      <button
        className="chat-trigger"
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className="chat-trigger-icon"><ChatIcon /></span>
        <span>
          <small>Questions?</small>
          Need help
        </span>
      </button>

      {open && (
        <div className="chat-backdrop" onMouseDown={closeChat}>
          <div
            className="chat-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-title"
            onMouseDown={(event) => event.stopPropagation()}
            onKeyDown={handleDialogKeys}
          >
            <header className="chat-header">
              <div className="agent-identity">
                <span className="agent-avatar" aria-hidden="true">A</span>
                <div>
                  <h2 id="chat-title">Asterly support</h2>
                  <p><span /> AI + verified support docs</p>
                </div>
              </div>
              <button
                className="icon-button"
                ref={closeButtonRef}
                type="button"
                onClick={closeChat}
                aria-label="Close support chat"
              >
                <CloseIcon />
              </button>
            </header>

            <div className="chat-messages" aria-live="polite">
              <p className="conversation-date">Today</p>
              {messages.map((message) => {
                const text = messageText(message);
                if (!text) return null;
                return (
                  <div className={`message-row ${message.role}`} key={message.id}>
                    {message.role === "assistant" && (
                      <span className="message-avatar" aria-hidden="true">A</span>
                    )}
                    <div>
                      {text && <p className="message-bubble">{text}</p>}
                    </div>
                  </div>
                );
              })}

              {messages.length === 1 && (
                <div className="quick-prompts" aria-label="Example support questions">
                  {quickPrompts.map((prompt) => (
                    <button type="button" onClick={() => submitMessage(prompt)} key={prompt}>
                      {prompt}
                    </button>
                  ))}
                </div>
              )}

              {isWaitingForText && (
                <div className="message-row assistant">
                  <span className="message-avatar" aria-hidden="true">A</span>
                  <div className="typing-indicator" aria-label="Asterly is analyzing">
                    <span /><span /><span />
                  </div>
                </div>
              )}

              {error && (
                <div className="chat-error" role="alert">
                  <p>Asterly couldn’t complete that response.</p>
                  <button type="button" onClick={() => void regenerate()}>
                    Try again
                  </button>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <form className="chat-composer" onSubmit={handleSubmit}>
              <label className="sr-only" htmlFor="chat-message">Describe your issue</label>
              <input
                id="chat-message"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Describe your issue…"
                autoComplete="off"
                maxLength={4000}
                disabled={isWorking}
              />
              {isWorking ? (
                <button type="button" onClick={stop} aria-label="Stop response">
                  <CloseIcon />
                </button>
              ) : (
                <button type="submit" disabled={!input.trim()} aria-label="Send message">
                  <SendIcon />
                </button>
              )}
            </form>
            <p className="chat-disclaimer">Don’t share passwords, payment details, or secret keys</p>
          </div>
        </div>
      )}
    </>
  );
}
