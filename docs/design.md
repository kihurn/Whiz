# Whiz design: study path

Status: approved.

## Intent

A personal study app for one learner. Each subject is a path of stages, one per topic. It helps the learner revise and shows clear evidence of progress without adding pressure.

## Goals

- A path where the next step is always obvious.
- Short quizzes that can be repeated until a topic is secured.
- Progress that is visible: stages done, stages secured, test history.

## Non-goals (Phase 1)

Push notifications, written-answer screens, AI features including question generation, an admin editor, question-level spaced repetition.

## Anti-goals

No streaks, no lives that need waiting or earning, no "failed" wording, no shaming copy. No copied branding, mascot or art from other apps.

## Path

- One stage per topic, in topic order.
- A test covers a block of at most 5 stages. With n stages and n >= 4, the number of blocks is max(2, ceil(n / 5)). Stages are split as evenly as possible, earlier blocks taking the extra.
- Every block except the last ends with a block test. The final, covering all topics, ends the path.
- Examples: 5 stages: test after stage 3, final at the end. 10 stages: test after 5, final. 12 stages: tests after 4 and 8, final.
- A subject with fewer than 4 stages has only the final.
- Stage 1 is open. The next stage's quiz opens after the current one is cleared once. A locked stage's page and training mode can still be opened; only its quiz is locked.
- All tests are open at any time, so the learner can skip ahead.

## Stage round

- 5 questions, multiple choice. Fewer if the topic has fewer.
- 2 hearts. A wrong answer costs one. The second wrong answer ends the round.
- Cleared: all questions answered with at most 1 wrong.
- A round that ends early says "Let's try a fresh set" and can be restarted at once. The explanations for the missed questions are shown first. Answers are recorded and drive question rotation, but an ended round does not change the stage status.
- Questions rotate: unseen first, then least recently seen. Repeats are allowed when the pool runs out. The difficulty mix follows the existing selection logic.

## Stage status

| Status | Rule |
| --- | --- |
| Not started | No clears |
| Learning | 1 clear |
| Getting there | 2 clears, or 3 or more on a single day |
| Secured | 3 clears across at least 2 different days |
| Needs a refresh | Secured, and no clear for 21 days. Faded icon with a small crack. |

One clear restores a stage that needs a refresh. The number 3 and the 21 days are configuration values.

These statuses replace the percentage mastery formula and time decay in the original plan.

## Tests

- No hearts. The learner answers every question.
- A block test covers the topics of its block. The final covers all topics.
- Block test: up to 20 questions. Final: up to 30. Spread evenly across the covered topics.
- Each attempt draws a fresh set where the pool allows.
- Results show which topics are solid and which to revisit, then the score.
- 80% or more opens all stages the test covers, and the stage after them. It does not secure them.
- History is shown as a trend.

## Training mode

Flashcards. A small round button with a target-and-arrow icon sits beside every stage and test node. Beside a stage it trains that topic. Beside a test it trains all topics that test covers, mixed. Training is always open and does not change stage status.

## Other screens

- Home: stages secured out of total, stages needing a refresh, the next step.
- Stage page: status, start quiz, training.
- Results: label first, score second, with "Keep going" and "Done". When a stage becomes Secured: "You've got this chapter", with "Done" as the main button.
- Settings: hide scores.
- Login: email and password, limited to an allowed list of emails. No sign-up screen.

## Visual direction: Meadow

Chosen theme. Each stage is a plant. `docs/mockups/themes.html` showed the idea only: its flat single-colour look and line icons are rejected.

- Polished and tactile, with depth: raised nodes and buttons with a shaded bottom edge that press down, layered light and shadow. Looks 3D without real 3D.
- Original illustrated art (inline SVG or CSS), not icons: soil, seed, sapling, bud, blooming flower, test markers, stars. No copied mascot, art or palette from other apps.
- Growth goes from dark to light: the further a stage is, the brighter and richer it looks.

| Stage state | Picture |
| --- | --- |
| Locked | Dark soil, resting seed |
| Not started | Seed ready to sprout |
| Learning | Sapling |
| Getting there | Taller plant with a bud |
| Secured | The flower blooms (animated, not an icon swap) |
| Each later clear | More flowers and garden detail around the stage, up to a cap |
| Needs a refresh | Droops and dims, asks for water; one clear revives it |

- Status always has a text label. Minimum 44px touch targets.

## Motion and cues

Smooth and unhurried: taps answer in about 150 ms, transitions run 300-400 ms, celebrations up to 1.2 s and can be tapped past. With reduced motion turned on, movement is replaced by fades. A cue never relies on colour or motion alone.

| Moment | Cue |
| --- | --- |
| Right answer | Option fills softly, tick draws in |
| Wrong answer | Option dims with a small nudge, one heart fades, right answer and explanation shown |
| Cleared | Stage node fills one segment of its ring, short burst |
| All 5 right | Bigger burst, "All 5 right" |
| Out of hearts | Calm pause screen, "Let's try a fresh set". No red, no "failed" |
| Secured | Node turns into its secured form with a glow, "You've got this chapter" |
| Needs a refresh | Faded node with a small crack, gentle pulse |
| Test at 80% or more | Path unlocks along the covered stages |

## Technical

- Next.js (App Router), TypeScript, Tailwind, Neon (Postgres, Neon Auth), Vercel, installable PWA.
- Status rules and question selection are pure functions with tests run by `node --test`.
- Selection and grading are ported from `public/engine.js`.
- The current app moves to `legacy/`. Its pack JSON files stay the content format, read by the seed script.
- A pack is a subject and its topics are stages.
- Tables: users, subjects, chapters, questions, quiz_sessions, attempts, chapter_progress. All database access is server-side and scoped to the signed-in user; there is no direct browser access and no database row-level security. `chapter_progress` replaces `chapter_mastery` and holds the clear times; status is derived from them. `questions` adds `legacy_id` (safe re-seeding) and `is_bonus`.
- Bonus questions are excluded from stage rounds and tests.

## Approaches considered for hearts

1. Gentle end (chosen): running out ends the round, with an immediate fresh set.
2. Hearts on tests only: calmer stages, but loses the quiz-game feel.
3. Hearts for show: no pressure, but hearts mean nothing.

## Left to the builder

Component structure, exact palette and icons, offline caching strategy.
