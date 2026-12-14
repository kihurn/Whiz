const collections = ['topics', 'flashcards', 'questions'];
const labels = { topics: 'Topics', flashcards: 'Flashcards', questions: 'Questions' };
const types = { multipleChoice: 'Multiple choice', shortAnswer: 'Short answer', structured: 'Structured' };
const emptyDeletions = () => Object.fromEntries(collections.map(key => [key, []]));
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const id = () => crypto.randomUUID();
const lines = value => value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);

async function request(path, body) {
  const response = await fetch(path, body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed.'), {
    status: response.status, details: data.errors
  });
  return data;
}

function field(label, name, value = '', options = {}) {
  const required = options.optional ? '' : ' required';
  const control = options.choices
    ? `<select name="${name}"${required}>${Object.entries(options.choices).map(([key, text]) =>
      `<option value="${escape(key)}"${key === value ? ' selected' : ''}>${escape(text)}</option>`).join('')}</select>`
    : options.multiline
      ? `<textarea name="${name}" rows="3"${required}>${escape(value)}</textarea>`
      : `<input name="${name}" type="${options.type || 'text'}" value="${escape(value)}"${required}>`;
  return `<label class="admin-field"><span>${label}</span>${control}</label>`;
}

function button(label, action, options = {}) {
  return `<button type="button" class="${options.primary ? 'primary' : 'secondary'}" data-action="${action}"
    ${options.key ? `data-key="${options.key}"` : ''} ${options.id ? `data-id="${escape(options.id)}"` : ''}
    ${options.disabled ? 'disabled' : ''}>${label}</button>`;
}

function optionRow(option = { id: id(), text: '' }, correctId = '') {
  return `<div class="admin-nested" data-option data-id="${escape(option.id)}">
    ${field('Option text', 'optionText', option.text)}
    <label class="admin-radio"><input type="radio" name="correctOption" value="${escape(option.id)}"
      ${option.id === correctId ? 'checked' : ''} required> Correct answer</label>
    ${button('Remove option', 'remove-row')}
  </div>`;
}

function partRow(part = { id: id() }) {
  return `<div class="admin-nested" data-part data-id="${escape(part.id)}">
    ${field('Part label (optional)', 'partLabel', part.label, { optional: true })}
    ${field('Part prompt', 'partPrompt', part.prompt, { multiline: true })}
    ${field('Model answer', 'partAnswer', part.modelAnswer, { multiline: true })}
    ${field('Marking points, one per line', 'partMarking', part.markingPoints?.join('\n'), { multiline: true })}
    ${button('Remove part', 'remove-row')}
  </div>`;
}

function itemFields(key, item, topics) {
  if (key === 'topics') return field('Topic title', 'title', item.title);
  const common = [
    field('Topic', 'topicId', item.topicId, { choices: Object.fromEntries(topics.map(topic => [topic.id, topic.title])) }),
    field('Basis', 'basis', item.basis, { choices: { notes: 'From notes', bonus: 'Bonus' } }),
    field('Prompt', 'prompt', item.prompt, { multiline: true }),
    field('Source (optional)', 'source', item.source, { optional: true })
  ].join('');
  if (key === 'flashcards') return common + field('Answer', 'answer', item.answer, { multiline: true });
  const difficulty = field('Difficulty', 'difficulty', item.difficulty, {
    choices: { easy: 'Easy', intermediate: 'Intermediate', hard: 'Hard' }
  });
  if (item.type === 'multipleChoice') return common + difficulty + `
    <fieldset><legend>Answer options</legend><div data-rows>
      ${(item.options || [{ id: id() }, { id: id() }]).map(option => optionRow(option, item.correctOptionId)).join('')}
    </div>${button('Add option', 'add-option')}</fieldset>
    ${field('Explanation', 'explanation', item.explanation, { multiline: true })}`;
  if (item.type === 'structured') return common + difficulty + `
    <fieldset><legend>Question parts</legend><div data-rows>${(item.parts || [undefined]).map(partRow).join('')}</div>
    ${button('Add part', 'add-part')}</fieldset>`;
  return common + difficulty +
    field('Model answer', 'modelAnswer', item.modelAnswer, { multiline: true }) +
    field('Marking points, one per line', 'markingPoints', item.markingPoints?.join('\n'), { multiline: true });
}

