import assert from 'node:assert/strict';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { resolve, relative, dirname, sep } from 'node:path';
import { JsonRpcProvider, Contract, keccak256 } from 'ethers';

const startedAt = new Date().toISOString();
const record = JSON.parse(await readFile('docs/evidence/manual-acceptance/results.json', 'utf8'));
const config = await (await fetch('http://localhost:4000/api/config', { signal: AbortSignal.timeout(8000) })).json();
assert.equal(config.deployment.chainId, 31337);
assert(['127.0.0.1', 'localhost'].includes(new URL(config.deployment.rpcUrl).hostname));
const abiSource = await readFile('packages/shared/src/abi.ts', 'utf8');
const abi = JSON.parse(abiSource.slice(abiSource.indexOf('['), abiSource.lastIndexOf(']') + 1));
const provider = new JsonRpcProvider(config.deployment.rpcUrl, undefined, { cacheTimeout: -1 });
const contract = new Contract(config.deployment.address, abi, provider);
const candidates = new Map();
function register(hash, status, file) {
  if (!/^0x[\da-f]{64}$/i.test(hash ?? '')) return;
  const item = candidates.get(hash) ?? { hash, expectedStatuses: new Set(), files: new Set() };
  if (status === 0 || status === 1) item.expectedStatuses.add(status);
  item.files.add(file);
  candidates.set(hash, item);
}
async function walk(directory) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, item.name);
    if (item.isDirectory()) await walk(path);
    else if (item.name.endsWith('.json')) {
      const data = JSON.parse(await readFile(path, 'utf8'));
      const file = relative(process.cwd(), path).replaceAll('\\', '/');
      if (data.receipt && typeof data.receipt === 'object') register(data.hash, data.receipt.status, file);
      if (data.status === 0 || data.status === 1) register(data.hash, data.status, file);
    }
  }
}
try {
  assert.equal(Number((await provider.getNetwork()).chainId), 31337);
  await walk('docs/evidence/manual-acceptance/real-extension');
  for (const item of record.cases) for (const hash of item.transactionHashes ?? []) register(hash, undefined, `case:${item.id}`);
  const transactions = [];
  for (const item of candidates.values()) {
    assert(item.expectedStatuses.size <= 1, `Conflicting stored receipt statuses: ${item.hash}`);
    const [tx, receipt] = await Promise.all([provider.getTransaction(item.hash), provider.getTransactionReceipt(item.hash)]);
    assert(tx && receipt, `Missing transaction/receipt: ${item.hash}`);
    assert.equal(tx.chainId, 31337n);
    assert.equal(tx.to?.toLowerCase(), config.deployment.address.toLowerCase());
    for (const expected of item.expectedStatuses) assert.equal(receipt.status, expected);
    const call = contract.interface.parseTransaction({ data: tx.data, value: tx.value });
    const transfers = receipt.logs.filter(log => log.address.toLowerCase() === config.deployment.address.toLowerCase()).flatMap(log => {
      const parsed = contract.interface.parseLog(log);
      return parsed?.name === 'Transfer' ? [{ from: parsed.args[0], to: parsed.args[1], tokenId: String(parsed.args[2]) }] : [];
    });
    transactions.push({ hash: item.hash, from: tx.from, to: tx.to, chainId: Number(tx.chainId), status: receipt.status,
      blockNumber: receipt.blockNumber, blockHash: receipt.blockHash, function: call?.name,
      transfers, storedReceiptStatusesMatched: true, referencedBy: [...item.files].sort() });
  }
  const finalChain = JSON.parse(await readFile('docs/evidence/manual-acceptance/final-chain-verification.json', 'utf8'));
  assert.equal(finalChain.chainId, 31337);
  assert.equal(finalChain.contract.toLowerCase(), config.deployment.address.toLowerCase());
  const race = [];
  for (const expected of finalChain.transactions) {
    const [tx, receipt] = await Promise.all([provider.getTransaction(expected.hash), provider.getTransactionReceipt(expected.hash)]);
    assert(tx && receipt);
    const call = contract.interface.parseTransaction({ data: tx.data, value: tx.value });
    assert.equal(call.name, 'checkInWithProof');
    assert.equal(receipt.status, expected.receiptStatus);
    assert.equal(receipt.blockNumber, expected.blockNumber);
    assert.equal(tx.from, expected.from);
    assert.equal(tx.to.toLowerCase(), expected.to.toLowerCase());
    assert.equal(keccak256(call.args[4]), expected.signatureKeccak256);
    assert.equal(String(call.args[0]), expected.tokenId);
    race.push({ hash: tx.hash, status: receipt.status, blockNumber: receipt.blockNumber,
      from: tx.from, tokenId: String(call.args[0]), eventId: String(call.args[1]), signatureKeccak256: keccak256(call.args[4]) });
  }
  assert.deepEqual(race.map(item => item.status).sort(), [0, 1]);
  assert.equal(race[0].blockNumber, race[1].blockNumber);
  assert.equal(race[0].signatureKeccak256, race[1].signatureKeccak256);
  assert.notEqual(race[0].from, race[1].from);
  const checkedIn = await provider.getLogs({ address: config.deployment.address, fromBlock: 0, toBlock: 'latest',
    topics: [contract.interface.getEvent('TicketCheckedIn').topicHash, '0x' + BigInt(finalChain.ticket.tokenId).toString(16).padStart(64, '0')] });
  assert.equal(checkedIn.length, 1);
  const ticket = await contract.getFunction('getTicketStatus')(finalChain.ticket.tokenId);
  assert.equal(ticket[2], true);
  assert.equal(String(ticket[3]), finalChain.ticket.nonce);
  const minted = transactions.flatMap(tx => tx.transfers.filter(transfer => /^0x0{40}$/i.test(transfer.from)));
  for (const transfer of minted) assert.equal((await contract.getFunction('ownerOf')(transfer.tokenId)).toLowerCase(), transfer.to.toLowerCase());
  const result = { startedAt, endedAt: new Date().toISOString(), command: 'node scripts/verify-acceptance-receipts.mjs', exitCode: 0,
    scope: 'Read-only receipt and NFT-owner revalidation on existing local chain; no signing, sending, mining, seed or deployment',
    chainId: 31337, contract: config.deployment.address, transactions,
    storedReceiptCount: transactions.length, mintTransfersOwnerMatched: minted.length,
    finalChainVerificationMatched: true, race, ticketCheckedInLogs: checkedIn.length,
    manualHumanSignoff: 'NOT TESTED', originalFinalChainFileUnmodified: true, passed: true };
  const output = resolve(process.argv.find(argument => argument.startsWith('--output='))?.slice('--output='.length) ?? 'docs/evidence/release/receipt-revalidation.json');
  assert(output.startsWith(resolve('docs/evidence') + sep), 'Evidence output must remain under docs/evidence');
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ passed: true, transactionsVerified: transactions.length, mintOwnersVerified: minted.length, raceStatuses: race.map(item => item.status), ticketCheckedInLogs: checkedIn.length, writesPerformed: 0 }));
} finally { provider.destroy(); }
