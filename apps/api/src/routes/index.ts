import { Router } from 'express';
import rateLimit, { type Store } from 'express-rate-limit';
import type { ChainService } from '../services/chain.js';
import { EventService } from '../services/events.js';
import type { Indexer } from '../services/indexer.js';
import { authController } from '../controllers/auth.js';
import { eventController } from '../controllers/events.js';
import { ticketController } from '../controllers/tickets.js';
import { checkinController } from '../controllers/checkin.js';
import { financialController } from '../controllers/financial.js';
import { requireSession, sessionAddress } from '../middlewares/auth.js';
import type { uploadController } from '../controllers/uploads.js';
import { parseId } from '../validators/index.js';
import { governanceController } from '../controllers/governance.js';

export function apiRouter(chain: ChainService, indexer: Indexer, uploads: ReturnType<typeof uploadController>,
  store: (bucket: string) => Store | undefined = () => undefined) {
  const router = Router();
  const events = new EventService(chain);
  const auth = authController(chain);
  const event = eventController(chain, events, indexer);
  const tickets = ticketController(chain, events);
  const checkin = checkinController(chain, events, indexer);
  const financial = financialController(chain, indexer);
  const governance = governanceController(chain, indexer, events);
  const session = requireSession(chain);
  const authLimit = rateLimit({ store: store('auth'), windowMs: 10 * 60_000, limit: 40, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: { code: 'RATE_LIMIT', message: 'Quá nhiều yêu cầu xác thực. Hãy thử lại sau.' } } });
  const checkinWalletLimit = rateLimit({ store: store('checkin-wallet'), windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
    identifier: 'checkin-wallet', keyGenerator: (_req, res) => sessionAddress(res).toLowerCase(),
    message: { error: { code: 'RATE_LIMIT', message: 'Ví đã gửi quá nhiều yêu cầu kiểm vé. Hãy thử lại sau.' } } });
  // Only shared deployment readiness is cached. Each request checks its own session and roles.
  let deploymentReadyUntil = 0;
  let probe: Promise<void> | undefined;
  router.use(async (req, _res, next) => {
    if (req.path === '/auth/nonce' || req.path === '/auth/logout' || req.path.startsWith('/metadata/events/')) {
      next(); return;
    }
    if (Date.now() >= deploymentReadyUntil) {
      probe ??= chain.assertReady().then(() => { deploymentReadyUntil = Date.now() + 1000; }).finally(() => { probe = undefined; });
      await probe;
    }
    next();
  });
  router.post('/auth/nonce', authLimit, auth.nonce);
  router.post('/auth/verify', authLimit, auth.verify);
  router.post('/auth/logout', auth.logout);
  router.get('/auth/me', session, auth.me);
  router.get('/events', async (req, res, next) => {
    if (req.query.managed || req.query.staff) session(req, res, next); else next();
  }, event.list);
  router.post('/events', session, event.create);
  router.post('/uploads', session, async (req, res, next) => {
    try { await chain.requireOrganizer(sessionAddress(res)); next(); } catch (error) { next(error); }
  }, uploads.upload);
  router.post('/events/drafts/:metadataId/publish', session, event.publish);
  router.get('/events/:id', event.detail);
  router.get('/events/:id/financials', financial.event);
  router.get('/governance/access', session, governance.access);
  router.get('/governance/cases', session, governance.cases);
  router.get('/events/:id/governance', async (req, res) => { res.json(await chain.governance(parseId(req.params.id))); });
  router.get('/events/:id/governance/court', session, governance.courtAccess);
  router.get('/events/:id/governance/quorum', session, governance.quorum);
  router.get('/events/:id/governance/history', session, governance.history);
  router.post('/events/:id/governance/evidence/:tokenId', session, governance.saveEvidence);
  router.get('/events/:id/governance/evidence/:tokenId', session, governance.readEvidence);
  router.put('/events/:id', session, event.update);
  router.get('/metadata/events/:metadataId', event.metadata);
  router.get('/tickets/owner/:address', tickets.owner);
  router.get('/tickets/refunds/history', session, financial.history);
  router.get('/tickets/:tokenId/refund', session, financial.refund);
  router.get('/tickets/:tokenId', tickets.detail);
  router.post('/checkin/verify', session, checkinWalletLimit, checkin.verify);
  router.get('/checkin/history', session, checkin.history);
  router.get('/statistics/events/:id', session, event.statistics);
  router.get('/statistics/overview', session, event.overview);
  router.post('/transactions/financial/verify', session, financial.verify);
  router.post('/sync', session, async (_req, res) => { await indexer.sync(); res.json({ synchronized: true }); });
  return router;
}
