import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { WebSocketProvider } from 'ethers';

const require = createRequire(import.meta.url);
const root = createRequire(require.resolve('hardhat/package.json'));
const fromNested = (parent: string, dependency: string) => createRequire(root.resolve(parent)).resolve(dependency);
const fromEthers = createRequire(require.resolve('ethers'));
type FixtureSocket = { on(event: 'message', listener: (payload: Buffer) => void): void; send(message: string): void; terminate(): void };
type FixtureServer = Parameters<typeof once>[0] & {
  address(): { port: number } | string | null;
  clients: Set<FixtureSocket>;
  on(event: 'connection', listener: (socket: FixtureSocket) => void): void;
  close(callback: (error?: Error) => void): void;
};
const { WebSocketServer } = fromEthers('ws') as {
  WebSocketServer: new (options: { host: string; port: number }) => FixtureServer;
};
const serialize = require(fromNested('mocha', 'serialize-javascript')) as (data: unknown, options: { isJSON: boolean }) => string;
type TemporaryFile = { name: string; removeCallback(): void };
type Temporary = { fileSync(options: { dir: string }): TemporaryFile; dirSync(options: { dir: string }): TemporaryFile };
const tmp = require(fromNested('solc', 'tmp')) as Temporary;
const fixture = new WebSocketServer({ host: '127.0.0.1', port: 0 });
await once(fixture, 'listening');
const address = fixture.address();
assert.ok(address && typeof address !== 'string');
const { port } = address;
fixture.on('connection', socket => socket.on('message', payload => {
  const req = JSON.parse(payload.toString()) as { id: number; method: string };
  if (req.method === 'eth_chainId') socket.send(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: '0x7a69' }));
}));
try {
  for (let attempt = 0; attempt < 2; attempt++) {
    const client = new WebSocketProvider(`ws://127.0.0.1:${port}`);
    let timeout: NodeJS.Timeout | undefined;
    try {
      const network = await Promise.race([
        client.getNetwork(),
        new Promise<never>((_resolve, reject) => { timeout = setTimeout(() => reject(new Error('RPC WebSocket timed out')), 5000); }),
      ]);
      assert.equal(network.chainId, 31337n);
    } finally {
      clearTimeout(timeout);
      await client.destroy();
    }
  }
  const info = { name: 'Test report', text: '</script>\\ line\u2028break' };
  const serialization = serialize(info, { isJSON: true });
  assert.deepEqual(JSON.parse(serialization), info);
  assert.ok(!serialization.includes('</script>'));
  const dir = mkdtempSync(join(tmpdir(), 'nfticket-dep-'));
  const entries: TemporaryFile[] = [];
  try {
    const first = tmp.fileSync({ dir });
    entries.push(first);
    entries.push(tmp.fileSync({ dir }), tmp.dirSync({ dir }));
    assert.equal(new Set(entries.map(entry => entry.name)).size, entries.length);
    assert.ok(entries.every(entry => existsSync(entry.name)));
    assert.throws(() => tmp.fileSync({ dir: join(dir, 'missing') }));
  } finally {
    for (const entry of entries) {
      entry.removeCallback();
      assert.ok(!existsSync(entry.name));
    }
    rmdirSync(dir);
  }
  console.log(JSON.stringify({ ws: 'ethers WebSocket provider RPC fixture, close and reconnect', serialize: 'report JSON escaping and round trip', tmp: 'file, directory, unique names and cleanup' }));
} finally {
  for (const socket of fixture.clients) socket.terminate();
  await new Promise<void>((resolve, reject) => fixture.close(error => { if (error) reject(error); else resolve(); }));
}
