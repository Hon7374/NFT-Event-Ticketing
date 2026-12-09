import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { Contract, JsonRpcProvider, WebSocketProvider } from 'ethers';
import { ticketAbiV2, type Deployment } from '@nfticket/shared';
import { createTestRpc } from '../packages/contracts/test-rpc.js';

if (existsSync('.local/deployment.json') || existsSync('.local/deployment-v2.json')) throw Error('Use a fresh isolated workspace for deploy smoke.');
const rpc = await createTestRpc();
const { port } = await rpc.listen();
const rpcUrl = `http://127.0.0.1:${port}`;
const provider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1 });
const socket = new WebSocketProvider(`ws://127.0.0.1:${port}`);
try {
  assert.equal((await socket.getNetwork()).chainId, 31337n);
  const npmCli = process.platform === 'win32' ? join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js') : null;
  const commands = [];
  for (const deploy of ['deploy', 'deploy:v2']) {
    const startedAt = new Date().toISOString();
    const output = await promisify(execFile)(npmCli ? process.execPath : 'npm', [...(npmCli ? [npmCli] : []), 'run', deploy], {
      env: { ...process.env, RPC_URL: rpcUrl, NODE_ENV: 'test' }, windowsHide: true, timeout: 90_000,
    });
    commands.push({ command: `npm run ${deploy}`, startedAt, endedAt: new Date().toISOString(), ...output });
  }
  const [v1, v2] = await Promise.all(['deployment', 'deployment-v2'].map(async name =>
    JSON.parse(await readFile(`.local/${name}.json`, 'utf8')) as Deployment));
  assert.ok(v1 && v2);
  assert.notEqual(v1.address, v2.address);
  assert.equal(v2.version, 2);
  assert.equal(await new Contract(v2.address, ticketAbiV2, provider).getFunction('CONTRACT_VERSION')(), 2n);
  const receipts = await Promise.all([v1, v2].map(async manifest => {
    const tx = await provider.getTransactionReceipt(manifest.transactionHash);
    assert.ok(tx);
    assert.equal(tx.status, 1);
    assert.equal(tx.blockHash, manifest.blockHash);
    assert.equal(tx.contractAddress, manifest.address);
    return tx.toJSON();
  }));
  console.log(JSON.stringify({ chainId: 31337, webSocket: 'PASS LOCAL', commands, receipts }, null, 2));
} finally {
  await socket.destroy();
  provider.destroy();
  await rpc.close();
}
