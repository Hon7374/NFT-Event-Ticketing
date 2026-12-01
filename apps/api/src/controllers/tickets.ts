import type { RequestHandler } from 'express';
import { addressSchema } from '@nfticket/shared';
import type { ChainService } from '../services/chain.js';
import type { EventService } from '../services/events.js';
import { pageSchema, parseId } from '../validators/index.js';

export function ticketController(chain: ChainService, events: EventService): Record<'detail' | 'owner', RequestHandler> {
  return {
    detail: async (req, res) => { res.json(await events.ticket(parseId(req.params.tokenId))); },
    owner: async (req, res) => {
      const address = addressSchema.parse(req.params.address).toLowerCase();
      const { page, limit } = pageSchema.parse(req.query);
      const total = Number(await chain.contract.getFunction('balanceOf')(address));
      const start = (page - 1) * limit;
      const ids = await Promise.all(Array.from({ length: Math.max(0, Math.min(limit, total - start)) }, (_, i) => chain.contract.getFunction('tokenOfOwnerByIndex')(address, start + i) as Promise<bigint>));
      const items = await events.tickets(ids.map(id => id.toString()));
      res.json({ items, total, page, limit });
    },
  };
}
