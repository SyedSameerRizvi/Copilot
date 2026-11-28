import json
from datetime import datetime
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.bank import DATA_DIR, DB_PATH, SEED_PATH, init_db
from app.copilot import build_state
from app.llm import summarize

ROOT = Path(__file__).resolve().parent.parent
STATIC_DIR = ROOT / "static"
CALLS_DIR = ROOT / "calls"
SCENARIOS = {sid: json.loads((DATA_DIR / "scenarios" / f"{sid}.json").read_text(encoding="utf-8"))
             for sid in ("intl_transactions", "lost_card", "card_limit")}  # demo order

init_db(DB_PATH, SEED_PATH)
app = FastAPI(title="Demo Bank Copilot")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


class Line(BaseModel):
    speaker: Literal["agent", "customer"]
    text: str


class CopilotRequest(BaseModel):
    lines: list[Line]


class CallRecord(BaseModel):
    scenario_id: str
    lines: list[Line]
    final_state: dict


@app.get("/")
def index():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/scenarios")
def list_scenarios():
    return [{"id": s["id"], "title": s["title"]} for s in SCENARIOS.values()]


@app.get("/api/scenarios/{sid}")
def get_scenario(sid: str):
    if sid not in SCENARIOS:
        raise HTTPException(404, "Unknown scenario")
    return SCENARIOS[sid]


@app.post("/api/copilot")
def copilot(req: CopilotRequest):
    return build_state([l.model_dump() for l in req.lines])


@app.post("/api/calls")
def save_call(rec: CallRecord):
    if rec.scenario_id not in SCENARIOS:  # it goes into a file name
        raise HTTPException(404, "Unknown scenario")
    lines = [l.model_dump() for l in rec.lines]
    try:
        summary = summarize(lines, rec.final_state)
    except Exception:
        summary = ["Summary unavailable"]
    CALLS_DIR.mkdir(exist_ok=True)
    name = f"{datetime.now():%Y%m%d-%H%M%S}-{rec.scenario_id}.json"
    (CALLS_DIR / name).write_text(json.dumps(
        {"scenario_id": rec.scenario_id, "lines": lines, "final_state": rec.final_state, "summary": summary},
        ensure_ascii=False, indent=2), encoding="utf-8")
    return {"summary": summary, "saved_as": name}
