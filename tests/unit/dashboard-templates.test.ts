import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const LINKS_DIR = join(ROOT, 'src', 'dashboard', 'links');
const ANALYTICS_DIR = join(ROOT, 'src', 'dashboard', 'analytics');
const HITS_DIR = join(ROOT, 'src', 'dashboard', 'hits');
const SESSIONS_DIR = join(ROOT, 'src', 'dashboard', 'sessions');

const LINKS_TEMPLATES = ['page.ejs', 'create-form.ejs', 'list.ejs', 'detail.ejs', 'repoint-form.ejs', 'history-table.ejs', 'delete-dialog.ejs', 'qr-actions.ejs'];
const ANALYTICS_TEMPLATES = ['view.ejs', 'filters.ejs', 'summary.ejs', 'chart-card.ejs'];
const HITS_TEMPLATES = ['table.ejs', 'filters.ejs'];
const SESSIONS_TEMPLATES = ['page.ejs'];

describe('dashboard link templates', () => {
  it.each(LINKS_TEMPLATES)('ships %s', (file) => {
    expect(existsSync(join(LINKS_DIR, file))).toBe(true);
  });

  it('copy:shell mirrors them into dist so the production image can render them', () => {
    const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(scripts['copy:shell']).toContain('src/dashboard/links/*.ejs');
    expect(scripts['copy:shell']).toContain('dist/dashboard/links');
  });

  it('keeps SQL and session logic out of the page body', () => {
    for (const file of LINKS_TEMPLATES) {
      const source = readFileSync(join(LINKS_DIR, file), 'utf8');
      expect(source, file).not.toMatch(/\bSELECT\b|\bINSERT\b|\bUPDATE\b|\bDELETE\b/);
      expect(source, file).not.toContain('resolveSession');
    }
  });
});

describe('dashboard analytics templates', () => {
  it.each(ANALYTICS_TEMPLATES)('ships %s', (file) => {
    expect(existsSync(join(ANALYTICS_DIR, file))).toBe(true);
  });

  it('copy:shell mirrors them into dist so the production image can render them', () => {
    const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(scripts['copy:shell']).toContain('src/dashboard/analytics/*.ejs');
    expect(scripts['copy:shell']).toContain('dist/dashboard/analytics');
  });

  it('keeps chart SQL out of the templates', () => {
    for (const file of ANALYTICS_TEMPLATES) {
      const source = readFileSync(join(ANALYTICS_DIR, file), 'utf8');
      expect(source, file).not.toMatch(/\bSELECT\b|\bINSERT\b|\bUPDATE\b|\bDELETE\b/);
      expect(source, file).not.toContain('resolveSession');
    }
  });

  it('has no empty-legend fallback: every kind draws at least one series', () => {
    const source = readFileSync(join(ANALYTICS_DIR, 'chart-card.ejs'), 'utf8');
    expect(source).not.toContain('No series visible');
  });
});

describe('dashboard session templates', () => {
  it.each(SESSIONS_TEMPLATES)('ships %s', (file) => {
    expect(existsSync(join(SESSIONS_DIR, file))).toBe(true);
  });

  it('copy:shell mirrors them into dist so the production image can render them', () => {
    const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(scripts['copy:shell']).toContain('src/dashboard/sessions/*.ejs');
    expect(scripts['copy:shell']).toContain('dist/dashboard/sessions');
  });

  it('keeps SQL and session logic out of the page body', () => {
    for (const file of SESSIONS_TEMPLATES) {
      const source = readFileSync(join(SESSIONS_DIR, file), 'utf8');
      expect(source, file).not.toMatch(/\bSELECT\b|\bINSERT\b|\bUPDATE\b|\bDELETE\b/);
      expect(source, file).not.toContain('resolveSession');
    }
  });
});

describe('dashboard raw-hit templates', () => {
  it.each(HITS_TEMPLATES)('ships %s', (file) => {
    expect(existsSync(join(HITS_DIR, file))).toBe(true);
  });

  it('copy:shell mirrors them into dist so the production image can render them', () => {
    const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(scripts['copy:shell']).toContain('src/dashboard/hits/*.ejs');
    expect(scripts['copy:shell']).toContain('dist/dashboard/hits');
  });

  it('keeps hit SQL out of the templates', () => {
    for (const file of HITS_TEMPLATES) {
      const source = readFileSync(join(HITS_DIR, file), 'utf8');
      expect(source, file).not.toMatch(/\bSELECT\b|\bINSERT\b|\bUPDATE\b|\bDELETE\b/);
      expect(source, file).not.toContain('resolveSession');
    }
  });
});
