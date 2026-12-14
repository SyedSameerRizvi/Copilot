import json
from datetime import date

from app.copilot import build_state
from app.llm import LLMNotConfigured

TODAY = date(2026, 12, 15)
C1 = "42101-1234567-1"


def fake(**kw):
    return lambda lines: {"name": None, "cnic": None, "security_answers": [], "intent": None, **kw}


def test_listening(db):
    s = build_state([], fake(), db)
    assert s["customer_status"] == "listening" and s["customer"] is None and s["security"]["question"] is None


def test_found_shows_first_question(db):
    s = build_state([], fake(cnic=C1), db)
    assert s["customer_status"] == "found"
    assert s["customer"]["cnic_masked"] == "•••••-•••••••-1" and s["customer"]["card"]["last4"] == "4821"
    assert s["customer"]["photo"] == "/static/photos/C001.jpg" and s["customer"]["accounts"]
    assert {"dob", "address", "customer_since"} <= set(s["customer"])
    assert "walida" in s["security"]["question"] and s["security"]["status"] == "pending"


def test_not_found(db):
    s = build_state([], fake(cnic="11111-1111111-1", intent="block_card"), db)
    assert s["customer_status"] == "not_found" and s["request"] is None and s["customer"] is None


def test_second_chance(db):
    s = build_state([], fake(cnic=C1, security_answers=["wrong"]), db)
    assert s["security"]["attempt"] == 2 and s["security"]["status"] == "pending"
    assert "(father)" in s["security"]["question"]
    s = build_state([], fake(cnic=C1, security_answers=["wrong", "Rashid Raza"]), db)
    assert s["security"]["status"] == "verified"


def test_two_fails(db):
    s = build_state([], fake(cnic=C1, security_answers=["x", "y"], intent="block_card"), db)
    assert s["security"]["status"] == "failed" and s["eligibility"] is None and s["policy"] is None


def test_eligibility_waits_for_verification(db):
    s = build_state([], fake(cnic=C1, intent="enable_intl_transactions"), db)
    assert s["request"]["title"] and s["eligibility"] is None and s["policy"] is None


def test_full_happy_path(db):
    s = build_state([], fake(cnic=C1, security_answers=["Shabana Raza"], intent="enable_intl_transactions"), db, TODAY)
    assert s["eligibility"]["eligible"] is True and s["policy"]["agent_action"]
    assert s["copilot_error"] is None


def test_no_answer_leak(db):
    s = json.dumps(build_state([], fake(cnic=C1, security_answers=["Shabana Raza"]), db))
    assert "Rashid" not in s and "Hyderabad" not in s and "answer" not in s


def test_llm_error(db):
    def boom(lines):
        raise RuntimeError("x")
    s = build_state([], boom, db)
    assert s["copilot_error"] == "Copilot unavailable" and s["customer"] is None


def test_llm_not_configured(db):
    def nokey(lines):
        raise LLMNotConfigured()
    assert build_state([], nokey, db)["copilot_error"] == "LLM not configured"


def test_default_extract_is_looked_up_at_call_time(db, monkeypatch):
    monkeypatch.setattr("app.llm.extract", fake(cnic=C1))
    assert build_state([], db_path=db)["customer_status"] == "found"
