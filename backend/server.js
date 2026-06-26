import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

import { DaytonaClient } from './daytona.js';
import { createTestRun, getTestRun, updateTestRunStatus } from './telemetry.js';
import { startAttackSimulation, stopAttackSimulation } from './attack.js';
import { analyzeIncident } from './ai.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../.env') });

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Serve static frontend build if available
const frontendBuild = path.join(__dirname, '../frontend/dist');
import { existsSync } from 'fs';
if (existsSync(frontendBuild)) {
  app.use(express.static(frontendBuild));
  console.log(`📦 Serving frontend build from ${frontendBuild}`);
}

// Initialize Daytona integration client
const daytonaClient = new DaytonaClient();

// Map of testRunId -> { sandboxInstance, previewUrl }
const activeSandboxes = new Map();

// GET /health - Check backend status
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    env: {
      nodeEnv: process.env.NODE_ENV,
      port: PORT,
      daytonaConfigured: !!process.env.DAYTONA_API_KEY,
      geminiConfigured: !!process.env.GEMINI_API_KEY
    }
  });
});

// 4.1 CREATE TEST RUN
// POST /api/test/run
app.post('/api/test/run', (req, res) => {
  const { target, attackProfile } = req.body;
  
  if (!target || !attackProfile) {
    return res.status(400).json({ error: 'Missing target or attackProfile parameters' });
  }

  // Generate unique run ID
  const testRunId = `run_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  
  // Create state record immediately
  createTestRun(testRunId, target, attackProfile);

  // Trigger Daytona sandbox orchestration asynchronously
  daytonaClient.createAndDeploySandbox(testRunId)
    .then((deployResult) => {
      // Save active sandbox instance
      activeSandboxes.set(testRunId, {
        sandboxInstance: deployResult.sandboxInstance,
        previewUrl: deployResult.previewUrl
      });

      // Update state in telemetry
      updateTestRunStatus(testRunId, 'running', {
        sandboxId: deployResult.sandboxId,
        previewUrl: deployResult.previewUrl
      });

      // Automatically trigger the attack simulation (defaults to 'low' intensity)
      startAttackSimulation(testRunId, deployResult.previewUrl, 'low');
    })
    .catch((err) => {
      console.error(`[Server] Error deploying sandbox for Run ${testRunId}:`, err);
      updateTestRunStatus(testRunId, 'error', {
        errorReason: err.message || 'Sandbox Deployment Failed'
      });
    });

  // Respond immediately with the run identifier
  res.status(201).json({
    testRunId,
    instances: ['A']
  });
});

// 4.2 START / MODIFY ATTACK SIMULATION
// POST /api/test/:id/attack
app.post('/api/test/:id/attack', (req, res) => {
  const testRunId = req.params.id;
  const { intensity } = req.body;

  const run = getTestRun(testRunId);
  if (!run) {
    return res.status(404).json({ error: `Test run ${testRunId} not found` });
  }

  if (run.status !== 'running') {
    return res.status(400).json({ error: `Test run is in status '${run.status}', must be 'running' to change attack configuration.` });
  }

  const validIntensities = ['low', 'medium', 'high'];
  const finalIntensity = validIntensities.includes(intensity) ? intensity : 'low';

  // Stop previous simulation
  stopAttackSimulation(testRunId);

  // Update configuration in state
  run.intensity = finalIntensity;

  // Restart simulation with new settings
  startAttackSimulation(testRunId, run.previewUrl, finalIntensity);

  res.status(200).json({
    status: 'running',
    intensity: finalIntensity,
    eventsGenerated: run.events.length
  });
});

// 4.3 TELEMETRY STREAM / METRICS RETRIEVAL
// GET /api/test/:id/telemetry
app.get('/api/test/:id/telemetry', (req, res) => {
  const testRunId = req.params.id;
  const run = getTestRun(testRunId);

  if (!run) {
    return res.status(404).json({ error: `Test run ${testRunId} not found` });
  }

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

// 4.4 AI INCIDENT ANALYSIS
// POST /api/test/:id/analyze
app.post('/api/test/:id/analyze', async (req, res) => {
  const testRunId = req.params.id;
  const run = getTestRun(testRunId);

  if (!run) {
    return res.status(404).json({ error: `Test run ${testRunId} not found` });
  }

  const sandboxInfo = activeSandboxes.get(testRunId);
  if (!sandboxInfo) {
    return res.status(400).json({ error: `Active sandbox instance not found for run ${testRunId}` });
  }

  updateTestRunStatus(testRunId, 'analyzing');

  try {
    // 1. Fetch live application logs from the Daytona sandbox container
    const logs = await daytonaClient.fetchLogs(sandboxInfo.sandboxInstance);
    
    // 2. Call Gemini AI to analyze metrics + logs
    const aiReport = await analyzeIncident(run.attackProfile, run.metrics, logs);

    // 3. Save report and complete status
    run.aiReport = aiReport;
    updateTestRunStatus(testRunId, 'running'); // Keep running so user can view/interact or stop manually

    res.status(200).json(aiReport);
  } catch (error) {
    console.error(`[Server] AI Analysis failed for Run ${testRunId}:`, error);
    updateTestRunStatus(testRunId, 'running');
    res.status(500).json({ error: 'AI Analysis failed', details: error.message });
  }
});

// 4.5 STOP / DESTROY TEST RUN
// POST /api/test/:id/stop
app.post('/api/test/:id/stop', async (req, res) => {
  const testRunId = req.params.id;
  const run = getTestRun(testRunId);

  if (!run) {
    return res.status(404).json({ error: `Test run ${testRunId} not found` });
  }

  console.log(`[Server] Stopping test run ${testRunId}...`);
  
  // 1. Stop the attack simulator interval
  stopAttackSimulation(testRunId);

  // 2. Retrieve and delete the Daytona sandbox
  const sandboxInfo = activeSandboxes.get(testRunId);
  if (sandboxInfo) {
    try {
      await daytonaClient.destroySandbox(sandboxInfo.sandboxInstance);
      activeSandboxes.delete(testRunId);
    } catch (err) {
      console.error(`[Server] Failed to clean up sandbox for run ${testRunId}:`, err);
    }
  }

  // 3. Mark run as stopped in telemetry store
  updateTestRunStatus(testRunId, 'stopped', {
    stoppedAt: new Date().toISOString()
  });

  res.status(200).json({
    status: 'stopped'
  });
});

// Catch-all: Serve React frontend for non-API routes (SPA routing)
if (existsSync(frontendBuild)) {
  app.get('*', (req, res) => {
    res.sendFile(path.join(frontendBuild, 'index.html'));
  });
}

// Start listening
app.listen(PORT, () => {
  console.log(`🚀 Sandbox Sentinel Backend listening on port ${PORT}`);
});
