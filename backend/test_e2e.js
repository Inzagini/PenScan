import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

const BASE_URL = 'http://localhost:3001';

async function run() {
  console.log('🏁 Starting E2E integration test of Sandbox Sentinel backend...');

  // 1. Create a test run
  console.log('\nStep 1: Creating a test run...');
  const createRes = await fetch(`${BASE_URL}/api/test/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      target: 'dummy',
      attackProfile: 'fuzz' // fuzz attack profile
    })
  });
  
  if (!createRes.ok) {
    throw new Error(`Failed to create test run: ${createRes.statusText}`);
  }

  const { testRunId } = await createRes.json();
  console.log(`Test run created! ID: ${testRunId}`);

  // 2. Poll telemetry endpoint to wait for status to transition from 'deploying' to 'running'
  console.log('\nStep 2: Polling telemetry status...');
  let runStatus = 'deploying';
  let attempts = 0;
  const maxAttempts = 20; // 100 seconds max

  while (runStatus === 'deploying' && attempts < maxAttempts) {
    attempts++;
    console.log(`Polling attempt ${attempts}/${maxAttempts}...`);
    
    const telRes = await fetch(`${BASE_URL}/api/telemetry-check-test`); // Wait, let's fetch /api/test/:id/telemetry!
    const telResReal = await fetch(`${BASE_URL}/api/test/${testRunId}/telemetry`);
    
    if (telResReal.ok) {
      const data = await telResReal.json();
      runStatus = data.status;
      console.log(`Current status: ${runStatus}`);
      if (runStatus === 'running') {
        console.log(`Sandbox is fully online at: ${data.previewUrl}`);
        break;
      }
      if (runStatus === 'error') {
        throw new Error(`Sandbox deployment failed: ${data.errorReason}`);
      }
    } else {
      console.error(`Telemetry API returned error: ${telResReal.statusText}`);
    }

    await new Promise(resolve => setTimeout(resolve, 5000));
  }

  if (runStatus !== 'running') {
    throw new Error('Test run failed to reach "running" state in time.');
  }

  // 3. Let the attack simulation run for 10 seconds, then check telemetry events
  console.log('\nStep 3: Letting the attack run to collect telemetry...');
  await new Promise(resolve => setTimeout(resolve, 10000));

  console.log('Fetching telemetry metrics...');
  const metricsRes = await fetch(`${BASE_URL}/api/test/${testRunId}/telemetry`);
  const metrics = await metricsRes.json();
  console.log(`Total requests generated: ${metrics.requests}`);
  console.log(`Failed requests detected: ${metrics.failures}`);
  console.log(`Average Latency: ${metrics.avgLatency}ms`);
  console.log(`Events snippet:`, metrics.events.slice(0, 3));

  // 4. Trigger high intensity attack simulation
  console.log('\nStep 4: Escalate attack intensity to high...');
  const intensityRes = await fetch(`${BASE_URL}/api/test/${testRunId}/attack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ intensity: 'high' })
  });
  const intensityData = await intensityRes.json();
  console.log(`Intensity update response:`, intensityData);

  // Let it run for 5 seconds at high intensity
  console.log('Collecting high-intensity logs...');
  await new Promise(resolve => setTimeout(resolve, 5000));

  // 5. Trigger Gemini AI incident analysis
  console.log('\nStep 5: Invoking Gemini AI incident analysis...');
  const analyzeRes = await fetch(`${BASE_URL}/api/test/${testRunId}/analyze`, {
    method: 'POST'
  });
  if (!analyzeRes.ok) {
    console.error(`Analysis failed: ${analyzeRes.statusText}`);
  } else {
    const report = await analyzeRes.json();
    console.log(`\n🎉 Gemini Incident Analysis Report:`);
    console.log(JSON.stringify(report, null, 2));
  }

  // 6. Stop and clean up
  console.log('\nStep 6: Stopping test run and tearing down sandbox...');
  const stopRes = await fetch(`${BASE_URL}/api/test/${testRunId}/stop`, {
    method: 'POST'
  });
  const stopData = await stopRes.json();
  console.log(`Teardown status:`, stopData.status);

  console.log('\n✅ E2E integration test complete!');
}

run().catch(console.error);
