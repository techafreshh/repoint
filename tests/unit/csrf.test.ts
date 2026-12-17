import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { csrfTokenFor, verifyCsrfToken } from '../../src/auth/csrf.js';

const secret = randomBytes(32).toString('hex');
const session = randomBytes(32).toString('base64url');

describe('csrfTokenFor', () => {
  it('is deterministic for the same secret and session', () => {
    expect(csrfTokenFor(secret, session)).toBe(csrfTokenFor(secret, session));
  });

  it('is a base64url string with no padding', () => {
    expect(csrfTokenFor(secret, session)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('differs per session and per secret', () => {
    const otherSession = randomBytes(32).toString('base64url');
    const otherSecret = randomBytes(32).toString('hex');
    const token = csrfTokenFor(secret, session);
    expect(csrfTokenFor(secret, otherSession)).not.toBe(token);
    expect(csrfTokenFor(otherSecret, session)).not.toBe(token);
  });
});

describe('verifyCsrfToken', () => {
  it('accepts the matching token', () => {
    expect(verifyCsrfToken(secret, session, csrfTokenFor(secret, session))).toBe(true);
  });

  it('rejects a token for another session', () => {
    const otherSession = randomBytes(32).toString('base64url');
    expect(verifyCsrfToken(secret, session, csrfTokenFor(secret, otherSession))).toBe(false);
  });

  it('rejects a token signed with another secret', () => {
    const otherSecret = randomBytes(32).toString('hex');
    expect(verifyCsrfToken(secret, session, csrfTokenFor(otherSecret, session))).toBe(false);
  });

  it('rejects missing, empty, truncated and extended tokens without throwing', () => {
    const token = csrfTokenFor(secret, session);
    expect(verifyCsrfToken(secret, session, undefined)).toBe(false);
    expect(verifyCsrfToken(secret, session, '')).toBe(false);
    expect(verifyCsrfToken(secret, session, token.slice(0, -1))).toBe(false);
    expect(verifyCsrfToken(secret, session, `${token}x`)).toBe(false);
    expect(verifyCsrfToken(secret, session, 'not a token')).toBe(false);
  });
});
