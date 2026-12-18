import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const analytics = readFileSync(new URL('../../docs/ANALYTICS.md', import.meta.url), 'utf8');

describe('docs/ANALYTICS.md', () => {
  it('states that cached chat previews are outside server control', () => {
    expect(analytics).toContain('preview');
    expect(analytics).toContain('outside server control');
    expect(analytics).toContain('new target');
  });
});
