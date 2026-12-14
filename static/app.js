"use strict";

const $ = (id) => document.getElementById(id);
const els = { select: $("scenario"), start: $("start"), reset: $("reset"), top: $("top"), timer: $("timer"),
  banner: $("banner"), transcript: $("transcript"), summary: $("card-summary"), status: $("status-text"), summaryList: $("summary-list"), saved: $("saved"),
  liveControls: $("live-controls"), recCustomer: $("rec-customer"), recAgent: $("rec-agent"), endCall: $("end-call") };
const CARDS = ["customer", "security", "request", "policy"];

let callId = 0;        // bumps on Start/Reset; every async callback checks it (drops stale work)
let reqSeq = 0;        // sequence of /api/copilot requests
let lastRendered = 0;  // newest response rendered so far
let lines = [];
let lastState = null;
let pending = Promise.resolve();
let timerHandle = null;
const voice = new Audio();  // plays the pre-generated scenario lines (static/audio)
let playedClips = [];  // scenario mp3 URLs played this call, for Save audio
let callRec = null, callChunks = [];  // live mode: whole-call mic recording, for Save audio

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function setCard(name, badge, nodes) {
  const card = $("card-" + name);
  const before = card.textContent;
  card.querySelector(".badge").textContent = badge || "";
  const body = card.querySelector(".body"), scrollTop = body.scrollTop;
  body.replaceChildren(...nodes);
  body.scrollTop = scrollTop;
  if (before !== card.textContent && card.dataset.filled === "1") {
    const target = card;
    target.classList.remove("flash");
    void target.offsetWidth;  // restart the animation
    target.classList.add("flash");
  }
  card.dataset.filled = "1";
  showPopup(name);
}

// ---- Pop-up controls: drag by the title bar; close for the rest of the call.
const closed = new Set();

function showPopup(name) {
  if (!closed.has(name)) $("card-" + name).hidden = false;
}

$("stage").addEventListener("click", (e) => {
  const card = e.target.closest(".popup");
  if (card && e.target.closest(".close")) { closed.add(card.id.slice(5)); card.hidden = true; }
});

$("stage").addEventListener("pointerdown", (e) => {
  const bar = e.target.closest(".popup-bar");
  if (!bar || e.target.closest("button") || innerWidth < 700) return;  // tiny windows: no drag, nothing gets lost off-screen
  const card = bar.parentElement, r = card.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
  bar.setPointerCapture(e.pointerId);
  const move = (m) => {
    if (!card.classList.contains("dragged")) {
      if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 4) return;  // a plain click must not undock it
      Object.assign(card.style, { width: r.width + "px", height: r.height + "px" });
      card.classList.add("dragged");
    }
    card.style.left = Math.min(Math.max(m.clientX - dx, 0), Math.max(0, innerWidth - r.width)) + "px";  // keep close reachable
    card.style.top = Math.min(Math.max(m.clientY - dy, 0), innerHeight - 40) + "px";
  };
  bar.addEventListener("pointermove", move);
  bar.addEventListener("lostpointercapture", () => bar.removeEventListener("pointermove", move), { once: true });  // pointerup or cancel
});

function hidePopups() {
  closed.clear();
  document.querySelectorAll(".popup").forEach((p) => {
    p.hidden = true;
    p.classList.remove("dragged");
    p.removeAttribute("style");
  });
  CARDS.forEach((name) => {
    const card = $("card-" + name);
    card.dataset.filled = "";
    card.querySelector(".badge").textContent = "";
    card.querySelector(".body").replaceChildren();
  });
}

