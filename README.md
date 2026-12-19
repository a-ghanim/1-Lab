# 1Lab

Type any topic and 1Lab writes you a course on it: an outline, then every module at once, each with a lesson, worked examples, a quiz and further reading.

**[Open the live demo](https://1-lab.pages.dev)**. There is no sign-up. You get a private guest workspace with a finished music theory course in it, and you can write courses of your own.

![A 1Lab lesson, with the module list on the left and sources on the right](docs/lesson.jpg)

## What it does

- Writes the outline first, then all the modules in parallel, and shows each lesson as it is being written. A course takes one to two minutes.
- Keeps only further reading that opens. Models invent links, so each suggestion is fetched and its title compared before it is shown. Wikipedia fills any gaps.
- Answers questions from sources you add, as text or links.
- Makes flashcards from a lesson and schedules reviews with SM-2 spaced repetition.
- Tracks progress, notes, bookmarks, folders, streaks and weekly goals, with public share links and completion certificates.
- Field Archive (`/binder`): a WebGL spiral-bound notebook of scrapbook pages, with page turning, a scrap tray, your own photos, and orbit and fan views. Inspired by the archival binder by [imtsh.search](https://www.instagram.com/imtsh.search/).

## How it works

| Part | Built with |
|---|---|
| Client | React 19, Vite, Tailwind CSS 4, wouter, TanStack Query |
| Server | Express, inside one Cloudflare Durable Object |
| Database | The Durable Object's own SQLite, through Drizzle |
| AI | Claude Haiku 5.5 writes; Claude Sonnet 5.5 fact-checks each lesson before it is saved |

The browser talks to a Cloudflare Pages project that serves the client and forwards `/api` to the backend. The backend has no public address of its own.

### Limits on the public demo

The demo has no sign-up, so it protects itself:

- 300 requests a minute per visitor, checked before the app is reached.
- Daily caps per visitor, and for the demo as a whole, on courses, AI answers, saved changes and new guest workspaces. The numbers are in [`server/limits.ts`](server/limits.ts).
- The sample course, its quizzes and its flashcards need no AI, so they work after a cap is reached.
- Every record is checked against its owner. Guest workspaces are deleted after 30 days.

## Run it

You need Node 22 or later and a [Claude API key](https://platform.claude.com).

```bash
git clone https://github.com/a-ghanim/1-Lab.git
cd 1-Lab
npm install
cp .dev.vars.example .dev.vars   # then set SESSION_SECRET and AI_API_KEY
npm run dev
```

The app opens at [localhost:5000](http://localhost:5000). To use real sign-in through OpenID Connect, see [`.dev.vars.example`](.dev.vars.example).

`npm run check` type-checks the client and server. After a change to `shared/schema.ts`, `npm run db:generate` writes the migration, which runs by itself on the next start.

## Deploy your own

Set your own `account_id` in `wrangler.jsonc`, then:

```bash
npx wrangler pages project create 1-lab --production-branch main
npx wrangler secret put SESSION_SECRET
npx wrangler secret put AI_API_KEY
npm run deploy
```

### Continuous deployment

`.github/workflows/deploy.yml` runs `npm run check` and `npm run build` on every pull request. On every push to `main` it then runs `npm run deploy`, which ships the API Worker and the Pages site.

It needs one repository secret, `CLOUDFLARE_API_TOKEN`: a Cloudflare API token with **Workers Scripts: Edit** and **Cloudflare Pages: Edit** on the account in `wrangler.jsonc`. The app's own secrets stay in Cloudflare, set with `wrangler secret put`.

## License

MIT. See [LICENSE](LICENSE).
