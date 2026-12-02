import { saleStatus, type ChainEvent, type EventView, type TicketView } from '@nfticket/shared';
import { EventModel } from '../models/index.js';
import type { ChainService } from './chain.js';
import { ApiError } from '../utils/errors.js';

type Metadata = Pick<EventView, 'name' | 'description' | 'location' | 'image'> & {
  metadataId: string; metadataURI: string; organizer: string; category: string;
};
export class EventService {
  private listing?: { blockHash: string; rows: Promise<ChainEvent[]> };

  constructor(readonly chain: ChainService) {}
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
    return { ...e, metadataId: metadata?.metadataId ?? null, metadataAvailable: Boolean(metadata),
      name: metadata?.name ?? `Sự kiện #${e.eventId} — chưa có metadata`, description: metadata?.description ?? 'Metadata chưa được đồng bộ. Thông tin vé bên dưới được đọc từ Blockchain.',
      location: metadata?.location ?? 'Chưa có thông tin địa điểm', image: metadata?.image ?? '/images/tech.svg', category: (metadata?.category ?? 'Cộng đồng') as EventView['category'], status: saleStatus(e, chainTimestamp) };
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
  async all(): Promise<EventView[]> {
    const head = await this.chain.provider.getBlock('latest');
    if (!head?.hash) throw new ApiError(503, 'CHAIN_UNAVAILABLE', 'Không đọc được block mới nhất.');
    let listing = this.listing;
    if (listing?.blockHash !== head.hash) {
      const current = { blockHash: head.hash, rows: this.readAllAt(head.number, head.hash) };
      this.listing = listing = current;
      const clear = () => { if (this.listing === current) this.listing = undefined; };
      void current.rows.then(clear, clear);
    }
    const rows = await listing.rows;
    const result: EventView[] = [];
    // Read metadata independently of the shared RPC work so edits are visible on the next request.
    for (let offset = 0; offset < rows.length; offset += 100) {
      const batch = rows.slice(offset, offset + 100);
      const metadata = await this.metadataBatch(batch.map(event => event.eventId));
      result.push(...batch.map(event => this.decorate(event, metadata.get(event.eventId), head.timestamp)));
    }
    return result;
  }

  private async readAllAt(blockTag: number, blockHash: string): Promise<ChainEvent[]> {
    const count = Number(await this.chain.contract.getFunction('eventCount')({ blockTag }));
    const result: ChainEvent[] = [];
    for (let offset = 0; offset < count; offset += 20) {
      const ids = Array.from({ length: Math.min(20, count - offset) }, (_, n) => String(count - offset - n));
      result.push(...await Promise.all(ids.map(id => this.chain.event(id, blockTag))));
    }
    if ((await this.chain.provider.getBlock(blockTag))?.hash !== blockHash) {
      throw new ApiError(503, 'CHAIN_CHANGED', 'Blockchain vừa thay đổi. Hãy thử lại.');
    }
    return result;
  }
}