function formatDate(value) {
  if (!value) return "Not available";
  const date = new Date(value + "T00:00:00");
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function detail(label, value) {
  const item = el("div", "detail");
  item.append(el("dt", null, label), el("dd", null, value || "Not available"));
  return item;
}

function customerProfile(c, security) {
  const identity = el("div", "identity");
  const avatar = el("div", "avatar", (c.name || "Customer").split(/\s+/).filter(Boolean).slice(0, 2).map(n => n[0]).join(""));
  // Only local demo portraits are loaded; initials remain underneath on a missing image.
  if (/^\/static\/photos\/[a-zA-Z0-9_-]+\.jpg$/.test(c.photo || "")) {
    const photo = el("img");
    photo.alt = "";
    photo.addEventListener("error", () => photo.remove(), { once: true });
    photo.src = c.photo;
    avatar.append(photo);
  }
  const title = el("div");
  title.append(el("p", "eyebrow", "DEMO BANK CUSTOMER"), el("p", "name", c.name), el("p", "muted", c.city));
  identity.append(avatar, title);
  const details = el("dl", "profile-details");
  details.append(detail("CNIC", c.cnic_masked), detail("Date of birth", formatDate(c.dob)),
    detail("Customer since", formatDate(c.customer_since)), detail("Address", c.address || c.city));
  const question = el("div", "security-question");
  question.append(el("p", "eyebrow", "SECURITY QUESTION"), el("p", null, security?.question || "Waiting for security question"));
  const accounts = el("div", "accounts");
  const list = Array.isArray(c.accounts) ? c.accounts : [];
  accounts.append(el("h3", null, "Accounts" + (list.length ? ` · ${list.length}` : "")));
  if (!list.length) accounts.append(el("p", "muted", "Account details are not available yet."));
  for (const account of list) {
    const item = el("article", "account");
    const heading = el("div", "account-heading");
    heading.append(el("h4", null, account.type), el("span", "account-status", account.status));
    const balance = typeof account.balance === "number" && Number.isFinite(account.balance)
      ? account.balance.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
    item.append(heading, el("p", "iban", account.iban_masked), el("p", "balance", `${account.currency || ""} ${balance}`));
    const meta = el("dl", "account-meta");
    meta.append(detail("Opened", formatDate(account.opened)), detail("Branch", account.branch));
    item.append(meta);
    accounts.append(item);
  }
  const nodes = [identity, details, question, accounts];
  if (c.card) nodes.push(el("p", "card-note", `Debit card ••${c.card.last4} · ${c.card.type} · ${c.card.status}`));
  return nodes;
}

async function readJSON(response) {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function render(s) {
  if (s.copilot_error) {  // keep the last good panels; transcript keeps playing
    els.banner.textContent = s.copilot_error === "LLM not configured"
      ? "Copilot unavailable: add LLM_API_KEY to .env. The transcript keeps playing."
      : "⚠ Copilot unavailable, retrying on the next line.";
    els.banner.hidden = false;
    return;
  }
  els.banner.hidden = true;
  lastState = s;

  // 1 Customer
  if (s.customer_status === "not_found") {
    setCard("customer", "", [el("p", "alert", "Customer not found. Check CNIC.")]);
  } else if (s.customer) {
    setCard("customer", "Record found", customerProfile(s.customer, s.security));
  }

  // 2 Security
  const sec = s.security;
  if (s.customer && sec.question) {
    const nodes = [];
    if (sec.attempt === 2) nodes.push(el("p", "bad", "✗ First answer did not match. Second chance:"));
    nodes.push(el("p", "ask", `Ask: "${sec.question}"`));
    if (sec.status === "verified") nodes.push(el("p", "ok", "✓ Verified"));
    else if (sec.status === "failed") nodes.push(el("p", "alert", "Verification failed. Do not proceed."));
    else nodes.push(el("p", "muted", "Waiting for the customer's answer…"));
    nodes.push(el("p", "muted", "Question the customer set when opening the account."));
    setCard("security", sec.status === "verified" ? "✓ Verified" : "", nodes);
  }

  // 3 Request
  if (s.request) {
    const nodes = [el("p", "name", s.request.title)];
    let badge = "";
    if (s.eligibility) {
      badge = s.eligibility.eligible ? "✓ Eligible" : "✗ Not eligible";
      nodes.push(el("p", s.eligibility.eligible ? "ok" : "bad", badge));
      const ul = el("ul", "reasons");
      s.eligibility.reasons.forEach((r) => ul.append(el("li", r.startsWith("✗") ? "bad" : null, r)));
      nodes.push(ul);
    } else {
      nodes.push(el("p", "muted", sec.status === "failed" ? "Not checked: verification failed." : "Waiting for verification"));
    }
    setCard("request", badge, nodes);
  }

  // 4 Policy
  if (s.policy) {
    const ul = el("ul");
    s.policy.next_questions.forEach((q) => ul.append(el("li", null, `"${q}"`)));
    setCard("policy", "", [
      el("p", null, s.policy.policy),
      el("p", "muted", "Ask next:"), ul,
      el("p", "action", "Then: " + s.policy.agent_action),
    ]);
  }
}

function askCopilot() {
  const id = callId, seq = ++reqSeq;
  pending = fetch("/api/copilot", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lines: lines.slice() }),
  })
    .then(readJSON)
    .then((s) => {
      if (id !== callId || seq <= lastRendered) return;  // stale call or out-of-order response
      lastRendered = seq;
      render(s);
    })
    .catch(() => {
      if (id !== callId || seq <= lastRendered) return;
      lastRendered = seq;
      render({ copilot_error: "Copilot unavailable" });
    });
}

