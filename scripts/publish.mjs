import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  readFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = resolve(ROOT, 'dist/adel-portfo/browser');
const REPOSITORY = 'maryamadel1999/portfo';
const REMOTE = `https://github.com/${REPOSITORY}.git`;
const BRANCH = 'main';
const CLONE = resolve(homedir(), '.cache/adel-portfo-publish/portfo');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || ROOT,
    encoding: 'utf8',
    stdio: options.inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    env: process.env,
  });
  if (result.error) throw new Error(`${command} is unavailable: ${result.error.message}`);
  if (result.status !== 0) {
    const details = `${result.stdout || ''}${result.stderr || ''}`.trim();
    throw new Error(`${command} ${args.join(' ')} failed${details ? `: ${details}` : '.'}`);
  }
  return (result.stdout || '').trim();
}

function walk(directory, visitor, relative = '') {
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    const rel = relative ? `${relative}/${name}` : name;
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) throw new Error(`Static output contains a symbolic link: ${rel}`);
    if (stat.isDirectory()) walk(path, visitor, rel);
    else if (stat.isFile()) visitor(path, rel);
    else throw new Error(`Static output contains an unsupported file: ${rel}`);
  }
}

function rejectSensitiveKeys(value, path = 'data') {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (/(?:password|session|token|secret|admin[_-]?user|auth(?:entication)?)/i.test(key))
      throw new Error(`Static data contains a private field at ${path}.${key}.`);
    rejectSensitiveKeys(child, `${path}.${key}`);
  }
}

