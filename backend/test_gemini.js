import { GoogleGenerativeAI } from '@google/generative-ai';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../.env') });

async function run() {
  const apiKey = process.env.GEMINI_API_KEY;
  console.log('Gemini API Key:', apiKey ? 'Present' : 'Missing');

  const genAI = new GoogleGenerativeAI(apiKey);

  const modelsToTry = [
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-1.5-flash',
    'gemini-1.5-pro'
  ];

  for (const modelName of modelsToTry) {
    try {
      console.log(`Trying model: ${modelName}...`);
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent('Say hello in one word.');
      console.log(`✅ Success with ${modelName}:`, result.response.text().trim());
      return;
    } catch (err) {
      console.log(`❌ Failed with ${modelName}:`, err.message);
    }
  }
}

run();
