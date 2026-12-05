import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { scryptSync, timingSafeEqual } from 'node:crypto';
import { resetAdminPassword } from './reset-admin-password.mjs';

test('updates the configured admin hash, revokes sessions, and preserves unrelated data', () => {
  const directory = mkdtempSync(join(tmpdir(), 'adel-password-reset-'));
  const databasePath = join(directory, 'portfolio.sqlite');
  const db = new DatabaseSync(databasePath);
  db.exec(`
    CREATE TABLE admin_users (id INTEGER PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT);
    CREATE TABLE admin_sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER);
    CREATE TABLE portfolio_content (value TEXT);
    INSERT INTO admin_users VALUES (1, 'admin', 'old-salt:old-hash');
    INSERT INTO admin_sessions VALUES ('session-digest', 1);
    INSERT INTO portfolio_content VALUES ('keep-this-content');
  `);
  db.close();
  try {
    const result = resetAdminPassword({
      databasePath,
      username: 'admin',
      password: 'new-test-password-24',
    });
    assert.deepEqual(result, { username: 'admin', revokedSessions: 1 });
    const check = new DatabaseSync(databasePath);
    const user = check
      .prepare('SELECT password_hash FROM admin_users WHERE username=?')
      .get('admin');
    const [salt, hash] = user.password_hash.split(':');
    const actual = scryptSync('new-test-password-24', salt, 64);
    assert.equal(timingSafeEqual(actual, Buffer.from(hash, 'hex')), true);
    assert.equal(check.prepare('SELECT COUNT(*) AS count FROM admin_sessions').get().count, 0);
    assert.equal(
      check.prepare('SELECT value FROM portfolio_content').get().value,
      'keep-this-content',
    );
    check.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('rejects short passwords before opening or changing the database', () => {
  assert.throws(
    () => resetAdminPassword({ databasePath: ':memory:', username: 'admin', password: 'short' }),
    /12 and 500 characters/,
  );
});
