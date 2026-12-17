# Deployment and operations

The PRD scopes this as a single-operator system (no public internet deployment required), so "production ready" here means: **one command to run it, unsafe settings refused, observable, and recoverable**. It does not mean horizontally scaled.

## 1. One-command run (Docker)

```bash
cp .env.example .env
# put two different random values in JWT_SECRET and JWT_REFRESH_SECRET:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

docker compose up --build -d
docker compose ps                      # mongo, server and web should all become "healthy"
```

Open **http://localhost:8080**. The first start has no users and no titles, so create them:

```bash
# 1) the three playable titles with timelines, plus a 65-title browse catalogue (safe to run again)
docker compose exec server npm run seed:catalog

# To start the catalogue over: `docker compose down -v` deletes the database volume (all data), then repeat from the top.

# Optional: real posters from TMDB. Get a free key at https://www.themoviedb.org/settings/api, then:
docker compose exec -e TMDB_API_KEY=your_key server node scripts/fetchPosters.js --apply

# 2) your admin account (the password never appears in the command history of the container)
docker compose exec -e ADMIN_PASSWORD='choose-a-long-passphrase' server \
  node scripts/createAdmin.js you@example.com "Your Name"
```

Then register normal users in the web page (they become viewers; a host account is chosen at registration), or sign in as the admin to upload timelines.

**Want the demo accounts and generated recommendation data?** That is development-only (it creates users with a published password). Use the development setup in the README instead, or run `docker compose exec server node scripts/seed.js` on a throwaway machine (it only seeds an empty database).

### What runs where
| Container | Role | Reachable from |
| --- | --- | --- |
| `web` | nginx: serves the React build, forwards `/api`, `/health` and `/socket.io` to the API | your browser (port 8080) |
| `server` | Express API + Socket.IO gateway | only the `web` container |
| `mongo` | MongoDB 7 with a named volume | only your own machine (127.0.0.1) |

## 2. What the server refuses to do in production
When `NODE_ENV=production` the API checks its settings before it listens, and exits with a clear message if any of these is wrong: missing or short (under 32 characters) or identical JWT secrets, `MONGO_URI` not set, `STORE=memory`, `SEED_ON_BOOT=true` (would create accounts with a known password), `CLIENT_ORIGIN=*`. Softer problems (localhost-only origin, `TRUST_PROXY` not set) are logged as warnings. Tested in `server/test/production.test.js`.

## 3. Environment variables
| Variable | Default | Meaning |
| --- | --- | --- |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | none (required in production) | signing keys, 32+ characters, different from each other |
| `MONGO_URI` | none (required in production) | connection string; use a password-protected user for anything beyond your own machine |
| `CLIENT_ORIGIN` | `http://localhost:5173` | allowed browser origins for CORS and sockets, comma separated |
| `TRUST_PROXY` | `0` | set `1` behind nginx or a load balancer so rate limits use real client IPs |
| `JWT_ACCESS_TTL_SECONDS` | `900` | access token life, capped at 3600 (PRD) |
| `MONGO_CONNECT_RETRIES` | `10` | start-up retries while MongoDB is still booting |
| `SHUTDOWN_TIMEOUT_MS` | `10000` | after SIGTERM, force exit if connections will not drain |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | empty | optional OpenAI-compatible model; empty uses the built-in grounded extractive answers |
| `RECONNECT_GRACE_MS`, `HOST_GRACE_MS`, `IDLE_END_MS`, ... | see `server/src/config/index.js` | real-time timings |

## 4. Health, logs and monitoring
- `GET /health` is liveness, `GET /health/ready` is readiness (503 when MongoDB is unreachable), `GET /health/realtime` is the gateway. Docker uses the readiness one.
- Logs are one JSON object per line on stdout: `docker compose logs -f server`. Request lines carry `requestId`, status, duration and `userId`; room events and AI exchanges carry the session `correlationId`. Passwords and tokens are redacted. To follow one session: `docker compose logs server | grep <correlationId>`.
- `GET /health/realtime/metrics` shows per-room drift percentiles while a session is live.

## 5. Backup and restore (MongoDB)
```bash
# backup to a file on your machine
docker compose exec -T mongo mongodump --db watch_spaces --archive --gzip > watch_spaces_$(date +%F).archive.gz

# restore
docker compose exec -T mongo mongorestore --archive --gzip --drop < watch_spaces_2026-12-13.archive.gz
```

## 6. Updating
```bash
git pull
docker compose up --build -d      # rebuilds changed images, keeps the database volume
```
Shutdown is graceful: on SIGTERM the server flushes buffered chat and events to the database, stops room timers, closes sockets and the database connection, and exits (forced after `SHUTDOWN_TIMEOUT_MS`).

## 7. Putting it on the internet (not required by the PRD)
Put a TLS-terminating proxy in front of the `web` container (Caddy, Cloudflare, or your cloud's load balancer), set `CLIENT_ORIGIN` to your real `https://` origin, keep `TRUST_PROXY=1`, and do not publish port 27017. WebSockets must be allowed through that proxy. Serving the sample videos from your own storage is recommended instead of the Google-hosted sample URLs.

## 8. Known limits (honest list)
- **One API process.** Room state (playback, presence, votes) is held in memory by the process that owns the room, which keeps sync fast and deterministic. Running several API instances would need sticky routing by room id plus a Socket.IO adapter; that is the stretch goal the PRD mentions and is not built.
- **A restart resets live playback state.** Chat history and the event log are persisted, and a room is rebuilt from the database the next time someone joins, but its playback position is not stored, so it comes back paused at the start and the host presses play again. Votes in progress are lost.
- **Refresh tokens are stored hashed but there is no per-device session list**, and no email verification or password reset (out of the PRD's scope).
- **Docker images and the Compose stack were validated for syntax but not built in my sandbox (no Docker daemon there).** Your first `docker compose up --build` is their first real run; send me any error.

## Payments

| Variable | Meaning |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe secret key. Use a **test** key (`sk_test_...`) for a project or demo: test cards only, no real money. Setting a live key (`sk_live_...`) takes real payments and needs a verified Stripe account, which is your own responsibility. |
| `STRIPE_WEBHOOK_SECRET` | Optional. Signing secret of a webhook endpoint pointing at `/api/v1/billing/webhook`. The app also confirms each payment itself when Stripe sends the buyer back, so the webhook is a safety net. |
| `BILLING_DEMO` | `true` turns on the no-money demo checkout when no Stripe key is set. Defaults to on outside production and off in production. Turn it off on any site where plans should cost money. |
| `PUBLIC_URL` | The address people open the site at. Stripe returns buyers there. Docker default `http://localhost:8080`. |

Card details are typed on Stripe's page only. This server and the database never receive or store them; it keeps the Stripe customer and subscription ids. Test card: `4242 4242 4242 4242`, any future date, any CVC.
