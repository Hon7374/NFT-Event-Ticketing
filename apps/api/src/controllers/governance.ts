import { randomBytes } from 'node:crypto';
import { AbiCoder, Contract, keccak256, ZeroAddress, ZeroHash } from 'ethers';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { DisputeEvidenceModel, TransactionModel } from '../models/index.js';
import { sessionAddress } from '../middlewares/auth.js';
import type { ChainService } from '../services/chain.js';
import type { EventService } from '../services/events.js';
import type { Indexer } from '../services/indexer.js';
import { ApiError } from '../utils/errors.js';
import { hashSchema } from '@nfticket/shared';
import { pageSchema, parseId } from '../validators/index.js';
import { identifyImage } from './uploads.js';

const input = z.strictObject({ description: z.string().trim().min(10).max(4000),
  attachment: z.strictObject({
    type: z.enum(['image/png', 'image/jpeg', 'image/webp']),
    base64: z.base64().max(699052),
  }).optional(),
});

export function evidenceCommitment(salt: string, description: string, attachmentType = '', attachmentBase64 = '') {
  return keccak256(AbiCoder.defaultAbiCoder().encode(['bytes32', 'string', 'string', 'bytes'],
    [salt, description, attachmentType, Buffer.from(attachmentBase64, 'base64')]));
}

