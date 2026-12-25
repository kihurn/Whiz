import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from '@neondatabase/serverless';
import type { Exec } from '../lib/jobs.ts';
import { CLAUDE_IMPORT_PROMPT, parseImportedPack, questionKey, saveImportedPack, shuffleOptionOrder } from '../lib/import-materials.ts';
import { answerText } from '../lib/round.ts';

test('parseImportedPack handles legacy single-stage fenced JSON, shuffles options while preserving correctness', () => {
  const raw = `Here you go:\n\`\`\`json
  {
    "chapter": "Chapter 1: Neural Development",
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
  \`\`\`\nLet me know if you want more!`;

  const res = parseImportedPack(raw, { random: () => 0.1 });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.deepEqual(res.stats, { stages: 1, chapters: 1, sections: 1, questions: 2, flashcards: 1 });
  assert.equal(res.pack.stages[0].chapter, 'Chapter 1: Neural Development');
  assert.equal(res.pack.sections[0].tables[0].headers[0], 'Region');
  const q0 = res.pack.questions[0];
  assert.equal(q0.type, 'mcq');
  if (q0.type === 'mcq') {
    assert.equal(answerText(q0.options, q0.correctAnswer, false), 'The spinal cord.');
  }
  const q1 = res.pack.questions[1];
  assert.equal(q1.type, 'multi');
  if (q1.type === 'multi') {
    const pickedTexts = answerText(q1.options, q1.correctAnswer, true).split('; ').sort();
    assert.deepEqual(pickedTexts, ['Forebrain.', 'Hindbrain.', 'Midbrain.']);
  }
  assert.equal(res.pack.flashcards[0].pageNumber, 9);
});

test('parseImportedPack sanitizes smart quotes, trailing commas, and extra conversational braces', () => {
  const dirty = `Sure! Here is your study pack {note: ignore}:
  \`\`\`json
  {
    “chapter”: “Chapter 2: Synapses”,
    “title”: “Synaptic Transmission”,
    “sections”: [
      {
        “heading”: “Chemical Synapses”,
        “paragraphs”: [“Neurotransmitters cross the synaptic cleft.”,],
        “sourcePages”: [3,],
      },
    ],
    “questions”: [
      {
        “type”: “structured”,
        “difficulty”: “medium”,
        “stem”: “Explain how an action potential triggers neurotransmitter release at a chemical synapse.”,
        “marks”: 3,
        “modelAnswer”: “Depolarization opens voltage-gated Ca2+ channels, causing synaptic vesicles to fuse and release neurotransmitter.”,
        “keyPoints”: [
          “Action potential depolarizes the axon terminal.”,
          “Voltage-gated Ca2+ channels open and Ca2+ enters.”,
          “Vesicles fuse with the presynaptic membrane (exocytosis).”,
        ],
      },
      {
        “type”: “matching”,
        “difficulty”: “easy”,
        “stem”: “Match each ion channel or structure with its role.”,
        “pairs”: [
          { “left”: “Voltage-gated Ca2+ channel”, “right”: “Triggers vesicle fusion” },
          { “left”: “Ligand-gated receptor”, “right”: “Responds to neurotransmitter” },
        ],
      },
      {
        “type”: “cloze”,
        “difficulty”: “easy”,
        “stem”: “Complete the synapse steps.”,
        “template”: “Calcium entry triggers {{0}} to fuse and release {{1}}.”,
        “blanks”: [“vesicles”, “neurotransmitter”],
        “distractors”: [“myelin”, “ribosomes”],
      },
    ],
  }
  \`\`\`
  Hope that helps {thumbs up}!`;

  const res = parseImportedPack(dirty);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.stats.questions, 3);
  assert.equal(res.pack.questions[0].type, 'structured');
  assert.equal(res.pack.questions[1].type, 'matching');
  assert.equal(res.pack.questions[2].type, 'cloze');
});

