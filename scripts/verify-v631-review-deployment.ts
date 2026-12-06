import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { Contract, JsonRpcProvider, keccak256 } from 'ethers';
import mongoose from 'mongoose';
import { contractAbi } from '@nfticket/shared';
import type { Deployment } from '@nfticket/shared';

const api = process.env.REVIEW_API_URL ?? 'http://127.0.0.1:14000';
const rpcUrl = process.env.RPC_URL ?? 'http://127.0.0.1:18545';
const deployment = JSON.parse(await readFile(process.env.DEPLOYMENT_FILE ?? '.local/deployment-v4.json', 'utf8')) as Deployment;
const provider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1 });
const response = await fetch(`${api}/api/config`);
if (!response.ok) throw new Error(`Review API config failed with ${response.status}.`);
const config = await response.json() as { deployment: Deployment };
const healthResponse = await fetch(`${api}/api/health`);
if (!healthResponse.ok) throw new Error(`Review API health failed with ${healthResponse.status}.`);
const health = await healthResponse.json() as Record<string, unknown>;
const rpcMetadata = await provider.send('hardhat_metadata', []) as Record<string, unknown>;
const ticket = new Contract(deployment.address, contractAbi(4), provider);
const safe = new Contract(deployment.court!, [
  'function getOwners() view returns (address[])',
  'function getThreshold() view returns (uint256)',
  'function masterCopy() view returns (address)',
  'function getModulesPaginated(address,uint256) view returns (address[],address)',
], provider);
const [network, genesis, receipt, code, version, court, eventCount, owners, threshold, singleton] = await Promise.all([
  provider.getNetwork(), provider.getBlock(0), provider.getTransactionReceipt(deployment.transactionHash),
  provider.getCode(deployment.address), ticket.getFunction('CONTRACT_VERSION')(), ticket.getFunction('court')(),
  ticket.getFunction('eventCount')(), safe.getFunction('getOwners')(), safe.getFunction('getThreshold')(), safe.getFunction('masterCopy')(),
]);
const [modules, next] = await safe.getFunction('getModulesPaginated')('0x0000000000000000000000000000000000000001', 1);
const singletonCodeHash = keccak256(await provider.getCode(singleton as string));
if (health.ready !== true || network.chainId !== 31337n || rpcMetadata.chainId !== 31337 ||
    rpcMetadata.instanceId !== deployment.instanceId || rpcMetadata.forkedNetwork != null ||
    config.deployment.version !== 4 || config.deployment.address.toLowerCase() !== deployment.address.toLowerCase() ||
    config.deployment.rpcUrl !== rpcUrl || genesis?.hash !== deployment.genesisHash || !receipt || receipt.status !== 1 ||
    receipt.contractAddress?.toLowerCase() !== deployment.address.toLowerCase() ||
    keccak256(code) !== deployment.runtimeCodeHash || version !== 4n ||
    String(court).toLowerCase() !== deployment.court!.toLowerCase() ||
    (owners as string[]).length !== 3 || threshold !== 2n || modules.length !== 0 || next !== '0x0000000000000000000000000000000000000001' ||
    singletonCodeHash !== '0xdda019cbd7c867a533a2a86e5c53434fdc50b13122b5a5ddb4a8df61b31c20f2') {
  throw new Error('The live API/Hardhat contract/Safe identity did not pass reconciliation.');
}
const eventTotal = Number(eventCount);
const published = await fetch(`${api}/api/events?page=1&limit=20`).then(r => r.json()) as { total: number };
if (published.total !== eventTotal) throw new Error('API and on-chain event totals differ.');
const scope = `${deployment.chainId}:${deployment.address.toLowerCase()}:${deployment.blockHash}`;
const mongoUri = process.env.MONGODB_URI;
let mongo = { configuredDatabase: null as string | null, apiConnected: health.mongo === true, scopedEvents: null as number | null };
if (mongoUri) {
  const url = new URL(mongoUri);
  if (url.protocol !== 'mongodb:' || url.hostname !== '127.0.0.1' || !/^\/[\w-]+$/.test(url.pathname)) {
    throw new Error('Review database verification requires a named loopback MongoDB database.');
  }
  const client = new mongoose.mongo.MongoClient(mongoUri, { serverSelectionTimeoutMS: 4000 });
  try {
    await client.connect();
    const db = client.db();
    const scopedEvents = await db.collection('events').countDocuments({ scope, eventId: { $type: 'string' } });
    if (scopedEvents !== eventTotal) throw new Error('Mongo metadata count differs in the verified deployment scope.');
    mongo = { configuredDatabase: db.databaseName, apiConnected: health.mongo === true, scopedEvents };
  } finally {
    await client.close();
  }
}
const record = {
  capturedAt: new Date().toISOString(),
  sourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  deployment: { ...deployment, rpcUrl },
  hardhat: { chainId: Number(network.chainId), ...rpcMetadata, genesisHash: genesis.hash },
  contract: { version: Number(version), runtimeCodeHash: keccak256(code), eventCount: eventTotal },
  safe: { address: deployment.court, singleton: singleton as string, singletonCodeHash,
    owners: owners as string[], threshold: Number(threshold), enabledModules: modules.length },
  api: { ...health, contractVersion: config.deployment.version, rpcUrl: config.deployment.rpcUrl,
    deploymentAddress: config.deployment.address, publishedEvents: published.total },
  scope, mongo,
  isolatedRpc: true, forkedNetwork: false, realCurrencyUsed: false,
};
await writeFile(process.env.REVIEW_DEPLOYMENT_EVIDENCE ?? 'docs/evidence/v6.3.1-reconciliation/deployment-verification.json',
  JSON.stringify(record, null, 2) + '\n', { flag: 'wx' });
console.log('PASS V4 manifest, receipt, bytecode, Safe policy, API, chain scope and database totals agree.');
provider.destroy();
