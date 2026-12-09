import assert from 'node:assert/strict';
import { it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { ChainEvent } from '@nfticket/shared';
import { EventModel, initModels } from '../src/models/index.js';
import { EventService } from '../src/services/events.js';
import type { ChainService } from '../src/services/chain.js';
import { candidateGrams, eventSearchFields, eventSearchIndexName } from '../src/services/event-search-index.js';

it('uses a selective Mongo index and matches legacy substring results at the same block', { timeout: 60_000 }, async () => {
  const mongo = await MongoMemoryServer.create({ binary: { version: '8.0.17' } });
  try {
    await mongoose.connect(mongo.getUri('nfticket_search_test'));
    await initModels();
    const scope = 'index-fixture';
    const row = (id: number, name: string, deployment = scope) => ({
      scope: deployment, metadataId: `${deployment}-${id}`, eventId: String(id), metadataURI: `uri-${id}`, organizer: 'owner',
      name, description: 'Fixture', location: 'Lab', image: '/fixture', category: 'Công nghệ',
    });
    await EventModel.insertMany(Array.from({ length: 200 }, (_, index) => row(index + 1, `Noise ${index}`)));
    await EventModel.create(row(201, 'Một Đêm 🔬 rực rỡ'));
    await EventModel.create(row(202, 'Một Đêm 🔬 rực rỡ', 'unrelated'));
    await EventModel.collection.insertOne(row(202, 'Một Đêm 🔬 legacy'));
    let rpc = 0;
    const chain = {
      scope, provider: { getBlock: async () => ({ number: 7, hash: 'canonical', timestamp: 100 }) },
      contract: { getFunction: () => async () => 202n },
      event: async (id: string, block: number) => {
        assert.equal(block, 7);
        rpc++;
        return { eventId: id, organizer: 'owner', metadataURI: `uri-${id}`, active: true, saleStart: 1, saleEnd: 200, sold: 0, maxSupply: 10 } as ChainEvent;
      },
    } as unknown as ChainService;
    const old = new EventService(chain, false);
    const indexed = new EventService(chain, true);
    assert.deepEqual(await indexed.search('ĐÊM 🔬'), await old.search('ĐÊM 🔬'));
    assert.deepEqual((await indexed.search('🔬')).map(event => event.eventId), ['202', '201']);
    const linked = { scope, eventId: { $type: 'string' as const } };
    const legacyPlan = await EventModel.collection.find({ ...linked, searchIndexVersion: { $ne: 1 } })
      .hint(eventSearchIndexName).explain('executionStats');
    const gramPlan = await EventModel.collection.find({ ...linked, searchIndexVersion: 1, searchGrams: { $all: candidateGrams('đêm 🔬') } })
      .hint(eventSearchIndexName).explain('executionStats');
    const examined = Number(legacyPlan.executionStats.totalDocsExamined) + Number(gramPlan.executionStats.totalDocsExamined);
    assert.equal(examined, 2);
    console.log(JSON.stringify({ scopeDocuments: 202, examined, matched: 2 }));
    const beforeEdit = rpc;
    const edited = row(201, 'Updated name');
    await EventModel.updateOne({ scope, eventId: '201' }, { $set: { name: edited.name, ...eventSearchFields(edited) } });
    assert.deepEqual((await indexed.search('đêm 🔬')).map(event => event.eventId), ['202']);
    assert.equal(rpc - beforeEdit, 1);
    assert.deepEqual((await indexed.search('updated')).map(event => event.eventId), ['201']);
  } finally {
    await mongoose.disconnect();
    await mongo.stop();
  }
});
