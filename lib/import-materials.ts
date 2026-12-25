// Direct study-material import: parses LLM-generated JSON (single or multiple stages with chapter
// grouping, notes, tables, all 6 quiz question types, and flashcards) and writes them live to Postgres. Pure of Next.js.
import type { Exec } from './jobs.ts';
import { DIFFICULTY } from './questions-gen.ts';
import { shuffle } from './selection.ts';

export const CLAUDE_CHAPTER_PROMPT = `Convert the attached lecture slide deck into ONE single valid JSON object inside a \`\`\`json code block (no extra commentary outside the code block).

STRICT CLOSED-BOOK GROUNDING RULE:
- Use ONLY facts, definitions, mechanisms, examples, and terminology explicitly present in the attached lecture slides.
- Do NOT use external knowledge, outside textbooks, or web search. If a detail is not on the slides, do not include it.

Use this exact JSON structure:

{
  "stages": [
    {
      "chapter": "Chapter 1: Major Unit Name (identical across all stages from this lecture deck)",
      "title": "Concise Stage / Sub-topic Title",
      "sections": [
        {
          "heading": "Coherent topic heading",
          "paragraphs": ["Short, clear explanatory paragraph preserving exact slide terminology."],
          "bullets": ["Concise key point or mechanism step."],
          "keyTerms": [{ "term": "Term", "definition": "Exact definition from the slides." }],
          "tables": [{ "headers": ["Column 1", "Column 2"], "rows": [["Cell 1", "Cell 2"]] }],
          "sourcePages": [3, 4]
        }
      ],
      "questions": [
        {
          "type": "structured",
          "difficulty": "medium",
          "stem": "Self-contained exam question naming the exact structure or mechanism?",
          "marks": 3,
          "modelAnswer": "Complete, concise model answer earning full marks based strictly on the slides.",
          "keyPoints": [
            "First marking point (1 mark).",
            "Second marking point (1 mark).",
            "Third marking point (1 mark)."
          ],
          "explanation": "1-2 sentence synthesis grounding the answer in the slides.",
          "pageNumber": 4,
          "sectionIndex": 0
        },
        {
          "type": "mcq",
          "difficulty": "easy",
          "stem": "Self-contained multiple-choice question?",
          "options": ["Option A", "Option B", "Option C", "Option D"],
          "correct": [0],
          "explanation": "1-2 sentence explanation.",
          "pageNumber": 4,
          "sectionIndex": 0
        },
        {
          "type": "scenario",
          "difficulty": "hard",
          "stem": "Applied clinical or experimental scenario question grounded in the slides?",
          "options": ["Option A", "Option B", "Option C", "Option D"],
          "correct": [0],
          "explanation": "1-2 sentence explanation.",
          "pageNumber": 5,
          "sectionIndex": 0
        },
        {
          "type": "multi",
          "difficulty": "medium",
          "stem": "Which of the following apply? (Select all that apply)",
          "options": ["Correct 1", "Correct 2", "Distractor 1", "Distractor 2"],
          "correct": [0, 1],
          "explanation": "1-2 sentence explanation.",
          "pageNumber": 6,
          "sectionIndex": 0
        },
        {
          "type": "matching",
          "difficulty": "medium",
          "stem": "Match each structure or concept on the left with its function or outcome on the right.",
          "pairs": [
            { "left": "Structure A", "right": "Function A" },
            { "left": "Structure B", "right": "Function B" },
            { "left": "Structure C", "right": "Function C" }
          ],
          "explanation": "1-2 sentence summary of the pairs.",
          "pageNumber": 7,
          "sectionIndex": 0
        },
        {
          "type": "cloze",
          "difficulty": "easy",
          "stem": "Complete the mechanism by filling in the blanks.",
          "template": "During neurulation, the {{0}} folds inward to form the {{1}}.",
          "blanks": ["neural plate", "neural tube"],
          "distractors": ["notochord", "neural crest"],
          "explanation": "1-2 sentence explanation.",
          "pageNumber": 8,
          "sectionIndex": 0
        }
      ],
      "flashcards": [
        {
          "front": "Self-contained prompt naming the exact concept?",
          "back": "Concise, accurate answer from the slides.",
          "pageNumber": 4,
          "sectionIndex": 0
        }
      ]
    }
  ]
}

Rules:
- Use "chapter" to group all stages from the same lecture deck under one Chapter Unit (1 stage for short decks under 12 slides; 2 to 4 stages for dense chapters sharing the exact same "chapter" string, each with its own focused "title"). Derive the "chapter" name directly from the lecture deck's main cover/title slide (e.g., "Chapter 2: Wakefulness & Sleep" or "Lecture 3: Sensory Systems")—never default to "Chapter 1" unless the slides actually say Chapter 1.
- Generate 15–20 flashcards per stage and the FIRST 10 unique questions per stage (3 "structured", 2 "mcq", 2 "scenario", 1 "multi", 1 "matching", 1 "cloze"). Scale difficulty progressively across the stages within a chapter: Stage 1 should focus on foundational recognition and core mechanisms (40% easy, 45% medium, 15% hard); Stage 2 should focus on cause-and-effect and comparisons (20% easy, 45% medium, 35% hard); Stages 3–4 should focus on complex application, clinical/experimental scenarios, and multi-mark structured synthesis (10% easy, 30% medium, 60% hard). Never repeat the same concept or phrasing across questions.
- Every stem, template, and flashcard front MUST be 100% self-contained, options must be parallel within ±15% length with no keyword giveaways or absolute words ("always", "never", "only"), and internal quotes must use single quotes ('...').
- Ground 100% of claims strictly in the attached slides with accurate 1-based page numbers.`;

export const CLAUDE_BONUS_QUESTIONS_PROMPT = `Now generate 20 MORE completely new, non-repetitive questions for EVERY stage from Turn 1, bundled into ONE single { "stages": [ ... ] } JSON object inside one \`\`\`json code block (so I can bulk-import all 20 add-on questions per stage in a single file without selecting stages one by one).

STRICT RULES:
- Use ONLY facts explicitly stated in the attached lecture slides—zero external knowledge.
- Keep "chapter" and "title" character-for-character identical to Turn 1 for every stage, and set "sections": [] and "flashcards": [].
- Do NOT repeat any concept, scenario, or phrasing used in Turn 1's 10 questions.
- Mix per stage (20 new questions): 6 "structured" (2–4 marks with atomic "keyPoints"), 4 "mcq", 4 "scenario", 2 "multi", 2 "matching", and 2 "cloze".
- Maintain the exact same progressive difficulty curve per stage (Stage 1: 40% easy / 45% medium / 15% hard; Stage 2: 20% easy / 45% medium / 35% hard; Stages 3–4: 10% easy / 30% medium / 60% hard).
- Keep all MCQ/scenario/multi options plausible, grammatically parallel, within ±15% length, free of absolute words ("always", "never", "only"), and use single quotes ('...') inside strings.`;

