# Evidence

These files were produced by running the project's own scripts, in the development sandbox. **For your submission, produce your own copies on your machine** (the PRD asks for evidence from your running system) and replace or add to these.

| File | What it shows | How to reproduce |
| --- | --- | --- |
| `videos/host-session.webm`, `videos/viewer-session.webm` | Two real browser sessions in the same Watch Space: sync, seek, pause, chat, AI answer with sources, trivia, group vote, session end | `e2e/e2e.cjs` (see header of that file) |
| `viewer-room.png`, `host-room.png`, `host-vote.png` | The room with the AI panel, the applied vote caption, the vote in progress | same |
| `host-dashboard.png` | Dashboard: recommendation rail, history, past-session analytics | same |
| `admin-rejected-upload.png`, `videos/admin-session.webm` | A malformed timeline rejected with a clear error | same |
| `rbac-403-evidence.txt` | Viewer/host tokens rejected (403) on host/admin actions; no token and forged token rejected (401) | `curl` commands are shown in the file |
| `recommendations-sample.md` | A user's interaction data next to the rail it produced | `npm run evidence:recs` |
| `../TEST_REPORT.md` | Test results | `npm run test:report` |
| `../perf-results.json`, `../PERFORMANCE.md` | Measured latency, drift and join success | `npm run loadtest -- 49` |
