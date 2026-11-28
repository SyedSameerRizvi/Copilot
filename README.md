# Demo Bank Copilot (POC)

An AI copilot for Pakistani bank call-center agents. A simulated Urdu/English call plays as a live transcript while the copilot fetches the caller from the bank database, shows their security question, checks the answer, and shows the request, eligibility and policy. The agent makes every decision. All data is fake.

## Run (Windows, PowerShell)

```powershell
python -m venv .venv; .venv\Scripts\pip install -r requirements.txt
copy .env.example .env      # then put your Groq key in LLM_API_KEY
.venv\Scripts\uvicorn app.main:app --reload
```

Open http://localhost:8000, pick a scenario and press **Start call**.

## Switch to OpenAI

Edit `.env` only, with no code change:

```
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=<your OpenAI key>
LLM_MODEL=<a current GPT mini model>
```

## Reset the data

Delete `data/bank.db`. It is rebuilt from `data/customers.json` on the next start. Saved calls are in `calls/`.

## Tests

```powershell
.venv\Scripts\python -m pytest
```
