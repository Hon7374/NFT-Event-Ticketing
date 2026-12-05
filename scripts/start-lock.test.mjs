import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { acquireStartLock } from './start-lock.mjs';

test('startup replaces a lock owned by a confirmed exited process', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nfticket-startup-'));
  const path = join(directory, 'lock');
  const exited = spawn(process.execPath, ['-e', ''], { windowsHide: true });
  await once(exited, 'exit');
  try {
    await writeFile(path, JSON.stringify({ id: 'fixture', pid: exited.pid, executable: process.execPath, startedAt: new Date().toISOString() }));
    const release = await acquireStartLock(path, 0);
    const replacement = JSON.parse(await readFile(path, 'utf8'));
    assert.equal(replacement.pid, process.pid);
    assert.notEqual(replacement.id, 'fixture');
    release();
    release();
    await assert.rejects(readFile(path), { code: 'ENOENT' });
  } finally {
    await rm(path, { force: true });
    await rmdir(directory);
  }
});

test('startup preserves live and unknown ownership records', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nfticket-startup-'));
  const path = join(directory, 'lock');
  const live = JSON.stringify({ id: 'fixture', pid: process.pid, executable: process.execPath, startedAt: new Date().toISOString() });
  try {
    await writeFile(path, live);
    await assert.rejects(acquireStartLock(path, 0), /still active/);
    assert.equal(await readFile(path, 'utf8'), live);
    await writeFile(path, '');
    await assert.rejects(acquireStartLock(path, 0), /unknown ownership/);
  } finally {
    await rm(path, { force: true });
    await rmdir(directory);
  }
});
