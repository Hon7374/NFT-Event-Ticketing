import { randomBytes } from 'node:crypto';
import type { RequestHandler } from 'express';
import { getAddress, verifyMessage } from 'ethers';
import { NonceModel, SessionModel, UserModel } from '../models/index.js';
import { addressBody, authBody } from '../validators/index.js';
import { ApiError } from '../utils/errors.js';
import { env } from '../config/index.js';
import { hashToken, sessionAddress } from '../middlewares/auth.js';
import type { ChainService } from '../services/chain.js';

export function authController(chain: ChainService): Record<'nonce' | 'verify' | 'logout' | 'me', RequestHandler> {
  return {
    nonce: async (req, res) => {
      const address = getAddress(addressBody.parse(req.body).address.toLowerCase()).toLowerCase();
      const nonce = randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 5 * 60_000);
      const message = `NFTicket — Xác thực ví\nURI: ${env.WEB_ORIGIN}\nWallet: ${address}\nChain ID: ${chain.deployment.chainId}\nContract: ${chain.deployment.address}\nNonce: ${nonce}\nIssued at: ${new Date().toISOString()}\nExpiration: ${expiresAt.toISOString()}\nChữ ký này chỉ dùng đăng nhập NFTicket, không gửi giao dịch.`;
      await NonceModel.create({ address, nonce, message, expiresAt, scope: chain.scope });
      res.json({ nonce, message, expiresAt });
    },
    verify: async (req, res) => {
      const body = authBody.parse(req.body);
      const address = getAddress(body.address.toLowerCase()).toLowerCase();
      const nonce = await NonceModel.findOne({ nonce: body.nonce, address, scope: chain.scope, expiresAt: { $gt: new Date() } }).lean();
      if (!nonce) throw new ApiError(401, 'INVALID_NONCE', 'Nonce không tồn tại, hết hạn hoặc đã sử dụng.');
      let recovered = '';
      try { recovered = verifyMessage(nonce.message, body.signature).toLowerCase(); } catch { /* invalid EOA signature */ }
      if (recovered !== address) throw new ApiError(401, 'INVALID_SIGNATURE', 'Chữ ký xác thực ví không hợp lệ.');
      const consumed = await NonceModel.findOneAndDelete({ _id: nonce._id, expiresAt: { $gt: new Date() } });
      if (!consumed) throw new ApiError(401, 'NONCE_REUSED', 'Nonce đã được sử dụng.');
      const token = randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 2 * 60 * 60_000);
      await SessionModel.create({ tokenHash: hashToken(token), address, scope: chain.scope, expiresAt });
      await UserModel.updateOne({ address }, { $set: { lastLogin: new Date() } }, { upsert: true });
      res.cookie('nfticket_session', token, { httpOnly: true, sameSite: 'strict', secure: env.NODE_ENV === 'production', maxAge: 2 * 60 * 60_000, path: '/api' });
      res.json(await chain.roles(address));
    },
    logout: async (req, res) => {
      const token = (req.cookies as Record<string, unknown>)?.nfticket_session;
      if (typeof token === 'string') await SessionModel.deleteOne({ tokenHash: hashToken(token) });
      res.clearCookie('nfticket_session', { httpOnly: true, sameSite: 'strict', secure: env.NODE_ENV === 'production', path: '/api' });
      res.status(204).end();
    },
    me: async (_req, res) => { res.json(await chain.roles(sessionAddress(res))); },
  };
}
