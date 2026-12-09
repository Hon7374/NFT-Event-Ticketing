import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { CheckinLogModel, CursorModel, EventModel, TransactionModel } from '../models/index.js';
import type { ChainService } from './chain.js';
import { ApiError } from '../utils/errors.js';
import { env } from '../config/index.js';
import { setTimeout as delay } from 'node:timers/promises';

export const indexerWriterCollection = 'indexer_writer_ownership';
const durable = { w: 'majority', journal: true } as const;

export class Indexer {
  private pending: Promise<void> | null = null;
  private checkUncommitted = true;
  lastError: string | null = null;
  lastSuccessAt = 0;
  confirmedHead = 0;
  cursorHeight = 0;
  rebuilds = 0;
  failures = 0;
  consecutiveFailures = 0;
  constructor(readonly chain: ChainService, readonly reader = false) {}
  private stopped = false;
  get syncing() { return this.pending !== null; }
  async stop() {
    this.stopped = true;
    await this.pending;
  }
  sync() {
    if (this.stopped) return Promise.reject(new ApiError(503, 'SERVICE_DRAINING', 'API đang dừng.'));
    if (this.pending) return this.pending;
    this.pending = (this.reader ? this.waitForWriter() : this.syncAsWriter())
      .then(() => { this.lastError = null; this.consecutiveFailures = 0; this.lastSuccessAt = Date.now(); })
      .catch((err: unknown) => { this.failures++; this.consecutiveFailures++; this.checkUncommitted = true; this.lastError = 'INDEXER_SYNC_FAILED'; throw err; })
      .finally(() => { this.pending = null; });
    return this.pending;
  }
  private async waitForWriter() {
    await this.chain.assertReady();
    const target = await this.chain.provider.getBlockNumber() - env.CONFIRMATIONS + 1;
    this.confirmedHead = target;
    if (target < this.chain.deployment.blockNumber) return;
    const deadline = Date.now() + 4500;
    do {
      const cursor = await CursorModel.findOne({ scope: this.chain.scope }).lean();
      this.cursorHeight = cursor?.blockNumber ?? 0;
      if (cursor && cursor.blockNumber >= target && (await this.chain.provider.getBlock(cursor.blockNumber))?.hash === cursor.blockHash) return;
      await delay(150);
    } while (!this.stopped && Date.now() < deadline);
    throw new ApiError(503, 'INDEXER_NOT_READY', 'Dữ liệu tổng hợp đang chờ tiến trình đồng bộ.');
  }

  private async syncAsWriter() {
    const db = mongoose.connection.db;
    if (!db) throw new Error('MongoDB is unavailable for indexer ownership.');
    const collection = db.collection<{ _id: string; owner: string; acquiredAt: Date }>(indexerWriterCollection);
    const key = { _id: this.chain.scope, owner: randomUUID() };
    try {
      await collection.insertOne({ ...key, acquiredAt: new Date() }, { writeConcern: durable });
    } catch (error: unknown) {
      if ((error as { code?: number }).code !== 11000) throw error;
      // No automatic takeover. A paused writer may still have write operations
      // in progress even when every network probe fails.
      return this.waitForWriter();
    }
    try {
      await this.run();
    } finally {
      await collection.deleteOne(key, { writeConcern: durable });
    }
  }

  private async run() {
    await this.chain.assertReady();
    const scope = this.chain.scope;
    const latest = await this.chain.provider.getBlockNumber();
    const end = latest - env.CONFIRMATIONS + 1;
    this.confirmedHead = end;
    let cursor = await CursorModel.findOne({ scope }).lean();
    this.cursorHeight = cursor?.blockNumber ?? 0;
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
      for (const log of logs.sort((a, b) => a.blockNumber - b.blockNumber || a.index - b.index)) {
        const parsed = this.chain.contract.interface.parseLog(log);
        if (!parsed) continue;
        const args = parsed.args;
        const eventId = args.eventId !== undefined ? String(args.eventId) : undefined;
        const tokenId = args.tokenId !== undefined ? String(args.tokenId) : undefined;
        const identity = { scope, transactionHash: log.transactionHash, logIndex: log.index };
        const payload: Record<string, string> = {};
        parsed.fragment.inputs.forEach((input, i) => {
          const value = String(args[i]);
          payload[input.name] = parsed.name === 'TicketRefunded' && input.name === 'owner' ? value.toLowerCase() : value;
        });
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
      this.cursorHeight = to;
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
    this.cursorHeight = 0;
    this.rebuilds++;
  }
}
