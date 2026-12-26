import { describe, expect, it } from 'vitest';
import { hitBotLabel } from '../../src/hits/metrics.js';

describe('hitBotLabel', () => {
  it('prefers the named bot rule over the device class', () => {
    expect(hitBotLabel('bot', 'Slackbot')).toBe('Slackbot');
    expect(hitBotLabel('desktop', 'generic')).toBe('generic');
  });

  it('labels a device-classified bot that matched no named rule', () => {
    expect(hitBotLabel('bot', null)).toBe('unlabeled');
  });

  it('is null for a non-bot row, including a legacy NULL device class', () => {
    expect(hitBotLabel('desktop', null)).toBeNull();
    expect(hitBotLabel(null, null)).toBeNull();
  });
});
