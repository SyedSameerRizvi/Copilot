# 02 — Design: Bank Call-Center Copilot (POC)

## Intent
Show, in a 2–3 minute demo, that an AI copilot can remove the typing, searching and note-taking from a bank helpline call. It is for:
- the **National Idea Bank V** reviewers, whose feedback was "no evidence of prototype work";
- a **demo meeting** with a contact inside a Pakistani bank.

The viewer should come away thinking: *"The agent never typed anything, and the right answer was on screen before they needed it."*

## Goals
- A simulated mixed Urdu/English call plays as a live transcript.
- The copilot fills in the customer card, security check, request, policy, eligibility and next questions in real time.
- A call summary and saved transcript appear at the end.
- Clean, modern, light dashboard that looks like a real product.
- Runs on a laptop with one command.

## Non-goals
- Live microphone as the main demo (it is an optional mode, spec §10; the simulated call stays primary).
- Connecting to any real bank system.
- Logins, multiple users, deployment to the internet, a database server (SQLite file only).
- More than 3 request types.

## Anti-goals (failure even if it "works")
- The AI appears to make decisions or take actions on the account.
- Any real customer or bank data is used.
- The demo breaks live (slow, crashes, wrong customer).
- It looks like a student project: cluttered, unstyled, or heavy.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| A. Live mic + speech-to-text + copilot | Most impressive; Urdu STT is costly, fragile in noisy rooms | Later upgrade |
| **B. Scripted call streamed as transcript + real AI copilot** | Reliable, nearly free; the AI part is genuinely live | **Chosen** |
| C. Fully pre-baked animation (no AI) | Zero risk but fake; falls apart if anyone asks | Rejected |

Frontend: React was considered and rejected for the POC. A single vanilla HTML/JS page is lighter and needs no build step.

## Screen design

```
┌────────────────────────────────────────────────────────────────────────┐
│ ◆ Copilot · Demo Bank      [Scenario ▾]  [▶ Start call] [⟲ Reset]      │
│ ● LIVE 02:14  ▁▃▅▃▁ (waveform while call plays)                        │
├──────────────────────────────┬─────────────────────────────────────────┤
│ LIVE TRANSCRIPT              │ 1 CUSTOMER                 ✓ auto-filled│
│                              │   Ali Raza                              │
│ 🟢 Customer                   │   CNIC  •••••-•••••••-1  ·  Karachi     │
│ Assalam o alaikum, mujhe     │   Debit card ••4821 · Active · Gold     │
│ apne debit card pe inter-    ├─────────────────────────────────────────┤
│ national transactions        │ 2 SECURITY CHECK                        │
│ enable karwani hain.         │   Ask: "Aapki walida ka naam kya hai?"  │
│                              │   ✓ Verified                            │
│ 🔵 Agent                      │   (question the customer set when       │
│                              │    opening the account)                 │
│                              ├─────────────────────────────────────────┤
│ Ji zaroor. Apna naam aur     │ 3 REQUEST                               │
│ CNIC bata dein.              │   Enable international transactions     │
│ ▌                            │   ✓ Eligible                            │
│                              │   • Card active  • KYC complete         │
│                              ├─────────────────────────────────────────┤
│                              │ 4 POLICY & NEXT STEPS                   │
│                              │   Short policy text …                   │
│                              │   Ask next: "Kitne din ke liye?"        │
│                              │   Then: enable in Card Management.      │
└──────────────────────────────┴─────────────────────────────────────────┘
          (on call end, a Summary card slides over the right column)
```

### Behaviour
- **Panels fill in order** as the call progresses: Customer → Security → Request → Policy. Panels not yet filled show a soft "Listening…" placeholder.
- A **fresh highlight** (brief green glow) marks a panel when it changes, so the viewer's eye follows the copilot.
- **Security check:** as soon as the customer is fetched from the database, shows the security question **that customer set when opening their account** (e.g. mother's or father's name). Flips to ✓ Verified when the answer matches. On a wrong answer it shows the customer's next question (one second chance); a second miss shows "Verification failed. Do not proceed."
- **Eligibility:** ✓ Eligible or ✗ Not eligible, always with plain reasons, for example "✗ Card is blocked".
- **Agent stays in charge:** the Policy panel ends with what the agent should do ("Enable in Card Management"). There is no button that acts on the account.
- **Call end:** a Summary card (3–5 bullets: who, request, outcome, follow-up) and a "Transcript saved ✓" note.
- **Copilot failure:** if the AI call fails, a small amber banner says "Copilot unavailable, retrying"; the transcript keeps playing.

### Visual style
- Light theme, white cards on a soft grey background, one accent green (`#01694A`, matching the logo).
- System font stack, generous spacing, 12px rounded corners, subtle shadows.
- Desktop-first (laptop demo, 1280px+). Stacks into one column under 900px.

## Demo scenarios
1. **International transactions:** eligible, happy path (the founder's own story).
2. **Lost card:** caller is stressed; urgent block, eligible.
3. **Raise card limit:** **not eligible** (account too new), which shows the copilot gives honest "no" answers with reasons.

## Decided by the founder
Simulated call (no mic) · live transcript · active copilot · light, good-looking dashboard · Groq now, OpenAI later · fake data only · built by founder + Claude only · no interviews before the POC.

## Calls made by Claude (open to change)
Vanilla JS over React · rules and verification in code, not the AI · direct policy lookup instead of RAG · SQLite database for customers (no server to install) · one second-chance security question · scenario 3 deliberately ineligible · CNIC masking.

## Left to the builder
Exact wording of scripts and policies, colours beyond the accent, animation details, file layout within the structure in the spec.