test('shuffleOptionOrder eliminates positional bias while remapping correct indices', () => {
  const opts = [
    { id: 'a', text: 'First (correct)' },
    { id: 'b', text: 'Second' },
    { id: 'c', text: 'Third' },
    { id: 'd', text: 'Fourth' },
  ];
  const moved = shuffleOptionOrder(opts, ['a'], () => 0);
  assert.deepEqual(moved.options.map(o => o.id), ['a', 'b', 'c', 'd']);
  assert.notEqual(moved.options[0].text, 'First (correct)');
  assert.equal(answerText(moved.options, moved.correctIds.join(','), false), 'First (correct)');
});

test('parseImportedPack parses multi-stage JSON arrays cleanly', () => {
  const raw = JSON.stringify({
    stages: [
      {
        chapter: 'Chapter 1: Foundations',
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
        chapter: 'Chapter 1: Foundations',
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
  assert.deepEqual(res.stats, { stages: 2, chapters: 1, sections: 2, questions: 1, flashcards: 2 });
  assert.equal(res.pack.stages[0].chapter, 'Chapter 1: Foundations');
  assert.equal(res.pack.stages[1].title, 'Lecture 2: Synaptic Plasticity');
});

test('parseImportedPack rejects invalid or incomplete JSON payloads with clear location and hints', () => {
  assert.equal(parseImportedPack('').ok, false);
  const bad = parseImportedPack('{\n  "title": "Test"\n  "sections": []\n}');
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.match(bad.message, /line \d+, column \d+/i);
  }
  assert.equal(parseImportedPack('{"stages":[]}').ok, false);
  assert.equal(parseImportedPack('{"sections":[{"heading":"Empty"}]}').ok, false);
  assert.equal(parseImportedPack('{"questions":[{"type":"mcq","stem":"Q?","options":["Only one"],"correct":[0]}]}').ok, false);
  assert.equal(parseImportedPack('{"questions":[{"type":"multi","stem":"Q?","options":["A","B"],"correct":[0]}]}').ok, false);
  assert.equal(parseImportedPack('{"questions":[{"type":"structured","stem":"Q?"}]}').ok, false);
  assert.equal(parseImportedPack('{"questions":[{"type":"matching","pairs":[{"left":"A","right":"B"}]}]}').ok, false);
  assert.equal(parseImportedPack('{"questions":[{"type":"cloze","template":"No placeholders","blanks":["x"]}]}').ok, false);
});

test('CLAUDE_IMPORT_PROMPT includes progressive stage difficulty scaling rule', () => {
  assert.match(CLAUDE_IMPORT_PROMPT, /Stage 1 should focus on foundational recognition and core mechanisms \(40% easy, 45% medium, 15% hard\)/);
  assert.match(CLAUDE_IMPORT_PROMPT, /Stage 2 should focus on cause-and-effect and comparisons \(20% easy, 45% medium, 35% hard\)/);
  assert.match(CLAUDE_IMPORT_PROMPT, /Stages 3–4 should focus on complex application, clinical\/experimental scenarios, and multi-mark structured synthesis \(10% easy, 30% medium, 60% hard\)/);
  assert.match(CLAUDE_IMPORT_PROMPT, /Never repeat the same concept or phrasing across questions\./);
});

const url = process.env.DATABASE_URL;
test('saveImportedPack creates chapters, stages, and all 6 question types cleanly in Postgres', { skip: !url && 'DATABASE_URL not set' }, async () => {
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
          chapter: 'Chapter 1: Plasticity & Recovery',
          title: 'Stage A: Plasticity',
          sections: [{ heading: 'Overview', bullets: ['Synaptogenesis continues across life.'], sourcePages: [5] }],
          questions: [
            {
              type: 'mcq', difficulty: 'easy', stem: 'Which stage forms synapses between neurons?',
              options: ['Synaptogenesis.', 'Migration.', 'Proliferation.', 'Myelination.'],
              correct: [0], explanation: 'Synaptogenesis is synapse formation.', sectionIndex: 0,
            },
            {
              type: 'structured', difficulty: 'medium', stem: 'Define synaptogenesis and its timeline.',
              marks: 2, modelAnswer: 'Formation of new synapses continuing throughout life.',
              keyPoints: ['Formation of new synapses between neurons.', 'Continues throughout life.'],
              sectionIndex: 0,
            },
            {
              type: 'matching', difficulty: 'medium', stem: 'Match process to role.',
              pairs: [{ left: 'Proliferation', right: 'Cell division' }, { left: 'Myelination', right: 'Insulates axons' }],
              sectionIndex: 0,
            },
            {
              type: 'cloze', difficulty: 'easy', stem: 'Complete.',
              template: '{{0}} speeds impulse conduction along {{1}}.',
              blanks: ['Myelin', 'axons'], distractors: ['dendrites'],
              sectionIndex: 0,
            },
          ],
          flashcards: [{ front: 'What speeds neural impulse transmission?', back: 'Myelin sheath.', pageNumber: 5 }],
        },
        {
          chapter: 'Chapter 1: Plasticity & Recovery',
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

    const chapters = await sql('select title, unit_title, order_index from chapters where subject_id = $1 order by order_index', [s.id]);
    assert.deepEqual(chapters.map(c => [c.title, c.unit_title, c.order_index]), [
      ['Stage A: Plasticity', 'Chapter 1: Plasticity & Recovery', 0],
      ['Stage B: Recovery', 'Chapter 1: Plasticity & Recovery', 1],
    ]);

    const qs = await sql(`select type from questions where chapter_id = $1 and status = 'approved' order by legacy_id`, [saved.chapterId]);
    assert.deepEqual(qs.map(q => q.type), ['mcq', 'structured', 'matching', 'cloze', 'flashcard']);

    // Answer the imported MCQ question on Stage A so replacing Stage A demotes it to 'draft' rather than failing FK constraints.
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

const parseOne = (question: object) => parseImportedPack(JSON.stringify({ title: 'T', questions: [question] }), { shuffleOptions: false });

test('a numeric answer counts in the pasted option list, and a bad one is refused', () => {
  const mcq = (options: unknown[], correct: unknown, type = 'mcq') => {
    const r = parseOne({ type, stem: 'Q?', options, correct });
    if (!r.ok) return null;
    const q = r.pack.questions[0];
    return q.type === 'mcq' || q.type === 'multi' ? q.options.filter(o => q.correctAnswer.split(',').includes(o.id)).map(o => o.text) : null;
  };
  assert.deepEqual(mcq(['A', '', 'C', 'D'], [2]), ['C']);
  assert.deepEqual(mcq(['A', 2, 'C', 'D'], 1), ['2']);
  assert.deepEqual(mcq(['A', 'B', 'C'], 'b'), ['B']);
  assert.equal(mcq(['A', '', 'C', 'D'], [1]), null);
  assert.equal(mcq(['A', 'B', 'C'], [0, 1, 9], 'multi'), null);
});

test('matching and cloze questions without one clear answer are refused', () => {
  assert.equal(parseOne({ type: 'matching', stem: 'M', pairs: [{ left: 'a', right: 'Same' }, { left: 'b', right: 'same' }] }).ok, false);
  assert.equal(parseOne({ type: 'cloze', stem: 'C', template: '{{1}} only', blanks: ['x', 'y'] }).ok, false);
  assert.equal(parseOne({ type: 'cloze', stem: 'C', template: '{{1}} and {{0}}', blanks: ['x', 'y'] }).ok, true);
});

test('questionKey tells questions with a stock prompt apart by their content', () => {
  const cloze = (template: string) => questionKey('cloze', 'Fill in the blanks.', { template, blanks: ['x'] });
  assert.notEqual(cloze('{{0}} one'), cloze('{{0}} two'));
  assert.equal(cloze('{{0}} one'), cloze('{{0}} One '));
  const pairs = (...ids: string[]) => ({ left: ids.map(id => ({ id, text: `l${id}` })), right: ids.map(id => ({ id, text: `r${id}` })) });
  assert.equal(questionKey('matching', 'M', pairs('1', '2')), questionKey('matching', 'M', pairs('2', '1')));
  assert.equal(questionKey('mcq', 'Same?', [{ id: 'a', text: '1' }]), questionKey('scenario', ' same? ', null));
  assert.notEqual(questionKey('flashcard', 'Same?', null), questionKey('mcq', 'Same?', null));
});
