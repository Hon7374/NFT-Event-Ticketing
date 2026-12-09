import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, it } from 'node:test';
import { promisify } from 'node:util';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Contract, ContractFactory, JsonRpcProvider, keccak256, zeroPadValue, concat, ZeroAddress, id, type JsonRpcSigner } from 'ethers';
import { type Deployment } from '@nfticket/shared';
import { createTestRpc } from '../../../packages/contracts/test-rpc.js';
import { deployLocalDisputeSafe } from '../../../packages/contracts/scripts/local-safe.js';
import { createApp } from '../src/app.js';
import { ChainService } from '../src/services/chain.js';
import { reconcileEscrow } from '../src/services/escrow-reconcile.js';
import { Indexer, indexerWriterCollection } from '../src/services/indexer.js';
import { CursorModel, initModels, TransactionModel } from '../src/models/index.js';

let mongo: MongoMemoryReplSet, rpc: Awaited<ReturnType<typeof createTestRpc>>, chain: ChainService;
let app: ReturnType<typeof createApp>['app'], indexer: ReturnType<typeof createApp>['indexer'];
let provider: JsonRpcProvider, ticket: Contract, safe: Contract, deployment: Deployment;
let organizer: JsonRpcSigner, buyer: JsonRpcSigner, outsider: JsonRpcSigner, ownerA: JsonRpcSigner, ownerB: JsonRpcSigner;
let eventEnd: number;
const price = 101n;

async function authenticate(signer: JsonRpcSigner) {
  const address = await signer.getAddress();
  const nonce = await request(app).post('/api/auth/nonce').send({ address }).expect(200);
  const signature = await signer.signMessage(String(nonce.body.message));
  const login = await request(app).post('/api/auth/verify').send({ address, nonce: nonce.body.nonce, signature }).expect(200);
  return String(login.headers['set-cookie']?.[0]).split(';')[0]!;
}

async function advance(timestamp: number) {
  await provider.send('evm_setNextBlockTimestamp', [timestamp]);
  await provider.send('evm_mine', []);
}

