# API reference

Base URL `/api/v1`. JSON in and out. Authenticated routes need `Authorization: Bearer <accessToken>`. Errors look like `{ "error": "message" }` (validation failures from timeline uploads also include `errors: [{path, message}]`).

Roles: **member** (stored as `viewer`; the old `host` value is treated as the same tier) and **admin**. Every member can create rooms. Inside a room the Host is whoever created it.

## Auth
| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| POST | `/auth/register` | `{email, password (8+), displayName, role?: "viewer"\|"host"}` | 201 → `{accessToken, refreshToken, expiresIn, user}`. Admin cannot be self-assigned. |
| POST | `/auth/login` | `{email, password}` | Same response. Same 401 message for unknown user or wrong password. |
| POST | `/auth/refresh` | `{refreshToken}` | Rotates: the old refresh token stops working. |
| POST | `/auth/logout` | – | Revokes the refresh token. 204. |
| GET | `/auth/me` | – | `{user}` |
| PATCH | `/auth/me/preferences` | `{subtitleLocale?, genreAffinity?[]}` | e.g. `"hi"`, `"pt-BR"`. |

### Profile and account
| Method and path | Who | What |
| --- | --- | --- |
| `PATCH /auth/me/profile` | any signed-in user | Body `{ "displayName": "..." }` (2-40 characters, markup stripped). |
| `PATCH /auth/me/preferences` | any signed-in user | Body may include `subtitleLocale`, `genreAffinity` (up to 10) and `onboardingDone` (boolean). |
| `POST /auth/change-password` | any signed-in user | Body `{ "currentPassword", "newPassword" }` (8-100 characters). Returns a new session; every other device's refresh token stops working. 401 if the current password is wrong. |

## Catalog
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/titles?genre=` | Titles without timelines. |
| GET | `/titles/:id` | Includes `timelineEventCount`. |
| GET | `/titles/:id/timeline?from=&to=` | **PRD 7.3.2**. `{titleId, from, to, subtitleVersion, events:[{id, ts, type, ...}]}` |

## Watch spaces
| Method | Path | Role | Notes |
| --- | --- | --- | --- |
| POST | `/watch-spaces` | member | **PRD 7.3.1**. Body `{titleId, name?, privacy?: "invite"\|"public", maxParticipants?: 2-50, aiVerbosity?: "minimal"\|"normal"\|"chatty", votingEnabled?, triviaEnabled?}` → 201 `{watchSpaceId, inviteCode, status:"scheduled", hostUserId, createdAt, name}` |
| GET | `/watch-spaces` | any | Rooms you host or joined, with `live` flag. |
| POST | `/watch-spaces/join` | any | `{inviteCode}` → `{watchSpaceId, name, inviteCode, status}`. Joining the room itself happens over the socket. |
| GET | `/watch-spaces/:id` | member/admin | Invite code only shown to the host. |
| GET | `/watch-spaces/:id/messages?limit=` | member/admin | Persisted chat history. |
| POST | `/watch-spaces/:id/ai/ask` | member/admin | **PRD 7.3.3**. Body `{question, currentTs}` (the user comes from the JWT, a `userId` in the body is ignored). → `{answer, sourceEvents:[ids], sources:[{id,type,ts,label}], grounded, generatedAt}`. In a live room the answer is also broadcast. |
| GET | `/watch-spaces/:id/analytics` | member/admin | `{stats, snapshot, reconciled}` computed from the event log. |

## Dashboard
| Method | Path | Notes |
| --- | --- | --- |
| POST | `/interactions` | `{titleId, rating?: 1-5, watchedSeconds?, completed?}`; marks the recommender for retrain. |
| GET | `/recommendations?limit=` | `[{title, score, why}]` never includes already-seen titles. |
| GET | `/dashboard` | `{recentlyWatched, quickRejoin, upcoming, pastSessions, recommendations}` |

## Admin (role admin, enforced on the server)
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/admin/timeline-schema` | The JSON Schema used for validation. |
| POST | `/admin/timeline/validate` | `{content, format: "json"\|"yaml", durationSeconds?}` → 200 `{ok, eventCount}` or 422 `{ok:false, errors}` |
| PUT | `/admin/titles/:id/timeline` | `{content, format}`; 422 on invalid (nothing saved). Bumps `subtitleVersion`. |
| POST | `/admin/titles` | Create a title. |
| POST | `/admin/recommendations/retrain` | Force a retrain. |

