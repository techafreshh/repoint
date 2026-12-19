import { mkdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { cpus, totalmem } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { loadConfig, loadEnvFile } from '../src/config.js';
import { openReadOnlyDb } from '../src/db/client.js';
import { exitCodeFor, P95_BUDGET_MS, summarize } from './loadtest/metrics.js';

const USAGE = `Usage: npm run loadtest -- [options]

Options:
  --rps <n>            Requests per second (default: 100)
  --duration <seconds> How long to generate load (default: 60)
  --slug <slug>        Link to hit; defaults to the first valid link in the database
  --base-url <url>     Stack origin; defaults to BASE_URL (or http://localhost:PORT)
  --evidence-dir <dir> Where to write latency-<timestamp>.json (default: docs/evidence)

Run the app and this script with LOADTEST_SKIP_HITS=1 to keep analytics writes
out of the measurement. The flag is rejected when NODE_ENV=production.
`;

const REQUEST_TIMEOUT_MS = 5000;
const DEFAULT_EVIDENCE_DIR = fileURLToPath(new URL('../docs/evidence', import.meta.url));

const argsSchema = z.object({
  rps: z.coerce.number().positive().max(10_000).default(100),
  duration: z.coerce.number().positive().max(3600).default(60),
  slug: z.string().min(1).optional(),
  baseUrl: z.string().min(1).optional(),
  evidenceDir: z.string().min(1).optional(),
});

type Options = z.infer<typeof argsSchema>;

interface AttemptResult {
  ms: number;
  ok: boolean;
}

interface LoadResult {
  latencies: number[];
  errors: number;
  elapsedSeconds: number;
}

function parseOptions(argv: string[]): Options {
  const { values } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: false,
    options: {
      rps: { type: 'string' },
      duration: { type: 'string' },
      slug: { type: 'string' },
      'base-url': { type: 'string' },
      'evidence-dir': { type: 'string' },
    },
  });
  const parsed = argsSchema.safeParse({
    rps: values.rps,
    duration: values.duration,
    slug: values.slug,
    baseUrl: values['base-url'],
    evidenceDir: values['evidence-dir'],
  });
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
    );
  }
  return parsed.data;
}

/** The redirect probe needs an existing, unexpired link with a live target. */
function findValidSlug(databasePath: string): string {
  const db = openReadOnlyDb(databasePath);
  try {
    const row = db
      .prepare(
        `SELECT l.slug AS slug
         FROM links l JOIN link_targets t ON t.id = l.active_target_id
         WHERE l.deleted_at IS NULL AND (l.expires_at IS NULL OR l.expires_at > ?)
         ORDER BY l.id LIMIT 1`,
      )
      .get(new Date().toISOString()) as { slug: string } | undefined;
    if (row === undefined) {
      throw new Error(`no valid link in ${databasePath}; create one or pass --slug`);
    }
    return row.slug;
  } finally {
    db.close();
  }
}

/** One timed GET: the clock starts just before the request is sent and stops at the response end. */
function attempt(url: URL, agent: http.Agent, timeoutMs: number): Promise<AttemptResult> {
  return new Promise((resolve) => {
    const started = performance.now();
    let settled = false;
    const finish = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      resolve({ ms: performance.now() - started, ok });
    };
    const send = url.protocol === 'https:' ? https.request : http.request;
    const request = send(
      url,
      { method: 'GET', agent, headers: { 'user-agent': 'repoint-loadtest/1.0' } },
      (response) => {
        response.resume();
        response.on('end', () => finish(response.statusCode === 302));
        response.on('error', () => finish(false));
      },
    );
    request.setTimeout(timeoutMs, () => request.destroy(new Error('request timed out')));
    request.on('error', () => finish(false));
    request.end();
  });
}

/** Open-loop schedule: launch on an absolute cadence so slow responses cannot lower the rate. */
async function runLoad(options: { url: URL; rps: number; duration: number }): Promise<LoadResult> {
  const { url, rps, duration } = options;
  const total = Math.max(1, Math.round(rps * duration));
  const intervalMs = 1000 / rps;
  const maxSockets = Math.max(16, Math.ceil(rps));
  const agent =
    url.protocol === 'https:'
      ? new https.Agent({ keepAlive: true, maxSockets })
      : new http.Agent({ keepAlive: true, maxSockets });
  const pending: Array<Promise<AttemptResult>> = [];
  const started = performance.now();
  try {
    for (let index = 0; index < total; index += 1) {
      const wait = started + index * intervalMs - performance.now();
      if (wait > 0) await new Promise<void>((resolve) => setTimeout(resolve, wait));
      pending.push(attempt(url, agent, REQUEST_TIMEOUT_MS));
    }
    const results = await Promise.all(pending);
    return {
      latencies: results.map((result) => result.ms),
      errors: results.filter((result) => !result.ok).length,
      elapsedSeconds: Math.round(((performance.now() - started) / 1000) * 100) / 100,
    };
  } finally {
    agent.destroy();
  }
}

/** Recorded so an evidence file says where the number came from, not just what it was. */
function environmentInfo(): Record<string, unknown> {
  const cpuList = cpus();
  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpuModel: cpuList[0]?.model ?? 'unknown',
    cpuCount: cpuList.length,
    totalMemoryBytes: totalmem(),
  };
}

async function main(argv: string[]): Promise<number> {
  let options: Options;
  try {
    options = parseOptions(argv);
  } catch (error) {
    console.error(`error: ${error instanceof Error ? error.message : String(error)}\n`);
    console.error(USAGE);
    return 1;
  }

  loadEnvFile();
  const config = loadConfig(process.env);
  const baseUrl = (options.baseUrl ?? config.baseUrl).replace(/\/+$/, '');
  const slug = options.slug ?? findValidSlug(config.databasePath);
  const url = new URL(`/${encodeURIComponent(slug)}`, baseUrl);

  if (!config.loadtestSkipHits) {
    console.error('warning: LOADTEST_SKIP_HITS is not set; analytics writes are included');
  }
  console.error(`load: GET ${url.toString()} at ${options.rps} rps for ${options.duration}s`);

  const result = await runLoad({ url, rps: options.rps, duration: options.duration });
  const summary = summarize(result.latencies, result.errors);
  const timestamp = new Date().toISOString();
  const evidence = {
    timestamp,
    rps: options.rps,
    durationSeconds: options.duration,
    elapsedSeconds: result.elapsedSeconds,
    baseUrl,
    slug,
    skipHits: config.loadtestSkipHits,
    ...summary,
    environment: environmentInfo(),
  };

  const evidenceDir = options.evidenceDir ?? DEFAULT_EVIDENCE_DIR;
  mkdirSync(evidenceDir, { recursive: true });
  const evidencePath = join(evidenceDir, `latency-${timestamp.replace(/[:.]/g, '-')}.json`);
  // Compact on purpose: the evidence file carries the same one-line JSON as
  // stdout, so `"rps":100` is literally inspectable.
  writeFileSync(evidencePath, `${JSON.stringify(evidence)}\n`);

  // stdout is the machine contract; everything an operator reads goes to stderr.
  console.log(JSON.stringify(evidence));
  console.error(`evidence: ${evidencePath}`);
  const code = exitCodeFor(summary);
  console.error(
    `p50 ${summary.p50} ms, p95 ${summary.p95} ms, ${summary.errors} errors (budget ${P95_BUDGET_MS} ms) -> exit ${code}`,
  );
  return code;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  },
);
