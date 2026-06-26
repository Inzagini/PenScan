/**
 * deploy_to_daytona.js
 * 
 * Deploys both:
 *   1. The full Sandbox Sentinel stack (backend + frontend) into a persistent Daytona sandbox
 *   2. The standalone dummy vulnerable app into its own sandbox
 * 
 * Prints public preview URLs for both.
 */

import { Daytona } from '@daytona/sdk';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../.env') });

const DAYTONA_API_KEY = process.env.DAYTONA_API_KEY;
const DAYTONA_BASE_URL = process.env.DAYTONA_BASE_URL;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

const daytona = new Daytona({
  apiKey: DAYTONA_API_KEY,
  apiUrl: DAYTONA_BASE_URL,
});

// ─── Helpers ────────────────────────────────────────────────────────────────

function readFile(relativePath) {
  return fs.readFileSync(path.join(__dirname, '..', relativePath));
}

async function uploadDir(sandbox, localDir, remoteDir) {
  const entries = fs.readdirSync(localDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const localPath = path.join(localDir, entry.name);
    const remotePath = `${remoteDir}/${entry.name}`;
    if (entry.isDirectory()) {
      await sandbox.process.executeCommand(`mkdir -p "${remotePath}"`);
      await uploadDir(sandbox, localPath, remotePath);
    } else {
      const content = fs.readFileSync(localPath);
      await sandbox.fs.uploadFile(content, remotePath);
    }
  }
}

// ─── Deploy Dummy App ────────────────────────────────────────────────────────

async function deployDummyApp() {
  console.log('\n🎯 ─────────────────────────────────────────────');
  console.log('   Deploying DUMMY TARGET APP to Daytona sandbox...');
  console.log('──────────────────────────────────────────────────');

  const sandbox = await daytona.create({
    image: 'node:20-alpine',
    public: true,
    // No ephemeral — we want it to persist
    autoStopInterval: 0,   // Never auto-stop
    autoArchiveInterval: 0, // Never auto-archive
    labels: { purpose: 'sentinel-dummy-target-persistent' }
  });

  console.log(`  Sandbox ID: ${sandbox.id}`);
  await sandbox.start();
  console.log('  Sandbox started.');

  const workDir = '/app';
  await sandbox.process.executeCommand(`mkdir -p ${workDir}`);

  console.log('  Uploading dummy-app files...');
  const pkgJson = readFile('dummy-app/package.json');
  const appJs = readFile('dummy-app/app.js');

  await sandbox.fs.uploadFile(pkgJson, `${workDir}/package.json`);
  await sandbox.fs.uploadFile(appJs, `${workDir}/app.js`);

  console.log('  Running npm install...');
  const installResult = await sandbox.process.executeCommand('npm install', workDir);
  if (installResult.exitCode !== 0) throw new Error('npm install failed: ' + installResult.result);

  console.log('  Starting dummy app on port 8080...');
  await sandbox.process.executeCommand(
    `nohup node app.js > /app/dummy.log 2>&1 & echo $!`,
    workDir
  );

  // Wait for startup
  await new Promise(r => setTimeout(r, 3000));

  // Verify it's alive
  const curlCheck = await sandbox.process.executeCommand(`wget -qO- http://localhost:8080/api/test || echo FAIL`, workDir);
  if (!curlCheck.result || curlCheck.result.includes('FAIL')) {
    const log = await sandbox.process.executeCommand('cat /app/dummy.log');
    console.warn('  ⚠️  App may not be responding yet. Logs:', log.result);
  }

  const preview = await sandbox.getPreviewLink(8080);
  console.log('\n  ✅ DUMMY APP DEPLOYED!');
  console.log(`  🌐 Public URL: ${preview.url}`);
  
  return { sandbox, url: preview.url, sandboxId: sandbox.id };
}

// ─── Deploy Backend + Frontend (Sentinel Stack) ───────────────────────────────

