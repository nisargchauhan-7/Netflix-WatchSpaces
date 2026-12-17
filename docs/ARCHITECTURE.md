# Architecture overview

## Layers
```
React SPA (Vite)  ──REST /api/v1──►  Express app (auth, catalog, rooms, recommendations, analytics, admin)
      │                                      │
      └────Socket.IO (one room per watch space)──►  Realtime gateway (state machine, chat, presence, voting)
                                             │              │
                                             └──────► AI Content Engine (timeline ingest, retrieval, trivia, variations)
                                                            │
                                                     Repositories ──► MongoDB (Mongoose)
```
The gateway and the AI engine are separate modules (`src/realtime/`, `src/ai/`) even though they share a process, so they can be split later. The engine has no knowledge of sockets and is unit tested on its own.

## Data model (MongoDB)

![ER diagram](er-diagram.png)

(Source: `er-diagram.mmd`, Mermaid. Render with `npx -p @mermaid-js/mermaid-cli mmdc -i docs/er-diagram.mmd -o docs/er-diagram.png`.)

| Collection | Key fields | Notes |
| --- | --- | --- |
| `users` | email (unique), displayName, passwordHash, role, preferences{subtitleLocale, genreAffinity}, refreshTokenHash | roles: viewer, host, admin |
| `titles` | name, durationSeconds, genres[], videoAssetUrl, hasTimeline, subtitleVersion, **timeline[]** (embedded) | timeline is read as a whole far more than it is partially updated, so it is embedded (PRD 7.2.1) |
| `watchspaces` | titleId, hostUserId, inviteCode (unique), privacy, status, participantIds[], bannedUserIds[], settings{maxParticipants, aiVerbosity, votingEnabled, triviaEnabled}, stats (snapshot) | status: scheduled, live, ended |
| `chatmessages` | watchSpaceId (indexed), userId, type (chat/ai_answer/system), body, seq | `seq` gives a stable order |
| `sessionevents` | watchSpaceId (indexed), type, userId, at, meta | append-only log: join, leave, chat, ai_question, trivia, vote_open, variation_applied... |
| `interactions` | userId, titleId (unique together), watchedSeconds, completed, rating, coWatchedWith[] | trains the recommender |

If this were relational (PostgreSQL), `timeline_events` would be its own table with `(title_id, ts_seconds)` indexed, because range queries ("events between X and Y") become the hot path; with MongoDB we trade that for one document read plus an in-memory index built once per title version.

## Real-time design
- **Authoritative state lives in memory per room**: `{status, position, updatedAt}`; position is derived (`position + elapsed` while playing), so no per-heartbeat database writes. Only batched chat, the event log, and a session summary are persisted (flush every 2 s or 20 messages).
- **State machine** (`playbackState.js`): paused / playing / seeking / buffering with an explicit transition table; invalid transitions are rejected.
- **Drift correction**: clients estimate the server clock (NTP-style ping, lowest RTT) and report their position every 2 s; the server compares it with the room position at the report's send time (latency-compensated) and answers `none` (< 100 ms), `rate` (±5 % playback speed for just long enough, up to 1.5 s drift) or `seek`.
- **Host loss** is deterministic: pause for everyone immediately, flag the room, and after a grace window (10 s) promote the earliest-joined connected participant. If the host returns inside the window they keep the role.
- **Reconnect**: a participant whose last socket drops stays "present" for 8 s; reconnecting inside that window resumes silently (no duplicate join/leave events) and receives a fresh snapshot plus recent chat.
- **Authentication**: the JWT is verified at the socket handshake and again on every room-sensitive event (expiry check); `auth.refresh` swaps in a new token without reconnecting. Host-only events check the room's current host (or an admin) on the server.

## AI Content Engine
1. **Ingest**: timeline JSON/YAML is validated (Ajv schema + semantic checks), ids are assigned, events sorted by time, and a BM25 index is built per title version (cached).
2. **Retrieve**: only events with `ts <= currentTs` are searchable (no spoilers); active-now events are boosted; intent cues (who / meaning / trivia / recap) re-weight event types; a minimum score gates answers.
3. **Answer**: the default path composes the answer from the retrieved entries. If an LLM is configured it only sees those entries, must return JSON with citations, and its answer is accepted only if every cited id was in the retrieved set (otherwise the extractive answer is used). A 2.4 s timeout keeps latency bounded.
4. **Decline**: when nothing scores above the threshold the engine returns a "not in this title's notes" message with no sources.
5. **Variations**: only pre-authored options; votes are tallied deterministically (ties go to the earliest option) and applied to all clients at the authored timestamp.

## Security
JWT access tokens (15 min) + rotating refresh tokens (hash stored); bcrypt passwords; server-side RBAC on HTTP and sockets; input validation and tag/control-character stripping on chat, questions, names and uploads; `$`-operator stripping against NoSQL injection; helmet, CORS allow-list, rate limits on auth and AI endpoints; secrets only via environment variables.

## Recommendation engine
Content-based genre profile (centred on ratings) blended with item-item collaborative filtering on implicit "likes" and a small co-watch boost; blend weight 0.7 content / 0.3 collaborative (chosen from an offline sweep; see `PERFORMANCE.md` for the measured Precision@5). It retrains lazily when new interactions are recorded, so ratings and finished sessions change the rail without a redeploy.

## Observability
Every room event (join, leave, chat, trivia, votes, host changes) and every AI exchange (question, answer, cited event ids, grounded flag, answer mode, latency) is written as one structured JSON log line carrying a per-session `correlationId`. Passwords and tokens are redacted by the logger. Health: `GET /health` (API) and `GET /health/realtime` (gateway: rooms, sockets, uptime); `GET /health/realtime/metrics` exposes per-room drift percentiles.
