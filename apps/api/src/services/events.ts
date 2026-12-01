import { saleStatus, type EventView, type TicketView } from '@nfticket/shared';
import { EventModel } from '../models/index.js';
import type { ChainService } from './chain.js';

type Metadata = Pick<EventView, 'name' | 'description' | 'location' | 'image'> & {
  metadataId: string; metadataURI: string; organizer: string; category: string;
};
export class EventService {
  constructor(readonly chain: ChainService) {}
  async metadataBatch(ids: string[]) {
    const rows = await EventModel.find({ scope: this.chain.scope, eventId: { $in: ids } }).lean();
    return new Map(rows.map(row => [row.eventId, row]));
  }
  async view(id: string, chainTimestamp?: number, batch?: ReadonlyMap<string | null | undefined, Metadata>): Promise<EventView> {
    const e = await this.chain.event(id);
    const row = batch ? batch.get(id) : await EventModel.findOne({ scope: this.chain.scope, eventId: id }).lean();
    const metadata = row?.organizer === e.organizer && row.metadataURI === e.metadataURI ? row : undefined;
    return { ...e, metadataId: metadata?.metadataId ?? null, metadataAvailable: Boolean(metadata),
      name: metadata?.name ?? `Sự kiện #${id} — chưa có metadata`, description: metadata?.description ?? 'Metadata chưa được đồng bộ. Thông tin vé bên dưới được đọc từ Blockchain.',
      location: metadata?.location ?? 'Chưa có thông tin địa điểm', image: metadata?.image ?? '/images/tech.svg', category: (metadata?.category ?? 'Cộng đồng') as EventView['category'], status: saleStatus(e, chainTimestamp ?? await this.chain.now()) };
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
    return { items: await Promise.all(ids.map(id => this.view(id, chainTimestamp))), total, page, limit };
  }
  async all(): Promise<EventView[]> {
    const [countOnChain, chainTimestamp] = await Promise.all([
      this.chain.contract.getFunction('eventCount')() as Promise<bigint>,
      this.chain.now(),
    ]);
    const count = Number(countOnChain);
    const result: EventView[] = [];
    for (let offset = 0; offset < count; offset += 20) {
      const ids = Array.from({ length: Math.min(20, count - offset) }, (_, n) => String(count - offset - n));
      const metadata = await this.metadataBatch(ids);
      result.push(...await Promise.all(ids.map(id => this.view(id, chainTimestamp, metadata))));
    }
    return result;
  }
}
