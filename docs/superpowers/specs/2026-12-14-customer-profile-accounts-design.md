# Customer profile + bank accounts (design)

Approved by the founder 2026-12-14. Small change.

## Why
The demo (bank contact, Idea Bank reviewers) must look like a real bank agent's screen. Today the copilot shows only name, masked CNIC, card and security question. The founder wants the agent to see the full customer: CNIC, photo, security question, and their bank accounts. v0 pop-ups work but look rough.

## Goals
- Every one of the 20 fake customers has 1–2 Demo Bank accounts drawn from 6 types: **Current, Savings, Asaan, Islamic Savings, Foreign Currency (USD), Term Deposit**.
- Customer record also gets `photo`, `dob`, `address`, `customer_since`.
- `/api/copilot` returns these inside `customer` once found.
- Pop-ups restyled (solid, smooth); minimize/maximize removed, drag + close kept. New "Customer profile" pop-up with photo and accounts.

## Non-goals
- RAG / new intents (next feature). New scenarios (keep the 3).
- Any UI control that acts on an account (AI never decides).

## Constraints
- Additive API change only: no existing field removed or renamed. `account_opened` and `card` stay as is, so eligibility and the 3 scenarios behave identically (C003 still "account too new").
- Stored security answers never leave the server.
- All data fake, Demo Bank branding only. Photos are AI-generated fake people, never real faces.

## Approaches
1. **Extend `customers.json` + SQLite seed, additive fields in `customer`** (picked): smallest change, keeps the contract.
2. Separate `/api/customers/{id}` endpoint the UI calls after `found`: extra round trip and a second stale-response path for the UI; no gain.
3. Real accounts table with transactions: more realistic, but far beyond what the demo needs.

## API (additions to `POST /api/copilot` → `customer`)
```
customer: { ...existing fields,
  photo: "/static/photos/C001.jpg",   # UI shows initials if the file is missing
  dob: "1990-05-02", address: "…", customer_since: "2019-03-14",
  accounts: [{ type, iban_masked, currency, balance, status, opened, branch }] }
```
`iban_masked` like `PK** DEMO **** **** **** 4821`. `balance` is a number; `currency` is `PKR` or `USD`.

## Split
- **Claude:** data, seed, `copilot.py` fields, tests, HANDOFF.
- **Codex:** pop-up restyle, remove minimize/maximize, Customer profile pop-up (can start on sample data), §6 deferred frontend bugs.
- **Founder:** generate fake portraits into `static/photos/C001.jpg` … `C020.jpg`.

## Left to the builder
Exact names, branches, balances, addresses (plausible Karachi/Lahore/Islamabad values); which customers get two accounts.
