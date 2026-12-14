import json
import sqlite3

from app.bank import SEED_PATH, find_customer, mask_cnic, mask_iban, normalize_cnic, security_question, verify


def test_normalize_cnic():
    assert normalize_cnic("42101-1234567-1") == "4210112345671"
    assert normalize_cnic("42101 1234567 1") == "4210112345671"
    assert normalize_cnic("421011234567") is None  # 12 digits
    assert normalize_cnic("42101123456712") is None  # 14 digits
    assert normalize_cnic(None) is None


def test_seed_loads_all(db):
    con = sqlite3.connect(db)
    assert con.execute("select count(*) from customers").fetchone()[0] == 20
    assert con.execute("select count(*) from security_questions where customer_id='C001'").fetchone()[0] == 3
    con.close()


def test_find_customer_found(db):
    c = find_customer("4210112345671", db)
    assert c["name"] == "Ali Raza" and c["card"]["last4"] == "4821"
    assert c["kyc_complete"] is True and c["card"]["intl_enabled"] is False
    assert "Shabana" not in json.dumps(c)


ACCOUNT_TYPES = {"Current", "Savings", "Asaan", "Islamic Savings", "Foreign Currency (USD)", "Term Deposit"}


def test_seed_accounts(db):
    seed = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    for c in seed:
        accts = find_customer(c["cnic"], db)["accounts"]
        assert 1 <= len(accts) <= 2, c["id"]
        assert {a["type"] for a in accts} <= ACCOUNT_TYPES
        assert accts[0]["opened"] == c["account_opened"]  # primary account drives eligibility
    assert {a["type"] for c in seed for a in c["accounts"]} == ACCOUNT_TYPES  # every type shown somewhere


def test_find_customer_profile(db):
    c = find_customer("4210112345671", db)
    assert c["photo"] is None  # no portrait yet, so the UI shows initials instead of a 404
    assert c["dob"] and c["address"] and c["customer_since"]
    a = c["accounts"][0]
    assert set(a) == {"type", "iban_masked", "currency", "balance", "status", "opened", "branch"}
    full_iban = json.loads(SEED_PATH.read_text(encoding="utf-8"))[0]["accounts"][0]["iban"]
    assert a["iban_masked"] == mask_iban(full_iban) and full_iban not in json.dumps(c)


def test_mask_iban():
    assert mask_iban("PK36DEMO0000001234564821") == "PK** DEMO **** **** **** 4821"


def test_find_customer_missing(db):
    assert find_customer("0000000000000", db) is None
    assert find_customer("bad", db) is None
    assert find_customer(None, db) is None


def test_security_question_by_attempt(db):
    assert "walida" in security_question("C001", 1, db)
    assert "(father)" in security_question("C001", 2, db)
    assert "Shabana" not in security_question("C001", 1, db)


def test_verify(db):
    assert verify("C001", "shabana raza.", 1, db) == "verified"
    assert verify("C001", "Shabana  Raza", 1, db) == "verified"
    assert verify("C001", "Rashid Raza", 1, db) == "failed"
    assert verify("C001", "Rashid Raza", 2, db) == "verified"
    assert verify("C001", None, 1, db) == "pending"


def test_mask_cnic():
    assert mask_cnic("42101-1234567-1") == "•••••-•••••••-1"


from datetime import date

from app.bank import check_eligibility, get_policy

TODAY = date(2026, 12, 15)
ALI, AYESHA, BILAL, BLOCKED = "4210112345671", "3520276543212", "6110124681353", "3520199887765"


def test_intl_eligible(db):
    r = check_eligibility("enable_intl_transactions", find_customer(ALI, db), TODAY)
    assert r["eligible"] is True
    assert "✓ Card is active" in r["reasons"] and "✓ KYC complete" in r["reasons"]


def test_intl_blocked_card(db):
    r = check_eligibility("enable_intl_transactions", find_customer(BLOCKED, db), TODAY)
    assert r["eligible"] is False and "✗ Card is blocked" in r["reasons"]


def test_block_card_active(db):
    assert check_eligibility("block_card", find_customer(AYESHA, db), TODAY)["eligible"] is True


def test_block_card_already_blocked(db):
    r = check_eligibility("block_card", find_customer(BLOCKED, db), TODAY)
    assert r["eligible"] is False and "✗ Card already blocked" in r["reasons"]


def test_limit_new_account(db):
    r = check_eligibility("raise_card_limit", find_customer(BILAL, db), TODAY)
    assert r["eligible"] is False
    assert any("6 months" in x for x in r["reasons"])


def test_limit_new_account_through_program_end(db):  # demo must stay "not eligible" until 30 Apr 2027
    assert check_eligibility("raise_card_limit", find_customer(BILAL, db), date(2027, 4, 30))["eligible"] is False


def test_limit_old_account(db):
    assert check_eligibility("raise_card_limit", find_customer(ALI, db), TODAY)["eligible"] is True


def test_get_policy():
    assert get_policy("block_card")["agent_action"]
    assert get_policy("unknown") is None


def test_verify_urdu_script_is_pending(db):  # never fail a caller on a script mismatch
    assert verify("C001", "شبانہ رضا", 1, db) == "pending"
