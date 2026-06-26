import { addTelemetryEvent, getTestRun, updateTestRunStatus } from './telemetry.js';

// Store active simulation abort controllers by testRunId
const activeAttacks = new Map();

// ─────────────────────────────────────────────────────────────────────────────
// Build the complete fuzz test-plan: every unique route × payload combination.
// Each entry is a ready-to-fire request descriptor — no random picks, no repeats.
// ─────────────────────────────────────────────────────────────────────────────
function buildFuzzPlan() {
  const plan = [];

  // ── Plain GET routes (test each once) ──
  const getRoutes = [
    { path: '/',                  desc: 'Root page' },
    { path: '/api/test',          desc: 'Health/test endpoint' },
    { path: '/api/data',          desc: 'Data endpoint' },
    { path: '/api/data?delay=500',desc: 'Data with delay param' },
    { path: '/nonexistent-route', desc: 'Probing non-existent route' },
    { path: '/admin',             desc: 'Admin - no auth' },
    { path: '/admin',             desc: 'Admin - with JWT token', headers: { Authorization: 'Bearer jwt_admin_sentinel_token_abc' } },
    { path: '/.env',              desc: 'Sensitive file probe' },
    { path: '/api/users',         desc: 'User list probe' },
    { path: '/api/config',        desc: 'Config endpoint probe' },
    { path: '/api/execute?cmd=127.0.0.1', desc: 'Command Injection - Safe Param' },
    { path: '/api/execute?cmd=127.0.0.1;cat /etc/passwd', desc: 'Command Injection - Semicolon payload' },
    { path: '/api/execute?cmd=127.0.0.1|ls', desc: 'Command Injection - Pipe payload' },
    { path: '/api/files?file=logo.png', desc: 'Directory Traversal - Safe Param' },
    { path: '/api/files?file=../../../../etc/passwd', desc: 'Directory Traversal - Traversal payload' },
  ];

  for (const r of getRoutes) {
    plan.push({
      route: r.path.split('?')[0],
      path: r.path,
      method: 'GET',
      headers: r.headers || {},
      body: null,
      desc: r.desc,
    });
  }

  // ── POST /api/login — each fuzz payload once ──
  const loginPayloads = [
    { body: {},                                                      desc: 'Empty body' },
    { body: { username: 'admin' },                                   desc: 'Missing password' },
    { body: { password: 'pass' },                                    desc: 'Missing username' },
    { body: { username: 'admin', password: "' OR '1'='1" },          desc: 'SQL Injection classic' },
    { body: { username: 'admin', password: "admin' --" },            desc: 'SQL Injection comment' },
    { body: { username: 'admin', password: '\" OR \"1\"=\"1' },      desc: 'SQL Injection double-quote' },
    { body: { username: '<script>alert(1)</script>', password: 'x' },desc: 'XSS in username' },
    { body: { username: 'admin', password: 'password123' },          desc: 'Common credential' },
    { body: { username: 'root',  password: 'root' },                 desc: 'Default root cred' },
    { body: { username: 'admin', password: 'admin' },                desc: 'Default admin cred' },
    { body: { username: '../etc/passwd', password: 'x' },            desc: 'Path traversal in field' },
    { raw: '{"username": "admin",',                                  desc: 'Malformed JSON' },
    { path: '/api/login?crash=true',
      body: { username: 'admin', password: 'password123' },          desc: 'Crash flag via query param' },
  ];

  for (const p of loginPayloads) {
    plan.push({
      route: '/api/login',
      path: p.path || '/api/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: p.raw !== undefined ? p.raw : JSON.stringify(p.body),
      desc: `Login fuzz: ${p.desc}`,
    });
  }

  return plan;
}

