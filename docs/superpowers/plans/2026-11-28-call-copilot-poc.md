# Bank Call-Center Copilot POC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A laptop demo where a simulated Urdu/English bank call plays as a live transcript and an AI copilot fetches the caller from a SQLite database, shows the security question they set at account opening, verifies the answer, and shows the request, eligibility and policy on a light dashboard.

**Architecture:** FastAPI serves one vanilla HTML/JS page and a JSON API. The LLM (Groq now, OpenAI later, through the OpenAI-compatible API) only extracts what the caller said; database lookup, security verification and eligibility are plain Python. State is rebuilt from the full transcript on every customer line.

**Tech Stack:** Python 3.11+, FastAPI, uvicorn, `openai` SDK, python-dotenv, `sqlite3` (stdlib), pytest, httpx (for FastAPI TestClient); vanilla HTML/CSS/JS.

**Spec:** `docs/03-spec.md` (with `docs/01-architecture.md`, `docs/02-design.md`)

## Global Constraints
- All data is fake ("Demo Bank"). No real customer or bank data anywhere.
- The stored security answer never appears in any API response or LLM prompt.
- The AI never decides: verification and eligibility are code only. No UI control acts on an account.
- LLM calls: `temperature=0`, JSON response format, config only from `.env` keys `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`. Switching Groq → OpenAI needs no code change.
- No React, no frontend build step. One page: `static/index.html`, `static/app.js`, `static/style.css`.
- Accent colour `#01694A`, light theme, desktop-first, single column under 900px.
- CNIC on screen: `•••••-•••••••-<last digit>`.
- Commit messages carry **no** AI attribution (no `Co-Authored-By`, no "Generated with" lines). This is the user's rule.
- Run with `uvicorn app.main:app --reload`, open `http://localhost:8000`.

## Review Focus
1. **The LLM returns junk** (invalid JSON, an unknown intent, a missing key): treat each bad field as null and keep going, never a 500. → tests in Tasks 3 and 4.
2. **CNIC said with spaces, without dashes, or wrongly (12 digits)**: normalize; invalid or not in the DB → Customer panel says "Customer not found", and nothing else fills in. → tests in Tasks 1 and 4.
3. **Stored answer leaks** via the API state or the extract prompt. → tests in Tasks 3 and 4.
4. **Copilot responses arrive out of order**, so an older response overwrites newer panels. → request counter in Task 7, checked in Task 8.
5. **Reset mid-call**: timers stop and late responses are ignored, with no ghost lines. → Task 7, checked in Task 8.

---

### Task 1: Project scaffold + bank database

**Files:**
- Create: `requirements.txt`, `.gitignore`, `.env.example`, `app/__init__.py`, `app/bank.py`, `data/customers.json`, `tests/conftest.py`, `tests/test_bank.py`

**Interfaces:**
- Produces (in `app/bank.py`):
  - `normalize_cnic(s: str | None) -> str | None`: 13 digits or `None`
  - `init_db(db_path: Path, seed_path: Path) -> None`: creates and seeds if the file is missing
  - `find_customer(cnic: str | None, db_path: Path = DB_PATH) -> dict | None`: dict keys: `id, name, cnic, city, phone, account_opened, kyc_complete (bool), card: {last4, type, status, intl_enabled (bool), daily_limit_pkr}`. **No answers in it.**
  - `security_question(customer_id: str, attempt: int, db_path=DB_PATH) -> str | None`
  - `verify(customer_id: str, answer: str | None, attempt: int, db_path=DB_PATH) -> str`: `"verified" | "failed" | "pending"`
  - `mask_cnic(cnic: str) -> str`
  - Constants `DATA_DIR`, `DB_PATH = DATA_DIR / "bank.db"`, `SEED_PATH = DATA_DIR / "customers.json"`
  - Test fixture `db` in `tests/conftest.py`: `init_db(tmp_path / "t.db", SEED_PATH)` and returns that path

- [ ] **Step 1: Scaffold.** `git init`. `requirements.txt`: `fastapi`, `uvicorn[standard]`, `openai`, `python-dotenv`, `pytest`, `httpx`. `.gitignore`: `.env`, `data/bank.db`, `calls/`, `__pycache__/`, `.venv/`. `.env.example` lists the three keys with the Groq base URL `https://api.groq.com/openai/v1` and a comment pointing to the Groq console for the current model name.

- [ ] **Step 2: Write `data/customers.json`** with 20 customers in the spec §3 schema. These three are fixed because the scenario scripts use them:

