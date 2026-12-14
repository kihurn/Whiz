// node --env-file=.env.local scripts/seed.ts
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from '@neondatabase/serverless';
import type { PoolClient } from '@neondatabase/serverless';

type Item = {
  id: string;
  topicId: string;
  prompt: string;
  basis: string;
  type?: 'multipleChoice' | 'shortAnswer'; // flashcards have none
  difficulty?: 'easy' | 'intermediate' | 'hard';
  options?: { id: string; text: string }[];
  correctOptionId?: string;
  explanation?: string;
  modelAnswer?: string;
  markingPoints?: string[];
  answer?: string;
};

type Pack = {
  id: string;
  title: string;
  topics: { id: string; title: string }[];
  questions: Item[];
  flashcards: Item[];
};

const difficulties = { easy: 1, intermediate: 2, hard: 3 };

export function mapPack(pack: Pack) {
  return {
    subject: { legacyId: pack.id, name: pack.title },
    chapters: pack.topics.map((t, orderIndex) => ({ legacyId: t.id, title: t.title, orderIndex })),
    questions: [...pack.questions, ...pack.flashcards].map(item => ({
      legacyId: item.id,
      chapterLegacyId: item.topicId,
      type: item.type === 'multipleChoice' ? 'mcq' : item.type === 'shortAnswer' ? 'structured' : 'flashcard',
      prompt: item.prompt,
      options: item.options ?? null,
      correctAnswer: item.correctOptionId ?? item.answer ?? null,
      modelAnswer: item.modelAnswer ?? null,
      markingPoints: item.markingPoints ?? null,
      explanation: item.explanation ?? null,
      // Flashcards have no difficulty and the column needs one.
      difficulty: item.difficulty ? difficulties[item.difficulty] : 2,
      isBonus: item.basis === 'bonus',
    })),
  };
}

// The caller owns the transaction. Upserts only: a delete would cascade into the learner's history.
export async function seedContent(
  client: Pick<PoolClient, 'query'>,
  userId: string,
  content: ReturnType<typeof mapPack>,
) {
  const { subject, chapters, questions } = content;
  const subjectId = (
    await client.query(
      `insert into subjects (user_id, legacy_id, name) values ($1, $2, $3)
       on conflict (user_id, legacy_id) do update set name = excluded.name
       returning id`,
      [userId, subject.legacyId, subject.name],
    )
  ).rows[0].id;

  const chapterIds = new Map<string, string>();
  for (const c of chapters) {
    const { rows } = await client.query(
      `insert into chapters (subject_id, legacy_id, title, order_index) values ($1, $2, $3, $4)
       on conflict (subject_id, legacy_id) do update
       set title = excluded.title, order_index = excluded.order_index
       returning id`,
      [subjectId, c.legacyId, c.title, c.orderIndex],
    );
    chapterIds.set(c.legacyId, rows[0].id);
  }

  // status and source are left alone, so a re-seed keeps any later change to them.
  for (const q of questions) {
    await client.query(
      `insert into questions (chapter_id, legacy_id, type, prompt, options, correct_answer,
         model_answer, marking_points, explanation, difficulty, is_bonus)
       values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8::jsonb, $9, $10, $11)
       on conflict (chapter_id, legacy_id) do update
       set type = excluded.type, prompt = excluded.prompt, options = excluded.options,
         correct_answer = excluded.correct_answer, model_answer = excluded.model_answer,
         marking_points = excluded.marking_points, explanation = excluded.explanation,
         difficulty = excluded.difficulty, is_bonus = excluded.is_bonus`,
      [
        chapterIds.get(q.chapterLegacyId),
        q.legacyId,
        q.type,
        q.prompt,
        // Stringified here: the driver would send a JS array as a Postgres array.
        q.options && JSON.stringify(q.options),
        q.correctAnswer,
        q.modelAnswer,
        q.markingPoints && JSON.stringify(q.markingPoints),
        q.explanation,
        q.difficulty,
        q.isBonus,
      ],
    );
  }
}

async function main() {
  const { DATABASE_URL: connectionString, SEED_OWNER_EMAIL: email } = process.env;
  if (!connectionString || !email) {
    const missing = connectionString ? 'SEED_OWNER_EMAIL' : 'DATABASE_URL';
    throw new Error(`${missing} is not set. Add it to .env.local, then run: node --env-file=.env.local scripts/seed.ts`);
  }

  const file = new URL('../legacy/seed/wakefulness-sleep.json', import.meta.url);
  const content = mapPack(JSON.parse(await readFile(file, 'utf8')));

  const pool = new Pool({ connectionString });
  try {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const { rows } = await client.query(
        'select id, name from neon_auth."user" where lower(email) = lower($1)',
        [email],
      );
      if (!rows[0]) {
        throw new Error('No account matches SEED_OWNER_EMAIL. Sign up in the app with that address, then run the seed again.');
      }
      await client.query(
        'insert into users (id, name) values ($1, $2) on conflict (id) do update set name = excluded.name',
        [rows[0].id, rows[0].name],
      );
      await seedContent(client, rows[0].id, content);
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
  console.log(`seeded ${content.chapters.length} chapters and ${content.questions.length} questions`);
}

// Importing this file (the tests do) must not connect to anything.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main().catch(error => {
    // The message only: a full error object can carry the connection string.
    console.error(error instanceof Error ? error.message : 'Could not reach the database.');
    process.exitCode = 1;
  });
}
