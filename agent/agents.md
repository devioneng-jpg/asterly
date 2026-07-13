# AGENTS.md

## Project
This repo contains Asterly Support Intelligence Agent, a portfolio project that demonstrates RAG, issue classification, tool calling, escalation logic, and evaluation for a fictional B2B SaaS support workflow.

## Architecture
- `docs/` contains fictional Asterly support documentation.
- `web/` contains the Next.js customer site, AI SDK chat, and Vercel AI Gateway route.
- `app/api.py` exposes the deterministic support pipeline through FastAPI.
- `app/contracts.py` defines validated LLM-extracted case facts and policy outputs.
- `app/policy.py` is the only component allowed to decide escalation, team, or severity.
- `app/retrieval.py` selects the most relevant support doc.
- `app/classifier.py` maps validated issue types to documentation categories.
- `app/agent.py` coordinates policy, retrieval, and mocked tool calls.
- `app/tools.py` contains mocked business tools.
- `evals/` contains test cases and evaluation scripts.

## Rules
- Keep the first version simple.
- Do not add auth, databases, real integrations, or complex frameworks unless requested.
- Prefer readable Python over abstraction-heavy code.
- The LLM may extract facts and write customer-facing prose, but must not decide routing.
- Unknown high-risk facts must be sent to human review, never defaulted to safe values.
- Internal support analysis responses should be structured JSON.
- The agent must cite the source document it used.
- Deterministic policy should escalate security, billing exception, or production-blocking issues.

## Current MVP Goal
Maintain this flow:

Customer issue → LLM fact extraction → deterministic policy → retrieve doc → stream grounded answer → show source, policy rule, and escalation decision.