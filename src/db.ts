import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.ts';
import { defaultForm, defaultFormConfig } from './defaults.ts';

mkdirSync(dirname(config.database), { recursive: true });
export const db = new DatabaseSync(config.database);
db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON');

export function transaction<T>(run: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const migration = (name: string) => db.exec(readFileSync(new URL('../migrations/' + name, import.meta.url), 'utf8'));
transaction(() => {
  const version = Number(db.prepare('PRAGMA user_version').get()?.user_version);
  if (version < 1) migration('001-initial.sql');
  if (version < 2) {
    migration('002-capture-pages.sql');
    const now = new Date().toISOString();
    const { id } = db.prepare('INSERT INTO forms (slug,name,headline,intro,submit_label,success_message,theme,config,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id')
      .get(defaultForm.slug, defaultForm.name, defaultForm.headline, defaultForm.intro, defaultForm.submit_label, defaultForm.success_message, defaultForm.theme, JSON.stringify(defaultFormConfig), now, now)!;
    db.prepare('UPDATE opportunities SET form_id=? WHERE form_id IS NULL').run(id);
  }
  if (version < 2) db.exec('PRAGMA user_version = 2');
});
