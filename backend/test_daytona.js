import { Daytona } from '@daytona/sdk';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

async function run() {
  console.log('Initializing Daytona client...');
  console.log('API Key:', process.env.DAYTONA_API_KEY ? 'Present' : 'Missing');
  console.log('Base URL:', process.env.DAYTONA_BASE_URL);

  const daytona = new Daytona({
    apiKey: process.env.DAYTONA_API_KEY,
    apiUrl: process.env.DAYTONA_BASE_URL,
  });

  try {
    console.log('Creating a sandbox from alpine image...');
    // Create sandbox using alpine image.
    // ephemeral: true means autoDeleteInterval=0 (deletes immediately upon stop or when done)
    const sandbox = await daytona.create({
      image: 'alpine:latest',
      ephemeral: true,
      labels: {
        purpose: 'test-sandbox-sentinel'
      }
    });

    console.log(`Sandbox created successfully! ID: ${sandbox.id}`);
    console.log('Starting sandbox...');
    await sandbox.start();
    console.log('Sandbox started.');

    console.log('Executing simple echo command...');
    const result = await sandbox.process.executeCommand('echo "Hello from inside the Daytona Sandbox!"');
    console.log('Exit code:', result.exitCode);
    console.log('Output:', result.result);

    console.log('Deleting sandbox...');
    await sandbox.delete();
    console.log('Sandbox deleted successfully.');
  } catch (error) {
    console.error('Error during Daytona sandbox lifecycle test:', error);
  }
}

run();