export function governanceController(chain: ChainService, indexer: Indexer, events: EventService) {
  async function isCourtOwner(address: string) {
    if (chain.deployment.version !== 4 || !chain.deployment.court) return false;
    await chain.assertReady();
    const court = new Contract(chain.deployment.court, ['function isOwner(address) view returns (bool)'], chain.provider);
    return Boolean(await court.getFunction('isOwner')(address));
  }

  async function requireCourtOwner(address: string) {
    if (!await isCourtOwner(address)) {
      throw new ApiError(403, 'GOVERNANCE_COURT_REQUIRED', 'Chỉ trọng tài hiện tại được xem danh sách hồ sơ phân xử.');
    }
  }

  const access: RequestHandler = async (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ isOwner: await isCourtOwner(sessionAddress(res)) });
  };

  const cases: RequestHandler = async (req, res) => {
    await requireCourtOwner(sessionAddress(res));
    const { page, limit, search, status } = pageSchema.extend({
      search: z.string().trim().max(120).optional(),
      status: z.enum(['filing', 'pending', 'timeout', 'resolved']).optional(),
    }).parse(req.query);
    await indexer.sync();
    const [ids, found] = await Promise.all([
      TransactionModel.distinct('eventId', { scope: chain.scope, type: 'DisputeFiled' }),
      search ? events.search(search) : null,
    ]);
    const matches = found && new Set(found.map(event => event.eventId));
    const ordered = ids.filter((id): id is string => typeof id === 'string' && (!matches || matches.has(id)))
      .sort((one, two) => Number(two) - Number(one));
    const offset = (page - 1) * limit;
    const selected = status ? ordered : ordered.slice(offset, offset + limit);
    const height = await chain.provider.getBlockNumber();
    const items: Array<{ eventId: string; status: 'filing' | 'pending' | 'timeout' | 'resolved';
      disputeCount: number; filingEndsAt: number; resolutionEndsAt: number }> = [];
    for (let start = 0; start < selected.length; start += 20) {
      const batch = await Promise.all(selected.slice(start, start + 20).map(async eventId => {
        const current = await chain.governance(eventId, height);
        const phase = current.phase === 'DISPUTE_WINDOW' ? 'filing' as const : current.phase !== 'DISPUTED' ? 'resolved' as const :
          current.chainTimestamp >= current.resolutionEndsAt ? 'timeout' as const : 'pending' as const;
        return { eventId, status: phase, disputeCount: current.disputeCount, filingEndsAt: current.filingEndsAt,
          resolutionEndsAt: current.resolutionEndsAt };
      }));
      items.push(...batch.filter(item => !status || item.status === status));
    }
    const visible = status ? items.slice(offset, offset + limit) : items;
    const metadata = await events.metadataBatch(visible.map(item => item.eventId));
    const withNames = await Promise.all(visible.map(async item => ({
      ...item, name: (await events.view(item.eventId, undefined, metadata)).name,
    })));
    res.set('Cache-Control', 'no-store').json({ items: withNames, total: status ? items.length : ordered.length, page, limit });
  };

  const quorum: RequestHandler = async (req, res) => {
    await requireCourtOwner(sessionAddress(res));
    const eventId = parseId(req.params.id);
    const { refundBps, decision } = z.object({
      refundBps: z.coerce.number().int().min(0).max(10000), decision: hashSchema,
    }).strict().parse(req.query);
    const block = await chain.provider.getBlockNumber();
    const status = await chain.governance(eventId, block);
    if (status.phase !== 'DISPUTED' || status.chainTimestamp >= status.resolutionEndsAt) {
      throw new ApiError(409, 'RESOLUTION_UNAVAILABLE', 'Hồ sơ hiện không thể duyệt.');
    }
    const options = { blockTag: block };
    const safe = new Contract(status.court, [
      'function nonce() view returns (uint256)',
      'function getOwners() view returns (address[])',
      'function getThreshold() view returns (uint256)',
      'function getTransactionHash(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,uint256) view returns (bytes32)',
      'function approvedHashes(address,bytes32) view returns (uint256)',
    ], chain.provider);
    const [nonce, owners, threshold] = await Promise.all([
      safe.getFunction('nonce')(options) as Promise<bigint>, safe.getFunction('getOwners')(options) as Promise<string[]>,
      safe.getFunction('getThreshold')(options) as Promise<bigint>,
    ]);
    const data = chain.contract.interface.encodeFunctionData('resolveDispute', [eventId, refundBps, decision]);
    const hash = await safe.getFunction('getTransactionHash')(
      chain.deployment.address, 0, data, 0, 0, 0, 0, ZeroAddress, ZeroAddress, nonce, options);
    const approved = await Promise.all(owners.map(async owner => ({
      address: owner, approved: (await safe.getFunction('approvedHashes')(owner, hash, options) as bigint) > 0n,
    })));
    res.set('Cache-Control', 'no-store').json({ safeTxHash: hash, nonce: String(nonce), threshold: Number(threshold), owners: approved });
  };

  const saveEvidence: RequestHandler = async (req, res) => {
    const eventId = parseId(req.params.id), tokenId = parseId(req.params.tokenId);
    const owner = sessionAddress(res);
    const { description, attachment } = input.parse(req.body);
    const [status, ticket, event] = await Promise.all([chain.governance(eventId), chain.ticketStatus(tokenId), chain.event(eventId)]);
    if (ticket.owner !== owner || ticket.eventId !== eventId) {
      throw new ApiError(403, 'DISPUTE_OWNER_REQUIRED', 'Chỉ chủ vé thuộc sự kiện này được gửi bằng chứng.');
    }
    if (status.phase !== 'DISPUTE_WINDOW' || event.price === '0') {
      throw new ApiError(409, 'DISPUTE_UNAVAILABLE', 'Vé này không thuộc cửa sổ khiếu nại hiện tại.');
    }
    if (attachment) {
      const bytes = Buffer.from(attachment.base64, 'base64');
      if (bytes.length > 512 * 1024 || !identifyImage(attachment.type, bytes)) {
        throw new ApiError(400, 'INVALID_EVIDENCE_ATTACHMENT', 'Bằng chứng phải là ảnh PNG, JPEG hoặc WebP hợp lệ, tối đa 512 KiB.');
      }
    }
    const salt = '0x' + randomBytes(32).toString('hex');
    const commitment = evidenceCommitment(salt, description, attachment?.type, attachment?.base64);
    const key = { scope: chain.scope, eventId, tokenId };
    const saved = await DisputeEvidenceModel.findOneAndUpdate(key, { $setOnInsert: {
      ...key, owner, commitment, salt, description, attachmentType: attachment?.type, attachmentBase64: attachment?.base64,
    } }, { upsert: true, returnDocument: 'after' }).lean().catch((error: unknown) => {
      if ((error as { code?: number }).code !== 11000) throw error;
      return DisputeEvidenceModel.findOne(key).lean();
    });
    if (!saved || saved.owner !== owner) throw new ApiError(409, 'EVIDENCE_CONFLICT', 'Không thể lưu bằng chứng cho vé này.');
    if (saved.description !== description || saved.attachmentType !== attachment?.type || saved.attachmentBase64 !== attachment?.base64) {
      throw new ApiError(409, 'EVIDENCE_EXISTS', 'Vé này đã có nội dung bằng chứng được lưu.');
    }
    res.set('Cache-Control', 'no-store').json({ commitment: saved.commitment });
  };
  const readEvidence: RequestHandler = async (req, res) => {
    const eventId = parseId(req.params.id), tokenId = parseId(req.params.tokenId);
    const status = await chain.governance(eventId);
    const owner = sessionAddress(res);
    const saved = await DisputeEvidenceModel.findOne({ scope: chain.scope, eventId, tokenId }).lean();
    if (!saved) throw new ApiError(404, 'EVIDENCE_NOT_FOUND', 'Không tìm thấy bằng chứng.');
    const commitment = await chain.contract.getFunction('disputeEvidence')(tokenId) as string;
    const court = new Contract(status.court, ['function isOwner(address) view returns (bool)'], chain.provider);
    if (saved.owner !== owner) {
      if (!await court.getFunction('isOwner')(owner)) throw new ApiError(403, 'EVIDENCE_FORBIDDEN', 'Ví này không có quyền đọc bằng chứng.');
      if (commitment !== saved.commitment) throw new ApiError(404, 'EVIDENCE_NOT_FOUND', 'Bằng chứng chưa được xác nhận.');
    }
    res.set('Cache-Control', 'no-store').json({ description: saved.description, salt: saved.salt, commitment: saved.commitment,
      ...(saved.attachmentType && saved.attachmentBase64 ? { attachment: { type: saved.attachmentType, base64: saved.attachmentBase64 } } : {}),
      confirmed: commitment !== ZeroHash && commitment === saved.commitment });
  };
  const courtAccess: RequestHandler = async (req, res) => {
    await chain.governance(parseId(req.params.id));
    res.set('Cache-Control', 'no-store').json({ isOwner: await isCourtOwner(sessionAddress(res)) });
  };
  const history: RequestHandler = async (req, res) => {
    const eventId = parseId(req.params.id);
    await requireCourtOwner(sessionAddress(res));
    await chain.governance(eventId);
    const { page, limit } = pageSchema.parse(req.query);
    await indexer.sync();
    const filter = { scope: chain.scope, eventId, type: { $in: ['DisputeFiled', 'DisputeResolved', 'DecisionRecorded'] } };
    const [items, total] = await Promise.all([
      TransactionModel.find(filter).select('type tokenId blockNumber transactionHash logIndex')
        .sort({ blockNumber: -1, logIndex: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      TransactionModel.countDocuments(filter),
    ]);
    res.set('Cache-Control', 'no-store').json({ items, total, page, limit });
  };
  return { saveEvidence, readEvidence, access, cases, quorum, courtAccess, history };
}