function readItem(form, key, item) {
  const data = new FormData(form);
  const get = name => data.get(name).trim();
  if (key === 'topics') return { id: item.id, title: get('title') };
  const result = { id: item.id, topicId: get('topicId'), prompt: get('prompt'), basis: get('basis') };
  const source = get('source');
  if (source) result.source = source;
  if (key === 'flashcards') return { ...result, answer: get('answer') };
  Object.assign(result, { type: item.type, difficulty: get('difficulty') });
  if (item.type === 'multipleChoice') return {
    ...result,
    options: Array.from(form.querySelectorAll('[data-option]'), row => ({
      id: row.dataset.id, text: row.querySelector('[name=optionText]').value.trim()
    })),
    correctOptionId: get('correctOption'),
    explanation: get('explanation')
  };
  if (item.type === 'structured') return {
    ...result,
    parts: Array.from(form.querySelectorAll('[data-part]'), row => {
      const value = name => row.querySelector(`[name=${name}]`).value.trim();
      const label = value('partLabel');
      return {
        id: row.dataset.id,
        ...(label && { label }),
        prompt: value('partPrompt'),
        modelAnswer: value('partAnswer'),
        markingPoints: lines(value('partMarking'))
      };
    })
  };
  return { ...result, modelAnswer: get('modelAnswer'), markingPoints: lines(get('markingPoints')) };
}

