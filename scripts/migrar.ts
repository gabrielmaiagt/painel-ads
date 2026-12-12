import { openCommandDb } from '../src/local-db.ts';
import { migrate } from '../src/migrate.ts';
const {db,close} = openCommandDb();
try { await migrate(db); console.log('Migrações aplicadas.'); }
finally { await close(); }
