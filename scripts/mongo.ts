import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';

// A real mongod process using persistent local storage. Development only, no auth.
const dbPath = resolve('.local/mongo');
await mkdir(dbPath, { recursive: true });
const mongo = await MongoMemoryServer.create({
  binary: { version: '8.0.17', downloadDir: resolve('.cache/mongodb') },
  instance: { ip: '127.0.0.1', port: 27017, dbPath, storageEngine: 'wiredTiger', dbName: 'nfticket' },
});
console.log(`MongoDB thật (development): ${mongo.getUri('nfticket')} — dữ liệu tại ${dbPath}`);
console.log('Giữ terminal này mở. Ctrl+C để dừng.');
process.once('SIGINT', () => { void mongo.stop().then(() => process.exit(0)); });
process.once('SIGTERM', () => { void mongo.stop().then(() => process.exit(0)); });
await new Promise<void>(() => { /* Retain mongod until shutdown. */ });