| id | name | cnic | city | opened | kyc | card | security_questions (in order) |
|---|---|---|---|---|---|---|---|
| C001 | Ali Raza | 42101-1234567-1 | Karachi | 2019-03-14 | true | ••4821 Gold, active, intl false, limit 100000 | mother "Shabana Raza"; father "Rashid Raza"; birthplace "Hyderabad" |
| C002 | Ayesha Khan | 35202-7654321-2 | Lahore | 2021-07-02 | true | ••1937 Classic, active, intl false, limit 50000 | father "Imran Khan"; mother "Nadia Khan" |
| C003 | Bilal Ahmed | 61101-2468135-3 | Islamabad | 2026-11-15 | true | ••5502 Classic, active, intl false, limit 50000 | mother "Farzana Ahmed"; first school "City School" |

The other 17 are varied: at least 2 with `blocked` cards, 2 with `kyc_complete: false`, 1 `expired`. Questions are written in Roman Urdu: mother → `"Aapki walida (mother) ka naam kya hai?"`, father → `"Aapke walid (father) ka naam kya hai?"`.

- [ ] **Step 3: Write failing tests** in `tests/test_bank.py`:

```python
def test_normalize_cnic():
    assert normalize_cnic("42101-1234567-1") == "4210112345671"
    assert normalize_cnic("42101 1234567 1") == "4210112345671"
    assert normalize_cnic("421011234567") is None      # 12 digits
    assert normalize_cnic("42101123456712") is None    # 14 digits
    assert normalize_cnic(None) is None

def test_seed_loads_all(db):  # 20 customers; C001 has 3 questions
def test_find_customer_found(db):
    c = find_customer("4210112345671", db)
    assert c["name"] == "Ali Raza" and c["card"]["last4"] == "4821"
    assert "Shabana" not in json.dumps(c)
def test_find_customer_missing(db):
    assert find_customer("0000000000000", db) is None
    assert find_customer("bad", db) is None
def test_security_question_by_attempt(db):
    assert "walida" in security_question("C001", 1, db)
    assert "(father)" in security_question("C001", 2, db)
def test_verify(db):
    assert verify("C001", "shabana raza.", 1, db) == "verified"
    assert verify("C001", "Shabana  Raza", 1, db) == "verified"
    assert verify("C001", "Rashid Raza", 1, db) == "failed"
    assert verify("C001", "Rashid Raza", 2, db) == "verified"
    assert verify("C001", None, 1, db) == "pending"
def test_mask_cnic():
    assert mask_cnic("42101-1234567-1") == "•••••-•••••••-1"
```

- [ ] **Step 4: Run** `pytest tests/test_bank.py -v`. Expected: FAIL (import error).
- [ ] **Step 5: Implement `app/bank.py`.** Use the two tables from spec §3 (`customers`, `security_questions(customer_id, position, question, answer)`). Answer comparison: lowercase, strip everything except letters and digits, compare. Open a fresh connection per call.
- [ ] **Step 6: Run** `pytest tests/test_bank.py -v`. Expected: all PASS.
- [ ] **Step 7: Commit** `feat: fake Demo Bank SQLite database with security questions`

---

### Task 2: Eligibility rules + policies

**Files:**
- Create: `data/policies.json`
- Modify: `app/bank.py`
- Test: `tests/test_bank.py`

**Interfaces:**
- Consumes: customer dict from `find_customer`.
- Produces:
  - `INTENTS = ("enable_intl_transactions", "block_card", "raise_card_limit")`
  - `check_eligibility(intent: str, customer: dict, today: date | None = None) -> {"eligible": bool, "reasons": list[str]}`. Reasons are prefixed `"✓ "` or `"✗ "`.
  - `get_policy(intent: str) -> dict | None`: keys `title, policy, next_questions, agent_action`

- [ ] **Step 1: Write `data/policies.json`** for the 3 intents in spec §3 format. Next questions are in Roman Urdu, and `agent_action` names a screen in the bank's system (e.g. `"Enable in Card Management → International usage."`).
- [ ] **Step 2: Write failing tests:**

