import { PGlite } from '@electric-sql/pglite';
import { Db, hostedDb } from './db.ts';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openLocalDb(path = 'dados/postgres') {
  if (path !== 'memory://') mkdirSync(dirname(path),{ recursive:true });
  const pg = new PGlite(path);
  return { db:new Db(pg), close:() => pg.close() };
}
export function openCommandDb() {
  if (!process.env.DATABASE_URL) return openLocalDb();
  const db = hostedDb();
  return { db, close:() => db.pool!.end() };
}
