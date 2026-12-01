import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { it } from 'node:test';
import { createShutdown } from '../src/shutdown.js';

function latch() {
  let resolve!: () => void, reject!: (reason: Error) => void;
  const promise = new Promise<void>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

it('drains admitted HTTP work and the active sync before disconnecting even after a repeated signal', async () => {
  const stages: string[] = [];
  const requestStarted = latch();
  const finishRequest = latch();
  const finishSync = latch();
  const server = createServer(async (_req, res) => {
    requestStarted.resolve();
    await finishRequest.promise;
    stages.push('request');
    res.end('ok');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const body = fetch('http://127.0.0.1:' + address.port).then(response => response.text());
  await requestStarted.promise;
  const stop = createShutdown(server, {
    begin: () => { stages.push('begin'); },
    stopIndexer: async () => { stages.push('sync'); await finishSync.promise; },
    disconnect: async () => { stages.push('db'); }, destroy: () => { stages.push('rpc'); },
    timeoutMs: 3000, forceExit: () => assert.fail('unexpected timeout'),
  });
  const first = stop();
  assert.equal(stop(), first);
  assert.equal(server.listening, false);
  assert.deepEqual(stages, ['begin']);
  finishRequest.resolve();
  assert.equal(await body, 'ok');
  finishSync.resolve();
  assert.equal(await first, true);
  assert.deepEqual(stages, ['begin', 'request', 'sync', 'db', 'rpc']);
});

it('reports a deadline for stalled work and still cleans up after dependency errors', async () => {
  const deadline = latch();
  const rejectSync = latch();
  const stages: string[] = [];
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const stop = createShutdown(server, {
    begin: () => {}, stopIndexer: () => rejectSync.promise,
    disconnect: async () => { stages.push('db'); throw new Error('offline'); },
    destroy: () => { stages.push('rpc'); }, timeoutMs: 100, forceExit: () => deadline.resolve(),
  });
  const result = stop();
  await deadline.promise;
  rejectSync.reject(new Error('RPC timeout'));
  assert.equal(await result, false);
  await delay(0);
  assert.deepEqual(stages, ['db', 'rpc']);
});
