<div align="center">
  <img src="public/mascot/peek.svg" alt="Whiz Mascot" width="120" />
  <br />
  <img src="public/mascot/wordmark.svg" alt="Whiz" width="190" />
  <p><strong>A gentle, chapter-grouped study path with spaced mastery, structured notes, and flashcards.</strong></p>
</div>

## Overview

Whiz organizes university modules into structured **Chapter Units** and climbable **Stages**. Each stage is a ten-question session with three hearts, cleared with at most two mistakes. Clearing a stage across different days blooms it into a mastered plant, while chapter milestone tests and a final archway unlock the path ahead. Stages left unpracticed for three weeks enter a light refresh state.

A configurable daily study goal in minutes and optional Web Push reminders keep the habit sustainable—with no day streaks and no shaming.

### Core Features

- **Chapter-Grouped Learning Path:** Expandable chapter units containing bottom-up stage trails, milestone tests, and a final exam archway.
- **Multi-Format Question Engine:** Supports multiple-choice, fill-in-the-blank, and self-graded structured rubric questions with source slide references.
- **Structured Notes & Flashcards:** Chapter-grouped study notes with tables and figures, paired with active-recall flashcards and a dedicated training mode.
- **Slide-to-Study-Material Pipeline:** Import LLM-generated study packs (notes, questions, and flashcards) directly into subjects and stages, or generate notes from uploaded lecture PDFs.
- **Subject & Content Management:** Rename subjects, manage uploaded sources, and edit live notes, figures, and questions.
- **Offline-First PWA:** Installable progressive web app with offline fallback and automatic background outbox sync for in-progress rounds.
- **Gentle Habit Tracking:** Daily minute goals, optional hide-scores mode, and scheduled Web Push reminders.

The architectural design lives in `docs/design.md`.

---

## Local Development

### Prerequisites

- Node.js 20+
- A Neon Postgres database with Neon Auth configured

### Run

```bash
npm install
npm run dev

```

### Verification & Tests

```bash
npm test
npm run build
npm run lint
npx tsc --noEmit

```

Lint, type-check, build, and tests exclude `docs/`.

---

## Environment Variables

Configure these in `.env.local` for local development and in Vercel Project Settings for production deployments. All variables are server-side.

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | Pooled Neon Postgres connection string used by the application. |
| `DATABASE_URL_UNPOOLED` | Direct Neon Postgres connection string used by migration and seed scripts. |
| `NEON_AUTH_BASE_URL` | Base URL of the Neon Auth instance. |
| `NEON_AUTH_COOKIE_SECRET` | Secret key used to sign session cookies. |
| `ALLOWED_EMAILS` | Comma-separated allowlist of email addresses permitted to sign in. |
| `SEED_OWNER_EMAIL` | Email address of the account that owns seeded subjects. |
| `VAPID_PUBLIC_KEY` | VAPID public key for Web Push daily reminders. |
| `VAPID_PRIVATE_KEY` | VAPID private key for Web Push daily reminders. |
| `VAPID_SUBJECT` | Contact URI for the push service (`mailto:` or `https:`). |
| `CRON_SECRET` | Bearer token required by `/api/cron/remind`. |
| `BLOB_READ_WRITE_TOKEN` | Private Vercel Blob token for lecture PDFs (defaults to `.blob-dev/` when unset locally). |
| `GENERATOR_EMAILS` | Comma-separated emails permitted to trigger lecture note generation. |
| `C0RE_URL` | Base URL of the local model server used for automated note generation. |
| `C0RE_API_KEY` | Bearer API key for the local model server. |
| `GENERATOR_ENABLED` | Enables automated note generation only when set to `1`. |

---

## Database Setup

Migrations live in `db/migrations/`. Both commands are idempotent and safe to re-run:

```bash
node --env-file=.env.local scripts/migrate.ts
node --env-file=.env.local scripts/seed.ts

```

---

## Access Control

Authentication is gated by `ALLOWED_EMAILS`. Every listed email must have a corresponding account in Neon Auth; any authenticated session whose email is not in `ALLOWED_EMAILS` is automatically signed out.

---

## Deployment

* **Hosting & Region:** Deployed on Vercel in function region `sin1` (configured in `vercel.json`) alongside a Singapore Neon database.
* **Scheduled Reminders:** `vercel.json` defines three daily cron triggers for `/api/cron/remind` (`morning`, `afternoon`, and `evening`), aligned in UTC to `Asia/Kuala_Lumpur` (8:00 AM, 1:00 PM, and 7:00 PM MYT).
* **Service Worker Cache:** Bump `CACHE` in `public/sw.js` whenever assets under `public/mascot/` are updated.

```

Update `src="public/mascot/whiz.svg"` and `src="public/logo.svg"` at the top to match the exact filenames in your `public/` folder (for example `public/icon.svg` or `public/mascot/cat.svg`). If you only have a single combined logo/mascot file, remove one of the `<img>` lines and use `# Whiz` right below it.

```
