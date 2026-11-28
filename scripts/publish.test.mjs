import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { validateStaticOutput } from './publish.mjs';

let directory;
function fixture(data = { hero: {}, caseStudiesList: [{ id: 'case-1' }] }) {
  directory = mkdtempSync(join(tmpdir(), 'adel-static-output-'));
  mkdirSync(join(directory, 'generated/media'), { recursive: true });
  writeFileSync(join(directory, 'index.html'), '<app-root></app-root>');
  writeFileSync(join(directory, '_redirects'), '/* /index.html 200\n');
  writeFileSync(join(directory, 'main.js'), 'console.log("static");');
  writeFileSync(join(directory, 'generated/media/one.png'), 'media');
  writeFileSync(join(directory, 'generated/portfolio.json'), JSON.stringify({ version: 1, data }));
  return directory;
}

afterEach(() => {
  if (directory) rmSync(directory, { recursive: true, force: true });
  directory = undefined;
});

test('accepts a static public-site build with its exported media', () => {
  const output = fixture({
    hero: { profileImage: '/generated/media/one.png' },
    caseStudiesList: [{ id: 'case-1' }],
  });
  assert.deepEqual(validateStaticOutput(output), { fileCount: 5, mediaCount: 1, projectCount: 1 });
});

test('rejects private fields and backend media URLs', () => {
  assert.throws(
    () => validateStaticOutput(fixture({ hero: {}, caseStudiesList: [], adminUsers: [] })),
    /private field/,
  );
  const output = fixture({ hero: {}, caseStudiesList: [], logo: '/api/media/secret/file' });
  assert.throws(() => validateStaticOutput(output), /backend media URL/);
});

test('rejects API bundles and private files before touching a destination clone', () => {
  const output = fixture();
  writeFileSync(join(output, 'main.js'), 'fetch("/api/portfolio");');
  assert.throws(() => validateStaticOutput(output), /backend API endpoint/);
  writeFileSync(join(output, 'main.js'), 'console.log("static");');
  writeFileSync(join(output, '.env'), 'SECRET=value');
  assert.throws(() => validateStaticOutput(output), /private or non-deployable file/);
});
