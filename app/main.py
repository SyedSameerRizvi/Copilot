import json
from datetime import datetime
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.bank import DATA_DIR, DB_PATH, SEED_PATH, init_db
from app.copilot import build_state
from app.llm import LLMNotConfigured, summarize, transcribe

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


AUDIO_TYPES = {"audio/webm": "webm", "audio/ogg": "ogg", "audio/wav": "wav", "audio/x-wav": "wav", "audio/mp4": "m4a"}
MAX_AUDIO = 10 * 1024 * 1024


@app.post("/api/transcribe")
async def transcribe_audio(request: Request):
    ext = AUDIO_TYPES.get(request.headers.get("content-type", "").split(";")[0].strip())
    if not ext:
        raise HTTPException(415, "Unsupported audio type")
    audio = await request.body()
    if not audio:
        raise HTTPException(400, "Empty audio")
    if len(audio) > MAX_AUDIO:
        raise HTTPException(413, "Audio too large")
    try:
        return {"text": await run_in_threadpool(transcribe, audio, f"chunk.{ext}"), "error": None}
    except LLMNotConfigured:
        return {"text": "", "error": "LLM not configured"}
    except Exception:
        return {"text": "", "error": "Speech-to-text unavailable"}


@app.post("/api/calls")
def save_call(rec: CallRecord):
    if rec.scenario_id not in SCENARIOS and rec.scenario_id != "live":  # it goes into a file name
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
