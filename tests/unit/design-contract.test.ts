import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function read(path: string): string {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
}

const design = read('DESIGN.md');
const library = read('docs/UI_LIBRARY.md');
const css = read('src/dashboard/styles/app.css');
const spaCss = read('web/src/styles/app.css');

// The canonical light palette after the 2026-12-20 techa-ui re-baseline.
const TOKENS: Record<string, string> = {
  '--color-bg': '#FAFAFA',
  '--color-surface': '#FFFFFF',
  '--color-ink': '#171717',
  '--color-muted': '#525252',
  '--color-border': '#E5E5E5',
  '--color-accent': '#6366F1',
  '--color-accent-ink': '#FFFFFF',
  '--color-success': '#15803D',
  '--color-warning': '#B45309',
  '--color-danger': '#B91C1C',
  '--color-chart-human': '#2563EB',
  '--color-chart-bot': '#94A3B8',
  '--color-chart-duplicate': '#F59E0B',
};

function declaration(name: string, value: string): RegExp {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`${escapedName}\\s*:\\s*${value}`, 'i');
}

describe('DESIGN.md', () => {
  it.each(Object.entries(TOKENS))('records %s as %s', (name, value) => {
    expect(design).toMatch(declaration(name, value));
  });

  it('records the exact UI and long-form font stacks', () => {
    expect(design).toContain('Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif');
    expect(design).toContain('ui-serif, Georgia, Cambria, "Times New Roman", serif');
  });

  it('records the base size and the 14/16/20/24/32 scale', () => {
    expect(design).toContain('16px');
    for (const size of ['14', '16', '20', '24', '32']) {
      expect(design).toMatch(new RegExp(`\\b${size}px\\b`));
    }
  });

  it('records the spacing, container, radius, responsive and motion rules', () => {
    expect(design).toContain('4px');
    expect(design).toContain('1120px');
    expect(design).toContain('8px');
    expect(design).toContain('12px');
    expect(design).toContain('360px');
    expect(design).toContain('150ms');
    expect(design).toContain('ease-out');
    expect(design).toContain('prefers-reduced-motion');
  });

  it("keeps a Do / Don't section", () => {
    expect(design).toMatch(/## .*Do \/ Don't/);
  });

  it('records the dashboard state composition instead of claiming all four at once', () => {
    const prose = design.replace(/\s+/g, ' ');
    expect(prose).toContain('At rest the dashboard with no links shows Empty and the create CTA together');
    expect(prose).toContain('Loading appears only while a create is pending');
    expect(prose).not.toContain('shows all four');
  });
});

describe('docs/UI_LIBRARY.md', () => {
  it('records the exact installed library versions', () => {
    expect(library).toContain('Tailwind CSS 4.3.5');
    expect(library).toContain('Preline 5.1.0');
  });

  it('records techa-ui as the vendored suite with its license holder', () => {
    expect(library).toContain('techa-ui');
    expect(library).toContain('operator');
    expect(library).toContain('Authentication1');
    expect(library).toContain('web/src/components/techa');
    expect(library).toContain('@custom-variant dark');
  });

  it('lists the installed components', () => {
    for (const component of ['navbar', 'dropdown', 'card', 'button', 'alert', 'badge', 'form controls', 'modal', 'skeleton']) {
      expect(library.toLowerCase()).toContain(component);
    }
  });

  it('names only first-party scripts that exist', () => {
    const scripts = new Set(
      [...library.matchAll(/`([\w./-]+\.js)`/g)].map((match) => match[1]).filter((script): script is string => script !== undefined),
    );
    expect(scripts).toContain('public/js/theme.js');
    // A bare script name refers to a file under public/js.
    const path = (script: string): string => (script.includes('/') ? script : `public/js/${script}`);
    const missing = [...scripts].filter((script) => !existsSync(new URL(`../../${path(script)}`, import.meta.url)));
    expect(missing).toEqual([]);
  });
});

describe('src/dashboard/styles/app.css', () => {
  it.each(Object.entries(TOKENS))('defines %s as %s', (name, value) => {
    expect(css).toMatch(declaration(name, value));
  });

  it('defines the UI and long-form font stacks', () => {
    expect(css).toContain('Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif');
    expect(css).toContain('ui-serif, Georgia, Cambria, "Times New Roman", serif');
  });
});

describe('web/src/styles/app.css', () => {
  it('declares the suite dark-mode variant on the theme attribute', () => {
    expect(spaCss).toContain('@custom-variant dark');
    expect(spaCss).toContain('[data-theme="dark"]');
  });

  it('defines the techa-ui extension tokens', () => {
    for (const token of ['--rb-accent', '--rb-accent-fg', '--rb-r-xs', '--rb-r-sm', '--rb-r-lg']) {
      expect(spaCss).toContain(token);
    }
  });
});
