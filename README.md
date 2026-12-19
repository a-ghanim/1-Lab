# One Breath Lab

AI-powered learning platform that turns any topic into a structured course with chat, quizzes, and progress tracking.

<!-- Add a screenshot or demo link here -->

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Wouter, TanStack Query
- **Backend:** Node.js, Express, TypeScript
- **Database:** PostgreSQL, Drizzle ORM
- **Auth:** OIDC via openid-client + Passport
- **AI:** Anthropic Claude API

## Features

- AI-generated curriculum and module content from any topic prompt
- Source-grounded notebook chat (add text or URLs as context)
- Module quizzes, resources, and detailed progress tracking
- Spaced-repetition flashcards with SM-2 algorithm
- Focus timer, streaks, achievements, and weekly learning goals
- Course sharing via public links and completion certificates
- Folders, bookmarks, and notes for organization
- Light/dark theme
- Field Archive (`/binder`): a WebGL ring binder of scrapbook pages, with page turning, a scrap tray, your own photos, orbit and fan views

## Getting Started

### 1. Clone and install

```bash
git clone <your-repo-url>
cd 1-Lab
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Fill in your `.env` values (see table below).

### 3. Set up the database

```bash
npm run db:push
```

### 4. Start development server

```bash
npm run dev
```

The app runs on [http://localhost:5000](http://localhost:5000).

### 5. Type-check and build

```bash
npm run check
npm run build
npm run start
```

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `NODE_ENV` | No | `development` or `production` |
| `PORT` | No | Server port (default `5000`) |
| `APP_ORIGIN` | Recommended | Public origin for auth callbacks/redirects |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `SESSION_SECRET` | Yes | Secret for signing session cookies |
| `OIDC_ISSUER_URL` | Yes | OIDC issuer discovery URL |
| `OIDC_CLIENT_ID` | Yes | OIDC client ID |
| `ANTHROPIC_API_KEY` | Optional | API key for AI features (app boots without it) |

## Project Structure

```
client/           # React frontend (Vite)
  src/
    components/   # UI and feature components
    pages/        # Route pages
    hooks/        # Custom React hooks
    lib/          # Utilities and API client
server/           # Express API server
  auth/           # OIDC authentication
shared/           # Database schema and shared types
script/           # Build scripts
```

## Docker

```bash
docker compose up --build
```

Starts the app and a local PostgreSQL instance.

## Deployment

1Lab runs on Cloudflare: a Worker (`worker/index.ts`) starts the app's container, built from the `Dockerfile`, and passes requests to it. `wrangler.jsonc` holds the setup.

`.github/workflows/deploy.yml` runs it:

- **Every pull request:** type-check the app and the Worker, then build.
- **Every push to `main` (each merge):** the same checks, then `drizzle-kit push` applies schema changes, then `wrangler deploy` ships the Worker, the new image and the secrets. Running containers switch to the new build on their next request.

A schema change that would drop or rename data stops the deploy, because it needs a prompt. Run `npm run db:push` yourself for those, then re-run the workflow.

### One-time setup

In GitHub, under **Settings → Environments → production**, add:

| Name | Kind | Value |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Secret | Cloudflare API token from the "Edit Cloudflare Workers" template |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | The Cloudflare account to deploy to |
| `DATABASE_URL` | Secret | Production Postgres connection string |
| `SESSION_SECRET` | Secret | Long random string |
| `OIDC_ISSUER_URL` | Secret | OIDC issuer discovery URL |
| `OIDC_CLIENT_ID` | Secret | OIDC client ID |
| `ANTHROPIC_API_KEY` | Secret | Optional: turns on the AI features |
| `APP_ORIGIN` | Variable | Public origin, e.g. `https://1lab.example.com` |

The first deploy creates the `one-breath-lab` Worker at `one-breath-lab.<your-subdomain>.workers.dev`. Add a custom domain to it in the Cloudflare dashboard, and set `APP_ORIGIN` to match.

## License

MIT (see [LICENSE](./LICENSE)).
