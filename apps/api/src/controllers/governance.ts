import { randomBytes } from 'node:crypto';
import { AbiCoder, Contract, keccak256, ZeroHash } from 'ethers';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { DisputeEvidenceModel, TransactionModel } from '../models/index.js';
import { sessionAddress } from '../middlewares/auth.js';
import type { ChainService } from '../services/chain.js';
import type { Indexer } from '../services/indexer.js';
import { ApiError } from '../utils/errors.js';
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

export function governanceController(chain: ChainService, indexer: Indexer) {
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
    const status = await chain.governance(parseId(req.params.id));
    const court = new Contract(status.court, ['function isOwner(address) view returns (bool)'], chain.provider);
    res.set('Cache-Control', 'no-store').json({ isOwner: Boolean(await court.getFunction('isOwner')(sessionAddress(res))) });
  };
  const history: RequestHandler = async (req, res) => {
    const eventId = parseId(req.params.id);
    const status = await chain.governance(eventId);
    const court = new Contract(status.court, ['function isOwner(address) view returns (bool)'], chain.provider);
    if (!await court.getFunction('isOwner')(sessionAddress(res))) {
      throw new ApiError(403, 'GOVERNANCE_COURT_REQUIRED', 'Chỉ trọng tài hiện tại được xem danh sách hồ sơ phân xử.');
    }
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
  return { saveEvidence, readEvidence, courtAccess, history };
}
