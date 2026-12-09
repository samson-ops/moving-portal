import { closeDb, migrate } from '../src/db.js';
await migrate();
console.log('Database is up to date.');
await closeDb();
