========================================================
🛡️ SANDBOX SENTINEL — FULL HACKATHON TECHNICAL PLAN
========================================================

PROJECT SUMMARY:
A security simulation platform that spins up isolated Daytona sandboxes,
runs controlled attack simulations (flood, fuzz, stress), collects telemetry,
and uses an AI agent (Lovable API) to generate real-time + post-incident analysis.

CORE OUTPUT:

- Live dashboard showing system under attack
- Real-time telemetry stream
- AI-generated incident report
- Fully deployed web app (live URL)

========================================================

1. # SYSTEM ARCHITECTURE

Frontend (Next.js Dashboard)
↓
Backend API (Node.js / Express)
↓
Daytona MCP Server (Sandbox Orchestration Layer)
↓
Daytona Sandboxes (Full-stack app instances)
↓
Attack Simulation Engine (Request generator)
↓
Telemetry Collector (logs + metrics)
↓
AI Incident Analyzer (Lovable API)
↓
Dashboard Visualization

======================================================== 2. DAYTONA MCP INTEGRATION LAYER
========================================================

PURPOSE:
Use Daytona MCP server to manage sandbox lifecycle.

FUNCTIONS USED:

- create_sandbox()
- deploy_container()
- run_command()
- get_logs()
- destroy_sandbox()

ABSTRACTION WRAPPER:

class DaytonaClient {
createInstance(config)
deployApp(instanceId, source)
runCommand(instanceId, cmd)
fetchLogs(instanceId)
destroyInstance(instanceId)
}

======================================================== 3. ENVIRONMENT VARIABLES (.ENV FILE)
========================================================

CREATE FIRST BEFORE ANY CODE:

---

## .env

# DAYTONA CONFIG

DAYTONA_API_KEY=your_daytona_api_key_here
DAYTONA_BASE_URL=https://api.daytona.io

# DAYTONA MCP SERVER (optional local/dev)

DAYTONA_MCP_SERVER_URL=http://localhost:XXXX

# LOVABLE AI API

LOVABLE_API_KEY=your_lovable_api_key_here
LOVABLE_API_URL=https://api.lovable.ai

# BACKEND

PORT=3001
NODE_ENV=development

========================================================
INITIAL COMMIT RULE:
========================================================

Commit after .env creation:

chore: initial environment configuration with API placeholders

THEN ASK USER:
→ “Please provide Daytona API key and Lovable API key to continue”

DO NOT PROCEED WITHOUT KEYS.

======================================================== 4. BACKEND API DESIGN
========================================================

BASE PATH:
/api

---

## 4.1 CREATE TEST RUN

POST /api/test/run

BODY:
{
"target": "dummy | url | repo",
"attackProfile": "basic | fuzz | stress"
}

RESPONSE:
{
"testRunId": "abc123",
"instances": ["A", "B"]
}

---

## 4.2 START ATTACK SIMULATION

POST /api/test/:id/attack

BODY:
{
"intensity": "low | medium | high"
}

RESPONSE:
{
"status": "running",
"eventsGenerated": 120
}

---

## 4.3 TELEMETRY STREAM

GET /api/test/:id/telemetry

RESPONSE:
{
"requests": 120,
"failures": 23,
"avgLatency": 340,
"events": []
}

---

## 4.4 AI INCIDENT ANALYSIS

POST /api/test/:id/analyze

RESPONSE:
{
"summary": "",
"rootCause": "",
"vulnerabilities": [],
"severity": "High",
"recommendations": []
}

---

## 4.5 STOP TEST

POST /api/test/:id/stop

======================================================== 5. ATTACK SIMULATION ENGINE
========================================================

SIMULATED (SAFE) SECURITY LOADS ONLY:

A. Request Flood

- 50–200 requests/sec

B. Route Fuzzing
Targets:

- /
- /api/login
- /api/data
- /admin
- random endpoints

C. Payload Injection (safe)

- malformed JSON
- unexpected fields

D. Latency Stress

- delayed request bursts

OUTPUT COLLECTED:

- status codes
- latency
- errors
- endpoint failures

