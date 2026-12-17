# Watch Spaces: AI-Driven Interactive Content & Social Watch Spaces

A synchronized group-viewing app with an AI co-pilot. Built for the Internmo traineeship (Full Stack Development, Advanced track) against the "AI-Driven Hyper-Personalized Interactive Content & Social Watch Spaces" PRD.

**Track:** A (full stack) · **Stack:** MERN (MongoDB, Express, React, Node.js) with Socket.IO, JavaScript only (no TypeScript)

## Run everything with Docker (one command)

```bash
cp .env.example .env        # then put two different random strings in JWT_SECRET and JWT_REFRESH_SECRET
docker compose up --build -d
docker compose exec server npm run seed:catalog   # 3 playable titles + a 65-title browse catalogue
docker compose exec -e ADMIN_PASSWORD='a-long-passphrase' server node scripts/createAdmin.js you@example.com "Your Name"
```
Open http://localhost:8080. Details, backups and limits: `docs/DEPLOYMENT.md`. Security controls: `docs/SECURITY.md`. Requirement-by-requirement status: `docs/PRD_COMPLIANCE.md`.

For development with hot reload use `docker compose up -d mongo` and run `server` and `client` from their folders as described below.

## The product
- **Watching:** open any title from Browse. Playable titles can be watched alone (quality levels on titles with an adaptive stream, speed, volume, subtitles, fullscreen, picture-in-picture, resume where you stopped) or with friends in a synced room. The player sits in the page like YouTube; **Theater** (T) widens it and **Full screen** (F) fills the screen. Shortcuts follow normal media players: Space/K play, J/L and arrows skip, up/down volume, M mute, 0-9 jump to a percentage, Home/End, `,` and `.` step a frame, `<` and `>` change speed, C captions, P picture-in-picture, N next episode, ? lists them all.
- **Series, anime and cartoons:** series pages show seasons and episodes with what is watched and what remains, and the next episode autoplays. Anime and Cartoons have their own pages. `npm run posters -- --apply` (needs a TMDB key) also fetches episode lists for the series.
- **Plans and payment:** Free allows rooms of up to 8 people, Pro 25, Studio 50. Checkout has two modes. With `STRIPE_SECRET_KEY` set to a Stripe **test** key (`sk_test_...`), people pay on Stripe's own page with the test card 4242 4242 4242 4242 and no real money moves. With `BILLING_DEMO=true` and no key, a clearly labelled demo checkout switches the plan with no card. Card numbers never reach this server. Cancel from Settings. See `docs/DEPLOYMENT.md`.
- **One member role:** every account can host a room. Admin is the only extra role.
- **Public site:** landing page, features, how it works, FAQ and a pricing page with a working checkout.
- **Accounts:** sign-up with a short onboarding (favourite genres and caption language), settings (profile, preferences, theme, password change).
- **Themes:** dark ("Velvet") and light ("Matinee"), follows your device and remembers your choice.
- **Admin console:** usage overview, people and roles, and the timeline manager.
- Screenshots in both themes: `docs/evidence/ui/`.

## What it does
- **Watch rooms:** a host creates a room, shares an invite code, and everyone watches the same frame (measured drift in `docs/PERFORMANCE.md`). Only the host drives playback; the server corrects drift with gentle playback-rate nudges, and hard-seeks only when far off.
- **Live chat and presence:** ordered messages, typing indicators, emoji reactions, connection-quality dots, reconnect without duplicate join events, host moderation (mute, remove, lock, transfer host).
- **AI co-pilot:** answers questions using retrieval over a per-title timeline (never anything the group hasn't reached yet), cites the entries it used, and says so when it has no answer. Optional LLM wording via any OpenAI-compatible endpoint; every citation is verified.
- **Approved variations:** localized caption lines and host-triggered group votes on pre-authored alternatives, applied identically for everyone.
- **Dashboard:** quick rejoin, recommendations (hybrid content-based + collaborative), watch history, per-session analytics reconciled with the event log.
- **Admin:** upload a title's timeline as JSON or YAML; it is validated against a documented schema.

## Run it
Prerequisites: Node 20+, MongoDB (Docker, local, or Atlas).

```bash
# 1) database
docker compose up -d                    # or point MONGO_URI at your own MongoDB

# 2) backend
cd server
cp .env.example .env                    # fill JWT_SECRET and JWT_REFRESH_SECRET
npm install
npm run seed                            # titles, demo users, generated interaction data
npm run dev                             # http://localhost:4000

# 3) frontend (new terminal)
cd client
npm install
npm run dev                             # http://localhost:5173
```

Demo logins (password `Password123!`): `host@watchspaces.dev`, `viewer@watchspaces.dev`, `viewer2@watchspaces.dev`, `admin@watchspaces.dev`.

**Try the demo path:** sign in as the host in one browser and a viewer in another (or a private window), create a room from Browse, join with the code, press play as the host, ask the co-pilot "Who is Frank?" after the 2:40 mark, start a vote when the variation offer appears.

No database handy? `cd server && STORE=memory SEED_ON_BOOT=true npm start` runs everything in memory (data resets on restart).

## Scripts
| Command (in `server/`) | Purpose |
| --- | --- |
| `npm test` | 117 unit and live-socket tests (in-memory store) |
| `npm run eval` | Offline recommender evaluation (Precision@5, two protocols) |
| `npm run test:report` | Runs the tests and writes `docs/TEST_REPORT.md` |
| `npm run evidence:recs` | Writes `docs/evidence/recommendations-sample.md` (rail + the data behind it) |
| `npm run loadtest -- 10` | Multi-client latency and drift measurement; writes `docs/perf-results.json` |
| `npm run seed` | Seed MongoDB |

## Configuration (environment variables)
See `server/.env.example`. Secrets are read only from the environment and are never committed.

## Documentation
- `docs/ARCHITECTURE.md` architecture, data model, key design decisions
- `docs/API_REFERENCE.md` every REST endpoint and WebSocket event with payloads
- `docs/PERFORMANCE.md` measured numbers against the PRD targets
- `docs/PRD_COMPLIANCE.md` every PRD requirement with status and evidence
- `docs/DEPLOYMENT.md` and `docs/SECURITY.md` running, backing up and securing it
- `docs/er-diagram.png` database ER diagram
- `docs/TEST_REPORT.md` what the tests cover and that they pass
- `docs/evidence/` screenshots, two-browser screen recordings, RBAC request transcript, recommendation rail with its data
- `docs/RETROSPECTIVE.md` what was built, what was descoped, what's next
- `e2e/` two-browser end-to-end test (Playwright)

## Sample video and timelines
The three sample titles are Blender Foundation open movies (CC-BY 3.0). The seeded video URLs point to Google's public sample bucket. If a URL is unreachable from your network, put your own `.mp4` URL in `server/data/titles.js` (or re-seed) and adjust the timeline timestamps in the Admin page to match your clip.
