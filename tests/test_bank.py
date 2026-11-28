import json
import sqlite3

from app.bank import find_customer, mask_cnic, normalize_cnic, security_question, verify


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
