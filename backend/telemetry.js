// In-memory telemetry storage for Hackathon MVP
const testRuns = new Map();

export function createTestRun(testRunId, target, attackProfile) {
  const run = {
    id: testRunId,
    status: 'deploying', // deploying, running, analyzing, stopped, error
    target,
    attackProfile,
    intensity: 'low',
    sandboxId: null,
    previewUrl: null,
    startedAt: new Date().toISOString(),
    stoppedAt: null,
    events: [],
    metrics: {
      totalRequests: 0,
      failedRequests: 0,
      avgLatency: 0,
      peakLatency: 0
    },
    errorReason: null,
    aiReport: null
  };
  testRuns.set(testRunId, run);
  return run;
}

export function getTestRun(testRunId) {
  return testRuns.get(testRunId);
}

export function updateTestRunStatus(testRunId, status, extra = {}) {
  const run = testRuns.get(testRunId);
  if (run) {
    run.status = status;
    Object.assign(run, extra);
  }
  return run;
}

export function addTelemetryEvent(testRunId, event) {
  const run = testRuns.get(testRunId);
  if (!run) return;

  const telemetryEvent = {
    timestamp: new Date().toISOString(),
    route: event.route || event.url || '/',
    method: event.method || 'GET',
    status: event.status || 200,
    latency_ms: event.latency_ms || 0,
    error: event.error || null
  };

  run.events.push(telemetryEvent);

  // Recalculate metrics on the fly
  const count = run.events.length;
  let totalLatency = 0;
  let failures = 0;
  let peak = 0;

  for (const e of run.events) {
    totalLatency += e.latency_ms;
    // Only count real failures:
    //   5xx = server-side crash/error
    //   503 with an error message = connection refused / timeout from our catch block
    // NOT failures: 404 (endpoint missing), 401/403 (auth working), 400 (bad input rejected)
    const isServerError = e.status >= 500;
    const isConnectionFailure = e.status === 503 && !!e.error;
    if (isServerError || isConnectionFailure) {
      failures++;
    }
    if (e.latency_ms > peak) {
      peak = e.latency_ms;
    }
  }

  run.metrics = {
    totalRequests: count,
    failedRequests: failures,
    avgLatency: Math.round(totalLatency / count),
    peakLatency: peak
  };

  return run;
}
