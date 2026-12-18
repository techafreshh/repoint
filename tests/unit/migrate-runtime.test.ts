import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

function read(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
const dockerfile = read('Dockerfile');
const tsconfigBuild = JSON.parse(read('tsconfig.build.json')) as { include: string[] };

// The runtime image installs production dependencies only, so `npm run migrate`
// must have a path that does not depend on tsx or src/ being present.
describe('migrate in the runtime image', () => {
  it('runs the source CLI when tsx is installed and the compiled CLI otherwise', () => {
    const script = scripts.migrate ?? '';
    expect(script).toContain('tsx src/db/migrate-cli.ts');
    expect(script).toContain('node dist/db/migrate-cli.js');
    expect(script.indexOf('tsx src/db/migrate-cli.ts')).toBeLessThan(
      script.indexOf('node dist/db/migrate-cli.js'),
    );
  });

  it('ships the compiled CLI and its migrations into dist', () => {
    expect(tsconfigBuild.include).toContain('src');
    expect(scripts['copy:migrations']).toContain('src/db/migrations/*.sql');
    expect(scripts['copy:migrations']).toContain('dist/db/migrations');
  });

  it('installs production dependencies only in the runtime stage', () => {
    expect(dockerfile).toContain('npm ci --omit=dev');
    expect(dockerfile).toContain('COPY --from=build /app/dist ./dist');
  });
});
