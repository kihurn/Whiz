import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from '@neondatabase/serverless';
import { cleanBox, imageBoxes, pickFigures, type Found } from '../lib/figures.ts';
import { addFigures, cleanFound, listFigures, updateFigure } from '../lib/figures-db.ts';
import type { Exec } from '../lib/jobs.ts';

const OPS = { save: 1, restore: 2, transform: 3, paintFormXObjectBegin: 4, paintFormXObjectEnd: 5, paintImageXObject: 6, paintInlineImageXObject: 7 };
// A 200 x 100 page: pdf space has its origin at the bottom left, the viewport at the top left.
const VIEW = [1, 0, 0, -1, 0, 100];

test('imageBoxes follows the matrix through save, restore and forms', () => {
  const fns = [OPS.save, OPS.transform, OPS.paintImageXObject, OPS.restore, OPS.paintFormXObjectBegin, OPS.transform, OPS.paintImageXObject, OPS.paintFormXObjectEnd];
  const args = [null, [100, 0, 0, 50, 20, 40], ['a', 10, 5], null, [[1, 0, 0, 1, 100, 0]], [50, 0, 0, 50, 0, 0], ['b', 8, 8], null];
  const boxes = imageBoxes(fns, args, OPS, VIEW, 200, 100);
  assert.deepEqual(boxes.map(({ x, y, w, h }) => [x, y, w, h]), [[0.1, 0.1, 0.5, 0.5], [0.5, 0.5, 0.25, 0.5]]);
  assert.match(boxes[0].key, /10x5$/);
});

test('cleanBox holds a box to the page and refuses slivers and junk', () => {
  assert.deepEqual(cleanBox({ x: -0.1, y: 0.5, w: 0.6, h: 0.9 }), { x: 0, y: 0.5, w: 0.5, h: 0.5 });
  for (const bad of [null, {}, { x: 0, y: 0, w: 0.001, h: 1 }, { x: '0', y: 0, w: 1, h: 1 }, { x: 2, y: 0, w: 1, h: 1 }]) assert.equal(cleanBox(bad), null);
});

test('pickFigures drops icons, rules, repeats and layers', () => {
  const box = (x: number, y: number, w: number, h: number, key = `${x},${y},${w},${h}`): Found => ({ x, y, w, h, key });
  const logo = box(0.7, 0.7, 0.2, 0.2);
  const pages = [1, 2, 3].map(pageNo => ({ pageNo, boxes: [logo] }));
  pages[0].boxes = [logo, box(0.1, 0.1, 0.05, 0.05), box(0, 0.5, 1, 0.03), box(0.1, 0.1, 0.5, 0.5), box(0.2, 0.2, 0.2, 0.2)];
  assert.deepEqual(pickFigures(pages), [{ pageNo: 1, x: 0.1, y: 0.1, w: 0.5, h: 0.5 }]);
});

test('cleanFound keeps usable boxes only', () => {
  assert.deepEqual(cleanFound([{ pageNo: 2, x: 0, y: 0, w: 1, h: 1 }, { pageNo: 0, x: 0, y: 0, w: 1, h: 1 }, null]), [{ pageNo: 2, x: 0, y: 0, w: 1, h: 1 }]);
  assert.equal(cleanFound('x'), null);
});

// Needs the database with migrations up to 0008; rolled back.
const url = process.env.DATABASE_URL;
test('figures: only the owner of the lecture, found pictures wait to be chosen', { skip: !url && 'DATABASE_URL not set' }, async () => {
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query('begin');
    const sql: Exec = async (t, v) => (await client.query(t, v)).rows;
    const u = `fig-test-${crypto.randomUUID()}`;
    await sql('insert into users (id) values ($1)', [u]);
    const [s] = await sql(`insert into subjects (user_id, name) values ($1, 'S') returning id`, [u]);
    const [d] = await sql(`insert into documents (user_id, subject_id, title, blob_path, file_hash, pages, bytes) values ($1, $2, 'L', 'p', 'h', 3, 1) returning id`, [u, s.id]);
    const id = d.id as string;
    const found = [{ pageNo: 1, x: 0.123, y: 0.2, w: 0.3, h: 0.4 }, { pageNo: 9, x: 0, y: 0, w: 1, h: 1 }];
    assert.equal(await addFigures(sql, 'someone-else', id, 'auto', found), 0);
    assert.equal(await addFigures(sql, u, id, 'auto', found), 1); // page 9 is past the end
    const [one] = await listFigures(sql, u, id);
    assert.deepEqual([one.pageNo, one.x, one.w, one.kept], [1, 0.123, 0.3, false]);
    assert.equal(await updateFigure(sql, 'someone-else', one.id, { kept: false }), false);
    assert.equal(await updateFigure(sql, u, one.id, { kept: false, caption: 'A neuron' }), true);
    assert.equal(await addFigures(sql, u, id, 'auto', found), 0);
    assert.deepEqual((await listFigures(sql, u, id)).map(f => [f.kept, f.caption]), [[false, 'A neuron']]);
    assert.equal(await addFigures(sql, u, id, 'drawn', found.slice(0, 1)), 1);
    assert.equal((await listFigures(sql, u, id))[0].kept, true);
    assert.deepEqual(await listFigures(sql, 'someone-else', id), []);
  } finally {
    await client.query('rollback').catch(() => undefined);
    client.release();
    await pool.end();
  }
});
