import 'reflect-metadata';
import { cpSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { Database } from './database';
import { PortfolioRepository } from './portfolio.repository';

function exportStatic(): void {
  const projectRoot = resolve(process.cwd(), '..');
  const database = new Database();
  let staging: string | undefined;
  try {
    if (!database.sql.prepare('SELECT 1 FROM settings LIMIT 1').get())
      throw new Error('No saved portfolio exists in SQLite; start the local backend once first.');
    const snapshot = new PortfolioRepository(database).snapshot();
    const mediaDirectory = resolve(process.env.UPLOAD_DIR || './data/uploads');
    const generated = resolve(projectRoot, 'public/generated');
    staging = resolve(projectRoot, `public/.generated-${process.pid}`);
    rmSync(staging, { recursive: true, force: true });
    mkdirSync(resolve(staging, 'media'), { recursive: true });

    const referenced = new Set<string>();
    const collect = (value: unknown): void => {
      if (typeof value === 'string') {
        for (const match of value.matchAll(/\/api\/media\/([a-zA-Z0-9-]+)\/file/g))
          referenced.add(match[1]);
      } else if (Array.isArray(value)) value.forEach(collect);
      else if (value && typeof value === 'object') Object.values(value).forEach(collect);
    };
    collect(snapshot.data);
    const replacements = new Map<string, string>();
    for (const id of referenced) {
      const row = database.sql.prepare('SELECT storage_name FROM media WHERE id=?').get(id) as
        { storage_name: string } | undefined;
      if (!row) throw new Error(`Portfolio references missing media record ${id}.`);
      const storageName = row.storage_name;
      if (storageName !== storageName.split(/[\\/]/).pop())
        throw new Error(`Unsafe media filename for ${id}.`);
      const source = resolve(mediaDirectory, storageName);
      if (!source.startsWith(`${mediaDirectory}${sep}`) || !existsSync(source))
        throw new Error(`Media file is missing for ${id}: ${storageName}`);
      const extension = extname(storageName).toLowerCase();
      if (!/^\.[a-z0-9]{1,8}$/.test(extension))
        throw new Error(`Unsupported media extension for ${id}.`);
      const targetUrl = `/generated/media/${id}${extension}`;
      cpSync(source, resolve(staging, `media/${id}${extension}`));
      replacements.set(`/api/media/${id}/file`, targetUrl);
    }
    const rewrite = (value: unknown): unknown => {
      if (typeof value === 'string') {
        let result = value;
        for (const [from, to] of replacements) result = result.split(from).join(to);
        return result;
      }
      if (Array.isArray(value)) return value.map(rewrite);
      if (value && typeof value === 'object')
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewrite(item)]));
      return value;
    };
    const published = {
      version: 1,
      exportedAt: new Date().toISOString(),
      revision: snapshot.revision,
      data: rewrite(snapshot.data),
    };
    writeFileSync(resolve(staging, 'portfolio.json'), `${JSON.stringify(published, null, 2)}\n`, {
      flag: 'wx',
    });
    rmSync(generated, { recursive: true, force: true });
    renameSync(staging, generated);
    console.log(
      `Exported portfolio revision ${snapshot.revision} and ${referenced.size} media file(s) to public/generated.`,
    );
  } finally {
    if (staging) rmSync(staging, { recursive: true, force: true });
    database.onModuleDestroy();
  }
}

try {
  exportStatic();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Static export failed.');
  process.exitCode = 1;
}
