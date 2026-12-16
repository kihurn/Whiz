import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from '@neondatabase/serverless';
import type { Exec } from '../lib/jobs.ts';
import { parseImportedPack, saveImportedPack } from '../lib/import-materials.ts';

test('parseImportedPack handles legacy single-stage fenced JSON with tables, mcq/multi/scenario, and flashcards', () => {
  const raw = `Here you go:\n\`\`\`json
  {
    "title": "Neural Tube & Brain Folding",
    "sections": [
      {
        "heading": "Early Neural Tube",
        "paragraphs": ["The neural plate folds inward to form the neural tube."],
        "bullets": ["The anterior neural tube becomes the forebrain, midbrain, and hindbrain."],
        "keyTerms": [{ "term": "Gyrus", "definition": "Outward cortical fold." }],
        "tables": [{ "headers": ["Region", "Outcome"], "rows": [["Front neural tube", "Brain"]] }],
        "sourcePages": [4, 6]
      }
    ],
    "questions": [
      {
        "type": "mcq",
        "difficulty": "easy",
        "stem": "What does the rest of the neural tube behind the brain develop into?",
        "options": ["The spinal cord.", "The cerebral cortex.", "The thyroid gland.", "The lateral ventricle."],
        "correct": [0],
        "explanation": "The posterior part of the neural tube forms the spinal cord.",
        "pageNumber": 4,
        "sectionIndex": 0
      },
      {
        "type": "multi",
        "difficulty": "medium",
        "stem": "Which divisions enlarge from the front part of the neural tube?",
        "options": ["Forebrain.", "Midbrain.", "Hindbrain.", "Pancreas."],
        "correct": [0, 1, 2],
        "explanation": "The anterior neural tube enlarges into the forebrain, midbrain, and hindbrain.",
        "sectionIndex": 0
      }
    ],
    "flashcards": [
      {
        "front": "What fluid fills the four brain ventricles and central canal?",
        "back": "Cerebrospinal fluid (CSF).",
        "pageNumber": 9
      }
    ]
  }
  \`\`\``;

  const res = parseImportedPack(raw);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.deepEqual(res.stats, { stages: 1, sections: 1, questions: 2, flashcards: 1 });
  assert.equal(res.pack.sections[0].tables[0].headers[0], 'Region');
  assert.equal(res.pack.questions[1].correctAnswer, 'a,b,c');
  assert.equal(res.pack.flashcards[0].pageNumber, 9);
});

test('parseImportedPack parses multi-stage JSON arrays cleanly', () => {
  const raw = JSON.stringify({
    stages: [
      {
        title: 'Lecture 1: Neuroanatomy Basics',
        sections: [{ heading: 'Divisions', bullets: ['CNS and PNS'], sourcePages: [2] }],
        questions: [{
          type: 'mcq', difficulty: 'easy', stem: 'What makes up the central nervous system?',
          options: ['The brain and spinal cord.', 'The cranial nerves only.', 'The spinal ganglia only.', 'The endocrine glands.'],
          correct: [0],
        }],
        flashcards: [{ front: 'What does CNS stand for?', back: 'Central nervous system.' }],
      },
      {
        title: 'Lecture 2: Synaptic Plasticity',
        sections: [{ heading: 'LTP', paragraphs: ['Long-term potentiation strengthens synapses.'], sourcePages: [8] }],
        questions: [],
        flashcards: [{ front: 'What strengthens a frequently active synapse?', back: 'Long-term potentiation (LTP).' }],
      },
    ],
  });

  const res = parseImportedPack(raw);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.deepEqual(res.stats, { stages: 2, sections: 2, questions: 1, flashcards: 2 });
  assert.equal(res.pack.stages[0].title, 'Lecture 1: Neuroanatomy Basics');
  assert.equal(res.pack.stages[1].title, 'Lecture 2: Synaptic Plasticity');
});

test('parseImportedPack rejects invalid or incomplete JSON payloads with clear messages', () => {
  assert.equal(parseImportedPack('').ok, false);
  assert.equal(parseImportedPack('{bad json').ok, false);
  assert.equal(parseImportedPack('{"stages":[]}').ok, false);
  assert.equal(parseImportedPack('{"sections":[{"heading":"Empty"}]}').ok, false);
  assert.equal(parseImportedPack('{"questions":[{"type":"mcq","stem":"Q?","options":["Only one"],"correct":[0]}]}').ok, false);
  assert.equal(parseImportedPack('{"questions":[{"type":"multi","stem":"Q?","options":["A","B"],"correct":[0]}]}').ok, false);
});

