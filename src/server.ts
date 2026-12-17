import { buildApp } from './app.js';
import { loadConfig, loadEnvFile } from './config.js';
import { openDb } from './db/client.js';
import { migrate } from './db/migrate.js';

async function main(): Promise<void> {
  loadEnvFile();
  const config = loadConfig(process.env);
  const db = openDb(config.databasePath);
  migrate(db);

  const app = await buildApp({ config, db });

  process.once('SIGINT', () => {
    void app.close().then(() => {
      db.close();
      process.exit(0);
    });
  });
  process.once('SIGTERM', () => {
    void app.close().then(() => {
      db.close();
      process.exit(0);
    });
  });

  try {
    await app.listen({ port: config.port, host: '0.0.0.0' });
  } catch (error) {
    app.log.error(error);
    db.close();
    process.exitCode = 1;
  }
}

void main();
