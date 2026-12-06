import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { metadataSchema, hashSchema } from '@nfticket/shared';
import type { ChainService } from '../services/chain.js';
import type { EventService } from '../services/events.js';
import type { Indexer } from '../services/indexer.js';
import { EventModel, TransactionModel, CheckinLogModel } from '../models/index.js';
import { sessionAddress } from '../middlewares/auth.js';
import { eventQuery, parseId } from '../validators/index.js';
import { ApiError } from '../utils/errors.js';
import { env } from '../config/index.js';
import { financialLogTypes } from './financial.js';
import { eventSearchFields } from '../services/event-search-index.js';

export function eventController(chain: ChainService, events: EventService, indexer: Indexer): Record<'list' | 'detail' | 'create' | 'publish' | 'update' | 'metadata' | 'statistics' | 'overview', RequestHandler> {
  return {
    overview: async (_req, res) => {
      const address = sessionAddress(res);
      const [roles] = await Promise.all([chain.roles(address), indexer.sync()]);
      const all = roles.admin ? await events.all() : await events.organized(address);
      const filter = { scope: chain.scope, eventId: { $in: all.map(e => e.eventId) } };
      const [checkedIn, transactions] = await Promise.all([CheckinLogModel.countDocuments({ ...filter, result: 'confirmed' }), TransactionModel.find({ ...filter, type: { $in: financialLogTypes } }).sort({ blockNumber: -1, logIndex: -1 }).limit(25).lean()]);
      res.json({ totalEvents: all.length, sold: all.reduce((n, e) => n + e.sold, 0), revenue: all.reduce((n, e) => n + BigInt(e.revenue), 0n).toString(), withdrawable: all.reduce((n, e) => n + BigInt(e.withdrawable), 0n).toString(), checkedIn, transactions });
    },
    list: async (req, res) => {
      const query = eventQuery.parse(req.query);
      // Filters must run before pagination. Only the unfiltered list can read
      // its authoritative on-chain ID range without enumerating every event.
      if (!query.managed && !query.staff && !query.search && !query.status && !query.category) {
        res.json(await events.page(query.page, query.limit)); return;
      }
      if (query.staff && !query.managed && !query.search && !query.status && !query.category) {
        res.json(await events.staffPage(sessionAddress(res), query.page, query.limit)); return;
      }
      let all = query.search ? await events.search(query.search) : await events.all();
      let managesEvents = false;
      if (query.managed) all = all.filter(e => e.organizer === sessionAddress(res));
      if (query.staff) {
        const address = sessionAddress(res);
        managesEvents = all.some(event => event.organizer === address);
        const assigned = [];
        for (let offset = 0; offset < all.length; offset += 20) {
          const batch = all.slice(offset, offset + 20);
          const allowed = await Promise.all(batch.map(event => event.organizer === address || chain.contract.getFunction('isCheckinStaff')(event.eventId, address)));
          assigned.push(...batch.filter((_event, i) => allowed[i]));
        }
        all = assigned;
      }
      if (query.status) all = all.filter(e => e.status === query.status);
      if (query.category) all = all.filter(e => e.category === query.category);
      res.json({ items: all.slice((query.page - 1) * query.limit, query.page * query.limit), total: all.length, page: query.page, limit: query.limit, ...(query.staff ? { managesEvents } : {}) });
    },
    detail: async (req, res) => { res.json(await events.view(parseId(req.params.id))); },
    create: async (req, res) => {
      const address = sessionAddress(res);
      await chain.requireOrganizer(address);
      const metadata = metadataSchema.parse(req.body);
      const metadataId = randomUUID();
      const metadataURI = `${env.PUBLIC_API_URL}/api/metadata/events/${metadataId}`;
      await EventModel.create({ ...metadata, metadataId, metadataURI, organizer: address, scope: chain.scope });
      res.status(201).json({ metadataId, metadataURI });
    },
    publish: async (req, res) => {
      const metadataId = z.uuid().parse(req.params.metadataId);
      const { transactionHash } = z.object({ transactionHash: hashSchema }).strict().parse(req.body);
      const address = sessionAddress(res);
      const draft = await EventModel.findOne({ metadataId, scope: chain.scope, organizer: address }).lean();
      if (!draft) throw new ApiError(404, 'DRAFT_NOT_FOUND', 'Không tìm thấy bản nháp của ví này.');
      const receipt = await chain.provider.getTransactionReceipt(transactionHash);
      if (!receipt || receipt.status !== 1 || receipt.to?.toLowerCase() !== chain.deployment.address.toLowerCase() || await receipt.confirmations() < env.CONFIRMATIONS) throw new ApiError(409, 'TX_NOT_CONFIRMED', 'Giao dịch chưa được xác nhận trên hợp đồng này.');
      const created = receipt.logs.filter(l => l.address.toLowerCase() === chain.deployment.address.toLowerCase()).map(l => chain.contract.interface.parseLog(l)).find(l => l?.name === 'EventCreated' && String(l.args.metadataURI) === draft.metadataURI && String(l.args.organizer).toLowerCase() === address);
      if (!created) throw new ApiError(409, 'TX_MISMATCH', 'Giao dịch không tạo sự kiện từ bản nháp này.');
      const id = String(created.args.eventId);
      await chain.requireOwner(id, address);
      await indexer.sync();
      const published = await EventModel.exists({ _id: draft._id, scope: chain.scope, eventId: id, createdTx: transactionHash });
      if (!published) throw new ApiError(503, 'INDEXER_NOT_READY', 'Sự kiện đang chờ tiến trình đồng bộ.');
      res.json(await events.view(id));
    },
    update: async (req, res) => {
      const id = parseId(req.params.id);
      await chain.requireOwner(id, sessionAddress(res));
      const metadata = metadataSchema.parse(req.body);
      const updated = await EventModel.findOneAndUpdate({ scope: chain.scope, eventId: id }, { $set: { ...metadata, ...eventSearchFields(metadata) } });
      if (!updated) throw new ApiError(404, 'METADATA_NOT_FOUND', 'Metadata không tồn tại trên máy chủ này.');
      res.json(await events.view(id));
    },
    metadata: async (req, res) => {
      const metadataId = z.uuid().parse(req.params.metadataId);
      const e = await EventModel.findOne({ metadataId, scope: chain.scope }).lean();
      if (!e) throw new ApiError(404, 'METADATA_NOT_FOUND', 'Không tìm thấy metadata.');
      res.json({ name: e.name, description: e.description, image: e.image.startsWith('/') ? `${env.WEB_ORIGIN}${e.image}` : e.image, external_url: e.eventId ? `${env.WEB_ORIGIN}/events/${e.eventId}` : env.WEB_ORIGIN, attributes: [{ trait_type: 'Event ID', value: e.eventId ?? 'Pending' }, { trait_type: 'Location', value: e.location }, { trait_type: 'Category', value: e.category }] });
    },
    statistics: async (req, res) => {
      const id = parseId(req.params.id);
      const e = await chain.requireOwner(id, sessionAddress(res));
      await indexer.sync();
      const [checkedIn, transactions] = await Promise.all([
        CheckinLogModel.countDocuments({ scope: chain.scope, eventId: id, result: 'confirmed' }),
        TransactionModel.find({ scope: chain.scope, eventId: id, type: { $in: financialLogTypes } }).sort({ blockNumber: -1, logIndex: -1 }).limit(50).lean(),
      ]);
      res.json({ eventId: id, sold: e.sold, remaining: e.maxSupply - e.sold, revenue: e.revenue, withdrawable: e.withdrawable, checkedIn, transactions });
    },
  };
}
