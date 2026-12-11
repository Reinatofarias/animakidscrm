import { readdirSync, readFileSync } from 'node:fs';
import { pool } from './db.ts';

/** Aplica os arquivos de migrations/ que ainda não constam em schema_migrations. */
export async function migrate(log = console.log) {
  const directory = new URL('../migrations/', import.meta.url);
  const files = readdirSync(directory).filter(name => name.endsWith('.sql')).sort();
  const client = await pool.connect();
  try {
    const exists = (await client.query("SELECT to_regclass('public.schema_migrations') AS name")).rows[0].name;
    const done = new Set(exists ? (await client.query('SELECT version FROM schema_migrations')).rows.map(row => row.version) : []);
    for (const file of files) {
      const version = file.replace(/\.sql$/, '');
      if (done.has(version)) continue;
      await client.query('BEGIN');
      try {
        await client.query(readFileSync(new URL(file, directory), 'utf8'));
        await client.query('COMMIT');
        log('Migração aplicada: ' + version);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    client.release();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await migrate();
  await pool.end();
}
