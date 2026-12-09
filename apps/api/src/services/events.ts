import { saleStatus, type ChainEvent, type EventView, type TicketView } from '@nfticket/shared';
import { EventModel } from '../models/index.js';
import type { ChainService } from './chain.js';
import { ApiError } from '../utils/errors.js';
import { env } from '../config/index.js';
import { candidateGrams, eventSearchIndexName, eventSearchIndexVersion, searchText } from './event-search-index.js';

type Metadata = Pick<EventView, 'name' | 'description' | 'location' | 'image'> & {
  metadataId: string; metadataURI: string; organizer: string; category: string;
};
function fallbackName(id: string) { return `Sự kiện #${id} — chưa có metadata`; }
const fallbackDescription = 'Metadata chưa được đồng bộ. Thông tin vé bên dưới được đọc từ Blockchain.';
const fallbackLocation = 'Chưa có thông tin địa điểm';
function matches(event: Pick<EventView, 'name' | 'description' | 'location'>, term: string) {
  return searchText(event).includes(term);
}
export class EventService {
  private listing?: { key: string; rows: Promise<ChainEvent[]> };
  private searchListing?: EventService['listing'];
  private staffListing?: EventService['listing'];

  constructor(readonly chain: ChainService, readonly indexedSearch = env.SEARCH_INDEX_ENABLED) {}
  async metadataBatch(ids: string[]) {
    const rows = await EventModel.find({ scope: this.chain.scope, eventId: { $in: ids } }).lean();
    return new Map(rows.map(row => [row.eventId, row]));
  }
  async view(id: string, chainTimestamp?: number, batch?: ReadonlyMap<string | null | undefined, Metadata>): Promise<EventView> {
    const e = await this.chain.event(id);
    const row = batch ? batch.get(id) : await EventModel.findOne({ scope: this.chain.scope, eventId: id }).lean();
    return this.decorate(e, row, chainTimestamp ?? await this.chain.now());
  }
  private decorate(e: ChainEvent, row: Metadata | null | undefined, chainTimestamp: number): EventView {
    const metadata = row && row.organizer === e.organizer && row.metadataURI === e.metadataURI ? row : undefined;
    return { ...e, chainTimestamp, metadataId: metadata?.metadataId ?? null, metadataAvailable: Boolean(metadata),
      name: metadata?.name ?? fallbackName(e.eventId), description: metadata?.description ?? fallbackDescription,
      location: metadata?.location ?? fallbackLocation, image: metadata?.image ?? '/images/tech.svg', category: (metadata?.category ?? 'Cộng đồng') as EventView['category'], status: saleStatus(e, chainTimestamp) };
  }
  async ticket(id: string): Promise<TicketView> {
    const ticket = await this.chain.ticket(id);
    return { ...ticket, event: await this.view(ticket.eventId) };
  }
  async tickets(ids: string[]): Promise<TicketView[]> {
    if (!ids.length) return [];
    const [tickets, chainTimestamp] = await Promise.all([
      Promise.all(ids.map(id => this.chain.ticketStatus(id))), this.chain.now(),
    ]);
    // This cache exists only for this response; ownership/nonce are read per NFT.
    const eventIds = [...new Set(tickets.map(ticket => ticket.eventId))];
    const views = new Map(await Promise.all(eventIds.map(async id => [id, await this.view(id, chainTimestamp)] as const)));
    return tickets.map(ticket => {
      const event = views.get(ticket.eventId)!;
      // EventTicketNFT.tokenURI returns the on-chain metadataURI of this event.
      return { ...ticket, tokenURI: event.metadataURI, event };
    });
  }
  async page(page: number, limit: number): Promise<{ items: EventView[]; total: number; page: number; limit: number }> {
    const [countOnChain, chainTimestamp] = await Promise.all([
      this.chain.contract.getFunction('eventCount')() as Promise<bigint>, this.chain.now(),
    ]);
    const total = Number(countOnChain), start = (page - 1) * limit;
    const ids = Array.from({ length: Math.max(0, Math.min(limit, total - start)) }, (_, index) => String(total - start - index));
    const metadata = ids.length ? await this.metadataBatch(ids) : undefined;
    return { items: await Promise.all(ids.map(id => this.view(id, chainTimestamp, metadata))), total, page, limit };
  }
  private async head() {
    const block = await this.chain.provider.getBlock('latest');
    if (!block?.hash) throw new ApiError(503, 'CHAIN_UNAVAILABLE', 'Không đọc được block mới nhất.');
    return { number: block.number, hash: block.hash, timestamp: block.timestamp };
  }

  async organized(address: string): Promise<ChainEvent[]> {
    const block = await this.head();
    const rows = await this.snapshot(block.number, block.hash);
    return rows.filter(event => event.organizer === address);
  }

  async staffPage(address: string, page: number, limit: number) {
    const block = await this.head();
    const rows = await this.snapshot(block.number, block.hash);
    const key = `${block.hash}:${address}`;
    let pending = this.staffListing;
    if (pending?.key !== key) {
      const result = { key, rows: this.staffAt(rows, address, block.number, block.hash) };
      this.staffListing = pending = result;
      void result.rows.catch(() => { if (this.staffListing === result) this.staffListing = undefined; });
    }
    const assigned = await pending.rows;
    const visible = assigned.slice((page - 1) * limit, page * limit);
    const metadata = visible.length ? await this.metadataBatch(visible.map(event => event.eventId)) : new Map();
    return {
      items: visible.map(event => this.decorate(event, metadata.get(event.eventId), block.timestamp)),
      total: assigned.length, page, limit, managesEvents: rows.some(event => event.organizer === address),
    };
  }

