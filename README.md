# 🛡️ Sandbox Sentinel

**Sandbox Sentinel** is a live cybersecurity simulation, telemetry, and automated forensics dashboard. It utilizes **Daytona Cloud Sandboxes** to spin up isolated web applications (either a built-in vulnerable target app or custom external endpoints/Docker images), subjects them to controlled security simulations (load testing, route fuzzing, SQL injection, Command Injection, and Directory Traversal), collects real-time container metrics, and leverages the **Gemini 2.5 Flash** cognitive engine to generate post-incident security forensics reports.

Built as an end-to-end security observability platform, Sandbox Sentinel demonstrates the intersection of cloud sandbox orchestration, live system telemetry, and agentic AI incident response.

---

## 🏗️ System Architecture

```mermaid
graph TD
    User([User / Operator]) -->|Configures & Starts| Frontend[React Dashboard]
    Frontend -->|REST API| Backend[Node.js / Express Backend]
    Backend -->|Daytona SDK| DaytonaCloud[Daytona Cloud API]
    DaytonaCloud -->|Spins Up Container| Sandbox[Isolated Node/Alpine Sandbox]
    Backend -->|Uploads & Runs| DummyApp[Vulnerable Express App]
    Backend -->|Attack Simulation| AttackEngine[Fuzz/Stress Generator]
    AttackEngine -->|Traffic Load| DummyApp
    DummyApp -->|Container Logs| Telemetry[SOC Telemetry Stream]
    Telemetry -->|Polls Metrics| Frontend
    Frontend -->|Request AI Response| Backend
    Backend -->|Retrieves Live Logs| Sandbox
    Backend -->|Generates Forensics| Gemini[Gemini 2.5 Flash]
    Gemini -->|Structured Report| Frontend
```

---

## 🚀 Key Features

- **Isolated Sandboxing**: Every simulation runs inside ephemeral or persistent containerized sandboxes managed via the Daytona SDK.
- **Dual Target Configuration**:
  - **🎯 Built-in Dummy App**: A vulnerable Express application running inside Daytona containing real coding weaknesses.
  - **🌐 Custom Target**: Operators can input a public URL or supply a Docker container image to pentest custom environments.
- **Intelligent Attack Generator**:
  - **Fuzzing Profile**: Iterates through an ordered list of unique routes and payload combinations exactly once per pass without redundant duplicates.
  - **Stress Profile**: Floods latency-sensitive endpoints to evaluate performance degradation.
- **Real-time SOC Telemetry**: Streaming updates of response metrics, average latencies, and transaction events (with HTTP `4xx` client responses categorized as acceptable green indicators, while server-side `5xx` errors and connection timeouts display in alert red).
- **Scrollable AI Incident Forensics Panel**: Generates structured reports via Gemini covering:
  - Executive Summary
  - Root Cause Analysis
  - Vulnerabilities Found
  - Severity Rating (Low/Medium/High/Critical)
  - Actionable Recommendations

---

## 🛠️ Security Simulation Vectors

### A. Attack Vector Profiles

- **API Route Fuzzing**: Probes standard endpoints (`/`, `/api/test`, `/admin`, etc.) and injects standard payloads:
  - **SQL Injection**: Tests `' OR '1'='1` and SQL comment sequences on `/api/login`.
  - **Cross-Site Scripting (XSS)**: Injects script tags.
  - **Command Injection**: Attempts shell execution on `/api/execute?cmd=...`.
  - **Directory Traversal**: Probes local file inclusions on `/api/files?file=...` (e.g. `../../../../etc/passwd`).
- **Latency Stress**: Bursts requests to `/api/data` with variable delays to test thread-pool exhaustion.
- **Basic Load Test**: Standard GET/POST smoke test rotation.

### B. Vulnerability Pitfalls Modeled

- Unhandled parameter exceptions (triggering `TypeErrors`).
- Direct shell execution (`child_process.exec`) without query input validation.
- File-system operations without path resolution checks.
- SQL string concatenations in authorization controllers.

---

## ☁️ Daytona Cloud Deployment

You can deploy the entire stack (both the main Sentinel application and the vulnerable target app) directly into persistent Daytona Cloud sandboxes.

### 1. Initial Cloud Deployment

To deploy both applications from scratch:

```bash
node backend/deploy_to_daytona.js
```

This script will:

- Authenticate with the Daytona Cloud API using your `.env` keys.
- Create a sandbox for the target vulnerable app, build it, run it, and export its public preview URL.
- Create a sandbox for the Sandbox Sentinel dashboard, upload the pre-built frontend (`frontend/dist`) and backend, configure `.env` variables inside it, launch the server, and export the dashboard public preview URL.
- Save the sandbox configuration details to `deployment.json`.

### 2. Redeploying Updates

If you make modifications to the source code or frontend and want to update the running Daytona Sandbox without creating new sandboxes:

1. Rebuild the frontend locally:
   ```bash
   cd frontend
   npm run build
   cd ..
   ```
2. Redeploy the updated backend code and built frontend to the existing sandbox:
   ```bash
   node backend/redeploy_sentinel.js
   ```

---

## 🚀 Local Quick Start Guide

### Prerequisites

- Node.js (v18+)
- Daytona Account & API Key
- Gemini API Key (Google AI Studio)

### 1. Environment Setup

Create a `.env` file at the project root containing your API credentials:

```env
# DAYTONA CONFIG
DAYTONA_API_KEY=your_daytona_api_key_here
DAYTONA_BASE_URL=https://app.daytona.io/api

# GEMINI AI API
GEMINI_API_KEY=your_gemini_api_key_here

# BACKEND
PORT=3001
NODE_ENV=development
```

### 2. Install and Run the Backend API

```bash
cd backend
npm install
npm start
```

The backend server will run on `http://localhost:3001`. You can test health check at `http://localhost:3001/health`.

### 3. Install and Run the Frontend Dashboard

```bash
cd ../frontend
npm install
npm run dev
```

Open `http://localhost:5173` (or the printed port) in your browser.
