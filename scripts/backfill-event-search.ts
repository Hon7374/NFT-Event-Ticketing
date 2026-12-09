import mongoose from 'mongoose';
import { env, loadDeployment } from '../apps/api/src/config/index.js';
import { EventModel } from '../apps/api/src/models/index.js';
import { ChainService } from '../apps/api/src/services/chain.js';
import { eventSearchFields, eventSearchIndexVersion } from '../apps/api/src/services/event-search-index.js';

const [action, expectedScope] = process.argv.slice(2);
if (action !== '--plan' && action !== '--apply') throw new Error('Usage: node --import tsx scripts/backfill-event-search.ts --plan|--apply <scope>');
const chain = new ChainService(await loadDeployment());
try {
  if (!expectedScope || expectedScope !== chain.scope) throw new Error('Deployment scope confirmation does not match the manifest.');
  if (action === '--apply' && (env.APP_ENV === 'production' || env.APP_ENV === 'staging')) {
    throw new Error('Run this backfill against a development or test copy only.');
  }
  await chain.assertReady();
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  const filter = { scope: chain.scope, eventId: { $type: 'string' as const }, searchIndexVersion: { $ne: eventSearchIndexVersion } };
  const pendingBefore = await EventModel.countDocuments(filter);
  let updated = 0;
  if (action === '--apply') {
    const cursor = EventModel.find(filter).select('name description location').lean().cursor({ batchSize: 100 });
    for await (const row of cursor) {
      const { name, description, location } = row;
      if (![name, description, location].every(value => typeof value === 'string')) continue;
      const result = await EventModel.updateOne({ ...filter, _id: row._id, name, description, location },
        { $set: eventSearchFields({ name, description, location }) }, { timestamps: false });
      updated += result.modifiedCount;
    }
  }
  console.log(JSON.stringify({ action, scope: chain.scope, pendingBefore, updated, pendingAfter: await EventModel.countDocuments(filter) }));
} finally {
  chain.provider.destroy();
  await mongoose.disconnect();
}