```python
TODAY = date(2026, 12, 15)
def test_intl_eligible(db):   # C001 → eligible; reasons include "✓ Card is active", "✓ KYC complete"
def test_intl_blocked_card(db): # a blocked seed customer → not eligible, "✗ Card is blocked"
def test_block_card_active(db):   # C002 → eligible
def test_block_card_already_blocked(db):  # → not eligible, "✗ Card already blocked"
def test_limit_new_account(db):
    r = check_eligibility("raise_card_limit", find_customer("6110124681353", db), TODAY)
    assert r["eligible"] is False
    assert any("6 months" in x for x in r["reasons"])
def test_limit_old_account(db):  # C001 → eligible
def test_get_policy():
    assert get_policy("block_card")["agent_action"]
    assert get_policy("unknown") is None
```
- [ ] **Step 3: Run.** Expected: FAIL.
- [ ] **Step 4: Implement** the rules from the spec §4 table. "≥ 6 months" means `account_opened + 183 days <= today`.
- [ ] **Step 5: Run** `pytest -v`. Expected: all PASS.
- [ ] **Step 6: Commit** `feat: eligibility rules and policies`

---

### Task 3: LLM client

**Files:**
- Create: `app/llm.py`
- Test: `tests/test_llm.py`

**Interfaces:**
- Produces:
  - `class LLMNotConfigured(Exception)`
  - `build_extract_messages(lines: list[dict]) -> list[dict]`: chat messages (system + user)
  - `parse_extraction(raw: str) -> dict`: always returns `{"name": str|None, "cnic": str|None, "security_answers": list[str], "intent": str|None}`
  - `extract(lines: list[dict]) -> dict`: raises `LLMNotConfigured` when `LLM_API_KEY` is empty
  - `summarize(lines: list[dict], state: dict) -> list[str]`: 3–5 bullets

- [ ] **Step 1: Write failing tests** (no network):

```python
LINES = [{"speaker": "agent", "text": "Aapki walida ka naam?"},
         {"speaker": "customer", "text": "Shabana Raza"}]
def test_prompt_contains_only_transcript_and_instructions():
    text = json.dumps(build_extract_messages(LINES))
    for a in ["Rashid Raza", "Hyderabad", "Imran Khan", "Farzana Ahmed"]:  # stored answers never said here
        assert a not in text
def test_prompt_mentions_code_mixing():
    assert "Roman Urdu" in build_extract_messages(LINES)[0]["content"]
def test_parse_good():
    r = parse_extraction('{"name":"Ali","cnic":"42101-1234567-1","security_answers":["x"],"intent":"block_card"}')
    assert r["intent"] == "block_card" and r["security_answers"] == ["x"]
def test_parse_junk():
    assert parse_extraction("not json") == {"name": None, "cnic": None, "security_answers": [], "intent": None}
def test_parse_bad_fields():
    r = parse_extraction('{"intent":"buy_car","security_answers":"oops"}')
    assert r["intent"] is None and r["security_answers"] == []
def test_not_configured(monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "")
    with pytest.raises(LLMNotConfigured): extract(LINES)
```
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use `load_dotenv()`, and create the `OpenAI(base_url=..., api_key=...)` client inside each call. Use `response_format={"type": "json_object"}`, `temperature=0`. The system prompt follows spec §5: extract only the **customer's** words, the transcript is mixed Urdu/English/Roman Urdu, numbers may be spoken in Urdu, never invent values, return `security_answers` in the order given, and `intent` is one of `INTENTS` or `"unknown"` (parse maps `"unknown"` to `None`). The transcript is formatted `Agent: ...` / `Customer: ...`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: LLM extraction and summary client`

---

### Task 4: Copilot state builder

**Files:**
- Create: `app/copilot.py`
- Test: `tests/test_copilot.py`

**Interfaces:**
- Consumes: Task 1 and 2 functions; `llm.extract` and `llm.LLMNotConfigured` from Task 3.
- Produces: `build_state(lines: list[dict], extract_fn=None, db_path=DB_PATH, today=None) -> dict` (`extract_fn=None` means `llm.extract`, looked up at call time so tests can monkeypatch it). Returns the spec §6 copilot state exactly, plus `customer_status: "listening" | "found" | "not_found"`.

Algorithm (not determined by the signature):
```
ex = extract_fn(lines)   # LLMNotConfigured → copilot_error "LLM not configured"; any other Exception → "Copilot unavailable"
customer = find_customer(ex.cnic) if ex.cnic else None
status: "listening" if no cnic, "not_found" if cnic but no customer, else "found"
if customer:
    a = ex.security_answers
    s1 = verify(id, a[0] if a else None, 1)
    if s1 == "failed":
        attempt, sec = 2, verify(id, a[1] if len(a) > 1 else None, 2)
    else:
        attempt, sec = 1, s1
    question = security_question(id, attempt)
request = {intent, title} if customer and intent in INTENTS
eligibility, policy = only if sec == "verified" and request
```
On error, return the empty state with `copilot_error` set. Never raise.

