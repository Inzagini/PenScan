import express from 'express';

const app = express();
const PORT = process.env.PORT || 8080;

app.use(express.json());

// Log all requests for telemetry
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const latency = Date.now() - start;
    console.log(JSON.stringify({
      timestamp: new Date().toISOString(),
      method: req.method,
      url: req.url,
      status: res.statusCode,
      latency_ms: latency,
      ip: req.ip,
      userAgent: req.get('user-agent') || 'unknown'
    }));
  });
  next();
});

// GET / - Homepage
app.get('/', (req, res) => {
  res.status(200).send(`
    <html>
      <head>
        <title>Vulnerable Target App</title>
        <style>
          body { font-family: sans-serif; background: #0f172a; color: #e2e8f0; padding: 2rem; }
          h1 { color: #f43f5e; }
          pre { background: #1e293b; padding: 1rem; border-radius: 4px; }
        </style>
      </head>
      <body>
        <h1>Sentinel Lab Target App v1.0</h1>
        <p>This is a sandboxed instance running inside Daytona. It contains intentional vulnerabilities for simulation purposes.</p>
        <h3>Available Endpoints:</h3>
        <ul>
          <li><code>GET /</code></li>
          <li><code>POST /api/login</code> (Vulnerable to TypeError/SQLi)</li>
          <li><code>GET /api/test</code> (Standard endpoint)</li>
          <li><code>GET /api/data</code> (Data endpoint with simulation delay)</li>
          <li><code>GET /admin</code> (Forbidden endpoint)</li>
        </ul>
      </body>
    </html>
  `);
});

// GET /api/test - Normal endpoint
app.get('/api/test', (req, res) => {
  res.status(200).json({
    status: 'ok',
    message: 'Baseline API endpoint responding normally.',
    uptime: process.uptime()
  });
});

// GET /api/data - Data endpoint with simulated latency / load issues
app.get('/api/data', (req, res) => {
  // If request contains delay or high load is simulated
  const delay = parseInt(req.query.delay) || 0;
  
  if (delay > 0) {
    setTimeout(() => {
      res.status(200).json({ data: 'Large dataset retrieved', count: 1000, delay_applied_ms: delay });
    }, delay);
  } else {
    res.status(200).json({ data: 'Standard dataset', count: 100 });
  }
});

// POST /api/login - Vulnerable login
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;

  // Vulnerability 1: Crash (TypeError) when credentials are structured incorrectly
  // If the client sends a nested body or missing root object, we trigger a crash on purpose
  if (req.query.crash === 'true') {
    // This will throw: Cannot read properties of undefined (reading 'nested')
    const trigger = req.body.nonexistent.nested;
    console.error('Triggered crash:', trigger);
  }

  // Vulnerability 2: Unhandled parameter error
  if (!username && !password) {
    // Purposefully cause a TypeError to simulate unhandled exceptions in logs
    const err = new TypeError('Cannot read property "username" of undefined (missing body parameters)');
    console.error('Unhandled Exception:', err.stack);
    return res.status(500).json({
      error: 'Internal Server Error',
      details: err.message
    });
  }

  // Vulnerability 3: Detect and log SQL injection patterns
  if (password && (password.includes("'") || password.includes('OR') || password.includes('--'))) {
    console.warn(`[SECURITY WARNING] Potential SQL injection detected on user: ${username}`);
    return res.status(400).json({
      error: 'Database error',
      message: 'Syntax error in SQL statement near: ' + password.substring(0, 10)
    });
  }

  // Normal login check (simulation)
  if (username === 'admin' && password === 'admin123') {
    return res.status(200).json({ token: 'jwt_admin_sentinel_token_abc' });
  }

  return res.status(401).json({ error: 'Invalid credentials' });
});

// GET /admin - Fake admin panel
app.get('/admin', (req, res) => {
  const authHeader = req.headers['authorization'];
  
  if (!authHeader || authHeader !== 'Bearer jwt_admin_sentinel_token_abc') {
    console.warn(`[SECURITY WARNING] Unauthorized access attempt to /admin from ${req.ip}`);
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Access denied. Administrator privileges required.'
    });
  }

  res.status(200).json({
    secret: 'Daytona-Sentinel-Flag{S@ndbox_Esc@p3_Pr3v3nt3d}'
  });
});

// Vulnerability 4: Command Injection vulnerability simulation
// Commonly written by beginner developers using child_process.exec without sanitization.
app.get('/api/execute', (req, res) => {
  const { cmd } = req.query;
  if (!cmd) {
    return res.status(400).json({ error: 'Missing required query parameter "cmd"' });
  }

  // Detect basic execution attempts to simulate warnings and mock vulnerabilities
  if (cmd.includes(';') || cmd.includes('|') || cmd.includes('&') || cmd.includes('`') || cmd.includes('$')) {
    console.warn(`[SECURITY WARNING] Potential Command Injection detected: ${cmd}`);
    return res.status(500).json({
      error: 'Command Execution Failure',
      details: `Execution of script failed. SyntaxError near command concatenations.`
    });
  }

  res.status(200).json({
    status: 'success',
    output: `mock_exec: pinging ${cmd} ... success`
  });
});

// Vulnerability 5: Directory/Path Traversal simulation
// Commonly written when serving files dynamically without resolving secure paths.
app.get('/api/files', (req, res) => {
  const { file } = req.query;
  if (!file) {
    return res.status(400).json({ error: 'Missing required query parameter "file"' });
  }

  if (file.includes('..') || file.includes('/etc') || file.includes('passwd')) {
    console.warn(`[SECURITY WARNING] Potential Directory Traversal detected: ${file}`);
    const err = new Error('Permission denied: Accessing outside the sandboxed file roots');
    console.error('Unhandled Directory Traversal Exception:', err.stack);
    return res.status(500).json({
      error: 'File System Error',
      details: err.message
    });
  }

  res.status(200).json({
    status: 'success',
    content: `[File Content Mock for ${file}]`
  });
});

app.listen(PORT, () => {
  console.log(`🎯 Target App running on port ${PORT}`);
});
