# Customer profile + bank accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Every fake customer carries DOB, address, customer-since, a photo path and 1–2 Demo Bank accounts, returned by `/api/copilot` inside `customer`.

**Architecture:** Seed data in `data/customers.json`; SQLite gets 3 profile columns and an `accounts` table; `bank.find_customer` returns them (IBAN masked inside `bank.py`, so the full IBAN never leaves it); `copilot.build_state` copies them into `customer`.

**Tech Stack:** Python, SQLite, pytest.

**Spec:** `docs/superpowers/specs/2026-12-14-customer-profile-accounts-design.md`

## Global Constraints
- Additive only: existing `customer` fields, `account_opened` and `card` unchanged.
- Account types exactly: `Current`, `Savings`, `Asaan`, `Islamic Savings`, `Foreign Currency (USD)`, `Term Deposit`.
- `photo` = `/static/photos/<id>.jpg`; `iban_masked` = `PK** DEMO **** **** **** <last4>`.
- Stored security answers never leave `bank.py`.

## Review Focus
- Existing `data/bank.db` has the old schema → `init_db` skips it; delete it so it reseeds (gitignored, derived data).
- C003's first account `opened` must equal `account_opened` (2026-11-15) so "not eligible" still reads consistently.
- Full IBAN must not appear in `find_customer` output (test asserts it).

---

### Task 1: Seed data + storage + copilot fields

**Files:** Modify `data/customers.json`, `app/bank.py` (SCHEMA, `init_db`, `find_customer`, new `mask_iban`), `app/copilot.py:28-29`. Test: `tests/test_bank.py`, `tests/test_copilot.py`.

**Produces:** `find_customer(...)` adds keys `dob, address, customer_since, photo, accounts: [{type, iban_masked, currency, balance, status, opened, branch}]`; `mask_iban(iban: str) -> str`.

- [ ] Step 1: failing tests: `test_seed_accounts` (every customer 1–2 accounts, types within the 6), `test_find_customer_profile` (C001 photo/dob/address/accounts, `iban_masked` format, full IBAN absent), `test_mask_iban`, and `test_found_shows_first_question` extended to assert `customer["accounts"]` and `customer["photo"]`.
- [ ] Step 2: run, expect FAIL.
- [ ] Step 3: add data to `customers.json`; add columns `dob, address, customer_since` and table `accounts(customer_id, position, type, iban, currency, balance, status, opened, branch)`; read them in `find_customer`; copy into `customer` in `copilot.py`.
- [ ] Step 4: full `pytest` green; delete `data/bank.db`; start server and check `/api/copilot` with scenario 1.
- [ ] Step 5: commit `feat: customer profile and bank accounts in demo database`; HANDOFF entry with the final API shape.
