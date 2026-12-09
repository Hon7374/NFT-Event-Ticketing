import { createHash } from 'node:crypto';
import type { RequestHandler, Response } from 'express';
import { SessionModel } from '../models/index.js';
import { ApiError } from '../utils/errors.js';
import type { ChainService } from '../services/chain.js';
import { env } from '../config/index.js';

export function hashToken(token: string, generation = env.SESSION_GENERATION) {
  const hash = createHash('sha256');
  if (generation) hash.update(`NFTicket:session:${generation}:`);
  return hash.update(token).digest('hex');
}
export const sessionAddress = (res: Response): string => res.locals.walletAddress as string;
export function requireSession(chain: ChainService): RequestHandler {
  return async (req, res, next) => {
    try {
      const cookies = req.cookies as Record<string, unknown>;
      const token = cookies?.nfticket_session;
      if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) throw new ApiError(401, 'AUTH_REQUIRED', 'Hãy kết nối và xác thực ví.');
      const session = await SessionModel.findOne({ tokenHash: hashToken(token), scope: chain.scope, expiresAt: { $gt: new Date() } }).lean();
      if (!session) throw new ApiError(401, 'SESSION_EXPIRED', 'Phiên đã hết hạn. Vui lòng xác thực ví lại.');
      res.locals.walletAddress = session.address;
      next();
    } catch (err) { next(err); }
  };
}