- [ ] **Step 1: Write failing tests** with a fake `extract_fn` returning fixed dicts:

```python
def fake(**kw): return lambda lines: {"name": None, "cnic": None, "security_answers": [], "intent": None, **kw}
C1 = "42101-1234567-1"
def test_listening(db): assert build_state([], fake(), db)["customer_status"] == "listening"
def test_found_shows_first_question(db):
    s = build_state([], fake(cnic=C1), db)
    assert s["customer"]["cnic_masked"] == "•••••-•••••••-1"
    assert "walida" in s["security"]["question"] and s["security"]["status"] == "pending"
def test_not_found(db):
    s = build_state([], fake(cnic="11111-1111111-1", intent="block_card"), db)
    assert s["customer_status"] == "not_found" and s["request"] is None
def test_second_chance(db):
    s = build_state([], fake(cnic=C1, security_answers=["wrong"]), db)
    assert s["security"]["attempt"] == 2 and s["security"]["status"] == "pending"
    s = build_state([], fake(cnic=C1, security_answers=["wrong", "Rashid Raza"]), db)
    assert s["security"]["status"] == "verified"
def test_two_fails(db):  # ["x","y"] + intent → status "failed", eligibility None, policy None
def test_eligibility_waits_for_verification(db):
    s = build_state([], fake(cnic=C1, intent="enable_intl_transactions"), db)
    assert s["request"] and s["eligibility"] is None
def test_full_happy_path(db):  # verified + intent → eligibility.eligible True, policy.agent_action set
def test_no_answer_leak(db):
    s = json.dumps(build_state([], fake(cnic=C1, security_answers=["Shabana Raza"]), db))
    assert "Rashid" not in s and "Hyderabad" not in s
def test_llm_error(db):
    def boom(lines): raise RuntimeError("x")
    assert build_state([], boom, db)["copilot_error"] == "Copilot unavailable"
```
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement `build_state`.**
- [ ] **Step 4: Run** `pytest -v`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat: copilot state builder with second-chance verification`

---

### Task 5: Scenario scripts

**Files:**
- Create: `data/scenarios/intl_transactions.json`, `data/scenarios/lost_card.json`, `data/scenarios/card_limit.json`
- Test: `tests/test_scenarios.py`

**Interfaces:**
- Produces: the scenario files in spec §3 format, plus a top-level `"customer_id"` field (used only by the test).

- [ ] **Step 1: Write failing tests:** for each scenario file: 10–16 lines; `customer_id` exists in the DB; the customer states their CNIC in some line; some agent line contains that customer's question 1 **word for word** (for `lost_card`, also question 2); every `pause_ms` is between 800 and 4000.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Write the scripts** in natural Roman Urdu/English. `intl_transactions` uses C001 and answers correctly. `lost_card` uses C002, who is stressed, gets the father's-name answer wrong, then gets the mother's name right. `card_limit` uses C003 (new account, so not eligible). Each script ends with the agent confirming the next step.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: three demo call scripts`

---

### Task 6: API

**Files:**
- Create: `app/main.py`
- Test: `tests/test_api.py`

**Interfaces:**
- Consumes: `bank.init_db`, `copilot.build_state`, `llm.summarize`.
- Produces: the routes in spec §6. `/` serves `static/index.html`, and `/static` is mounted. Module-level `CALLS_DIR` (monkeypatchable).

- [ ] **Step 1: Write failing tests** with `TestClient`, monkeypatching `app.llm.extract` and `app.main.summarize`:
  - `GET /api/scenarios` → 3 items with `id` and `title`, and no `lines`.
  - `GET /api/scenarios/nope` → 404.
  - `POST /api/copilot` with the fake extract → 200 and has key `security`.
  - `POST /api/copilot` with the extract raising `LLMNotConfigured` → 200, `copilot_error == "LLM not configured"`.
  - `POST /api/copilot` with `speaker: "robot"` → 422.
  - `POST /api/calls` → writes one file into tmp `CALLS_DIR` and returns `summary` (list) and `saved_as`.
  - If summarize raises, `/api/calls` still saves and returns `summary: ["Summary unavailable"]`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Call `init_db(DB_PATH, SEED_PATH)` on startup. Use Pydantic models for bodies (`lines: list[{speaker: Literal["agent","customer"], text: str}]`). File name: `calls/<YYYYMMDD-HHMMSS>-<scenario_id>.json`. Validate `scenario_id` against the known ids before using it in a file name.