function addLine(line, id, done, instant) {
  const msg = el("div", "msg " + line.speaker);
  const p = el("p"), text = el("span");
  text.dir = "auto";  // live lines come back in Urdu script (right-to-left)
  p.append(el("b", null, line.speaker === "agent" ? "Agent:" : "Caller:"), text);
  msg.append(p);
  els.transcript.append(msg);
  const scroll = () => { els.transcript.scrollTop = els.transcript.scrollHeight; };
  if (line.speaker !== "customer" || instant) { text.textContent = line.text; scroll(); return done(); }
  const step = Math.max(1, Math.ceil(line.text.length / 30));  // ~0.9 s typing effect
  let n = 0;
  const t = setInterval(() => {
    if (id !== callId) return clearInterval(t);
    n += step;
    text.textContent = line.text.slice(0, n);
    scroll();
    if (n >= line.text.length) { clearInterval(t); done(); }
  }, 30);
}

function startTimer() {
  const t0 = Date.now();
  clearInterval(timerHandle);
  timerHandle = setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000);
    els.timer.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }, 1000);
}

function setLive(on) {
  els.top.classList.toggle("on", on);
  els.status.textContent = on ? "CoPilot is Listening" : "CoPilot is idle";
  els.start.disabled = on;
  els.select.disabled = on;
  if (!on) clearInterval(timerHandle);
}

// ---- Live mic mode (spec §10): push-to-talk per utterance → /api/transcribe → transcript line
let stream = null, recorder = null, recSpeaker = null, sttChain = Promise.resolve();

function showBanner(text) { els.banner.textContent = text; els.banner.hidden = false; }

function updateRecButtons() {
  for (const [btn, who, label] of [[els.recCustomer, "customer", "Customer"], [els.recAgent, "agent", "Agent"]]) {
    const on = recorder && recSpeaker === who;
    btn.setAttribute("aria-pressed", String(!!on));
    btn.textContent = on ? `■ Stop (${label})` : `🎤 ${label}`;
  }
}

function stopLive() {
  if (recorder) { recorder.onstop = null; recorder.stop(); recorder = null; }
  if (callRec) { callRec.stop(); callRec = null; }
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  sttChain = Promise.resolve();
  els.liveControls.hidden = true;
  updateRecButtons();
}

async function startLive(id) {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    if (id === callId) { setLive(false); showBanner("⚠ Microphone not available. Use a simulated scenario."); }
    return;
  }
  if (id !== callId) return stopLive();
  const chunks = callChunks = [];  // a late chunk from an old call lands in its own array, not this one
  callRec = new MediaRecorder(stream);
  callRec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  callRec.onstop = updateSaveButtons;
  callRec.start();
  els.liveControls.hidden = false;
}

function toggleRec(speaker) {
  if (recorder) { recorder.stop(); return; }  // a click while recording always stops
  const id = callId, chunks = [], r = new MediaRecorder(stream);
  recorder = r; recSpeaker = speaker;
  r.ondataavailable = (e) => chunks.push(e.data);
  r.onstop = () => {
    recorder = null; updateRecButtons();
    const blob = new Blob(chunks, { type: r.mimeType });
    if (id !== callId || !blob.size) return;
    const reply = fetch("/api/transcribe", { method: "POST", headers: { "Content-Type": r.mimeType }, body: blob })
      .then(readJSON).catch(() => ({ text: "", error: "Speech-to-text unavailable" }));
    sttChain = sttChain.then(() => reply).then((res) => {  // append in recorded order
      if (id !== callId) return;
      if (res.error) showBanner("⚠ " + res.error);
      if (!res.text) return;
      const line = { speaker, text: res.text };
      addLine(line, id, () => {}, true);
      lines.push(line);
      updateSaveButtons();
      if (speaker === "customer") askCopilot();
    });
  };
  r.start();
  updateRecButtons();
}

