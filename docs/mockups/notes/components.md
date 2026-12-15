# Notes, Part 1: components and states

Open `docs/mockups/notes/index.html`. The two rows at the top switch screen and state. It uses the Meadow tokens and controls from `meadow.html` (5px lip buttons, 44px targets, Nunito and Plus Jakarta Sans).

## Layout rules

- **Learner shell:** one centred column, `max-width: 480px`, on phone and desktop. Colours come from tokens (`--bg-canvas`, `--border-default`), not hex values. At 520px and wider the shell gets a 2px side border.
- **Owner Review screen only** widens to 880px (from 720px up), with the page image and its text side by side. Below 720px it stacks.
- **Notes is always one column**, one long scroll, in both tabs. No split layout.
- A status is always a word, never colour or icon alone. Problems use the amber card and chip, never red. Loading is a calm pulse plus a text line (`aria-busy`, `role="status"`). With reduced motion the pulse, dots and moving progress stop, sheets fade, and smooth scrolling becomes instant.

## Screens

1. **Subject hub.** Header: the real Whiz wordmark (same letters, edge and sprout as components/whiz-wordmark.tsx) left, one round avatar button right showing the Whiz head picture (assets/whiz-head.png), which opens Profile and settings. Greeting card with the live Whiz rig (`cheerful`, wand, wave) rising over its top-left edge, about 70% of him (hat to chest). Subject cards: whole card is the tap target and opens that subject's path (title, "X of Y stages mastered", bar, round play button). No "Study path" or "Lecture notes" buttons. States: `normal`, `empty`, `loading`.
1b. **Journey path.** This is the real winding path from `../meadow.html?embed#path` shown in an iframe (stepping stones, plant stages, milestone arch). Its sticky header card now carries the tactile **Notes** and **Sources** pills; they message this page to open Lecture notes or Manage sources (opened on its own, meadow.html links to notes/index.html). States: `normal`, `empty` (a native empty state).
1c. **Practice decks.** One tactile card per subject: name, card count, a word badge ("4 due" amber, or "Up to date" green) and a Shuffle button. Cards are never mixed between subjects. States: `normal`, `empty`, `loading` (skeleton cards).
1c2. **Flashcards (a session inside one deck).** Back arrow top left returns to the decks. Two pills: **All cards (shuffled)** and **Due / Missed (n)**. A shuffled 3D flip card pulled from every lecture in that one subject (each shows its source lecture and page), progress bar, then **Missed it** and **Got it** side by side once flipped. Reduced motion swaps the flip for a fade. States: `all`, `flipped`, `due`, `empty` (nothing due), `done`. Mock decks hold 6 to 8 cards; real counts come from the data.
1d. **Profile and settings.** One screen: today's minutes, study days (kind wording when a day is missed), overall mastery, daily goal, reminders and sounds switches (On/Off words), sign out. States: `normal`, `new`.
1e. **Bottom nav.** Three items, icons only (no words, each has an aria-label): Subjects (book), raised green + , Practice (cards). Active item gets a green tint and ring. The + opens a sheet: New subject, or Add lecture PDF (asks which subject first). Shown on hub, path, practice, profile.
2. **Lecture notes (learner, opened from the Notes pill).** One row per stage: name and page count. No file names, no storage. A "Needs review" chip on a row opens Manage sources. "Manage sources" button top right. States: `normal`, `empty`, `loading`, `error`.
3. **Manage sources (owner).** Storage meter, Add lecture, one row per PDF (file name, pages, chip, Review or Look again, Delete). States: `normal`, `almost` (80%+), `full` (Add disabled with a reason), `empty`, `loading`, `error`.
4. **Upload.** Opened from Manage sources. States: `one` (picker), `files` (many, mixed), `over` (too big, duplicate, paused).
5. **Review (owner, 880px).** Page strip, page image beside its text, quality chip, Read with AI, Read all flagged pages, figure crop with caption and Describe with AI, Mark reviewed. States: `clean`, `flagged`, `figure`, `reading`, `aierror`, `done`, `loading`. Tap a thumbnail to open that page. Delete lecture opens a confirm dialog.
6. **Notes (learner).** Back and an **Edit** button (opens Review on the page in view), title, two tabs (**Original pages** and **Study guide**), the sticky subtopic pill bar, then one continuous column. States: `original`, `guide`, `guidenone` (not ready yet), `unchecked` (lecture not reviewed yet), `loading` (pulse skeleton cards and pills), `error` (Whiz with the magnifier, plays the inspect move once, Try again), `nopages`.
7. **Quiz explanation.** The source link opens a bottom sheet over the question. States: `linked`, `sheet` (open), `none`.

## Notes behaviour

- **Subtopic pill bar:** `position: sticky` under the header, horizontal scroll, no scrollbar. Tap a pill: smooth scroll to that section (section `scroll-margin-top` clears the bar). Scroll: the pill for the section under the bar is `aria-current` and scrolls itself into view in the bar. While a tap-scroll runs the sync pauses (about 0.9 s) so the pill does not flicker. Original pages: one pill per page title. Study guide: one pill per topic.
- **Original pages:** per page, a `p. N` tag, the title, the page image (tap to zoom), then its reviewed text.
- **Study guide:** numbered topic headers with a `p. N` tag, bold key terms, bullets, a monospace block for tables, and figures placed between the lines that explain them, each with caption, `p. N`, an "AI caption" label and "Tap the figure to zoom". Banner: "Checked by you. Organised from your slides. The words are the slides' own."
- **Zoom:** a native `dialog` over everything, including the quiz sheet. Pinch hint, Close.

