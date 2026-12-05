import express, { type Request } from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import type { ChainService } from './services/chain.js';
import { Indexer } from './services/indexer.js';
import { apiRouter } from './routes/index.js';
import { env, uploadDirectory } from './config/index.js';
import { uploadController } from './controllers/uploads.js';
import { errorHandler } from './utils/errors.js';
import { telemetry } from './services/telemetry.js';
import { MongoRateLimitStore } from './services/mongo-rate-limit.js';
import { escrowMonitor } from './services/escrow-reconcile.js';

export function createApp(chain: ChainService, options: { sharedLimits?: boolean; reader?: boolean } = {}) {
  const app = express();
  if (env.TRUST_PROXY_HOPS) app.set('trust proxy', env.TRUST_PROXY_HOPS);
  const indexer = new Indexer(chain, options.reader ?? env.INDEXER_MODE === 'reader');
  const sharedLimits = options.sharedLimits ?? env.RATE_LIMIT_STORE === 'mongo';
  const financialMonitor = escrowMonitor(chain);
  const observability = telemetry(chain, indexer, financialMonitor.metrics);
  const rateLimitStore = (bucket: string) => sharedLimits ? new MongoRateLimitStore(chain.scope, bucket, observability.limiterUnavailable) : undefined;
  const uploads = uploadController(uploadDirectory);
  let draining = false;
  app.get('/metrics', observability.scrape);
  app.use('/api', observability.record);
  app.get('/api/live', (_req, res) => { res.json({ live: true }); });
  app.use('/api', (_req, res, next) => {
    if (draining) {
      res.status(503).json({ ready: false, error: { code: 'SERVICE_DRAINING', message: 'API đang dừng.' } }); return;
    }
    next();
  });
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use((req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin && req.headers.origin !== env.WEB_ORIGIN) {
      res.status(403).json({ error: { code: 'ORIGIN_DENIED', message: 'Nguồn yêu cầu không được phép.' } }); return;
    }
    next();
  });
  app.post('/api/uploads', rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
    store: rateLimitStore('upload') }), express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '5mb' }));
  app.post('/api/events/:id/governance/evidence/:tokenId',
    rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, store: rateLimitStore('evidence-upload') }),
    express.json({ limit: '750kb' }));
  app.use(express.json({ limit: '24kb' }));
  app.use(cookieParser());
  const isCheckin = (req: Request) => req.method === 'POST' && /^\/checkin\/verify\/?$/i.test(req.path);
  const addressLimit = { windowMs: 60_000, standardHeaders: 'draft-8' as const, legacyHeaders: false,
    message: { error: { code: 'RATE_LIMIT', message: 'Quá nhiều yêu cầu. Thử lại sau.' } } };
  app.use('/api', rateLimit({ ...addressLimit, limit: 300, store: rateLimitStore('public'),
    skip: req => isCheckin(req) || (sharedLimits && /^\/health\/?$/i.test(req.path)) }));
  // Bound unauthenticated check-in traffic while allowing multiple staff wallets on an event network.
  app.use('/api', rateLimit({ ...addressLimit, identifier: 'checkin-network', store: rateLimitStore('checkin-network'),
    limit: 600, skip: req => !isCheckin(req) }));
  app.get('/api/health', async (_req, res) => {
    const db = mongoose.connection.db;
    const mongoReady = mongoose.connection.readyState === 1 && db &&
      await db.command({ ping: 1 }, { timeoutMS: 1500 }).then(() => true, () => false);
    if (!mongoReady) {
      res.status(503).json({ ready: false, mongo: false, blockchain: 'unchecked', indexer: 'waiting-for-database' }); return;
    }
    await chain.assertReady();
    const ready = mongoose.connection.readyState === 1 && !indexer.lastError;
    res.status(ready ? 200 : 503).json({ ready, mongo: mongoose.connection.readyState === 1, blockchain: true, indexer: indexer.lastError ? 'error' : indexer.syncing ? 'syncing' : 'ready' });
  });
  if (env.INDEXER_MODE === 'worker') {
    app.use((_req, res) => { res.sendStatus(404); });
    app.use(errorHandler);
    return { app, indexer, financialMonitor, beginDrain: () => { draining = true; } };
  }
  app.get('/api/config', async (_req, res) => {
    await chain.assertReady();
    // RPC credentials must never be sent to the browser. Local public RPC is safe to expose.
    const { rpcUrl: _rpcUrl, ...deployment } = chain.deployment;
    res.json({ deployment: { ...deployment, ...(deployment.chainId === 31337 ? { rpcUrl: 'http://127.0.0.1:8545' } : {}) }, proofTtl: 90, confirmations: env.CONFIRMATIONS });
  });
  app.get('/api/uploads/:filename', uploads.get);
  app.use('/api', (_req, res, next) => {
    if (mongoose.connection.readyState !== 1) {
      res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'MongoDB tạm mất kết nối. Dữ liệu được giữ nguyên; hãy thử lại sau khi kết nối phục hồi.' } }); return;
    }
    next();
  }, apiRouter(chain, indexer, uploads, rateLimitStore));
  app.use((_req, res) => { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy endpoint.' } }); });
  app.use(errorHandler);
  return { app, indexer, financialMonitor, beginDrain: () => { draining = true; } };
}