export const CLAUDE_IMPORT_PROMPT = CLAUDE_CHAPTER_PROMPT;

export type ImportedSection = {
  heading: string;
  paragraphs: string[];
  bullets: string[];
  keyTerms: { term: string; definition: string }[];
  tables: { headers: string[]; rows: string[][] }[];
  sourcePages: number[];
};

export type ImportedOptionQuestion = {
  type: 'mcq' | 'multi' | 'scenario';
  difficulty: 1 | 2 | 3;
  prompt: string;
  options: { id: string; text: string }[];
  correctAnswer: string;
  explanation: string | null;
  pageNumber: number | null;
  sectionIndex: number | null;
};

export type ImportedStructuredQuestion = {
  type: 'structured';
  difficulty: 1 | 2 | 3;
  prompt: string;
  marks: number;
  modelAnswer: string;
  keyPoints: string[];
  explanation: string | null;
  pageNumber: number | null;
  sectionIndex: number | null;
};

export type ImportedMatchingQuestion = {
  type: 'matching';
  difficulty: 1 | 2 | 3;
  prompt: string;
  leftItems: { id: string; text: string }[];
  rightItems: { id: string; text: string }[];
  correctAnswer: string;
  explanation: string | null;
  pageNumber: number | null;
  sectionIndex: number | null;
};

export type ImportedClozeQuestion = {
  type: 'cloze';
  difficulty: 1 | 2 | 3;
  prompt: string;
  template: string;
  blanks: string[];
  distractors: string[];
  correctAnswer: string;
  explanation: string | null;
  pageNumber: number | null;
  sectionIndex: number | null;
};

export type ImportedQuestion =
  | ImportedOptionQuestion
  | ImportedStructuredQuestion
  | ImportedMatchingQuestion
  | ImportedClozeQuestion;

export type ImportedCard = {
  prompt: string;
  correctAnswer: string;
  explanation: string | null;
  pageNumber: number | null;
  sectionIndex: number | null;
};

export type ImportedStage = {
  chapter: string | null;
  title: string | null;
  sections: ImportedSection[];
  questions: ImportedQuestion[];
  flashcards: ImportedCard[];
};

export type ImportedPack = {
  chapter: string | null;
  title: string | null;
  stages: ImportedStage[];
  sections: ImportedSection[];
  questions: ImportedQuestion[];
  flashcards: ImportedCard[];
};

const tidy = (v: string) => v.replaceAll('\u0000', '').trim();
const asLines = (v: unknown, max: number, maxLen = 3000): string[] => {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is string => typeof x === 'string')
    .map(tidy)
    .filter(Boolean)
    .slice(0, max)
    .map(s => s.slice(0, maxLen));
};

function parseDifficulty(raw: unknown): 1 | 2 | 3 {
  if (raw === 1 || raw === 2 || raw === 3) return raw;
  if (typeof raw === 'string') {
    const key = raw.trim().toLowerCase();
    if (key in DIFFICULTY) return DIFFICULTY[key as keyof typeof DIFFICULTY];
  }
  return 2;
}

function parseBoundedInt(raw: unknown, min: number, max: number): number | null {
  let n = Number.NaN;
  if (typeof raw === 'number') {
    n = raw;
  } else if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    n = Number(raw.trim());
  }
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

const parsePage = (raw: unknown): number | null => parseBoundedInt(raw, 1, 2000);
const parseSectionIdx = (raw: unknown): number | null => parseBoundedInt(raw, 0, 199);

function isTrailingComma(input: string, commaIdx: number): boolean {
  let j = commaIdx + 1;
  while (j < input.length && /\s/.test(input[j])) j++;
  return input[j] === '}' || input[j] === ']';
}

function advanceStringState(ch: string, escaped: boolean): { inString: boolean; escaped: boolean } {
  if (escaped) return { inString: true, escaped: false };
  if (ch === '\\') return { inString: true, escaped: true };
  return { inString: ch !== '"', escaped: false };
}

/** Strips trailing commas before `]` or `}` while leaving commas inside JSON strings untouched. */
function stripTrailingCommas(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      out += ch;
      ({ inString, escaped } = advanceStringState(ch, escaped));
    } else if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch !== ',' || !isTrailingComma(input, i)) {
      out += ch;
    }
  }
  return out;
}

/** Strips markdown code fences and leading/trailing prose outside the outermost `{ ... }`. */
export function extractJsonBlock(raw: string): string {
  let text = raw.replace(/^\uFEFF/, '').trim();
  const openFence = /```(?:jsonc?|javascript|js)?\s*(?=\{)/i.exec(text);
  if (openFence?.index !== undefined) {
    text = text.slice(openFence.index + openFence[0].length);
    const closeFence = text.lastIndexOf('```');
    if (closeFence > 0) {
      text = text.slice(0, closeFence);
    }
  } else {
    let trimmed = text.trim();
    if (trimmed.startsWith('```')) {
      trimmed = trimmed.slice(3);
      if (trimmed.toLowerCase().startsWith('jsonc')) trimmed = trimmed.slice(5);
      else if (trimmed.toLowerCase().startsWith('json')) trimmed = trimmed.slice(4);
    }
    if (trimmed.endsWith('```')) {
      trimmed = trimmed.slice(0, -3);
    }
    text = trimmed.trim();
  }
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return text.slice(firstBrace, lastBrace + 1);
  }
  return text.trim();
}

export function normalizeSmartQuotes(input: string): string {
  return input
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'");
}

/** Sanitizes raw pasted/uploaded AI output before JSON.parse(). */
export function sanitizeJsonInput(raw: string, normalizeQuotes = true): string {
  const block = extractJsonBlock(raw);
  const quoted = normalizeQuotes ? normalizeSmartQuotes(block) : block;
  return stripTrailingCommas(quoted);
}

function lineColToOffset(text: string, line: number, col: number): number {
  let curLine = 1;
  let i = 0;
  while (i < text.length && curLine < line) {
    if (text[i] === '\n') curLine++;
    i++;
  }
  return Math.min(text.length, i + Math.max(0, col - 1));
}

function offsetToLineCol(text: string, offset: number): { line: number; col: number } {
  const clamped = Math.max(0, Math.min(offset, text.length));
  const before = text.slice(0, clamped);
  const lines = before.split('\n');
  return { line: lines.length, col: (lines.at(-1)?.length ?? 0) + 1 };
}

