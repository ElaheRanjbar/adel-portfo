import { randomBytes, scryptSync } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { DatabaseSync } from 'node:sqlite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BACKEND = resolve(ROOT, 'backend');

export function resetAdminPassword({ databasePath, username, password }) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 500)
    throw new Error('ADMIN_PASSWORD must be between 12 and 500 characters.');
  if (typeof username !== 'string' || !username.trim() || username.length > 100)
    throw new Error('ADMIN_USERNAME must be a non-empty username of at most 100 characters.');
  if (!databasePath || databasePath === ':memory:')
    throw new Error('A file-backed local SQLite database is required.');

  const filename = isAbsolute(databasePath) ? databasePath : resolve(BACKEND, databasePath);
  const db = new DatabaseSync(filename);
  try {
    db.exec('BEGIN IMMEDIATE');
    const user = db.prepare('SELECT id FROM admin_users WHERE username=?').get(username);
    if (!user)
      throw new Error(`Admin user "${username}" was not found in the configured database.`);

    const salt = randomBytes(16).toString('hex');
    const passwordHash = `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
    const revoked = db.prepare('DELETE FROM admin_sessions WHERE user_id=?').run(user.id);
    db.prepare('UPDATE admin_users SET password_hash=? WHERE id=?').run(passwordHash, user.id);
    db.exec('COMMIT');
    return { username, revokedSessions: Number(revoked.changes) };
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw error;
  } finally {
    db.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const envPath = resolve(BACKEND, '.env');
    if (!existsSync(envPath)) throw new Error('backend/.env was not found.');
    const config = parseEnv(readFileSync(envPath, 'utf8'));
    const result = resetAdminPassword({
      databasePath: config.DATABASE_PATH || './data/portfolio.sqlite',
      username: config.ADMIN_USERNAME || 'admin',
      password: config.ADMIN_PASSWORD,
    });
    console.log(
      `Updated password for admin "${result.username}" and revoked ${result.revokedSessions} session(s).`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Admin password reset failed.');
    process.exitCode = 1;
  }
}
