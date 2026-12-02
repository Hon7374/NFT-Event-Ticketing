import mongoose from 'mongoose';
import { loadDeployment } from '../apps/api/src/config/index.js';
import { CursorModel, EventModel, initModels, TransactionModel } from '../apps/api/src/models/index.js';
import { ChainService } from '../apps/api/src/services/chain.js';
import { Indexer } from '../apps/api/src/services/indexer.js';
import { openBackup } from './backup-store.js';

const [file, database] = process.argv.slice(2);
const uri = process.env.NFTICKET_RESTORE_MONGO_URI;
if (!file || !database || !/^nfticket_restore_[a-z0-9_]{4,48}$/.test(database) ||
    !uri || !/^mongodb:\/\/(127\.0\.0\.1|localhost):[0-9]+(?:\/\?(?:replicaSet=[A-Za-z0-9_-]+))?$/.test(uri)) {
  throw Error('Specify a new nfticket_restore_* database and a loopback NFTICKET_RESTORE_MONGO_URI.');
}
const started = performance.now();
const chain = new ChainService(await loadDeployment());
try {
  await chain.assertReady();
  const { header, plaintext } = await openBackup(file, chain.scope);
  const snapshot = mongoose.mongo.BSON.EJSON.parse(plaintext) as { metadata: Record<string, unknown>[]; deployment: { address: string; transactionHash: string } };
  if (!Array.isArray(snapshot.metadata) || snapshot.metadata.length !== header.records ||
      snapshot.deployment.address.toLowerCase() !== chain.deployment.address.toLowerCase() ||
      snapshot.deployment.transactionHash !== chain.deployment.transactionHash ||
      snapshot.metadata.some(row => row.scope !== chain.scope || 'eventId' in row || 'createdTx' in row)) throw Error('Backup metadata does not match the selected deployment.');
  await mongoose.connect(uri, { dbName: database, serverSelectionTimeoutMS: 5000 });
  if ((await mongoose.connection.db!.listCollections().toArray()).length) throw Error('Restore requires an empty target database.');
  await initModels();
  if (snapshot.metadata.length) await EventModel.insertMany(snapshot.metadata);
  await new Indexer(chain).sync();
  const [restored, linked, cursor, transactions] = await Promise.all([
    EventModel.countDocuments({ scope: chain.scope }),
    EventModel.countDocuments({ scope: chain.scope, eventId: { $type: 'string' } }),
    CursorModel.findOne({ scope: chain.scope }).lean(), TransactionModel.countDocuments({ scope: chain.scope }),
  ]);
  if (restored !== header.records || !cursor) throw Error('Restore verification failed.');
  if (chain.isV2) {
    const count = Number(await chain.contract.getFunction('eventCount')());
    let obligations = 0n;
    for (let id = 1; id <= count; id++) {
      const financial = await chain.financials(String(id));
      obligations += BigInt(financial.escrow) + BigInt(financial.withdrawable);
    }
    const total = await chain.contract.getFunction('totalLiability')() as bigint;
    if (obligations !== total || total > await chain.provider.getBalance(chain.deployment.address)) throw Error('On-chain reconciliation failed.');
  }
  console.log(JSON.stringify({ ...header, restored, linked, cursor: cursor.blockNumber, transactions,
    rtoMs: Math.ceil(performance.now() - started), recoveryPointAgeMs: Date.now() - Date.parse(header.createdAt) }));
} finally {
  chain.provider.destroy();
  await mongoose.disconnect().catch(() => undefined);
}
