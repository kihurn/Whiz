// node --env-file=.env.local scripts/migrate.ts
import { readdir, readFile } from 'node:fs/promises';
import { Pool } from '@neondatabase/serverless';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is not set. Add it to .env.local, then run: node --env-file=.env.local scripts/migrate.ts');
  process.exit(1);
}

const folder = new URL('../db/migrations/', import.meta.url);
const files = (await readdir(folder)).filter(name => name.endsWith('.sql')).sort();

// Every file runs every time, so each one must be safe to repeat.
// Pool, not neon(): the HTTP driver takes one statement per query.
const pool = new Pool({ connectionString });
const client = await pool.connect();
try {
  // All or none: earlier files put back older versions of functions that later files replace.
  await client.query('begin');
  for (const file of files) {
    await client.query(await readFile(new URL(file, folder), 'utf8'));
    console.log(`ran ${file}`);
  }
  await client.query('commit');
} catch (error) {
  await client.query('rollback').catch(() => {});
  throw error;
} finally {
  client.release();
  await pool.end();
}
