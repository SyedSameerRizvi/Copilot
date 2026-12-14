from app import bank, llm


def _empty(error=None):
    return {"customer": None, "customer_status": "listening", "extracted": {"name": None, "cnic": None},
            "security": {"question": None, "attempt": 1, "status": "pending"},
            "request": None, "eligibility": None, "policy": None, "copilot_error": error}


def build_state(lines, extract_fn=None, db_path=bank.DB_PATH, today=None):
    try:
        ex = (extract_fn or llm.extract)(lines)
    except llm.LLMNotConfigured:
        return _empty("LLM not configured")
    except Exception:
        return _empty("Copilot unavailable")

    state = _empty()
    state["extracted"] = {"name": ex["name"], "cnic": ex["cnic"]}
    if not ex["cnic"]:
        return state
    c = bank.find_customer(ex["cnic"], db_path)
    if not c:
        state["customer_status"] = "not_found"
        return state

    state["customer_status"] = "found"
    state["customer"] = {"name": c["name"], "cnic_masked": bank.mask_cnic(c["cnic"]),
                         "city": c["city"], "card": c["card"],
                         **{k: c[k] for k in ("photo", "dob", "address", "customer_since", "accounts")}}
    a = ex["security_answers"]
    attempt, status = 1, bank.verify(c["id"], a[0] if a else None, 1, db_path)
    if status == "failed":  # one second chance with the customer's next question
        attempt, status = 2, bank.verify(c["id"], a[1] if len(a) > 1 else None, 2, db_path)
    state["security"] = {"question": bank.security_question(c["id"], attempt, db_path),
                         "attempt": attempt, "status": status}

    intent = ex["intent"]
    if intent in bank.INTENTS:
        policy = bank.get_policy(intent)
        state["request"] = {"intent": intent, "title": policy["title"]}
        if status == "verified":
            state["eligibility"] = bank.check_eligibility(intent, c, today)
            state["policy"] = {k: policy[k] for k in ("policy", "next_questions", "agent_action")}
    return state