export function formatJsonSyntaxError(text: string, error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  let offset: number | null = null;
  let lineCol: { line: number; col: number } | null = null;

  const lineColMatch = /line\s+(\d+)\s+column\s+(\d+)/i.exec(msg);
  const posMatch = /position\s+(\d+)/i.exec(msg);
  if (lineColMatch) {
    const line = Number(lineColMatch[1]);
    const col = Number(lineColMatch[2]);
    lineCol = { line, col };
    offset = lineColToOffset(text, line, col);
  } else if (posMatch) {
    offset = Number(posMatch[1]);
    lineCol = offsetToLineCol(text, offset);
  }

  let hint = 'Check for missing brackets, unescaped quotes (") inside text, or cut-off AI output.';
  if (/unterminated string/i.test(msg)) {
    hint = 'Look for an unescaped quote (") or truncated response near that line.';
  } else if (/expected ['"]?,['"]?|after array element|after property value/i.test(msg)) {
    hint = 'Check for a missing comma, an extra unescaped quote ("), or a missing closing bracket.';
  } else if (/unexpected end of json/i.test(msg)) {
    hint = 'The JSON appears cut off before the end—ask your AI to finish or split fewer slides per output.';
  }

  if (lineCol && offset !== null) {
    const start = Math.max(0, offset - 20);
    const end = Math.min(text.length, offset + 24);
    const snippet = text.slice(start, end).replace(/\s+/g, ' ').trim();
    const near = snippet ? ` near "${snippet}"` : '';
    return `JSON syntax error at line ${lineCol.line}, column ${lineCol.col}${near}. ${hint}`;
  }
  return `Could not read valid JSON (${msg}). ${hint}`;
}

/** Parses AI text tolerantly, preserving valid curly quotes inside strings first and falling back to quote normalization. */
export function parseResilientJson(rawText: string): { ok: true; value: unknown } | { ok: false; message: string } {
  const pass1 = sanitizeJsonInput(rawText, false);
  try {
    return { ok: true, value: JSON.parse(pass1) };
  } catch {
    const pass2 = sanitizeJsonInput(rawText, true);
    try {
      return { ok: true, value: JSON.parse(pass2) };
    } catch (error_) {
      return { ok: false, message: formatJsonSyntaxError(pass2, error_) };
    }
  }
}

const LETTERS = 'abcdef';

/** Shuffles option arrays while keeping IDs `'a'..'f'` clean and remapping `correctIds` to prevent positional bias. */
export function shuffleOptionOrder(
  options: { id: string; text: string }[],
  correctIds: string[],
  random: () => number = Math.random,
): { options: { id: string; text: string }[]; correctIds: string[] } {
  const rightSet = new Set(correctIds);
  const shuffled = shuffle(options, random);
  const remapped = shuffled.map((opt, idx) => ({
    id: LETTERS[idx] ?? opt.id,
    text: opt.text,
    isCorrect: rightSet.has(opt.id),
  }));
  return {
    options: remapped.map(({ id, text }) => ({ id, text })),
    correctIds: remapped.filter(o => o.isCorrect).map(o => o.id).sort((a, b) => a.localeCompare(b)),
  };
}

type ParseOpts = { shuffleOptions: boolean; random: () => number };
type QuestionMeta = {
  difficulty: 1 | 2 | 3;
  explanation: string | null;
  pageNumber: number | null;
  sectionIndex: number | null;
};

function firstText(item: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const v = item[key];
    if (typeof v === 'string') return tidy(v);
  }
  return '';
}

function parseKeyTerms(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((k): k is { term?: unknown; definition?: unknown } => Boolean(k && typeof k === 'object'))
    .map(k => ({
      term: typeof k.term === 'string' ? tidy(k.term).slice(0, 200) : '',
      definition: typeof k.definition === 'string' ? tidy(k.definition).slice(0, 2000) : '',
    }))
    .filter(k => k.term && k.definition)
    .slice(0, 40);
}

function parseTables(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t): t is { headers?: unknown; rows?: unknown } => Boolean(t && typeof t === 'object'))
    .map(t => ({
      headers: asLines(t.headers, 10, 300),
      rows: Array.isArray(t.rows)
        ? t.rows.filter(Array.isArray).map(r => asLines(r, 10, 600)).filter(r => r.some(Boolean)).slice(0, 40)
        : [],
    }))
    .filter(t => t.headers.length > 0 && t.rows.length > 0)
    .slice(0, 10);
}

function resolveSectionPages(rawSourcePages: unknown, rawPageNumber: unknown): number[] {
  const rawPages = Array.isArray(rawSourcePages) ? rawSourcePages.map(parsePage).filter((n): n is number => n !== null) : [];
  if (rawPages.length > 0) return [...new Set(rawPages)].sort((a, b) => a - b);
  const singlePage = parsePage(rawPageNumber);
  return singlePage ? [singlePage] : [1];
}

function parseOneSection(
  rawSection: unknown,
  index: number,
  stageLabel: string,
): { ok: true; section: ImportedSection } | { ok: false; message: string } {
  if (!rawSection || typeof rawSection !== 'object') {
    return { ok: false, message: `${stageLabel}Section ${index + 1} is not a valid object.` };
  }
  const sec = rawSection as Record<string, unknown>;
  const heading = typeof sec.heading === 'string' ? tidy(sec.heading).slice(0, 200) : '';
  if (!heading) return { ok: false, message: `${stageLabel}Section ${index + 1} is missing a "heading".` };
  const paragraphs = asLines(sec.paragraphs, 20);
  const bullets = asLines(sec.bullets, 40);
  const keyTerms = parseKeyTerms(sec.keyTerms);
  const tables = parseTables(sec.tables);
  if (paragraphs.length + bullets.length + keyTerms.length + tables.length === 0) {
    return { ok: false, message: `${stageLabel}Section "${heading}" has no paragraphs, bullets, key terms, or tables.` };
  }
  return {
    ok: true,
    section: { heading, paragraphs, bullets, keyTerms, tables, sourcePages: resolveSectionPages(sec.sourcePages, sec.pageNumber) },
  };
}

function parseSectionsList(
  rawSections: unknown,
  stageLabel: string,
): { ok: true; sections: ImportedSection[] } | { ok: false; message: string } {
  if (rawSections === undefined) return { ok: true, sections: [] };
  if (!Array.isArray(rawSections)) return { ok: false, message: `${stageLabel}"sections" must be an array.` };
  const sections: ImportedSection[] = [];
  for (let i = 0; i < Math.min(rawSections.length, 100); i++) {
    const parsed = parseOneSection(rawSections[i], i, stageLabel);
    if (!parsed.ok) return parsed;
    sections.push(parsed.section);
  }
  return { ok: true, sections };
}