  private async staffAt(rows: ChainEvent[], address: string, height: number, hash: string) {
    const allowed: ChainEvent[] = [];
    for (let offset = 0; offset < rows.length; offset += 20) {
      const batch = rows.slice(offset, offset + 20);
      const permissions = await Promise.all(batch.map(event => event.organizer === address ||
        this.chain.contract.getFunction('isCheckinStaff')(event.eventId, address, { blockTag: height })));
      allowed.push(...batch.filter((_event, index) => permissions[index]));
    }
    if ((await this.chain.provider.getBlock(height))?.hash !== hash) {
      throw new ApiError(503, 'CHAIN_CHANGED', 'Blockchain vừa thay đổi. Hãy thử lại.');
    }
    return allowed;
  }

  async all(): Promise<EventView[]> {
    const head = await this.head();
    const rows = await this.snapshot(head.number, head.hash);
    const result: EventView[] = [];
    // Read metadata independently of the shared RPC work so edits are visible on the next request.
    for (let offset = 0; offset < rows.length; offset += 100) {
      const batch = rows.slice(offset, offset + 100);
      const metadata = await this.metadataBatch(batch.map(event => event.eventId));
      result.push(...batch.map(event => this.decorate(event, metadata.get(event.eventId), head.timestamp)));
    }
    return result;
  }

  async search(search: string): Promise<EventView[]> {
    const term = search.toLocaleLowerCase('vi');
    const head = await this.head();
    const count = Number(await this.chain.contract.getFunction('eventCount')({ blockTag: head.number }));
    for (let id = 1; id <= count; id++) {
      const fallback = { name: fallbackName(String(id)), description: fallbackDescription, location: fallbackLocation };
      if (matches(fallback, term)) return (await this.all()).filter(event => matches(event, term));
    }
    // When fallback text cannot match, only linked metadata can produce search results.
    // Chain reads below still verify ID range, organizer, URI and lifecycle at the same block.
    const linked = { scope: this.chain.scope, eventId: { $type: 'string' as const } };
    const grams = this.indexedSearch ? candidateGrams(term) : [];
    const records = grams.length ? await this.indexedMetadata(linked, grams) : await EventModel.find(linked).lean();
    const rows = records.flatMap(row => {
      const id = Number(row.eventId);
      return Number.isSafeInteger(id) && id > 0 && id <= count && String(id) === row.eventId &&
        matches({ name: row.name ?? fallbackName(String(id)), description: row.description ?? fallbackDescription, location: row.location ?? fallbackLocation }, term)
        ? [{ id, row }] : [];
    }).sort((a, b) => b.id - a.id);
    const events = await this.snapshot(head.number, head.hash, rows.map(({ id }) => String(id)));
    return events.map((event, index) => this.decorate(event, rows[index]!.row, head.timestamp)).filter(event => matches(event, term));
  }

  private async indexedMetadata(linked: { scope: string; eventId: { $type: 'string' } }, grams: string[]) {
    // Backfill only promotes legacy rows. Reading legacy first keeps candidates visible
    // during promotion. Prefer the newer row if it appears in both queries.
    const legacy = await EventModel.find({ ...linked, searchIndexVersion: { $ne: eventSearchIndexVersion } }).hint(eventSearchIndexName).lean();
    const indexed = await EventModel.find({ ...linked, searchIndexVersion: eventSearchIndexVersion,
      searchGrams: { $all: grams } }).hint(eventSearchIndexName).lean();
    return [...new Map([...legacy, ...indexed].map(row => [row.eventId, row])).values()];
  }

  private snapshot(blockTag: number, blockHash: string, ids?: string[]) {
    const slot = ids ? 'searchListing' : 'listing';
    const key = ids ? `${blockHash}:${ids.join(',')}` : blockHash;
    const pending = this[slot];
    if (pending?.key === key) return pending.rows;
    const current = { key, rows: this.readAt(blockTag, blockHash, ids) };
    this[slot] = current;
    // Complete reads at a verified block hash are immutable. Keep at most
    // one answer per read shape and let failures retry at the same block.
    void current.rows.catch(() => { if (this[slot] === current) this[slot] = undefined; });
    return current.rows;
  }

  private async readAt(blockTag: number, blockHash: string, selectedIds?: string[]): Promise<ChainEvent[]> {
    let ids = selectedIds;
    if (!ids) {
      const count = Number(await this.chain.contract.getFunction('eventCount')({ blockTag }));
      ids = Array.from({ length: count }, (_, index) => String(count - index));
    }
    const result: ChainEvent[] = [];
    for (let offset = 0; offset < ids.length; offset += 20) {
      result.push(...await Promise.all(ids.slice(offset, offset + 20).map(id => this.chain.event(id, blockTag))));
    }
    if ((await this.chain.provider.getBlock(blockTag))?.hash !== blockHash) {
      throw new ApiError(503, 'CHAIN_CHANGED', 'Blockchain vừa thay đổi. Hãy thử lại.');
    }
    return result;
  }
}