async function deploySentinelStack(dummyAppUrl) {
  console.log('\n🛡️  ─────────────────────────────────────────────');
  console.log('   Deploying SENTINEL STACK (Backend + Frontend)...');
  console.log('──────────────────────────────────────────────────');

  const sandbox = await daytona.create({
    image: 'node:20-alpine',
    public: true,
    autoStopInterval: 0,
    autoArchiveInterval: 0,
    labels: { purpose: 'sentinel-main-stack-persistent' },
    envVars: {
      DAYTONA_API_KEY,
      DAYTONA_BASE_URL,
      GEMINI_API_KEY,
      PORT: '3001',
      NODE_ENV: 'production',
      DUMMY_APP_URL: dummyAppUrl,  // ← so the server knows where the target is
    }
  });

  console.log(`  Sandbox ID: ${sandbox.id}`);
  await sandbox.start();
  console.log('  Sandbox started.');

  // Create directory structure
  await sandbox.process.executeCommand('mkdir -p /app/backend /app/frontend/dist /app/dummy-app');

  // ── Upload backend source files ──
  console.log('  Uploading backend source files...');
  const backendFiles = [
    'backend/server.js',
    'backend/daytona.js',
    'backend/attack.js',
    'backend/telemetry.js',
    'backend/ai.js',
    'backend/package.json',
  ];

  for (const filePath of backendFiles) {
    const content = readFile(filePath);
    const remotePath = `/app/${filePath}`;
    await sandbox.fs.uploadFile(content, remotePath);
    console.log(`    ✓ ${filePath}`);
  }

  // ── Upload dummy-app (so backend can deploy it to child sandboxes) ──
  console.log('  Uploading dummy-app source files...');
  await sandbox.fs.uploadFile(readFile('dummy-app/package.json'), '/app/dummy-app/package.json');
  await sandbox.fs.uploadFile(readFile('dummy-app/app.js'), '/app/dummy-app/app.js');

  // ── Upload pre-built frontend dist ──
  console.log('  Uploading frontend build (dist/)...');
  const distDir = path.join(__dirname, '..', 'frontend', 'dist');
  await uploadDir(sandbox, distDir, '/app/frontend/dist');
  console.log('    ✓ frontend/dist uploaded');

  // ── npm install backend ──
  console.log('  Running npm install in backend...');
  const installResult = await sandbox.process.executeCommand('npm install', '/app/backend');
  if (installResult.exitCode !== 0) throw new Error('Backend npm install failed: ' + installResult.result);
  console.log('    ✓ dependencies installed');

  // ── Create .env file inside sandbox ──
  const envContent = [
    `DAYTONA_API_KEY=${DAYTONA_API_KEY}`,
    `DAYTONA_BASE_URL=${DAYTONA_BASE_URL}`,
    `GEMINI_API_KEY=${GEMINI_API_KEY}`,
    `PORT=3001`,
    `NODE_ENV=production`,
    `DUMMY_APP_URL=${dummyAppUrl}`,  // ← critical: tells server where dummy target lives
  ].join('\n');
  await sandbox.fs.uploadFile(Buffer.from(envContent), '/app/.env');
  console.log('    ✓ .env uploaded');

  // ── Start backend server ──
  console.log('  Starting backend server on port 3001...');
  await sandbox.process.executeCommand(
    'nohup node /app/backend/server.js > /app/server.log 2>&1 &',
    '/app'
  );

  // Wait for server to start
  await new Promise(r => setTimeout(r, 4000));

  // Verify health
  const healthCheck = await sandbox.process.executeCommand(
    'wget -qO- http://localhost:3001/health || echo FAIL'
  );
  if (healthCheck.result?.includes('FAIL')) {
    const log = await sandbox.process.executeCommand('cat /app/server.log');
    console.warn('  ⚠️  Server may not be ready. Logs:\n', log.result?.substring(0, 1000));
  } else {
    console.log('  ✅ Backend health check passed:', healthCheck.result?.substring(0, 100));
  }

  const preview = await sandbox.getPreviewLink(3001);
  console.log('\n  ✅ SENTINEL STACK DEPLOYED!');
  console.log(`  🌐 Public URL: ${preview.url}`);

  return { sandbox, url: preview.url, sandboxId: sandbox.id };
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main() {
  console.log('');
  console.log('╔══════════════════════════════════════════════════╗');
  console.log('║   🛡️  SANDBOX SENTINEL — DAYTONA CLOUD DEPLOY    ║');
  console.log('╚══════════════════════════════════════════════════╝');
  console.log('');

  let dummyResult, sentinelResult;

  try {
    dummyResult = await deployDummyApp();
  } catch (err) {
    console.error('❌ Dummy App deployment failed:', err.message);
    process.exit(1);
  }

  try {
    sentinelResult = await deploySentinelStack(dummyResult.url);
  } catch (err) {
    console.error('❌ Sentinel Stack deployment failed:', err.message);
    process.exit(1);
  }

  // ── Print final summary ──
  console.log('');
  console.log('╔══════════════════════════════════════════════════╗');
  console.log('║             🎉 DEPLOYMENT COMPLETE!              ║');
  console.log('╠══════════════════════════════════════════════════╣');
  console.log(`║  🛡️  SENTINEL DASHBOARD:                         ║`);
  console.log(`║  ${sentinelResult.url.padEnd(49)}║`);
  console.log(`║  Sandbox ID: ${sentinelResult.sandboxId.padEnd(37)}║`);
  console.log('╠══════════════════════════════════════════════════╣');
  console.log(`║  🎯 DUMMY TARGET APP:                            ║`);
  console.log(`║  ${dummyResult.url.padEnd(49)}║`);
  console.log(`║  Sandbox ID: ${dummyResult.sandboxId.padEnd(37)}║`);
  console.log('╚══════════════════════════════════════════════════╝');
  console.log('');
  console.log('💡 TIP: Save the sandbox IDs above to manage/destroy them later.');
  console.log('   Use: node manage_sandboxes.js <list|destroy-all>');
  console.log('');

  // Save deployment info to a file for future reference
  const deploymentInfo = {
    deployedAt: new Date().toISOString(),
    sentinel: {
      sandboxId: sentinelResult.sandboxId,
      url: sentinelResult.url,
    },
    dummyApp: {
      sandboxId: dummyResult.sandboxId,
      url: dummyResult.url,
    }
  };

  fs.writeFileSync(
    path.join(__dirname, '..', 'deployment.json'),
    JSON.stringify(deploymentInfo, null, 2)
  );
  console.log('📄 Deployment info saved to deployment.json');
}

main();