const url = process.env.DATABASE_URL;
test('saveImportedPack creates multiple stages automatically and preserves answered question history on replace', { skip: !url && 'DATABASE_URL not set' }, async () => {
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query('begin');
    const sql: Exec = async (t, v) => (await client.query(t, v)).rows;
    const u = `import-test-${crypto.randomUUID()}`;
    await sql('insert into users (id) values ($1)', [u]);
    const [s] = await sql(`insert into subjects (user_id, name) values ($1, 'Neuro') returning id`, [u]);

    const parsed = parseImportedPack(JSON.stringify({
      stages: [
        {
          title: 'Stage A: Plasticity',
          sections: [{ heading: 'Overview', bullets: ['Synaptogenesis continues across life.'], sourcePages: [5] }],
          questions: [{
            type: 'mcq', difficulty: 'easy', stem: 'Which stage forms synapses between neurons?',
            options: ['Synaptogenesis.', 'Migration.', 'Proliferation.', 'Myelination.'],
            correct: [0], explanation: 'Synaptogenesis is synapse formation.', sectionIndex: 0,
          }],
          flashcards: [{ front: 'What speeds neural impulse transmission?', back: 'Myelin sheath.', pageNumber: 5 }],
        },
        {
          title: 'Stage B: Recovery',
          sections: [{ heading: 'Reorganization', bullets: ['Cortical maps adapt after training.'], sourcePages: [12] }],
          questions: [],
          flashcards: [{ front: 'What adapts in the cortex after intensive training?', back: 'Cortical sensory or motor maps.', pageNumber: 12 }],
        },
      ],
    }));
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const saved = await saveImportedPack(sql, {
      userId: u, subjectId: s.id as string, targetDocumentId: null, mode: 'replace', pack: parsed.pack,
    });
    assert.equal(saved.ok, true);
    if (!saved.ok) return;
    assert.equal(saved.stageCount, 2);
    assert.equal(saved.documentIds.length, 2);

    const chapters = await sql('select title, order_index from chapters where subject_id = $1 order by order_index', [s.id]);
    assert.deepEqual(chapters.map(c => [c.title, c.order_index]), [
      ['Stage A: Plasticity', 0],
      ['Stage B: Recovery', 1],
    ]);

    // Answer the imported question on Stage A so replacing Stage A demotes it to 'draft' rather than failing FK constraints.
    const singleParsed = parseImportedPack(JSON.stringify({
      title: 'Stage A: Plasticity',
      sections: [{ heading: 'Overview', bullets: ['Synaptogenesis continues across life.'], sourcePages: [5] }],
      questions: [{
        type: 'mcq', difficulty: 'easy', stem: 'Which stage forms synapses between neurons?',
        options: ['Synaptogenesis.', 'Migration.', 'Proliferation.', 'Myelination.'],
        correct: [0], explanation: 'Synaptogenesis is synapse formation.', sectionIndex: 0,
      }],
    }));
    assert.equal(singleParsed.ok, true);
    if (!singleParsed.ok) return;

    const [origQ] = await sql(`select id from questions where chapter_id = $1 and type = 'mcq'`, [saved.chapterId]);
    const [sess] = await sql(`insert into quiz_sessions (user_id, subject_id, chapter_id, kind, started_at) values ($1, $2, $3, 'stage', now()) returning id`, [u, s.id, saved.chapterId]);
    await sql(`insert into attempts (session_id, question_id, answer, is_correct, time_taken_ms) values ($1, $2, 'a', true, 100)`, [sess.id, origQ.id]);

    const replaced = await saveImportedPack(sql, {
      userId: u, subjectId: s.id as string, targetDocumentId: saved.documentId, mode: 'replace', pack: singleParsed.pack,
    });
    assert.equal(replaced.ok, true);

    const [oldRow] = await sql('select status from questions where id = $1', [origQ.id]);
    assert.equal(oldRow.status, 'draft');

    const liveRows = await sql(`select source, source_ref from questions where chapter_id = $1 and status = 'approved'`, [saved.chapterId]);
    assert.equal(liveRows.length, 1);
    assert.equal(liveRows[0].source, 'imported');
  } finally {
    await client.query('rollback').catch(() => undefined);
    client.release();
    await pool.end();
  }
});
