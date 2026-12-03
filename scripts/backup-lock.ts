import { randomUUID } from 'node:crypto';
import { lstat, open, readFile, rename, unlink } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

const owner = z.object({ pid: z.number().int().positive(), host: z.string().min(1), nonce: z.uuid(),
  timestamp: z.iso.datetime() }).strict();

export async function acquireBackupLock(spool: string) {
  const path = join(spool, '.backup.lock');
  const lock = await open(path, 'wx', 0o600).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return null;
    throw error;
  });
  if (!lock) return null;
  const identity = { pid: process.pid, host: hostname(), nonce: randomUUID(), timestamp: new Date().toISOString() };
  try {
    await lock.writeFile(JSON.stringify(identity));
    await lock.sync();
  } finally { await lock.close(); }
  return async () => {
    const current = owner.parse(JSON.parse(await readFile(path, 'utf8')));
    if (current.nonce !== identity.nonce) throw new Error('Backup lock ownership mismatch');
    await unlink(path);
  };
}

export async function recoverBackupLock(spool: string) {
  const path = join(spool, '.backup.lock');
  const guardPath = join(spool, '.backup.recovery');
  const guard = await open(guardPath, 'wx', 0o600);
  try {
    const locked = owner.parse(JSON.parse(await readFile(path, 'utf8')));
    if (locked.host !== hostname()) throw new Error('Recovery is limited to the host that acquired the lock.');
    let alive = true;
    try { process.kill(locked.pid, 0); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
      alive = false;
    }
    if (alive) throw new Error('The lock owner can still be running.');
    // An expired timestamp alone is never authority. Moving a proven-dead lock
    // preserves the ownership record and makes the next open(wx) atomic.
    const archived = join(spool, `.backup.stale-${locked.nonce}`);
    const previous = await lstat(archived).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (previous) throw new Error('Stale ownership record already exists.');
    await rename(path, archived);
    return { status: 'lock-recovered', host: locked.host, pid: locked.pid, ownerTimestamp: locked.timestamp };
  } finally {
    await guard.close();
    await unlink(guardPath);
  }
}
