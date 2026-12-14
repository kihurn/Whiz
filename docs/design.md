# Whiz design: study path

Status: approved.

## Intent

A personal study app for one learner. Each subject is a path of stages, one per topic. It helps the learner revise and shows clear evidence of progress without adding pressure.

## Goals

- A path where the next step is always obvious.
- Short quizzes that can be repeated until a topic is mastered.
- Progress that is visible: stages done, stages mastered, test history.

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
- Stage 1 is open. The next stage's quiz opens after the current one is cleared once. A locked stage can still be trained. Its quiz opens early if she confirms "Skip ahead"; skipping one stage leaves the others as they were.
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
| Mastered | 3 clears across at least 2 different days |
| Needs a refresh | Mastered, and no clear for 21 days. Wilting flower, amber card. |

One clear restores a stage that needs a refresh. The number 3 and the 21 days are configuration values.

These statuses replace the percentage mastery formula and time decay in the original plan.

## Tests

- No hearts. The learner answers every question.
- A block test covers the topics of its block. The final covers all topics.
- Block test: up to 20 questions. Final: up to 30. Spread evenly across the covered topics.
- Each attempt draws a fresh set where the pool allows.
- Results show which topics are solid and which to revisit, then the score.
- 80% or more opens all stages the test covers, and the stage after them. It does not master them.
- History is shown as a trend.

## Training mode

Flashcards. A small round button with a target-and-arrow icon sits beside every stage and test node. Beside a stage it trains that topic. Beside a test it trains all topics that test covers, mixed. Training is always open and does not change stage status.

## Other screens

- Home: stages mastered out of total, stages needing a refresh, the next step.
- Results: label first, score second, with "Keep going" and "Done". When a stage becomes Mastered: "You've got this chapter", with "Done" as the main button.
- Settings: hide scores.
- Login: email and password, limited to an allowed list of emails. No sign-up screen.

## Visual direction: Meadow

Each stage is a plant. Original illustrated art with depth (inline SVG or CSS), not icons. No copied mascot or art from other apps. `docs/mockups/` holds the art and screens.

### Colours

| Use | Value |
| --- | --- |
| Canvas / surface / subtle | `#FAF9F5` / `#FFFFFF` / `#F3F1EA` |
| Border / lower edge | `#E5E3DC` / `#D4D1C7` |
| Text / secondary / muted | `#3C3C3C` / `#75736C` / `#9E9B93` |
| Upcoming stage stone: fill / border / edge / text | `#E7E6E0` / `#D5D3CB` / `#C2C0B6` / `#8C8A82` |
| Green: main / edge / tint / border | `#48B84E` / `#36963B` / `#EAF8EB` / `#9EE0A2` |
| Wrong answer: coral / edge / tint | `#FF8E8E` / `#E26D6D` / `#FFF3F3` |
| Explanation: amber / tint / border | `#F5A623` / `#FFF8EB` / `#F2D8A7` |
| Petals | `#FF9494` `#FFD15C` `#7CC6FE` `#C4A7E7` |

Mostly light, airy canvas; the plants carry the colour.

### Type and shape

Nunito (700-900) for headings, stage names and buttons; Plus Jakarta Sans (400-700) for body. Fonts are bundled with `next/font`, not loaded from Google at run time. Cards and buttons: radius 16px, 2px border, 4px lower edge, pressing down on tap.

### Path

- Sticky header card: subject, "N of M stages mastered", green progress bar.
- Stages zig-zag, joined by stepping stones.
- Tapping a stage's plant or card starts its quiz. Tapping the round green target button (44px) opens training. No page in between.
- One floating "Next" bubble (green `#48B84E` with `#36963B` lower edge, white text) and soft pulsing ring, on the current stage only.
- Several flower types. Each stage gets one, picked from its chapter id so it looks random but never changes.
- Upcoming stages are shaded stone under a soft canopy; the lit area moves along as she advances.
- Locked stages: tapping asks "Skip ahead to this stage?" with "Skip ahead" and "Not yet". Confirming opens it.

| Stage state | Picture |
| --- | --- |
| Locked or not started | Stone seed mound |
| Learning | Sprout |
| Getting there | Closed bud, sunlit |
| Mastered | Flower blooms, 2-3 tiny wildflowers in the row's margins, and a lasting effect on the whole row (soft glow and drifting petals) |
| Each later clear | A little more garden detail, up to a cap |
| Needs a refresh | Wilting flower that droops and dims, with a dewdrop, "Ready for a light refresh". The whole card is highlighted in amber (`#FFF8EB` fill, `#F2D8A7` border). No cracked soil |

### Quiz

Options are tactile pills. Right: green tint and border. Wrong: solid soft coral border and pale fill. The explanation sits in an amber card above the full-width green "Next question" button, in a safe-area padded drawer.

### Installed iPhone feel

`viewport-fit=cover` with safe-area insets, no text selection or long-press menu on controls, no tap highlight, `touch-action: manipulation`, inputs at least 16px.

Status always has a text label. Minimum 44px touch targets.

## Motion and cues

Smooth and unhurried: taps answer in about 150 ms, transitions run 300-400 ms, celebrations up to 1.2 s and can be tapped past. With reduced motion turned on, movement is replaced by fades. A cue never relies on colour or motion alone.

| Moment | Cue |
| --- | --- |
| Right answer | Option fills softly, tick draws in |
| Wrong answer | Option dims with a small nudge, one heart fades, right answer and explanation shown |
| Cleared | Stage node fills one segment of its ring, short burst |
| All 5 right | Bigger burst, "All 5 right" |
| Out of hearts | Calm pause screen, "Let's try a fresh set". No red, no "failed" |
| Mastered | Node turns into its mastered form with a glow, "You've got this chapter" |
| Needs a refresh | Wilting flower, amber card, gentle pulse |
| Test at 80% or more | Path unlocks along the covered stages |

## Technical

- Next.js (App Router), TypeScript, Tailwind, Neon (Postgres, Neon Auth), Vercel, installable PWA.
- Status rules and question selection are pure functions with tests run by `node --test`.
- Selection and grading are ported from `public/engine.js`.
- The current app moves to `legacy/`. Its pack JSON files stay the content format, read by the seed script.
- A pack is a subject and its topics are stages.
- Tables: users, subjects, chapters, questions, quiz_sessions, attempts, chapter_progress. All database access is server-side and scoped to the signed-in user; there is no direct browser access and no database row-level security. `chapter_progress` replaces `chapter_mastery` and holds the clear times and a skipped flag; status is derived from them. `questions` adds `legacy_id` (safe re-seeding) and `is_bonus`.
- Bonus questions are excluded from stage rounds and tests.

## Approaches considered for hearts

1. Gentle end (chosen): running out ends the round, with an immediate fresh set.
2. Hearts on tests only: calmer stages, but loses the quiz-game feel.
3. Hearts for show: no pressure, but hearts mean nothing.

## Left to the builder

Component structure, exact palette and icons, offline caching strategy.
