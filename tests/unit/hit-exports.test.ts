import { describe, expect, it } from 'vitest';
import {
  EXPORT_FIELDS,
  csvField,
  toCsv,
  toExportHit,
  toJson,
  type ExportHit,
} from '../../src/api/exports.js';
import type { RawHit } from '../../src/hits/raw.js';

function exportHit(overrides: Partial<ExportHit> = {}): ExportHit {
  return {
    ts: '2026-01-02T15:04:05.000Z',
    method: 'GET',
    path: '/acme',
    status: 302,
    ua: 'Mozilla/5.0',
    referer: null,
    device: 'desktop',
    bot: null,
    target_version: 2,
    visitor_hash: '0123456789abcdef',
    duplicate: false,
    ...overrides,
  };
}

describe('csvField', () => {
  it('leaves plain values unquoted', () => {
    expect(csvField('hello')).toBe('hello');
    expect(csvField(302)).toBe('302');
    expect(csvField(true)).toBe('true');
  });

  it('quotes commas, quotes, CR and LF and doubles embedded quotes', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('he said "hi"')).toBe('"he said ""hi"""');
    expect(csvField('line\r\nbreak')).toBe('"line\r\nbreak"');
  });

  it('renders null as an empty field', () => {
    expect(csvField(null)).toBe('');
  });
});

describe('toCsv', () => {
  it('writes the exact PRD header plus a trailing newline', () => {
    expect(toCsv([])).toBe(
      'ts,method,path,status,ua,referer,device,bot,target_version,visitor_hash,duplicate\n',
    );
  });

  it('writes one line per hit in header order', () => {
    const lines = toCsv([
      exportHit(),
      exportHit({ ts: '2026-01-02T15:04:35.000Z', ua: 'Slackbot, "preview"', bot: 'Slackbot', duplicate: true }),
    ]).split('\n');

    expect(lines).toHaveLength(4);
    expect(lines[0]?.split(',')[0]).toBe('ts');
    expect(lines[1]).toBe(
      '2026-01-02T15:04:05.000Z,GET,/acme,302,Mozilla/5.0,,desktop,,2,0123456789abcdef,false',
    );
    // The UA is the only field holding a comma and a quote, so it is quoted and doubled.
    expect(lines[2]).toContain('"Slackbot, ""preview"""');
    expect(lines[2]?.endsWith(',true')).toBe(true);
  });

  it('keeps a null status and null referer as empty fields', () => {
    const row = toCsv([exportHit({ status: null, referer: null })]).split('\n')[1] ?? '';
    expect(row.split(',')[3]).toBe('');
    expect(row.split(',')[5]).toBe('');
  });
});

describe('toJson', () => {
  it('keeps the 11 PRD keys in order with their types', () => {
    const parsed = JSON.parse(toJson([exportHit({ ua: null, duplicate: true })])) as Record<string, unknown>[];

    expect(parsed).toHaveLength(1);
    expect(Object.keys(parsed[0] ?? {})).toEqual([...EXPORT_FIELDS]);
    expect(parsed[0]).toMatchObject({
      status: 302,
      ua: null,
      target_version: 2,
      duplicate: true,
    });
    expect(typeof parsed[0]?.target_version).toBe('number');
    expect(typeof parsed[0]?.duplicate).toBe('boolean');
  });
});

describe('toExportHit', () => {
  it('maps the raw row onto the PRD field names', () => {
    const raw: RawHit = {
      id: 7,
      ts: '2026-01-02T15:04:05.000Z',
      method: 'HEAD',
      path: '/acme',
      status: 302,
      userAgent: 'Slackbot',
      referer: 'https://chat.example',
      deviceClass: 'bot',
      botName: 'Slackbot',
      targetVersion: 3,
      visitorHash: 'fedcba9876543210',
      isDuplicate: true,
    };

    expect(toExportHit(raw)).toEqual({
      ts: raw.ts,
      method: 'HEAD',
      path: '/acme',
      status: 302,
      ua: 'Slackbot',
      referer: 'https://chat.example',
      device: 'bot',
      bot: 'Slackbot',
      target_version: 3,
      visitor_hash: 'fedcba9876543210',
      duplicate: true,
    });
  });
});
