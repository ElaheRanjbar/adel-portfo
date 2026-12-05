const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { PublishService } = require('../dist/backend/src/publish.service.js');

function fixture(code = 0, output = 'Validated public files\ngit push origin main\n') {
  const service = Object.create(PublishService.prototype);
  const directory = mkdtempSync(join(tmpdir(), 'adel-publish-test-'));
  service.root = process.cwd();
  service.statePath = join(directory, 'job.json');
  service.job = {
    id: 'test-job',
    status: 'queued',
    stage: 'export',
    startedAt: new Date().toISOString(),
    message: 'queued',
    logs: [],
  };
  service.active = true;
  service.child = null;
  service.runCheck = (_command, args) => (args[0] === '--version' ? 'v24.18.0' : 'available');
  service.launchProcess = () => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    process.nextTick(() => {
      child.stdout.end(output);
      child.stderr.end();
      child.emit('close', code, null);
    });
    return child;
  };
  return { service, directory };
}

test('publish job records a successful run and preserves last successful time', async () => {
  const { service, directory } = fixture();
  try {
    await service.run(service.job);
    assert.equal(service.status().status, 'succeeded');
    assert.equal(service.status().stage, 'complete');
    assert.ok(service.status().lastSuccessfulAt);
    assert.match(service.logs('test-job').lines.join('\n'), /Validated public files/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('publish failure reports GitHub CLI authentication without exposing credential text', async () => {
  const { service, directory } = fixture(
    2,
    'gh auth status: not logged in\ngithub_pat_1234567890123456789012345\nBearer extremely-secret-value\n',
  );
  try {
    await service.run(service.job);
    assert.equal(service.status().status, 'failed');
    assert.match(service.status().message, /GitHub authentication failed/);
    assert.doesNotMatch(service.logs('test-job').lines.join('\n'), /github_pat_/);
    assert.doesNotMatch(service.logs('test-job').lines.join('\n'), /extremely-secret-value/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('rejects a second active publish and returns logs only for the matching job', () => {
  const { service, directory } = fixture();
  try {
    assert.throws(() => service.start(), /already running/);
    assert.equal(service.logs('other-job'), null);
    assert.equal(service.logs('test-job').jobId, 'test-job');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('backend restart marks an interrupted job failed instead of successful', () => {
  const { service, directory } = fixture();
  try {
    service.job.status = 'running';
    service.persist();
    service.job = null;
    service.onModuleInit();
    assert.equal(service.status().status, 'failed');
    assert.match(service.status().message, /restarted/);
    assert.equal(service.status().lastSuccessfulAt, undefined);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