before(async () => {
  mongo = await MongoMemoryReplSet.create({ binary: { version: '8.0.17' }, replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri('nfticket_v4_governance_test'));
  await initModels();
  rpc = await createTestRpc();
  const listener = await rpc.listen();
  const url = `http://127.0.0.1:${listener.port}`;
  provider = new JsonRpcProvider(url, undefined, { cacheTimeout: -1 });
  [organizer, buyer, outsider, ownerA, ownerB] = await Promise.all([0, 1, 2, 6, 7].map(i => provider.getSigner(i))) as
    [JsonRpcSigner, JsonRpcSigner, JsonRpcSigner, JsonRpcSigner, JsonRpcSigner];
  const ownerC = await provider.getSigner(8);
  safe = await deployLocalDisputeSafe(organizer, [ownerA.address, ownerB.address, ownerC.address]);
  const source = new URL('../../../packages/contracts/artifacts/contracts/EventTicketNFTV4.sol/EventTicketNFTV4.json', import.meta.url);
  const artifact = JSON.parse(await readFile(source, 'utf8'));
  const contract = await new ContractFactory(artifact.abi, artifact.bytecode, organizer).deploy(organizer.address, await safe.getAddress());
  const receipt = (await contract.deploymentTransaction()!.wait())!;
  const address = await contract.getAddress();
  ticket = new Contract(address, artifact.abi, organizer);
  const metadata = await provider.send('hardhat_metadata', []);
  deployment = { version: 4, chainId: 31337, address, court: await safe.getAddress(), admin: organizer.address,
    name: 'V4 test', rpcUrl: url, explorer: null, genesisHash: (await provider.getBlock(0))!.hash!,
    instanceId: metadata.instanceId, transactionHash: receipt.hash, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash,
    runtimeCodeHash: keccak256(await provider.getCode(address)) };
  chain = new ChainService(deployment, url);
  await chain.assertReady();
  ({ app, indexer } = createApp(chain));
  const now = (await provider.getBlock('latest'))!.timestamp;
  const start = now + 30;
  eventEnd = start + 9000;
  await (await ticket.getFunction('createEvent')(price, 5, 3, start, start + 60, start + 7200, eventEnd, 'local:test')).wait();
  await advance(start);
  await (await ticket.connect(buyer).getFunction('buyTicket')(1, 2, { value: 2n * price })).wait();
});

after(async () => {
  chain?.provider.destroy();
  provider?.destroy();
  await rpc?.close();
  await mongoose.disconnect();
  await mongo?.stop();
});

it('rejects non-loopback endpoints and mismatched Hardhat instance without transmitting any transaction', async () => {
  assert.throws(() => new ChainService(deployment, 'https://example.invalid'), /loopback/);
  for (const chainId of [1, 56, 137, 11155111]) {
    assert.throws(() => new ChainService({ ...deployment, chainId }, deployment.rpcUrl), /loopback/);
  }
  for (const changed of [
    { instanceId: id('wrong instance') }, { genesisHash: id('wrong genesis') }, { runtimeCodeHash: id('wrong bytecode') },
    { court: outsider.address }, { address: outsider.address },
  ]) {
    const wrong = new ChainService({ ...deployment, ...changed }, deployment.rpcUrl);
    try {
      await assert.rejects(wrong.assertReady(), { code: 'DEPLOYMENT_MISMATCH' });
      assert.equal(wrong.ready, false);
    } finally { wrong.provider.destroy(); }
  }
});

it('uses private committed evidence, Safe hash approvals, finalized projections, and partial refunds', async () => {
  const buyerCookie = await authenticate(buyer), outsiderCookie = await authenticate(outsider);
  const courtCookie = await authenticate(ownerA);
  const path = '/api/events/1/governance/evidence/1';
  const description = 'Synthetic governance evidence for the test event.';
  const base64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a47cAAAAASUVORK5CYII=';
  await request(app).post(path).set('Cookie', buyerCookie).send({ description }).expect(409);
  await advance(eventEnd);
  await request(app).post(path).set('Cookie', outsiderCookie).send({ description }).expect(403);
  await request(app).post(path).set('Cookie', buyerCookie)
    .send({ description, attachment: { type: 'image/jpeg', base64 } }).expect(400);
  const attachment = { type: 'image/png', base64 };
  const submission = await request(app).post(path).set('Cookie', buyerCookie).send({ description, attachment }).expect(200);
  const commitment = String(submission.body.commitment);
  await request(app).get(path).set('Cookie', courtCookie).expect(404);
  await (await ticket.connect(buyer).getFunction('openDispute')(1, 1, commitment)).wait();
  await request(app).get(path).set('Cookie', outsiderCookie).expect(403);
  const evidence = await request(app).get(path).set('Cookie', courtCookie).expect(200);
  assert.equal(evidence.body.description, description);
  assert.deepEqual(evidence.body.attachment, attachment);
  assert.equal(evidence.body.confirmed, true);
  assert.equal(evidence.headers['cache-control'], 'no-store');
  const filingEnd = eventEnd + 3 * 86400;
  await advance(filingEnd);
  const pending = await request(app).get('/api/events/1/governance').expect(200);
  assert.equal(pending.body.phase, 'DISPUTED');
  assert.equal((await reconcileEscrow(chain)).pendingDisputes, 1);
  const decision = id('synthetic 33.33 percent decision');
  const call = ticket.interface.encodeFunctionData('resolveDispute', [1, 3333, decision]);
  const args = [deployment.address, 0, call, 0, 0, 0, 0, ZeroAddress, ZeroAddress] as const;
  const safeHash = await safe.getFunction('getTransactionHash')(...args, await safe.getFunction('nonce')());
  const approvedOwners = [ownerA, ownerB].sort((a, b) => a.address.toLowerCase().localeCompare(b.address.toLowerCase()));
  for (const owner of approvedOwners) await (await safe.connect(owner).getFunction('approveHash')(safeHash)).wait();
  const signatures = concat(approvedOwners.map(owner => concat([zeroPadValue(owner.address, 32), zeroPadValue('0x', 32), '0x01'])));
  await (await safe.getFunction('execTransaction')(...args, signatures)).wait();
  const resolved = await request(app).get('/api/events/1/governance').expect(200);
  assert.equal(resolved.body.phase, 'REFUND_AVAILABLE');
  assert.equal(resolved.body.decision, decision);
  const reconciled = await reconcileEscrow(chain);
  assert.equal(reconciled.eventsWithReserve, 1);
  assert.equal(reconciled.mismatch, false);
  const refund = await request(app).get('/api/tickets/1/refund').set('Cookie', buyerCookie).expect(200);
  assert.equal(refund.body.amount, '33');
  await (await ticket.connect(buyer).getFunction('claimRefund')(1, buyer.address)).wait();
  await indexer.sync();
  const rows = await TransactionModel.find({ scope: chain.scope, type: { $in: ['DisputeFiled', 'DecisionRecorded', 'TicketRefunded'] } }).lean();
  assert.deepEqual(rows.map(row => row.type).sort(), ['DecisionRecorded', 'DisputeFiled', 'TicketRefunded']);
  assert.equal(rows.some(row => JSON.stringify(row).includes(description)), false);
  await request(app).get('/api/events/1/governance/history').set('Cookie', outsiderCookie).expect(403);
  const history = await request(app).get('/api/events/1/governance/history?limit=2').set('Cookie', courtCookie).expect(200);
  assert.equal(history.body.total, 3);
  assert.equal(history.body.items.length, 2);
  assert.equal(JSON.stringify(history.body).includes(description), false);
});

it('restores V4 private evidence from an encrypted snapshot and reconstructs financial logs', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'nfticket-v4-recovery-'));
  const manifest = join(fixture, 'deployment.json'), snapshot = join(fixture, 'snapshot.enc');
  const destination = 'nfticket_restore_v4_drill';
  await writeFile(manifest, JSON.stringify(deployment), { flag: 'wx' });
  const env = { ...process.env, NODE_ENV: 'test', APP_ENV: 'test', CONTRACT_VERSION: '4', CHAIN_ID: '31337',
    PROJECT_ROOT: fileURLToPath(new URL('../../../', import.meta.url)),
    RPC_URL: deployment.rpcUrl, DEPLOYMENT_FILE: manifest, MONGODB_URI: mongo.getUri('nfticket_v4_governance_test'),
    NFTICKET_RESTORE_MONGO_URI: mongo.getUri().replace(/\/$/, ''), NFTICKET_BACKUP_KEY: randomBytes(32).toString('hex'),
    NFTICKET_BACKUP_KEY_FILE: undefined };
  const exec = promisify(execFile);
  const run = (name: string, args: string[]) =>
    exec(process.execPath, ['--import', 'tsx', `scripts/${name}.ts`, ...args],
      { cwd: env.PROJECT_ROOT, env, windowsHide: true, timeout: 30_000 });
  await run('backup', [snapshot]);
  const encrypted = await readFile(snapshot, 'utf8');
  assert.equal(encrypted.includes('Synthetic governance evidence'), false);
  await run('verify-backup', [snapshot, chain.scope]);
  const restored = JSON.parse((await run('restore', [snapshot, destination])).stdout);
  assert.equal(restored.evidenceRestored, 1);
  assert.ok(restored.transactions > 0 && restored.rtoMs > 0 && restored.recoveryPointAgeMs >= 0);
  console.log(JSON.stringify({ test: 'V4 encrypted evidence recovery', evidenceRestored: restored.evidenceRestored,
    recoveredTransactions: restored.transactions, rtoMs: restored.rtoMs, recoveryPointAgeMs: restored.recoveryPointAgeMs }));
});