// ─────────────────────────────────────────────────────────────────────────────
// Build stress test-plan: varying delays to the latency-sensitive endpoint.
// ─────────────────────────────────────────────────────────────────────────────
function buildStressPlan(totalRequests) {
  const delays = [0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
  const plan = [];
  for (let i = 0; i < totalRequests; i++) {
    const delay = delays[i % delays.length];
    plan.push({
      route: '/api/data',
      path: delay > 0 ? `/api/data?delay=${delay}` : '/api/data',
      method: 'GET',
      headers: {},
      body: null,
      desc: `Stress burst (delay=${delay}ms)`,
    });
  }
  return plan;
}

// ─────────────────────────────────────────────────────────────────────────────
// Build basic smoke test plan: rotate evenly across core endpoints.
// ─────────────────────────────────────────────────────────────────────────────
function buildBasicPlan(totalRequests) {
  const rotation = [
    { route: '/',          path: '/',          method: 'GET',  body: null, desc: 'Root' },
    { route: '/api/test',  path: '/api/test',  method: 'GET',  body: null, desc: 'Test endpoint' },
    { route: '/api/data',  path: '/api/data',  method: 'GET',  body: null, desc: 'Data endpoint' },
    { route: '/api/login', path: '/api/login', method: 'POST',
      body: JSON.stringify({ username: 'guest', password: 'wrong' }), desc: 'Login smoke' },
  ];
  const plan = [];
  for (let i = 0; i < totalRequests; i++) {
    plan.push({ ...rotation[i % rotation.length], headers: { 'Content-Type': 'application/json' } });
  }
  return plan;
}

// ─────────────────────────────────────────────────────────────────────────────
export async function startAttackSimulation(testRunId, targetUrl, intensity = 'low') {
  if (activeAttacks.has(testRunId)) return;

  const run = getTestRun(testRunId);
  const attackProfile = run?.attackProfile || 'basic';

  // Build the test plan based on profile + intensity
  let testPlan;
  let intervalMs = 200;

  if (attackProfile === 'fuzz') {
    // Fuzz: each unique route+payload exactly once.
    // Intensity controls how many full passes through the plan.
    const passes = intensity === 'high' ? 3 : intensity === 'medium' ? 2 : 1;
    const base = buildFuzzPlan();
    testPlan = [];
    for (let p = 0; p < passes; p++) testPlan.push(...base);
    intervalMs = intensity === 'high' ? 80 : intensity === 'medium' ? 150 : 250;

  } else if (attackProfile === 'stress') {
    const total = intensity === 'high' ? 300 : intensity === 'medium' ? 150 : 60;
    testPlan = buildStressPlan(total);
    intervalMs = intensity === 'high' ? 20 : intensity === 'medium' ? 50 : 200;

  } else {
    // Basic smoke
    const total = intensity === 'high' ? 40 : intensity === 'medium' ? 20 : 12;
    testPlan = buildBasicPlan(total);
    intervalMs = intensity === 'high' ? 100 : intensity === 'medium' ? 200 : 400;
  }

  console.log(`🔥 [${attackProfile}/${intensity}] ${testPlan.length} requests planned for Run ${testRunId}`);

  const abortController = new AbortController();
  activeAttacks.set(testRunId, abortController);

  // Fire all requests sequentially, paced by intervalMs
  (async () => {
    for (const step of testPlan) {
      if (abortController.signal.aborted) break;

      const currentRun = getTestRun(testRunId);
      if (!currentRun || currentRun.status === 'stopped' || currentRun.status === 'error') break;

      const start = Date.now();
      try {
        const url = `${targetUrl}${step.path}`;
        const fetchOpts = {
          method: step.method,
          headers: { 'Content-Type': 'application/json', ...step.headers },
          signal: AbortSignal.timeout(6000),
        };
        if (step.body !== null) fetchOpts.body = step.body;

        const res = await fetch(url, fetchOpts);
        const latency = Date.now() - start;
        let errorNote = null;

        // Capture response details for 5xx — those are real problems
        if (res.status >= 500) {
          const bodyText = await res.text().catch(() => '');
          try {
            const parsed = JSON.parse(bodyText);
            errorNote = parsed.error || parsed.message || `HTTP ${res.status}`;
          } catch {
            errorNote = `HTTP ${res.status}`;
          }
        }

        addTelemetryEvent(testRunId, {
          route: step.route,
          method: step.method,
          status: res.status,
          latency_ms: latency,
          error: errorNote,
        });
      } catch (err) {
        addTelemetryEvent(testRunId, {
          route: step.route,
          method: step.method,
          status: 503,
          latency_ms: Date.now() - start,
          error: err.message || 'Connection Timeout',
        });
      }

      if (!abortController.signal.aborted) {
        await new Promise(r => setTimeout(r, intervalMs));
      }
    }

    // Auto-stop when plan is fully executed
    activeAttacks.delete(testRunId);
    const finalRun = getTestRun(testRunId);
    if (finalRun && finalRun.status === 'running') {
      updateTestRunStatus(testRunId, 'stopped', { stoppedAt: new Date().toISOString() });
      console.log(`✅ Test plan complete for Run ${testRunId}. Auto-stopped.`);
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
