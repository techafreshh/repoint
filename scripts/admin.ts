import { parseArgs } from 'node:util';
import { loadConfig, loadEnvFile } from '../src/config.js';
import { openDb, type Db } from '../src/db/client.js';
import { migrate } from '../src/db/migrate.js';
import {
  listLinksForAdmin,
  resetLinkLimit,
  resetRepoints,
  type AdminLinkRow,
  type LoginCandidate,
} from '../src/links/admin.js';

const USAGE = `Usage: npm run admin -- <command> [options]

Commands:
  list-links [--user <github_login>]   One JSON object per link (all links, including deleted)
  reset-repoints <slug>               Set a link's repoint count to 0 and record an audit event
  reset-limit <github_login>          Grant unlimited active links and record an audit event
`;

type ParsedCommand =
  | { command: 'list-links'; userLogin?: string }
  | { command: 'reset-repoints' | 'reset-limit'; argument: string };

class UsageError extends Error {}

function parseCommand(argv: string[]): ParsedCommand {
  let positionals: string[];
  let values: { user?: string };
  try {
    ({ positionals, values } = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: { user: { type: 'string' } },
    }));
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }

  const [command, argument, ...rest] = positionals;
  if (command === undefined) throw new UsageError('missing command');

  if (command === 'list-links') {
    if (argument !== undefined) throw new UsageError(`list-links takes no arguments (got "${argument}")`);
    const userLogin = values.user;
    if (userLogin !== undefined && userLogin.trim() === '') {
      throw new UsageError('--user must not be empty');
    }
    return userLogin === undefined ? { command } : { command, userLogin };
  }

  if (command === 'reset-repoints' || command === 'reset-limit') {
    if (values.user !== undefined) throw new UsageError(`${command} does not accept --user`);
    if (argument === undefined) {
      throw new UsageError(
        `${command} requires ${command === 'reset-repoints' ? 'a slug' : 'a GitHub login'}`,
      );
    }
    if (rest.length > 0) throw new UsageError(`${command} takes exactly one argument`);
    return { command, argument };
  }

  throw new UsageError(`unknown command: ${command}`);
}

/** The wire shape is snake_case; the service keeps camelCase domain fields. */
function linkJson(link: AdminLinkRow): Record<string, unknown> {
  return {
    slug: link.slug,
    owner: link.owner,
    target_url: link.targetUrl,
    repoint_count: link.repointCount,
    deleted_at: link.deletedAt,
    expires_at: link.expiresAt,
  };
}

function ambiguousLoginMessage(login: string, candidates: LoginCandidate[]): string {
  const accounts = candidates.map((c) => `id ${c.id} (${c.login})`).join(', ');
  return `ambiguous login "${login}": matches ${candidates.length} accounts (${accounts})`;
}

function runCommand(db: Db, parsed: ParsedCommand): number {
  if (parsed.command === 'list-links') {
    const outcome = listLinksForAdmin(
      db,
      parsed.userLogin === undefined ? {} : { userLogin: parsed.userLogin },
    );
    if (outcome.status === 'unknown_login') {
      console.error(`unknown login: ${parsed.userLogin}`);
      return 1;
    }
    if (outcome.status === 'ambiguous_login') {
      console.error(ambiguousLoginMessage(outcome.login, outcome.candidates));
      return 1;
    }
    for (const link of outcome.links) console.log(JSON.stringify(linkJson(link)));
    return 0;
  }

  if (parsed.command === 'reset-repoints') {
    const outcome = resetRepoints(db, parsed.argument);
    if (outcome.status === 'unknown_slug') {
      console.error(`unknown slug: ${parsed.argument}`);
      return 1;
    }
    console.log(
      JSON.stringify({
        slug: outcome.slug,
        previous_repoint_count: outcome.previousRepointCount,
        repoint_count: 0,
      }),
    );
    return 0;
  }

  const outcome = resetLinkLimit(db, parsed.argument);
  if (outcome.status === 'unknown_login') {
    console.error(`unknown login: ${parsed.argument}`);
    return 1;
  }
  if (outcome.status === 'ambiguous_login') {
    console.error(`${ambiguousLoginMessage(outcome.login, outcome.candidates)}; nothing was changed`);
    return 1;
  }
  console.log(
    JSON.stringify({
      login: outcome.login,
      previous_override: outcome.previousOverride,
      link_limit_override: outcome.newOverride,
      active_links: outcome.activeLinks,
    }),
  );
  return 0;
}

/** Same env and database path as the app, so the CLI never invents a second config. */
function main(argv: string[]): number {
  let parsed: ParsedCommand;
  try {
    parsed = parseCommand(argv);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(`error: ${error.message}\n`);
    console.error(USAGE);
    return 1;
  }

  loadEnvFile();
  const config = loadConfig(process.env);
  const db = openDb(config.databasePath);
  try {
    // The CLI reads columns this repo adds by migration; booting like the app
    // means it works against a database the app has not started on yet.
    migrate(db);
    return runCommand(db, parsed);
  } finally {
    db.close();
  }
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
