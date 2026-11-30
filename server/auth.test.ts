import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  issueSessionToken,
  revokeSessionToken,
  validateCredentialsFormat,
  verifyPassword,
  verifySessionToken,
} from './auth.ts';
import { getDailyChallengesForDate } from '../src/shared/catalog.ts';

test('scrypt password hashing verifies matching password and rejects wrong password', () => {
  const hash = hashPassword('apex2026');
  assert.equal(verifyPassword('apex2026', hash), true);
  assert.equal(verifyPassword('wrongpass', hash), false);
});

test('session tokens validate in memory and revoke cleanly on logout', () => {
  const tok = issueSessionToken('user-1', 'driver');
  const session = verifySessionToken(tok);
  assert.ok(session);
  assert.equal(session.userId, 'user-1');

  revokeSessionToken(tok);
  assert.equal(verifySessionToken(tok), null);
});

test('credential validation rejects short or invalid usernames', () => {
  assert.ok(validateCredentialsFormat('ab', '1234'));
  assert.ok(validateCredentialsFormat('bad user!', '1234'));
  assert.ok(validateCredentialsFormat('good_user', '12'));
  assert.equal(validateCredentialsFormat('good_user', '1234'), null);
});

test('daily challenges return 3 unique deterministic challenges for any UTC date', () => {
  const list1 = getDailyChallengesForDate('2026-11-30');
  const list2 = getDailyChallengesForDate('2026-11-30');
  assert.equal(list1.length, 3);
  assert.deepEqual(list1, list2);
  const ids = new Set(list1.map((c) => c.id));
  assert.equal(ids.size, 3);
});
