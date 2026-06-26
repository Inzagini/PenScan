========================================================
🛡️ PROJECT: Sandbox Sentinel (Daytona + AI Security Lab)
========================================================

GOAL:
Build a live platform that spins up isolated Daytona sandboxes,
runs simulated security attacks (load + fuzzing), collects logs,
and uses an AI agent to generate a real-time + post-attack incident report.

========================================================

1. # CORE ARCHITECTURE

Frontend (Next.js / Lovable UI)
↓
Backend API (Node.js / FastAPI)
↓
Daytona API (Sandbox Orchestration)
↓
Sandbox Instances (Full-stack web apps)
↓
Attack Simulator (Request Flood + Fuzzing Engine)
↓
Telemetry Collector (Logs + Metrics)
↓
AI Incident Analyzer (Lovable API / LLM)
↓
Results Dashboard (AI Report + Metrics)

======================================================== 2. DAYTONA USAGE (CRITICAL)
========================================================

Use Daytona to:

1. Create sandbox per test run:
   - Instance A: baseline app
   - Instance B: stress-tested app (optional)
   - Instance C: fuzzing-heavy variant (optional)

2. Deploy full-stack app inside sandbox:
   - Express / Next.js app
   - endpoints:
     / → homepage
     /api/test → normal API
     /api/login → vulnerable test endpoint
     /admin → fake sensitive route

3. Retrieve logs:
   - stdout logs
   - request logs
   - error logs

======================================================== 3. ATTACK SIMULATOR (MVP VERSION)
========================================================

Simulated security attacks (SAFE, NOT REAL HACKING):

A. Request Flood

- 50–200 rapid requests per second

B. Route Fuzzing

- Random hits to:
  /, /api/login, /api/data, /admin, /random

C. Invalid Payload Injection

- malformed JSON bodies
- unexpected fields

D. Latency Stress

- delayed request bursts

OUTPUT:

- status codes (200, 500, 404)
- latency per request
- error messages

======================================================== 4. TELEMETRY FORMAT
========================================================

Store all events as JSON:

{
"instance": "A",
"events": [
{
"route": "/api/login",
"method": "POST",
"status": 500,
"latency_ms": 1320,
"error": "TypeError: session undefined"
}
]
}

======================================================== 5. AI INCIDENT ANALYZER (LOVABLE / LLM)
========================================================

INPUT TO AI:

SYSTEM:
You are a security incident analyst.

CONTEXT:
This is a sandboxed web application under simulated attack.

ATTACK TYPES:

- Request flood
- Route fuzzing
- Invalid payload injection

LOGS:
{JSON telemetry data}

TASK:

1. Explain what happened
2. Identify what broke
3. Explain why it broke
4. Identify security weaknesses
5. Suggest fixes

OUTPUT FORMAT:

- Summary
- Root Cause
- Vulnerabilities Found
- Severity (Low/Medium/High/Critical)
- Recommendations

======================================================== 6. FRONTEND (MINIMAL MVP UI)
========================================================

## PAGE 1: Setup

[ Input: App URL / Repo ]
[ Button: Start Security Test ]

## PAGE 2: Running State

- "Spinning up Daytona sandbox..."
- "Running attack simulation..."
- live log stream (optional fake refresh)

## PAGE 3: Results Dashboard

Instance A:

- Status: OK / FAILED
- Avg latency
- Error count

Attack Summary:

- total requests
- failures
- peak latency

AI INCIDENT REPORT:

- Full LLM output

======================================================== 7. BACKEND API DESIGN
========================================================

POST /run-test

- creates Daytona sandbox
- deploys app
- runs attack simulator
- collects logs
- sends to AI
- returns final report

GET /status

- returns running progress

POST /analyze

- sends logs to AI
- returns incident report

======================================================== 8. 3-HOUR BUILD PLAN
========================================================

HOUR 1:

- Setup Daytona API integration
- Create sandbox
- Deploy simple Express app
- Verify endpoints work

HOUR 2:

- Build attack simulator script
- Implement request flooding + fuzzing
- Collect logs into JSON format

HOUR 3:

- Connect AI analysis (Lovable API)
- Build simple frontend dashboard
- Deploy live URL (Vercel / Lovable / Daytona public)

======================================================== 9. DEMO FLOW (WHAT YOU SHOW JUDGES)
========================================================

1. User clicks "Start Security Test"
2. Daytona spins up sandbox app
3. Attack simulation begins (requests flood system)
4. Logs accumulate in real time
5. AI analyzes logs
6. Dashboard shows:
   - what broke
   - why it broke
   - security risks
   - fix recommendations

======================================================== 10. WHY THIS WINS
========================================================

✔ Real sandboxed execution (Daytona)
✔ Security + AI intersection
✔ Observable system failure under stress
✔ AI-generated incident reports (very impressive)
✔ Live deployable demo in browser

========================================================
END OF PLAN
========================================================
