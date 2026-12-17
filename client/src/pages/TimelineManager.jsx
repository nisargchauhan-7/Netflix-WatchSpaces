import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

const EXAMPLE = `{
  "events": [
    { "ts": 20, "type": "trivia", "text": "An interesting fact shown at 0:20." },
    { "ts": 40, "endTs": 120, "type": "character", "characterId": "hero", "name": "Hero", "text": "Who they are." },
    { "ts": 200, "endTs": 215, "type": "variationPoint", "variationId": "v1", "options": [
      { "id": "a", "label": "Original", "text": "Original caption" },
      { "id": "b", "label": "Alternate", "text": "Alternate caption" }
    ] }
  ]
}`;

export default function TimelineManager() {
  const [titles, setTitles] = useState([]);
  const [titleId, setTitleId] = useState('');
  const [format, setFormat] = useState('json');
  const [content, setContent] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api('/titles').then((r) => { setTitles(r.titles); if (r.titles[0]) setTitleId((r.titles.find((t) => t.hasTimeline) || r.titles[0]).id); }); }, []);
  const title = titles.find((t) => t.id === titleId);

  async function loadFile(e) {
    const f = e.target.files[0];
    if (!f) return;
    setFormat(/\.ya?ml$/i.test(f.name) ? 'yaml' : 'json');
    setContent(await f.text());
  }
  async function run(kind) {
    setBusy(true); setResult(null);
    try {
      const r = kind === 'validate'
        ? await api('/admin/timeline/validate', { method: 'POST', body: { content, format, durationSeconds: title && title.durationSeconds } })
        : await api(`/admin/titles/${titleId}/timeline`, { method: 'PUT', body: { content, format } });
      setResult({ ok: true, message: kind === 'validate' ? `Valid. ${r.eventCount} events.` : `Uploaded ${r.eventCount} events (version ${r.subtitleVersion}).` });
    } catch (e) {
      setResult({ ok: false, message: e.status === 422 ? 'Rejected: this timeline is not valid. Nothing was saved. Fix these problems and try again:' : e.message, errors: (e.details && e.details.errors) || [] });
    } finally { setBusy(false); }
  }

  return (
    <section>
      <h2 style={{ marginTop: 0 }}>Timeline manager</h2>
      <p className="muted">Upload a title's metadata timeline (JSON or YAML). Uploads are validated against the schema; malformed files are rejected and nothing is saved.</p>
      <div className="grid-2">
        <div className="stack">
          <label>Title
            <select value={titleId} onChange={(e) => setTitleId(e.target.value)}>
              {titles.map((t) => <option key={t.id} value={t.id}>{t.name}{t.hasTimeline ? '' : ' (no video)'}</option>)}
            </select>
          </label>
          <label>Format
            <select value={format} onChange={(e) => setFormat(e.target.value)}><option value="json">JSON</option><option value="yaml">YAML</option></select>
          </label>
          <label>Load from file<input type="file" accept=".json,.yaml,.yml" onChange={loadFile} /></label>
          <label>Timeline<textarea rows={16} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Paste a timeline here…" spellCheck={false} /></label>
          <div className="row gap">
            <button className="btn ghost" disabled={busy || !content} onClick={() => run('validate')}>Validate only</button>
            <button className="btn primary" disabled={busy || !content || !titleId} onClick={() => run('upload')}>Validate and upload</button>
            <button className="btn ghost" onClick={() => { setFormat('json'); setContent(EXAMPLE); }}>Insert example</button>
          </div>
          {result && (
            <div className={`alert ${result.ok ? 'ok' : 'error'}`} role="status">
              <strong>{result.message}</strong>
              {result.errors && result.errors.length > 0 && (
                <ul>{result.errors.map((er, i) => <li key={i}><code>{er.path}</code> {er.message}</li>)}</ul>
              )}
            </div>
          )}
        </div>
        <div className="card">
          <h3>Event types</h3>
          <ul className="small">
            <li><code>trivia</code>: needs <code>text</code></li>
            <li><code>scene</code>: needs <code>name</code>, <code>text</code></li>
            <li><code>character</code>: needs <code>characterId</code>, <code>name</code>, <code>text</code>; add <code>endTs</code> for the window it is on screen</li>
            <li><code>glossary</code>: needs <code>term</code>, <code>definition</code></li>
            <li><code>subtitle</code>: needs <code>text</code>, <code>endTs</code>; optional <code>alternates</code> like <code>{'{"hi": "…"}'}</code></li>
            <li><code>variationPoint</code>: needs <code>variationId</code>, <code>endTs</code>, and 2+ <code>options</code></li>
          </ul>
          <p className="small muted">Every event needs <code>ts</code> (seconds). Optional <code>priority</code>: high, normal, low (controls which cards appear at each AI verbosity).</p>
          <pre className="code-block">{EXAMPLE}</pre>
        </div>
      </div>
    </section>
  );
}
