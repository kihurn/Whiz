import {studyKey} from './profiles.js';
import { createAttempt, difficulties, filterQuestions, getResults, gradeCard, gradeQuestion, quizLengths, recordDraw, revision, selectQuestions, shuffle } from './engine.js';

const labels = {
  easy: 'Easy', intermediate: 'Intermediate', hard: 'Hard',
  multipleChoice: 'Multiple choice', shortAnswer: 'Short answer', structured: 'Structured',
};

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function select(label, name, options, current) {
  return `<label class="study-field">${label}<select name="${name}">${options.map(([value, text]) =>
    `<option value="${escape(value)}"${value === current ? ' selected' : ''}>${escape(text)}</option>`
  ).join('')}</select></label>`;
}

const icons = {
  previous: 'back', 'next-card': 'next', advance: 'next',
  start: 'play', resume: 'play', check: 'check', learned: 'check',
  shuffle: 'shuffle', reveal: 'flip', pause: 'pause', retry: 'retry', new: 'retry',
};

const modeIcons = { cards: 'cards', multipleChoice: 'quiz', shortAnswer: 'write', structured: 'write' };

const icon = name => name ? `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>` : '';

const button = (action, text, style = 'secondary', disabled = false) =>
  `<button type="button" data-action="${action}" class="${style}"${disabled ? ' disabled' : ''}>${icon(icons[action])}<span>${text}</span></button>`;