### Admin console (role admin)
| Method and path | What |
| --- | --- |
| `GET /admin/users` | All people with role, join date and rooms hosted. Never includes password or token hashes. |
| `PATCH /admin/users/:id/role` | Body `{ "role": "viewer" \| "admin" }` (`host` is still accepted and means member). You cannot change your own role (400). The user's refresh token is cleared, so the new role applies from their next sign-in or within one access-token lifetime (15 minutes by default). |
| `GET /admin/overview` | Totals for people (by role), titles, rooms (live and finished), AI questions, chat messages, trivia cards, average peak audience, rooms created per day for 14 days and the five most used titles. |

## Health (no auth)
`GET /health` (process is up) · `GET /health/ready` (200 only when the database answers, otherwise 503; used by Docker and load balancers) · `GET /health/realtime` (gateway: rooms, sockets, uptime) · `GET /health/realtime/metrics` (per-room drift percentiles).

Every response carries an `X-Request-Id` header. Send your own `X-Request-Id` (8-64 letters, digits, `_` or `-`) to trace a request through the logs; 500 responses repeat it as `requestId` in the body.

---

# WebSocket events (Socket.IO)

Connect with `io(url, { auth: { token: <accessToken> } })`. Server→client events use this envelope:
`{ "event": "room.playback.update", "watchSpaceId": "…", "payload": { … }, "ts": 1690000000123 }`.
Client→server events take a plain payload and an acknowledgement callback returning `{ok: true, …}` or `{ok: false, error, code}`.

## Client → server
| Event | Payload | Who | Ack |
| --- | --- | --- | --- |
| `room.join` | `{watchSpaceId, inviteCode?}` | any (invite code required for invite-only rooms, unless host) | `{ok, serverNow, room, title, state, participants, applied, vote, pinned, messages, you}`; errors: `not_found`, `banned`, `locked`, `invite_required`, `full` |
| `room.leave` | – | member | – |
| `room.sync.ping` | `{clientSentAt}` | member | `{clientSentAt, serverReceivedAt, serverSentAt}` for clock/RTT estimation |
| `room.sync.report` | `{position, rtt}` | participant | `{ok, action: "none"\|"rate"\|"seek", rate?, durationMs?, drift, targetPosition}` |
| `room.playback.update` | `{state: "play"\|"pause"\|"seek"\|"seekDone"\|"bufferStart"\|"bufferEnd", positionSeconds}` | **host** | `{ok, state}` or `invalid_transition` / `forbidden` |
| `room.chat.message` | `{body}` | member (not muted) | `{ok, seq}` |
| `room.chat.typing` | – | member | – |
| `room.reaction` | `{emoji}` | member | – |
| `room.ai.ask` | `{question}` | member | `{ok, answer, sourceEvents, sources, grounded, …}` |
| `room.ai.pin` | `{eventId}` | host | `{ok}` |
| `room.ai.triviaRound` | – | host | `{ok}` |
| `room.variation.start` | `{variationId, durationMs?}` | host | `{ok}` |
| `room.variation.vote` | `{variationId, optionId}` | member | `{ok}` |
| `room.variation.apply` | `{variationId, optionId}` | host | `{ok}` (apply without a vote) |
| `room.mod.mute` | `{userId, muted}` | host | `{ok}` |
| `room.mod.remove` | `{userId}` | host | `{ok}` |
| `room.mod.lock` | `{locked}` | host | `{ok}` |
| `room.mod.transferHost` | `{userId}` | host | `{ok}` |
| `room.end` | – | host | `{ok, stats}` |
| `auth.refresh` | `{token}` | any | `{ok}` |

