import json
import re

import pytest

from app.bank import DATA_DIR, normalize_cnic, security_question
import sqlite3

SCEN_DIR = DATA_DIR / "scenarios"
IDS = ["intl_transactions", "lost_card", "card_limit"]


@pytest.mark.parametrize("sid", IDS)
def test_scenario(sid, db):
    s = json.loads((SCEN_DIR / f"{sid}.json").read_text(encoding="utf-8"))
    assert s["id"] == sid and s["title"]
    lines = s["lines"]
    assert 10 <= len(lines) <= 16
    assert all(l["speaker"] in ("agent", "customer") and l["text"] for l in lines)
    assert all(800 <= l["pause_ms"] <= 4000 for l in lines)
    row = sqlite3.connect(db).execute("select cnic_digits from customers where id=?", (s["customer_id"],)).fetchone()
    assert row, "customer_id not in DB"
    assert any(row[0] in re.sub(r"\D", "", l["text"]) for l in lines if l["speaker"] == "customer")
    agent = " ".join(l["text"] for l in lines if l["speaker"] == "agent")
    assert security_question(s["customer_id"], 1, db) in agent
    if sid == "lost_card":
        assert security_question(s["customer_id"], 2, db) in agent


AUDIO_DIR = DATA_DIR.parent / "static" / "audio"


@pytest.mark.parametrize("sid", IDS)
def test_scenario_voices(sid):
    s = json.loads((SCEN_DIR / f"{sid}.json").read_text(encoding="utf-8"))
    assert set(s["voices"]) == {"agent", "customer"} and s["voices"]["agent"] != s["voices"]["customer"]
    for i, l in enumerate(s["lines"]):
        assert re.search(r"[؀-ۿ]", l["say"]), f"line {i} needs Urdu-script voice text"
        assert (AUDIO_DIR / sid / f"{i:02d}.mp3").stat().st_size > 1000, f"run tools/make_voices.py ({sid} line {i})"
