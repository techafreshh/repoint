import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import { canRepoint, repointAllowance } from '../../src/links/limits.js';

let db: Db;
let freeUserId: number;
let proUserId: number;

beforeEach(() => {
  db = openDb(':memory:');
  migrate(db);
  freeUserId = (
    db.prepare("INSERT INTO users (github_id, login) VALUES ('free', 'free') RETURNING id").get() as {
      id: number;
    }
  ).id;
  proUserId = (
    db
      .prepare("INSERT INTO users (github_id, login, plan) VALUES ('pro', 'pro', 'pro') RETURNING id")
      .get() as { id: number }
  ).id;
});

afterEach(() => {
  db.close();
});

describe('canRepoint', () => {
  it('bounds the free plan at the repoint limit', () => {
    expect(canRepoint(db, { userId: freeUserId, repointCount: 2, repointLimit: 3 })).toBe(true);
    expect(canRepoint(db, { userId: freeUserId, repointCount: 3, repointLimit: 3 })).toBe(false);
    expect(canRepoint(db, { userId: freeUserId, repointCount: 4, repointLimit: 3 })).toBe(false);
  });

  it('does not limit a paid plan', () => {
    expect(canRepoint(db, { userId: proUserId, repointCount: 99, repointLimit: 3 })).toBe(true);
  });

  it('treats an unknown user as free', () => {
    expect(canRepoint(db, { userId: 999, repointCount: 0, repointLimit: 3 })).toBe(true);
    expect(canRepoint(db, { userId: 999, repointCount: 3, repointLimit: 3 })).toBe(false);
  });
});

describe('repointAllowance', () => {
  it('caps the free plan and clamps its remainder', () => {
    expect(repointAllowance('free', 1, 3)).toEqual({ allowed: true, remaining: 2 });
    expect(repointAllowance('free', 3, 3)).toEqual({ allowed: false, remaining: 0 });
    expect(repointAllowance('free', 4, 3)).toEqual({ allowed: false, remaining: 0 });
  });

  it('reports no remainder for an uncapped plan', () => {
    expect(repointAllowance('pro', 99, 3)).toEqual({ allowed: true, remaining: null });
    expect(repointAllowance('team', 99, 3)).toEqual({ allowed: true, remaining: null });
  });
});
