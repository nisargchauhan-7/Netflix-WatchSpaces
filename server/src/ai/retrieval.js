// Retrieval over a title's timeline: BM25-style lexical scoring + timeline-aware boosts.
// Only events at or before the current timestamp are searchable (no spoilers, and the AI can
// never cite something the group has not reached yet).

const STOP = new Set(('a an and are as at be but by for from has have he her him his how i if in is it its just me my of on or our she so that the their them then there these they this those to was we were what when where which who whom why will with you your do does did about tell can could would should into out up down over under again more most some such no nor not only own same than too very s t am been being here now scene character').split(' '));

function stem(w) {
  return w.replace(/(ing|edly|ed|es|s)$/i, (m, g, off) => (off >= 3 ? '' : m));
}
function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9ऀ-෿\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .map(stem)
    .filter(Boolean);
}

function eventText(e) {
  return [e.name, e.characterId, e.term, e.text, e.definition, ...(e.options || []).map((o) => o.label)].filter(Boolean).join(' ');
}

const RETRIEVABLE = new Set(['scene', 'character', 'trivia', 'glossary']);

function buildIndex(events) {
  const docs = events.filter((e) => RETRIEVABLE.has(e.type)).map((e) => {
    const tokens = tokenize(eventText(e));
    const tf = new Map();
    tokens.forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));
    return { event: e, tf, len: tokens.length };
  });
  const df = new Map();
  docs.forEach((d) => d.tf.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1)));
  const avgLen = docs.reduce((s, d) => s + d.len, 0) / (docs.length || 1);
  return { docs, df, avgLen, n: docs.length };
}

const INTENT = {
  who: /\b(who|character|person|actor|name)\b/i,
  define: /\b(mean|means|meaning|define|definition|word|term|what is a|what's a)\b/i,
  trivia: /\b(fun fact|trivia|filmed|made|made by|created|produced|behind the scenes|license|released|director)\b/i,
  recap: /\b(what happened|recap|so far|earlier|before|previously|missed|summary|summari[sz]e)\b/i,
};

const MIN_SCORE = 0.9;

function retrieve(index, { question, currentTs, k = 3 }) {
  const qTokens = tokenize(question);
  const deicticQ = /\b(this|that|just|he|she|they|him|her|now|on screen)\b/i.test(question);
  if (!qTokens.length) {
    // "Who is this?" has no content words; answer with whichever character is on screen right now.
    if (INTENT.who.test(question) && deicticQ) {
      return index.docs.map((d) => d.event)
        .filter((e) => e.type === 'character' && e.ts <= currentTs && currentTs <= (e.endTs !== undefined ? e.endTs : e.ts + 30))
        .sort((a, b) => b.ts - a.ts).slice(0, k).map((e) => ({ event: e, score: 1 }));
    }
    return [];
  }
  const k1 = 1.4; const b = 0.75;
  const scored = [];

  index.docs.forEach((d) => {
    const e = d.event;
    if (e.ts > currentTs) return; // never look ahead
    let score = 0;
    qTokens.forEach((t) => {
      const f = d.tf.get(t);
      if (!f) return;
      const df = index.df.get(t) || 0;
      const idf = Math.log(1 + (index.n - df + 0.5) / (df + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + b * (d.len / index.avgLen))));
    });
    scored.push({ e, lexical: score });
  });

  const wantsWho = INTENT.who.test(question);
  const wantsDefine = INTENT.define.test(question);
  const wantsTrivia = INTENT.trivia.test(question);
  const wantsRecap = INTENT.recap.test(question);

  const results = scored.map(({ e, lexical }) => {
    const end = e.endTs !== undefined ? e.endTs : e.ts + 30;
    const active = e.ts <= currentTs && currentTs <= end;
    const recent = currentTs - e.ts <= 45;
    let score = lexical;
    // Intent boosts only apply when something lexically matched, or for "this character"-style
    // deictic questions where the answer is whatever is on screen right now.
    const deictic = /\b(this|that|just|he|she|they|him|her|now|on screen)\b/i.test(question);
    if (wantsWho && e.type === 'character') score += deictic && active ? 3 : lexical > 0 ? lexical * 0.6 : 0;
    if (wantsDefine && e.type === 'glossary') score += lexical * 0.6;
    if (wantsTrivia && e.type === 'trivia') score += lexical * 0.4;
    if (wantsRecap && e.type === 'scene') score += 1.2 + lexical * 0.5;
    if (score > 0 && active) score *= 1.4;
    else if (score > 0 && recent) score *= 1.15;
    return { event: e, score };
  }).filter((r) => r.score >= MIN_SCORE).sort((a, b) => b.score - a.score || b.event.ts - a.event.ts);

  if (wantsRecap) {
    // A recap wants the story so far, in order, not just the single best match.
    const scenes = scored.filter((s) => s.e.type === 'scene').map((s) => s.e).sort((a, b) => a.ts - b.ts).slice(-4);
    if (scenes.length) return scenes.map((e) => ({ event: e, score: 1 }));
  }
  return results.slice(0, k);
}

// Trivia/context cards due in the half-open interval (prev, curr]. Pure, used by the room ticker.
const VERBOSITY_MIN_PRIORITY = { minimal: ['high'], normal: ['high', 'normal'], chatty: ['high', 'normal', 'low'] };
function dueCards(events, prevTs, currTs, verbosity = 'normal') {
  if (currTs <= prevTs) return [];
  const allowed = VERBOSITY_MIN_PRIORITY[verbosity] || VERBOSITY_MIN_PRIORITY.normal;
  return events.filter((e) => {
    if (!(e.ts > prevTs && e.ts <= currTs)) return false;
    if (e.type === 'trivia') return allowed.includes(e.priority || 'normal');
    if (verbosity === 'chatty' && (e.type === 'scene' || e.type === 'glossary')) return true;
    return false;
  });
}

module.exports = { tokenize, buildIndex, retrieve, dueCards, MIN_SCORE };