## Server → client (payloads)
| Event | Payload |
| --- | --- |
| `room.playback.update` | `{state, action, status, positionSeconds, serverTime, issuedBy}` |
| `room.presence.update` | `{participantId, displayName, action: "joined"\|"left"\|"quality", participantCount, participants[]}` |
| `room.chat.message` | `{messageId, seq, userId, displayName, body, tsSeconds, at, type}` |
| `room.chat.typing` | `{userId, displayName}` |
| `room.reaction` | `{userId, displayName, emoji}` |
| `room.ai.trivia` | `{eventId, kind, title, text, tsSeconds, onDemand?}` |
| `room.ai.answer` | `{questionId, userId, displayName, question, answer, sourceEvents, sources, grounded, seq, latencyMs}` |
| `room.ai.pinned` | `{eventId, kind, title, text, tsSeconds}` |
| `room.variation.offer` (host only) | `{variationId, options, tsSeconds, votingEnabled}` |
| `room.variation.voteOpen` | `{variationId, options, closesAt, tsSeconds, endTs}` |
| `room.variation.voteUpdate` | `{variationId, counts, totalVotes}` |
| `room.variation.applied` | `{variationId, winningOptionId, text, applyAtTs, endTs, counts?, totalVotes?}` |
| `room.host.disconnected` | `{graceMs, participants}` |
| `room.host.reconnected` | `{hostId}` |
| `room.host.changed` | `{hostId, hostName, reason, participants}` (`reason`: `host_timeout`, `transferred`) |
| `room.mod.muted` / `room.mod.locked` | `{userId, muted, participants}` / `{locked}` |
| `room.removed` | `{reason}` (sent to the removed user) |
| `room.ended` | `{reason, stats}` |
| `auth.expired` | `{ts}` (token expired; send `auth.refresh`) |

## Timeline file format
```json
{
  "events": [
    { "ts": 20, "type": "trivia", "text": "…" },
    { "ts": 40, "endTs": 120, "type": "character", "characterId": "c1", "name": "…", "text": "…" },
    { "ts": 25, "endTs": 40, "type": "subtitle", "text": "…", "alternates": { "hi": "…" } },
    { "ts": 200, "endTs": 215, "type": "variationPoint", "variationId": "v1",
      "options": [ { "id": "a", "label": "Original", "text": "…" }, { "id": "b", "label": "Alt", "text": "…" } ] }
  ]
}
```
Types: `scene`, `character`, `trivia`, `glossary`, `subtitle`, `variationPoint`. Full schema: `GET /admin/timeline-schema`.

## Billing

Plans: **Free** (rooms up to 8 people), **Pro** $9/month (25), **Studio** $29/month (50). Admins are not limited. Creating a room with `maxParticipants` above the plan limit returns **402** `{ error, details: { code: "plan_limit", limit } }`.

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/billing/plans` | none | `{ mode: "stripe"\|"demo"\|"off", test: boolean, plans: [{id, name, priceUsd, maxRoom}] }` |
| POST | `/billing/checkout` | member | Body `{plan: "pro"\|"studio"}`. Stripe mode: `{ url }` of a Stripe Checkout page. Demo mode: `{ demo: true, plan }`. Off: 503. Already on that plan: 400. |
| POST | `/billing/demo-activate` | member | Demo mode only (403 otherwise). Switches plan with no payment. Returns `{ user }`. |
| POST | `/billing/confirm` | member | Body `{sessionId}` from Stripe's return URL. The server asks Stripe for the session and upgrades only if it is paid and belongs to the caller. |
| POST | `/billing/cancel` | member | Cancels the Stripe subscription (when there is one) and returns to Free. |
| POST | `/billing/webhook` | Stripe signature | Raw body, `Stripe-Signature` checked with `STRIPE_WEBHOOK_SECRET` (HMAC SHA-256, 5-minute tolerance). Handles `checkout.session.completed` and `customer.subscription.deleted`. |

The account object returned by auth endpoints now includes `plan`.
