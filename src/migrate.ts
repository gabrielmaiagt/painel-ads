import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { transaction, type Db } from './db.ts';
const dir = resolve(import.meta.dirname,'../migrations');
export async function migrate(db: Db) {
  await transaction(db,async tx => {
    await tx.exec('CREATE TABLE IF NOT EXISTS schema_migration (filename TEXT PRIMARY KEY)');
    for (const file of readdirSync(dir).filter(name => /^\d+_.*\.sql$/.test(name)).sort()) {
      if (await tx.prepare('SELECT 1 FROM schema_migration WHERE filename=?').get(file)) continue;
      await tx.exec(readFileSync(resolve(dir,file),'utf8'));
      await tx.prepare('INSERT INTO schema_migration VALUES (?)').run(file);
    }
  });
}
