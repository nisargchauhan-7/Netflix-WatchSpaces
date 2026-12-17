// Documented schema for a title's metadata timeline (JSON or YAML upload).
const Ajv = require('ajv');
const YAML = require('yaml');

const EVENT_TYPES = ['scene', 'character', 'trivia', 'glossary', 'subtitle', 'variationPoint'];

const timelineSchema = {
  $id: 'timeline.schema.json',
  type: 'object',
  required: ['events'],
  additionalProperties: false,
  properties: {
    version: { type: 'integer', minimum: 1 },
    events: {
      type: 'array', minItems: 1, maxItems: 2000,
      items: {
        type: 'object',
        required: ['ts', 'type'],
        properties: {
          id: { type: 'string', maxLength: 64 },
          ts: { type: 'number', minimum: 0 },
          endTs: { type: 'number', minimum: 0 },
          type: { enum: EVENT_TYPES },
          priority: { enum: ['high', 'normal', 'low'] },
          text: { type: 'string', maxLength: 1000 },
          name: { type: 'string', maxLength: 120 },
          characterId: { type: 'string', maxLength: 64 },
          term: { type: 'string', maxLength: 120 },
          definition: { type: 'string', maxLength: 1000 },
          alternates: { type: 'object', additionalProperties: { type: 'string', maxLength: 1000 } },
          variationId: { type: 'string', maxLength: 64 },
          options: {
            type: 'array', minItems: 2, maxItems: 6,
            items: {
              type: 'object', required: ['id', 'label'],
              properties: { id: { type: 'string' }, label: { type: 'string' }, text: { type: 'string' } },
              additionalProperties: false,
            },
          },
        },
        allOf: [
          { if: { properties: { type: { const: 'trivia' } } }, then: { required: ['text'] } },
          { if: { properties: { type: { const: 'scene' } } }, then: { required: ['name', 'text'] } },
          { if: { properties: { type: { const: 'character' } } }, then: { required: ['characterId', 'name', 'text'] } },
          { if: { properties: { type: { const: 'glossary' } } }, then: { required: ['term', 'definition'] } },
          { if: { properties: { type: { const: 'subtitle' } } }, then: { required: ['text', 'endTs'] } },
          { if: { properties: { type: { const: 'variationPoint' } } }, then: { required: ['variationId', 'options', 'endTs'] } },
        ],
        additionalProperties: false,
      },
    },
  },
};

const ajv = new Ajv({ allErrors: true, strict: false });
const validateSchema = ajv.compile(timelineSchema);

function parseTimeline(content, format = 'json') {
  try {
    return { value: format === 'yaml' ? YAML.parse(content) : JSON.parse(content) };
  } catch (e) {
    return { error: `Could not parse ${format.toUpperCase()}: ${e.message}` };
  }
}

// Returns { ok, errors:[{path,message}], timeline } where timeline has ids assigned and events sorted by ts.
function validateTimeline(raw, { durationSeconds } = {}) {
  const errors = [];
  if (!validateSchema(raw)) {
    validateSchema.errors.forEach((e) => {
      // Skip the noisy "must match then schema" wrapper; the nested 'required' error is the useful one.
      if (e.keyword === 'if') return;
      errors.push({ path: e.instancePath || '/', message: e.message + (e.params && e.params.missingProperty ? ` (${e.params.missingProperty})` : '') });
    });
    return { ok: false, errors };
  }
  const seen = new Set();
  const varIds = new Set();
  raw.events.forEach((e, i) => {
    const p = `/events/${i}`;
    if (e.endTs !== undefined && e.endTs < e.ts) errors.push({ path: `${p}/endTs`, message: 'endTs must be >= ts' });
    if (durationSeconds && e.ts > durationSeconds) errors.push({ path: `${p}/ts`, message: `ts ${e.ts} is beyond the title duration (${durationSeconds}s)` });
    if (e.id) {
      if (seen.has(e.id)) errors.push({ path: `${p}/id`, message: `duplicate id "${e.id}"` });
      seen.add(e.id);
    }
    if (e.type === 'variationPoint') {
      if (varIds.has(e.variationId)) errors.push({ path: `${p}/variationId`, message: `duplicate variationId "${e.variationId}"` });
      varIds.add(e.variationId);
      const ids = e.options.map((o) => o.id);
      if (new Set(ids).size !== ids.length) errors.push({ path: `${p}/options`, message: 'option ids must be unique' });
    }
  });
  if (errors.length) return { ok: false, errors };

  let n = 0;
  const events = raw.events
    .map((e) => ({ ...e }))
    .sort((a, b) => a.ts - b.ts)
    .map((e) => {
      if (!e.id) { do { n += 1; } while (seen.has(`evt_${n}`)); e.id = `evt_${n}`; seen.add(e.id); }
      return e;
    });
  return { ok: true, errors: [], timeline: events, version: raw.version || 1 };
}

module.exports = { timelineSchema, validateTimeline, parseTimeline, EVENT_TYPES };
