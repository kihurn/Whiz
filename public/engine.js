export const difficulties = ['easy', 'intermediate', 'hard'];

export function revision(pack) {
  let hash = 2166136261;
  for (const char of JSON.stringify(pack)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return hash >>> 0;
}

export function quizLengths(available, preferred = '50') {
  const sizes = ['30', '50', '100'];
  const options = sizes.filter(size => Number(size) < available)
    .map(size => [size, `${size} questions`]);
  const capped = sizes.find(size => Number(size) >= available);
  if (capped) {
    const value = Number(preferred) >= available ? preferred : capped;
    options.push([value, available > 1 ? `All ${available} questions` : available === 1 ? '1 question' : 'No questions']);
  }
  return options;
}

export function gradeCard(progress, id, learned) {
  if (!progress.reviewedIds.includes(id)) progress.reviewedIds.push(id);
  progress.learnedIds = progress.learnedIds.filter(learnedId => learnedId !== id);
  if (learned) progress.learnedIds.push(id);
}

export function shuffle(items, random = Math.random) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

export function filterQuestions(questions, { topic, difficulty, bonusOnly = false }) {
  return questions.filter(question =>
    (!topic || question.topicId === topic) &&
    question.basis === (bonusOnly ? 'bonus' : 'notes') &&
    (!difficulty || question.difficulty === difficulty)
  );
}

export function recordDraw(seen, questions) {
  const drawn = new Set(questions.map(question => question.id));
  return [...seen.filter(id => !drawn.has(id)), ...drawn];
}

export function selectQuestions(questions, size, seen = [], attempt = 0, random = Math.random) {
  const count = Math.min(size, questions.length);
  if (count === 0) return [];

  const recency = new Map(seen.map((id,index) => [id,index]));
  const ordered = shuffle(questions, random).sort((a,b) =>
    (recency.get(a.id) ?? -1) - (recency.get(b.id) ?? -1));
  const selected = new Set();
  const easyCount = (attempt % 2 ? Math.floor : Math.ceil)(count * 45 / 100);
  const mediumCount = Math.round(count * 40 / 100);
  const quotas = [easyCount, mediumCount, count - easyCount - mediumCount];

  // Each difficulty draws unseen questions first, preserving the mix where its pool allows.
  difficulties.forEach((difficulty, index) => {
    ordered.filter(question => question.difficulty === difficulty)
      .slice(0, quotas[index]).forEach(question => selected.add(question));
  });
  for (const question of ordered) {
    if (selected.size === count) break;
    selected.add(question);
  }
  return shuffle([...selected], random);
}

export function createAttempt(questions, random = Math.random) {
  return {
    ids: questions.map(question => question.id),
    optionIds: Object.fromEntries(questions.filter(question => question.type === 'multipleChoice')
      .map(question => [question.id, shuffle(question.options.map(option => option.id), random)])),
    index: 0,
    answers: [],
  };
}

export function gradeQuestion(question, answer) {
  if (question.type === 'multipleChoice') {
    return { correct: Number(answer?.optionId === question.correctOptionId), total: 1 };
  }
  const total = question.type === 'structured' ? question.parts.length : 1;
  const correct = Array.from({ length: total }, (_, index) => answer?.marks?.[index])
    .filter(mark => mark === true).length;
  return { correct, total };
}

export function getResults(questions, attempt) {
  const questionById = new Map(questions.map(question => [question.id, question]));
  return attempt.ids.reduce((result, id, index) => {
    const { correct, total } = gradeQuestion(questionById.get(id), attempt.answers[index]);
    result.correct += correct;
    result.total += total;
    if (correct < total) result.missed.push(id);
    return result;
  }, { correct: 0, total: 0, missed: [] });
}

