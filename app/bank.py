import json
from datetime import date, timedelta
import re
import sqlite3
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
DB_PATH = DATA_DIR / "bank.db"
SEED_PATH = DATA_DIR / "customers.json"
PHOTOS_DIR = DATA_DIR.parent / "static" / "photos"

SCHEMA = """
CREATE TABLE customers (
  id TEXT PRIMARY KEY, name TEXT, cnic_digits TEXT UNIQUE, city TEXT, phone TEXT,
  account_opened TEXT, kyc_complete INTEGER, card_last4 TEXT, card_type TEXT,
  card_status TEXT, intl_enabled INTEGER, daily_limit_pkr INTEGER,
  dob TEXT, address TEXT, customer_since TEXT);
CREATE TABLE accounts (
  customer_id TEXT, position INTEGER, type TEXT, iban TEXT, currency TEXT, balance REAL,
  status TEXT, opened TEXT, branch TEXT, PRIMARY KEY (customer_id, position));
CREATE TABLE security_questions (
  customer_id TEXT, position INTEGER, question TEXT, answer TEXT,
  PRIMARY KEY (customer_id, position));
"""


def normalize_cnic(s):
    digits = re.sub(r"\D", "", s or "")
    return digits if len(digits) == 13 else None


def mask_cnic(cnic):
    return "•••••-•••••••-" + normalize_cnic(cnic)[-1]


def init_db(db_path=DB_PATH, seed_path=SEED_PATH):
    if Path(db_path).exists():
        return
    customers = json.loads(Path(seed_path).read_text(encoding="utf-8"))
    con = sqlite3.connect(db_path)
    try:
        with con:
            con.executescript(SCHEMA)
            for c in customers:
                card = c["card"]
                con.execute(
                    "INSERT INTO customers VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (c["id"], c["name"], normalize_cnic(c["cnic"]), c["city"], c["phone"],
                     c["account_opened"], c["kyc_complete"], card["last4"], card["type"],
                     card["status"], card["intl_enabled"], card["daily_limit_pkr"],
                     c["dob"], c["address"], c["customer_since"]))
                con.executemany(
                    "INSERT INTO accounts VALUES (?,?,?,?,?,?,?,?,?)",
                    [(c["id"], i, a["type"], a["iban"], a["currency"], a["balance"], a["status"],
                      a["opened"], a["branch"]) for i, a in enumerate(c["accounts"], 1)])
                con.executemany(
                    "INSERT INTO security_questions VALUES (?,?,?,?)",
                    [(c["id"], i, q["question"], q["answer"])
                     for i, q in enumerate(c["security_questions"], 1)])
    finally:
        con.close()


def mask_iban(iban):
    return "PK** DEMO **** **** **** " + iban[-4:]


def _query_all(db_path, sql, args):
    con = sqlite3.connect(db_path)
    con.row_factory = sqlite3.Row
    try:
        return con.execute(sql, args).fetchall()
    finally:
        con.close()


def _query(db_path, sql, args):
    rows = _query_all(db_path, sql, args)
    return rows[0] if rows else None


def find_customer(cnic, db_path=DB_PATH):
    digits = normalize_cnic(cnic)
    if not digits:
        return None
    r = _query(db_path, "SELECT * FROM customers WHERE cnic_digits = ?", (digits,))
    if not r:
        return None
    d = r["cnic_digits"]
    return {
        "id": r["id"], "name": r["name"], "cnic": f"{d[:5]}-{d[5:12]}-{d[12]}",
        "city": r["city"], "phone": r["phone"], "account_opened": r["account_opened"],
        "kyc_complete": bool(r["kyc_complete"]),
        "card": {"last4": r["card_last4"], "type": r["card_type"], "status": r["card_status"],
                 "intl_enabled": bool(r["intl_enabled"]), "daily_limit_pkr": r["daily_limit_pkr"]},
        "dob": r["dob"], "address": r["address"], "customer_since": r["customer_since"],
        "photo": f"/static/photos/{r['id']}.jpg" if (PHOTOS_DIR / f"{r['id']}.jpg").exists() else None,
        "accounts": [{"type": a["type"], "iban_masked": mask_iban(a["iban"]), "currency": a["currency"],
                      "balance": a["balance"], "status": a["status"], "opened": a["opened"],
                      "branch": a["branch"]} for a in _query_all(
                          db_path, "SELECT * FROM accounts WHERE customer_id = ? ORDER BY position", (r["id"],))],
    }


def security_question(customer_id, attempt, db_path=DB_PATH):
    r = _query(db_path, "SELECT question FROM security_questions WHERE customer_id = ? AND position = ?",
               (customer_id, attempt))
    return r["question"] if r else None


def _norm_answer(s):
    return re.sub(r"[^a-z0-9]", "", s.lower())


def verify(customer_id, answer, attempt, db_path=DB_PATH):
    if not _norm_answer(answer or ""):  # nothing said yet, or no Latin letters (e.g. Urdu script)
        return "pending"
    r = _query(db_path, "SELECT answer FROM security_questions WHERE customer_id = ? AND position = ?",
               (customer_id, attempt))
    if not r:
        return "failed"
    return "verified" if _norm_answer(answer) == _norm_answer(r["answer"]) else "failed"


INTENTS = ("enable_intl_transactions", "block_card", "raise_card_limit")
POLICIES = json.loads((DATA_DIR / "policies.json").read_text(encoding="utf-8"))


def get_policy(intent):
    return POLICIES.get(intent)


def check_eligibility(intent, customer, today=None):
    today = today or date.today()
    status = customer["card"]["status"]
    if intent == "block_card":
        if status == "blocked":
            return {"eligible": False, "reasons": ["✗ Card already blocked"]}
        return {"eligible": True, "reasons": [f"✓ Card is {status} — block immediately"]}
    checks = [(status == "active", "Card is active" if status == "active" else f"Card is {status}"),
              (customer["kyc_complete"], "KYC complete" if customer["kyc_complete"] else "KYC incomplete")]
    if intent == "raise_card_limit":
        old = date.fromisoformat(customer["account_opened"]) + timedelta(days=183) <= today
        checks.append((old, "Account is 6 months old" if old else "Account is less than 6 months old"))
    return {"eligible": all(ok for ok, _ in checks),
            "reasons": [("✓ " if ok else "✗ ") + text for ok, text in checks]}
