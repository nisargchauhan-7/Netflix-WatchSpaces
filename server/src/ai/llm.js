// Optional hosted/open-source LLM via any OpenAI-compatible /chat/completions endpoint
// (OpenAI, Groq, Gemini's OpenAI-compat endpoint, Ollama, vLLM...). The model only ever sees the
// retrieved timeline entries and must cite their ids; the engine verifies the citations.
const config = require('../config');

const enabled = () => Boolean(config.llm.baseUrl && config.llm.apiKey && config.llm.model);

const SYSTEM = [
  'You are the AI co-pilot of a group watch party.',
  'Answer the viewer\'s question using ONLY the CONTEXT entries provided. Do not use outside knowledge.',
  'If the context does not contain the answer, reply with {"answer":"","sources":[]}.',
  'Reply with strict JSON: {"answer": string (max 2 sentences), "sources": [entry ids you used]}.',
].join(' ');

async function generate({ question, context, fetchImpl = fetch }) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), config.llm.timeoutMs);
  try {
    const res = await fetchImpl(`${config.llm.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.llm.apiKey}` },
      body: JSON.stringify({
        model: config.llm.model,
        temperature: 0.2,
        max_tokens: 200,
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: `CONTEXT:\n${JSON.stringify(context)}\n\nQUESTION: ${question}` },
        ],
      }),
    });
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
    const data = await res.json();
    const text = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    const m = text && text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('LLM returned no JSON');
    const parsed = JSON.parse(m[0]);
    return { answer: String(parsed.answer || ''), sources: Array.isArray(parsed.sources) ? parsed.sources.map(String) : [] };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { enabled, generate };
