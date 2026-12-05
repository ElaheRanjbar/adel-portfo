import { ConflictException, Injectable, OnModuleInit } from '@nestjs/common';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

export const PUBLISH_STAGES = ['export', 'build', 'validate', 'push', 'complete'] as const;
export type PublishStage = (typeof PUBLISH_STAGES)[number];
export type PublishStatus = 'queued' | 'running' | 'succeeded' | 'failed';
export interface PublishJob {
  id: string;
  status: PublishStatus;
  stage: PublishStage;
  startedAt: string;
  finishedAt?: string;
  lastSuccessfulAt?: string;
  message: string;
  logs: string[];
}
export type PublicPublishJob = Omit<PublishJob, 'logs'>;

const maxLogLines = 250;
const redact = (value: string) =>
  value
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, '[REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/(authorization|token|password|secret)(\s*[:=]\s*)[^\s,;]+/gi, '$1$2[REDACTED]')
    .replace(/https:\/\/[^/@\s]+:[^/@\s]+@github\.com/gi, 'https://[REDACTED]@github.com')
    .replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '')
    .slice(0, 2000);

function findRoot(from: string): string {
  let current = resolve(from);
  while (true) {
    if (existsSync(resolve(current, 'scripts/publish.mjs'))) return current;
    const parent = dirname(current);
    if (parent === current) throw new Error('Could not locate the project publish script.');
    current = parent;
  }
}

@Injectable()
export class PublishService implements OnModuleInit {
  private readonly root = findRoot(__dirname);
  private readonly statePath = resolve(this.root, 'backend/data/publish-job.json');
  private job: PublishJob | null = null;
  private child: ChildProcess | null = null;
  private active = false;

  onModuleInit(): void {
    mkdirSync(dirname(this.statePath), { recursive: true });
    try {
      const saved = JSON.parse(readFileSync(this.statePath, 'utf8')) as PublishJob;
      if (saved?.id && ['queued', 'running'].includes(saved.status)) {
        this.job = {
          ...saved,
          status: 'failed',
          finishedAt: new Date().toISOString(),
          message:
            'Backend restarted while publishing; result is unknown. Start a new publish to retry.',
          logs: [...(saved.logs || []), 'Publish interrupted by backend restart.'].slice(
            -maxLogLines,
          ),
        };
        this.persist();
      } else if (saved?.id) this.job = saved;
    } catch {
      this.job = null;
    }
  }

  start(): PublicPublishJob {
    if (this.active) throw new ConflictException('A publish job is already running.');
    const job: PublishJob = {
      id: randomUUID(),
      status: 'queued',
      stage: 'export',
      startedAt: new Date().toISOString(),
      message: 'Publish queued.',
      logs: [],
      ...(this.job?.lastSuccessfulAt ? { lastSuccessfulAt: this.job.lastSuccessfulAt } : {}),
    };
    this.job = job;
    this.active = true;
    this.persist();
    setImmediate(() => void this.run(job));
    return this.snapshot(job);
  }

  status(): PublicPublishJob | null {
    return this.job ? this.snapshot(this.job) : null;
  }

  logs(id: string): { jobId: string; lines: string[] } | null {
    if (!this.job || this.job.id !== id) return null;
    return { jobId: this.job.id, lines: [...this.job.logs] };
  }

  private snapshot(job: PublishJob): PublicPublishJob {
    const { logs: _logs, ...safe } = job;
    return safe;
  }

  private persist(): void {
    if (!this.job) return;
    const temp = `${this.statePath}.tmp`;
    writeFileSync(temp, JSON.stringify(this.job), { mode: 0o600 });
    const { renameSync } = require('node:fs') as typeof import('node:fs');
    renameSync(temp, this.statePath);
  }

