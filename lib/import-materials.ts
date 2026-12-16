// Direct study-material import: parses LLM-generated JSON (single or multiple stages with notes,
// tables, quiz questions, and flashcards) and writes them live to subjects & stages. Pure of Next.js.
import { randomUUID } from 'node:crypto';
import type { Exec } from './jobs.ts';
import { DIFFICULTY } from './questions-gen.ts';

export const CLAUDE_IMPORT_PROMPT = `Convert the attached lecture slide decks into a single JSON object (output raw JSON only, no extra commentary) organized into one or more study stages using this exact structure:

{
  "stages": [
    {
      "title": "Concise lecture or topic title (written automatically by you)",
      "sections": [
        {
          "heading": "Coherent topic heading",
          "paragraphs": ["Short, clear explanatory paragraph."],
          "bullets": ["Concise key point or mechanism step."],
          "keyTerms": [{ "term": "Term", "definition": "Clear definition." }],
          "tables": [{ "headers": ["Column 1", "Column 2"], "rows": [["Cell 1", "Cell 2"]] }],
          "sourcePages": [3, 4]
        }
      ],
      "questions": [
        {
          "type": "mcq",
          "difficulty": "medium",
          "stem": "Self-contained question that explicitly names the anatomical structure or process?",
          "options": ["Option A", "Option B", "Option C", "Option D"],
          "correct": [0],
          "explanation": "1-2 sentence explanation grounding the answer in the slides.",
          "pageNumber": 4,
          "sectionIndex": 0
        }
      ],
      "flashcards": [
        {
          "front": "Self-contained prompt naming the exact concept?",
          "back": "Concise, accurate answer.",
          "pageNumber": 4,
          "sectionIndex": 0
        }
      ]
    }
  ]
}

Rules:
- Put each distinct lecture deck or major topic unit into its own item inside the "stages" array and write a clear, concise "title" for each stage. Uploading 1 JSON file with multiple stages will automatically create separate stages and lecture notes for each one.
- Merge related slides within each stage into thorough, unified note sections with comparison tables wherever structures, phases, or mechanisms are compared.
- Include "mcq" (1 correct index), "scenario" (1 correct index applying a concept), and "multi" (2-3 correct indices) questions in each stage.
- Every question stem and flashcard front MUST be 100% self-contained (never use vague pronouns or shorthand like "the tube" instead of "the neural tube").
- Keep all 4 options plausible, grammatically parallel, and similar in length.
- Ground every claim strictly in the slides and include accurate 1-based page numbers.`;

export type ImportedSection = {
  heading: string;
  paragraphs: string[];
  bullets: string[];
  keyTerms: { term: string; definition: string }[];
  tables: { headers: string[]; rows: string[][] }[];
  sourcePages: number[];
};

export type ImportedQuestion = {
  type: 'mcq' | 'multi' | 'scenario';
  difficulty: 1 | 2 | 3;
  prompt: string;
  options: { id: string; text: string }[];
  correctAnswer: string;
  explanation: string | null;
  pageNumber: number | null;
  sectionIndex: number | null;
};

export type ImportedCard = {
  prompt: string;
  correctAnswer: string;
  explanation: string | null;
  pageNumber: number | null;
  sectionIndex: number | null;
};

export type ImportedStage = {
  title: string | null;
  sections: ImportedSection[];
  questions: ImportedQuestion[];
  flashcards: ImportedCard[];
};

export type ImportedPack = {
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

function parsePage(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 2000 ? n : null;
}

function parseSectionIdx(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : NaN;
  return Number.isInteger(n) && n >= 0 && n < 200 ? n : null;
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) return trimmed.slice(firstBrace, lastBrace + 1);
  return trimmed;
}

