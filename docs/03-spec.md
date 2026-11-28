# 03 — Spec: Bank Call-Center Copilot (POC)

Precise build spec. Read `01-architecture.md` and `02-design.md` first.

## 1. Project layout
```
POC/
├─ app/
│  ├─ main.py        # FastAPI app + routes
│  ├─ llm.py         # extract() and summarize()
│  ├─ copilot.py     # build_state(): extraction + lookup + verify + rules → one state
│  └─ bank.py        # data loading, lookup, verify, eligibility, policy
├─ static/
│  ├─ index.html
│  ├─ app.js
│  └─ style.css
├─ data/
│  ├─ customers.json # seed data → loaded into bank.db on first start
│  ├─ bank.db        # SQLite database (runtime, git-ignored)
│  ├─ policies.json
│  └─ scenarios/
│     ├─ intl_transactions.json
│     ├─ lost_card.json
│     └─ card_limit.json
├─ calls/            # runtime output, git-ignored
├─ tests/test_bank.py
├─ .env.example
├─ requirements.txt  # fastapi, uvicorn, openai, python-dotenv, pytest
└─ README.md         # setup + run in 3 commands
```

Run: `pip install -r requirements.txt` → copy `.env.example` to `.env` and add a key → `uvicorn app.main:app --reload` → open `http://localhost:8000`.

## 2. Configuration (`.env`)
| Key | Groq (now) | OpenAI (later) |
|---|---|---|
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` | `https://api.openai.com/v1` |
| `LLM_API_KEY` | Groq key | OpenAI key |
| `LLM_MODEL` | `openai/gpt-oss-20b` (check the Groq console for current models) | e.g. a current GPT mini model |

Missing key → the server still starts, and `/api/copilot` returns `copilot_error: "LLM not configured"`.

## 3. Data schemas

### `customers.json` — array of 20
```json
{
  "id": "C001",
  "name": "Ali Raza",
  "cnic": "42101-1234567-1",
  "city": "Karachi",
  "phone": "0300-1234567",
  "account_opened": "2019-03-14",
  "kyc_complete": true,
  "card": { "last4": "4821", "type": "Gold", "status": "active",
            "intl_enabled": false, "daily_limit_pkr": 100000 },
  "security_questions": [
    { "question": "Aapki walida (mother) ka naam kya hai?", "answer": "Shabana Raza" },
    { "question": "Aapke walid (father) ka naam kya hai?", "answer": "Rashid Raza" },
    { "question": "Aap kis shehar mein paida hue?", "answer": "Hyderabad" }
  ]
}
```
`security_questions` are the questions the customer chose **when opening the account** (mother's name, father's name, birthplace, first school, and so on). Each customer has 2–3 of them, in order.

**Database:** on startup, if `data/bank.db` doesn't exist, `bank.py` creates it with Python's built-in `sqlite3` and loads `customers.json` into two tables:
- `customers(id, name, cnic_digits UNIQUE, city, phone, account_opened, kyc_complete, card_last4, card_type, card_status, intl_enabled, daily_limit_pkr)`
- `security_questions(customer_id, position, question, answer)`

All lookups read from SQLite, not from the JSON file. Delete `bank.db` to reset the data.
`card.status` ∈ `active | blocked | expired`. Include variety: some blocked, some KYC incomplete, some accounts < 6 months old, so the rules have something to say.

### `policies.json` — object keyed by intent
```json
{
  "enable_intl_transactions": {
    "title": "Enable international transactions",
    "policy": "Short plain-English policy text (2–4 sentences).",
    "next_questions": ["Kitne din ke liye enable karna hai?", "Kaun se mulk mein use karenge?"],
    "agent_action": "Enable in Card Management → International usage."
  },
  "block_card": { ... },
  "raise_card_limit": { ... }
}
```

