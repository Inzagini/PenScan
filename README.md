# 🛡️ Sandbox Sentinel

**Sandbox Sentinel** is a live security simulation and analysis platform that spins up isolated **Daytona** sandboxes, runs controlled attack simulations (load stress, route fuzzing, SQL injection), collects real-time container metrics/telemetry, and utilizes **Gemini 2.5 Flash** for automated cybersecurity forensics and incident reporting.

Built for the Hackathon, this platform demonstrates the intersection of isolated cloud sandboxing, live system observability, and agentic AI response.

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

## 🚀 Quick Start Guide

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

---

## ☁️ Daytona Cloud Deployment

You can deploy the entire stack (both the main Sentinel application and the vulnerable target app) directly into persistent Daytona Cloud sandboxes.

### 1. Initial Cloud Deployment
To deploy both applications from scratch:
```bash
node backend/deploy_to_daytona.js
```
This script will:
* Authenticate with the Daytona Cloud API using your `.env` keys.
* Create a sandbox for the target vulnerable app, build it, run it, and export its public preview URL.
* Create a sandbox for the Sandbox Sentinel dashboard, upload the pre-built frontend (`frontend/dist`) and backend, configure `.env` variables inside it, launch the server, and export the dashboard public preview URL.
* Save the sandbox configuration details to `deployment.json`.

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

## 🛠️ Simulation Details & Vectors

### A. Attack Vector Profiles
- **API Route Fuzzing:** Hits random paths (`/`, `/api/test`, `/admin`, `/nonexistent`) and sends malformed/injection JSON bodies to `/api/login` (such as SQL injection string: `' OR '1'='1`).
- **Latency Stress:** Floods requests to `/api/data` with varying latency parameters to exhaust thread pools and simulate server degradation.
- **Basic Load Test:** Standard baseline load of normal GET/POST requests.

### B. Live SOC Telemetry
The dashboard shows:
- **Total Requests:** Volume of requests generated during the simulation.
- **Failures:** Requests that returned HTTP 4xx/5xx errors or connection timeouts.
- **Latency Chart:** SVG bar chart updating in real-time, showing latency metrics for the last 24 requests.
- **Live Traffic Logs:** Raw log entries displaying method, endpoint, status, response time, and exception traces.

### C. AI Forensics (Gemini 2.5 Flash)
Upon requesting an AI Incident Analysis, the backend fetches the internal logs of the sandbox (`cat app.log`) and sends them along with system metrics to Gemini. Gemini returns a structured JSON report mapping:
1. **Executive Summary:** Overview of the incident.
2. **Root Cause Analysis:** Technical explanation of what broke and why.
3. **Vulnerabilities Found:** Correlated vulnerabilities (e.g. Unhandled TypeError Exception).
4. **Severity Rating:** Low, Medium, High, or Critical.
5. **Actionable Recommendations:** Remediations to secure the target application.

---

## 🔒 Security & Sandbox Isolation
All simulations run inside fully containerized, ephemeral sandboxes managed by Daytona. When the operator clicks **Stop & Tear Down**, the platform halts the attack generation, contacts Daytona to delete the sandbox instance, and wipes active memory states, leaving no trace.
