import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoRateLimitStore } from '../src/services/mongo-rate-limit.js';
import { initModels } from '../src/models/index.js';

test('Mongo counters are atomic across stores, scope-isolated, self-resetting and fail closed', { timeout: 60_000 }, async () => {
  const db = await MongoMemoryServer.create({ binary: { version: '8.0.17' } });
  const uri = db.getUri('shared-limit');
  try {
    await mongoose.connect(uri);
    await initModels();
    const a = new MongoRateLimitStore('fixture', 'wallet');
    const b = new MongoRateLimitStore('fixture', 'wallet');
    const c = new MongoRateLimitStore('other deployment', 'wallet');
    for (const store of [a, b, c]) store.init({ windowMs: 1000 });
    const attempts = await Promise.all(Array.from({ length: 12 }, (_, i) => (i % 2 ? a : b).increment('qualified-wallet')));
    assert.deepEqual(attempts.map(row => row.totalHits).sort((x, y) => x - y), Array.from({ length: 12 }, (_, i) => i + 1));
    assert.equal((await c.increment('qualified-wallet')).totalHits, 1);
    assert.equal((await a.increment('second-qualified-wallet')).totalHits, 1);
    await delay(1050);
    assert.equal((await b.increment('qualified-wallet')).totalHits, 1);
    await mongoose.disconnect();
    await assert.rejects(a.increment('qualified-wallet'), { code: 'RATE_LIMIT_STORE_UNAVAILABLE' });
    await mongoose.connect(uri);
    assert.ok((await a.increment('qualified-wallet')).totalHits <= 2);
  } finally {
    await mongoose.disconnect();
    await db.stop();
  }
});
