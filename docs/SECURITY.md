# Security controls

What the system does, where, and how it is checked. "Tested" points at an automated test; "Reviewed" means checked by reading the code or by a manual request.

| Area | Control | Where | Check |
| --- | --- | --- | --- |
| Authentication | JWT access tokens, 15 min default, hard cap 1 h; refresh tokens rotate and are stored only as a hash | `services/auth.js`, `config` | Tested (`rbac.test.js`: expiry, refresh rotation, old refresh token rejected) |
| Passwords | bcrypt (cost 12; 4 only under tests), never logged or returned | `services/auth.js`, `utils/logger.js` | Tested/Reviewed |
| Authorization (RBAC) | viewer < host < admin enforced by middleware on every route and on socket actions; UI hiding is never relied on | `middleware/auth.js`, `realtime/gateway.js` | Tested (17 RBAC tests, curl transcript in `docs/evidence/rbac-403-evidence.txt`) |
| Role management | Only admins can change roles; nobody can change their own role (so one admin always remains); a role change clears the user's refresh token; every change is logged with who, whom, from and to | `app.js` | Tested (`console.test.js`) |
| Password change | Requires the current password; new tokens are issued and all other sessions are revoked | `services/auth.js` | Tested (`console.test.js`) |
| Privilege escalation | Self-registration can only create viewer or host; admin only via `create-admin` or an existing admin | `services/auth.js`, `scripts/createAdmin.js` | Tested |
| WebSocket auth | JWT checked at the handshake and again on room-sensitive actions; expired tokens get `auth.expired` | `realtime/gateway.js` | Tested (`gateway.test.js`) |
| Input handling | Chat, questions, names and uploads are length-limited and stripped of markup and control characters on the server; Mongo operator keys (`$...`) are removed from every request body | `utils/sanitize.js` | Tested (stored-XSS chat test, e2e markup check) |
| Upload validation | Timelines are validated against a documented JSON Schema before anything is saved; invalid files change nothing | `ai/timelineSchema.js` | Tested + e2e (`admin-rejected-upload.png`) |
| Abuse limits | Login/register 30 per minute per IP, AI questions 10 per 10 s per user, chat and reaction rate limits per socket, 1 MB body limit | `app.js`, `gateway.js` | Tested (`rate_limited` test) |
| Transport and headers | Helmet defaults (HSTS, nosniff, frame deny), `x-powered-by` off; nginx adds nosniff, frame deny, referrer policy | `app.js`, `client/nginx.conf` | Tested (`production.test.js`) |
| CORS | Exact allow-list from `CLIENT_ORIGIN`; `*` refused in production | `config`, `config/validate.js` | Tested |
| Secrets | Only from environment variables; `.env` is git-ignored; production refuses missing, short or identical JWT secrets | `config/validate.js`, `.gitignore` | Tested |
| Payments | Card details are entered on Stripe's hosted page only and never reach this server. The server checks a payment by asking Stripe for the session (so a made-up id upgrades nobody), verifies webhook signatures with HMAC and a 5-minute window, and refuses the no-money demo checkout unless `BILLING_DEMO` allows it | `services/billing.js` | Tested (Stripe calls mocked) |
| Safe defaults | Production refuses `STORE=memory` and `SEED_ON_BOOT` (demo accounts); the compose file refuses to start without JWT secrets; MongoDB port bound to localhost only; API not published | `docker-compose.yml` | Reviewed (`docker compose config`) |
| Container hardening | API runs as non-root `node` user, production dependencies only | `server/Dockerfile` | Reviewed (not built here) |
| Dependencies | `npm audit --omit=dev` reports 0 vulnerabilities for server and client at the time of writing; CI fails on high severity | `.github/workflows/ci.yml` | Run |
| Error handling | Clients get a generic message and a `requestId`; stack traces only outside production | `app.js` | Tested |
| Auditability | Structured logs: request id, user id, room events, AI exchanges with a per-session correlation id | `middleware/requestContext.js`, `gateway.js` | Reviewed |

- A role change reaches a user who is already signed in only when their access token expires (15 minutes by default). Demotion is therefore not instant.

## Not covered (be honest in your viva)
- No email verification, password reset or MFA.
- No account lockout beyond the per-IP rate limit.
- Chat is sanitised on the way in, and React escapes on the way out; a custom CSP header on the web container is not set because the app plays videos from configurable third-party URLs.
- No penetration test; the controls above are checked by the project's own tests and manual requests.
- The Mongoose data layer has not been exercised by my automated tests (they run on the in-memory store); run the same flows against MongoDB yourself.
