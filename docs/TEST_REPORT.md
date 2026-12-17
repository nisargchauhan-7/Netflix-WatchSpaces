# Test report

Generated 2026-12-17T10:30:49.302Z by `npm run test:report` (a real Jest run, not hand-written).

**Result: 117 passed, 0 failed, 117 total, 9 suites.**

Environment: the server runs with the in-memory repository (`repos/memory.js`), which has the same interface as the MongoDB layer. Socket tests use real `socket.io-client` connections to a real listening server. MongoDB-backed queries are covered separately by running the app against MongoDB (see README); they are not part of this automated run.

## What is covered

| Suite | Area | Tests | Covers |
| --- | --- | --- | --- |
| `gateway.test.js` | Real-time gateway (live WebSocket clients) | 17/17 | Handshake auth, host-only playback, late-joiner sync (<250 ms), chat order/sanitising/persistence, trivia timing, grounded Q&A, voting, moderation, host disconnect/promotion, silent reconnect, token expiry, session end and analytics reconciliation, room capacity |
| `rbac.test.js` | Access control and HTTP API | 17/17 | JWT validation and expiry, refresh rotation, role enforcement (viewer/host/admin), membership checks, input validation, NoSQL operator injection, timeline upload rejection, recommendation refresh |
| `billing.test.js` | billing.test.js | 12/12 |  |
| `console.test.js` | console.test.js | 10/10 |  |
| `production.test.js` | production.test.js | 12/12 |  |
| `ai.test.js` | AI Content Engine | 18/18 | Grounded retrieval and citations, no-spoiler rule, graceful decline, LLM citation checking and fallback, trivia scheduling, variation vote tallying, timeline schema validation |
| `catalogue.test.js` | catalogue.test.js | 8/8 |  |
| `playbackState.test.js` | Playback state machine and drift correction | 16/16 | Transition table, invalid transitions, clock maths, drift thresholds (none / rate nudge / seek), latency compensation |
| `posters.test.js` | posters.test.js | 7/7 |  |

## Every test

### Real-time gateway (live WebSocket clients) (`gateway.test.js`)

- ✅ rejects unauthenticated sockets
- ✅ join returns a state snapshot; invite code is required for invite-only rooms
- ✅ only the host can drive playback; participants receive it and a late joiner syncs
- ✅ invalid transitions are rejected
- ✅ drift report: in-sync client gets no correction, lagging client gets a gentle rate nudge, far-off gets a seek
- ✅ chat is ordered, sanitized, persisted and replayed to a reconnecting client
- ✅ trivia card fires within 1s of its authored timestamp, once
- ✅ grounded Q&A over the socket cites sources and is broadcast to the room
- ✅ variation vote: tallied once, applied identically to every client
- ✅ moderation: mute, lock, remove (banned), transfer host
- ✅ host disconnect is deterministic: pause for all, then promote the earliest joiner after the grace window
- ✅ host reconnecting inside the grace window keeps the host role
- ✅ a quick reconnect resumes silently (no duplicate join/leave presence events)
- ✅ expired sockets are refused on room-sensitive actions until refreshed
- ✅ ending a session persists stats that reconcile with the event log and feeds the recommender
- ✅ capacity limit is enforced
- ✅ health endpoints

### Access control and HTTP API (`rbac.test.js`)

- ✅ authentication protected routes reject missing, malformed and tampered tokens
- ✅ authentication expired access tokens are rejected
- ✅ authentication access tokens live <= 1 hour
- ✅ authentication refresh rotates tokens and invalidates the old refresh token
- ✅ authentication wrong password and unknown user return the same message
- ✅ authentication register validates input and cannot self-assign admin
- ✅ authentication NoSQL operator injection in login is neutralised
- ✅ server-side RBAC every member can create a watch space (viewer and host are one tier)
- ✅ server-side RBAC viewer and host cannot use admin endpoints; admin can
- ✅ server-side RBAC host can create a room; response matches the PRD contract
- ✅ server-side RBAC room creation validates input
- ✅ server-side RBAC only members can read a room, its messages, analytics or ask the co-pilot
- ✅ server-side RBAC invite code is only revealed to the host
- ✅ admin timeline upload malformed uploads are rejected with a clear error and nothing is saved
- ✅ admin timeline upload valid YAML upload replaces the timeline and bumps the version
- ✅ admin timeline upload GET timeline validates the range
- ✅ recommendations & interactions new ratings change the rail without a redeploy

