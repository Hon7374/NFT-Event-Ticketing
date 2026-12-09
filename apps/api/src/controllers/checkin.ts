import type { RequestHandler } from 'express';
import { z } from 'zod';
import { proofSchema, idSchema } from '@nfticket/shared';
import type { ChainService } from '../services/chain.js';
import type { EventService } from '../services/events.js';
import type { Indexer } from '../services/indexer.js';
import { CheckinLogModel } from '../models/index.js';
import { sessionAddress } from '../middlewares/auth.js';
import { ApiError } from '../utils/errors.js';
import { pageSchema } from '../validators/index.js';

export function checkinController(chain: ChainService, events: EventService, indexer: Indexer): Record<'verify' | 'history', RequestHandler> {
  return {
    verify: async (req, res) => {
      const { proof, eventId } = z.object({ proof: proofSchema, eventId: idSchema }).strict().parse(req.body);
      const staff = sessionAddress(res);
      await chain.requireStaff(eventId, staff);
      if (proof.eventId !== eventId) throw new ApiError(409, 'WRONG_EVENT', 'Vé không thuộc sự kiện đang kiểm soát.');
      let result = 'verified';
      try {
        const ticket = await chain.verifyProof(proof, staff);
        const view = { ...ticket, event: await events.view(eventId) };
        if (view.event.lifecycle === 'CANCELLED') throw new ApiError(409, 'EVENT_CANCELLED', 'Sự kiện đã hủy.');
        await CheckinLogModel.create({ scope: chain.scope, eventId, tokenId: proof.tokenId, staff, result });
        res.json({ valid: true, ticket: view, message: 'Vé hợp lệ. Cần gửi giao dịch để hoàn tất check-in.' });
      } catch (err) {
        result = err instanceof ApiError ? err.code : 'verification_error';
        await CheckinLogModel.create({ scope: chain.scope, eventId, tokenId: proof.tokenId, staff, result }).catch(() => undefined);
        throw err;
      }
    },
    history: async (req, res) => {
      const { eventId, page, limit } = pageSchema.extend({ eventId: idSchema }).parse(req.query);
      await chain.requireStaff(eventId, sessionAddress(res));
      await indexer.sync();
      const filter = { scope: chain.scope, eventId };
      const [items, total, confirmed] = await Promise.all([
        CheckinLogModel.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        CheckinLogModel.countDocuments(filter),
        CheckinLogModel.countDocuments({ ...filter, result: 'confirmed' }),
      ]);
      res.json({ items, total, confirmed, page, limit });
    },
  };
}