export function validateStaticOutput(directory = OUTPUT) {
  if (!existsSync(join(directory, 'index.html')))
    throw new Error('Static output is missing index.html.');
  if (!existsSync(join(directory, '_redirects')))
    throw new Error('Static output is missing Cloudflare route fallback.');
  const dataPath = join(directory, 'generated/portfolio.json');
  if (!existsSync(dataPath)) throw new Error('Static output is missing generated/portfolio.json.');
  let exported;
  try {
    exported = JSON.parse(readFileSync(dataPath, 'utf8'));
  } catch {
    throw new Error('Exported portfolio JSON is invalid.');
  }
  if (
    exported.version !== 1 ||
    !exported.data?.hero ||
    !Array.isArray(exported.data.caseStudiesList)
  )
    throw new Error('Exported portfolio has an unsupported or incomplete shape.');
  rejectSensitiveKeys(exported.data);

  const referencedMedia = new Set();
  const inspectData = (value) => {
    if (typeof value === 'string') {
      if (/\/api\/media\//.test(value))
        throw new Error('Portfolio JSON still contains a backend media URL.');
      for (const match of value.matchAll(/\/generated\/media\/([a-zA-Z0-9-]+\.[a-z0-9]{1,8})/gi))
        referencedMedia.add(match[1]);
    } else if (Array.isArray(value)) value.forEach(inspectData);
    else if (value && typeof value === 'object') Object.values(value).forEach(inspectData);
  };
  inspectData(exported.data);

  let fileCount = 0;
  const forbiddenName =
    /(?:^|\/)(?:\.env(?:\..*)?|.*\.(?:sqlite|sqlite3|db|pem|key|map)|node_modules|backend)(?:\/|$)/i;
  walk(directory, (path, relative) => {
    fileCount++;
    if (forbiddenName.test(relative) || basename(relative).startsWith('.'))
      throw new Error(`Static output contains a private or non-deployable file: ${relative}`);
    if (/admin|ckeditor/i.test(basename(relative)) && /\.(?:js|css)$/i.test(relative))
      throw new Error(`Static output contains an Admin/editor bundle: ${relative}`);
    if (/\.(?:js|json|html|css|txt)$/i.test(relative)) {
      const contents = readFileSync(path, 'utf8');
      if (/\/(?:api|auth)\/(?:portfolio|media|login|logout|session)(?:[/?#"'`]|$)/i.test(contents))
        throw new Error(`Static output contains a backend API endpoint: ${relative}`);
      if (/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/.test(contents))
        throw new Error(`Static output contains a GitHub credential: ${relative}`);
    }
  });
  for (const file of referencedMedia)
    if (!existsSync(join(directory, 'generated/media', file)))
      throw new Error(`Static output is missing referenced media: ${file}`);
  if (fileCount < 4) throw new Error('Static output is unexpectedly small.');
  return {
    fileCount,
    mediaCount: referencedMedia.size,
    projectCount: exported.data.caseStudiesList.length,
  };
}

function prepareClone() {
  mkdirSync(dirname(CLONE), { recursive: true });
  if (!existsSync(join(CLONE, '.git'))) {
    if (existsSync(CLONE) && readdirSync(CLONE).length)
      throw new Error(`Publish clone path exists but is not a Git repository: ${CLONE}`);
    run('git', ['clone', REMOTE, CLONE], { inherit: true });
  }
  const remote = run('git', ['remote', 'get-url', 'origin'], { cwd: CLONE });
  if (remote.replace(/\.git$/, '').toLowerCase() !== REMOTE.replace(/\.git$/, '').toLowerCase())
    throw new Error(`Publish clone has an unexpected origin: ${remote}`);
  if (run('git', ['status', '--porcelain'], { cwd: CLONE }))
    throw new Error(`Publish clone has local changes; inspect it before retrying: ${CLONE}`);
  run('git', ['fetch', 'origin', '--prune'], { cwd: CLONE, inherit: true });
  const refs = run('git', ['ls-remote', '--heads', 'origin'], { cwd: CLONE });
  const hasMain = refs.split('\n').some((line) => line.endsWith(`refs/heads/${BRANCH}`));
  if (hasMain) {
    run('git', ['switch', BRANCH], { cwd: CLONE });
    run('git', ['pull', '--ff-only', 'origin', BRANCH], { cwd: CLONE, inherit: true });
  } else if (!refs) {
    const localMain = run('git', ['branch', '--list', BRANCH], { cwd: CLONE });
    if (localMain) run('git', ['switch', BRANCH], { cwd: CLONE });
    else run('git', ['switch', '--orphan', BRANCH], { cwd: CLONE });
  } else {
    throw new Error(`Destination has branches, but no ${BRANCH} branch. No files were copied.`);
  }
  return CLONE;
}

function copyPublicOutput(destination) {
  for (const entry of readdirSync(destination)) {
    if (entry !== '.git') rmSync(join(destination, entry), { recursive: true, force: true });
  }
  cpSync(OUTPUT, destination, { recursive: true, dereference: false, errorOnExist: true });
}

function publish() {
  const summary = validateStaticOutput();
  console.log(
    `Validated ${summary.fileCount} public files, ${summary.projectCount} projects and ${summary.mediaCount} referenced media files.`,
  );

  try {
    run('gh', ['auth', 'status', '--hostname', 'github.com'], { inherit: true });
  } catch (error) {
    if (error.message.includes('unavailable')) {
      console.error(
        'GitHub CLI is not installed. Install gh, then run: gh auth login --hostname github.com --git-protocol https --web',
      );
    } else {
      console.error(
        'GitHub CLI is not authenticated. Run: gh auth login --hostname github.com --git-protocol https --web',
      );
    }
    process.exitCode = 2;
    return;
  }
  run('gh', ['auth', 'setup-git', '--hostname', 'github.com'], { inherit: true });
  const destination = prepareClone();
  copyPublicOutput(destination);
  run('git', ['add', '--all'], { cwd: destination });
  if (!run('git', ['diff', '--cached', '--name-only'], { cwd: destination })) {
    console.log('Destination is already up to date; no commit or push was needed.');
    return;
  }
  if (
    !run('git', ['config', 'user.name'], { cwd: destination }) ||
    !run('git', ['config', 'user.email'], { cwd: destination })
  )
    throw new Error(
      'Git commit identity is not configured. Set git config --global user.name and user.email, then retry.',
    );
  run('git', ['commit', '-m', 'Publish static portfolio'], { cwd: destination, inherit: true });
  const commit = run('git', ['rev-parse', '--short', 'HEAD'], { cwd: destination });
  run('git', ['push', 'origin', BRANCH], { cwd: destination, inherit: true });
  console.log(
    `Pushed ${commit} to ${REPOSITORY}:${BRANCH}. Only dist/adel-portfo/browser was published.`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    publish();
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Publish failed.');
    process.exitCode = 1;
  }
}
