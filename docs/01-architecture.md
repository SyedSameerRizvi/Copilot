# 01 — Architecture: Bank Call-Center Copilot (POC)

## What this is
A proof of concept of an AI copilot for Pakistani bank call-center agents. A simulated customer call (mixed Urdu/English) plays as a live transcript, and the copilot reads it in real time, fills in the customer's details, checks security verification, works out the request, and shows the matching policy and eligibility on the agent's screen. The human agent makes every decision; the AI only shows information.

## Big picture

```
┌──────────────────────── Browser (one page) ────────────────────────┐
│  Scenario picker ─▶ Call simulator ─▶ Live transcript panel         │
│                          │  (plays script line by line)            │
│                          ▼                                          │
│                 after each line: POST /api/copilot                  │
│                          │                                          │
│  Copilot panels ◀────────┘  (customer · security · request ·        │
│                              policy · eligibility · next questions) │
│  Call end ─▶ POST /api/calls (save + summary)                       │
└──────────────────────────────┬──────────────────────────────────────┘
                               │ HTTP (JSON)
┌──────────────────────────────▼──────────────────────────────────────┐
│ FastAPI backend                                                     │
│                                                                     │
│  1. Extractor (LLM)  ── transcript ─▶ {name, cnic, security_answer, │
│                                        intent}                      │
│  2. Bank lookup (code) ── cnic ─▶ customer record                   │
│  3. Verifier (code)  ── compares caller's answer to stored answer   │
│  4. Rules (code)     ── intent + customer ─▶ eligible? + reasons    │
│  5. Policy store     ── intent ─▶ policy text + next questions      │
│  6. Summarizer (LLM) ── full transcript ─▶ call summary             │
│                                                                     │
│  data/  bank.db (SQLite) · policies.json · scenarios/*.json         │
│  calls/ saved transcripts + summaries (one JSON per call)           │
└──────────────────────────────┬──────────────────────────────────────┘
                               │ OpenAI-compatible chat API
                       ┌───────▼────────┐
                       │ Groq (now)     │  ← swap to OpenAI later by
                       │ OpenAI (later) │    changing .env only
                       └────────────────┘
```

## Key architectural decisions

| Decision | Choice | Why |
|---|---|---|
| Call input | Scripted simulation, not live mic | Demo never fails; no speech-to-text cost. Live mic is a later upgrade. |
| AI's job | **Only extracts what the caller said** (name, CNIC, answer, intent) and writes the summary | Keeps the AI away from decisions. |
| Verification & eligibility | **Plain code**, not the AI | The LLM never sees the stored security answer, and eligibility is predictable and explainable. This is also the pitch: "the AI never decides". |
| LLM provider | Any OpenAI-compatible API via `base_url` (Groq now, OpenAI later) | Switching is a `.env` change, zero code. |
| Backend | Python + FastAPI | Founder's existing stack. |
| Frontend | One HTML page + vanilla JS + CSS, served by FastAPI | No build step, light, fast to change. |
| Storage | SQLite (Python built-in) for customers and their account-opening security questions; JSON for policies and scripts | The copilot really fetches from a database, like a bank system, with no extra install. Seeded from `customers.json`. |
| Retrieval | Direct lookup by intent (3 intents) | Embeddings/vector DB are overkill for 3 policies. RAG (Qdrant) is a later upgrade when the policy set grows. |

## Components

- **`app/main.py`**: FastAPI app, routes, serves `static/`.
- **`app/llm.py`**: one client (`openai` SDK with `base_url`), two calls: `extract()` and `summarize()`.
- **`app/bank.py`**: seeds and reads the SQLite DB; `find_customer(cnic)`, `verify(customer, answer)`, `check_eligibility(intent, customer)`, `get_policy(intent)`.
- **`static/index.html`, `static/app.js`, `static/style.css`**: dashboard and call simulator.
- **`data/`**: fake Demo Bank data and call scripts.
- **`calls/`**: saved call records (created at runtime, git-ignored).
- **`tests/`**: pytest for `bank.py` (pure functions).

## Data flow per transcript line
1. The browser appends the line to the transcript and sends the **full transcript so far** to `/api/copilot`.
2. The backend asks the LLM to extract fields as JSON.
3. The backend runs lookup, verification, eligibility and policy in code.
4. The backend returns one **copilot state** object; the browser re-renders the panels.

The state is recomputed from the full transcript each time, so nothing drifts and the server keeps no session state.

## Security & privacy (POC level)
- All data is fake ("Demo Bank").
- The API key stays in `.env` on the server only and never reaches the browser.
- The CNIC is masked on screen except its last digit group (e.g. `•••••-•••••••-1`).
- The stored security answer never leaves the server and is never sent to the LLM.

## Upgrade path (not in POC)
Live microphone + Urdu/English speech-to-text · RAG over a large policy set (Qdrant) · on-premise LLM so data never leaves the bank · real core-banking integration.