export async function editLibrary(app, refreshModules) {
  if (!document.querySelector('link[href="/admin.css"]')) {
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = '/admin.css';
    document.head.append(style);
  }
  let packs = [];
  let current;
  let baseline;
  let deletions = emptyDeletions();
  let dirty = false;
  let pending;
  let busy = false;

  function render(title, contents) {
    app.innerHTML = `<div class="admin-shell">
      <header class="admin-heading"><h2>${escape(title)}</h2></header>
      <div class="admin-status" role="status" aria-live="polite"></div>${contents}
    </div>`;
  }

  function status(message) {
    app.querySelector('.admin-status').textContent = message;
  }

  async function showPacks(message) {
    const data = await request('/api/admin');
    packs = data.packs;
    current = undefined;
    dirty = false;
    render('Study packs', `<div class="toolbar admin-toolbar">
      ${button('Create pack', 'new', { primary: true })}
    </div>
    <div class="admin-pack-list">${packs.map(pack => `<article class="panel admin-record">
      <div><h2>${escape(pack.title)}</h2><p class="muted">${pack.published ? 'Published' : 'Draft'} · Revision ${escape(pack.revision)}</p></div>
      ${button('Open pack', 'open', { id: pack.id })}
    </article>`).join('') || '<p class="muted">Create a pack or import a JSON file to get started.</p>'}</div>
    ${importPanel()}`);
    if (message) status(message);
  }

  function importPanel() {
    return `<section class="panel admin-section"><h2>Import pack JSON</h2>
      <p>Preview additions and updates before saving. Import keeps existing items whose IDs are omitted.</p>
      <div class="admin-links"><a class="secondary" href="/pack.schema.json">JSON schema</a><a class="secondary" href="/example.json">Example pack</a>
      <a class="secondary" href="/generation-prompt.txt">Generation prompt</a></div>
      <form data-form="import" class="admin-form">
        <label class="admin-field"><span>Pack JSON file</span><input type="file" name="file" accept=".json,application/json"></label>
        ${field('Or paste pack JSON', 'json', '', { multiline: true, optional: true })}
        <div class="actions"><button class="secondary">Preview import</button></div>
      </form></section>`;
  }

  async function openPack(packId, message) {
    current = await request(`/api/admin/${encodeURIComponent(packId)}`);
    baseline = structuredClone(current.pack);
    deletions = emptyDeletions();
    dirty = false;
    showEditor(message);
  }

  function showEditor(message) {
    const { pack, revision, published, token } = current;
    const link = token ? `/p/${encodeURIComponent(token)}` : '';
    render(pack.title || 'New pack', `
      <div class="toolbar admin-toolbar">
        ${button('All packs', 'back')} ${button('Review changes', 'preview', { primary: true, disabled: !dirty })}
      </div>
      <section class="panel admin-section">
        <h2>Pack details</h2>
        <form class="admin-form" data-form="details">
          ${field('Title', 'title', pack.title)}
          <div class="actions"><button class="secondary">Update details</button></div>
        </form>
        <p class="muted">${published ? 'Published' : 'Draft'} · ${revision ? `Revision ${escape(revision)}` : 'New pack'}${dirty ? ' · Unsaved changes' : ''}</p>
        <div class="actions admin-actions">
          ${button('Export JSON', 'export')}
          ${revision ? `<a class="secondary" href="/preview/${encodeURIComponent(pack.id)}">Preview saved draft</a>` : ''}
          ${button(published ? 'Republish pack' : 'Publish pack', 'publish', { disabled: dirty || !revision })}
          ${published ? button('Revoke public link', 'revoke', { disabled: dirty }) : ''}
        </div>
        ${published && link ? `<div class="actions admin-actions"><a class="secondary" href="${link}">Open public pack</a>${button('Copy public link', 'copy')}</div>` : ''}
      </section>
      ${collections.map(key => `<section class="panel admin-section">
        <div class="admin-record"><h2>${labels[key]} <span class="muted">(${pack[key].length})</span></h2>
          ${key === 'questions' ? (pack.topics.length ? `<form data-form="new-question" class="admin-question-picker">
            ${field('Question type', 'type', 'multipleChoice', { choices: types })}
            <button class="secondary">Add question</button></form>` : '')
          : button(key === 'topics' ? 'Add topic' : 'Add flashcard', 'add', { key, disabled: key !== 'topics' && !pack.topics.length })}
        </div>
        ${pack[key].map(record => `<div class="admin-record admin-item">
          <div><strong>${escape(record.title || record.prompt)}</strong>
            ${key === 'topics' ? '' : `<p class="muted">${escape(pack.topics.find(topic => topic.id === record.topicId)?.title)}
              ${record.type ? ` · ${escape(types[record.type])}` : ''}</p>`}</div>
          <div class="actions admin-actions">
            ${button('Edit', 'edit', { key, id: record.id })}
            ${button('Remove', 'remove', { key, id: record.id })}
          </div></div>`).join('') || `<p class="muted">${key !== 'topics' && !pack.topics.length ? 'Add a topic first.' : 'No items yet.'}</p>`}
      </section>`).join('')}
      ${!dirty ? importPanel() : ''}
    `);
    if (message) status(message);
  }

  function showItem(key, recordId, type) {
    const item = recordId ? current.pack[key].find(record => record.id === recordId) : { id: id(), type };
    const title = { topics: 'topic', flashcards: 'flashcard', questions: 'question' }[key];
    render(`${recordId ? 'Edit' : 'Add'} ${title}`, `
      <form class="panel admin-form" data-form="item">
        ${itemFields(key, item, current.pack.topics)}
        <div class="actions"><button class="primary">${recordId ? 'Update' : 'Add'} ${title}</button>
        ${button('Cancel', 'editor')}</div>
      </form>`);
    app.querySelector('form').item = { key, item };
  }

  async function preview(pack, revision, removals, fromImport, previous = baseline) {
    const body = { pack, revision, deletions: removals };
    const result = await request('/api/admin/preview', body);
    pending = { body, fromImport };
    render(fromImport ? 'Import preview' : 'Review changes', `<section class="panel admin-section">
      <h2>${escape(result.pack.title)}</h2>
      ${previous && previous.title !== result.pack.title ? `<p>Previous title: ${escape(previous.title)}</p>` : ''}
      <div class="admin-change-grid">${collections.map(key => `<div><h3>${labels[key]}</h3>
        <ul>${Object.entries(result.changes[key]).map(([change, records]) => `<li>${records.length} ${escape(change)}
          ${records.length ? `<ul>${records.map(record => `<li>${escape(typeof record === 'string'
            ? (change === 'deleted' ? previous?.[key] : result.pack[key])?.find(item => item.id === record)?.[key === 'topics' ? 'title' : 'prompt'] || record
            : record.title || record.prompt || record.id)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>
      </div>`).join('')}</div>
      <div class="actions admin-actions">${button('Confirm and save', 'apply', { primary: true })}
        ${button('Cancel', current ? 'editor' : 'back')}</div>
    </section>`);
  }

  function exportPack(pack) {
    const blob = new Blob([JSON.stringify(pack, null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${pack.id}.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function run(task) {
    if (busy) return;
    busy = true;
    try {
      await task();
    } catch (error) {
      status(Array.isArray(error.details) ? [error.message, ...error.details].join('\n') : error.message);
    } finally {
      busy = false;
    }
  }

  app.onsubmit = event => {
    event.preventDefault();
    const form = event.target;
    const data = new FormData(form);
    run(async () => {
      switch (form.dataset.form) {
        case 'details': {
          const title = data.get('title').trim();
          if (!title) throw new Error('Enter a pack title.');
          if (current.pack.title !== title) {
            current.pack.title = title;
            dirty = true;
          }
          showEditor();
          break;
        }
        case 'new-question':
          showItem('questions', null, data.get('type'));
          break;
        case 'item': {
          const { key, item } = form.item;
          const record = readItem(form, key, item);
          const index = current.pack[key].findIndex(entry => entry.id === record.id);
          if (index < 0) current.pack[key].push(record);
          else current.pack[key][index] = record;
          dirty = true;
          showEditor();
          break;
        }
        case 'import': {
          const file = data.get('file');
          const raw = file.size ? await file.text() : data.get('json');
          if (!raw.trim()) throw new Error('Select a JSON file or paste pack JSON.');
          let pack;
          try { pack = JSON.parse(raw); }
          catch { throw new Error('The import could not be read as JSON.'); }
          const existing = packs.find(entry => entry.id === pack?.id);
          const previous = existing ? await request(`/api/admin/${encodeURIComponent(existing.id)}`) : null;
          await preview(pack, previous?.revision ?? 0, emptyDeletions(), true, previous?.pack ?? null);
          break;
        }
      }
    });
  };

  app.onclick = event => {
    const control = event.target.closest('button[data-action]');
    if (!control) return;
    const { action, key, id: recordId } = control.dataset;
    run(async () => {
      switch (action) {
        case 'new':
          current = {
            pack: { schemaVersion: 1, id: id(), title: 'Untitled pack', topics: [], flashcards: [], questions: [] },
            revision: 0, published: false
          };
          baseline = undefined;
          deletions = emptyDeletions();
          dirty = true;
          showEditor();
          break;
        case 'open': await openPack(recordId); break;
        case 'back':
          if (!dirty || confirm('Discard unsaved changes?')) await showPacks();
          break;
        case 'editor': showEditor(); break;
        case 'add': showItem(key); break;
        case 'edit': showItem(key, recordId); break;
        case 'remove': {
          const pack = current.pack;
          const affected = [...pack.flashcards, ...pack.questions].filter(item => item.topicId === recordId);
          if (key === 'topics' && affected.length) {
            throw new Error('Move or remove the items in this topic before removing it.');
          }
          pack[key] = pack[key].filter(item => item.id !== recordId);
          if (baseline?.[key].some(item => item.id === recordId)) deletions[key].push(recordId);
          dirty = true;
          showEditor();
          break;
        }
        case 'add-option':
        case 'add-part':
          control.parentElement.querySelector('[data-rows]').insertAdjacentHTML('beforeend',
            action === 'add-option' ? optionRow() : partRow());
          break;
        case 'remove-row': {
          const row = control.closest('.admin-nested');
          const minimum = row.hasAttribute('data-option') ? 2 : 1;
          if (row.parentElement.children.length <= minimum) {
            throw new Error(minimum === 2 ? 'Multiple choice needs at least two options.' : 'Add at least one question part.');
          }
          row.remove();
          status('');
          break;
        }
        case 'preview': await preview(current.pack, current.revision, deletions, false); break;
        case 'apply': {
          const packId = pending.body.pack.id;
          await request('/api/admin/apply', pending.body);
          const message = pending.fromImport ? 'Import saved.' : 'Changes saved.';
          await showPacks();
          await openPack(packId, message);
          break;
        }
        case 'export': exportPack(current.pack); break;
        case 'publish':
        case 'revoke': {
          if (action === 'revoke' && !confirm('Revoke access through the current public link?')) break;
          const packId = current.pack.id;
          await request(`/api/admin/${encodeURIComponent(packId)}/${action}`, { revision: current.revision });
          await refreshModules();
          await openPack(packId, action === 'publish' ? 'Public pack published.' : 'Public link revoked.');
          break;
        }
        case 'copy':
          await navigator.clipboard.writeText(new URL(`/p/${encodeURIComponent(current.token)}`, location.href).href);
          status('Public link copied.');
          break;
      }
    });
  };

  render('Study packs', '<p>Loading packs…</p>');
  await run(() => showPacks());
}
