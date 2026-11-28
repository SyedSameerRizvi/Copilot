"use strict";

const $ = (id) => document.getElementById(id);
const els = { select: $("scenario"), start: $("start"), reset: $("reset"), top: $("top"), timer: $("timer"),
  banner: $("banner"), transcript: $("transcript"), summary: $("summary"), summaryList: $("summary-list"), saved: $("saved") };
const CARDS = ["customer", "security", "request", "policy"];

let callId = 0;        // bumps on Start/Reset; every async callback checks it (drops stale work)
let reqSeq = 0;        // sequence of /api/copilot requests
let lastRendered = 0;  // newest response rendered so far
let lines = [];
let lastState = null;
let pending = Promise.resolve();
let timerHandle = null;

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
  card.querySelector(".body").replaceChildren(...nodes);
  if (before !== card.textContent && card.dataset.filled === "1") {
    card.classList.remove("flash");
    void card.offsetWidth;  // restart the animation
    card.classList.add("flash");
  }
  card.dataset.filled = "1";
}

function listening(name) {
  const card = $("card-" + name);
  card.dataset.filled = "";
  card.querySelector(".badge").textContent = "";
  card.querySelector(".body").replaceChildren(el("p", "placeholder", "Listening…"));
}

function render(s) {
  if (s.copilot_error) {  // keep the last good panels; transcript keeps playing
    els.banner.textContent = s.copilot_error === "LLM not configured"
      ? "⚠ LLM not configured: add LLM_API_KEY to .env. The transcript keeps playing."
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
    const c = s.customer, card = c.card;
    setCard("customer", "✓ auto-filled", [
      el("p", "name", c.name),
      el("p", "muted", `CNIC ${c.cnic_masked} · ${c.city}`),
      el("p", null, `Debit card ••${card.last4} · ${card.status[0].toUpperCase() + card.status.slice(1)} · ${card.type}`),
    ]);
  } else listening("customer");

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
  } else listening("security");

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
  } else listening("request");

  // 4 Policy
  if (s.policy) {
    const ul = el("ul");
    s.policy.next_questions.forEach((q) => ul.append(el("li", null, `"${q}"`)));
    setCard("policy", "", [
      el("p", null, s.policy.policy),
      el("p", "muted", "Ask next:"), ul,
      el("p", "action", "Then: " + s.policy.agent_action),
    ]);
  } else listening("policy");
}

function askCopilot() {
  const id = callId, seq = ++reqSeq;
  pending = fetch("/api/copilot", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lines: lines.slice() }),
  })
    .then((r) => r.json())
    .then((s) => {
      if (id !== callId || seq <= lastRendered) return;  // stale call or out-of-order response
      lastRendered = seq;
      render(s);
    })
    .catch(() => { if (id === callId) render({ copilot_error: "Copilot unavailable" }); });
}

function addLine(line, id, done) {
  const msg = el("div", "msg " + line.speaker);
  msg.append(el("div", "who", line.speaker === "agent" ? "Agent" : "Customer"));
  const p = el("p");
  msg.append(p);
  els.transcript.append(msg);
  const scroll = () => { els.transcript.scrollTop = els.transcript.scrollHeight; };
  if (line.speaker !== "customer") { p.textContent = line.text; scroll(); return done(); }
  const step = Math.max(1, Math.ceil(line.text.length / 30));  // ~0.9 s typing effect
  let n = 0;
  const t = setInterval(() => {
    if (id !== callId) return clearInterval(t);
    n += step;
    p.textContent = line.text.slice(0, n);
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
  els.start.disabled = on;
  els.select.disabled = on;
  if (!on) clearInterval(timerHandle);
}

function clearAll() {
  callId++;
  setLive(false);
  lines = [];
  lastState = null;
  lastRendered = reqSeq;
  els.timer.textContent = "00:00";
  els.banner.hidden = true;
  els.summary.hidden = true;
  els.transcript.replaceChildren();
  CARDS.forEach(listening);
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
    const data = await r.json();
    if (id !== callId) return;
    els.summaryList.replaceChildren(...data.summary.map((b) => el("li", null, b)));
    els.saved.textContent = "Transcript saved ✓ " + data.saved_as;
  } catch {
    if (id !== callId) return;
    els.summaryList.replaceChildren(el("li", null, "Summary unavailable"));
    els.saved.textContent = "";
  }
  els.summary.hidden = false;
  els.summary.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function start() {
  clearAll();
  const id = callId;
  setLive(true);
  startTimer();
  let scenario;
  try {
    scenario = await (await fetch("/api/scenarios/" + encodeURIComponent(els.select.value))).json();
  } catch {
    if (id === callId) setLive(false);
    return;
  }
  if (id !== callId) return;
  const play = (i) => {
    if (id !== callId) return;
    if (i >= scenario.lines.length) return endCall(scenario.id, id);
    const line = scenario.lines[i];
    addLine(line, id, () => {
      if (id !== callId) return;
      lines.push({ speaker: line.speaker, text: line.text });
      if (line.speaker === "customer") askCopilot();
      setTimeout(() => play(i + 1), line.pause_ms);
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
fetch("/api/scenarios").then((r) => r.json()).then((list) => {
  list.forEach((s) => els.select.append(new Option(s.title, s.id)));
  els.start.disabled = false;
});
CARDS.forEach(listening);
