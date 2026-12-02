import type { RequestHandler } from 'express';
import { z } from 'zod';
import { hashSchema, idSchema } from '@nfticket/shared';
import { env } from '../config/index.js';
import { sessionAddress } from '../middlewares/auth.js';
import { TransactionModel } from '../models/index.js';
import type { ChainService } from '../services/chain.js';
import type { Indexer } from '../services/indexer.js';
import { ApiError } from '../utils/errors.js';
import { pageSchema, parseId } from '../validators/index.js';

const eventProof = z.strictObject({ transactionHash: hashSchema, eventId: idSchema,
  action: z.enum(['EventCancelled', 'EventFinalized', 'RevenueWithdrawn']) });
const refundProof = z.strictObject({ transactionHash: hashSchema, tokenId: idSchema, action: z.literal('TicketRefunded') });
const proofSchema = z.discriminatedUnion('action', [eventProof, refundProof]);

export const financialLogTypes = ['TicketPurchased', 'RevenueWithdrawn', 'EventCancelled', 'TicketRefunded', 'EventFinalized', 'RevenueReleased'];

export function financialController(chain: ChainService, indexer: Indexer): Record<'event' | 'refund' | 'history' | 'verify', RequestHandler> {
  return {
    event: async (req, res) => { res.json(await chain.financials(parseId(req.params.id))); },
    refund: async (req, res) => {
      chain.requireV2();
      const ticket = await chain.ticketStatus(parseId(req.params.tokenId));
      res.json({ tokenId: ticket.tokenId, eventId: ticket.eventId, owner: ticket.owner, ...ticket.refund,
        eligible: ticket.owner === sessionAddress(res) && ticket.refund?.claimable === true });
    },
    history: async (req, res) => {
      chain.requireV2();
      const { page, limit } = pageSchema.parse(req.query);
      await indexer.sync();
      const filter = { scope: chain.scope, type: 'TicketRefunded', 'payload.owner': sessionAddress(res) };
      const [items, total] = await Promise.all([
        TransactionModel.find(filter).sort({ blockNumber: -1, logIndex: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        TransactionModel.countDocuments(filter),
      ]);
      res.json({ items, total, page, limit });
    },
    verify: async (req, res) => {
      chain.requireV2();
      const proof = proofSchema.parse(req.body);
      const receipt = await chain.provider.getTransactionReceipt(proof.transactionHash);
      if (!receipt || receipt.status !== 1 || await receipt.confirmations() < env.CONFIRMATIONS ||
          (await chain.provider.getBlock(receipt.blockNumber))?.hash !== receipt.blockHash) {
        throw new ApiError(409, 'TX_NOT_CONFIRMED', 'Giao dịch chưa được xác nhận trên Blockchain.');
      }
      if (receipt.from.toLowerCase() !== sessionAddress(res) || receipt.to?.toLowerCase() !== chain.deployment.address.toLowerCase()) {
        throw new ApiError(409, 'TX_MISMATCH', 'Giao dịch không thuộc ví và hợp đồng này.');
      }
      const match = receipt.logs.filter(log => log.address.toLowerCase() === chain.deployment.address.toLowerCase())
        .map(log => chain.contract.interface.parseLog(log)).find(log => log?.name === proof.action &&
          ('tokenId' in proof ? String(log.args.tokenId) === proof.tokenId : String(log.args.eventId) === proof.eventId));
      if (!match) throw new ApiError(409, 'TX_MISMATCH', 'Giao dịch chưa xác nhận nghiệp vụ yêu cầu.');
      res.json({ transactionHash: receipt.hash, blockNumber: receipt.blockNumber, action: match.name, eventId: String(match.args.eventId) });
    },
  };
}
