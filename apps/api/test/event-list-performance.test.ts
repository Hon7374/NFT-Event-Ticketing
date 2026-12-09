import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventService } from '../src/services/events.js';
import type { ChainService } from '../src/services/chain.js';
import type { ChainEvent, EventView } from '@nfticket/shared';

describe('EventService list uses a consistent block timestamp', () => {
  it('shares concurrent RPC reads at the same block and fetches metadata per request', async () => {
    let countCalls = 0;
    let hash = 'head';
    const observed: Array<{ id: string; block?: number }> = [];
    const chain = {
      provider: { getBlock: async () => ({ number: 7, hash, timestamp: 1_800_000_000 }) },
      contract: { getFunction: (name: string) => {
        assert.equal(name, 'eventCount');
        return async ({ blockTag }: { blockTag: number }) => {
          assert.equal(blockTag, 7);
          countCalls++;
          return 41n;
        };
      } },
      event: async (id: string, block: number) => {
        observed.push({ id, block });
        return { eventId: id, organizer: 'organizer', metadataURI: 'uri', saleStart: 1_799_999_990,
          saleEnd: 1_800_000_010, active: true, maxSupply: 5, sold: 0 } as ChainEvent;
      },
    } as unknown as ChainService;
    const service = new EventService(chain);
    const batches: string[][] = [];
    service.metadataBatch = async ids => { batches.push(ids); return new Map(); };
    const [items, parallel] = await Promise.all([service.all(), service.all()]);
    assert.deepEqual(parallel, items);
    const ids = Array.from({ length: 41 }, (_, i) => String(41 - i));
    assert.deepEqual(batches, [ids, ids]);
    assert.deepEqual(observed, ids.map(id => ({ id, block: 7 })));
    assert.deepEqual(items.map(item => item.eventId), ids);
    assert.ok(items.every(item => item.status === 'open' && !item.metadataAvailable));
    assert.equal(countCalls, 1);
    await service.all();
    assert.equal(countCalls, 1);
    assert.deepEqual(batches, [ids, ids, ids]);
    hash = 'replacement';
    await service.all();
    assert.equal(countCalls, 2);
    assert.deepEqual(batches, [ids, ids, ids, ids]);
  });
  it('rejects a changed chain snapshot and allows a fresh listing on retry', async () => {
    let hash = 'before';
    const chain = {
      provider: { getBlock: async () => ({ number: 7, hash, timestamp: 1_800_000_000 }) },
      contract: { getFunction: () => async () => 1n },
      event: async () => {
        hash = 'after';
        return { eventId: '1', organizer: 'organizer', metadataURI: 'uri' } as ChainEvent;
      },
    } as unknown as ChainService;
    const service = new EventService(chain);
    let metadataReads = 0;
    service.metadataBatch = async () => { metadataReads++; return new Map(); };
    await assert.rejects(service.all(), { code: 'CHAIN_CHANGED' });
    assert.equal(metadataReads, 0);
    assert.deepEqual((await service.all()).map(event => event.eventId), ['1']);
    assert.equal(metadataReads, 1);
  });
  it('reads only the requested ID range and returns an empty page beyond the end', async () => {
    let clockCalls = 0;
    const observed: string[] = [];
    const metadataBatches: string[][] = [];
    const chain = { contract: { getFunction: () => async () => 41n }, now: async () => { clockCalls++; return 1_800_000_000; } } as unknown as ChainService;
    const service = new EventService(chain);
    service.metadataBatch = async ids => { metadataBatches.push(ids); return new Map(); };
    service.view = async id => { observed.push(id); return { eventId: id } as EventView; };
    const result = await service.page(2, 12);
    assert.equal(result.total, 41);
    assert.deepEqual(observed, Array.from({ length: 12 }, (_, index) => String(29 - index)));
    assert.deepEqual(metadataBatches, [observed.slice()]);
    assert.equal(clockCalls, 1);
    observed.length = 0;
    assert.deepEqual((await service.page(5, 12)).items, []);
    assert.deepEqual(observed, []);
    assert.equal(metadataBatches.length, 1);
  });
  it('shares event views within an owner response without caching ownership across requests', async () => {
    let clockCalls = 0, ticketCalls = 0, eventCalls = 0;
    let used = false;
    const chain = { now: async () => { clockCalls++; return 1_800_000_000; }, ticketStatus: async (id: string) => {
      ticketCalls++; return { tokenId: id, eventId: id === '3' ? '2' : '1', owner: 'owner', used, nonce: used ? '1' : '0', tokenURI: 'uri' };
    } } as unknown as ChainService;
    const service = new EventService(chain);
    service.view = async id => { eventCalls++; return { eventId: id, metadataURI: 'event:' + id } as EventView; };
    const first = await service.tickets(['1', '2', '3']);
    assert.deepEqual(first.map(ticket => ticket.tokenURI), ['event:1', 'event:1', 'event:2']);
    assert.deepEqual(first.map(ticket => ticket.tokenId), ['1', '2', '3']);
    assert.equal(clockCalls, 1); assert.equal(ticketCalls, 3); assert.equal(eventCalls, 2);
    used = true;
    assert.equal((await service.tickets(['1']))[0]!.used, true);
    assert.equal(ticketCalls, 4);
    assert.deepEqual(await service.tickets([]), []);
  });
});
