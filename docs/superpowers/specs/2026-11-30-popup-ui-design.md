# Pop-up copilot UI — design (short)

Supersedes the card layout in `docs/02-design.md` for the UI layout only; data and copilot logic are unchanged.

## Intent
The agent's screen should stay quiet until the copilot has something. As soon as the caller gives name + CNIC,
the copilot finds the exact customer in the bank database and a pop-up appears in front of the agent; each later
step (security question, request + eligibility, policy answer) pops up the same way. Layout follows the user's wireframe.

## Layout
- Top centre: status bar "CoPilot is Listening" with live dot + timer (idle text when no call).
- Top-left corner, small: scenario picker, Start, Reset (+ live-mic buttons / End call when in mic mode).
- Centre stage: empty until a pop-up appears. Pop-ups stack top-to-bottom in arrival order.
- Right column: "Live Transcript", lines shown as `Agent: …` / `Caller: …`, with **Save text** and **Save audio** buttons.
- Call summary appears as the last pop-up when the call ends.

## Pop-ups
- Hidden until their data first arrives (no "Listening…" placeholders). Same four as today: Customer, Security check,
  Request, Policy & next steps. Content and update logic unchanged (`render()` in `static/app.js`).
- Title bar has **–** (minimize) and **×** (close).
- **Drag** by the title bar to anywhere on the page (pointer events, so touch works too).
- **Minimize**: the pop-up shrinks into a tab in a tab strip at the bottom of the centre stage (inside the page);
  clicking the tab restores it where it was. *(my call)* If a minimized pop-up's content changes, its tab flashes.
- **Close**: removed for the rest of this call. *(my call)* It does not come back on updates; Reset/Start brings all back.
- Keyboard: –/× and tabs are real buttons. Drag is mouse/touch only *(my call: fine for a demo)*.

## Save
- **Save text**: downloads `call-<time>.txt` built from the transcript lines in the browser.
- **Save audio**:
  - Demo scenario: joins the played lines' mp3 clips into one `.mp3` download (mp3 frames concatenate cleanly).
  - Live mic call: a second MediaRecorder records the whole mic stream from Start to End call → `.webm` download.
    *(my call)* Only the agent's mic is recorded, which is all the browser can hear.
- Buttons are disabled until there is something to save.

## Approaches considered
- **A (picked):** restyle existing cards into stacked draggable pop-ups, add minimize/close. Smallest change, reuses render logic.
- B: free-floating overlapping windows with docking. More code, windows pile up mid-call.

## Non-goals
- Real RAG over documents (answers still come from `data/policies.json` by intent).
- Remembering pop-up positions between calls; resizing pop-ups.

## Left to the builder
Exact colours/spacing (keep the current green theme), pop-in animation, mobile layout (stack: status, pop-ups, transcript).
