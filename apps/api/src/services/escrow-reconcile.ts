import type { ChainService } from './chain.js';
import { env } from '../config/index.js';

export async function reconcileEscrow(chain: ChainService) {
  const provider = chain.provider;
  const height = await provider.getBlockNumber() - env.CONFIRMATIONS + 1;
  const block = await provider.getBlock(height);
  if (!block?.hash || height < chain.deployment.blockNumber) throw new Error('No confirmed financial snapshot');
  const blockTag = block.number;
  const [count, liability, balance] = await Promise.all([
    chain.contract.getFunction('eventCount')({ blockTag }) as Promise<bigint>,
    chain.contract.getFunction('totalLiability')({ blockTag }) as Promise<bigint>,
    provider.getBalance(chain.deployment.address, blockTag),
  ]);
  if (count > 2000n) throw new Error('Financial reconciliation event cap reached');
  let required = 0n;
  for (let start = 1; start <= Number(count); start += 16) {
    const ids = Array.from({ length: Math.min(16, Number(count) - start + 1) }, (_, i) => start + i);
    const batch = await Promise.all(ids.map(id => chain.contract.getFunction('getEventFinancials')(id, { blockTag }) as Promise<readonly bigint[]>));
    for (const row of batch) required += row[1]! + row[4]!; // Escrow includes refund reserve. Withdrawable is separate.
  }
  if ((await provider.getBlock(blockTag))?.hash !== block.hash) throw new Error('Financial snapshot changed');
  return { blockNumber: blockTag, mismatch: liability !== required || balance < liability,
    surplus: balance > liability, sampledAt: Date.now() };
}

export function escrowMonitor(chain: ChainService) {
  let sample: Awaited<ReturnType<typeof reconcileEscrow>> | undefined;
  let failures = 0, available = false;
  let pending: Promise<void> | undefined;
  const active = env.ESCROW_RECONCILE_ENABLED && chain.isV2 && env.INDEXER_MODE !== 'reader';
  function poll() {
    if (!active || pending) return;
    pending = reconcileEscrow(chain).then(value => {
      sample = value;
      available = true;
    }, () => {
      available = false;
      failures++;
    }).finally(() => { pending = undefined; });
  }
  return {
    poll,
    stop: () => pending,
    metrics: () => active ? [
      `nfticket_escrow_reconciliation_available ${Number(available)}`,
      `nfticket_escrow_reconciliation_failures_total ${failures}`,
      ...(available && sample ? [
        `nfticket_escrow_reconciliation_mismatch ${Number(sample.mismatch)}`,
        `nfticket_escrow_reconciliation_surplus ${Number(sample.surplus)}`,
        `nfticket_escrow_reconciliation_block ${sample.blockNumber}`,
        `nfticket_escrow_reconciliation_unixtime ${sample.sampledAt / 1000}`,
      ] : []),
    ] : [],
  };
}
