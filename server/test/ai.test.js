const { createEngine, tallyVotes } = require('../src/ai/engine');
const { dueCards, buildIndex, retrieve } = require('../src/ai/retrieval');
const { validateTimeline, parseTimeline } = require('../src/ai/timelineSchema');
const { titles } = require('../data/titles');

const bbb = (() => { const a = titles[0]; const v = validateTimeline({ events: a.events }); return { id: 't1', name: a.name, durationSeconds: a.durationSeconds, timeline: v.timeline, subtitleVersion: 1 }; })();
const noLlm = { enabled: () => false };

describe('retrieval-grounded Q&A', () => {
  const engine = createEngine({ llmClient: noLlm });

  test('answers a character question from on-screen context and cites the entries used', async () => {
    const r = await engine.ask({ title: bbb, currentTs: 200, question: 'Who is Frank?' });
    expect(r.grounded).toBe(true);
    expect(r.sourceEvents).toContain('bbb_c2');
    expect(r.answer).toMatch(/Frank/);
  });

  test('deictic "who is this" resolves to a character active now', async () => {
    const r = await engine.ask({ title: bbb, currentTs: 30, question: 'Who is this character?' });
    expect(r.sourceEvents[0]).toBe('bbb_c1');
  });

  test('never uses events from the future (no spoilers)', async () => {
    const early = await engine.ask({ title: bbb, currentTs: 30, question: 'Who is Frank?' });
    expect(early.grounded).toBe(false);
    expect(early.sourceEvents).toEqual([]);
  });

  test('declines gracefully instead of fabricating when nothing relevant exists', async () => {
    const r = await engine.ask({ title: bbb, currentTs: 590, question: 'What is the capital of France?' });
    expect(r.grounded).toBe(false);
    expect(r.sourceEvents).toEqual([]);
    expect(r.answer).toMatch(/don't have/i);
  });

  test('every cited id exists in the title timeline', async () => {
    const ids = new Set(bbb.timeline.map((e) => e.id));
    for (const q of ['Who is Rinky?', 'what does slapstick mean', 'who made this film', 'what happened so far']) {
      const r = await engine.ask({ title: bbb, currentTs: 590, question: q });
      r.sourceEvents.forEach((id) => expect(ids.has(id)).toBe(true));
    }
  });

  test('recap returns scenes in story order', async () => {
    const r = await engine.ask({ title: bbb, currentTs: 450, question: 'What happened so far?' });
    expect(r.sourceEvents.length).toBeGreaterThan(0);
    expect(r.sourceEvents.every((id) => id.startsWith('bbb_s'))).toBe(true);
  });

  test('LLM answers are accepted only when they cite retrieved entries (hallucinated citations rejected)', async () => {
    const fake = (out) => ({ enabled: () => true, generate: async () => out });
    const good = await createEngine({ llmClient: fake({ answer: 'Frank leads the rodents.', sources: ['bbb_c2'] }) }).ask({ title: bbb, currentTs: 200, question: 'Who is Frank?' });
    expect(good.mode).toBe('llm');
    const bad = await createEngine({ llmClient: fake({ answer: 'Frank is a dragon.', sources: ['evt_made_up'] }) }).ask({ title: bbb, currentTs: 200, question: 'Who is Frank?' });
    expect(bad.mode).toBe('extractive');
    expect(bad.answer).not.toMatch(/dragon/);
    const down = await createEngine({ llmClient: { enabled: () => true, generate: async () => { throw new Error('timeout'); } } }).ask({ title: bbb, currentTs: 200, question: 'Who is Frank?' });
    expect(down.grounded).toBe(true);
  });
});

describe('trivia scheduling', () => {
  const events = bbb.timeline;
  test('fires each trivia exactly once as the clock crosses it', () => {
    let prev = 0; const fired = [];
    for (let t = 0.2; t <= 600; t += 0.2) { dueCards(events, prev, t, 'normal').forEach((e) => fired.push(e.id)); prev = t; }
    const expected = events.filter((e) => e.type === 'trivia' && (e.priority || 'normal') !== 'low').map((e) => e.id);
    expect(fired).toEqual(expected);
  });
  test('verbosity gates low-priority and non-trivia cards', () => {
    expect(dueCards(events, 0, 600, 'minimal')).toHaveLength(0);
    expect(dueCards(events, 0, 600, 'chatty').length).toBeGreaterThan(dueCards(events, 0, 600, 'normal').length);
  });
  test('seeking backwards re-arms cards; empty/negative intervals fire nothing', () => {
    expect(dueCards(events, 100, 100, 'normal')).toHaveLength(0);
    expect(dueCards(events, 100, 50, 'normal')).toHaveLength(0);
    expect(dueCards(events, 10, 25, 'normal').map((e) => e.id)).toEqual(['bbb_t1']);
  });
});

describe('variation voting', () => {
  const opts = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  test('majority wins', () => expect(tallyVotes(opts, { u1: 'b', u2: 'b', u3: 'c' }).winningOptionId).toBe('b'));
  test('tie resolves deterministically to the earliest option', () => expect(tallyVotes(opts, { u1: 'c', u2: 'b' }).winningOptionId).toBe('b'));
  test('no votes -> original option; unknown option ids ignored', () => {
    expect(tallyVotes(opts, {}).winningOptionId).toBe('a');
    expect(tallyVotes(opts, { u1: 'zzz' }).totalVotes).toBe(0);
  });
});

describe('timeline schema validation', () => {
  const ok = { events: [{ ts: 5, type: 'trivia', text: 'hello' }] };
  test('accepts valid timelines and assigns ids', () => {
    const r = validateTimeline(ok);
    expect(r.ok).toBe(true); expect(r.timeline[0].id).toBe('evt_1');
  });
  test('rejects missing type-specific fields with a path and message', () => {
    const r = validateTimeline({ events: [{ ts: 1, type: 'character', name: 'X' }] });
    expect(r.ok).toBe(false);
    expect(r.errors.map((e) => e.message).join(' ')).toMatch(/characterId/);
  });
  test('rejects unknown types, bad ts, duplicates and out-of-range timestamps', () => {
    expect(validateTimeline({ events: [{ ts: 1, type: 'nope' }] }).ok).toBe(false);
    expect(validateTimeline({ events: [{ ts: -4, type: 'trivia', text: 'x' }] }).ok).toBe(false);
    expect(validateTimeline({ events: [{ id: 'a', ts: 1, type: 'trivia', text: 'x' }, { id: 'a', ts: 2, type: 'trivia', text: 'y' }] }).errors[0].message).toMatch(/duplicate/);
    expect(validateTimeline(ok, { durationSeconds: 3 }).errors[0].message).toMatch(/beyond/);
    expect(validateTimeline({ events: [] }).ok).toBe(false);
  });
  test('parses YAML and reports parse errors', () => {
    expect(parseTimeline('events:\n  - ts: 1\n    type: trivia\n    text: hi', 'yaml').value.events).toHaveLength(1);
    expect(parseTimeline('{not json', 'json').error).toMatch(/Could not parse/);
  });
  test('shipped sample timelines are all valid', () => {
    titles.forEach((t) => expect(validateTimeline({ events: t.events }, { durationSeconds: t.durationSeconds }).ok).toBe(true));
  });
});
