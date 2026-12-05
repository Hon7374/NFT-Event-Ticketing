import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

export async function recordJobStatus(file: string, scope: string, status: 'success' | 'failed') {
  if (!isAbsolute(file)) throw new Error('Job status path must be absolute.');
  let lastSuccessAt = 0;
  try {
    const prior = JSON.parse(await readFile(file, 'utf8')) as { scope: string; lastSuccessAt: number };
    if (prior.scope === scope && Number.isSafeInteger(prior.lastSuccessAt)) lastSuccessAt = prior.lastSuccessAt;
  } catch (error) {
    if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  const checkedAt = Date.now();
  const temporary = file + '.' + randomUUID();
  try {
    await writeFile(temporary, JSON.stringify({ scope, status, checkedAt, lastSuccessAt: status === 'success' ? checkedAt : lastSuccessAt }) + '\n',
      { flag: 'wx', mode: 0o600 });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}