  private append(job: PublishJob, raw: string): void {
    for (const line of raw.split(/\r?\n/).filter(Boolean)) {
      const safeLine = redact(line);
      job.logs.push(safeLine);
      if (job.logs.length > maxLogLines) job.logs.splice(0, job.logs.length - maxLogLines);
      const lower = safeLine.toLowerCase();
      if (/export:static|exporting portfolio|export content/.test(lower)) job.stage = 'export';
      else if (/ng build|building|build:static/.test(lower)) job.stage = 'build';
      else if (/validated|validat/.test(lower)) job.stage = 'validate';
      else if (/gh auth|git clone|git fetch|git push|pushed |github cli/.test(lower))
        job.stage = 'push';
    }
    this.persist();
  }

  private runCheck(command: string, args: string[]): Promise<string> {
    return new Promise((resolveCheck, rejectCheck) => {
      const child = spawn(command, args, {
        cwd: this.root,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      const timeout = setTimeout(() => {
        child.kill('SIGTERM');
        rejectCheck(new Error(`${command} preflight timed out.`));
      }, 8000);
      child.stdout?.on('data', (chunk: Buffer) => {
        stdout = (stdout + chunk.toString()).slice(-4000);
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr = (stderr + chunk.toString()).slice(-4000);
      });
      child.once('error', () => {
        clearTimeout(timeout);
        rejectCheck(new Error(`${command} is unavailable.`));
      });
      child.once('close', (code) => {
        clearTimeout(timeout);
        if (code !== 0)
          rejectCheck(new Error(`${command} preflight failed: ${redact(`${stdout}${stderr}`)}`));
        else resolveCheck(stdout.trim());
      });
    });
  }

  private async run(job: PublishJob): Promise<void> {
    try {
      const version = await this.runCheck(process.execPath, ['--version']);
      const [major, minor] = version.replace(/^v/, '').split('.').map(Number);
      if (major !== 24 || minor < 18)
        throw new Error('Publishing requires Node.js 24.18 or newer in the Node 24 release line.');
      await this.runCheck('git', ['--version']);
      await this.runCheck('gh', ['--version']);
      job.status = 'running';
      job.message = 'Publishing is in progress.';
      this.persist();
      this.child = this.launchProcess();
      this.child.stdout?.on('data', (chunk: Buffer) => this.append(job, chunk.toString()));
      this.child.stderr?.on('data', (chunk: Buffer) => this.append(job, chunk.toString()));
      const result = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
        (resolveResult, reject) => {
          this.child!.once('error', reject);
          this.child!.once('close', (code, signal) => resolveResult({ code, signal }));
        },
      );
      if (result.code !== 0) throw new Error(this.failureMessage(job, result.code, result.signal));
      job.status = 'succeeded';
      job.message = 'Static site pushed to GitHub. Cloudflare will deploy it automatically.';
      job.finishedAt = new Date().toISOString();
      job.lastSuccessfulAt = job.finishedAt;
      this.append(job, job.message);
      job.stage = 'complete';
    } catch (error) {
      job.status = 'failed';
      job.finishedAt = new Date().toISOString();
      job.message = redact(error instanceof Error ? error.message : 'Publish failed.');
      this.append(job, job.message);
    } finally {
      this.child = null;
      this.active = false;
      this.persist();
    }
  }

  private launchProcess(): ChildProcess {
    return spawn('npm', ['run', 'publish'], {
      cwd: this.root,
      shell: false,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  private failureMessage(
    job: PublishJob,
    code: number | null,
    signal: NodeJS.Signals | null,
  ): string {
    const tail = job.logs.slice(-30).join(' ').toLowerCase();
    if (/not logged in|gh auth login|authentication failed|permission to .* denied/.test(tail))
      return 'GitHub authentication failed. Run `gh auth login --hostname github.com --git-protocol https --web` on the local machine.';
    if (/gh: command not found|github cli is not installed/.test(tail))
      return 'GitHub CLI is not installed or is unavailable to the backend process.';
    return `Publish script failed${code === null ? ` (${signal || 'process closed'})` : ` with exit code ${code}`}. Review the sanitized logs.`;
  }
}
