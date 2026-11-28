import json

import pytest
from fastapi.testclient import TestClient

import app.main as main
from app.llm import LLMNotConfigured

client = TestClient(main.app)
LINES = [{"speaker": "customer", "text": "Ali Raza, 42101-1234567-1"}]


@pytest.fixture
def fake_extract(monkeypatch):
    monkeypatch.setattr("app.llm.extract", lambda lines: {
        "name": "Ali Raza", "cnic": "42101-1234567-1", "security_answers": [], "intent": None})


def test_index():
    assert client.get("/").status_code == 200


def test_scenarios_list():
    r = client.get("/api/scenarios").json()
    assert len(r) == 3 and all(set(s) == {"id", "title"} for s in r)


def test_scenario_get():
    assert client.get("/api/scenarios/lost_card").json()["lines"]
    assert client.get("/api/scenarios/nope").status_code == 404


def test_copilot(fake_extract):
    r = client.post("/api/copilot", json={"lines": LINES})
    assert r.status_code == 200 and "security" in r.json()
    assert r.json()["customer"]["name"] == "Ali Raza"


def test_copilot_not_configured(monkeypatch):
    def nokey(lines):
        raise LLMNotConfigured()
    monkeypatch.setattr("app.llm.extract", nokey)
    r = client.post("/api/copilot", json={"lines": LINES})
    assert r.status_code == 200 and r.json()["copilot_error"] == "LLM not configured"


def test_copilot_bad_speaker():
    assert client.post("/api/copilot", json={"lines": [{"speaker": "robot", "text": "hi"}]}).status_code == 422


def test_calls_saves(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "CALLS_DIR", tmp_path)
    monkeypatch.setattr(main, "summarize", lambda lines, state: ["a", "b", "c"])
    r = client.post("/api/calls", json={"scenario_id": "lost_card", "lines": LINES, "final_state": {}}).json()
    assert r["summary"] == ["a", "b", "c"]
    files = list(tmp_path.iterdir())
    assert [f.name for f in files] == [r["saved_as"]] and r["saved_as"].endswith("-lost_card.json")
    assert json.loads(files[0].read_text(encoding="utf-8"))["summary"] == ["a", "b", "c"]


def test_calls_summary_fails(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "CALLS_DIR", tmp_path)
    def boom(lines, state):
        raise RuntimeError("x")
    monkeypatch.setattr(main, "summarize", boom)
    r = client.post("/api/calls", json={"scenario_id": "lost_card", "lines": LINES, "final_state": {}}).json()
    assert r["summary"] == ["Summary unavailable"] and len(list(tmp_path.iterdir())) == 1


def test_calls_rejects_unknown_scenario(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "CALLS_DIR", tmp_path)
    r = client.post("/api/calls", json={"scenario_id": "../evil", "lines": LINES, "final_state": {}})
    assert r.status_code == 404 and not list(tmp_path.iterdir())
