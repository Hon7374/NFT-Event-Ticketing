import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { ContractFactory, JsonRpcProvider, parseEther } from 'ethers';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createTestRpc } from '../packages/contracts/test-rpc.js';
import mongoose from 'mongoose';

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
  const env = { ...process.env, NODE_ENV: 'test', APP_ENV: 'test', PROJECT_ROOT: process.cwd(), CHAIN_ID: '31337', CONTRACT_VERSION: '2',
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
  const bad = resolve(destination, 'corrupt.enc');
  await writeFile(bad, Buffer.concat([await readFile(file), Buffer.from('x')]), { flag: 'wx' });
  await writeFile(`${bad}.sha256`, await readFile(`${file}.sha256`), { flag: 'wx' });
  await assert.rejects(execute('restore', [bad, 'nfticket_restore_corrupt']));
  await source.insertOne({ ...metadata, metadataId: 'after-snapshot' });
  const report = await execute('restore', [file, 'nfticket_restore_drill']);
  assert.equal(report.restored, records);
  assert.equal(report.linked, 1);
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
