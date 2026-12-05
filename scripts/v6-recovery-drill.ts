import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { ContractFactory, JsonRpcProvider, parseEther } from 'ethers';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createTestRpc } from '../packages/contracts/test-rpc.js';
import mongoose from 'mongoose';
import { selectRetainedBackups } from './backup-retention.js';

const run = promisify(execFile);
const destination = resolve(process.argv[2] ?? '.local/recovery-drill');
const records = Number(process.env.NFTICKET_RECOVERY_RECORDS ?? 1);
assert.ok(Number.isInteger(records) && records >= 1 && records <= 10_000, 'Choose 1 to 10,000 metadata records');
await mkdir(destination, { recursive: true });
const mongo = await MongoMemoryReplSet.create({ binary: { version: '8.0.17' }, replSet: { count: 1, storageEngine: 'wiredTiger' } });
const rpc = await createTestRpc();
const { port } = await rpc.listen();
const rpcUrl = `http://127.0.0.1:${port}`;
const provider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1 });
const client = new mongoose.mongo.MongoClient(mongo.getUri());
const results: Record<string, unknown> = {};
const steps: object[] = [];
try {
  const admin = await provider.getSigner(0), buyer = await provider.getSigner(1);
  const artifact = JSON.parse(await readFile('packages/contracts/artifacts/contracts/EventTicketNFTV2.sol/EventTicketNFTV2.json', 'utf8'));
  const contract = await new ContractFactory(artifact.abi, artifact.bytecode, admin).deploy(admin.address);
  const receipt = (await contract.deploymentTransaction()!.wait())!;
  const address = await contract.getAddress(), scope = `31337:${address.toLowerCase()}:${receipt.blockHash}`;
  const manifest = resolve(destination, 'local-deployment.json');
  await writeFile(manifest, JSON.stringify({ version: 2, address, chainId: 31337, blockNumber: receipt.blockNumber,
    blockHash: receipt.blockHash, transactionHash: receipt.hash, genesisHash: (await provider.getBlock(0))!.hash,
    admin: admin.address, name: 'Recovery V2 fixture', explorer: null }), { flag: 'wx' });
  const now = (await provider.getBlock('latest'))!.timestamp, price = parseEther('0.02');
  const metadataURI = 'https://example.test/event/restore';
  await (await contract.getFunction('createEvent')(price, 10, now - 10, now + 600, now + 7200, now + 7500, metadataURI)).wait();
  await (await contract.connect(buyer).getFunction('buyTicket')(1, 2, { value: price * 2n })).wait();
  await (await contract.getFunction('cancelEvent')(1)).wait();
  await (await contract.connect(buyer).getFunction('claimRefund')(1, buyer.address)).wait();

  await client.connect();
  const source = client.db('nfticket_recovery_source').collection('events');
  const metadata = { scope, organizer: admin.address.toLowerCase(), metadataURI, metadataId: 'recovery-example', name: 'Recovery drill',
    description: 'Isolated metadata snapshot', location: 'Local test lab', image: '/images/tech.svg', category: 'Cộng đồng' };
  const expected = Array.from({ length: records }, (_, index) => index === 0 ? metadata : {
    ...metadata, metadataId: `recovery-draft-${index}`, metadataURI: `https://example.test/event/draft/${index}`,
    name: `Recovery draft ${index}`,
  });
  await source.insertMany(expected.map(row => ({ ...row })));
  const file = resolve(destination, 'snapshot.enc');
  const restoreStatusFile = resolve(destination, 'restore-status.json');
  const env = { ...process.env, NFTICKET_RESTORE_STATUS_FILE: restoreStatusFile, NODE_ENV: 'test', APP_ENV: 'test', PROJECT_ROOT: process.cwd(), CHAIN_ID: '31337', CONTRACT_VERSION: '2',
    DEPLOYMENT_FILE: manifest, RPC_URL: rpcUrl, MONGODB_URI: mongo.getUri('nfticket_recovery_source'), NFTICKET_RESTORE_MONGO_URI: mongo.getUri().replace(/\/$/, ''),
    NFTICKET_BACKUP_KEY: randomBytes(32).toString('hex'), NFTICKET_BACKUP_KEY_FILE: undefined };
  async function execute(script: string, args: string[], overrides: NodeJS.ProcessEnv = {}) {
    const startedAt = new Date().toISOString(), started = performance.now();
    try {
      const output = await run(process.execPath, ['--import', 'tsx', `scripts/${script}.ts`, ...args], { env: { ...env, ...overrides }, windowsHide: true, timeout: 90_000 });
      const result = JSON.parse(output.stdout.trim());
      steps.push({ script, args, startedAt, endedAt: new Date().toISOString(), durationMs: performance.now() - started, exitCode: 0, result });
      return result;
    } catch (error) {
      const e = error as { code?: number; stderr?: string };
      steps.push({ script, args, startedAt, endedAt: new Date().toISOString(), durationMs: performance.now() - started, exitCode: e.code, stderr: e.stderr });
      throw error;
    }
  }
  const backup = await execute('backup', [file]);
  assert.equal(backup.records, records);
  await execute('verify-backup', [file, scope]);
  await assert.rejects(execute('verify-backup', [file, `${scope}-other`]));
  await assert.rejects(execute('verify-backup', [file, scope], { NFTICKET_BACKUP_KEY: randomBytes(32).toString('hex') }));
  if (process.env.NFTICKET_RECOVERY_BACKUP_JOB === '1') {
    const spool = resolve(destination, 'scheduled-spool');
    const keyA = resolve(destination, 'key-fixture-a'), keyB = resolve(destination, 'key-fixture-b');
    await Promise.all([keyA, keyB].map(path => writeFile(path, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' })));
    const overrides = (keyPath: string, keyId: string) => ({ NFTICKET_BACKUP_KEY: undefined, NFTICKET_BACKUP_KEY_FILE: keyPath, NFTICKET_BACKUP_KEY_ID: keyId });
    const first = await execute('backup-job', [spool, scope], overrides(keyA, 'fixture-a'));
    assert.equal(first.status, 'verified');
    const second = await execute('backup-job', [spool, scope], overrides(keyB, 'fixture-b'));
    assert.equal(second.status, 'verified');
    const backupStatusFile = resolve(spool, '.status.json');
    const priorStatus = JSON.parse(await readFile(backupStatusFile, 'utf8'));
    assert.equal(priorStatus.status, 'success');
    const invalidKey = resolve(destination, 'invalid-key-fixture');
    await writeFile(invalidKey, 'fixture: invalid length', { flag: 'wx' });
    await assert.rejects(execute('backup-job', [spool, scope], overrides(invalidKey, 'invalid-fixture')));
    const failedStatus = JSON.parse(await readFile(backupStatusFile, 'utf8'));
    assert.equal(failedStatus.status, 'failed');
    assert.equal(failedStatus.lastSuccessAt, priorStatus.lastSuccessAt);
    const ids = (await readdir(spool)).filter(entry => /^[a-f0-9-]{36}$/.test(entry));
    assert.equal(ids.length, 2);
    for (const id of ids) {
      const directory = resolve(spool, id);
      const { keyId } = JSON.parse(await readFile(resolve(directory, 'verified.json'), 'utf8')) as { keyId: string };
      assert.ok(keyId === 'fixture-a' || keyId === 'fixture-b');
      const encrypted = resolve(directory, 'snapshot.enc');
      const [oldKey, wrongKey] = keyId === 'fixture-a' ? [keyA, keyB] : [keyB, keyA];
      await execute('verify-backup', [encrypted, scope], overrides(oldKey, keyId));
      await assert.rejects(execute('verify-backup', [encrypted, scope], overrides(wrongKey, keyId)));
    }
    await writeFile(resolve(spool, '.backup.lock'), 'fixture overlap', { flag: 'wx', mode: 0o600 });
    const overlap = await execute('backup-job', [spool, scope], overrides(keyB, 'fixture-b'));
    assert.equal(overlap.status, 'skipped-lock');
    const policy = selectRetainedBackups([
      { id: 'latest', createdAt: '2026-12-02T12:00:00.000Z', keyId: 'b' },
      { id: 'daily', createdAt: '2026-12-01T12:00:00.000Z', keyId: 'b' },
      { id: 'redundant', createdAt: '2026-12-01T01:00:00.000Z', keyId: 'a' },
      { id: 'weekly', createdAt: '2026-11-23T12:00:00.000Z', keyId: 'a' },
      { id: 'monthly', createdAt: '2026-10-12T12:00:00.000Z', keyId: 'a' },
      { id: 'expired', createdAt: '2026-09-30T12:00:00.000Z', keyId: 'a' },
    ], new Date('2026-12-02T20:00:00.000Z'));
    assert.deepEqual(policy.kept.map(row => row.id), ['latest', 'daily', 'weekly', 'monthly']);
    assert.deepEqual(policy.expired.map(row => row.id), ['redundant', 'expired']);
    const periodic = spawn(process.execPath, ['--import', 'tsx', 'scripts/backup-job.ts', resolve(destination, 'periodic-spool'), scope, '60'],
      { env: { ...env, ...overrides(keyB, 'fixture-b') }, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const stopped = once(periodic, 'close');
    const lines = createInterface({ input: periodic.stdout });
    const ticks: string[] = [];
    try {
      await new Promise<void>((complete, fail) => {
        const timer = setTimeout(() => fail(new Error('Did not receive two verified periodic backups')), 100_000);
        lines.on('line', message => {
          const event = JSON.parse(message) as { status: string; timestamp: string };
          if (event.status !== 'verified') return;
          ticks.push(event.timestamp);
          if (ticks.length === 2) { clearTimeout(timer); complete(); }
        });
        void stopped.then(() => { clearTimeout(timer); fail(new Error('Periodic backup exited early')); }, error => {
          clearTimeout(timer);
          fail(error);
        });
      });
      assert.ok(Date.parse(ticks[1]!) - Date.parse(ticks[0]!) >= 59_000);
    } finally {
      lines.close();
      periodic.kill();
      await stopped;
    }
    const periodicStatus = JSON.parse(await readFile(resolve(destination, 'periodic-spool', '.status.json'), 'utf8'));
    assert.equal(periodicStatus.status, 'success');
    results.backupJob = { verifiedSnapshots: ids.length, observedFailureMetricInput: true, observedSuccessMetricInput: true, rotatedKey: true, previousKeyStillVerifies: true, overlapSkipped: true,
      retentionPlanPassed: true, periodicTicks: ticks };
  }
  const bad = resolve(destination, 'corrupt.enc');
  await writeFile(bad, Buffer.concat([await readFile(file), Buffer.from('x')]), { flag: 'wx' });
  await writeFile(`${bad}.sha256`, await readFile(`${file}.sha256`), { flag: 'wx' });
  await assert.rejects(execute('restore', [bad, 'nfticket_restore_corrupt']));
  assert.equal(JSON.parse(await readFile(restoreStatusFile, 'utf8')).status, 'failed');
  await source.insertOne({ ...metadata, metadataId: 'after-snapshot' });
  const report = await execute('restore', [file, 'nfticket_restore_drill']);
  assert.equal(report.restored, records);
  assert.equal(report.linked, 1);
  const restoreStatus = JSON.parse(await readFile(restoreStatusFile, 'utf8'));
  assert.equal(restoreStatus.status, 'success');
  assert.ok(restoreStatus.lastSuccessAt > 0);
  results.restoreMetricInputVerified = true;
  await assert.rejects(execute('restore', [file, 'nfticket_restore_drill']));
  const db = client.db('nfticket_restore_drill');
  const restored = await db.collection('events').find().project({
    _id: 0, ...Object.fromEntries(Object.keys(metadata).map(key => [key, 1])),
  }).toArray();
  assert.deepEqual(new Map(restored.map(row => [row.metadataId, row])), new Map(expected.map(row => [row.metadataId, row])));
  assert.equal(await db.collection('transactionlogs').countDocuments({ type: 'TicketRefunded' }), 1);
  assert.equal(await db.collection('transactionlogs').countDocuments({ type: 'EventCancelled' }), 1);
  assert.equal(await db.collection('sessions').countDocuments(), 0);
  assert.equal(await source.countDocuments(), records + 1);
  results.restore = report;
  results.metadataRecords = records;
  results.metadataWrittenAfterSnapshot = 1;
  results.confirmedRefundsRestored = 1;
  results.status = 'PASS LOCAL';
} catch (error) {
  results.status = 'FAIL';
  throw error;
} finally {
  await writeFile(resolve(destination, 'recovery-drill.json'), JSON.stringify({ ...results, steps }, null, 2), { flag: 'wx' });
  provider.destroy();
  await client.close();
  await rpc.close();
  await mongo.stop();
}