function parseStructuredQuestion(
  item: Record<string, unknown>,
  qLabel: string,
  meta: QuestionMeta,
): { ok: true; question: ImportedStructuredQuestion } | { ok: false; message: string } {
  const prompt = firstText(item, ['stem', 'prompt']);
  if (!prompt) return { ok: false, message: `${qLabel} (structured) is missing "stem" (or "prompt").` };
  const modelAnswer = firstText(item, ['modelAnswer', 'answer']);
  if (!modelAnswer) return { ok: false, message: `${qLabel} (structured) needs a "modelAnswer".` };
  const rawPoints = asLines(item.keyPoints ?? item.markingPoints, 12, 600);
  const keyPoints = rawPoints.length > 0 ? rawPoints : [modelAnswer.slice(0, 600)];
  const marks = typeof item.marks === 'number' && Number.isInteger(item.marks) && item.marks >= 1 && item.marks <= 20
    ? item.marks
    : keyPoints.length;
  return {
    ok: true,
    question: {
      type: 'structured',
      ...meta,
      prompt: prompt.slice(0, 2000),
      marks,
      modelAnswer: modelAnswer.slice(0, 4000),
      keyPoints,
    },
  };
}

function collectMatchingPairs(item: Record<string, unknown>): { left: string; right: string }[] {
  const rawPairs: { left: string; right: string }[] = [];
  if (Array.isArray(item.pairs)) {
    for (const p of item.pairs.slice(0, 8)) {
      if (!p || typeof p !== 'object') continue;
      const pair = p as { left?: unknown; right?: unknown };
      const left = typeof pair.left === 'string' ? tidy(pair.left).slice(0, 400) : '';
      const right = typeof pair.right === 'string' ? tidy(pair.right).slice(0, 400) : '';
      if (left && right) rawPairs.push({ left, right });
    }
    return rawPairs;
  }
  if (Array.isArray(item.left) && Array.isArray(item.right) && item.left.length === item.right.length) {
    for (let k = 0; k < Math.min(item.left.length, 8); k++) {
      const left = typeof item.left[k] === 'string' ? tidy(item.left[k] as string).slice(0, 400) : '';
      const right = typeof item.right[k] === 'string' ? tidy(item.right[k] as string).slice(0, 400) : '';
      if (left && right) rawPairs.push({ left, right });
    }
  }
  return rawPairs;
}

function parseMatchingQuestion(
  item: Record<string, unknown>,
  qLabel: string,
  meta: QuestionMeta,
  opts: ParseOpts,
): { ok: true; question: ImportedMatchingQuestion } | { ok: false; message: string } {
  const prompt = firstText(item, ['stem', 'prompt']) || 'Match each item on the left with its pair on the right.';
  const rawPairs = collectMatchingPairs(item);
  if (rawPairs.length < 2) {
    return { ok: false, message: `${qLabel} (matching) needs at least 2 valid left/right pairs.` };
  }
  if (new Set(rawPairs.map(p => p.right.toLowerCase())).size < rawPairs.length) {
    return { ok: false, message: `${qLabel} (matching) has the same right-hand text twice, so its answer is ambiguous.` };
  }
  const leftItems = rawPairs.map((p, idx) => ({ id: `l${idx}`, text: p.left }));
  const rightUnshuffled = rawPairs.map((p, idx) => ({ id: `r${idx}`, text: p.right }));
  return {
    ok: true,
    question: {
      type: 'matching',
      ...meta,
      prompt: prompt.slice(0, 2000),
      leftItems,
      rightItems: opts.shuffleOptions ? shuffle(rightUnshuffled, opts.random) : rightUnshuffled,
      correctAnswer: rawPairs.map((_, idx) => `l${idx}:r${idx}`).join(','),
    },
  };
}

function parseClozeQuestion(
  item: Record<string, unknown>,
  qLabel: string,
  meta: QuestionMeta,
): { ok: true; question: ImportedClozeQuestion } | { ok: false; message: string } {
  let template = typeof item.template === 'string' ? tidy(item.template) : '';
  let prompt = firstText(item, ['stem', 'prompt']);
  if (!template && prompt && /\{\{\d+\}\}|_{3,}/.test(prompt)) {
    template = prompt;
    prompt = 'Complete the passage using the word bank.';
  }
  if (!template) return { ok: false, message: `${qLabel} (cloze) is missing a "template" with {{0}} placeholders.` };
  if (!prompt) prompt = 'Complete the passage using the word bank.';
  const blanks = asLines(item.blanks, 10, 200);
  if (blanks.length === 0) return { ok: false, message: `${qLabel} (cloze) needs at least 1 entry in "blanks".` };
  if (!/\{\{\d+\}\}/.test(template) && /_{3,}/.test(template)) {
    let bIdx = 0;
    template = template.replace(/_{3,}/g, () => (bIdx < blanks.length ? `{{${bIdx++}}}` : '___'));
  }
  const markers = [...template.matchAll(/\{\{(\d+)\}\}/g)].map(m => Number(m[1]));
  if (blanks.some((_, idx) => !markers.includes(idx)) || markers.some(idx => !Number.isInteger(idx) || idx < 0 || idx >= blanks.length)) {
    return { ok: false, message: `${qLabel} (cloze) template placeholders {{0}}..{{${blanks.length - 1}}} must match "blanks".` };
  }
  return {
    ok: true,
    question: {
      type: 'cloze',
      ...meta,
      prompt: prompt.slice(0, 2000),
      template: template.slice(0, 4000),
      blanks,
      distractors: asLines(item.distractors, 10, 200),
      correctAnswer: JSON.stringify(blanks),
    },
  };
}

// `at` is the place in the pasted list: a numeric `correct` counts there, dropped options included.
type PlacedOption = { id: string; text: string; at: number };

function normalizeChoiceOptions(rawOptions: unknown): PlacedOption[] {
  if (!Array.isArray(rawOptions)) return [];
  return rawOptions
    .slice(0, 6)
    .map((o, idx) => {
      if (typeof o === 'string' || typeof o === 'number') return { id: LETTERS[idx], text: tidy(String(o)).slice(0, 600), at: idx };
      if (o && typeof o === 'object' && typeof (o as { text?: unknown }).text === 'string') {
        const rawId = (o as { id?: unknown }).id;
        const id = typeof rawId === 'string' && rawId.trim() ? rawId.trim().toLowerCase() : LETTERS[idx];
        return { id, text: tidy((o as { text: string }).text).slice(0, 600), at: idx };
      }
      return null;
    })
    .filter((o): o is PlacedOption => Boolean(o?.text));
}

// None when any entry points at no option: storing the rest would store a wrong answer.
function extractCorrectIds(rawCorrect: unknown, options: PlacedOption[]): string[] {
  const entries: unknown[] = typeof rawCorrect === 'string' ? rawCorrect.split(',').filter(s => s.trim()) : [rawCorrect].flat();
  const correctIds = entries.map(v => options.find(o => (typeof v === 'string' ? o.id === v.trim().toLowerCase() : o.at === v))?.id);
  if (!correctIds.every(id => id !== undefined)) return [];
  return [...new Set(correctIds)].sort((a, b) => a.localeCompare(b));
}

