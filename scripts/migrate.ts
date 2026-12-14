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
try {
  for (const file of files) {
    await pool.query(await readFile(new URL(file, folder), 'utf8'));
    console.log(`ran ${file}`);
  }
} finally {
  await pool.end();
}
