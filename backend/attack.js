import { addTelemetryEvent, getTestRun } from './telemetry.js';

// Store active simulation intervals/loops by testRunId
const activeAttacks = new Map();

// Helper to pick a random item from array
const randomChoice = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Payloads for route fuzzing and payload injection
const FUZZ_PAYLOADS = [
  { body: {}, query: '', desc: 'Empty body' },
  { body: { username: 'admin' }, query: '', desc: 'Missing password' },
  { body: { password: 'pass' }, query: '', desc: 'Missing username' },
  { body: { username: 'admin', password: "' OR '1'='1" }, query: '', desc: 'SQL Injection attempt' },
  { body: { username: 'admin', password: "admin' --" }, query: '', desc: 'SQL Injection alternate' },
  { body: { username: 'admin', password: 'password123' }, query: 'crash=true', desc: 'Query crash flag' },
  { body: null, query: '', malformed: true, desc: 'Malformed JSON payload' }
];

const FUZZ_ROUTES = [
  { path: '/', method: 'GET' },
  { path: '/api/test', method: 'GET' },
  { path: '/admin', method: 'GET' },
  { path: '/api/data', method: 'GET' },
  { path: '/nonexistent-route', method: 'GET' },
  { path: '/api/login', method: 'POST' }
];

export async function startAttackSimulation(testRunId, targetUrl, intensity = 'low') {
  if (activeAttacks.has(testRunId)) {
    return;
  }

  // Map intensity to total request count (run-once batch)
  let totalRequests = 50;
  let intervalMs = 200; // 5 req/s
  if (intensity === 'medium') { totalRequests = 150; intervalMs = 50; }  // 20 req/s
  if (intensity === 'high')   { totalRequests = 300; intervalMs = 20; }  // 50 req/s

  console.log(`🔥 Starting run-once attack (${totalRequests} requests) on ${targetUrl} for Run ${testRunId} (intensity: ${intensity})`);

  const run = getTestRun(testRunId);
  const attackProfile = run?.attackProfile || 'basic';

  // Use an AbortController so stopAttackSimulation can cancel mid-run
  const abortController = new AbortController();
  activeAttacks.set(testRunId, abortController);

  // Run asynchronously so we don't block the HTTP response
  (async () => {
    for (let i = 0; i < totalRequests; i++) {
      if (abortController.signal.aborted) break;

      // Check if run was externally stopped
      const currentRun = getTestRun(testRunId);
      if (!currentRun || currentRun.status === 'stopped' || currentRun.status === 'error') break;

      let routeInfo = { path: '/', method: 'GET' };
      let requestOptions = {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
      };

      if (attackProfile === 'stress') {
        const useDelay = Math.random() > 0.3;
        routeInfo = {
          path: useDelay ? `/api/data?delay=${Math.floor(Math.random() * 800) + 200}` : '/api/data',
          method: 'GET'
        };
      } else if (attackProfile === 'fuzz') {
        routeInfo = randomChoice(FUZZ_ROUTES);
        if (routeInfo.path === '/api/login') {
          const payload = randomChoice(FUZZ_PAYLOADS);
          routeInfo.path += payload.query ? `?${payload.query}` : '';
          requestOptions.method = 'POST';
          if (payload.malformed) {
            requestOptions.body = '{"username": "admin",';
          } else if (payload.body) {
            requestOptions.body = JSON.stringify(payload.body);
          }
        } else if (routeInfo.path === '/admin') {
          if (Math.random() > 0.9) {
            requestOptions.headers['Authorization'] = 'Bearer jwt_admin_sentinel_token_abc';
          }
        }
      } else {
        const r = Math.random();
        if (r < 0.6) {
          routeInfo = { path: '/api/test', method: 'GET' };
        } else if (r < 0.8) {
          routeInfo = { path: '/', method: 'GET' };
        } else {
          routeInfo = { path: '/api/login', method: 'POST' };
          requestOptions.body = JSON.stringify({ username: 'guest', password: 'pwd' });
        }
      }

      const start = Date.now();
      try {
        const url = `${targetUrl}${routeInfo.path}`;
        const res = await fetch(url, {
          ...requestOptions,
          signal: AbortSignal.timeout(5000)
        });

        const latency = Date.now() - start;
        let error = null;

        if (!res.ok) {
          const bodyText = await res.text().catch(() => '');
          try {
            const parsed = JSON.parse(bodyText);
            error = parsed.error || parsed.message || `HTTP ${res.status}`;
          } catch {
            error = `HTTP ${res.status}: ${bodyText.substring(0, 100)}`;
          }
        }

        addTelemetryEvent(testRunId, {
          route: routeInfo.path.split('?')[0],
          method: requestOptions.method,
          status: res.status,
          latency_ms: latency,
          error
        });
      } catch (err) {
        addTelemetryEvent(testRunId, {
          route: routeInfo.path.split('?')[0],
          method: requestOptions.method,
          status: 503,
          latency_ms: Date.now() - start,
          error: err.message || 'Connection Timeout'
        });
      }

      // Pace the requests
      if (!abortController.signal.aborted) {
        await new Promise(resolve => setTimeout(resolve, intervalMs));
      }
    }

    // Auto-stop when batch is done (unless externally stopped already)
    activeAttacks.delete(testRunId);
    const finalRun = getTestRun(testRunId);
    if (finalRun && finalRun.status === 'running') {
      const { updateTestRunStatus } = await import('./telemetry.js');
      updateTestRunStatus(testRunId, 'stopped', { stoppedAt: new Date().toISOString() });
      console.log(`✅ Run-once batch complete for Run ${testRunId}. Auto-stopped.`);
    }
  })();
}

export function stopAttackSimulation(testRunId) {
  const controller = activeAttacks.get(testRunId);
  if (controller) {
    controller.abort();
    activeAttacks.delete(testRunId);
    console.log(`🛑 Stopped attack simulation for Run ${testRunId}`);
  }
}

