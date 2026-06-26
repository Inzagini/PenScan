import { Daytona } from '@daytona/sdk';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class DaytonaClient {
  constructor() {
    this.daytona = new Daytona({
      apiKey: process.env.DAYTONA_API_KEY,
      apiUrl: process.env.DAYTONA_BASE_URL,
    });
  }

  async createAndDeploySandbox(testRunId) {
    console.log(`[DaytonaClient] Creating sandbox for Run ${testRunId}...`);
    const sandbox = await this.daytona.create({
      image: 'node:20-alpine',
      public: true,
      ephemeral: true,
      labels: {
        purpose: 'sandbox-sentinel-simulation',
        testRunId: testRunId
      }
    });

    console.log(`[DaytonaClient] Starting sandbox ${sandbox.id}...`);
    await sandbox.start();

    const workDir = await sandbox.getWorkDir() || '/workspace';
    console.log(`[DaytonaClient] Workspace directory: ${workDir}`);

    // Read dummy app source code
    const packageJsonPath = path.join(__dirname, '../dummy-app/package.json');
    const appJsPath = path.join(__dirname, '../dummy-app/app.js');

    const packageJson = fs.readFileSync(packageJsonPath);
    const appJs = fs.readFileSync(appJsPath);

    console.log('[DaytonaClient] Uploading files...');
    await sandbox.fs.uploadFile(packageJson, `${workDir}/package.json`);
    await sandbox.fs.uploadFile(appJs, `${workDir}/app.js`);

    console.log('[DaytonaClient] Installing dependencies (npm install)...');
    const installResult = await sandbox.process.executeCommand('npm install', workDir);
    if (installResult.exitCode !== 0) {
      throw new Error(`npm install failed inside sandbox: ${installResult.result}`);
    }

    console.log('[DaytonaClient] Starting app in background...');
    await sandbox.process.executeCommand('node app.js > app.log 2>&1 &', workDir);

    // Wait 2.5s for initialization
    await new Promise(resolve => setTimeout(resolve, 2500));

    // Verify it's up by fetching preview link
    console.log('[DaytonaClient] Fetching port 8080 preview link...');
    const preview = await sandbox.getPreviewLink(8080);
    
    // Quick test to make sure it responds
    try {
      const testRes = await fetch(`${preview.url}/api/test`);
      if (testRes.status === 200) {
        console.log(`[DaytonaClient] Dummy app online at ${preview.url}`);
      } else {
        console.warn(`[DaytonaClient] App responded with status ${testRes.status}`);
      }
    } catch (err) {
      console.warn(`[DaytonaClient] Warning: Initial reachability test failed: ${err.message}`);
    }

    return {
      sandboxId: sandbox.id,
      previewUrl: preview.url,
      sandboxInstance: sandbox
    };
  }

  async fetchLogs(sandboxInstance) {
    try {
      const workDir = await sandboxInstance.getWorkDir() || '/workspace';
      const result = await sandboxInstance.process.executeCommand('cat app.log', workDir);
      return result.result || '';
    } catch (error) {
      console.error('[DaytonaClient] Error fetching sandbox logs:', error);
      return '';
    }
  }

  async destroySandbox(sandboxInstance) {
    if (!sandboxInstance) return;
    console.log(`[DaytonaClient] Deleting sandbox ${sandboxInstance.id}...`);
    try {
      await sandboxInstance.delete();
      console.log('[DaytonaClient] Sandbox deleted successfully.');
    } catch (error) {
      console.error('[DaytonaClient] Error deleting sandbox:', error);
      throw error;
    }
  }
}