- [ ] **Step 4: Run** `pytest -v`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat: FastAPI routes`

---

### Task 7: Dashboard

**Files:**
- Create: `static/index.html`, `static/style.css`, `static/app.js`

**Interfaces:**
- Consumes: the API from Task 6.

- [ ] **Step 1: `index.html` + `style.css`.** Build the layout from the `02-design.md` sketch: a header (logo mark, "Copilot · Demo Bank", scenario select, Start, Reset, LIVE timer, waveform); a left transcript column; a right column with 4 numbered cards (Customer, Security check, Request, Policy & next steps) and a hidden Summary card. Unfilled cards show "Listening…". Add an amber banner for `copilot_error`, and a `.flash` class (1-second green glow). Follow the global style constraints.
- [ ] **Step 2: `app.js`.** Implement the spec §7 behaviour. Required details:
  - `callId` increments on Start and on Reset. Every timer callback and fetch response checks its `callId` and drops anything stale (Review Focus 5).
  - `reqSeq`: each `/api/copilot` request carries a sequence number, and a response renders only if it's newer than the last rendered one (Review Focus 4).
  - The copilot is called after each **customer** line only.
  - Customer card: `not_found` → "Customer not found. Check CNIC". Security: `failed` → red "Verification failed. Do not proceed."
  - Render transcript and AI fields with `textContent`, never `innerHTML`.
- [ ] **Step 3: Verify manually** with `uvicorn app.main:app --reload` and an empty `LLM_API_KEY`: the page loads, the scenarios list fills, Start plays the transcript with the timer running, the amber "LLM not configured" banner shows, Reset clears everything.
- [ ] **Step 4: Commit** `feat: agent dashboard and call simulator`

---

### Task 8: End-to-end with Groq + README

**Files:**
- Create: `README.md`

- [ ] **Step 1: README**: what it is (2 lines), the 3-command setup from spec §1, how to switch to OpenAI (edit `.env` only), and how to reset the data (delete `data/bank.db`).
- [ ] **Step 2: Real run.** With the user's Groq key in `.env` (the user pastes it themselves), play all 3 scenarios. Check spec §9 criteria 2, 3, 5 and 8: panels fill in order; scenarios 1 and 2 are eligible, scenario 3 is not eligible with the 6-months reason; scenario 2 shows the second question; a file appears in `calls/`; panels update within ~2s.
- [ ] **Step 3: Browser check (playwright-skill):** desktop and 375px screenshots, no console errors, Reset pressed mid-call leaves no late lines (RF5), a fast scenario never shows older panel data after newer (RF4).
- [ ] **Step 4: Fix any prompt or script wording** that made extraction miss (most likely CNIC digits or the security answer), re-run, then `pytest -v` all PASS.
- [ ] **Step 5: Commit** `docs: README and demo verification`

---

### Task 9: Live mic mode (Groq whisper-large-v3)

**Spec:** `docs/03-spec.md` §10.

**Files:**
- Modify: `app/llm.py` (`transcribe`, extract prompt: Latin letters), `app/bank.py` (`verify` non-Latin → pending), `app/main.py` (`/api/transcribe`, `"live"` call id), `static/*` (live mode), `.env.example` (`STT_MODEL`)
- Test: `tests/test_llm.py`, `tests/test_bank.py`, `tests/test_api.py`

**Interfaces:**
- `llm.transcribe(audio: bytes, filename: str) -> str`: raises `LLMNotConfigured` with no key
- `POST /api/transcribe` per spec §10

- [ ] **Step 1: Failing tests.** `transcribe` without a key raises `LLMNotConfigured`. The extract prompt says "Latin". `verify("C001", "شبانہ رضا", 1)` returns `"pending"`. `/api/transcribe`: text returned (fake `transcribe`); empty → 400; `text/plain` → 415; > 10 MB → 413; no key → 200 with `error`. `/api/calls` accepts `scenario_id: "live"`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the backend per spec §10.
- [ ] **Step 4: Run** `pytest -v`. Expected: all PASS.
- [ ] **Step 5: Frontend live mode.** Push-to-talk Customer and Agent buttons, End call, an ordered append chain, the mic-denied banner, and `dir="auto"` on transcript text for Urdu script.
- [ ] **Step 6: Browser check** with Chromium's fake mic (`--use-fake-device-for-media-stream`) and a mocked `/api/transcribe`: lines appear in recorded order, the copilot runs after customer lines, End call saves. Then a real Groq call to `/api/transcribe` with a generated speech WAV.
- [ ] **Step 7: Commit** `feat: live mic mode with Groq Whisper`
