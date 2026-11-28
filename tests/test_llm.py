import json

import pytest

from app.llm import LLMNotConfigured, build_extract_messages, extract, parse_extraction

LINES = [{"speaker": "agent", "text": "Aapki walida ka naam?"},
         {"speaker": "customer", "text": "Shabana Raza"}]


def test_prompt_contains_only_transcript_and_instructions():
    text = json.dumps(build_extract_messages(LINES))
    for a in ["Rashid Raza", "Hyderabad", "Imran Khan", "Farzana Ahmed"]:  # stored answers never said here
        assert a not in text
    assert "Customer: Shabana Raza" in text and "Agent: Aapki walida ka naam?" in text


def test_prompt_mentions_code_mixing():
    assert "Roman Urdu" in build_extract_messages(LINES)[0]["content"]


def test_parse_good():
    r = parse_extraction('{"name":"Ali","cnic":"42101-1234567-1","security_answers":["x"],"intent":"block_card"}')
    assert r["intent"] == "block_card" and r["security_answers"] == ["x"]


def test_parse_junk():
    empty = {"name": None, "cnic": None, "security_answers": [], "intent": None}
    assert parse_extraction("not json") == empty
    assert parse_extraction("[1, 2]") == empty
    assert parse_extraction(None) == empty


def test_parse_bad_fields():
    r = parse_extraction('{"intent":"buy_car","security_answers":"oops","name":5}')
    assert r["intent"] is None and r["security_answers"] == [] and r["name"] is None
    assert parse_extraction('{"intent":"unknown","security_answers":["a", 3, ""]}') == \
        {"name": None, "cnic": None, "security_answers": ["a"], "intent": None}


def test_not_configured(monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "")
    with pytest.raises(LLMNotConfigured):
        extract(LINES)


def test_parse_numeric_cnic():
    assert parse_extraction('{"cnic": 4210112345671}')["cnic"] == "4210112345671"


def test_summary_prompt_forbids_answers():
    from app.llm import SUMMARY_PROMPT
    assert "never repeat" in SUMMARY_PROMPT.lower()


def test_transcribe_not_configured(monkeypatch):
    from app.llm import transcribe
    monkeypatch.setenv("LLM_API_KEY", "")
    with pytest.raises(LLMNotConfigured):
        transcribe(b"abc", "a.webm")


def test_extract_prompt_asks_for_latin():
    assert "Latin" in build_extract_messages(LINES)[0]["content"]
