import { buildApp } from './app.js';
import { startSessionPruning } from './auth/session-pruning.js';
import { loadConfig, loadEnvFile } from './config.js';
import { openDb } from './db/client.js';
import { migrate } from './db/migrate.js';
import { startHealthRecheck } from './health/recheck.js';
import { startHitRetention } from './hits/retention.js';

async function main(): Promise<void> {
  loadEnvFile();
  const config = loadConfig(process.env);
  const db = openDb(config.databasePath);
  migrate(db);

  const app = await buildApp({ config, db });
  const recheck = startHealthRecheck(db, {
    onRun: (summary) => app.log.info(summary, 'target health re-check finished'),
    onError: (error) => app.log.error({ err: error }, 'target health re-check failed'),
  });
  // The exact JSON line is the operator-facing signal for retention, so it is
  // written bare to stdout: pino wraps records in level/time envelopes and is
  // disabled under NODE_ENV=test. Only the count is logged, never hit content.
  const retention = startHitRetention(db, {
    retentionDays: config.retentionDays,
    onRun: (summary) => console.log(JSON.stringify(summary)),
    onError: (error) => app.log.error({ err: error }, 'hit retention failed'),
  });
  // Same boot-before-listen contract as retention: the sweep is done once
  // /healthz answers. Only the count is logged, never a token or user identity.
  const sessionPruning = startSessionPruning(db, {
    onRun: (summary) => console.log(JSON.stringify({ sessionsDeleted: summary.deleted })),
    onError: (error) => app.log.error({ err: error }, 'session pruning failed'),
  });
  app.addHook('onClose', async () => {
    retention.stop();
    sessionPruning.stop();
    await recheck.stop();
  });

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
    await app.close();
    db.close();
    process.exitCode = 1;
  }
}

void main().catch((error: unknown) => {
  // Config and startup failures must be the visible log line and a non-zero
  // exit, not an unhandled rejection with a stack trace.
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
