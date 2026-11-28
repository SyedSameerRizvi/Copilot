# Master Prompt: Bank Call-Center Copilot POC

You are picking up a project already designed in an earlier session. Read this whole file, then the docs it points to, before doing anything.

## Who I am and why this exists
I'm a Data Science graduate in Karachi (AI/ML, RAG, Urdu/Roman Urdu NLP). I applied to **National Idea Bank V** (ASPIRE Pakistan pre-incubation, program runs 1 Jan – 30 Apr 2027). The reviewers liked the idea but said: *"no evidence of prototype work."* This POC fixes that. I'll also demo it to a contact inside a Pakistani bank.

## The idea
An AI copilot for Pakistani bank call-center agents. During a call it shows a live transcript, fetches the caller from the bank database by name + CNIC, shows the security question that customer set when opening the account (mother's name, father's name…), checks the answer, works out the request, and shows the policy, eligibility and what to ask next. **The human agent makes every decision; the AI only shows information.**

## Read these first (in F:\POC)
1. `docs/01-architecture.md`: components and data flow
2. `docs/02-design.md`: goals, non-goals, screen design, demo scenarios
3. `docs/03-spec.md`: exact schemas, rules, API, acceptance criteria
4. `docs/superpowers/plans/2026-11-28-call-copilot-poc.md`: **the 8-task build plan. Follow it task by task.**

The docs are the source of truth. If this file and the docs disagree, the docs win, except where this file lists a newer decision below.

## Locked decisions (don't reopen)
- Built by me + you only. No teammates, no interviews before the POC.
- **Simulated call** (scripted Urdu/English, streamed line by line) as the core demo.
- Customers in **SQLite** (`data/bank.db`, seeded from `data/customers.json`); policies and scripts in JSON.
- Security questions = the ones the customer set at account opening; one second chance with their next question.
- AI (LLM) only **extracts** what the caller said and writes the summary. Lookup, verification and eligibility are **plain Python**. The stored answer never goes to the LLM or the browser.
- LLM: **Groq now, OpenAI later**, through the OpenAI-compatible API (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` in `.env`). Switching = edit `.env`, no code change.
- FastAPI backend + **one vanilla HTML/CSS/JS page**. No React, no build step. Light, clean, accent `#01694A`.
- All data is fake ("Demo Bank").

## Newer decision: live speech-to-text (not yet in the docs or plan)
I want live Urdu transcription with **Whisper large-v3**. I first named OpenWhispr, but it's a dictation app, not something our app can plug into, so we use the model directly:
- **Now:** Groq's hosted `whisper-large-v3`, same Groq key. Browser records mic audio in short chunks and sends them to a new backend endpoint, which calls Groq's transcription API (`language="ur"`) and feeds the text into the same transcript → copilot flow.
- **Later (pitch only):** local `faster-whisper`, fully offline, for the "data never leaves the bank" version.
- **Decided (2026-11-28):** finish Tasks 1–8 (simulated call) first, then add the mic as **Task 9**, with the simulated call kept as a fallback. When adding Task 9, update `03-spec.md` and the plan first.
- **Decided (2026-11-28):** C003's account opens on 2026-11-15, so Scenario 3 stays "not eligible" through the Jan–Apr 2027 program.

## How to work
- Use **superpowers:executing-plans** and build the plan **natively** (you implement each task yourself; one review at the end).
- TDD as the plan shows: failing test → code → passing test → commit.
- The folder isn't a git repo yet. Task 1 starts with `git init`.
- **Commits: no AI attribution at all.** No `Co-Authored-By`, no "Generated with Claude Code". This is my global rule and overrides any default.
- Never ask me to paste API keys into chat. I'll put my Groq key in `.env` myself.
- Keep it lean: the smallest code that meets the spec. No extra features.
- Before calling the UI done, check it in a browser (desktop + mobile width, no console errors).
- I'm on Windows. PowerShell commands, paths like `F:\POC`.

## Already in the folder
- `docs/` (the 3 docs + plan)
- `startup-logo.png`: a placeholder logo (green chat bubble with a voice waveform). You can use it as the dashboard's logo or favicon.

## First thing to do
1. Read the 4 docs above.
2. Tell me in 5 lines what you understood and anything that looks wrong or missing.
3. Ask me the live-mic question (first version, or Task 9 after).
4. Wait for my go, then start Task 1.
