import mongoose from 'mongoose';
import { env, loadDeployment } from '../apps/api/src/config/index.js';
import { DisputeEvidenceModel, EventModel } from '../apps/api/src/models/index.js';
import { ChainService } from '../apps/api/src/services/chain.js';
import { saveBackup } from './backup-store.js';

const file = process.argv[2];
if (!file) throw Error('Usage: npm run backup -- <new-encrypted-backup-file>');
const started = performance.now();
const chain = new ChainService(await loadDeployment());
try {
  const expectedScope = process.env.NFTICKET_BACKUP_EXPECTED_SCOPE;
  if (expectedScope && expectedScope !== chain.scope) throw new Error('Backup deployment scope mismatch.');
  await chain.assertReady();
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  const session = await mongoose.startSession();
  try {
    const snapshot = await session.withTransaction(async () => {
      const createdAt = new Date().toISOString();
      const rows = await EventModel.find({ scope: chain.scope }).select('-eventId -createdTx').limit(10001).session(session).lean();
      if (rows.length > 10000) throw Error('Snapshot supports at most 10,000 metadata records.');
      const evidence = chain.deployment.version === 4
        ? await DisputeEvidenceModel.find({ scope: chain.scope }).limit(10001).session(session).lean() : undefined;
      if (evidence && evidence.length > 10000) throw Error('Snapshot supports at most 10,000 evidence records.');
      return { rows, evidence, createdAt };
    }, { readConcern: { level: 'snapshot' }, readPreference: 'primary' });
    const { rpcUrl: _privateRpc, ...deployment } = chain.deployment;
    const manifest = await saveBackup(file, { version: 1, createdAt: snapshot.createdAt, scope: chain.scope, records: snapshot.rows.length },
      mongoose.mongo.BSON.EJSON.stringify({ deployment, metadata: snapshot.rows, ...(snapshot.evidence ? { evidence: snapshot.evidence } : {}) }));
    console.log(JSON.stringify({ ...manifest, durationMs: Math.ceil(performance.now() - started) }));
  } finally {
    await session.endSession();
  }
} catch {
  throw Error('Backup failed. Check snapshot support, deployment, mounted key and output path.');
} finally {
  chain.provider.destroy();
  await mongoose.disconnect().catch(() => undefined);
}