function parseChoiceQuestion(
  item: Record<string, unknown>,
  qLabel: string,
  meta: QuestionMeta,
  opts: ParseOpts,
): { ok: true; question: ImportedOptionQuestion } | { ok: false; message: string } {
  const type = item.type === 'multi' || item.type === 'scenario' || item.type === 'mcq' ? item.type : 'mcq';
  const prompt = firstText(item, ['stem', 'prompt']);
  if (!prompt) return { ok: false, message: `${qLabel} is missing "stem" (or "prompt").` };

  const placed = normalizeChoiceOptions(item.options);
  const options = placed.map(({ id, text }) => ({ id, text }));
  if (options.length < 2) return { ok: false, message: `${qLabel} needs at least 2 valid options.` };

  const correctIds = extractCorrectIds(item.correct ?? item.correctAnswer, placed);
  if (correctIds.length === 0) return { ok: false, message: `${qLabel} has a missing or invalid "correct" option index or id.` };
  if (type !== 'multi' && correctIds.length !== 1) {
    return { ok: false, message: `${qLabel} (${type}) must have exactly 1 correct answer.` };
  }
  if (type === 'multi' && correctIds.length < 2) {
    return { ok: false, message: `${qLabel} (multi) must have at least 2 correct answers.` };
  }

  const finalOptions = opts.shuffleOptions ? shuffleOptionOrder(options, correctIds, opts.random) : { options, correctIds };
  return {
    ok: true,
    question: {
      type,
      ...meta,
      prompt: prompt.slice(0, 2000),
      options: finalOptions.options,
      correctAnswer: finalOptions.correctIds.join(','),
    },
  };
}

function parseQuestionsList(
  rawQuestions: unknown,
  stageLabel: string,
  opts: ParseOpts,
): { ok: true; questions: ImportedQuestion[]; flashcards: ImportedCard[] } | { ok: false; message: string } {
  if (rawQuestions === undefined) return { ok: true, questions: [], flashcards: [] };
  if (!Array.isArray(rawQuestions)) return { ok: false, message: `${stageLabel}"questions" must be an array.` };

  const questions: ImportedQuestion[] = [];
  const flashcards: ImportedCard[] = [];

  for (let i = 0; i < Math.min(rawQuestions.length, 250); i++) {
    const q = rawQuestions[i];
    const qLabel = `${stageLabel}Question ${i + 1}`;
    if (!q || typeof q !== 'object') return { ok: false, message: `${qLabel} is not a valid object.` };
    const item = q as Record<string, unknown>;
    const rawExplanation = typeof item.explanation === 'string' ? tidy(item.explanation) : '';
    const meta: QuestionMeta = {
      difficulty: parseDifficulty(item.difficulty),
      explanation: rawExplanation ? rawExplanation.slice(0, 2000) : null,
      pageNumber: parsePage(item.pageNumber),
      sectionIndex: parseSectionIdx(item.sectionIndex),
    };

    if (item.type === 'flashcard') {
      const front = firstText(item, ['front', 'prompt', 'stem']);
      const back = firstText(item, ['back', 'answer', 'correctAnswer']);
      if (!front || !back) return { ok: false, message: `${stageLabel}Flashcard at question ${i + 1} needs both front/prompt and back/answer.` };
      flashcards.push({ prompt: front.slice(0, 2000), correctAnswer: back.slice(0, 2000), explanation: meta.explanation, pageNumber: meta.pageNumber, sectionIndex: meta.sectionIndex });
      continue;
    }

    const parsed = item.type === 'structured'
      ? parseStructuredQuestion(item, qLabel, meta)
      : item.type === 'matching'
        ? parseMatchingQuestion(item, qLabel, meta, opts)
        : item.type === 'cloze'
          ? parseClozeQuestion(item, qLabel, meta)
          : parseChoiceQuestion(item, qLabel, meta, opts);

    if (!parsed.ok) return parsed;
    questions.push(parsed.question);
  }
  return { ok: true, questions, flashcards };
}

function parseFlashcardsList(
  rawCards: unknown,
  stageLabel: string,
): { ok: true; flashcards: ImportedCard[] } | { ok: false; message: string } {
  if (rawCards === undefined) return { ok: true, flashcards: [] };
  if (!Array.isArray(rawCards)) return { ok: false, message: `${stageLabel}"flashcards" must be an array.` };
  const flashcards: ImportedCard[] = [];
  for (let i = 0; i < Math.min(rawCards.length, 250); i++) {
    const c = rawCards[i];
    if (!c || typeof c !== 'object') return { ok: false, message: `${stageLabel}Flashcard ${i + 1} is not a valid object.` };
    const card = c as Record<string, unknown>;
    const front = firstText(card, ['front', 'prompt']);
    const back = firstText(card, ['back', 'answer']);
    if (!front || !back) return { ok: false, message: `${stageLabel}Flashcard ${i + 1} needs both "front" and "back".` };
    const rawExplanation = typeof card.explanation === 'string' ? tidy(card.explanation) : '';
    flashcards.push({
      prompt: front.slice(0, 2000),
      correctAnswer: back.slice(0, 2000),
      explanation: rawExplanation ? rawExplanation.slice(0, 2000) : null,
      pageNumber: parsePage(card.pageNumber),
      sectionIndex: parseSectionIdx(card.sectionIndex),
    });
  }
  return { ok: true, flashcards };
}

function parseStageObject(
  obj: Record<string, unknown>,
  stageLabel: string,
  opts: ParseOpts,
): { ok: true; stage: ImportedStage } | { ok: false; message: string } {
  const rawChapter = typeof obj.chapter === 'string' ? tidy(obj.chapter).slice(0, 120) : '';
  const rawTitle = typeof obj.title === 'string' ? tidy(obj.title).slice(0, 80) : '';

  const secRes = parseSectionsList(obj.sections, stageLabel);
  if (!secRes.ok) return secRes;

  const qRes = parseQuestionsList(obj.questions, stageLabel, opts);
  if (!qRes.ok) return qRes;

  const cardRes = parseFlashcardsList(obj.flashcards, stageLabel);
  if (!cardRes.ok) return cardRes;

  const flashcards = [...qRes.flashcards, ...cardRes.flashcards];
  if (secRes.sections.length === 0 && qRes.questions.length === 0 && flashcards.length === 0) {
    return { ok: false, message: `${stageLabel}Nothing to import: add at least one section, question, or flashcard.` };
  }

  return { ok: true, stage: { chapter: rawChapter || null, title: rawTitle || null, sections: secRes.sections, questions: qRes.questions, flashcards } };
}

