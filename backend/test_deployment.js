import { Daytona } from '@daytona/sdk';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

async function run() {
  const daytona = new Daytona({
    apiKey: process.env.DAYTONA_API_KEY,
    apiUrl: process.env.DAYTONA_BASE_URL,
  });

  let sandbox;
  try {
    console.log('1. Creating sandbox from node:20-alpine image...');
    sandbox = await daytona.create({
      image: 'node:20-alpine',
      public: true,
      ephemeral: true,
      labels: {
        purpose: 'sentinel-target-app'
      }
    });
    console.log(`Sandbox created. ID: ${sandbox.id}`);

    console.log('2. Starting sandbox...');
    await sandbox.start();
    console.log('Sandbox started.');

    console.log('3. Uploading dummy app files...');
    const packageJsonContent = fs.readFileSync(path.join(__dirname, '../dummy-app/package.json'));
    const appJsContent = fs.readFileSync(path.join(__dirname, '../dummy-app/app.js'));

    const workDir = await sandbox.getWorkDir() || '/workspace';
    console.log(`Work directory inside sandbox: ${workDir}`);

    await sandbox.fs.uploadFile(packageJsonContent, `${workDir}/package.json`);
    await sandbox.fs.uploadFile(appJsContent, `${workDir}/app.js`);
    console.log('Files uploaded.');

    console.log('4. Running npm install inside sandbox...');
    const installResult = await sandbox.process.executeCommand('npm install', workDir);
    console.log(`npm install finished. Exit code: ${installResult.exitCode}`);
    console.log(installResult.result);

    console.log('5. Starting target app in background inside sandbox...');
    // Start node app in the background and write output to app.log
    await sandbox.process.executeCommand('node app.js > app.log 2>&1 &', workDir);
    console.log('App start command sent.');

    // Wait a couple seconds for app to initialize
    await new Promise(resolve => setTimeout(resolve, 3000));

    console.log('6. Checking if app started by querying processes or reading logs...');
    const logResult = await sandbox.process.executeCommand('cat app.log', workDir);
    console.log('Logs from app.log:');
    console.log(logResult.result);

    console.log('7. Verifying connection via sandbox curl...');
    const curlResult = await sandbox.process.executeCommand('curl -s http://localhost:8080/api/test', workDir);
    console.log('Curl output from inside sandbox:', curlResult.result);

    console.log('8. Fetching preview link...');
    const preview = await sandbox.getPreviewLink(8080);
    console.log(`Preview link: ${preview.url}`);
    
    console.log('Querying preview link...');
    const response = await fetch(`${preview.url}/api/test`);
    const text = await response.text();
    console.log(`Response status: ${response.status}`);
    console.log(`Response body: ${text}`);

  } catch (error) {
    console.error('Error during deployment test:', error);
  } finally {
    if (sandbox) {
      console.log('Cleaning up sandbox...');
      try {
        await sandbox.delete();
        console.log('Sandbox cleaned up successfully.');
      } catch (err) {
        console.error('Failed to clean up sandbox:', err);
      }
    }
  }
}

run();
