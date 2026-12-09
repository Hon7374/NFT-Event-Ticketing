import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ContractFactory, JsonRpcProvider, keccak256 } from 'ethers';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createTestRpc } from '../packages/contracts/test-rpc.js';
import { deployLocalDisputeSafe } from '../packages/contracts/scripts/local-safe.js';

const output = resolve(process.argv[2] ?? '.local/v62-replica-drill');
const version = process.argv.includes('--v4') ? 4 : 3;
await mkdir(output);
const children: ChildProcess[] = [];
const mongo = await MongoMemoryServer.create({ binary: { version: '8.0.17' } });
const rpc = await createTestRpc();
const { port: rpcPort } = await rpc.listen();
const rpcUrl = `http://127.0.0.1:${rpcPort}`;
const provider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1 });
const dbUri = mongo.getUri('v62_replica_drill');
const db = new mongoose.mongo.MongoClient(dbUri);

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const info = server.address();
  assert.ok(info && typeof info !== 'string');
  await new Promise<void>(done => server.close(() => done()));
  return info.port;
}

async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill();
  await exited;
}

try {
  await db.connect();
  const owner = await provider.getSigner(0);
  const name = `EventTicketNFTV${version}`;
  const artifact = JSON.parse(await readFile(`packages/contracts/artifacts/contracts/${name}.sol/${name}.json`, 'utf8'));
  const safe = version === 4 ? await deployLocalDisputeSafe(owner,
    await Promise.all([6, 7, 8].map(async index => (await provider.getSigner(index)).address))) : null;
  const ticket = await new ContractFactory(artifact.abi, artifact.bytecode, owner)
    .deploy(owner.address, ...(safe ? [await safe.getAddress()] : []));
  const deployment = await ticket.deploymentTransaction()!.wait();
  assert.ok(deployment);
  const genesis = await provider.getBlock(0);
  const target = await ticket.getAddress();
  const manifest = resolve(output, 'deployment-fixture.json');
  await writeFile(manifest, JSON.stringify({ version, address: target, chainId: 31337, blockNumber: deployment.blockNumber,
    blockHash: deployment.blockHash, transactionHash: deployment.hash, genesisHash: genesis!.hash,
    admin: owner.address, name: `Isolated V${version}`, explorer: null,
    ...(safe ? { court: await safe.getAddress(), instanceId: (await provider.send('hardhat_metadata', [])).instanceId,
      runtimeCodeHash: keccak256(await provider.getCode(target)) } : {}) }));
  const scope = `31337:${target.toLowerCase()}:${deployment.blockHash}`;
  const base = { ...process.env, NODE_ENV: 'test', APP_ENV: 'test', MONGODB_URI: dbUri, RPC_URL: rpcUrl,
    DEPLOYMENT_FILE: manifest, CONTRACT_VERSION: String(version), CHAIN_ID: '31337', INDEXER_INTERVAL_MS: '1000', RATE_LIMIT_STORE: 'mongo',
    SESSION_GENERATION: 'v62-replica-drill', TRUST_PROXY_HOPS: '0' };
  async function instance(name: string, mode: 'reader' | 'worker') {
    const port = await freePort();
    const uri = `http://127.0.0.1:${port}`;
    const child = spawn(process.execPath, ['--import', 'tsx', 'apps/api/src/server.ts'], {
      env: { ...base, PORT: String(port), API_BIND_HOST: '127.0.0.1', INDEXER_MODE: mode },
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.push(child);
    for (const [stream, sink] of [['stdout', child.stdout], ['stderr', child.stderr]] as const) {
      const handle = await import('node:fs').then(fs => fs.createWriteStream(resolve(output, `${name}.${stream}.log`)));
      sink.pipe(handle);
    }
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error(`${name} exited before readiness`);
      if (await fetch(uri + '/api/health', { signal: AbortSignal.timeout(900) }).then(res => res.ok, () => false)) return { uri, child };
      await delay(150);
    }
    throw new Error(`${name} health timeout`);
  }
  const writer = await instance('writer', 'worker');
  const a = await instance('reader-a', 'reader');
  const b = await instance('reader-b', 'reader');
  const send = (uri: string, path: string, body?: unknown, cookie?: string) => fetch(uri + '/api' + path, {
    method: body === undefined ? 'GET' : 'POST', signal: AbortSignal.timeout(10_000),
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (version === 4) {
    const now = (await provider.getBlock('latest'))!.timestamp;
    await (await ticket.getFunction('createEvent')(100, 8, 2, now - 1, now + 120, now + 4200, now + 5000, 'local:replica')).wait();
    const statuses = await Promise.all([a.uri, b.uri].map(async uri => {
      const response = await send(uri, '/events/1/governance');
      assert.equal(response.status, 200);
      return response.json();
    }));
    assert.deepEqual(statuses[0], statuses[1]);
    assert.equal(statuses[0].phase, 'SALE_OPEN');
  }
  assert.equal((await send(writer.uri, '/auth/nonce', { address: owner.address })).status, 404);
  const challenge = await (await send(a.uri, '/auth/nonce', { address: owner.address })).json();
  const signed = { address: owner.address, nonce: challenge.nonce, signature: await owner.signMessage(challenge.message) };
  const authenticated = await send(b.uri, '/auth/verify', signed);
  assert.equal(authenticated.status, 200);
  const cookie = authenticated.headers.get('set-cookie')!.split(';')[0]!;
  assert.equal((await send(a.uri, '/auth/me', undefined, cookie)).status, 200);
  assert.equal((await send(a.uri, '/auth/verify', signed)).status, 401);
  assert.equal((await send(a.uri, '/auth/logout', {}, cookie)).status, 204);
  assert.equal((await send(b.uri, '/auth/me', undefined, cookie)).status, 401);
  const responses = [];
  for (let i = 0; i < 39; i++) {
    const response = await send(i % 2 ? a.uri : b.uri, '/auth/nonce', { address: owner.address });
    responses.push(response.status);
    await response.body?.cancel();
  }
  assert.equal(responses.filter(code => code === 200).length, 37);
  assert.equal(responses.filter(code => code === 429).length, 2);
  const projections = db.db('v62_replica_drill').collection('synccursors');
  await stop(writer.child);
  await provider.send('evm_mine', []);
  const before = await projections.findOne({ scope });
  assert.ok(before);
  await delay(2800);
  assert.deepEqual(await projections.findOne({ scope }), before, 'Readers cannot advance projection cursor');
  const resumed = await instance('writer-restarted', 'worker');
  const after = await projections.findOne({ scope });
  assert.ok(after && after.blockNumber > before.blockNumber);
  await stop(resumed.child);
  await writeFile(resolve(output, 'summary.json'), JSON.stringify({
    deploymentScope: scope, readerProcesses: 2, sharedLimitPassed: true, admitted: 37, rejected: 2,
    sessionCrossReplica: true, nonceReplayRejected: true, logoutCrossReplica: true,
    readerDidNotAdvanceCursor: true, writerRestartRecovered: true, cursorBefore: before.blockNumber, cursorAfter: after.blockNumber,
  }, null, 2) + '\n');
} finally {
  await Promise.all(children.map(stop));
  provider.destroy();
  await db.close();
  await rpc.close();
  await mongo.stop();
}
