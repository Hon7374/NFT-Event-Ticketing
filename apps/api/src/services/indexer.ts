import { CheckinLogModel, CursorModel, EventModel, TransactionModel } from '../models/index.js';
import type { ChainService } from './chain.js';
import { ApiError } from '../utils/errors.js';
import { env } from '../config/index.js';

export class Indexer {
  private pending: Promise<void> | null = null;
  private checkUncommitted = true;
  lastError: string | null = null;
  constructor(readonly chain: ChainService) {}
  private stopped = false;
  get syncing() { return this.pending !== null; }
  async stop() {
    this.stopped = true;
    await this.pending;
  }
  sync() {
    if (this.stopped) return Promise.reject(new ApiError(503, 'SERVICE_DRAINING', 'API đang dừng.'));
    if (this.pending) return this.pending;
    this.pending = this.run().then(() => { this.lastError = null; }).catch((err: unknown) => { this.checkUncommitted = true; this.lastError = err instanceof Error ? err.message : 'Sync failed'; throw err; }).finally(() => { this.pending = null; });
    return this.pending;
  }
  private async run() {
    await this.chain.assertReady();
    const scope = this.chain.scope;
    const latest = await this.chain.provider.getBlockNumber();
    const end = latest - env.CONFIRMATIONS + 1;
    let cursor = await CursorModel.findOne({ scope }).lean();
    const cursorBlock = cursor && await this.chain.provider.getBlock(cursor.blockNumber);
    const partial = this.checkUncommitted && await TransactionModel.exists({ scope, blockNumber: { $gt: cursor?.blockNumber ?? -1 } });
    // With no cursor even a residual metadata link can belong to an interrupted rebuild.
    const dangling = !cursor && this.checkUncommitted && !partial && (
      await EventModel.exists({ scope, eventId: { $type: 'string' } }) ||
      await CheckinLogModel.exists({ scope, transactionHash: { $exists: true } })
    );
    if (partial || dangling || (cursor && cursorBlock?.hash !== cursor.blockHash)) {
      await this.clearProjections();
      cursor = null;
    }
    this.checkUncommitted = false;
    let from = cursor ? cursor.blockNumber + 1 : this.chain.deployment.blockNumber;
    let previousHash = cursor?.blockHash;
    while (from <= end) {
      const to = Math.min(from + 499, end);
      const boundary = await this.chain.provider.getBlock(to);
      if (!boundary?.hash) throw new Error('Missing block before sync');
      if (previousHash && (await this.chain.provider.getBlock(from - 1))?.hash !== previousHash) {
        await this.clearProjections();
        throw new Error('Committed prefix changed during sync.');
      }
      const logs = await this.chain.provider.getLogs({ address: this.chain.deployment.address, fromBlock: from, toBlock: to });
      for (const log of logs) {
        const parsed = this.chain.contract.interface.parseLog(log);
        if (!parsed) continue;
        const args = parsed.args;
        const eventId = args.eventId !== undefined ? String(args.eventId) : undefined;
        const tokenId = args.tokenId !== undefined ? String(args.tokenId) : undefined;
        const identity = { scope, transactionHash: log.transactionHash, logIndex: log.index };
        const payload: Record<string, string> = {};
        parsed.fragment.inputs.forEach((input, i) => { payload[input.name] = String(args[i]); });
        await TransactionModel.updateOne(identity, { $setOnInsert: { ...identity, blockNumber: log.blockNumber, blockHash: log.blockHash, type: parsed.name, eventId, tokenId, buyer: args.buyer ? String(args.buyer).toLowerCase() : undefined, quantity: args.quantity !== undefined ? Number(args.quantity) : undefined, totalPaid: args.totalPaid !== undefined ? String(args.totalPaid) : undefined, payload } }, { upsert: true });
        if (parsed.name === 'EventCreated') {
          await EventModel.updateOne({ scope, metadataURI: String(args.metadataURI), organizer: String(args.organizer).toLowerCase() }, { $set: { eventId, createdTx: log.transactionHash } });
        }
        if (parsed.name === 'TicketCheckedIn') {
          await CheckinLogModel.updateOne(identity, { $setOnInsert: { ...identity, blockNumber: log.blockNumber, tokenId, eventId, staff: String(args.staff).toLowerCase(), result: 'confirmed' } }, { upsert: true });
        }
      }
      const block = await this.chain.provider.getBlock(to);
      if (!block?.hash || block.hash !== boundary.hash) {
        // A reorg during this batch must not leave projections tied to orphaned logs.
        await this.clearProjections();
        throw new Error('Chain changed during sync; projections will be rebuilt.');
      }
      await CursorModel.updateOne({ scope }, { $set: { scope, blockNumber: to, blockHash: block.hash } }, { upsert: true });
      previousHash = block.hash;
      from = to + 1;
    }
  }
  private async clearProjections() {
    const scope = this.chain.scope;
    // Invalidate the cursor first. Transaction rows remain the recovery marker
    // until every dependent projection has been cleared.
    await CursorModel.deleteOne({ scope });
    await EventModel.updateMany({ scope }, { $unset: { eventId: 1, createdTx: 1 } });
    await CheckinLogModel.deleteMany({ scope, transactionHash: { $exists: true } });
    await TransactionModel.deleteMany({ scope });
  }
}