## Quiz source sheet

- Native `dialog` opened with `showModal()`: focus trap, Escape and a locked background come free. Bottom aligned, `width: min(480px, 100%)`, `max-height: 75dvh`, top corners 24px, `border-bottom: 0`. Slides up, fades with reduced motion.
- Buttons sit side by side: **Open in full notes** (secondary, left) and **Back to quiz** (primary, right).
- Layout: grab handle, then a scrolling body (From your notes · lecture, the exact subtopic section with its figure), then a pinned footer: **Back to quiz** (primary, closes the sheet, the question stays exactly as it was) and **Open in full notes** (closes the sheet, opens Notes on the Study guide tab, scrolls to the section and highlights its text and figure for about 2.4 s; with reduced motion a static outline for the same time).
- Tapping the dimmed area also closes it.

## Data link for questions

Each generated question stores its source as `source = { subtopicId, pageNumber }`. The sheet and "Open in full notes" use `subtopicId` to find the section; `pageNumber` is the fallback when no guide exists yet, and drives the `p. N` tag. In the mockup: `slow-waves`, page 3.

## Components

| Component | Variants and states | Notes |
| --- | --- | --- |
| `AppShell` | learner (480px), owner review (880px at 720px+) | Border sides from 520px |
| `Chip` | Reviewed, Ready, Clean, Edited, Read with AI (green); Needs review, Check this, Over the 30 MB limit, Already added, Upload paused (amber); Uploading 62%, Reading pages 5 of 18, Getting ready (stone, animated dots) | Icon plus text |
| `ChipButton` | "Needs review" on a lecture row | 44px tall hit area around the chip |
| `ProgressBar` | plain, `warn`, `busy` | `role="progressbar"` for known values |
| `StorageMeter` | normal, almost full, full, empty | Only in Manage sources and Upload |
| `StageRow` | notes ready, needs review, coming soon, no notes | Learner list. Opens Notes |
| `SourceRow` | reviewed, needs review, reading, with Delete | Owner list. Shows file name |
| `UploadPicker`, `FileRow` | uploading, reading, needs review, ready, too big, duplicate, paused | Stage select is a native `select` |
| `Notice` | amber, optional button | Errors and "not ready". Never blames |
| `EmptyState`, `Skeleton` | module empty; rows, page, text | Skeleton always has a text line |
| `PageStrip` / `Thumb` | current, Clean, Check, Edited, AI read | Owner review only |
| `PageImage` | normal, zoom hint, figure crop box (review) | Rendered from the PDF in the app |
| `TextBox` | editable, flagged, read-only while AI reads | 16px text, Saved indicator |
| `ReadWithAiButton`, `ReadAllFlaggedButton`, `DescribeWithAiButton` | idle, disabled, Try again | Read all and Describe need the AI service (Part 2 and 3) and are disabled or later until it is approved |
| `FigureCrop` | box, caption field, Remove figure | Part 2 |
| `ReviewDrawer` | pages still flagged, all reviewed | "Mark reviewed" always allowed |
| `DeleteDialog` | open | "Keep it" is the main button |
| `NotesTabs` | Original pages, Study guide | `role="tablist"`, 44px |
| `SubtopicPills` | active, inactive | Sticky, scroll-synced |
| `GuideSection` | heading, bullets, table block, figure, highlighted | Highlight `.hl` |
| `Figure` | with caption, `p. N`, AI caption label, zoom | Between the lines that explain it |
| `ZoomDialog` | open | Stacks above the sheet |
| `SourceSheet` | open, with figure, scrolled | Back to quiz, Open in full notes |
| `ExplainLink` | in the quiz feedback card | "Review this section · Slow waves, p. 3" |

## Copy that is fixed

- Too big: "Files can be up to 30 MB. In PowerPoint, choose Save as PDF, pick Minimum size, then add it again."
- Duplicate: "This is the same file as “{stage}”, so we kept the first one."
- Storage full: "Delete a lecture you no longer need to make room."
- Errors say what is safe: "Your files are safe", "Your text is unchanged", "Nothing was lost".

## Rule for the Study guide when it is built (Part 3)

The local model only **organises** the reviewed text: grouping into numbered topics, bullets, tables and bold key terms, with figures placed beside the lines that explain them. It uses the exact wording of the source pages. It does not paraphrase or add new wording. The owner approves it before the tab appears, and Original pages always stays available beside it.

## Whiz in the mockups

Both drawings are the live rig (components/whiz-rig.ts) with its CSS copied in once, so motion matches the app. Hub: wave plays on load and again at random 4 to 9 s, never nonstop. Error: `data-emote="inspect"` once. Reduced motion stops all of it. The app has no crop option for the greeting yet, so building it needs a small crop prop on WhizMascot. The Profile switches keep their own state each (`prefs.reminders`, `prefs.sounds`).

## Not in the mockup

Real pdf.js rendering, drag-to-crop on the page, drag and drop on desktop, the AI job queue, a page-jump picker, pull-to-refresh.
