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

export function startAttackSimulation(testRunId, targetUrl, intensity = 'low') {
  if (activeAttacks.has(testRunId)) {
    return;
  }

  console.log(`🔥 Starting attack simulation on ${targetUrl} for Run ${testRunId} (intensity: ${intensity})`);

  // Map intensity to request rate (requests per second)
  let requestsPerSec = 5;
  if (intensity === 'medium') requestsPerSec = 20;
  if (intensity === 'high') requestsPerSec = 50;

  const intervalMs = Math.round(1000 / requestsPerSec);
  const run = getTestRun(testRunId);
  const attackProfile = run?.attackProfile || 'basic';

  const sendRequest = async () => {
    // If the run has been stopped or modified, break out
    const currentRun = getTestRun(testRunId);
    if (!currentRun || currentRun.status !== 'running') {
      stopAttackSimulation(testRunId);
      return;
    }

    let routeInfo = { path: '/', method: 'GET' };
    let requestOptions = {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' }
    };
    let payloadDesc = 'Normal request';

    // Tailor request profile
    if (attackProfile === 'stress') {
      // Stress: rapid requests to latency-prone endpoint
      // Simulate heavy load and response degradation
      const useDelay = Math.random() > 0.3; // 70% chance of calling with latency delay
      routeInfo = { 
        path: useDelay ? `/api/data?delay=${Math.floor(Math.random() * 800) + 200}` : '/api/data', 
        method: 'GET' 
      };
      payloadDesc = 'Stress test latency burst';
    } else if (attackProfile === 'fuzz') {
      // Fuzz: hit random paths and send malformed payloads
      routeInfo = randomChoice(FUZZ_ROUTES);
      if (routeInfo.path === '/api/login') {
        const payload = randomChoice(FUZZ_PAYLOADS);
        routeInfo.path += payload.query ? `?${payload.query}` : '';
        requestOptions.method = 'POST';
        payloadDesc = `Fuzzing: ${payload.desc}`;

        if (payload.malformed) {
          requestOptions.body = '{"username": "admin",'; // Malformed JSON string
        } else if (payload.body) {
          requestOptions.body = JSON.stringify(payload.body);
        }
      } else if (routeInfo.path === '/admin') {
        // Randomly simulate authorization brute-forcing
        const addToken = Math.random() > 0.9;
        if (addToken) {
          requestOptions.headers['Authorization'] = 'Bearer jwt_admin_sentinel_token_abc';
          payloadDesc = 'Admin authorized access';
        } else {
          payloadDesc = 'Admin unauthorized access attempt';
        }
      }
    } else {
      // Basic: split between normal endpoints and occasional fuzz/stress
      const r = Math.random();
      if (r < 0.6) {
        routeInfo = { path: '/api/test', method: 'GET' };
      } else if (r < 0.8) {
        routeInfo = { path: '/', method: 'GET' };
      } else {
        routeInfo = { path: '/api/login', method: 'POST' };
        requestOptions.body = JSON.stringify({ username: 'guest', password: 'pwd' });
        payloadDesc = 'Basic guest login attempt';
      }
    }

    const start = Date.now();
    try {
      const url = `${targetUrl}${routeInfo.path}`;
      const res = await fetch(url, {
        ...requestOptions,
        signal: AbortSignal.timeout(5000) // 5s timeout
      });

      const latency = Date.now() - start;
      let error = null;
      let bodyText = '';
      
      if (!res.ok) {
        bodyText = await res.text().catch(() => '');
        // Extract error if any from body
        try {
          const parsed = JSON.parse(bodyText);
          error = parsed.error || parsed.message || `HTTP ${res.status}`;
        } catch {
          error = `HTTP ${res.status}: ${bodyText.substring(0, 100)}`;
        }
      }

      addTelemetryEvent(testRunId, {
        route: routeInfo.path.split('?')[0],
        method: routeInfo.method,
        status: res.status,
        latency_ms: latency,
        error: error
      });

    } catch (err) {
      const latency = Date.now() - start;
      addTelemetryEvent(testRunId, {
        route: routeInfo.path.split('?')[0],
        method: routeInfo.method,
        status: 503, // Service Unavailable
        latency_ms: latency,
        error: err.message || 'Connection Timeout'
      });
    }
  };

  // Run the loop using an interval
  const intervalId = setInterval(sendRequest, intervalMs);
  activeAttacks.set(testRunId, intervalId);
}

export function stopAttackSimulation(testRunId) {
  const intervalId = activeAttacks.get(testRunId);
  if (intervalId) {
    clearInterval(intervalId);
    activeAttacks.delete(testRunId);
    console.log(`🛑 Stopped attack simulation for Run ${testRunId}`);
  }
}
