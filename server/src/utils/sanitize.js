const TAG_RE = /<[^>]*>/g;

const CTRL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function sanitizeText(input, maxLen = 500) {
  if (typeof input !== 'string') return '';
  return input
    .replace(CTRL_RE, '')
    .replace(TAG_RE, '')
    .replace(/[<>]/g, '')
    .replace(/javascript:/gi, '')
    .trim()
    .slice(0, maxLen);
}

function stripOperators(value) {
  if (Array.isArray(value)) return value.map(stripOperators);
  if (value && typeof value === 'object') {
    const out = {};
    Object.keys(value).forEach((k) => {
      if (k.startsWith('$') || k.includes('.')) return;
      out[k] = stripOperators(value[k]);
    });
    return out;
  }
  return value;
}

function noSqlSanitize(req, _res, next) {
  if (req.body) req.body = stripOperators(req.body);
  if (req.query) {
    const cleaned = stripOperators({ ...req.query });
    Object.keys(req.query).forEach((k) => delete req.query[k]);
    Object.assign(req.query, cleaned);
  }
  next();
}

const isString = (v) => typeof v === 'string';
const isEmail = (v) => isString(v) && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 254;

module.exports = { sanitizeText, stripOperators, noSqlSanitize, isString, isEmail };