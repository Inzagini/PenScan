import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';

import { createTestRun, getTestRun, updateTestRunStatus } from './telemetry.js';
import { startAttackSimulation, stopAttackSimulation } from './attack.js';
import { analyzeIncident } from './ai.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../.env') });

const app = express();
const PORT = process.env.PORT || 3001;

// The dummy app is a fixed, already-deployed sandbox — no dynamic creation needed
const DUMMY_APP_URL = process.env.DUMMY_APP_URL || 'http://localhost:8080';

app.use(cors());
app.use(express.json());

// Serve static frontend build if available (same-origin deployment)
const frontendBuild = path.join(__dirname, '../frontend/dist');
if (existsSync(frontendBuild)) {
  app.use(express.static(frontendBuild));
  console.log(`📦 Serving frontend build from ${frontendBuild}`);
}

// GET /health
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    dummyAppUrl: DUMMY_APP_URL,
    env: {
      nodeEnv: process.env.NODE_ENV,
      port: PORT,
      daytonaConfigured: !!process.env.DAYTONA_API_KEY,
      geminiConfigured: !!process.env.GEMINI_API_KEY
    }
  });
});

// ── POST /api/test/run ───────────────────────────────────────────────────────
// Start a new test run against either the fixed dummy app or a custom target URL.
app.post('/api/test/run', async (req, res) => {
  const { target, attackProfile, targetUrl: customTargetUrl } = req.body;

  if (!target || !attackProfile) {
    return res.status(400).json({ error: 'Missing target or attackProfile' });
  }

  const testRunId = `run_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  // Resolve the actual URL to attack
  let resolvedTargetUrl;
  if (customTargetUrl) {
    // Custom URL provided by user — normalise (strip trailing slash)
    resolvedTargetUrl = customTargetUrl.replace(/\/$/, '');
  } else {
    // Default: built-in dummy app
    resolvedTargetUrl = DUMMY_APP_URL;
  }

  // Check target is reachable first
  try {
    const checkUrl = customTargetUrl ? resolvedTargetUrl : `${resolvedTargetUrl}/api/test`;
    const check = await fetch(checkUrl, { signal: AbortSignal.timeout(6000) });
    // For custom targets we accept any HTTP response (even 4xx) — just needs to connect
    if (!customTargetUrl && !check.ok) throw new Error(`Dummy app returned HTTP ${check.status}`);
  } catch (err) {
    return res.status(503).json({
      error: 'Target app unreachable',
      details: `Cannot reach ${resolvedTargetUrl} — ${err.message}`
    });
  }

  // Create the run record and mark it as running
  createTestRun(testRunId, target, attackProfile);
  updateTestRunStatus(testRunId, 'running', {
    sandboxId: customTargetUrl ? 'custom-target' : 'persistent-dummy-sandbox',
    previewUrl: resolvedTargetUrl
  });

  // Kick off run-once attack batch
  startAttackSimulation(testRunId, resolvedTargetUrl, 'low');

  res.status(201).json({ testRunId, instances: ['A'], targetUrl: resolvedTargetUrl });
});


// ── POST /api/test/:id/attack ────────────────────────────────────────────────
// Change attack intensity on a running test.
app.post('/api/test/:id/attack', (req, res) => {
  const { id: testRunId } = req.params;
  const { intensity } = req.body;

  const run = getTestRun(testRunId);
  if (!run) return res.status(404).json({ error: `Run ${testRunId} not found` });
  if (run.status !== 'running') {
    return res.status(400).json({ error: `Run is '${run.status}', must be 'running'` });
  }

  const validIntensities = ['low', 'medium', 'high'];
  const finalIntensity = validIntensities.includes(intensity) ? intensity : 'low';

  stopAttackSimulation(testRunId);
  run.intensity = finalIntensity;
  startAttackSimulation(testRunId, run.previewUrl, finalIntensity);

  res.status(200).json({ status: 'running', intensity: finalIntensity, eventsGenerated: run.events.length });
});

// ── GET /api/test/:id/telemetry ──────────────────────────────────────────────
app.get('/api/test/:id/telemetry', (req, res) => {
  const run = getTestRun(req.params.id);
  if (!run) return res.status(404).json({ error: `Run ${req.params.id} not found` });

  res.status(200).json({
    id: run.id,
    status: run.status,
    attackProfile: run.attackProfile,
    intensity: run.intensity,
    previewUrl: run.previewUrl,
    requests: run.metrics.totalRequests,
    failures: run.metrics.failedRequests,
    avgLatency: run.metrics.avgLatency,
    peakLatency: run.metrics.peakLatency,
    events: run.events,
    errorReason: run.errorReason,
    aiReport: run.aiReport
  });
});

// ── POST /api/test/:id/analyze ───────────────────────────────────────────────
// Run Gemini AI analysis using collected telemetry events (no sandbox log fetch needed).
app.post('/api/test/:id/analyze', async (req, res) => {
  const run = getTestRun(req.params.id);
  if (!run) return res.status(404).json({ error: `Run ${req.params.id} not found` });

  updateTestRunStatus(req.params.id, 'analyzing');

  try {
    // Build a log summary from collected telemetry events
    const logLines = run.events.slice(-100).map(e =>
      `[${e.timestamp}] ${e.method} ${e.route} → HTTP ${e.status} (${e.latency_ms}ms)${e.error ? ' ERROR: ' + e.error : ''}`
    ).join('\n');

    const aiReport = await analyzeIncident(run.attackProfile, run.metrics, logLines);
    run.aiReport = aiReport;
    updateTestRunStatus(req.params.id, 'running');

    res.status(200).json(aiReport);
  } catch (error) {
    console.error(`[Server] AI Analysis error:`, error);
    updateTestRunStatus(req.params.id, 'running');
    res.status(500).json({ error: 'AI Analysis failed', details: error.message });
  }
});

// ── POST /api/test/:id/stop ──────────────────────────────────────────────────
app.post('/api/test/:id/stop', (req, res) => {
  const run = getTestRun(req.params.id);
  if (!run) return res.status(404).json({ error: `Run ${req.params.id} not found` });

  stopAttackSimulation(req.params.id);
  updateTestRunStatus(req.params.id, 'stopped', { stoppedAt: new Date().toISOString() });

  res.status(200).json({ status: 'stopped' });
});

// ── Catch-all SPA routing ─────────────────────────────────────────────────────
if (existsSync(frontendBuild)) {
  app.get('*', (req, res) => {
    res.sendFile(path.join(frontendBuild, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`🚀 Sandbox Sentinel running on port ${PORT}`);
  console.log(`🎯 Dummy target: ${DUMMY_APP_URL}`);
});