### billing.test.js (`billing.test.js`)

- ✅ plans and room size plans are public and describe the three tiers
- ✅ plans and room size a free account can host up to 8 people and gets a clear 402 above that
- ✅ plans and room size the default room size never exceeds the plan
- ✅ plans and room size a size outside 2 to 50 is still a 400, not a plan error
- ✅ plans and room size a paid plan raises the limit and the new plan shows on the account
- ✅ demo checkout requires sign-in and a valid paid plan
- ✅ demo checkout says demo, and refuses to buy the plan you already have
- ✅ demo checkout cancel returns the account to Free; cancelling Free is an error
- ✅ demo checkout when demo mode is off and no Stripe key is set, nobody can upgrade for free
- ✅ Stripe mode (Stripe calls are mocked) checkout creates a hosted Stripe session with the right amount and returns its address
- ✅ Stripe mode (Stripe calls are mocked) confirm upgrades only for a paid session that belongs to the same account
- ✅ Stripe mode (Stripe calls are mocked) webhook accepts only correctly signed events

### console.test.js (`console.test.js`)

- ✅ admin console is admin-only on the server /admin/users rejects anonymous, viewer and host
- ✅ admin console is admin-only on the server /admin/overview rejects anonymous, viewer and host
- ✅ admin console is admin-only on the server role changes are admin-only
- ✅ admin console is admin-only on the server users list never exposes password or token hashes
- ✅ admin console is admin-only on the server overview reports totals
- ✅ role changes admin can promote a user and the old refresh token stops working
- ✅ role changes rejects invalid roles, unknown users and changing your own role
- ✅ profile, onboarding and password display name is validated and sanitised
- ✅ profile, onboarding and password onboarding flag must be a boolean and is saved
- ✅ profile, onboarding and password changing password checks the current one and revokes other sessions

### production.test.js (`production.test.js`)

- ✅ production configuration checks a correct production config passes
- ✅ production configuration checks missing JWT secrets are refused
- ✅ production configuration checks short or identical secrets are refused
- ✅ production configuration checks memory store, seed-on-boot, wildcard CORS and missing MONGO_URI are refused
- ✅ production configuration checks localhost-only origin and missing TRUST_PROXY only warn
- ✅ production configuration checks development is not blocked by production rules
- ✅ production configuration checks access token lifetime above one hour is always refused
- ✅ operational endpoints /health/ready reports ready when the database answers
- ✅ operational endpoints /health/ready reports 503 when the database is down
- ✅ operational endpoints every response carries a request id; a valid incoming one is reused
- ✅ operational endpoints unknown routes return a JSON 404, not a stack trace
- ✅ operational endpoints security headers are set and the framework is not advertised

### AI Content Engine (`ai.test.js`)

- ✅ retrieval-grounded Q&A answers a character question from on-screen context and cites the entries used
- ✅ retrieval-grounded Q&A deictic "who is this" resolves to a character active now
- ✅ retrieval-grounded Q&A never uses events from the future (no spoilers)
- ✅ retrieval-grounded Q&A declines gracefully instead of fabricating when nothing relevant exists
- ✅ retrieval-grounded Q&A every cited id exists in the title timeline
- ✅ retrieval-grounded Q&A recap returns scenes in story order
- ✅ retrieval-grounded Q&A LLM answers are accepted only when they cite retrieved entries (hallucinated citations rejected)
- ✅ trivia scheduling fires each trivia exactly once as the clock crosses it
- ✅ trivia scheduling verbosity gates low-priority and non-trivia cards
- ✅ trivia scheduling seeking backwards re-arms cards; empty/negative intervals fire nothing
- ✅ variation voting majority wins
- ✅ variation voting tie resolves deterministically to the earliest option
- ✅ variation voting no votes -> original option; unknown option ids ignored
- ✅ timeline schema validation accepts valid timelines and assigns ids
- ✅ timeline schema validation rejects missing type-specific fields with a path and message
- ✅ timeline schema validation rejects unknown types, bad ts, duplicates and out-of-range timestamps
- ✅ timeline schema validation parses YAML and reports parse errors
- ✅ timeline schema validation shipped sample timelines are all valid

### catalogue.test.js (`catalogue.test.js`)

