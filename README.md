# Whiz

A study app built as a path. Each topic is a stage you climb: a round of ten multiple-choice questions with three hearts, cleared with at most two wrong. Clear a stage on different days and it blooms into a mastered flower. Block tests and a final open the way ahead, and a light refresh brings back stages left alone for three weeks. A daily goal in minutes and an optional reminder keep the habit gentle. There are no day streaks and no shaming. The mascot, Whiz, cheers along.

The design lives in `docs/design.md`. The earlier app is kept, read-only, in `legacy/` with its own README.

## Run

```
npm install
npm run dev
```

## Test

```
npm test
npm run build
```

`npm run lint` and `npx tsc --noEmit` cover style and types. Lint, type-check, build and tests ignore `docs/` and `legacy/`.

## Environment variables

Set these in `.env.local` for local work and in the Vercel project for deploys. Names only here; all are server-side.

- `DATABASE_URL`: pooled Neon Postgres connection used by the app.
- `DATABASE_URL_UNPOOLED`: direct Neon connection used by the migrate and seed scripts.
- `NEON_AUTH_BASE_URL`: base URL of the Neon Auth project.
- `NEON_AUTH_COOKIE_SECRET`: secret that signs the session cookie.
- `ALLOWED_EMAILS`: comma-separated list of emails allowed to sign in.
- `SEED_OWNER_EMAIL`: the email whose account owns the seeded subjects.
- `VAPID_PUBLIC_KEY`: public key for daily reminder push messages.
- `VAPID_PRIVATE_KEY`: private key for the same.
- `VAPID_SUBJECT`: contact for the push service, a `mailto:` or `https:` address.
- `CRON_SECRET`: secret that the reminder cron route requires as a bearer token.
- `BLOB_READ_WRITE_TOKEN`: token of the private Vercel Blob store that holds lecture PDFs. Unset in development, files go to `.blob-dev/`.
- `GENERATOR_EMAILS`: comma-separated emails of the owner who may review lectures. Empty for now.
- `C0RE_URL`: base URL of the local model server that writes notes.
- `C0RE_API_KEY`: bearer key for that server.
- `GENERATOR_ENABLED`: the generator runs only when this is exactly `1`. Unset means off.

## Database

```
node --env-file=.env.local scripts/migrate.ts
node --env-file=.env.local scripts/seed.ts
```

Both can be run again safely. Migrations are in `db/migrations/`.

## Who can sign in

Only emails in `ALLOWED_EMAILS` get in. Every listed email must already have an account in Neon Auth, because the app does not create accounts. Anyone signed in with an email that is not listed is signed out again. Add an email to the list and give it an account together.

## Deploy

- Vercel, function region `sin1` (set in `vercel.json`), next to the Singapore Neon database.
- `vercel.json` has three cron jobs for the reminder route (morning, afternoon, evening). Vercel cron runs in UTC, and the times are chosen to fit Malaysia time only (8 am, 1 pm, 7 pm). Another time zone would need new schedules.
- The Hobby plan allows each cron job to run once a day, which is what these do. A reminder can arrive up to an hour late.
- Bump `CACHE` in `public/sw.js` whenever files under `public/mascot/` change.

## Phase 1 (done)

Study path with stages, hearts, block tests and a final, training mode, skip-ahead, mastery and light refresh, hide-scores setting, daily goal with study time, installable PWA with an offline page, saved rounds that sync when back online, and daily reminders.

## Later candidates

From the non-goals in `docs/design.md`:

- Screens for written answers.
- AI features, including question generation.
- An admin editor for subjects and questions.
- Question-level spaced repetition.
