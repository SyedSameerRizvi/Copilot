"""Pre-generate the scenario voices into static/audio/<scenario>/<NN>.mp3.

Run once after editing a script's "say" text:  pip install edge-tts; python tools/make_voices.py
Uses Microsoft's free online neural voices through the open-source edge-tts client.
The mp3s are committed, so the demo itself plays offline.
"""
import asyncio
import json
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent


async def main():
    for path in sorted((ROOT / "data" / "scenarios").glob("*.json")):
        s = json.loads(path.read_text(encoding="utf-8"))
        out = ROOT / "static" / "audio" / s["id"]
        out.mkdir(parents=True, exist_ok=True)
        for i, line in enumerate(s["lines"]):
            mp3 = out / f"{i:02d}.mp3"
            if mp3.exists() and mp3.stat().st_size > 1000:  # delete the file to regenerate it
                continue
            for attempt in range(15):  # the online voices fail intermittently; a ":" in the text fails every time
                try:
                    await edge_tts.Communicate(line["say"], s["voices"][line["speaker"]]).save(str(mp3))
                    break
                except edge_tts.exceptions.NoAudioReceived:
                    await asyncio.sleep(1)
            else:
                raise SystemExit(f"{s['id']} line {i}: no audio after 15 tries")
        print(s["id"], len(s["lines"]), "lines")


asyncio.run(main())