function parseStageObject(obj: Record<string, unknown>, stageLabel: string): { ok: true; stage: ImportedStage } | { ok: false; message: string } {
  const rawTitle = typeof obj.title === 'string' ? tidy(obj.title).slice(0, 80) : '';
  const sections: ImportedSection[] = [];

  if (obj.sections !== undefined) {
    if (!Array.isArray(obj.sections)) return { ok: false, message: `${stageLabel}"sections" must be an array.` };
    for (let i = 0; i < Math.min(obj.sections.length, 100); i++) {
      const s = obj.sections[i];
      if (!s || typeof s !== 'object') return { ok: false, message: `${stageLabel}Section ${i + 1} is not a valid object.` };
      const sec = s as Record<string, unknown>;
      const heading = typeof sec.heading === 'string' ? tidy(sec.heading).slice(0, 200) : '';
      if (!heading) return { ok: false, message: `${stageLabel}Section ${i + 1} is missing a "heading".` };
      const paragraphs = asLines(sec.paragraphs, 20);
      const bullets = asLines(sec.bullets, 40);
      const keyTerms = Array.isArray(sec.keyTerms)
        ? sec.keyTerms
            .filter((k): k is { term?: unknown; definition?: unknown } => Boolean(k && typeof k === 'object'))
            .map(k => ({
              term: typeof k.term === 'string' ? tidy(k.term).slice(0, 200) : '',
              definition: typeof k.definition === 'string' ? tidy(k.definition).slice(0, 2000) : '',
            }))
            .filter(k => k.term && k.definition)
            .slice(0, 40)
        : [];
      const tables = Array.isArray(sec.tables)
        ? sec.tables
            .filter((t): t is { headers?: unknown; rows?: unknown } => Boolean(t && typeof t === 'object'))
            .map(t => ({
              headers: asLines(t.headers, 10, 300),
              rows: Array.isArray(t.rows)
                ? t.rows.filter(Array.isArray).map(r => asLines(r, 10, 600)).filter(r => r.some(Boolean)).slice(0, 40)
                : [],
            }))
            .filter(t => t.headers.length > 0 && t.rows.length > 0)
            .slice(0, 10)
        : [];
      if (paragraphs.length + bullets.length + keyTerms.length + tables.length === 0) {
        return { ok: false, message: `${stageLabel}Section "${heading}" has no paragraphs, bullets, key terms, or tables.` };
      }
      const rawPages = Array.isArray(sec.sourcePages) ? sec.sourcePages.map(parsePage).filter((n): n is number => n !== null) : [];
      const singlePage = parsePage(sec.pageNumber);
      const sourcePages = [...new Set(rawPages.length ? rawPages : singlePage ? [singlePage] : [1])].sort((a, b) => a - b);
      sections.push({ heading, paragraphs, bullets, keyTerms, tables, sourcePages });
    }
  }

  const questions: ImportedQuestion[] = [];
  const flashcards: ImportedCard[] = [];

  if (obj.questions !== undefined) {
    if (!Array.isArray(obj.questions)) return { ok: false, message: `${stageLabel}"questions" must be an array.` };
    for (let i = 0; i < Math.min(obj.questions.length, 250); i++) {
      const q = obj.questions[i];
      if (!q || typeof q !== 'object') return { ok: false, message: `${stageLabel}Question ${i + 1} is not a valid object.` };
      const item = q as Record<string, unknown>;
      if (item.type === 'flashcard') {
        const front = typeof item.front === 'string' ? tidy(item.front) : typeof item.prompt === 'string' ? tidy(item.prompt) : typeof item.stem === 'string' ? tidy(item.stem) : '';
        const back = typeof item.back === 'string' ? tidy(item.back) : typeof item.answer === 'string' ? tidy(item.answer) : typeof item.correctAnswer === 'string' ? tidy(item.correctAnswer) : '';
        if (!front || !back) return { ok: false, message: `${stageLabel}Flashcard at question ${i + 1} needs both front/prompt and back/answer.` };
        flashcards.push({
          prompt: front.slice(0, 2000),
          correctAnswer: back.slice(0, 2000),
          explanation: typeof item.explanation === 'string' && tidy(item.explanation) ? tidy(item.explanation).slice(0, 2000) : null,
          pageNumber: parsePage(item.pageNumber),
          sectionIndex: parseSectionIdx(item.sectionIndex),
        });
        continue;
      }

      const type = item.type === 'multi' || item.type === 'scenario' || item.type === 'mcq' ? item.type : 'mcq';
      const prompt = typeof item.stem === 'string' ? tidy(item.stem) : typeof item.prompt === 'string' ? tidy(item.prompt) : '';
      if (!prompt) return { ok: false, message: `${stageLabel}Question ${i + 1} is missing "stem" (or "prompt").` };

      const rawOptions = Array.isArray(item.options) ? item.options : [];
      const letters = 'abcdef';
      const options = rawOptions
        .slice(0, 6)
        .map((o, idx) => {
          if (typeof o === 'string') return { id: letters[idx], text: tidy(o).slice(0, 600) };
          if (o && typeof o === 'object' && typeof (o as { text?: unknown }).text === 'string') {
            const rawId = (o as { id?: unknown }).id;
            const id = typeof rawId === 'string' && rawId.trim() ? rawId.trim().toLowerCase() : letters[idx];
            return { id, text: tidy((o as { text: string }).text).slice(0, 600) };
          }
          return null;
        })
        .filter((o): o is { id: string; text: string } => Boolean(o && o.text));
      if (options.length < 2) return { ok: false, message: `${stageLabel}Question ${i + 1} needs at least 2 valid options.` };

      let correctIds: string[] = [];
      const rawCorrect = item.correct ?? item.correctAnswer;
      if (Array.isArray(rawCorrect)) {
        correctIds = rawCorrect.flatMap(v => {
          if (typeof v === 'number' && Number.isInteger(v) && options[v]) return [options[v].id];
          if (typeof v === 'string' && options.some(o => o.id === v.trim().toLowerCase())) return [v.trim().toLowerCase()];
          return [];
        });
      } else if (typeof rawCorrect === 'number' && Number.isInteger(rawCorrect) && options[rawCorrect]) {
        correctIds = [options[rawCorrect].id];
      } else if (typeof rawCorrect === 'string') {
        correctIds = rawCorrect
          .split(',')
          .map(s => s.trim().toLowerCase())
          .filter(id => options.some(o => o.id === id));
      }
      correctIds = [...new Set(correctIds)].sort();
      if (correctIds.length === 0) return { ok: false, message: `${stageLabel}Question ${i + 1} has no valid "correct" option index or id.` };
      if (type !== 'multi' && correctIds.length !== 1) {
        return { ok: false, message: `${stageLabel}Question ${i + 1} (${type}) must have exactly 1 correct answer.` };
      }
      if (type === 'multi' && correctIds.length < 2) {
        return { ok: false, message: `${stageLabel}Question ${i + 1} (multi) must have at least 2 correct answers.` };
      }

      questions.push({
        type,
        difficulty: parseDifficulty(item.difficulty),
        prompt: prompt.slice(0, 2000),
        options,
        correctAnswer: correctIds.join(','),
        explanation: typeof item.explanation === 'string' && tidy(item.explanation) ? tidy(item.explanation).slice(0, 2000) : null,
        pageNumber: parsePage(item.pageNumber),
        sectionIndex: parseSectionIdx(item.sectionIndex),
      });
    }
  }

  if (obj.flashcards !== undefined) {
    if (!Array.isArray(obj.flashcards)) return { ok: false, message: `${stageLabel}"flashcards" must be an array.` };
    for (let i = 0; i < Math.min(obj.flashcards.length, 250); i++) {
      const c = obj.flashcards[i];
      if (!c || typeof c !== 'object') return { ok: false, message: `${stageLabel}Flashcard ${i + 1} is not a valid object.` };
      const card = c as Record<string, unknown>;
      const front = typeof card.front === 'string' ? tidy(card.front) : typeof card.prompt === 'string' ? tidy(card.prompt) : '';
      const back = typeof card.back === 'string' ? tidy(card.back) : typeof card.answer === 'string' ? tidy(card.answer) : '';
      if (!front || !back) return { ok: false, message: `${stageLabel}Flashcard ${i + 1} needs both "front" and "back".` };
      flashcards.push({
        prompt: front.slice(0, 2000),
        correctAnswer: back.slice(0, 2000),
        explanation: typeof card.explanation === 'string' && tidy(card.explanation) ? tidy(card.explanation).slice(0, 2000) : null,
        pageNumber: parsePage(card.pageNumber),
        sectionIndex: parseSectionIdx(card.sectionIndex),
      });
    }
  }

  if (sections.length === 0 && questions.length === 0 && flashcards.length === 0) {
    return { ok: false, message: `${stageLabel}Nothing to import: add at least one section, question, or flashcard.` };
  }

  return { ok: true, stage: { title: rawTitle || null, sections, questions, flashcards } };
}

