import { createServer } from 'node:net';
import { closeSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

export async function acquireStartLock(path, port = 45173) {
  // Only one process can inspect and replace a marker while holding this listener.
  // The OS releases it when the process exits, including after forced termination.
  const owner = createServer(socket => socket.destroy());
  await new Promise((resolve, reject) => {
    owner.once('error', reject);
    owner.listen({ host: '127.0.0.1', port, exclusive: true }, resolve);
  }).catch(error => {
    throw new Error('Another startup owns the local startup listener, or its port is in use.', { cause: error });
  });

  const record = { id: randomUUID(), pid: process.pid, executable: process.execPath, startedAt: new Date().toISOString() };
  let written = false;
  function release() {
    try {
      if (written && JSON.parse(readFileSync(path, 'utf8')).id === record.id) unlinkSync(path);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    } finally {
      owner.close();
      written = false;
    }
  }

  try {
    let previous;
    try {
      previous = JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error('The startup lock has unknown ownership. Verify its process before recovery.', { cause: error });
    }
    if (previous) {
      if (!Number.isSafeInteger(previous.pid) || previous.pid <= 0 || typeof previous.id !== 'string' ||
          typeof previous.executable !== 'string' || !Number.isFinite(Date.parse(previous.startedAt))) {
        throw new Error('The startup lock has an invalid owner record.');
      }
      try { process.kill(previous.pid, 0); }
      catch (error) {
        if (error.code !== 'ESRCH') throw new Error('The startup lock owner could not be verified.', { cause: error });
        unlinkSync(path);
        previous = null;
      }
      if (previous) throw new Error('The startup lock PID is still active.');
    }
    const descriptor = openSync(path, 'wx');
    try {
      writeFileSync(descriptor, JSON.stringify(record) + '\n');
      written = true;
    } finally {
      closeSync(descriptor);
    }
    return release;
  } catch (error) {
    release();
    throw error;
  }
}
