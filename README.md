# WatchSpaces: Netflix-Inspired Social Watch Platform

WatchSpaces is a full-stack web application for watching movies and series with other people in synchronized virtual rooms. It combines shared playback, live room interaction, content discovery, and an AI co-pilot that answers questions using a title's curated timeline notes.

> This is an independent portfolio/internship project. It is not affiliated with, endorsed by, or sponsored by Netflix. The project does not include Netflix's proprietary catalogue or grant access to copyrighted streams. Add only media URLs that you own or are authorized to use.

## Project information

| Item | Details |
|---|---|
| Project | WatchSpaces |
| Type | Full-stack web application |
| Frontend | React 19, Vite, React Router |
| Backend | Node.js, Express 5 |
| Database | MongoDB with Mongoose |
| Real-time communication | Socket.IO |
| Authentication | JWT access and refresh tokens, bcryptjs |
| AI | Retrieval-grounded answers with optional OpenAI-compatible LLM provider |
| Payments | Optional Stripe Checkout integration and clearly labelled demo checkout |
| Deployment | Add your actual deployed frontend and API URLs here before submission |

## Main features

### Accounts and profiles
- Register, sign in, refresh sessions, sign out, and change password.
- Role-based access for members, hosts, and administrators.
- Save profile and viewing preferences, including preferred subtitle locale and genres.

### Catalogue and discovery
- Browse movies, web series, anime, and animated content from the configured catalogue.
- Filter titles by genre and open title detail pages.
- View seasons, episodes, and title information where available.
- Receive recommendations based on viewing interactions and selected genre preferences.

### Synchronized watch rooms
- Create a watch space for a title and invite others with a room code or link.
- Join an existing room.
- Synchronize playback and handle reconnects.
- Show room participants and presence.
- Use host controls and room access controls.
- Chat with other room members and vote on group choices.

### AI co-pilot and timeline
- Ask questions about a title while watching.
- Retrieve relevant character, scene, and glossary notes from the title timeline.
- Return source references for grounded answers.
- Use an optional compatible language-model API; a built-in extractive answer path is available when no LLM provider is configured.
- Let administrators validate and update title timelines.

### Plans and administration
- Free, Pro, and Studio plan definitions with different room-size limits.
- Optional Stripe subscription checkout.
- Demo checkout mode for development; it does not charge a card.
- Admin tools for user roles, catalogue timelines, and overview information.

## Technology stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite, React Router |
| Styling | CSS |
| API | Node.js, Express 5 |
| Database | MongoDB, Mongoose |
| Real-time | Socket.IO and socket.io-client |
| Authentication | JSON Web Tokens, bcryptjs |
| Validation and security | AJV, Helmet, CORS, express-rate-limit, input sanitization |
| AI | Retrieval/indexing pipeline, optional OpenAI-compatible API |
| Payments | Stripe API (optional) |
| Testing | Jest, Supertest / Socket.IO test clients |
| Containerization | Docker, Docker Compose |

## Repository structure

```text
watch-spaces/
├── client/
│   ├── public/
│   └── src/
│       ├── components/     Reusable interface and room components
│       ├── hooks/          Client-side hooks
│       ├── lib/            API and utility modules
│       └── pages/          Application pages
├── server/
│   ├── src/
│   │   ├── ai/             Retrieval-grounded AI engine
│   │   ├── config/         Configuration and validation
│   │   ├── lib/            Shared server libraries
│   │   ├── middleware/     Authentication and request middleware
│   │   ├── models/         Data models
│   │   ├── realtime/       Socket.IO gateway and playback state
│   │   ├── recs/           Recommendation logic
│   │   ├── repos/          MongoDB and in-memory repositories
│   │   ├── services/       Authentication, billing and recommendations
│   │   └── utils/          Shared utilities
│   ├── scripts/            Seed, admin, catalogue and evaluation scripts
│   └── test/               Automated tests
├── docs/                   Project evidence and performance results
├── .env.example            Docker Compose environment template
└── docker-compose.yml
```

## Requirements

- Node.js 20 or newer
- npm
- MongoDB 7 or a MongoDB connection string
- Docker Desktop (optional, for the Docker Compose setup)

## Run with Docker Compose

This is the simplest way to start the complete application.

1. Clone or extract the repository and open a terminal in the project root.
2. Create your local environment file:

   ```bash
   cp .env.example .env
   ```

3. Generate two different random secrets:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   Run the command twice. Put the first result in `JWT_SECRET` and the second in `JWT_REFRESH_SECRET` in `.env`.

4. Keep `BILLING_DEMO=true` for a no-payment demonstration. Do not add real payment credentials unless you are intentionally configuring Stripe test mode.
5. Start the services:

   ```bash
   docker compose up --build
   ```

