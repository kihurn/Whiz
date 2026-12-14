import { problem } from './packs.js';

export function packSubject(pack) {
  return pack.subject ?? (pack.id === 'wakefulness-sleep' ? 'Psychology' : '');
}

const orderRows = db => db.prepare('SELECT subject FROM module_order ORDER BY position, subject').all();
const alphabetical = (left, right) => left.localeCompare(right) || (left < right ? -1 : Number(left > right));

export function moduleOrder(db, names) {
  const remaining = new Set(names);
  const ordered = orderRows(db).map(row => row.subject).filter(subject => remaining.delete(subject));
  return [...ordered, ...[...remaining].sort(alphabetical)];
}

function writeOrder(db, names) {
  db.exec('DELETE FROM module_order');
  const insert = db.prepare('INSERT INTO module_order(subject,position) VALUES(?,?)');
  names.forEach((subject, position) => insert.run(subject, position));
}

function applyChange(db, { subject, action, name, expectedIds }) {
  if (typeof subject !== 'string' || !subject.trim() ||
    !['up', 'down', 'rename', 'delete'].includes(action) ||
    !Array.isArray(expectedIds) || expectedIds.some(id => typeof id !== 'string')) {
    throw problem(422, 'Choose a module and a valid action.');
  }
  const published = db.prepare('SELECT id, draft, published FROM packs WHERE token IS NOT NULL AND published IS NOT NULL').all()
    .map(row => {
      const pack = JSON.parse(row.published);
      return { id: row.id, draft: row.draft, pack, subject: packSubject(pack) };
    });
  const matching = published.filter(row => row.subject === subject);
  const expected = new Set(expectedIds);
  if (!matching.length || expectedIds.length !== matching.length || matching.some(row => !expected.has(row.id))) {
    throw problem(409, 'This module changed. Reload the library and try again.');
  }

  const names = new Set(published.map(row => row.subject).filter(Boolean));
  switch (action) {
    case 'up':
    case 'down': {
      const active = moduleOrder(db, names);
      const neighbor = active[active.indexOf(subject) + (action === 'up' ? -1 : 1)];
      if (!neighbor) break;
      const all = moduleOrder(db, [...names, ...orderRows(db).map(row => row.subject)]);
      const from = all.indexOf(subject);
      const to = all.indexOf(neighbor);
      [all[from], all[to]] = [all[to], all[from]];
      writeOrder(db, all);
      break;
    }
    case 'rename': {
      const replacement = typeof name === 'string' ? name.trim() : '';
      if (!replacement) throw problem(422, 'Enter a module name.');
      if (replacement === subject) break;
      if ([...names].some(existing => existing !== subject && existing.toLowerCase() === replacement.toLowerCase())) {
        throw problem(409, 'A module already uses that name.');
      }
      const update = db.prepare('UPDATE packs SET draft=?, published=?, revision=revision+1 WHERE id=?');
      for (const row of matching) {
        const draft = JSON.parse(row.draft);
        const updatedDraft = packSubject(draft) === subject ? JSON.stringify({ ...draft, subject: replacement }) : row.draft;
        update.run(updatedDraft, JSON.stringify({ ...row.pack, subject: replacement }), row.id);
      }
      const all = moduleOrder(db, [...names, ...orderRows(db).map(row => row.subject)]);
      writeOrder(db, all.filter(existing => existing !== replacement)
        .map(existing => existing === subject ? replacement : existing));
      break;
    }
    case 'delete': {
      const revoke = db.prepare('UPDATE packs SET published=NULL, token=NULL, revision=revision+1 WHERE id=?');
      for (const row of matching) revoke.run(row.id);
      db.prepare('DELETE FROM module_order WHERE subject=?').run(subject);
      break;
    }
  }
  return { ok: true };
}

export function changeModule(db, input) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = applyChange(db, input);
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
