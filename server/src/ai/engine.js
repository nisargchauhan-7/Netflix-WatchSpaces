// AI Content Engine: ingest_timeline -> retrieve_context -> generate_answer / dueCards / variations.
// Kept independent from the socket layer so it can be unit-tested without a connection.
const { buildIndex, retrieve, dueCards } = require('./retrieval');
const llm = require('./llm');
const { sanitizeText } = require('../utils/sanitize');

const fmt = (s) => {
  const t = Math.floor(s);
  const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const sec = t % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(sec).padStart(2, '0')}`;
};

const NO_INFO = 'I don\'t have anything in this title\'s notes that answers that yet. Try asking about a character, a scene so far, or a word from the dialogue.';

function summarizeEvent(e) {
  return { id: e.id, type: e.type, ts: e.ts, label: e.name || e.term || (e.text || '').slice(0, 60) };
}

function extractive(hits) {
  const parts = hits.slice(0, 2).map(({ event: e }) => {
    switch (e.type) {
      case 'character': return `${e.name}: ${e.text} (first seen at ${fmt(e.ts)}).`;
      case 'glossary': return `"${e.term}" means: ${e.definition}`;
      case 'scene': return `${e.name} (${fmt(e.ts)}): ${e.text}`;
      default: return e.text;
    }
  });
  return parts.join(' ');
}

function createEngine({ llmClient = llm } = {}) {
  const cache = new Map(); // `${titleId}:${version}` -> { events, index }

  function ingest(title) {
    const key = `${title.id}:${title.subtitleVersion || 1}:${(title.timeline || []).length}`;
    let entry = cache.get(key);
    if (!entry) {
      for (const k of cache.keys()) if (k.startsWith(`${title.id}:`)) cache.delete(k); // drop stale versions
      const events = [...(title.timeline || [])].sort((a, b) => a.ts - b.ts);
      entry = { events, index: buildIndex(events) };
      cache.set(key, entry);
    }
    return entry;
  }

  async function ask({ title, currentTs, question }) {
    const q = sanitizeText(question, 300);
    const generatedAt = new Date().toISOString();
    if (!q) return { answer: 'Please type a question.', sourceEvents: [], sources: [], grounded: false, generatedAt };
    const { index } = ingest(title);
    const hits = retrieve(index, { question: q, currentTs: Number(currentTs) || 0, k: 3 });
    if (!hits.length) return { answer: NO_INFO, sourceEvents: [], sources: [], grounded: false, generatedAt };

    let answer = null; let used = null; let mode = 'extractive';
    if (llmClient.enabled()) {
      try {
        const context = hits.map(({ event: e }) => ({ id: e.id, type: e.type, at: fmt(e.ts), name: e.name || e.term, text: e.text || e.definition }));
        const out = await llmClient.generate({ question: q, context });
        const allowed = new Set(hits.map((h) => h.event.id));
        const cited = out.sources.filter((s) => allowed.has(s)); // reject hallucinated citations
        if (out.answer && cited.length) { answer = sanitizeText(out.answer, 600); used = cited; mode = 'llm'; }
      } catch (e) { /* fall through to the extractive path: keeps latency bounded and answers grounded */ }
    }
    if (!answer) { answer = extractive(hits); used = hits.slice(0, 2).map((h) => h.event.id); }
    const byId = new Map(hits.map((h) => [h.event.id, h.event]));
    return {
      answer, sourceEvents: used, sources: used.map((id) => summarizeEvent(byId.get(id))), grounded: true, mode, generatedAt,
    };
  }

  return {
    ingest,
    ask,
    dueCards: (title, prevTs, currTs, verbosity) => dueCards(ingest(title).events, prevTs, currTs, verbosity),
    eventsBetween: (title, from, to) => ingest(title).events.filter((e) => e.ts >= from && e.ts <= to),
    findEvent: (title, id) => ingest(title).events.find((e) => e.id === id) || null,
    variationPoint: (title, variationId) => ingest(title).events.find((e) => e.type === 'variationPoint' && e.variationId === variationId) || null,
  };
}

// Deterministic tally: most votes wins; ties resolve to the option listed first (the original).
function tallyVotes(options, votes) {
  const counts = Object.fromEntries(options.map((o) => [o.id, 0]));
  Object.values(votes).forEach((optId) => { if (optId in counts) counts[optId] += 1; });
  let winner = options[0].id;
  options.forEach((o) => { if (counts[o.id] > counts[winner]) winner = o.id; });
  return { counts, winningOptionId: winner, totalVotes: Object.values(counts).reduce((a, b) => a + b, 0) };
}

module.exports = { createEngine, tallyVotes, fmt, NO_INFO };