export function parseImportedPack(rawText: string):
  | { ok: true; pack: ImportedPack; stats: { stages: number; sections: number; questions: number; flashcards: number } }
  | { ok: false; message: string } {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, message: 'Paste the JSON output from your LLM or choose a .json file first.' };
  }
  if (rawText.length > 5_000_000) {
    return { ok: false, message: 'That import is too large (over 5 MB).' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonText(rawText));
  } catch {
    return { ok: false, message: 'Could not read valid JSON. Ask the AI for raw JSON without extra text or check for missing brackets.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, message: 'The JSON must be an object with a "stages" array (or "sections", "questions", and "flashcards").' };
  }
  const obj = parsed as Record<string, unknown>;
  const stages: ImportedStage[] = [];

  if (obj.stages !== undefined) {
    if (!Array.isArray(obj.stages) || obj.stages.length === 0) {
      return { ok: false, message: '"stages" must be a non-empty array of stage objects.' };
    }
    for (let i = 0; i < Math.min(obj.stages.length, 40); i++) {
      const st = obj.stages[i];
      if (!st || typeof st !== 'object' || Array.isArray(st)) {
        return { ok: false, message: `Stage ${i + 1} is not a valid object.` };
      }
      const parsedStage = parseStageObject(st as Record<string, unknown>, obj.stages.length > 1 ? `Stage ${i + 1}: ` : '');
      if (!parsedStage.ok) return parsedStage;
      stages.push(parsedStage.stage);
    }
  } else {
    const single = parseStageObject(obj, '');
    if (!single.ok) return single;
    stages.push(single.stage);
  }

  const totalSections = stages.reduce((sum, s) => sum + s.sections.length, 0);
  const totalQuestions = stages.reduce((sum, s) => sum + s.questions.length, 0);
  const totalFlashcards = stages.reduce((sum, s) => sum + s.flashcards.length, 0);

  return {
    ok: true,
    pack: {
      title: stages[0]?.title ?? null,
      stages,
      sections: stages[0]?.sections ?? [],
      questions: stages[0]?.questions ?? [],
      flashcards: stages[0]?.flashcards ?? [],
    },
    stats: {
      stages: stages.length,
      sections: totalSections,
      questions: totalQuestions,
      flashcards: totalFlashcards,
    },
  };
}

