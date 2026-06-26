import { GoogleGenerativeAI } from '@google/generative-ai';

let genAIInstance = null;

function getAIClient() {
  if (!genAIInstance) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY is not defined in environment variables.');
    }
    genAIInstance = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  }
  return genAIInstance;
}

export async function analyzeIncident(attackType, metrics, logs) {
  console.log(`🧠 Querying Gemini AI for attack analysis (Run profile: ${attackType})...`);
  
  try {
    const ai = getAIClient();
    // Using gemini-1.5-flash as recommended and cost-effective
    const model = ai.getGenerativeModel({
      model: 'gemini-2.5-flash',
      generationConfig: {
        responseMimeType: 'application/json'
      }
    });

    const prompt = `
You are a senior cybersecurity incident response analyst.
Analyze the following logs and metrics gathered from a simulated security attack against a sandboxed web application.

Attack Simulation Profile: ${attackType}

Metrics:
${JSON.stringify(metrics, null, 2)}

Telemetry Logs:
${logs}

Task:
Generate a structured incident report analyzing what happened. Your analysis must identify security weaknesses, root causes, severity, and actionable fix recommendations.

You MUST respond with a JSON object matching this schema:
{
  "summary": "A concise summary of the attack and its impact (2-3 sentences).",
  "rootCause": "Technical analysis of why the system behaved the way it did, referencing log events or errors.",
  "vulnerabilities": [
    {
      "name": "Vulnerability Name (e.g. Unhandled TypeError Exception / SQL Injection)",
      "description": "Details of how this vulnerability was triggered during the simulation."
    }
  ],
  "severity": "Low | Medium | High | Critical",
  "recommendations": [
    "Actionable recommendation 1 (e.g. Implement input validation)",
    "Actionable recommendation 2 (e.g. Use parameterization for database queries)"
  ]
}
    `;

    const result = await model.generateContent(prompt);
    const text = result.response.text();
    
    console.log('🤖 Raw Gemini Response:', text);
    
    // Parse the output as JSON
    const report = JSON.parse(text);
    return report;

  } catch (error) {
    console.error('❌ Error calling Gemini API:', error);
    
    // Fallback Mock Report in case API key fails or rate-limits occur during the hackathon
    return {
      summary: `Failed to invoke Gemini API: ${error.message}. Showing simulation fallback report.`,
      rootCause: `The simulation encountered an API error. However, telemetry shows a simulated ${attackType} occurred causing elevated latency and error rates.`,
      vulnerabilities: [
        {
          name: "API Integration issue or simulated Vulnerability",
          description: "System was subjected to request floods or invalid login parameters leading to resource starvation/crashes."
        }
      ],
      severity: "High",
      recommendations: [
        "Check GEMINI_API_KEY value.",
        "Implement rate limiting.",
        "Catch unhandled exceptions globally."
      ]
    };
  }
}