export async function study(pack, scope) {
  if (!document.querySelector('link[href="/learner.css"]')) {
    const stylesheet = document.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = '/learner.css';
    document.head.append(stylesheet);
  }

  const app = document.getElementById('app');
  const view = document.createElement('div');
  view.className = 'study';
  app.replaceChildren(view);

  const questions = new Map(pack.questions.map(question => [question.id, question]));
  const cards = new Map(pack.flashcards.map(card => [card.id, card]));
  const topics = new Map(pack.topics.map(topic => [topic.id, topic.title]));
  const quizTypes = ['multipleChoice', 'shortAnswer', 'structured'].filter(type =>
    pack.questions.some(question => question.type === type));
  const storageKey = studyKey(scope, pack.id);
  const {subject: moduleName, ...material} = pack;
  const version = revision(material);
  const cardBasis = pack.flashcards.some(card => card.basis === 'notes') ? 'notes' : 'bonus';
  let state = {
    version,
    mode: cards.size ? 'cards' : quizTypes[0],
    cards: {
      topic: '', index: 0, revealed: false, bonusOnly: cardBasis === 'bonus',
      learnedIds: [], reviewedIds: [],
      ids: pack.flashcards.filter(card => card.basis === cardBasis).map(card => card.id),
    },
    quizzes: Object.fromEntries(quizTypes.map(type => [type, {
      screen: 'setup',
      settings: { topic: '', size: '50', difficulty: '', bonusOnly: false },
      notes: { history: {}, attempt: null },
      bonus: { history: {}, attempt: null },
    }])),
  };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && (saved.version === version || saved.version === revision(pack))) {
      state = { ...saved, version };
    } else if (saved?.cards) {
      state.cards.learnedIds = (saved.cards.learnedIds ?? []).filter(id => cards.has(id));
      state.cards.reviewedIds = (saved.cards.reviewedIds ?? []).filter(id => cards.has(id));
    }
  } catch {
    // Study remains available when storage is unavailable.
  }
  state.cards.learnedIds ??= [];
  state.cards.reviewedIds ??= [];
  if (location.hash === '#cards' && cards.size) state.mode = 'cards';
  const resumeMode = new URLSearchParams(location.search).get('mode');
  if (location.hash === '#continue' && quizTypes.includes(resumeMode)) state.mode = resumeMode;
  let quiz = state.quizzes[state.mode];
  const run = () => quiz?.[quiz.settings.bonusOnly ? 'bonus' : 'notes'];
  let preview = [];

  const mix = items => difficulties.map(difficulty =>
    `${items.filter(item => item.difficulty === difficulty).length} ${labels[difficulty].toLowerCase()}`).join(' · ');
  const badge = item => item.basis === 'bonus' ? '<span class="study-badge">Bonus</span>' : '';
  const topicBadge = item => `<span class="study-badge study-topic">${escape(topics.get(item.topicId))}</span>`;
  const progress = (value, total, label) => `<progress class="study-progress" value="${value}" max="${total}" aria-label="${label}"></progress>`;

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // The in-memory attempt can still be completed.
    }
  }

  function topicOptions(items) {
    const available = new Set(items.map(item => item.topicId));
    return [['', 'All topics'], ...[...topics].filter(([id]) => available.has(id))];
  }

  function renderCards() {
    const { ids, index, revealed, topic, bonusOnly, learnedIds, reviewedIds } = state.cards;
    const card = cards.get(ids[index]);
    const learned = ids.filter(id => learnedIds.includes(id)).length;
    const grade = card && reviewedIds.includes(card.id)
      ? (learnedIds.includes(card.id) ? 'learned' : 'learning') : '';
    return `<section class="panel study-panel" aria-label="Flashcards">
      <div class="study-settings">
        ${select('Topic', 'cardTopic', topicOptions(pack.flashcards), topic)}
        ${pack.flashcards.some(item => item.basis === 'bonus') ? `<label class="study-check"><input type="checkbox" name="cardBonus"${bonusOnly ? ' checked' : ''}> Bonus only</label>` : ''}
        ${button('shuffle', 'Shuffle cards', 'secondary', ids.length < 2)}
      </div>
      ${card ? `<div class="study-meta"><div class="study-badges">${topicBadge(card)} ${badge(card)}</div><span>Card ${index + 1} of ${ids.length} · ${learned} of ${ids.length} learned</span></div>
      ${progress(learned, ids.length, 'Flashcards learned')}
      <div class="card-table">
        <button type="button" class="study-card" data-action="reveal" data-back="${revealed}">
          ${[false, true].map(back => `<span class="card-side ${back ? 'card-back' : 'card-front'}" aria-hidden="${back !== revealed}">
            <span class="card-caption">${back ? 'Answer' : 'Question'}</span>
            <span class="card-text">${escape(back ? card.answer : card.prompt)}</span>
            <span class="card-hint">${icon('flip')}${back ? 'Show question' : 'Reveal answer'}</span>
          </span>`).join('')}
        </button>
      </div>
      <div class="study-grade" role="group" aria-label="Grade this flashcard"${revealed ? '' : ' hidden'}>
        <button type="button" class="secondary" data-action="learning" aria-pressed="${grade === 'learning'}">Still learning</button>
        <button type="button" class="secondary" data-action="learned" aria-pressed="${grade === 'learned'}">${icon(icons.learned)} Got it!</button>
      </div>
      <div class="study-actions study-card-actions">
        ${button('previous', 'Previous', 'secondary', index === 0)}
        ${button('next-card', 'Next', 'secondary', index + 1 === ids.length)}
      </div>` : '<p class="muted" role="status">No flashcards match these filters.</p>'}
    </section>`;
  }

  function questionPool() {
    return filterQuestions(pack.questions.filter(question => question.type === state.mode), quiz.settings);
  }

  function renderSetup() {
    const { topic, size, difficulty, bonusOnly } = quiz.settings;
    const modeQuestions = pack.questions.filter(question => question.type === state.mode);
    const pool = questionPool();
    const history = run().history[size];
    preview = selectQuestions(pool, Number(size), history?.seen, history?.attempts);
    const length = preview.length;
    const options = ['easy', 'intermediate', 'hard'].filter(value =>
      modeQuestions.some(question => question.difficulty === value)
    );
    const customizeOpen = !length || view.querySelector('.quiz-customize')?.open;
    const description = [topic ? topics.get(topic) : 'All topics', difficulty ? labels[difficulty] : 'Mixed difficulty', bonusOnly ? 'Bonus only' : null].filter(Boolean).join(' · ');
    const canResume = run().attempt && !run().attempt.completed;
    return `<section class="panel study-panel" aria-labelledby="quiz-setup">
      <h2 id="quiz-setup" tabindex="-1">${canResume ? 'Set up a new attempt' : 'Set up a quiz'}</h2>
      <div class="study-footer">
        <div role="status"><strong>${length ? `${length} ${length === 1 ? 'question' : 'questions'}` : 'No questions match these filters.'}</strong>
          <p class="muted">${escape(description)}</p></div>
        ${button('start', canResume ? 'New attempt' : 'Start quiz', canResume ? 'secondary' : 'primary', !length)}
      </div>
      <details class="quiz-customize"${customizeOpen ? ' open' : ''}><summary>Customize quiz</summary>
        <div class="study-settings">
          ${select('Topic', 'topic', topicOptions(modeQuestions), topic)}
          ${select('Difficulty', 'difficulty', [['', 'Mixed difficulty'], ...options.map(value => [value, labels[value]])], difficulty)}
          ${select('Quiz length', 'size', quizLengths(pool.length, size), size)}
          ${modeQuestions.some(question => question.basis === 'bonus') ? `<label class="study-check"><input type="checkbox" name="bonusOnly"${bonusOnly ? ' checked' : ''}> Bonus only</label>` : ''}
        </div>
        ${length ? `<p class="muted">${mix(preview)}</p>` : button('clear-filters', 'Reset filters')}
      </details>
    </section>`;
  }

  function renderMCQ(question, answer) {
    const options = new Map(question.options.map(option => [option.id, option.text]));
    const { attempt } = run();
    const checked = answer.checked;
    return `<fieldset class="study-options">
      <legend class="study-sr">Choose one answer</legend>
      ${attempt.optionIds[question.id].map((id, index) => {
        const correct = checked && id === question.correctOptionId;
        const selected = id === answer.optionId;
        return `<label class="study-option${correct ? ' is-correct' : checked && selected ? ' is-incorrect' : ''}">
          <input type="radio" name="option" value="${escape(id)}"${selected ? ' checked' : ''}${checked ? ' disabled' : ''}${index < 4 ? ` aria-keyshortcuts="${index + 1}"` : ''}>
          ${index < 4 ? `<kbd aria-hidden="true">${index + 1}</kbd>` : ''}
          <span class="study-option-text">${escape(options.get(id))}</span>
          ${correct ? `<strong>${icon('check')} Correct answer</strong>` : checked && selected ? '<strong>Your answer</strong>' : ''}
        </label>`;
      }).join('')}
    </fieldset>
    ${checked ? `<div class="study-answer"><h3 tabindex="-1">${answer.optionId === question.correctOptionId ? 'Correct' : 'Incorrect'}</h3>
      <p>${escape(question.explanation)}</p></div>` : ''}`;
  }

  function renderWritten(question, answer) {
    const parts = question.type === 'structured' ? question.parts : [question];
    return parts.map((part, index) => {
      const showPart = question.type === 'structured';
      const text = answer.texts?.[index] ?? '';
      const mark = answer.marks?.[index];
      return `<section class="study-part">
        ${showPart ? `<h3>${escape(part.label || `Part ${index + 1}`)}</h3><p class="study-prompt">${escape(part.prompt)}</p>` : ''}
        <label class="study-field">Your answer
          <textarea data-part="${index}" rows="4"${answer.checked ? ' readonly' : ''}>
${escape(text)}</textarea>
        </label>
        ${answer.checked ? `<div class="study-answer">
          <h3 tabindex="-1">Model answer</h3><p>${escape(part.modelAnswer)}</p>
          ${part.markingPoints?.length ? `<fieldset class="study-points"><legend>Marking points</legend>
            ${part.markingPoints.map((point, pointIndex) => `<label><input type="checkbox" name="point-${index}-${pointIndex}"${answer.points?.[index]?.[pointIndex] ? ' checked' : ''}> ${escape(point)}</label>`).join('')}
          </fieldset>` : ''}
          <fieldset class="study-mark"><legend>How did you do${showPart ? ` on part ${index + 1}` : ''}?</legend>
            <label><input type="radio" name="mark-${index}" value="correct"${mark === true ? ' checked' : ''}> I got it</label>
            <label><input type="radio" name="mark-${index}" value="incorrect"${mark === false ? ' checked' : ''}> I missed it</label>
          </fieldset>
        </div>` : ''}
      </section>`;
    }).join('');
  }

  function mayAdvance(question, answer) {
    const total = question.type === 'structured' ? question.parts.length : 1;
    return question.type === 'multipleChoice' || Array.from({ length: total }, (_, index) =>
      typeof answer.marks?.[index] === 'boolean').every(Boolean);
  }

  function renderQuestion() {
    const { attempt } = run();
    const question = questions.get(attempt.ids[attempt.index]);
    const answer = attempt.answers[attempt.index] ?? {};
    const mcq = question.type === 'multipleChoice';
    return `<section class="panel study-panel" aria-label="Quiz question">
      <div class="study-meta"><div class="study-badges">${topicBadge(question)} <span class="study-badge study-difficulty" data-difficulty="${escape(question.difficulty)}">${labels[question.difficulty]}</span> ${badge(question)}</div><span>Question ${attempt.index + 1} of ${attempt.ids.length}</span></div>
      ${progress(attempt.index + Number(Boolean(answer.checked && mayAdvance(question, answer))), attempt.ids.length, 'Questions answered')}
      <h2 class="study-prompt" tabindex="-1">${escape(question.prompt)}</h2>
      ${mcq ? renderMCQ(question, answer) : renderWritten(question, answer)}
      <div class="study-footer">
        ${button('pause', 'Pause quiz')}
        ${answer.checked
          ? button('advance', attempt.index + 1 === attempt.ids.length ? 'See results' : 'Next question', 'primary', !mayAdvance(question, answer))
          : button('check', mcq ? 'Check answer' : 'Show model answer', 'primary', mcq && answer.optionId === undefined)}
      </div>
    </section>`;
  }

  function renderResults() {
    const { attempt } = run();
    const result = getResults(pack.questions, attempt);
    return `<section class="panel study-panel" aria-label="Quiz results">
      <h2 tabindex="-1">Quiz complete</h2>
      <p class="study-score">${result.correct} / ${result.total}</p>
      <p class="muted">${mix(attempt.ids.map(id => questions.get(id)))}</p>
      <p class="muted">${result.missed.length ? `${result.missed.length} ${result.missed.length === 1 ? 'question' : 'questions'} to revisit` : 'You got every answer right.'}</p>
      ${result.missed.length ? `<ul class="study-review">${result.missed.map(id => {
        const question = questions.get(id);
        const answer = attempt.answers[attempt.ids.indexOf(id)];
        const score = gradeQuestion(question, answer);
        return `<li><span>${escape(question.prompt)}</span><span>${score.correct} / ${score.total}</span></li>`;
      }).join('')}</ul>` : ''}
      <div class="study-actions">
        ${result.missed.length ? button('retry', 'Retry missed questions', 'primary') : ''}
        ${button('new', 'New attempt', result.missed.length ? 'secondary' : 'primary')}
      </div>
    </section>`;
  }

  function render(focus, motion = '') {
    const { mode } = state;
    const screen = quiz?.screen;
    const attempt = run()?.attempt;
    const renderScreen = { cards: renderCards, setup: renderSetup, quiz: renderQuestion, results: renderResults };
    view.innerHTML = `
      <header class="study-header">
        <a href="/" class="study-back secondary" aria-label="Back to library" title="Back to library">${icon('back')}</a>
        ${scope === 'draft' ? '<div class="eyebrow">Draft preview</div>' : ''}
        <h1>${escape(pack.title)}</h1>
        <nav class="study-modes" aria-label="Study mode">
          ${(cards.size ? ['cards', ...quizTypes] : quizTypes).map(type => `<button type="button" data-mode="${type}" aria-pressed="${mode === type}">${icon(modeIcons[type])}<span>${labels[type] ?? 'Flashcards'}</span></button>`).join('')}
        </nav>
      </header>
      ${!cards.size && !questions.size ? '<p class="panel">This pack has no study materials.</p>' :
        `${screen === 'setup' && attempt
          ? `<aside class="panel study-footer"><p>${attempt.completed ? 'Previous quiz' : `Quiz in progress · Question ${attempt.index + 1} of ${attempt.ids.length}`}</p>
            ${button('resume', attempt.completed ? 'View results' : 'Resume quiz', 'primary')}</aside>` : ''}
        ${renderScreen[mode === 'cards' ? 'cards' : screen]()}`}`;
    view.dataset.motion = motion;
    save();
    if (focus) {
      (view.querySelector(focus) ?? view.querySelector('h2'))?.focus();
    }
  }

  function currentAnswer() {
    const { attempt } = run();
    return (attempt.answers[attempt.index] ??= {});
  }

  function selectByNumber(event) {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
        event.shiftKey || !/^[1-4]$/.test(event.key) ||
        event.target.closest('textarea, select, [contenteditable]:not([contenteditable="false"]), input:not([type="radio"])')) return;
    const option = view.querySelectorAll('input[name="option"]')[Number(event.key) - 1];
    if (!option || option.disabled) return;
    event.preventDefault();
    option.click();
    option.focus();
  }
  view.addEventListener('keydown', selectByNumber);

  view.addEventListener('input', event => {
    if (event.target.matches('textarea[data-part]')) {
      const answer = currentAnswer();
      (answer.texts ??= [])[Number(event.target.dataset.part)] = event.target.value;
      save();
    }
  });

  view.addEventListener('change', event => {
    const { name, value } = event.target;
    if (name === 'cardTopic' || name === 'cardBonus') {
      const topic = name === 'cardTopic' ? value : state.cards.topic;
      const bonusOnly = name === 'cardBonus' ? event.target.checked : state.cards.bonusOnly;
      Object.assign(state.cards, {
        topic, bonusOnly, index: 0, revealed: false,
        ids: pack.flashcards.filter(card => (!topic || card.topicId === topic) &&
          card.basis === (bonusOnly ? 'bonus' : 'notes')).map(card => card.id),
      });
    } else if (name === 'option') {
      currentAnswer().optionId = value;
      save();
      view.querySelector('[data-action="check"]').disabled = false;
      return;
    } else if (name.startsWith('point-')) {
      const [, part, point] = name.split('-');
      const answer = currentAnswer();
      const points = ((answer.points ??= [])[part] ??= []);
      points[point] = event.target.checked;
      save();
      return;
    } else if (name.startsWith('mark-')) {
      const answer = currentAnswer();
      (answer.marks ??= [])[Number(name.slice(5))] = value === 'correct';
      save();
      const { attempt } = run();
      const question = questions.get(attempt.ids[attempt.index]);
      const ready = mayAdvance(question, answer);
      view.querySelector('[data-action="advance"]').disabled = !ready;
      view.querySelector('.study-progress').value = attempt.index + Number(ready);
      return;
    } else if (quiz && Object.hasOwn(quiz.settings, name)) {
      quiz.settings[name] = name === 'bonusOnly' ? event.target.checked : value;
    } else {
      return;
    }
    render(`[name="${name}"]`);
  });

  view.addEventListener('click', event => {
    const mode = event.target.closest('button[data-mode]')?.dataset.mode;
    if (mode) {
      state.mode = mode;
      quiz = state.quizzes[mode];
      render(`[data-mode="${mode}"]`);
      return;
    }
    const action = event.target.closest('button[data-action]')?.dataset.action;
    const attempt = run()?.attempt;
    if (!action) return;
    let focus = 'h2';
    let motion = '';
    switch (action) {
      case 'clear-filters':
        Object.assign(quiz.settings, {topic:'', difficulty:'', bonusOnly: !pack.questions.some(q => q.type === state.mode && q.basis === 'notes')});
        focus = '.quiz-customize summary';
        break;
      case 'pause':
      case 'new':
        quiz.screen = 'setup';
        break;
      case 'resume':
        quiz.screen = attempt.completed ? 'results' : 'quiz';
        motion = quiz.screen === 'quiz' ? 'question' : 'results';
        break;
      case 'start': {
        const size = Number(quiz.settings.size);
        const history = run().history[size] ??= { seen: [], attempts: 0 };
        if (!preview.length) return;
        history.seen = recordDraw(history.seen, preview);

        history.attempts++;
        run().attempt = createAttempt(preview);
        quiz.screen = 'quiz';
        motion = 'question';
        break;
      }
      case 'retry': {
        const { missed } = getResults(pack.questions, attempt);
        run().attempt = createAttempt(shuffle(missed.map(id => questions.get(id))));
        quiz.screen = 'quiz';
        motion = 'question';
        break;
      }
      case 'check': {
        const answer = currentAnswer();
        const question = questions.get(attempt.ids[attempt.index]);
        answer.checked = true;
        focus = '.study-answer h3';
        if (question.type === 'multipleChoice' && answer.optionId === question.correctOptionId) motion = 'correct';
        break;
      }
      case 'advance':
        attempt.index++;
        if (attempt.index === attempt.ids.length) {
          attempt.completed = true;
          quiz.screen = 'results';
          motion = 'results';
        } else {
          motion = 'question';
        }
        break;
      case 'shuffle':
        state.cards.ids = shuffle(state.cards.ids);
        state.cards.index = 0;
        state.cards.revealed = false;
        motion = 'swap';
        break;
      case 'reveal': {
        const card = view.querySelector('.study-card');
        const back = !state.cards.revealed;
        state.cards.revealed = back;
        card.classList.toggle('can-flip', event.detail > 0);
        card.dataset.back = String(back);
        card.querySelector('.card-front').setAttribute('aria-hidden', String(back));
        card.querySelector('.card-back').setAttribute('aria-hidden', String(!back));
        view.querySelector('.study-grade').hidden = !back;
        save();
        return;
      }
      case 'learning':
      case 'learned':
        gradeCard(state.cards, state.cards.ids[state.cards.index], action === 'learned');
        focus = `[data-action="${action}"]`;
        break;
      case 'previous':
      case 'next-card':
        state.cards.index += action === 'previous' ? -1 : 1;
        focus = '.study-card';
        state.cards.revealed = false;
        motion = 'swap';
        break;
    }
    render(focus, event.detail ? motion : '');
  });

  if (location.hash === '#continue') {
    const attempt = run()?.attempt;
    if (attempt && !attempt.completed) quiz.screen = 'quiz';
    history.replaceState(null, '', location.pathname + location.search);
  }
  if (location.hash === '#cards') history.replaceState(null, '', location.pathname);
  render(quiz?.screen === 'quiz' ? 'h2' : '');
}

