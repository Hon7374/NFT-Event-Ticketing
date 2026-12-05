import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import type { Store } from 'express-rate-limit';
import { ApiError } from '../utils/errors.js';

type Counter = { _id: string; hits: number; expiresAt: Date };
export const rateLimitCollection = 'rate_limit_windows';

export class MongoRateLimitStore implements Store {
  private windowMs = 0;
  readonly localKeys = false;
  readonly prefix: string;

  constructor(scope: string, bucket: string, private readonly failed?: () => void) {
    this.prefix = `${scope}:${bucket}:`;
  }

  init(options: { windowMs: number }) { this.windowMs = options.windowMs; }

  private id(key: string) {
    return createHash('sha256').update(this.prefix).update(key).digest('hex');
  }

  private collection() {
    const db = mongoose.connection.db;
    if (!db || mongoose.connection.readyState !== 1) throw new Error('Rate limit store disconnected');
    return db.collection<Counter>(rateLimitCollection);
  }

  async increment(key: string) {
    const expired = { $lte: [{ $ifNull: ['$expiresAt', new Date(0)] }, '$$NOW'] };
    try {
      const row = await this.collection().findOneAndUpdate({ _id: this.id(key) }, [{ $set: {
        hits: { $cond: [expired, 1, { $min: [{ $add: ['$hits', 1] }, Number.MAX_SAFE_INTEGER] }] },
        expiresAt: { $cond: [expired, { $add: ['$$NOW', this.windowMs] }, '$expiresAt'] },
      } }], { upsert: true, returnDocument: 'after', timeoutMS: 1500 });
      if (!row) throw new Error('Rate limit counter missing');
      return { totalHits: row.hits, resetTime: row.expiresAt };
    } catch {
      this.failed?.();
      throw new ApiError(503, 'RATE_LIMIT_STORE_UNAVAILABLE', 'Tạm thời không kiểm tra được hạn mức yêu cầu.');
    }
  }

  async decrement(key: string) {
    await this.collection().updateOne({ _id: this.id(key), hits: { $gt: 0 } }, { $inc: { hits: -1 } }, { timeoutMS: 1500 });
  }

  async resetKey(key: string) {
    await this.collection().deleteOne({ _id: this.id(key) }, { timeoutMS: 1500 });
  }
}