6. Open [http://localhost:8080](http://localhost:8080).

The Compose file starts MongoDB, the Express API, and the web client. MongoDB data is stored in the `mongo_data` Docker volume.

To stop the application:

```bash
docker compose down
```

To stop it and delete the local database volume:

```bash
docker compose down -v
```

## Run locally without Docker

### 1. Start MongoDB

Start a local MongoDB server, or obtain a MongoDB connection URI.

### 2. Configure the backend

```bash
cd server
npm install
cp .env.example .env
```

Set at least these values in `server/.env`:

```env
PORT=4000
MONGO_URI=mongodb://127.0.0.1:27017/watch_spaces
CLIENT_ORIGIN=http://localhost:5173
JWT_SECRET=your-long-random-secret
JWT_REFRESH_SECRET=a-different-long-random-secret
```

Generate strong secrets rather than using the example text above.

Start the API:

```bash
npm run dev
```

The API runs at `http://localhost:4000`.

### 3. Start the frontend

Open a second terminal:

```bash
cd client
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

### 4. Optional catalogue data

The repository includes seed scripts for development data. With MongoDB running and the backend environment configured, run from the `server` directory:

```bash
npm run seed
```

Use development seed accounts only for local testing. Do not use default demo credentials in a public deployment.

## Environment variables

Never commit `.env` files or paste secret values into project documentation.

| Variable | Purpose |
|---|---|
| `PORT` | Backend port; defaults to `4000` |
| `MONGO_URI` | MongoDB connection string |
| `CLIENT_ORIGIN` | Allowed frontend origin; comma-separate multiple exact origins |
| `JWT_SECRET` | Secret for access-token signing |
| `JWT_REFRESH_SECRET` | Separate secret for refresh-token signing |
| `JWT_ACCESS_TTL_SECONDS` | Access-token lifetime; defaults to 900 seconds |
| `LLM_BASE_URL` | Optional OpenAI-compatible API base URL |
| `LLM_API_KEY` | Optional LLM provider key |
| `LLM_MODEL` | Optional model name |
| `TMDB_API_KEY` | Optional key for fetching catalogue poster artwork |
| `STRIPE_SECRET_KEY` | Optional Stripe secret key; use a test key for testing |
| `STRIPE_WEBHOOK_SECRET` | Optional Stripe webhook signing secret |
| `BILLING_DEMO` | Enables the clearly labelled no-payment demo checkout |
| `PUBLIC_URL` | Public frontend URL used for billing redirects |
| `TRUST_PROXY` | Configure when running behind a trusted reverse proxy |

See `.env.example` and `server/.env.example` for the full templates and comments.

## Useful backend commands

Run these from the `server` directory:

| Command | Purpose |
|---|---|
| `npm run dev` | Start the API with nodemon |
| `npm start` | Start the API |
| `npm test` | Run the automated Jest test suite |
| `npm run test:integration` | Run integration tests, if present in the checkout |
| `npm run test:report` | Generate the test report |
| `npm run seed` | Seed development data |
| `npm run seed:catalog` | Seed catalogue data |
| `npm run create-admin` | Create an administrator account |
| `npm run eval` | Evaluate recommendation behaviour |
| `npm run loadtest` | Run the load-test script |
| `npm run evidence:recs` | Export recommendation evaluation evidence |

Run the frontend production build from `client`:

```bash
npm run build
```

## API overview

The backend exposes REST endpoints under `/api`.

| Area | Example endpoints |
|---|---|
| Health | `GET /api/health` |
| Authentication | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me` |
| Titles | `GET /api/titles`, `GET /api/titles/:id`, `GET /api/titles/:id/timeline` |
| Watch spaces | `POST /api/watch-spaces`, `GET /api/watch-spaces`, `POST /api/watch-spaces/join`, `GET /api/watch-spaces/:id` |
| Room chat and AI | `GET /api/watch-spaces/:id/messages`, `POST /api/watch-spaces/:id/ai/ask` |
| Recommendations | `GET /api/recommendations` |
| Billing | `GET /api/billing/plans`, `POST /api/billing/checkout`, `POST /api/billing/confirm`, `POST /api/billing/cancel` |
| Dashboard | `GET /api/dashboard` |
| Administration | `/api/admin/*` |

Real-time room events are handled through Socket.IO. Refer to the server gateway and client room hook for the event implementation.

## Security notes

- Passwords are hashed with bcryptjs.
- Authenticated API routes use JWT-based authentication.
- The API configures Helmet security headers, CORS allow-lists, request rate limits, and input sanitization.
- Production configuration validation requires strong, separately configured JWT secrets and a MongoDB connection.
- Keep all credentials in environment variables. Never commit `.env`, API keys, database credentials, or payment secrets.
- Use Stripe test credentials while developing and verify webhook configuration before accepting real payments.

## Testing and project verification

Before submitting the project:

1. Run `npm test` in `server` and record the actual result.
2. Run `npm run build` in `client` and confirm that it completes successfully.
3. Start the project using the documented setup and test registration, login, catalogue browsing, room creation, joining, synchronized playback, chat, AI questions, and logout.
4. Test optional integrations only when their credentials are configured.
5. Add screenshots of the working application in a `screenshots/` directory and link them below.

Do not claim a test, deployment, or integration works unless you have personally verified it.

## Deployment

Add the real deployment addresses after deploying the frontend and backend.

- **Live application:** https://netflix-watch-spaces.vercel.app
- **Backend health endpoint:** `https://YOUR_API_DOMAIN/api/health`
- **GitHub repository:** https://github.com/nisargchauhan-7/Netflix-WatchSpaces 

For production, configure a persistent MongoDB database, strong JWT secrets, the exact frontend origin in `CLIENT_ORIGIN`, `NODE_ENV=production`, and `TRUST_PROXY` if deployed behind a reverse proxy. Configure optional LLM and Stripe credentials only when required. Do not deploy with development seed accounts or demo secrets.

## License

Add a license file and license name if you intend to distribute this project publicly. Until then, no open-source license is specified.