function parseStagesFromRoot(
  obj: Record<string, unknown>,
  rootChapter: string,
  stageOpts: ParseOpts,
): { ok: true; stages: ImportedStage[] } | { ok: false; message: string } {
  if (obj.stages === undefined) {
    const single = parseStageObject(obj, '', stageOpts);
    return single.ok ? { ok: true, stages: [single.stage] } : single;
  }
  if (!Array.isArray(obj.stages) || obj.stages.length === 0) {
    return { ok: false, message: '"stages" must be a non-empty array of stage objects.' };
  }
  const stages: ImportedStage[] = [];
  for (let i = 0; i < Math.min(obj.stages.length, 40); i++) {
    const st = obj.stages[i];
    if (!st || typeof st !== 'object' || Array.isArray(st)) {
      return { ok: false, message: `Stage ${i + 1} is not a valid object.` };
    }
    const label = obj.stages.length > 1 ? `Stage ${i + 1}: ` : '';
    const parsedStage = parseStageObject(st as Record<string, unknown>, label, stageOpts);
    if (!parsedStage.ok) return parsedStage;
    if (!parsedStage.stage.chapter && rootChapter) {
      parsedStage.stage.chapter = rootChapter;
    }
    stages.push(parsedStage.stage);
  }
  return { ok: true, stages };
}

export function parseImportedPack(
  rawText: string,
  options: { shuffleOptions?: boolean; random?: () => number } = {},
):
  | { ok: true; pack: ImportedPack; stats: { stages: number; chapters: number; sections: number; questions: number; flashcards: number } }
  | { ok: false; message: string } {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, message: 'Paste the JSON output from your LLM or choose a .json file first.' };
  }
  if (rawText.length > 5_000_000) {
    return { ok: false, message: 'That import is too large (over 5 MB).' };
  }
  const jsonRes = parseResilientJson(rawText);
  if (!jsonRes.ok) return { ok: false, message: jsonRes.message };
  const parsed = jsonRes.value;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, message: 'The JSON must be an object with a "stages" array (or "sections", "questions", and "flashcards").' };
  }
  const obj = parsed as Record<string, unknown>;
  const rootChapter = typeof obj.chapter === 'string' ? tidy(obj.chapter).slice(0, 120) : '';
  const stageOpts = {
    shuffleOptions: options.shuffleOptions ?? true,
    random: options.random ?? Math.random,
  };
  const stagesRes = parseStagesFromRoot(obj, rootChapter, stageOpts);
  if (!stagesRes.ok) return stagesRes;
  const { stages } = stagesRes;

  const totalSections = stages.reduce((sum, s) => sum + s.sections.length, 0);
  const totalQuestions = stages.reduce((sum, s) => sum + s.questions.length, 0);
  const totalFlashcards = stages.reduce((sum, s) => sum + s.flashcards.length, 0);
  const distinctChapters = new Set(stages.map(s => s.chapter || s.title || 'Imported chapter')).size;

  return {
    ok: true,
    pack: {
      chapter: stages[0]?.chapter ?? null,
      title: stages[0]?.title ?? null,
      stages,
      sections: stages[0]?.sections ?? [],
      questions: stages[0]?.questions ?? [],
      flashcards: stages[0]?.flashcards ?? [],
    },
    stats: {
      stages: stages.length,
      chapters: distinctChapters,
      sections: totalSections,
      questions: totalQuestions,
      flashcards: totalFlashcards,
    },
  };
}

type StageInput = {
  userId: string;
  subjectId: string;
  targetDocumentId: string | null;
  fallbackTitle: string;
  fallbackChapter: string | null;
  mode: 'replace' | 'append';
  stage: ImportedStage;
};

async function resolveStageTargets(
  sql: Exec,
  input: StageInput,
  resolvedTitle: string,
  resolvedUnit: string,
): Promise<{ ok: true; documentId: string; chapterId: string; createdStage: boolean } | { ok: false; message: string }> {
  const { userId, subjectId, targetDocumentId, stage } = input;
  if (targetDocumentId) {
    const [doc] = await sql(`select id, chapter_id from documents where id = $1 and subject_id = $2`, [targetDocumentId, subjectId]);
    if (!doc) return { ok: false, message: 'Selected lecture was not found in this subject.' };
    let chapterId = (doc.chapter_id as string | null) ?? null;
    let createdStage = false;
    if (!chapterId) {
      const [ch] = await sql(
        `insert into chapters (subject_id, title, unit_title, order_index)
         values ($1, $2, $3, coalesce((select max(order_index) + 1 from chapters where subject_id = $1), 0))
         returning id`,
        [subjectId, resolvedTitle, resolvedUnit],
      );
      chapterId = ch.id as string;
      await sql(`update documents set chapter_id = $2 where id = $1`, [targetDocumentId, chapterId]);
      createdStage = true;
    } else if (stage.chapter) {
      await sql(`update chapters set unit_title = $2 where id = $1`, [chapterId, resolvedUnit]);
    }
    return { ok: true, documentId: targetDocumentId, chapterId, createdStage };
  }

  const maxPage = Math.max(
    1,
    ...stage.sections.flatMap(s => s.sourcePages),
    ...stage.questions.map(q => q.pageNumber ?? 1),
    ...stage.flashcards.map(c => c.pageNumber ?? 1),
  );
  const virtualTag = `imported:${crypto.randomUUID()}`;
  // Straight after the chapter's last stage: apart from it, the path would show the chapter twice.
  const [end] = await sql(
    `select max(order_index) as at from chapters where subject_id = $1 and lower(trim(unit_title)) = lower($2)`,
    [subjectId, resolvedUnit],
  );
  const after = (end?.at as number | null) ?? null;
  if (after !== null) await sql(`update chapters set order_index = order_index + 1 where subject_id = $1 and order_index > $2`, [subjectId, after]);
  const [ch] = await sql(
    `insert into chapters (subject_id, title, unit_title, order_index)
     values ($1, $2, $3, coalesce($4::int + 1, (select max(order_index) + 1 from chapters where subject_id = $1), 0))
     returning id`,
    [subjectId, resolvedTitle, resolvedUnit, after],
  );
  const chapterId = ch.id as string;
  const [doc] = await sql(
    `insert into documents (user_id, subject_id, chapter_id, title, blob_path, file_hash, pages, bytes, reviewed)
     values ($1, $2, $3, $4, $5, $5, $6, 1, true)
     returning id`,
    [userId, subjectId, chapterId, resolvedTitle, virtualTag, maxPage],
  );
  return { ok: true, documentId: doc.id as string, chapterId, createdStage: true };
}

