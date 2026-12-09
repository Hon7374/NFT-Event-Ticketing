import { createShutdown } from './shutdown.js';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { env, loadDeployment } from './config/index.js';
import { ChainService } from './services/chain.js';
import { initModels } from './models/index.js';

const chain = new ChainService(await loadDeployment());
try {
  await chain.assertReady();
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000, socketTimeoutMS: 5000, heartbeatFrequencyMS: 1000 });
  await initModels();
} catch {
  chain.provider.destroy();
  await mongoose.disconnect().catch(() => undefined);
  throw new Error('API dependencies are unavailable or the deployment configuration is invalid.');
}
const { app, indexer, financialMonitor, beginDrain } = createApp(chain);
await indexer.sync();
financialMonitor.poll();
const server = app.listen(env.PORT, env.API_BIND_HOST, () => { console.log(`NFTicket API listening on port ${env.PORT}`); });
const timer = setInterval(() => { void indexer.sync().catch(() => console.error('Indexer sync failed')); }, env.INDEXER_INTERVAL_MS);
const financialTimer = setInterval(financialMonitor.poll, 60_000);
const shutdown = createShutdown(server, {
  begin: () => { beginDrain(); clearInterval(timer); clearInterval(financialTimer); },
  stopIndexer: async () => { await Promise.all([indexer.stop(), financialMonitor.stop()]); },
  disconnect: () => mongoose.disconnect(),
  destroy: () => chain.provider.destroy(),
  timeoutMs: env.SHUTDOWN_TIMEOUT_MS,
  forceExit: () => process.exit(1),
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { void shutdown().then(ok => { if (!ok) process.exitCode = 1; }); });
}
