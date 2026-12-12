import { openCommandDb } from '../src/local-db.ts';
import { migrate } from '../src/migrate.ts';
import { seed } from '../src/seed.ts';
const {db,close} = openCommandDb();
try {
  await migrate(db);
  await seed(db,true);
  for (const table of ['expert','conta','criativo','leva','anuncio','vendas_utmify']) {
    const result = await db.prepare('SELECT count(*) AS total FROM '+table).get();
    console.log(table,result?.total);
  }
} finally { await close(); }