======================================================== 6. TELEMETRY FORMAT
========================================================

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

======================================================== 7. AI INCIDENT ANALYZER (LOVABLE PROMPT)
========================================================

SYSTEM ROLE:
You are a cybersecurity incident analyst.

CONTEXT:
Sandboxed web app under simulated attack.

INPUT:

- Attack type
- Logs
- Metrics

TASK:

1. Explain what happened
2. Identify broken components
3. Root cause analysis
4. Security vulnerabilities
5. Fix recommendations
6. Severity rating

OUTPUT FORMAT:

- Summary
- Root Cause
- Vulnerabilities
- Severity
- Recommendations

======================================================== 8. BACKEND MODULES
========================================================

8.1 Attack Engine

- Generates requests
- Random routes
- Payload fuzzing

  8.2 Telemetry Collector

- stores logs
- calculates metrics
- groups by testRunId

  8.3 AI Analyzer

- sends logs to Lovable API
- parses response
- returns structured report

======================================================== 9. CHECKPOINT SYSTEM (MANDATORY BUILD FLOW)
========================================================

NO STEP CAN CONTINUE WITHOUT PASSING CHECKPOINT.

---

## CHECKPOINT 1 — BACKEND SETUP

- Express server running
- /health endpoint works
- dotenv loaded

PASS CRITERIA:
✔ Server runs locally

---

## CHECKPOINT 2 — DAYTONA INTEGRATION

- Create sandbox
- Deploy dummy app
- Run command inside sandbox

PASS CRITERIA:
✔ sandbox responds successfully

---

## CHECKPOINT 3 — DUMMY APP DEPLOYMENT (REQUIRED)

Endpoints:

- /
- /api/login
- /api/test
- /admin

PASS CRITERIA:
✔ app is reachable inside Daytona

---

## CHECKPOINT 4 — ATTACK ENGINE

- request flooding working
- fuzzing enabled

PASS CRITERIA:
✔ telemetry logs generated

---

## CHECKPOINT 5 — TELEMETRY SYSTEM

- logs stored per run
- retrievable via API

PASS CRITERIA:
✔ structured JSON output

---

## CHECKPOINT 6 — AI ANALYSIS

- send logs to Lovable API
- receive incident report

PASS CRITERIA:
✔ meaningful security report generated

---

## CHECKPOINT 7 — FRONTEND DASHBOARD

- 3-panel layout implemented
- live telemetry streaming
- AI panel updates

PASS CRITERIA:
✔ full flow works end-to-end

---

## CHECKPOINT 8 — DEPLOYMENT

- backend deployed (Render/Railway)
- frontend deployed (Vercel)
- Daytona sandbox accessible

PASS CRITERIA:
✔ public live URL works

======================================================== 10. FRONTEND UI ARCHITECTURE (DASHBOARD)
========================================================

LAYOUT:

LEFT PANEL:

- Start/Stop test
- attack config
- instance selection

CENTER PANEL:

- live telemetry stream
- request logs
- system metrics

RIGHT PANEL:

- AI incident analysis
- vulnerabilities
- severity
- recommendations

======================================================== 11. DUMMY APP DECISION (IMPORTANT)
========================================================

YES — YOU MUST CREATE A DUMMY APP.

WHY:

- ensures predictable demo
- guarantees attack surface exists
- avoids dependency on external URLs

DUMMY APP FEATURES:

- /api/login
- /api/test
- /admin
- /api/data

======================================================== 12. DEMO FLOW
========================================================

1. User clicks "Start Test"
2. Daytona spins sandbox instance
3. Dummy app deployed
4. Attack simulation begins
5. Telemetry streams live
6. System shows degradation
7. AI generates incident report
8. Dashboard displays full analysis

======================================================== 13. WHY THIS PROJECT WINS
========================================================

✔ Real sandbox execution (Daytona)
✔ Security + AI intersection
✔ Live system observability
✔ Clear incident storytelling
✔ Strong visual dashboard UX
✔ Feels like real SOC tool

========================================================
END OF FULL PLAN
========================================================