els.recCustomer.addEventListener("click", () => toggleRec("customer"));
els.recAgent.addEventListener("click", () => toggleRec("agent"));
els.endCall.addEventListener("click", async () => {
  const id = callId;
  if (recorder) {  // wait for onstop to queue the last utterance's transcription
    const stopped = new Promise((r) => recorder.addEventListener("stop", r, { once: true }));
    recorder.stop();
    await stopped;
  }
  await sttChain;
  if (id !== callId) return;
  stopLive();
  endCall("live", id);
});

// ---- Save the call
function download(blob, ext) {
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  const a = el("a");
  a.href = URL.createObjectURL(blob);
  a.download = `call-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function updateSaveButtons() {
  $("save-text").disabled = !lines.length;
  $("save-audio").disabled = !(playedClips.length || (callChunks.length && !callRec));  // live: once the recorder has stopped
}

$("save-text").addEventListener("click", () => {
  const text = lines.map((l) => (l.speaker === "agent" ? "Agent: " : "Caller: ") + l.text).join("\n");
  download(new Blob([text + "\n"], { type: "text/plain" }), "txt");
});

$("save-audio").addEventListener("click", async () => {
  if (callChunks.length) return download(new Blob(callChunks, { type: callChunks[0].type }), "webm");
  const parts = await Promise.all(playedClips.map((u) => fetch(u).then((r) => r.blob())));
  download(new Blob(parts, { type: "audio/mpeg" }), "mp3");  // mp3 frames concatenate into one playable file
});

function clearAll() {
  callId++;
  voice.pause();
  stopLive();
  setLive(false);
  lines = [];
  playedClips = [];
  callChunks = [];
  updateSaveButtons();
  lastState = null;
  lastRendered = reqSeq;
  els.timer.textContent = "00:00";
  els.banner.hidden = true;
  hidePopups();
  els.transcript.replaceChildren();
}

async function endCall(scenarioId, id) {
  setLive(false);
  await pending;
  if (id !== callId) return;
  try {
    const r = await fetch("/api/calls", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenario_id: scenarioId, lines, final_state: lastState || {} }),
    });
    const data = await readJSON(r);
    if (id !== callId) return;
    els.summaryList.replaceChildren(...data.summary.map((b) => el("li", null, b)));
    els.saved.textContent = "Transcript saved ✓ " + data.saved_as;
  } catch {
    if (id !== callId) return;
    els.summaryList.replaceChildren(el("li", null, "Summary unavailable"));
    els.saved.textContent = "";
  }
  showPopup("summary");
  els.summary.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function start() {
  clearAll();
  const id = callId;
  setLive(true);
  startTimer();
  if (els.select.value === "live") return startLive(id);
  let scenario;
  try {
    scenario = await readJSON(await fetch("/api/scenarios/" + encodeURIComponent(els.select.value)));
  } catch {
    if (id === callId) { setLive(false); showBanner("Scenario unavailable. Please try again."); }
    return;
  }
  if (id !== callId) return;
  const play = (i) => {
    if (id !== callId) return;
    if (i >= scenario.lines.length) return endCall(scenario.id, id);
    const line = scenario.lines[i];
    let spoken = false, shown = false, advanced = false;
    const next = () => {  // advance once: a bad clip can fire both a play() rejection and "error"
      if (spoken && shown && !advanced && id === callId) { advanced = true; setTimeout(() => play(i + 1), 500); }
    };
    voice.onended = voice.onerror = () => { spoken = true; next(); };  // "error" too, or a clip failing mid-play stalls the call
    const clip = voice.src = `/static/audio/${scenario.id}/${String(i).padStart(2, "0")}.mp3`;
    voice.play().then(() => { if (id === callId) { playedClips.push(clip); updateSaveButtons(); } }).catch(() => setTimeout(() => { spoken = true; next(); }, line.pause_ms));  // no audio: keep the old timing
    addLine(line, id, () => {
      if (id !== callId) return;
      lines.push({ speaker: line.speaker, text: line.text });
      updateSaveButtons();
      if (line.speaker === "customer") askCopilot();
      shown = true; next();
    });
  };
  play(0);
}

els.start.addEventListener("click", start);
els.reset.addEventListener("click", () => {
  clearAll();
  els.transcript.append(el("p", "placeholder", "Pick a scenario and press Start call."));
});

els.start.disabled = true;  // until the scenario list has loaded
fetch("/api/scenarios").then(readJSON).then((list) => {
  list.forEach((s) => els.select.append(new Option(s.title, s.id)));
  els.select.append(new Option("🎤 Live call (mic)", "live"));
  els.start.disabled = false;
}).catch(() => showBanner("Scenarios unavailable. Reload to try again."));
