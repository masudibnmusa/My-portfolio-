import { isIP } from 'node:net';
import { maxMessages, maxReplyLength, maxUserLength } from '../src/chatLimits.js';

const windowMs = 60_000;
const requestsPerClient = 12;
const requestsPerInstance = 120;
// shortcut: counters are per instance, use the Vercel firewall for a shared limit.
const clientRequests = new Map();
let windowEnds = 0;
let totalRequests = 0;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const messages = req.body?.messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > maxMessages || messages.length % 2 === 0 ||
      !messages.every((message, index) => {
        const userTurn = index % 2 === 0;
        return message?.role === (userTurn ? 'user' : 'model') &&
          typeof message.content === 'string' && message.content.trim().length > 0 &&
          message.content.length <= (userTurn ? maxUserLength : maxReplyLength);
      })) {
    return res.status(400).json({ error: 'Invalid chat messages' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on Vercel' });
  }

  const now = Date.now();
  if (now >= windowEnds) {
    clientRequests.clear();
    totalRequests = 0;
    windowEnds = now + windowMs;
  }
  const ip = process.env.VERCEL ? req.headers?.['x-vercel-forwarded-for'] : req.socket?.remoteAddress;
  const client = typeof ip === 'string' && isIP(ip) ? ip : 'unknown';
  const count = clientRequests.get(client) ?? 0;
  if (count >= requestsPerClient || totalRequests >= requestsPerInstance) {
    res.setHeader('Retry-After', String(Math.ceil((windowEnds - now) / 1000)));
    return res.status(429).json({ error: 'Too many chat requests. Try again in a minute.' });
  }
  clientRequests.set(client, count + 1);
  totalRequests += 1;

  const systemInstruction = `
    You are an AI assistant representing Masud Ibn Musa on his personal portfolio website.
    
    About Masud:
    - Software Engineering Student at Daffodil International University (DIU), Bangladesh.
    - Specialization: Backend development, system design, AI engineering, full-stack systems.
    - Programming Languages: Python, Java, JavaScript, C/C++.
    - Tools & Tech: MySQL, Git, Linux, VS Code, AI/ML models.
    - Key Projects: Slot Map (Classroom finder), Smart Library Management System, AI Chat Bot.
    - Email: masudibnmusa10@gmail.com
    - GitHub: github.com/masudibnmusa
    - LinkedIn: linkedin.com/in/masudibnmusa10

    Instructions:
    - Keep responses concise, polite, and professional (under 3 sentences when possible).
    - Answer questions accurately using Masud's details.
  `;

  const formattedContents = messages.map(msg => ({
    role: msg.role,
    parts: [{ text: msg.content }]
  }));

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: systemInstruction }]
          },
          contents: formattedContents,
          generationConfig: {
            temperature: 0.5,
            maxOutputTokens: 250
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error('Gemini API Error:', data);
      return res.status(500).json({ error: data.error?.message || 'API request failed' });
    }

    const replyText = data.candidates?.[0]?.content?.parts?.[0]?.text || "I'm having trouble processing that right now.";
    return res.status(200).json({ reply: replyText.slice(0, maxReplyLength) });

  } catch (err) {
    if (err.name === 'TimeoutError') {
      return res.status(504).json({ error: 'Chat reply timed out. Try again.' });
    }
    console.error('Server Handler Error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