async function ensureImportJobs(
  sql: Exec,
  userId: string,
  documentId: string,
  needsNotesJob: boolean,
  needsQuizJob: boolean,
): Promise<string | null> {
  let notesJobId: string | null = null;
  if (needsNotesJob) {
    const [nj] = await sql(
      `insert into generation_jobs (user_id, document_id, kind, status, total, done, params)
       values ($1, $2, 'notes', 'done', 1, 1, '{"imported":true}'::jsonb)
       on conflict (document_id, kind) do update
         set status = 'done', total = greatest(generation_jobs.total, 1), done = greatest(generation_jobs.total, 1),
             pause_reason = null, retry_after = null, error = null, updated_at = now()
       returning id`,
      [userId, documentId],
    );
    notesJobId = nj.id as string;
  }
  if (needsQuizJob) {
    await sql(
      `insert into generation_jobs (user_id, document_id, kind, status, total, done, params)
       values ($1, $2, 'questions', 'done', 1, 1, '{"imported":true}'::jsonb)
       on conflict (document_id, kind) do update
         set status = 'done', total = greatest(generation_jobs.total, 1), done = greatest(generation_jobs.total, 1),
             pause_reason = null, retry_after = null, error = null, updated_at = now()`,
      [userId, documentId],
    );
  }
  return notesJobId;
}

async function clearReplacedStage(sql: Exec, documentId: string, chapterId: string, hasNotes: boolean, hasQuiz: boolean) {
  if (hasNotes) {
    await sql(`delete from note_sections where document_id = $1`, [documentId]);
  }
  if (hasQuiz) {
    await sql(
      `update questions q set status = 'draft'
       where q.chapter_id = $1 and q.status = 'approved'
         and exists (select 1 from attempts a where a.question_id = q.id)`,
      [chapterId],
    );
    await sql(
      `delete from questions q
       where q.chapter_id = $1 and q.status = 'approved'
         and not exists (select 1 from attempts a where a.question_id = q.id)`,
      [chapterId],
    );
  }
}

function serializeQuestionFields(q: ImportedQuestion) {
  if (q.type === 'structured') {
    return {
      optionsJson: null,
      correctAnswer: 'rubric',
      modelAnswer: q.modelAnswer,
      markingPointsJson: JSON.stringify({ marks: q.marks, keyPoints: q.keyPoints }),
    };
  }
  if (q.type === 'matching') {
    return {
      optionsJson: JSON.stringify({ left: q.leftItems, right: q.rightItems }),
      correctAnswer: q.correctAnswer,
      modelAnswer: null,
      markingPointsJson: null,
    };
  }
  if (q.type === 'cloze') {
    return {
      optionsJson: JSON.stringify({ template: q.template, blanks: q.blanks, distractors: q.distractors }),
      correctAnswer: q.correctAnswer,
      modelAnswer: null,
      markingPointsJson: null,
    };
  }
  return {
    optionsJson: JSON.stringify(q.options),
    correctAnswer: q.correctAnswer,
    modelAnswer: null,
    markingPointsJson: null,
  };
}

type ImportedSectionBody = Pick<ImportedStage['sections'][number], 'paragraphs' | 'bullets' | 'keyTerms' | 'tables'>;

// Stored JSON comes back with its keys in another order, so the text is compared field by field.
function sectionKey(heading: string, body: Partial<ImportedSectionBody>): string {
  return JSON.stringify([
    heading, body.paragraphs ?? [], body.bullets ?? [],
    (body.keyTerms ?? []).map(k => [k.term, k.definition]),
    (body.tables ?? []).map(t => Object.entries(t).sort(([a], [b]) => a.localeCompare(b))),
  ]);
}

async function writeStage(
  sql: Exec,
  input: StageInput,
): Promise<{ ok: true; documentId: string; chapterId: string; createdStage: boolean } | { ok: false; message: string }> {
  const { userId, fallbackTitle, fallbackChapter, mode, stage } = input;
  const resolvedTitle = tidy(stage.title || stage.chapter || fallbackTitle).slice(0, 80) || 'Imported lecture';
  const resolvedUnit = tidy(stage.chapter || fallbackChapter || resolvedTitle).slice(0, 120) || resolvedTitle;

  const target = await resolveStageTargets(sql, input, resolvedTitle, resolvedUnit);
  if (!target.ok) return target;
  const { documentId, chapterId, createdStage } = target;

  const hasNotes = stage.sections.length > 0;
  const hasQuiz = stage.questions.length + stage.flashcards.length > 0;
  const notesJobId = await ensureImportJobs(sql, userId, documentId, hasNotes || mode === 'replace', hasQuiz);

  if (mode === 'replace') {
    await clearReplacedStage(sql, documentId, chapterId, hasNotes, hasQuiz);
  }

  const insertedSectionIds: { id: string; sourcePages: number[] }[] = [];
  if (hasNotes && notesJobId) {
    const [batchRow] = await sql(
      `select coalesce(max(batch_number), 0)::int + 1 as next_batch from note_sections where document_id = $1`,
      [documentId],
    );
    const batchNumber = batchRow.next_batch as number;
    const have = await sql(`select id, heading, body, source_pages from note_sections where document_id = $1 and status = 'approved'`, [documentId]);
    const known = new Map(have.map(r => [sectionKey(r.heading as string, r.body as Partial<ImportedSectionBody>), r]));
    for (let i = 0; i < stage.sections.length; i++) {
      const s = stage.sections[i];
      const body = { paragraphs: s.paragraphs, bullets: s.bullets, keyTerms: s.keyTerms, tables: s.tables };
      const same = known.get(sectionKey(s.heading, body));
      if (same) { // the same pack added again: keep the one there, and its place for sectionIndex
        insertedSectionIds.push({ id: same.id as string, sourcePages: same.source_pages as number[] });
        continue;
      }
      const [row] = await sql(
        `insert into note_sections (document_id, job_id, batch_number, position, heading, body, source_pages, check_flag, status)
         values ($1, $2, $3, $4, $5, $6::jsonb, $7::int[], false, 'approved')
         returning id`,
        [documentId, notesJobId, batchNumber, i + 1, s.heading, JSON.stringify(body), s.sourcePages],
      );
      insertedSectionIds.push({ id: row.id as string, sourcePages: s.sourcePages });
    }
  }

  const allSections = insertedSectionIds.length > 0
    ? insertedSectionIds
    : (await sql(`select id, source_pages from note_sections where document_id = $1 order by batch_number, position`, [documentId]))
      .map(r => ({ id: r.id as string, sourcePages: r.source_pages as number[] }));

  const resolveSourceRef = (sectionIndex: number | null, pageNumber: number | null) => {
    const byIdx = sectionIndex === null ? undefined : allSections[sectionIndex];
    const sec = byIdx ?? (pageNumber === null ? allSections[0] : allSections.find(s => s.sourcePages.includes(pageNumber)));
    if (!sec) return null;
    return { sectionId: sec.id, pageNumber: pageNumber ?? sec.sourcePages[0] ?? 1 };
  };

  const tag = crypto.randomUUID().slice(0, 8);
  let qNum = 0;
  for (const q of stage.questions) {
    qNum++;
    const ref = resolveSourceRef(q.sectionIndex, q.pageNumber);
    const fields = serializeQuestionFields(q);
    await sql(
      `insert into questions (chapter_id, legacy_id, type, prompt, options, correct_answer, model_answer, marking_points, explanation, difficulty, status, source, source_ref)
       values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8::jsonb, $9, $10, 'approved', 'imported', $11::jsonb)`,
      [
        chapterId, `imp:${tag}:${qNum}`, q.type, q.prompt,
        fields.optionsJson, fields.correctAnswer, fields.modelAnswer, fields.markingPointsJson,
        q.explanation, q.difficulty, ref ? JSON.stringify(ref) : null,
      ],
    );
  }
  for (const c of stage.flashcards) {
    qNum++;
    const ref = resolveSourceRef(c.sectionIndex, c.pageNumber);
    await sql(
      `insert into questions (chapter_id, legacy_id, type, prompt, options, correct_answer, explanation, difficulty, status, source, source_ref)
       values ($1, $2, 'flashcard', $3, null, $4, $5, 2, 'approved', 'imported', $6::jsonb)`,
      [chapterId, `imp:${tag}:${qNum}`, c.prompt, c.correctAnswer, c.explanation, ref ? JSON.stringify(ref) : null],
    );
  }

  return { ok: true, documentId, chapterId, createdStage };
}

