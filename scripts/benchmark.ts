import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { cpus, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createTestRpc } from '../packages/contracts/test-rpc.js';
import { Contract, ContractFactory, JsonRpcProvider, keccak256 } from 'ethers';
import { deployLocalDisputeSafe } from '../packages/contracts/scripts/local-safe.js';
import { checkinTypes, proofDomain, type Deployment } from '@nfticket/shared';

process.env.NODE_ENV = 'test';
const { createApp } = await import('../apps/api/src/app.js');
const { ChainService } = await import('../apps/api/src/services/chain.js');
const { EventModel, initModels } = await import('../apps/api/src/models/index.js');
const label = process.argv.find(argument => argument.startsWith('--label='))?.slice(8) ?? 'sample';
const version = process.argv.includes('--v4') ? 4 : process.argv.includes('--v3') ? 3 : process.argv.includes('--v2') ? 2 : 1;
const escrow = version >= 2;
const eventCount = Number(process.env.NFTICKET_BENCH_EVENTS ?? 41);
assert.ok(Number.isInteger(eventCount) && eventCount >= 1 && eventCount <= 10000);
if (!/^[a-z0-9-]+$/i.test(label)) throw Error('Invalid benchmark label');
const output = resolve(process.env.NFTICKET_EVIDENCE_DIR ?? '.local/benchmarks');
await mkdir(output, { recursive: true });
const startedAt = new Date().toISOString();
const mongo = await MongoMemoryServer.create({ binary: { version: '8.0.17', downloadDir: resolve('.cache/mongodb') } });
const server = await createTestRpc();
const address = await server.listen();
const rpcUrl = `http://127.0.0.1:${address.port}`;
const provider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1 });
let chain: InstanceType<typeof ChainService> | undefined;
try {
  await mongoose.connect(mongo.getUri('nfticket_benchmark')); await initModels();
  const admin = await provider.getSigner(0), buyer = await provider.getSigner(1), staff = await provider.getSigner(2);
  const contractName = version === 1 ? 'EventTicketNFT' : `EventTicketNFTV${version}`;
  const artifact = JSON.parse(await readFile(`packages/contracts/artifacts/contracts/${contractName}.sol/${contractName}.json`, 'utf8')) as { abi: ConstructorParameters<typeof ContractFactory>[0]; bytecode: string };
  const court = version === 4 ? await deployLocalDisputeSafe(admin,
    await Promise.all([6, 7, 8].map(async index => (await provider.getSigner(index)).address))) : null;
  const deployed = await new ContractFactory(artifact.abi, artifact.bytecode, admin)
    .deploy(admin.address, ...(court ? [await court.getAddress()] : []));
  await deployed.waitForDeployment(); const deployReceipt = (await deployed.deploymentTransaction()!.wait())!;
  const deployment: Deployment = { version, address: await deployed.getAddress(), chainId: 31337, blockNumber: deployReceipt.blockNumber,
    blockHash: deployReceipt.blockHash, transactionHash: deployReceipt.hash, genesisHash: (await provider.getBlock(0))!.hash!, admin: await admin.getAddress(), rpcUrl, name: 'Isolated benchmark', explorer: null,
    ...(court ? { court: await court.getAddress(), instanceId: (await provider.send('hardhat_metadata', [])).instanceId,
      runtimeCodeHash: keccak256(await provider.getCode(await deployed.getAddress())) } : {}) };
  const contract = new Contract(deployment.address, artifact.abi, admin), now = (await provider.getBlock('latest'))!.timestamp;
  let createGas = 0n, createHashValue = '';
  const eventArgs = (index: number) => [10n ** 15n, 50, ...(version >= 3 ? [20] : []), now - 60, now + 1800,
    now + (escrow && index === 2 ? 7200 : 2100), now + 10000, `https://example.test/benchmark/${index}`];
  const metadataRow = (index: number) => ({
    scope: `31337:${deployment.address.toLowerCase()}:${deployment.blockHash}`, eventId: String(index),
    metadataId: `benchmark-${index}`, metadataURI: `https://example.test/benchmark/${index}`,
    organizer: deployment.admin.toLowerCase(), name: `EPU benchmark ${index}`, description: 'Isolated measured fixture',
    location: 'EPU lab', category: 'Công nghệ', image: '/images/tech.svg',
  });
  if (eventCount > 1000) {
    // Batch only fixture provisioning. Every event still has an EVM receipt and canonical ID.
    let nonce = await provider.getTransactionCount(admin.address);
    await provider.send('evm_setAutomine', [false]);
    try {
      for (let start = 1; start <= eventCount; start += 40) {
        const ids = Array.from({ length: Math.min(40, eventCount - start + 1) }, (_, i) => start + i);
        const hashes = await Promise.all(ids.map(id => provider.send('eth_sendTransaction', [{
          from: admin.address, to: deployment.address, nonce: '0x' + (nonce++).toString(16), gas: '0x7a120',
          data: contract.interface.encodeFunctionData('createEvent', eventArgs(id)),
        }]) as Promise<string>));
        await provider.send('evm_mine', []);
        const receipts = await Promise.all(hashes.map(hash => provider.getTransactionReceipt(hash)));
        assert.ok(receipts.every(receipt => receipt?.status === 1), `Event fixture batch starting at ${start} failed`);
        if (start === 1) { createGas = receipts[0]!.gasUsed; createHashValue = receipts[0]!.hash; }
        await EventModel.insertMany(ids.map(metadataRow));
        if (start % 1000 === 1) console.log(JSON.stringify({ phase: 'provisioning', events: ids.at(-1) }));
      }
    } finally { await provider.send('evm_setAutomine', [true]); }
  } else {
    for (let index = 1; index <= eventCount; index++) {
      const receipt = (await (await contract.getFunction('createEvent')(...eventArgs(index))).wait())!;
      if (index === 1) { createGas = receipt.gasUsed; createHashValue = receipt.hash; }
      await EventModel.create(metadataRow(index));
    }
  }
  assert.equal(await contract.getFunction('eventCount')(), BigInt(eventCount));
  await (await contract.connect(buyer).getFunction('buyTicket')(1, 10, { value: 10n ** 16n })).wait();
  await (await contract.connect(buyer).getFunction('buyTicket')(1, 2, { value: 2n * 10n ** 15n })).wait();
  chain = new ChainService(deployment, rpcUrl);
  const { app, indexer } = createApp(chain);
  let measuring = false, rpcCounts: Record<string, number> = {}, dbCounts: Record<string, number> = {};
  chain.provider.on('debug', (event: { action: string; payload?: { method: string } | { method: string }[] }) => {
    if (!measuring || event.action !== 'sendRpcPayload' || !event.payload) return;
    for (const payload of Array.isArray(event.payload) ? event.payload : [event.payload]) rpcCounts[payload.method] = (rpcCounts[payload.method] ?? 0) + 1;
  });
  mongoose.set('debug', (collection: string, method: string) => { if (measuring) dbCounts[`${collection}.${method}`] = (dbCounts[`${collection}.${method}`] ?? 0) + 1; });
  const workloads = [
    { name: 'events-page-2-limit-12', path: '/api/events?page=2&limit=12', expectedIds: Array.from({ length: Math.max(0, Math.min(12, eventCount - 12)) }, (_, index) => String(eventCount - 12 - index)), total: eventCount },
    { name: 'owner-12-same-event', path: `/api/tickets/owner/${(await buyer.getAddress()).toLowerCase()}?limit=12`, expectedIds: Array.from({ length: 12 }, (_, index) => String(index + 1)), total: 12 },
  ];
  const results = [];
  for (const workload of workloads) {
    for (let index = 0; index < 2; index++) await request(app).get(workload.path).expect(200);
    const samples = [];
    let responseFingerprint = '';
    for (let index = 0; index < 10; index++) {
      rpcCounts = {}; dbCounts = {}; measuring = true;
      const start = performance.now();
      const response = await request(app).get(workload.path).expect(200);
      const elapsedMs = performance.now() - start;
      measuring = false;
      const items = response.body.items as Array<{ eventId: string; tokenId?: string }>;
      assert.equal(response.body.total, workload.total);
      assert.deepEqual(items.map(item => workload.name.startsWith('events') ? item.eventId : item.tokenId), workload.expectedIds);
      const projection = items.map(item => workload.name.startsWith('events') ? { eventId: item.eventId } : { tokenId: item.tokenId, eventId: item.eventId });
      responseFingerprint = createHash('sha256').update(JSON.stringify({ total: response.body.total, items: projection })).digest('hex');
      samples.push({ elapsedMs, rpcRequests: Object.values(rpcCounts).reduce((a, b) => a + b, 0), rpcMethods: { ...rpcCounts }, mongoQueries: { ...dbCounts } });
    }
    const sorted = samples.map(sample => sample.elapsedMs).sort((a, b) => a - b);
    results.push({ workload: workload.name, samples, p50Ms: sorted[4], p95Ms: sorted[9], sequentialRequestsPerSecond: 1000 * samples.length / sorted.reduce((a, b) => a + b, 0), rssBytes: process.memoryUsage().rss, responseFingerprint });
  }
  measuring = false;
  const purchase = (await (await contract.connect(buyer).getFunction('buyTicket')(1, 1, { value: 10n ** 15n })).wait())!;
  await (await contract.getFunction('setCheckinStaff')(1, await staff.getAddress(), true)).wait();
  const message = { tokenId: 13, eventId: 1, nonce: 0, deadline: Math.max((await provider.getBlock('latest'))!.timestamp, Math.floor(Date.now()/1000)) + 90 };
  const signature = await buyer.signTypedData(proofDomain(31337, deployment.address, version), checkinTypes, message);
  const submittedAt = performance.now();
  const transaction = await contract.connect(staff).getFunction('checkInWithProof')(13, 1, 0, message.deadline, signature);
  const acceptedAt = performance.now();
  const checkin = (await transaction.wait())!;
  const confirmedAt = performance.now();
  await indexer.sync();
  const indexedAt = performance.now();
  let refundGas: string | undefined;
  if (escrow && eventCount > 1) {
    await (await contract.connect(buyer).getFunction('buyTicket')(2, 1, { value: 10n ** 15n })).wait();
    await (await contract.getFunction('cancelEvent')(2)).wait();
    const refund = (await (await contract.connect(buyer).getFunction('claimRefund')(14, buyer.address)).wait())!;
    refundGas = String(refund.gasUsed);
    await indexer.sync();
  }
  if (process.env.NFTICKET_BENCH_LOAD === '1') {
    const { measureLoad } = await import('./load-benchmark.js');
    await measureLoad(chain, admin, buyer, staff, eventCount, output, label);
  }
  if (escrow) {
    await provider.send('evm_setNextBlockTimestamp', [now + 10001 + (version === 4 ? 3 * 86400 : 0)]);
    await provider.send('evm_mine', []);
    await (await contract.getFunction('finalizeEvent')(1)).wait();
  }
  const withdraw = (await (await contract.getFunction('withdrawEventRevenue')(1, deployment.admin)).wait())!;
  if (escrow) {
    assert.equal(await contract.getFunction('totalLiability')(), 0n);
    assert.equal(await provider.getBalance(deployment.address), 0n);
  }
  const versionArg = version === 1 ? '' : ` --v${version}`;
  const result = { label, startedAt, endedAt: new Date().toISOString(), command: `${process.env.npm_lifecycle_event === 'benchmark' ? 'npm run benchmark --' : 'node --import tsx scripts/benchmark.ts'}${versionArg} --label=${label}`,
    environment: { node: process.version, platform: process.platform, cpu: cpus()[0]?.model, logicalCPUs: cpus().length, ramBytes: totalmem(), network: 'Loopback RPC and real MongoDB; no throttling', fixtures: `${eventCount} real on-chain events, 12 owned NFTs for measured queries`, warmupsPerWorkload: 2, measuredRunsPerWorkload: 10 },
    checkinTimingMs: { submit: acceptedAt-submittedAt, waitForReceipt: confirmedAt-acceptedAt, syncIncludingBacklog: indexedAt-confirmedAt },
    results, gas: { scope: 'Actual gasUsed from isolated EVM receipts, not mainnet cost or gas optimization claim', createEvent: { gasUsed: String(createGas), hash: createHashValue }, buyAndMintOne: { gasUsed: String(purchase.gasUsed), hash: purchase.hash }, checkin: { gasUsed: String(checkin.gasUsed), hash: checkin.hash }, withdraw: { gasUsed: String(withdraw.gasUsed), hash: withdraw.hash } },
    contractVersion: version, refundGas, originalMongoAndBlockchainUntouched: true, passed: true };
  await writeFile(resolve(output, `api-${label}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ label, results: results.map(item => ({ workload: item.workload, p50Ms: item.p50Ms, rpcRequests: item.samples[0]?.rpcRequests, mongoQueries: item.samples[0]?.mongoQueries, responseFingerprint: item.responseFingerprint })), passed: true }));
} finally {
  chain?.provider.destroy(); provider.destroy(); await server.close(); await mongoose.disconnect(); await mongo.stop();
}
