import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventService } from '../src/services/events.js';
import type { ChainService } from '../src/services/chain.js';
import type { EventView } from '@nfticket/shared';

describe('EventService list uses a consistent block timestamp', () => {
  it('reads the chain clock only once per listing and shares it across all events', async () => {
    let clockCalls = 0;
    const observed: Array<{ id: string; timestamp?: number }> = [];
    const chain = {
      contract: { getFunction: (name: string) => {
        assert.equal(name, 'eventCount');
        return async () => 41n;
      } },
      now: async () => { clockCalls++; return 1_800_000_000; },
    } as unknown as ChainService;
    const service = new EventService(chain);
    const batches: string[][] = [];
    service.metadataBatch = async ids => { batches.push(ids); return new Map(); };
    // Spy on rendering to isolate this scheduling test from RPC and MongoDB.
    service.view = async (id, timestamp) => {
      observed.push({ id, timestamp });
      return { eventId: id } as EventView;
    };
    const items = await service.all();
    assert.deepEqual(batches.map(batch => batch.length), [20, 20, 1]);
    assert.equal(items.length, 41);
    assert.equal(clockCalls, 1);
    assert.deepEqual(items.map(item => item.eventId), Array.from({ length: 41 }, (_, i) => String(41 - i)));
    assert.deepEqual(observed.map(item => item.timestamp), Array(41).fill(1_800_000_000));
  });
  it('reads only the requested ID range and returns an empty page beyond the end', async () => {
    let clockCalls = 0;
    const observed: string[] = [];
    const chain = { contract: { getFunction: () => async () => 41n }, now: async () => { clockCalls++; return 1_800_000_000; } } as unknown as ChainService;
    const service = new EventService(chain);
    service.view = async id => { observed.push(id); return { eventId: id } as EventView; };
    const result = await service.page(2, 12);
    assert.equal(result.total, 41);
    assert.deepEqual(observed, Array.from({ length: 12 }, (_, index) => String(29 - index)));
    assert.equal(clockCalls, 1);
    observed.length = 0;
    assert.deepEqual((await service.page(5, 12)).items, []);
    assert.deepEqual(observed, []);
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
