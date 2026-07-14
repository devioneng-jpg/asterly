# Asterly Support Intelligence Agent

Asterly is an AI support agent for a B2B SaaS company that reads customer issues, retrieves relevant company docs, calls mocked support tools, and recommends either a grounded response or escalation.

## Support is the problem, Asterly is the answer

Customer support often breaks down because resolution takes too long, agents lack important customer context, and responses feel generic or disconnected from the customer’s actual experience.

Asterly addresses this by extracting structured facts from the customer’s current issue and grounding the response in approved company documentation. The current MVP does not use account data or previous conversations.

Asterly is supported by an extensible knowledge base that can grow alongside the product, its customers, and its support processes.

## Architecture

```mermaid
flowchart LR
    User([Customer])

    subgraph Web["Next.js Application"]
        UI["Support Chat UI"]
        API["/api/chat"]
        Guard["Rate Limiting<br/>Origin + Session Protection"]
        LLM["LLM via Vercel AI Gateway"]
    end

    subgraph Analyzer["FastAPI Support Analyzer"]
        Coordinator["Issue Coordinator"]
        Classifier["Deterministic Classification"]
        Policy["Policy + Escalation Rules"]
        Retrieval["Knowledge Retrieval"]
        Tools["Mock Support Tools"]
    end

    Docs[("Approved Support Docs")]
    Redis[("Upstash Redis")]
    Braintrust[("Braintrust Tracing")]

    User --> UI
    UI --> API
    API --> Guard
    Guard --> Redis
    Guard --> LLM
    API -.->|"AI traces, latency + usage"| Braintrust

    LLM -->|"Extract validated facts"| Coordinator

    Coordinator --> Classifier
    Coordinator --> Policy
    Coordinator --> Retrieval
    Coordinator --> Tools

    Retrieval --> Docs

    Classifier --> Coordinator
    Policy --> Coordinator
    Retrieval --> Coordinator
    Tools --> Coordinator

    Coordinator -->|"Grounded analysis"| LLM
    LLM -->|"Streamed response"| UI


```



GPT 5 Mini extracts explicit case facts and writes the final response, while deterministic Python code controls classification, severity, routing, escalation, retrieval, and safety boundaries. This model was picked because the job is fairly narrow: extracting facts from customer messages, making one tool call, and writing a response.

## Deterministic policy boundary

The AI SDK tool accepts only case facts and short evidence excerpts. It does not accept
fields such as `team`, `severity`, or `escalate`. [`app/policy.py`](app/policy.py) applies
ordered rules and returns a traceable `rule_id`, reason, routing team, severity, and
clarification requirement.

## Production Considerations

1. RAG Pipeline - in enterprise organizations, a knowledge base will have many more documents and edge cases the system must handle. In a production deployment, I'm building a RAG pipeline that supports this agent for a few reasons. One, so that every response is grounded in information from the knowledge base. This allows the agent to have relevant product and policy context. Two, so the response generated can be as accurate as possible and allow for fewer turns in responses.
2. Human-in-the-loop Review - In many customer support use cases, there are instances where it just makes sense to have humans in the loop. This could be for information related to privacy, returns, or protecting reputational risk. The best part is having a classification component that allows us to decide what that would be. In many customer support use cases, we want to protect the customer experience and reduce avoidable damage to NPS or CSAT. Classification is a great start, but alone there's a chance that it isn't enough. This is why the human is important.
3. User Identity and Contextual Memory - "Are you following up on your most recent order?" - By building in user identity and contextual memory, you can cut down on system clarification and personalize support without having to guess. In most cases, solutions are built by making sure a user is verified, evaluating recent support interactions, and allowing for scoped retrieval. What truly makes this production-ready is making sure it's permissioned and that the agent has the proper permissions to gain this insight. Tenant isolation ensures the agent cannot retrieve or return information belonging to another customer. By having tenant isolation, this is scoped to the user at hand.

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


| Variable                   | Used by        | Purpose                                                   |
| -------------------------- | -------------- | --------------------------------------------------------- |
| `AI_GATEWAY_API_KEY`       | Next.js server | Authenticates model requests through Vercel AI Gateway    |
| `AI_MODEL`                 | Next.js server | Selects the gateway model                                 |
| `BRAINTRUST_API_KEY`       | Next.js server | Authenticates AI tracing with Braintrust                  |
| `SUPPORT_API_URL`          | Next.js server | Locates the FastAPI analyzer                              |
| `CHAT_RATE_LIMIT_STORE`    | Next.js server | Uses local memory in development or Upstash in production |
| `CHAT_ALLOWED_ORIGINS`     | Next.js server | Exact origins allowed to submit chat requests             |
| `CHAT_HASH_SECRET`         | Next.js server | HMAC-hashes anonymous session and IP limiter keys         |
| `UPSTASH_REDIS_REST_URL`   | Next.js server | Production Upstash endpoint                               |
| `UPSTASH_REDIS_REST_TOKEN` | Next.js server | Production Upstash credential                             |


These values remain server-side and are never sent to the browser. In production,
deploy FastAPI separately and set `SUPPORT_API_URL` to its HTTPS origin.

### Observability

Braintrust auto-instrumentation traces AI SDK model calls and tool execution under the
`Asterly` project, including latency, token usage, and failures. Configure
`BRAINTRUST_API_KEY` in the server environment; local Braintrust setup can also load it
from the repository-level `.env.braintrust` file. Treat traced customer messages as
sensitive support data and apply appropriate access, retention, and redaction controls.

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

## Evals

The deterministic Python suite proves that validated `CaseFacts` produce the correct
policy decision. The model-quality suite tests the probabilistic boundary separately:
whether the configured LLM extracts the complete facts, preserves unknown values as
`null`, quotes valid evidence, and produces the expected downstream rule and escalation.
It runs 29 hand-authored cases through the production system prompt and tool schema.

```bash
cd web
npm run eval:extraction
```

Set `AI_GATEWAY_API_KEY` and `AI_MODEL` in `web/.env.local` before running it. The
command prints per-field and policy metrics and writes a JSON report under
`web/evals/results/`. If `BRAINTRUST_API_KEY` is set, it also records the run and scores
as an `Asterly` Braintrust Eval. Without an AI Gateway key, it exits successfully with
a clear skipped message and spends no credits.

Live extraction evals are intentionally excluded from `npm test` and default CI. The
manual **Model extraction evals** GitHub Actions workflow is the only CI path that uses
the `AI_GATEWAY_API_KEY` repository secret and uploads the JSON report.

The default Playwright suite does not spend AI Gateway credits. It runs a scripted local
AI SDK model, starts the real FastAPI service, and verifies the complete browser → Next.js
→ deterministic policy/retrieval → streamed grounding UI path. Real-Gateway smoke testing
is intentionally separate from the deterministic suite.

Mock tools never contact customer systems or create real tickets. Escalations remain
`preview_only` until a real ticketing integration is added.