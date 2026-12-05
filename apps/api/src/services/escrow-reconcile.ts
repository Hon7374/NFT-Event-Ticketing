import type { ChainService } from './chain.js';
import { governancePhases } from '@nfticket/shared';
import { env } from '../config/index.js';

type Reconciliation = { blockNumber: number; blockHash: string; mismatch: boolean; surplus: boolean; sampledAt: number;
  pendingDisputes?: number; overdueDisputes?: number; eventsWithReserve?: number };

export async function reconcileEscrow(chain: ChainService, previous?: Reconciliation): Promise<Reconciliation> {
  const provider = chain.provider;
  const height = await provider.getBlockNumber() - env.CONFIRMATIONS + 1;
  const block = await provider.getBlock(height);
  if (!block?.hash || height < chain.deployment.blockNumber) throw new Error('No confirmed financial snapshot');
  if (previous?.blockHash === block.hash) return { ...previous, sampledAt: Date.now() };
  const blockTag = block.number;
  const [count, liability, balance] = await Promise.all([
    chain.contract.getFunction('eventCount')({ blockTag }) as Promise<bigint>,
    chain.contract.getFunction('totalLiability')({ blockTag }) as Promise<bigint>,
    provider.getBalance(chain.deployment.address, blockTag),
  ]);
  if (count > 2000n) throw new Error('Financial reconciliation event cap reached');
  let required = 0n;
  let pendingDisputes = 0, overdueDisputes = 0, eventsWithReserve = 0;
  for (let start = 1; start <= Number(count); start += 16) {
    const ids = Array.from({ length: Math.min(16, Number(count) - start + 1) }, (_, i) => start + i);
    const batch = await Promise.all(ids.map(id => chain.contract.getFunction('getEventFinancials')(id, { blockTag }) as Promise<readonly bigint[]>));
    for (const row of batch) required += row[1]! + row[4]!; // Escrow includes refund reserve. Withdrawable is separate.
    if (chain.deployment.version === 4) {
      const phases = await Promise.all(ids.map(id => chain.contract.getFunction('getGovernancePhase')(id, { blockTag }) as Promise<bigint>));
      const disputed = ids.filter((_, index) => governancePhases[Number(phases[index])] === 'DISPUTED');
      const deadlines = await Promise.all(disputed.map(id =>
        chain.contract.getFunction('disputeDeadlines')(id, { blockTag }) as Promise<[bigint, bigint]>));
      pendingDisputes += disputed.length;
      overdueDisputes += deadlines.filter(([, deadline]) => deadline <= BigInt(block.timestamp)).length;
      eventsWithReserve += phases.filter(phase => governancePhases[Number(phase)] === 'REFUND_AVAILABLE').length;
    }
  }
  if ((await provider.getBlock(blockTag))?.hash !== block.hash) throw new Error('Financial snapshot changed');
  return { blockNumber: blockTag, blockHash: block.hash, mismatch: liability !== required || balance < liability,
    surplus: balance > liability, sampledAt: Date.now(),
    ...(chain.deployment.version === 4 ? { pendingDisputes, overdueDisputes, eventsWithReserve } : {}) };
}

export function escrowMonitor(chain: ChainService) {
  let sample: Awaited<ReturnType<typeof reconcileEscrow>> | undefined;
  let failures = 0, available = false;
  let pending: Promise<void> | undefined;
  const active = env.ESCROW_RECONCILE_ENABLED && chain.isV2 && env.INDEXER_MODE !== 'reader';
  function poll() {
    if (!active || pending) return;
    pending = reconcileEscrow(chain, sample).then(value => {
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
        ...(sample.pendingDisputes !== undefined ? [
          `nfticket_governance_pending_events ${sample.pendingDisputes}`,
          `nfticket_governance_overdue_events ${sample.overdueDisputes}`,
          `nfticket_governance_events_with_reserve ${sample.eventsWithReserve}`,
        ] : []),
      ] : []),
    ] : [],
  };
}