- ✅ sample catalogue data every entry has a name, a plausible year, 1-2 known genres and a runtime
- ✅ sample catalogue data names are unique and do not clash with the authored titles
- ✅ sample catalogue data every genre has enough titles for the recommender to learn from
- ✅ sample catalogue data both films and series are present
- ✅ authored titles stream addresses, when present, are https HLS playlists, and every title keeps a plain file fallback
- ✅ categories and series anime and cartoon pages have plenty to show, each with films and series
- ✅ categories and series the playable series has numbered seasons and episodes that each have a video
- ✅ categories and series a catalogue title with no episode guide is not playable

### Playback state machine and drift correction (`playbackState.test.js`)

- ✅ playback state machine position only advances while playing
- ✅ playback state machine seek while playing resumes playing after seekDone, at the seek target
- ✅ playback state machine seek while paused stays paused after seekDone
- ✅ playback state machine buffering holds the clock and resumes playing
- ✅ playback state machine rejects invalid transition paused -> bufferStart
- ✅ playback state machine rejects invalid transition paused -> seekDone
- ✅ playback state machine rejects invalid transition paused -> bufferEnd
- ✅ playback state machine rejects invalid transition playing -> seekDone
- ✅ playback state machine rejects invalid transition playing -> bufferEnd
- ✅ playback state machine rejects negative or non-numeric positions and clamps to duration
- ✅ playback state machine does not mutate its input
- ✅ drift correction within 100ms: no action
- ✅ drift correction small drift while playing: gentle playback-rate nudge, not a seek
- ✅ drift correction large drift: hard seek
- ✅ drift correction paused clients are seeked, not rate-adjusted
- ✅ drift correction driftOf compensates for latency

### posters.test.js (`posters.test.js`)

- ✅ poster helpers builds a TMDB image address only from a safe path
- ✅ poster helpers normalises names for matching
- ✅ poster helpers picks the result with the same name and a close year
- ✅ poster helpers returns null instead of guessing
- ✅ poster helpers accepts a TMDB subtitle only when the year matches too
- ✅ poster helpers ignores a leading "The" and punctuation
- ✅ poster helpers a different title that merely starts with the same words is not a match

## Requirement traceability (PRD section 6 acceptance criteria)

| Acceptance criterion | Test |
| --- | --- |
| New participant synced within 250 ms | gateway: "only the host can drive playback; participants receive it and a late joiner syncs" |
| Host pause/seek reflected within 1 s | same test (asserts delivery under 1 s) |
| Chat ordered and persisted; reconnecting client gets history | gateway: "chat is ordered, sanitized, persisted and replayed" |
| Host disconnect is deterministic and tested | gateway: "host disconnect is deterministic…" and "host reconnecting inside the grace window…" |
| Trivia within 1 s of its marker | gateway: "trivia card fires within 1s of its authored timestamp, once"; ai: "fires each trivia exactly once as the clock crosses it" |
| Answers grounded, cite entries, no fabrication | ai: grounded / no-spoiler / graceful decline / hallucinated-citation tests; gateway: "grounded Q&A over the socket" |
| Variation vote applied identically to all clients | gateway: "variation vote: tallied once, applied identically to every client" |
| Recommendations update with new interactions | rbac: "new ratings change the rail without a redeploy" |
| Analytics reconcile with the event log | gateway: "ending a session persists stats that reconcile with the event log" |
| Malformed uploads rejected with a clear error | rbac: "malformed uploads are rejected with a clear error and nothing is saved"; ai: schema tests |
| RBAC enforced server-side (HTTP and socket) | rbac: "server-side RBAC"; gateway: "only the host can drive playback", "moderation" |
| JWT ≤ 1 h, refresh flow, expiry re-validated on sockets | rbac: authentication tests; gateway: "expired sockets are refused…" |

## End-to-end (two real browsers)

The Playwright script in `e2e/e2e.cjs` drives a host and a viewer in two separate Chromium sessions against the running app (see `docs/evidence/`). Last run: all checks passed (sign-in, room creation, join by code, synced playback within 0.6 s, seek, pause, chat with markup stripped, grounded AI answer with sources, trivia card, host variation offer, group vote shown identically on both screens, session summary, dashboard analytics, admin rejection of a malformed timeline).

## Not covered

- Queries against a real MongoDB server (the Mongoose repository is exercised only when you run the app against MongoDB).
- Browser video playback over a real network, other browsers than Chromium, and mobile layouts.
- Load beyond 50 simulated clients.
