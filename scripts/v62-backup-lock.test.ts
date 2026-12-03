import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { acquireBackupLock, recoverBackupLock } from './backup-lock.js';

test('recover only a dead local owner and keep ownership evidence after an interrupted job', async () => {
  const spool = await mkdtemp(join(tmpdir(), 'nfticket-lock-'));
  const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
    import { acquireBackupLock } from './scripts/backup-lock.ts';
    if (!await acquireBackupLock(process.argv[1])) process.exit(2);
    process.stdout.write('ready');
    setInterval(() => {}, 1000);
  `, spool], { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = once(child, 'exit');
  try {
    const [ready] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(10000) });
    assert.equal(String(ready), 'ready');
    assert.equal(await acquireBackupLock(spool), null);
    const path = join(spool, '.backup.lock');
    const marker = JSON.parse(await readFile(path, 'utf8'));
    await writeFile(path, JSON.stringify({ ...marker, timestamp: '2020-01-01T00:00:00.000Z' }));
    await assert.rejects(recoverBackupLock(spool), /still be running/);
    await writeFile(path, JSON.stringify({ ...marker, host: 'foreign-fixture' }));
    await assert.rejects(recoverBackupLock(spool), /host that acquired/);
    await writeFile(path, JSON.stringify(marker));
    child.kill();
    await exited;
    assert.equal((await recoverBackupLock(spool)).status, 'lock-recovered');
    const archived = JSON.parse(await readFile(join(spool, `.backup.stale-${marker.nonce}`), 'utf8'));
    assert.deepEqual(archived, marker);
    const release = await acquireBackupLock(spool);
    assert.ok(release);
    await release();
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  }
});