async function writeStage(sql: Exec, input: {
  userId: string;
  subjectId: string;
  targetDocumentId: string | null;
  fallbackTitle: string;
  mode: 'replace' | 'append';
  stage: ImportedStage;
}): Promise<{ ok: true; documentId: string; chapterId: string; createdStage: boolean } | { ok: false; message: string }> {
  const { userId, subjectId, targetDocumentId, fallbackTitle, mode, stage } = input;
  const resolvedTitle = tidy(stage.title || fallbackTitle).slice(0, 80) || 'Imported lecture';

  let documentId = targetDocumentId;
  let chapterId: string | null = null;
  let createdStage = false;

  if (documentId) {
    const [doc] = await sql(`select id, chapter_id from documents where id = $1 and subject_id = $2`, [documentId, subjectId]);
    if (!doc) return { ok: false, message: 'Selected lecture was not found in this subject.' };
    chapterId = (doc.chapter_id as string | null) ?? null;
    if (!chapterId) {
      const [ch] = await sql(
        `insert into chapters (subject_id, title, order_index)
         values ($1, $2, coalesce((select max(order_index) + 1 from chapters where subject_id = $1), 0))
         returning id`,
        [subjectId, resolvedTitle],
      );
      chapterId = ch.id as string;
      await sql(`update documents set chapter_id = $2 where id = $1`, [documentId, chapterId]);
      createdStage = true;
    }
  } else {
    const maxPage = Math.max(
      1,
      ...stage.sections.flatMap(s => s.sourcePages),
      ...stage.questions.map(q => q.pageNumber ?? 1),
      ...stage.flashcards.map(c => c.pageNumber ?? 1),
    );
    const virtualTag = `imported:${randomUUID()}`;
    const [ch] = await sql(
      `insert into chapters (subject_id, title, order_index)
       values ($1, $2, coalesce((select max(order_index) + 1 from chapters where subject_id = $1), 0))
       returning id`,
      [subjectId, resolvedTitle],
    );
    chapterId = ch.id as string;
    const [doc] = await sql(
      `insert into documents (user_id, subject_id, chapter_id, title, blob_path, file_hash, pages, bytes, reviewed)
       values ($1, $2, $3, $4, $5, $5, $6, 1, true)
       returning id`,
      [userId, subjectId, chapterId, resolvedTitle, virtualTag, maxPage],
    );
    documentId = doc.id as string;
    createdStage = true;
  }

  const hasNotes = stage.sections.length > 0;
  const hasQuiz = stage.questions.length + stage.flashcards.length > 0;

  let notesJobId: string | null = null;
  if (hasNotes || mode === 'replace') {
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

  if (hasQuiz) {
    await sql(
      `insert into generation_jobs (user_id, document_id, kind, status, total, done, params)
       values ($1, $2, 'questions', 'done', 1, 1, '{"imported":true}'::jsonb)
       on conflict (document_id, kind) do update
         set status = 'done', total = greatest(generation_jobs.total, 1), done = greatest(generation_jobs.total, 1),
             pause_reason = null, retry_after = null, error = null, updated_at = now()`,
      [userId, documentId],
    );
  }

  if (mode === 'replace') {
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

  const insertedSectionIds: { id: string; sourcePages: number[] }[] = [];
  if (hasNotes && notesJobId) {
    const [batchRow] = await sql(
      `select coalesce(max(batch_number), 0)::int + 1 as next_batch from note_sections where document_id = $1`,
      [documentId],
    );
    const batchNumber = batchRow.next_batch as number;
    for (let i = 0; i < stage.sections.length; i++) {
      const s = stage.sections[i];
      const body = { paragraphs: s.paragraphs, bullets: s.bullets, keyTerms: s.keyTerms, tables: s.tables };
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
    const byIdx = sectionIndex !== null ? allSections[sectionIndex] : undefined;
    const sec = byIdx ?? (pageNumber !== null ? allSections.find(s => s.sourcePages.includes(pageNumber)) : allSections[0]);
    if (!sec) return null;
    return { sectionId: sec.id, pageNumber: pageNumber ?? sec.sourcePages[0] ?? 1 };
  };

  const tag = randomUUID().slice(0, 8);
  let qNum = 0;
  for (const q of stage.questions) {
    qNum++;
    const ref = resolveSourceRef(q.sectionIndex, q.pageNumber);
    await sql(
      `insert into questions (chapter_id, legacy_id, type, prompt, options, correct_answer, explanation, difficulty, status, source, source_ref)
       values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, 'approved', 'imported', $9::jsonb)`,
      [
        chapterId,
        `imp:${tag}:${qNum}`,
        q.type,
        q.prompt,
        JSON.stringify(q.options),
        q.correctAnswer,
        q.explanation,
        q.difficulty,
        ref ? JSON.stringify(ref) : null,
      ],
    );
  }
  for (const c of stage.flashcards) {
    qNum++;
    const ref = resolveSourceRef(c.sectionIndex, c.pageNumber);
    await sql(
      `insert into questions (chapter_id, legacy_id, type, prompt, options, correct_answer, explanation, difficulty, status, source, source_ref)
       values ($1, $2, 'flashcard', $3, null, $4, $5, 2, 'approved', 'imported', $6::jsonb)`,
      [
        chapterId,
        `imp:${tag}:${qNum}`,
        c.prompt,
        c.correctAnswer,
        c.explanation,
        ref ? JSON.stringify(ref) : null,
      ],
    );
  }

  return { ok: true, documentId, chapterId, createdStage };
}

export async function saveImportedPack(sql: Exec, input: {
  userId: string;
  subjectId: string;
  targetDocumentId: string | null;
  newTitle?: string | null;
  mode: 'replace' | 'append';
  pack: ImportedPack;
}): Promise<{ ok: true; documentId: string; documentIds: string[]; chapterId: string; stageCount: number; createdStage: boolean } | { ok: false; message: string }> {
  const { userId, subjectId, targetDocumentId, newTitle, mode, pack } = input;
  const [subject] = await sql(`select id from subjects where id = $1`, [subjectId]);
  if (!subject) return { ok: false, message: 'Subject not found.' };

  if (pack.stages.length > 1 && targetDocumentId) {
    return {
      ok: false,
      message: 'This JSON contains multiple stages. Choose "Create stage(s) automatically" so each stage can be saved separately.',
    };
  }

  const documentIds: string[] = [];
  let firstChapterId = '';
  let anyCreated = false;

  for (let i = 0; i < pack.stages.length; i++) {
    const stage = pack.stages[i];
    const fallback = (i === 0 ? newTitle : null) || `Stage ${i + 1}`;
    const res = await writeStage(sql, {
      userId,
      subjectId,
      targetDocumentId: pack.stages.length === 1 ? targetDocumentId : null,
      fallbackTitle: fallback,
      mode: pack.stages.length > 1 ? 'replace' : mode,
      stage,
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
