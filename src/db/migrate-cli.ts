import { loadConfig, loadEnvFile } from '../config.js';
import { openDb } from './client.js';
import { migrate } from './migrate.js';

loadEnvFile();
const config = loadConfig(process.env);
const db = openDb(config.databasePath);

try {
  const applied = migrate(db);
  console.log(applied.length > 0 ? `applied: ${applied.join(', ')}` : 'database is up to date');
} finally {
  db.close();
}