### `scenarios/*.json`
```json
{
  "id": "intl_transactions",
  "title": "Enable international transactions",
  "lines": [
    { "speaker": "agent", "text": "Assalam o alaikum, Demo Bank. Main aapki kya madad kar sakta hoon?", "pause_ms": 1800 },
    { "speaker": "customer", "text": "...", "pause_ms": 2500 }
  ]
}
```
Each script: 10–16 lines of natural Urdu/English (Roman Urdu) mix, featuring a customer from `customers.json`. The caller gives name + CNIC, the agent asks **that customer's first security question word for word** (e.g. mother's name), the caller answers, and then states the request. Scenario 3 uses a customer whose account is < 6 months old. Scenario 2 (lost card) has the caller get the first answer wrong and the second right, to show the second-chance flow.

## 4. Business rules (`bank.py`, pure functions)
- `normalize_cnic(s)`: keep digits only; valid when 13 digits.
- `find_customer(cnic)`: SQL lookup on normalized CNIC; `None` if not found.
- `security_question(customer, attempt)`: returns the question at `position = attempt` (attempt 1 → first question). Only the question text leaves this function.
- `verify(customer, answer, attempt)`: compares the caller's answer with the stored answer for that question, ignoring case, spaces and punctuation. Returns `verified | failed | pending` (`pending` when no answer has been extracted yet).
- **Second chance:** if attempt 1 fails, the copilot shows the customer's next question (attempt 2). If that also fails, status stays `failed` and the panel says "Verification failed. Do not proceed." No third attempt.
- `check_eligibility(intent, customer)` → `{eligible: bool, reasons: [str]}`:

| Intent | Eligible when | Reasons shown |
|---|---|---|
| `enable_intl_transactions` | card `active` AND `kyc_complete` | each passed (✓) or failed (✗) condition |
| `block_card` | card is not already `blocked` | "Card is active — block immediately" or "Card already blocked" |
| `raise_card_limit` | card `active` AND account ≥ 6 months old AND `kyc_complete` | each condition |

- Eligibility is computed **only when verification is `verified`**. Before that, the request panel shows the intent but eligibility reads "Waiting for verification".

## 5. LLM calls (`llm.py`)
Use the `openai` Python SDK with `base_url`, `temperature=0`, JSON response format.

**`extract(transcript_text) -> dict`**. The system prompt says to extract only what the **customer** said and to return:
```json
{ "name": string|null, "cnic": string|null,
  "security_answers": [string],   // every answer the customer gave to a security question, in order

  "intent": "enable_intl_transactions"|"block_card"|"raise_card_limit"|"unknown"|null }
```
The prompt must state that the transcript is mixed Urdu/English/Roman Urdu, that Urdu number words may be used, and that it must never invent values. The stored answer is **never** included in the prompt.

**`summarize(transcript_text, final_state) -> list[str]`**: 3–5 English bullets (who called, request, verification, outcome, follow-up).

## 6. API

### `GET /api/scenarios`
`[{ "id", "title" }]`

### `GET /api/scenarios/{id}`
The full scenario JSON. 404 if unknown.

### `POST /api/copilot`
Request: `{ "lines": [{ "speaker", "text" }] }`
Response (copilot state):
```json
{
  "customer": { "name", "cnic_masked", "city", "card": {...} } | null,
  "extracted": { "name", "cnic" },
  "security": { "question": str|null, "attempt": 1|2, "status": "pending"|"verified"|"failed" },
  "request": { "intent", "title" } | null,
  "eligibility": { "eligible", "reasons" } | null,
  "policy": { "policy", "next_questions", "agent_action" } | null,
  "copilot_error": str|null
}
```
- `cnic_masked` format: `•••••-•••••••-` + last digit group, e.g. `•••••-•••••••-1`. The screen also shows card last 4.
- If the LLM call fails: return the state with `copilot_error` set, HTTP 200 (the UI keeps going).
- Never return `security.answer`.

### `POST /api/calls`
Request: `{ "scenario_id", "lines", "final_state" }`
Saves `calls/<YYYYMMDD-HHMMSS>-<scenario_id>.json` with the transcript, final state and summary. Response: `{ "summary": [str], "saved_as": str }`.

