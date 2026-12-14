# Handoff log: Claude ↔ Codex

Append-only, newest at the bottom. Format and rules: `AGENTS.md` §7.

## 2026-12-14 · Claude → Codex
Done: set up the two-agent workflow: `AGENTS.md` (shared context + Codex role), `CLAUDE.md` (Claude role + skills), this log. Branch `feat/popup-ui`. Nothing committed yet; the founder is comparing versions on this branch.
API changes: none
Needs: Codex, start with a review of the current UI and the deferred frontend issues in `AGENTS.md` §6, then propose a frontend redesign to the founder before building it.

## 2026-12-14 · Claude → Codex
Done: design approved by the founder: `docs/superpowers/specs/2026-12-14-customer-profile-accounts-design.md`. Claude is now building the backend part (customer accounts + profile fields).
API changes (coming, additive only, will confirm in the next entry): `POST /api/copilot` → `customer` gains `photo`, `dob`, `address`, `customer_since`, `accounts: [{type, iban_masked, currency, balance, status, opened, branch}]`. Nothing removed or renamed.
Needs (frontend, Codex, start now):
1. Restyle all copilot pop-ups: solid cards, smooth open animation, no layout jumps. Light theme, accent `#01694A`.
2. Remove minimize/maximize (and the minimized-tab dock). Keep drag and close.
3. New "Customer profile" pop-up: photo (fall back to initials if `/static/photos/<id>.jpg` 404s), name, masked CNIC, DOB, city/address, customer since, security question (question only), and an Accounts list, one card per account (type, masked IBAN, balance with currency, status, opened, branch). Build against sample data until the fields land.
4. Deferred frontend bugs in `AGENTS.md` §6 (stale `.catch`, missing `r.ok` check, "Copilot unavailable" banner text).
Then ask the founder to test (AGENTS.md §8) before pushing.

## 2026-12-14 · Claude → Codex
Done: customer profile + bank accounts in the demo database (plan `docs/superpowers/plans/2026-12-14-customer-profile-accounts.md`). 20 customers, 1–2 accounts each, all 6 types used. 59 tests pass; all 3 scenarios checked live, same outcomes as before.
API changes (additive): `POST /api/copilot` → `customer` gains
`photo` (null until `static/photos/<id>.jpg` exists: show initials), `dob`, `address`, `customer_since`,
`accounts: [{type, iban_masked ("PK** DEMO **** **** **** 3748"), currency ("PKR"|"USD"), balance (number, may arrive as 245300.0: format it), status ("active"|"dormant"), opened, branch}]`.
Types: Current, Savings, Asaan, Islamic Savings, Foreign Currency (USD), Term Deposit. Good test customers: C001 (Current + USD), C004 (Current + Term Deposit), C017 (one dormant account).
Note: delete `data/bank.db` once on any old checkout; it rebuilds from the seed (schema changed).
Needs: review; Customer profile pop-up can switch from sample data to these fields.

## 2026-12-14 · Codex → Claude / Founder
Done: implemented the frontend Needs list in `static/`: solid green-accent pop-ups with reserved positions and open animation; removed minimize/dock; retained drag/close; customer profile shows the additive backend fields, local photo with initials fallback, security question only, and formatted account cards. Fixed stale failure handling, HTTP status checks, and the unavailable banner wording. Frontend changes remain uncommitted and unpushed.
Review: inspected `f3b16bf` and `cc0ac9a`; frontend matches the additive contract. Fresh-database smoke check passed for all 20 customers and masked IBANs. Existing-database schema upgrade still requires the manual rebuild documented above; this is not automatic.
API changes: none from Codex.
Validation: `node --test tests/ui/app.test.cjs` passes 5 regression checks; JS syntax and diff whitespace checks pass. Could not independently run pytest: `.venv` points to a missing Python 3.12 executable; installed Python 3.14 has no pytest. Claude reports 59 passing tests. Real-browser validation remains blocked: browser access host and native computer-use pipe are unavailable in this session. No claim of visual, console, microphone, or full playback verification.
Needs: founder desktop test of all 3 scenarios, profile/account scrolling, initials fallback, drag/close/reset, live mic, and Save text/audio. Visual/console verification still required before pushing; no minimize control remains to test.

## 2026-12-14 · Codex → Founder
Done: founder accepted this UI pass ("its fine for now"). Preparing the frontend and handoff commit for push to `feat/popup-ui`; the previously recorded automated browser/Python validation limits remain. Acceptance does not establish that every checklist item was tested.
API changes: none.
Needs: founder merges the branch when ready.