it('serializes ownership among independent indexers and resumes from a shared canonical cursor', async () => {
  await indexer.sync();
  const blockBefore = await chain.provider.getBlockNumber();
  const now = await chain.now();
  const transaction = await ticket.getFunction('createEvent')(price, 2, 1, now, now + 60, now + 7200, now + 7500, 'local:writer-race');
  await transaction.wait();
  const primary = new Indexer(chain), peer = new Indexer(chain);
  const db = mongoose.connection.db!;
  const locks = db.collection<{ _id: string; owner: string }>(indexerWriterCollection);
  const readLogs = chain.provider.getLogs.bind(chain.provider);
  let started!: () => void, resume!: () => void;
  const entered = new Promise<void>(resolve => { started = resolve; });
  const paused = new Promise<void>(resolve => { resume = resolve; });
  chain.provider.getLogs = async filter => { started(); await paused; return readLogs(filter); };
  const primaryRun = primary.sync();
  void primaryRun.catch(() => undefined);
  try {
    await entered;
    const owner = await locks.findOne({ _id: chain.scope });
    assert.ok(owner?.owner);
    const peerRun = peer.sync();
    void peerRun.catch(() => undefined);
    assert.equal(await TransactionModel.countDocuments({ scope: chain.scope, type: 'EventCreated', transactionHash: transaction.hash }), 0);
    assert.equal((await CursorModel.findOne({ scope: chain.scope }).lean())?.blockNumber, blockBefore);
    resume();
    await Promise.all([primaryRun, peerRun]);
    assert.equal(await TransactionModel.countDocuments({ scope: chain.scope, type: 'EventCreated', transactionHash: transaction.hash }), 1);
    assert.equal(await locks.countDocuments({ _id: chain.scope }), 0);
    await new Indexer(chain).sync();
    assert.equal(await TransactionModel.countDocuments({ scope: chain.scope, type: 'EventCreated', transactionHash: transaction.hash }), 1);
  } finally {
    resume();
    await primaryRun.catch(() => undefined);
    chain.provider.getLogs = readLogs;
  }
});