## 7. Frontend behaviour (`app.js`)
- On load: fetch the scenarios into a dropdown.
- **Start call:** fetch the scenario, start the timer and waveform, and reveal lines one at a time using `pause_ms`. Customer lines appear with a short typing effect.
- After each **customer** line, POST the transcript so far to `/api/copilot`. Ignore responses that arrive out of order (use a request counter).
- Render the panels from the state; add a 1-second highlight class to any panel whose content changed.
- After the last line: stop the timer, POST `/api/calls`, and show the Summary card plus "Transcript saved ✓".
- **Reset:** clear everything and stop any running call.
- `copilot_error` → amber banner; it clears on the next good response.

## 8. Tests (`tests/test_bank.py`)
- `normalize_cnic`: dashes/spaces removed; 12 or 14 digits → invalid.
- Database seeding: a fresh temp DB gets all customers and their questions.
- `find_customer`: found and not found.
- `security_question`: attempt 1 and 2 return the first and second question; the answer is never in the result.
- `verify`: match ignoring case/punctuation, mismatch, pending, second attempt checks the second answer.
- `check_eligibility`: one passing and one failing case per intent, including the < 6 months rule.

The LLM is not unit-tested; it's checked by running all 3 scenarios end to end.

## 9. Acceptance criteria
1. One command starts the app; the dashboard loads with no console errors.
2. Each of the 3 scenarios plays start to finish and fills Customer → Security → Request → Policy in order. Customer details come from the SQLite database, and the security question shown is the one that customer set at account opening.
3. Scenario 1 and 2 show ✓ Eligible; Scenario 3 shows ✗ Not eligible with the account-age reason.
4. The stored security answer never appears in any API response or LLM prompt.
5. A call record is saved in `calls/` with a 3–5 bullet summary.
6. Changing `.env` from Groq to OpenAI needs no code change.
7. With no API key, the app still loads and shows the "Copilot unavailable" banner instead of crashing.
8. Copilot panels update within ~2 seconds of each customer line (Groq).
9. `pytest` passes.

## 10. Live mic mode (Task 9, added 2026-11-28)
The simulated call stays the primary demo and the fallback. Live mode is one more entry in the scenario dropdown: **"🎤 Live call (mic)"**.

**Config:** `STT_MODEL` in `.env` (Groq: `whisper-large-v3`; OpenAI later: `whisper-1`). It uses the same `LLM_BASE_URL` and `LLM_API_KEY`.

**Flow:** Start → the timer runs and two push-to-talk buttons appear, **🎤 Customer** and **🎤 Agent**, plus **End call**. Click a button to record one utterance and click it again to stop. The browser (MediaRecorder) POSTs the audio to `/api/transcribe`, and the returned text becomes a transcript line for that speaker. After a customer line, the same `/api/copilot` call runs as in the simulation. Lines are appended in the order they were recorded, even if transcriptions come back out of order. End call → `POST /api/calls` with `scenario_id: "live"`.
- Push-to-talk per utterance, not fixed time slices: it never cuts a word in half and it gives the speaker label for free.
- Microphone denied or missing → amber banner "Microphone not available. Use a simulated scenario." The simulation still works.

**`POST /api/transcribe`**: raw audio bytes in the body, with `Content-Type` `audio/webm`, `audio/ogg`, `audio/wav` or `audio/mp4`. Calls the transcription API with `language="ur"`. Response `{ "text": str, "error": str|null }`, HTTP 200 even on STT failure (`error: "LLM not configured"` or `"Speech-to-text unavailable"`). Empty body → 400; over 10 MB → 413; other content types → 415.

**Urdu script:** Whisper with `language="ur"` writes Urdu script. The extract prompt tells the LLM to return names, answers and the CNIC in Latin letters and digits. `verify()` returns `pending` (not `failed`) when an answer has no Latin letters or digits, so the caller is never failed on a script mismatch.

**Acceptance:** with a key, a live call spoken into the mic fills the panels as in the simulation; with the mic blocked, the banner shows and the simulated scenarios still run; `pytest` passes.
