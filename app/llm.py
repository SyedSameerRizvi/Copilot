import json
import os

from dotenv import load_dotenv
from openai import OpenAI

from app.bank import INTENTS

load_dotenv()


class LLMNotConfigured(Exception):
    pass


EXTRACT_PROMPT = f"""You read a live bank call-center transcript between an Agent and a Customer.
The transcript is mixed Urdu, English and Roman Urdu, and may be in Urdu script. Numbers (like CNIC
digits) may be spoken as Urdu number words (ek, do, teen, char, paanch, chhe, saat, aath, nau,
sifar/zero), written as Urdu numerals, or as digits.
Always write names and answers in Latin letters (Roman Urdu, e.g. "Shabana Raza") and the CNIC in
Western digits, even when the transcript is in Urdu script.

Extract only what the CUSTOMER said. Never invent or guess values; use null when not said yet.
Return a JSON object with exactly these keys:
- "name": the customer's name, or null
- "cnic": the customer's 13-digit CNIC as digits (dashes allowed), or null
- "security_answers": every answer the customer gave to a security question, in the order given (list of strings, empty if none)
- "intent": one of {", ".join(f'"{i}"' for i in INTENTS)}, "unknown" if the request is something else, or null if not stated yet"""

SUMMARY_PROMPT = """You write call notes for a bank call-center agent. Given the transcript and the
copilot's final state, return a JSON object {"bullets": [...]} with 3 to 5 short English bullets:
who called, the request, the verification result, the outcome, and any follow-up.
Never repeat the customer's security answers, CNIC or card numbers; say only "verified" or "failed"."""


def _client():
    key = os.getenv("LLM_API_KEY", "")
    if not key:
        raise LLMNotConfigured()
    return OpenAI(base_url=os.getenv("LLM_BASE_URL"), api_key=key, timeout=15, max_retries=1)


def _transcript(lines):
    return "\n".join(f"{'Agent' if l['speaker'] == 'agent' else 'Customer'}: {l['text']}" for l in lines)


def _chat(messages):
    r = _client().chat.completions.create(
        model=os.getenv("LLM_MODEL"), messages=messages, temperature=0,
        response_format={"type": "json_object"})
    return r.choices[0].message.content


def build_extract_messages(lines):
    return [{"role": "system", "content": EXTRACT_PROMPT},
            {"role": "user", "content": _transcript(lines)}]


def _str(v):
    return v.strip() if isinstance(v, str) and v.strip() else None


def parse_extraction(raw):
    try:
        d = json.loads(raw)
    except (TypeError, ValueError):
        d = None
    if not isinstance(d, dict):
        d = {}
    answers = d.get("security_answers")
    return {
        "name": _str(d.get("name")),
        "cnic": str(d["cnic"]) if isinstance(d.get("cnic"), int) else _str(d.get("cnic")),
        "security_answers": [a for a in map(_str, answers) if a] if isinstance(answers, list) else [],
        "intent": d.get("intent") if d.get("intent") in INTENTS else None,
    }


def extract(lines):
    return parse_extraction(_chat(build_extract_messages(lines)))


def summarize(lines, state):
    raw = _chat([{"role": "system", "content": SUMMARY_PROMPT},
                 {"role": "user", "content": f"Transcript:\n{_transcript(lines)}\n\nFinal state:\n{json.dumps(state)}"}])
    bullets = json.loads(raw)["bullets"]
    return [str(b) for b in bullets][:5]


def transcribe(audio, filename):
    r = _client().audio.transcriptions.create(
        model=os.getenv("STT_MODEL", "whisper-large-v3"), file=(filename, audio), language="ur")
    return r.text.strip()
