# Asterly Support Intelligence Agent

Asterly is an AI support agent for a B2B SaaS company that reads customer issues, retrieves relevant company docs, calls mocked support tools, and recommends either a grounded response or escalation.

## Support is the problem, Asterly is the answer

Customer support often breaks down because resolution takes too long, agents lack important customer context, and responses feel generic or disconnected from the customer’s actual experience.

Asterly addresses this by extracting structured facts from the customer’s current issue and grounding the response in approved company documentation. The current MVP does not use account data or previous conversations.

Asterly is supported by an extensible knowledge base that can grow alongside the product, its customers, and its support processes.

## Architecture

```text
Next.js chat (AI SDK useChat)
  → Next.js /api/chat (Vercel AI Gateway fact extraction)
    → FastAPI /analyze (validated facts only)
      → deterministic policy, retrieval, and mock tools
        → docs/*.md
```

The model extracts facts and writes the customer-facing response. Deterministic Python
code alone controls classification, source, priority, safety boundaries, team, severity,
and escalation. Missing high-risk facts are represented as unknown and sent to human review.

## Deterministic policy boundary

The AI SDK tool accepts only case facts and short evidence excerpts. It does not accept
fields such as `team`, `severity`, or `escalate`. [`app/policy.py`](app/policy.py) applies
ordered rules and returns a traceable `rule_id`, reason, routing team, severity, and
clarification requirement.

## Run locally

### 1. Install dependencies

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

cd web
npm install
cp .env.example .env.local
```

Add a real `AI_GATEWAY_API_KEY` to `web/.env.local`. You can also change `AI_MODEL`
to another model available through Vercel AI Gateway.

### 2. Start the support analyzer

From the repository root:

```bash
source .venv/bin/activate
uvicorn app.api:app --reload --port 8000
```

Health check: [http://localhost:8000/health](http://localhost:8000/health)

### 3. Start the website

In another terminal:

```bash
cd web
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), select **Need help**, and submit
a customer issue.

## Configuration

| Variable | Used by | Purpose |
| --- | --- | --- |
| `AI_GATEWAY_API_KEY` | Next.js server | Authenticates model requests through Vercel AI Gateway |
| `AI_MODEL` | Next.js server | Selects the gateway model |
| `SUPPORT_API_URL` | Next.js server | Locates the FastAPI analyzer |
| `CHAT_RATE_LIMIT_STORE` | Next.js server | Uses local memory in development or Upstash in production |
| `CHAT_ALLOWED_ORIGINS` | Next.js server | Exact origins allowed to submit chat requests |
| `CHAT_HASH_SECRET` | Next.js server | HMAC-hashes anonymous session and IP limiter keys |
| `UPSTASH_REDIS_REST_URL` | Next.js server | Production Upstash endpoint |
| `UPSTASH_REDIS_REST_TOKEN` | Next.js server | Production Upstash credential |

These values remain server-side and are never sent to the browser. In production,
deploy FastAPI separately and set `SUPPORT_API_URL` to its HTTPS origin.

### Anonymous chat protection

`/api/chat` issues an opaque `HttpOnly`, `SameSite=Lax` anonymous-session cookie and
applies fixed-window request and concurrency limits to both the session and trusted-proxy
IP. Limiter keys are HMAC-hashed before storage. This reduces anonymous abuse but is not
authentication; account-specific support still requires verified identity.

The in-memory store is deterministic and convenient for local development and tests, but
it is not durable or shared across server instances. Production configuration fails closed
unless Upstash, allowed origins, and a strong hashing secret are configured.

## Verify

```bash
python -m unittest discover -s evals -v
cd web
npm run test:unit
npm run test:integration
npm run test:component
npm run test:e2e:install
npm run test:e2e
npm run lint
npm run build
```

The default Playwright suite does not spend AI Gateway credits. It runs a scripted local
AI SDK model, starts the real FastAPI service, and verifies the complete browser → Next.js
→ deterministic policy/retrieval → streamed grounding UI path. Real-Gateway smoke testing
is intentionally separate from the deterministic suite.

Mock tools never contact customer systems or create real tickets. Escalations remain
`preview_only` until a real ticketing integration is added.