// What makes a question the same one. Matching and cloze often share a stock prompt, so their content counts too.
export function questionKey(type: string, prompt: string, options: unknown): string {
  const text = (v: unknown) => tidy(String(v ?? '')).toLowerCase();
  const texts = (v: unknown) => (Array.isArray(v) ? v.map(i => text((i as { text?: unknown }).text)).sort() : []);
  const o = (options ?? {}) as { left?: unknown; right?: unknown; template?: unknown; blanks?: unknown[] };
  const own = type === 'matching' ? [texts(o.left), texts(o.right)]
    : type === 'cloze' ? [text(o.template), (o.blanks ?? []).map(text)]
      : [];
  return JSON.stringify([type === 'flashcard', text(prompt), ...own]);
}

async function filterNewStageItems(sql: Exec, chapterId: string, rawStage: ImportedStage): Promise<ImportedStage> {
  const existing = await sql(
    `select q.type, q.prompt, q.options from questions q where q.chapter_id = $1 and q.status = 'approved'`,
    [chapterId],
  );
  const seen = new Set(existing.map(r => questionKey(r.type as string, r.prompt as string, r.options)));
  return {
    ...rawStage,
    questions: rawStage.questions.filter(q => !seen.has(questionKey(q.type, q.prompt, JSON.parse(serializeQuestionFields(q).optionsJson ?? 'null')))),
    flashcards: rawStage.flashcards.filter(c => !seen.has(questionKey('flashcard', c.prompt, null))),
  };
}

export async function saveImportedPack(sql: Exec, input: {
  userId: string;
  subjectId: string;
  targetDocumentId: string | null;
  newTitle?: string | null;
  fileName?: string | null;
  mode: 'replace' | 'append';
  pack: ImportedPack;
}): Promise<{ ok: true; documentId: string; documentIds: string[]; chapterId: string; stageCount: number; createdStage: boolean } | { ok: false; message: string }> {
  const { userId, subjectId, targetDocumentId, newTitle, fileName, mode, pack } = input;
  const [subject] = await sql(`select id from subjects where id = $1`, [subjectId]);
  if (!subject) return { ok: false, message: 'Subject not found.' };

  if (pack.stages.length > 1 && targetDocumentId) {
    return {
      ok: false,
      message: 'This JSON contains multiple stages. Choose "Create / match stages automatically" so each stage can be updated together.',
    };
  }

  const cleanFile = fileName ? tidy(fileName.replace(/\.json$/i, '')).slice(0, 120) : null;
  const documentIds: string[] = [];
  let firstChapterId = '';
  let anyCreated = false;

  const existingDocs = await sql(
    `select d.id as document_id, d.chapter_id, lower(trim(c.unit_title)) as unit_key, lower(trim(c.title)) as title_key
     from documents d
     join chapters c on c.id = d.chapter_id
     where d.subject_id = $1
     order by c.order_index, c.id`,
    [subjectId],
  );
  const taken = new Set<unknown>(); // two stages of one pack may share a name: each takes its own lecture

  for (let i = 0; i < pack.stages.length; i++) {
    const rawStage = pack.stages[i];
    const fallback = (i === 0 ? newTitle : null) || cleanFile || `Stage ${i + 1}`;
    const resolvedTitle = tidy(rawStage.title || rawStage.chapter || fallback).slice(0, 80) || 'Imported lecture';
    const resolvedUnit = tidy(rawStage.chapter || cleanFile || resolvedTitle).slice(0, 120) || resolvedTitle;

    const matched = targetDocumentId
      ? existingDocs.find(r => r.document_id === targetDocumentId) ?? { document_id: targetDocumentId, chapter_id: null }
      : existingDocs.find(r => !taken.has(r.document_id) && r.unit_key === resolvedUnit.toLowerCase() && r.title_key === resolvedTitle.toLowerCase());

    if (matched) taken.add(matched.document_id);

    const stageToWrite = matched && mode === 'append' && matched.chapter_id
      ? await filterNewStageItems(sql, matched.chapter_id as string, rawStage)
      : rawStage;

    const res = await writeStage(sql, {
      userId,
      subjectId,
      targetDocumentId: matched ? (matched.document_id as string) : null,
      fallbackTitle: fallback,
      fallbackChapter: cleanFile || null,
      mode: matched ? mode : 'replace',
      stage: stageToWrite,
    });
    if (!res.ok) return res;
    documentIds.push(res.documentId);
    if (!firstChapterId) firstChapterId = res.chapterId;
    if (res.createdStage) anyCreated = true;
  }

  await sql(
    `with ordered as (
       select id, row_number() over (order by order_index, id) - 1 as idx
       from chapters where subject_id = $1
     )
     update chapters c set order_index = o.idx from ordered o where c.id = o.id and c.order_index is distinct from o.idx`,
    [subjectId],
  );

  return {
    ok: true,
    documentId: documentIds[0],
    documentIds,
    chapterId: firstChapterId,
    stageCount: pack.stages.length,
    createdStage: anyCreated,
  };
}