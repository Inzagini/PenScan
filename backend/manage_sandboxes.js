/**
 * manage_sandboxes.js
 *
 * Usage:
 *   node manage_sandboxes.js list          — list all sentinel sandboxes
 *   node manage_sandboxes.js destroy-all   — destroy all sentinel sandboxes
 *   node manage_sandboxes.js status        — show deployment.json info
 */

import { Daytona } from '@daytona/sdk';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

const daytona = new Daytona({
  apiKey: process.env.DAYTONA_API_KEY,
  apiUrl: process.env.DAYTONA_BASE_URL,
});

const cmd = process.argv[2] || 'status';

async function listSandboxes() {
  console.log('Listing all Sandbox Sentinel sandboxes...\n');
  const labelFilters = [
    'sentinel-dummy-target-persistent',
    'sentinel-main-stack-persistent',
  ];

  for await (const sb of daytona.list()) {
    const purpose = sb.labels?.purpose || '';
    if (labelFilters.some(l => purpose.includes('sentinel'))) {
      console.log(`ID:      ${sb.id}`);
      console.log(`Name:    ${sb.name}`);
      console.log(`State:   ${sb.state}`);
      console.log(`Purpose: ${purpose}`);
      console.log('───────────────────────────────────────────────');
    }
  }
}

async function destroyAll() {
  const deploymentPath = path.join(__dirname, '..', 'deployment.json');
  if (!fs.existsSync(deploymentPath)) {
    console.error('deployment.json not found. Run deploy_to_daytona.js first.');
    process.exit(1);
  }

  const info = JSON.parse(fs.readFileSync(deploymentPath, 'utf8'));
  const ids = [info.sentinel?.sandboxId, info.dummyApp?.sandboxId].filter(Boolean);

  console.log(`Destroying ${ids.length} sandbox(es)...`);
  for (const id of ids) {
    try {
      const sb = await daytona.get(id);
      await daytona.delete(sb);
      console.log(`✅ Destroyed: ${id}`);
    } catch (err) {
      console.warn(`⚠️  Could not destroy ${id}: ${err.message}`);
    }
  }

  fs.unlinkSync(deploymentPath);
  console.log('\ndeployment.json removed. Sandboxes cleaned up.');
}

async function showStatus() {
  const deploymentPath = path.join(__dirname, '..', 'deployment.json');
  if (!fs.existsSync(deploymentPath)) {
    console.log('No active deployment found (deployment.json missing).');
    console.log('Run: node deploy_to_daytona.js');
    return;
  }

  const info = JSON.parse(fs.readFileSync(deploymentPath, 'utf8'));
  console.log('');
  console.log('╔══════════════════════════════════════════════════╗');
  console.log('║           📊 ACTIVE DEPLOYMENT STATUS            ║');
  console.log('╠══════════════════════════════════════════════════╣');
  console.log(`║  Deployed: ${info.deployedAt.padEnd(40)}║`);
  console.log('╠══════════════════════════════════════════════════╣');
  console.log(`║  🛡️  SENTINEL: ${info.sentinel?.url?.padEnd(36) ?? 'N/A'.padEnd(36)}║`);
  console.log(`║  Sandbox ID: ${info.sentinel?.sandboxId?.padEnd(37) ?? ''.padEnd(37)}║`);
  console.log('╠══════════════════════════════════════════════════╣');
  console.log(`║  🎯 DUMMY APP: ${info.dummyApp?.url?.padEnd(35) ?? 'N/A'.padEnd(35)}║`);
  console.log(`║  Sandbox ID: ${info.dummyApp?.sandboxId?.padEnd(37) ?? ''.padEnd(37)}║`);
  console.log('╚══════════════════════════════════════════════════╝');
  console.log('');
}

if (cmd === 'list') {
  listSandboxes().catch(console.error);
} else if (cmd === 'destroy-all') {
  destroyAll().catch(console.error);
} else {
  showStatus().catch(console.error);
}
