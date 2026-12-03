import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChainService } from '../src/services/chain.js';
import { reconcileEscrow } from '../src/services/escrow-reconcile.js';

function fixture(balance = 120n, liability = 120n, reorg = false) {
  let reads = 0;
  const provider = {
    getBlockNumber: async () => 28,
    getBlock: async (height: number) => {
      assert.equal(height, 28);
      return { number: height, hash: ++reads > 1 && reorg ? 'different' : 'canonical' };
    },
    getBalance: async (_address: string, height: number) => { assert.equal(height, 28); return balance; },
  };
  const contract = {
    getFunction: (name: string) => async (...args: unknown[]) => {
      assert.deepEqual(args.at(-1), { blockTag: 28 });
      if (name === 'eventCount') return 2n;
      if (name === 'totalLiability') return liability;
      assert.equal(name, 'getEventFinancials');
      return args[0] === 1 ? [100n, 70n, 30n, 0n, 0n] : [50n, 0n, 0n, 0n, 50n];
    },
  };
  return { provider, contract, deployment: { address: 'fixture', blockNumber: 3 } } as unknown as ChainService;
}

test('escrow reconciliation keeps refund reserves inside escrow, and checks the canonical block', async () => {
  assert.equal((await reconcileEscrow(fixture())).mismatch, false);
  const surplus = await reconcileEscrow(fixture(121n));
  assert.equal(surplus.mismatch, false);
  assert.equal(surplus.surplus, true);
  assert.equal((await reconcileEscrow(fixture(119n))).mismatch, true);
  assert.equal((await reconcileEscrow(fixture(120n, 119n))).mismatch, true);
  await assert.rejects(reconcileEscrow(fixture(120n, 120n, true)), /snapshot changed/);
});
