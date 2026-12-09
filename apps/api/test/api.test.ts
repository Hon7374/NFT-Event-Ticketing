import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer as httpServer } from 'node:http';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createTestRpc } from '../../../packages/contracts/test-rpc.js';
import { Contract, ContractFactory, JsonRpcProvider, parseEther, type JsonRpcSigner } from 'ethers';
import { checkinTypes, proofDomain, type CheckinProof, type Deployment, type EventMetadata, type EventView, type TicketView } from '@nfticket/shared';
import { createApp } from '../src/app.js';
import { root } from '../src/config/index.js';
import { ChainService } from '../src/services/chain.js';
import { EventService } from '../src/services/events.js';
import { EventModel, CheckinLogModel, CursorModel, NonceModel, TransactionModel, initModels } from '../src/models/index.js';
import { Indexer } from '../src/services/indexer.js';

describe('Express + real MongoDB + real Hardhat EVM', { concurrency: false }, () => {
  let mongo: MongoMemoryServer, rpc: Awaited<ReturnType<typeof createTestRpc>>, provider: JsonRpcProvider, chain: ChainService;
  let app: ReturnType<typeof createApp>['app'], indexer: ReturnType<typeof createApp>['indexer'];
  let c: Contract, admin: JsonRpcSigner, buyer: JsonRpcSigner, staff: JsonRpcSigner, stranger: JsonRpcSigner;
  const metadata: EventMetadata = { name: 'Integration — EPU', description: 'Sự kiện được tạo và kiểm thử bằng giao dịch thật trong EVM.', location: 'Hội trường EPU', image: '/images/tech.svg', category: 'Công nghệ' };
  const price = parseEther('0.01');
  let adminCookie: string, staffCookie: string, eventId: string, tokenId: string, proof: CheckinProof;
  async function login(signer: JsonRpcSigner) {
    const address = await signer.getAddress();
    const nonce = await request(app).post('/api/auth/nonce').send({ address }).expect(200);
    const signature = await signer.signMessage(nonce.body.message as string);
    const verified = await request(app).post('/api/auth/verify').send({ address, nonce: nonce.body.nonce, signature }).expect(200);
    const cookies = verified.headers['set-cookie']; assert.ok(cookies?.[0]);
    return { cookie: String(cookies[0]).split(';')[0]!, nonce: nonce.body.nonce as string, signature, address };
  }
  before(async () => {
    mongo = await MongoMemoryServer.create({ binary: { version: '8.0.17', downloadDir: resolve(root, '.cache/mongodb') } });
    await mongoose.connect(mongo.getUri('nfticket_api_test'), { serverSelectionTimeoutMS: 1500, heartbeatFrequencyMS: 500 }); await initModels();
    rpc = await createTestRpc(); const address = await rpc.listen();
    const rpcUrl = `http://127.0.0.1:${address.port}`;
    provider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1 });
    admin = await provider.getSigner(0); buyer = await provider.getSigner(1); staff = await provider.getSigner(2); stranger = await provider.getSigner(3);
    const artifact = JSON.parse(await readFile(resolve(root, 'packages/contracts/artifacts/contracts/EventTicketNFT.sol/EventTicketNFT.json'), 'utf8')) as { abi: ConstructorParameters<typeof ContractFactory>[0]; bytecode: string };
    const deployed = await new ContractFactory(artifact.abi, artifact.bytecode, admin).deploy(await admin.getAddress()); await deployed.waitForDeployment();
    const receipt = (await deployed.deploymentTransaction()!.wait())!;
    const deployment: Deployment = { address: await deployed.getAddress(), chainId: 31337, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash, transactionHash: receipt.hash, genesisHash: (await provider.getBlock(0))!.hash!, admin: await admin.getAddress(), rpcUrl, name: 'Test Hardhat', explorer: null };
    chain = new ChainService(deployment, rpcUrl); c = new Contract(deployment.address, artifact.abi, admin);
    ({ app, indexer } = createApp(chain));
    adminCookie = (await login(admin)).cookie;
    staffCookie = (await login(staff)).cookie;
  });
  after(async () => { chain?.provider.destroy(); provider?.destroy(); await rpc?.close(); await mongoose.disconnect(); await mongo?.stop(); });
  it('checks health/config without exposing private RPC configuration', async () => {
    await request(app).get('/api/health').expect(200);
    const r = await request(app).get('/api/config').expect(200);
    assert.equal(r.body.deployment.address, chain.deployment.address);
    assert.equal(r.body.proofTtl, 90);
    assert.equal(r.body.deployment.rpcUrl, 'http://127.0.0.1:8545');
  });
  it('requires a wallet session for protected data and metadata writes', async () => {
    await request(app).post('/api/events').send(metadata).expect(401);
    await request(app).get('/api/events?managed=true').expect(401);
    await request(app).get('/api/checkin/history?eventId=1').expect(401);
    await request(app).get('/api/statistics/events/1').expect(401);
  });
  it('isolates check-in quotas per authenticated wallet on the same network', async () => {
    const checkinApp = createApp(chain).app;
    const secondStaffCookie = (await login(staff)).cookie;
    const verify = (cookie: string) => request(checkinApp).post('/api/checkin/verify').set('Cookie', cookie).send({});
    await verify('').expect(401);
    for (let attempt = 0; attempt < 60; attempt++) await verify(staffCookie).expect(400);
    await verify(secondStaffCookie).expect(429);
    await verify(adminCookie).expect(400);
    await request(checkinApp).get('/api/health').expect(200);
  });
  it('requires the deployment receipt to identify the configured contract', async () => {
    const artifact = JSON.parse(await readFile(resolve(root, 'packages/contracts/artifacts/contracts/EventTicketNFT.sol/EventTicketNFT.json'), 'utf8'));
    const other = await new ContractFactory(artifact.abi, artifact.bytecode, admin).deploy(await admin.getAddress());
    await other.waitForDeployment();
    const wrong = new ChainService({ ...chain.deployment, address: await other.getAddress() }, chain.deployment.rpcUrl);
    try { await assert.rejects(wrong.assertReady(), { code: 'DEPLOYMENT_MISMATCH' }); }
    finally { wrong.provider.destroy(); }
  });
  it('keeps liveness and DB-only requests available while RPC is offline, then recovers using the same session', async () => {
    let online = false;
    const proxy = httpServer(async (req, res) => {
      if (!online) { res.writeHead(503).end(); return; }
      try {
        const chunks = [];
        for await (const chunk of req) chunks.push(Buffer.from(chunk));
        const upstream = await fetch(chain.deployment.rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: Buffer.concat(chunks) });
        res.writeHead(upstream.status, { 'content-type': 'application/json' }).end(await upstream.text());
      } catch { res.writeHead(503).end(); }
    });
    await new Promise<void>(ok => proxy.listen(0, '127.0.0.1', ok));
    const address = proxy.address(); assert.ok(address && typeof address !== 'string');
    const alternate = new ChainService(chain.deployment, 'http://127.0.0.1:' + address.port);
    const instance = createApp(alternate);
    try {
      await request(instance.app).get('/api/live').expect(200);
      await request(instance.app).post('/api/auth/nonce').send({ address: await buyer.getAddress() }).expect(200);
      await request(instance.app).get('/api/health').expect(503);
      await assert.rejects(instance.indexer.sync());
      await request(instance.app).get('/api/statistics/overview').set('Cookie', adminCookie).expect(503);
      online = true;
      await request(instance.app).get('/api/config').expect(200);
      await request(instance.app).get('/api/health').expect(503);
      await request(instance.app).get('/api/statistics/overview').set('Cookie', adminCookie).expect(200);
      await request(instance.app).get('/api/health').expect(200);
      instance.beginDrain();
      assert.equal((await request(instance.app).get('/api/health').expect(503)).body.error.code, 'SERVICE_DRAINING');
      await request(instance.app).get('/api/live').expect(200);
      await instance.indexer.stop();
      await assert.rejects(instance.indexer.sync(), { code: 'SERVICE_DRAINING' });
    } finally {
      alternate.provider.destroy(); proxy.closeAllConnections();
      await new Promise<void>(ok => proxy.close(() => ok()));
    }
  });
  it('returns an empty first page for a new chain and a wallet without NFTs', async () => {
    for (const url of ['/api/events', `/api/tickets/owner/${await buyer.getAddress()}`]) {
      const result = await request(app).get(url).expect(200);
      assert.deepEqual(result.body, { items: [], total: 0, page: 1, limit: 12 });
    }
  });
  it('rejects invalid page and limit on both public list endpoints', async () => {
    for (const url of ['/api/events', `/api/tickets/owner/${await buyer.getAddress()}`]) {
      for (const query of ['page=0', 'page=1.5', 'page=invalid', 'page=100001', 'limit=-1', 'limit=51']) {
        const result = await request(app).get(`${url}?${query}`).expect(400);
        assert.equal(result.body.error.code, 'INVALID_INPUT');
      }
    }
  });
  it('rejects a forged auth signature and consumes valid nonces once', async () => {
    const address = await buyer.getAddress();
    const challenge = await request(app).post('/api/auth/nonce').send({ address }).expect(200);
    await request(app).post('/api/auth/verify').send({ address, nonce: challenge.body.nonce, signature: await stranger.signMessage(challenge.body.message as string) }).expect(401);
    const valid = { address, nonce: challenge.body.nonce, signature: await buyer.signMessage(challenge.body.message as string) };
    await request(app).post('/api/auth/verify').send(valid).expect(200);
    await request(app).post('/api/auth/verify').send(valid).expect(401);
  });
  it('atomically rejects parallel reuse of a login nonce', async () => {
    const address = await stranger.getAddress();
    const challenge = await request(app).post('/api/auth/nonce').send({ address });
    const body = { address, nonce: challenge.body.nonce, signature: await stranger.signMessage(challenge.body.message as string) };
    const results = await Promise.all([request(app).post('/api/auth/verify').send(body), request(app).post('/api/auth/verify').send(body)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 401]);
  });
  it('rejects expired login nonces even before Mongo TTL cleanup', async () => {
    const address = await stranger.getAddress(); const challenge = await request(app).post('/api/auth/nonce').send({ address });
    await NonceModel.updateOne({ nonce: challenge.body.nonce }, { $set: { expiresAt: new Date(0) } });
    await request(app).post('/api/auth/verify').send({ address, nonce: challenge.body.nonce, signature: await stranger.signMessage(challenge.body.message as string) }).expect(401);
  });
  it('rejects login challenges belonging to a different deployment scope', async () => {
    const address = await stranger.getAddress(); const challenge = await request(app).post('/api/auth/nonce').send({ address });
    await NonceModel.updateOne({ nonce: challenge.body.nonce }, { $set: { scope: 'old-deployment' } });
    await request(app).post('/api/auth/verify').send({ address, nonce: challenge.body.nonce, signature: await stranger.signMessage(challenge.body.message as string) }).expect(401);
  });
  it('rejects untrusted origins and malformed inputs', async () => {
    await request(app).post('/api/events').set('Cookie', adminCookie).set('Origin', 'https://untrusted.test').send(metadata).expect(403);
    await request(app).post('/api/events').set('Cookie', adminCookie).send({ ...metadata, image: 'javascript:alert(1)' }).expect(400);
    await request(app).get('/api/events?limit=1000').expect(400);
    await request(app).get('/api/events/not-a-number').expect(400);
    await request(app).post('/api/auth/nonce').send({ address: 'invalid' }).expect(400);
  });
  it('uses current on-chain organizer permissions on every protected write', async () => {
    const user = await login(stranger);
    await request(app).post('/api/events').set('Cookie', user.cookie).send(metadata).expect(403);
    const role = await c.getFunction('ORGANIZER_ROLE')();
    await (await c.getFunction('grantRole')(role, user.address)).wait();
    await request(app).post('/api/events').set('Cookie', user.cookie).send(metadata).expect(201);
    await (await c.getFunction('revokeRole')(role, user.address)).wait();
    await request(app).post('/api/events').set('Cookie', user.cookie).send(metadata).expect(403);
  });
  it('creates metadata, confirms EventCreated, and publishes the real event', async () => {
    const draft = await request(app).post('/api/events').set('Cookie', adminCookie).send(metadata).expect(201);
    await request(app).post(`/api/events/drafts/${draft.body.metadataId}/publish`).set('Cookie', adminCookie).send({ transactionHash: `0x${'11'.repeat(32)}` }).expect(409);
    const now = Math.max(await chain.now(), Math.floor(Date.now() / 1000));
    const tx = await c.getFunction('createEvent')(price, 5, now - 30, now + 900, now + 1800, now + 7200, draft.body.metadataURI);
    const receipt = (await tx.wait())!;
    const published = await request(app).post(`/api/events/drafts/${draft.body.metadataId}/publish`).set('Cookie', adminCookie).send({ transactionHash: receipt.hash }).expect(200);
    eventId = published.body.eventId as string;
    assert.equal(published.body.name, metadata.name); assert.equal(published.body.sold, 0); assert.equal(published.body.status, 'open');
    await request(app).get(`/api/metadata/events/${draft.body.metadataId}`).expect(200);
    const listing = await request(app).get('/api/events?search=EPU&status=open').expect(200); assert.equal(listing.body.total, 1);
    await (await c.getFunction('setCheckinStaff')(eventId, await staff.getAddress(), true)).wait();
  });
  it('does not allow another authenticated wallet to edit event metadata or read revenue', async () => {
    const user = await login(stranger);
    await request(app).put(`/api/events/${eventId}`).set('Cookie', user.cookie).send(metadata).expect(403);
    await request(app).get(`/api/statistics/events/${eventId}`).set('Cookie', user.cookie).expect(403);
    await request(app).put(`/api/events/${eventId}`).set('Cookie', adminCookie).send({ ...metadata, price: '1' }).expect(400);
  });
  it('purchases real NFTs and reads ownership and exact revenue from chain', async () => {
    await (await c.connect(buyer).getFunction('buyTicket')(eventId, 2, { value: price * 2n })).wait();
    const owned = await request(app).get(`/api/tickets/owner/${await buyer.getAddress()}`).expect(200);
    assert.equal(owned.body.total, 2); tokenId = owned.body.items[0].tokenId as string;
    assert.equal(owned.body.items[0].owner, (await buyer.getAddress()).toLowerCase());
    const stats = await request(app).get(`/api/statistics/events/${eventId}`).set('Cookie', adminCookie).expect(200);
    assert.equal(stats.body.sold, 2); assert.equal(stats.body.remaining, 3); assert.equal(stats.body.revenue, (price * 2n).toString());
  });
  it('synchronizes chain events idempotently, including concurrent sync calls', async () => {
    await Promise.all([indexer.sync(), indexer.sync(), indexer.sync()]);
    const count = await TransactionModel.countDocuments({ scope: chain.scope }); await indexer.sync();
    assert.equal(await TransactionModel.countDocuments({ scope: chain.scope }), count);
    assert.equal(await TransactionModel.countDocuments({ scope: chain.scope, type: 'TicketPurchased' }), 1);
  });
  it('validates a signed QR but does not mark a ticket used without a chain transaction', async () => {
    const nonce = (await chain.ticket(tokenId)).nonce;
    const message = { tokenId, eventId, nonce, deadline: Math.floor(Date.now() / 1000) + 90 };
    proof = { version: 1, chainId: 31337, contract: chain.deployment.address, ...message, signature: await buyer.signTypedData(proofDomain(31337, chain.deployment.address), checkinTypes, message) };
    const verified = await request(app).post('/api/checkin/verify').set('Cookie', staffCookie).send({ proof, eventId }).expect(200);
    assert.equal(verified.body.valid, true); assert.equal((await chain.ticket(tokenId)).used, false);
    assert.equal(await CheckinLogModel.countDocuments({ result: 'confirmed' }), 0);
  });
  it('rejects wrong chain, expired proof, forged signature and unauthorized staff', async () => {
    await request(app).post('/api/checkin/verify').set('Cookie', staffCookie).send({ proof: { ...proof, chainId: 1 }, eventId }).expect(400);
    await request(app).post('/api/checkin/verify').set('Cookie', staffCookie).send({ proof: { ...proof, deadline: 1 }, eventId }).expect(409);
    await request(app).post('/api/checkin/verify').set('Cookie', staffCookie).send({ proof: { ...proof, signature: `0x${'00'.repeat(65)}` }, eventId }).expect(409);
    const user = await login(stranger);
    await request(app).post('/api/checkin/verify').set('Cookie', user.cookie).send({ proof, eventId }).expect(403);
  });
  it('records check-in only after a real confirmed staff transaction and rejects replay', async () => {
    const receipt = await (await c.connect(staff).getFunction('checkInWithProof')(proof.tokenId, proof.eventId, proof.nonce, proof.deadline, proof.signature)).wait(); assert.equal(receipt?.status, 1);
    await indexer.sync(); assert.equal((await chain.ticket(tokenId)).used, true);
    const repeated = await request(app).post('/api/checkin/verify').set('Cookie', staffCookie).send({ proof, eventId }).expect(409); assert.equal(repeated.body.error.code, 'TICKET_USED');
    await indexer.sync(); assert.equal(await CheckinLogModel.countDocuments({ result: 'confirmed' }), 1);
    const stats = await request(app).get(`/api/statistics/events/${eventId}`).set('Cookie', adminCookie).expect(200); assert.equal(stats.body.checkedIn, 1);
    const history = await request(app).get(`/api/checkin/history?eventId=${eventId}`).set('Cookie', staffCookie).expect(200); assert.ok(history.body.items.some((i: { result: string }) => i.result === 'confirmed'));
  });
  it('invalidates old proofs after an NFT transfer', async () => {
    const id = '2'; const t = await chain.ticket(id); const message = { tokenId: id, eventId, nonce: t.nonce, deadline: Math.floor(Date.now() / 1000) + 90 };
    const oldProof = { ...proof, ...message, signature: await buyer.signTypedData(proofDomain(31337, chain.deployment.address), checkinTypes, message) };
    await (await c.connect(buyer).getFunction('transferFrom')(await buyer.getAddress(), await stranger.getAddress(), id)).wait();
    const r = await request(app).post('/api/checkin/verify').set('Cookie', staffCookie).send({ proof: oldProof, eventId }).expect(409); assert.equal(r.body.error.code, 'STALE_NONCE');
    const owned = await request(app).get(`/api/tickets/owner/${await stranger.getAddress()}`).expect(200); assert.equal(owned.body.total, 1);
  });
  it('updates allowed metadata and revokes sessions on logout', async () => {
    await request(app).put(`/api/events/${eventId}`).set('Cookie', adminCookie).send({ ...metadata, name: 'EPU — đã cập nhật' }).expect(200);
    const session = await login(stranger);
    await request(app).get('/api/auth/me').set('Cookie', session.cookie).expect(200);
    await request(app).post('/api/auth/logout').set('Cookie', session.cookie).expect(204);
    await request(app).get('/api/auth/me').set('Cookie', session.cookie).expect(401);
  });
  it('rebuilds confirmed projections after an EVM reorg without duplicating or losing metadata', async () => {
    const snapshot = await provider.send('evm_snapshot', []);
    await (await c.connect(stranger).getFunction('buyTicket')(eventId, 1, { value: price })).wait();
    await indexer.sync();
    assert.equal(await TransactionModel.countDocuments({ type: 'TicketPurchased' }), 2);
    assert.equal((await chain.event(eventId)).sold, 3);
    await provider.send('evm_revert', [snapshot]);
    await indexer.sync();
    assert.equal(await TransactionModel.countDocuments({ type: 'TicketPurchased' }), 1);
    assert.equal((await chain.event(eventId)).sold, 2);
    assert.equal(await CheckinLogModel.countDocuments({ result: 'confirmed' }), 1);
    const event = await request(app).get(`/api/events/${eventId}`).expect(200);
    assert.equal(event.body.name, 'EPU — đã cập nhật');
  });
  it('rejects malformed QR JSON/schema without consuming any ticket', async () => {
    await request(app).post('/api/checkin/verify').set('Cookie', staffCookie).send({ eventId, proof: { tokenId: '2' } }).expect(400);
    await request(app).post('/api/checkin/verify').set('Cookie', staffCookie).set('Content-Type', 'application/json').send('{broken').expect(400);
    assert.equal((await chain.ticket('2')).used, false);
  });
  it('bounds RPC requests when an HTTP endpoint accepts but never responds', async () => {
    const stalled = httpServer((_req, _res) => { /* deliberate transport outage */ });
    await new Promise<void>(ok => stalled.listen(0, '127.0.0.1', ok));
    const address = stalled.address(); assert.ok(address && typeof address !== 'string');
    const unavailable = new ChainService(chain.deployment, `http://127.0.0.1:${address.port}`);
    const started = Date.now();
    try { await assert.rejects(unavailable.now()); assert.ok(Date.now() - started < 10000); }
    finally { unavailable.provider.destroy(); stalled.closeAllConnections(); await new Promise<void>(ok => stalled.close(() => ok())); }
  });
  it('paginates the unfiltered chain list without losing fallback metadata or totals', async () => {
    const now = (await provider.getBlock('latest'))!.timestamp;
    for (let index = 0; index < 4; index++) await (await c.getFunction('createEvent')(price, 5, now - 1, now + 300, now + 600, now + 7200, `unindexed-${index}`)).wait();
    const expected = await new EventService(chain).all();
    const page = await request(app).get('/api/events?page=2&limit=2').expect(200);
    assert.equal(page.body.total, expected.length);
    assert.deepEqual(page.body.items, expected.slice(2, 4));
    const empty = await request(app).get('/api/events?page=100&limit=2').expect(200);
    assert.equal(empty.body.total, expected.length); assert.deepEqual(empty.body.items, []);
  });
  it('applies metadata and authority filters before slicing a page', async () => {
    const expected = await new EventService(chain).all();
    const search = await request(app).get('/api/events?search=EPU&limit=1').expect(200);
    const matches = expected.filter(event => `${event.name} ${event.description} ${event.location}`.toLocaleLowerCase('vi').includes('epu'));
    assert.equal(search.body.total, matches.length); assert.deepEqual(search.body.items, matches.slice(0, 1));
    const managedResponse = await request(app).get('/api/events?managed=true&limit=2').set('Cookie', adminCookie);
    assert.equal(managedResponse.status, 200, JSON.stringify(managedResponse.body));
    const managed = managedResponse.body;
    const owned = expected.filter(event => event.organizer === chain.deployment.admin.toLowerCase());
    assert.equal(managed.total, owned.length); assert.deepEqual(managed.items, owned.slice(0, 2));
  });
  it('returns stable first, middle and last pages in descending on-chain ID order', async () => {
    const count = Number(await c.getFunction('eventCount')());
    assert.ok(count >= 5);
    const ids: string[] = [];
    for (let page = 1; page <= Math.ceil(count / 2); page++) {
      const url = `/api/events?page=${page}&limit=2`;
      const { body } = await request(app).get(url).expect(200);
      assert.deepEqual((await request(app).get(url).expect(200)).body, body);
      assert.equal(body.page, page);
      assert.equal(body.limit, 2);
      assert.equal(body.total, count);
      for (const event of body.items as EventView[]) {
        ids.push(event.eventId);
        const onChain = await c.getFunction('getEventDetails')(event.eventId);
        assert.equal(event.price, onChain.price.toString());
        assert.equal(event.sold, Number(onChain.sold));
      }
    }
    assert.deepEqual(ids, Array.from({ length: count }, (_, i) => String(count - i)));
  });
  it('filters changed chain status and searchable fallback metadata before pagination', async () => {
    const id = (await c.getFunction('eventCount')()).toString();
    await (await c.getFunction('updateEventStatus')(id, false)).wait();
    const paused = await request(app).get('/api/events?status=paused&limit=1').expect(200);
    assert.equal(paused.body.total, 1);
    assert.equal(paused.body.items[0].eventId, id);
    const text = encodeURIComponent('chưa có metadata');
    const filtered = await request(app).get(`/api/events?search=${text}&status=open&limit=1&page=2`).expect(200);
    assert.equal(filtered.body.total, Number(id) - 2);
    assert.equal(filtered.body.items[0].eventId, String(Number(id) - 2));
    const empty = await request(app).get('/api/events?search=no-matching-restoration-record').expect(200);
    assert.equal(empty.body.total, 0);
    assert.deepEqual(empty.body.items, []);
  });
  it('accepts search candidates only when their metadata owner and URI match the chain', async () => {
    const filter = { scope: chain.scope, eventId };
    const original = await EventModel.findOne(filter).orFail().lean();
    try {
      await EventModel.updateOne(filter, { $set: { name: 'Vé Thử Nghiệm' } });
      const query = encodeURIComponent('VÉ THỬ NGHIỆM');
      const search = () => request(app).get(`/api/events?search=${query}&limit=2`).expect(200);
      assert.deepEqual((await search()).body.items.map((row: EventView) => row.eventId), [eventId]);
      await EventModel.updateOne(filter, { $set: { metadataURI: 'https://example.test/stale' } });
      assert.equal((await search()).body.total, 0);
      await EventModel.updateOne(filter, { $set: { metadataURI: original.metadataURI, organizer: stranger.address.toLowerCase() } });
      assert.equal((await search()).body.total, 0);
    } finally {
      await EventModel.updateOne(filter, { $set: { name: original.name, metadataURI: original.metadataURI, organizer: original.organizer } });
    }
  });
  it('groups NFT metadata across events while retaining live ownership, used flags and nonces', async () => {
    const now = await chain.now();
    await (await c.getFunction('createEvent')(price, 5, now - 1, now + 600, now + 900, now + 3600, 'unpublished-owner-fixture')).wait();
    const otherEvent = (await c.getFunction('eventCount')()).toString();
    await (await c.connect(buyer).getFunction('buyTicket')(otherEvent, 2, { value: 2n * price })).wait();
    const buyerAddress = await buyer.getAddress();
    const receiver = await (await provider.getSigner(7)).getAddress();
    const list = async (address: string): Promise<TicketView[]> => {
      const { body } = await request(app).get(`/api/tickets/owner/${address}`).expect(200);
      assert.equal(body.total, Number(await c.getFunction('balanceOf')(address)));
      assert.equal(body.items.length, body.total);
      for (const [i, ticket] of (body.items as TicketView[]).entries()) {
        assert.equal(ticket.tokenId, String(await c.getFunction('tokenOfOwnerByIndex')(address, i)));
        const live = await chain.ticket(ticket.tokenId);
        const { event, ...fields } = ticket;
        assert.deepEqual(fields, live);
        assert.equal(event.eventId, live.eventId);
      }
      return body.items;
    };
    const before = await list(buyerAddress);
    assert.ok(before.some(t => t.tokenId === tokenId && t.used && t.event.metadataAvailable));
    const newTickets = before.filter(t => t.eventId === otherEvent);
    assert.equal(newTickets.length, 2);
    assert.deepEqual(newTickets[0]!.event, newTickets[1]!.event);
    assert.equal(newTickets[0]!.event.metadataAvailable, false);
    assert.equal(newTickets[0]!.event.metadataId, null);
    assert.match(newTickets[0]!.event.name, /chưa có metadata/);
    assert.deepEqual(await list(receiver), []);
    const moved = newTickets[0]!;
    await (await c.connect(buyer).getFunction('transferFrom')(buyerAddress, receiver, moved.tokenId)).wait();
    assert.ok(!(await list(buyerAddress)).some(t => t.tokenId === moved.tokenId));
    const [received] = await list(receiver);
    assert.equal(received?.tokenId, moved.tokenId);
    assert.equal(received?.owner, receiver.toLowerCase());
    assert.equal(received?.nonce, String(BigInt(moved.nonce) + 1n));
  });
  it('returns fast 503 during a real MongoDB outage and recovers without losing records', async () => {
    const totalBefore = await TransactionModel.countDocuments();
    const ownerUrl = `/api/tickets/owner/${await buyer.getAddress()}`;
    const ownedBefore = (await request(app).get(ownerUrl).expect(200)).body;
    await mongo.stop({ doCleanup: false });
    const deadline = Date.now() + 8000;
    while (mongoose.connection.readyState === 1 && Date.now() < deadline) await new Promise(ok => setTimeout(ok, 100));
    const started = Date.now();
    const health = await request(app).get('/api/health').expect(503); assert.equal(health.body.mongo, false);
    const response = await request(app).get('/api/events').expect(503); assert.equal(response.body.error.code, 'DATABASE_UNAVAILABLE');
    const unavailable = await request(app).get(ownerUrl).expect(503);
    assert.equal(unavailable.body.error.code, 'DATABASE_UNAVAILABLE');
    assert.ok(Date.now() - started < 2000);
    await mongo.start(true);
    const recoveryDeadline = Date.now() + 10000;
    while (mongoose.connection.readyState !== 1 && Date.now() < recoveryDeadline) await new Promise(ok => setTimeout(ok, 100));
    await request(app).get('/api/health').expect(200);
    assert.deepEqual((await request(app).get(ownerUrl).expect(200)).body, ownedBefore);
    assert.equal(await TransactionModel.countDocuments(), totalBefore);
  });
  it('recovers the authenticated read path and replays events written during a database outage', async () => {
    await indexer.sync();
    const initialCount = await TransactionModel.countDocuments({ scope: chain.scope, type: 'EventCreated' });
    await mongo.stop({ doCleanup: false });
    try {
      await assert.rejects(indexer.sync());
      assert.ok(indexer.lastError);
      await request(app).get('/api/health').expect(503);
      const now = await chain.now();
      await (await c.getFunction('createEvent')(price, 3, now - 1, now + 600, now + 900, now + 3600, 'recovery-fixture')).wait();
    } finally {
      await mongo.start(true);
    }
    const deadline = Date.now() + 15000;
    let ready = false;
    while (!ready && Date.now() < deadline) {
      // The production timer retries this same sync operation after reconnect.
      await indexer.sync().catch(() => undefined);
      ready = (await request(app).get('/api/health')).body.ready === true;
      if (!ready) await new Promise(ok => setTimeout(ok, 150));
    }
    assert.ok(ready, 'health and indexer must recover before accepting traffic');
    for (let read = 0; read < 3; read++) {
      const managed = await request(app).get('/api/events?managed=true').set('Cookie', adminCookie).expect(200);
      assert.ok(managed.body.items.some((event: EventView) => event.metadataURI === 'recovery-fixture'));
      await indexer.sync();
      assert.equal(await TransactionModel.countDocuments({ scope: chain.scope, type: 'EventCreated' }), initialCount + 1);
    }
  });
  it('removes orphaned rows beyond a valid cursor after restart', async () => {
    await indexer.sync();
    const scope = chain.scope;
    const cursor = await CursorModel.findOne({ scope }).lean().orFail();
    const count = await TransactionModel.countDocuments({ scope });
    const snapshot = await provider.send('evm_snapshot', []);
    const now = await chain.now();
    const tx = await c.getFunction('createEvent')(price, 1, now - 1, now + 600, now + 900, now + 3600, 'partial-batch');
    await tx.wait();
    await indexer.sync();
    // Persist the same state as a crash between log writes and cursor commit.
    await CursorModel.updateOne({ scope }, { $set: { blockNumber: cursor.blockNumber, blockHash: cursor.blockHash } });
    await provider.send('evm_revert', [snapshot]);
    const restarted = new Indexer(chain);
    await restarted.sync();
    assert.equal(await TransactionModel.countDocuments({ scope, transactionHash: tx.hash }), 0);
    assert.equal(await TransactionModel.countDocuments({ scope }), count);
    await restarted.sync();
    assert.equal(await TransactionModel.countDocuments({ scope }), count);
  });
  it('confirms one admission and one projection for two simultaneous staff transactions', async () => {
    const now = await chain.now();
    await (await c.getFunction('createEvent')(price, 1, now - 1, now + 600, now + 900, now + 3600, 'admission-race')).wait();
    const id = String(await c.getFunction('eventCount')());
    await (await c.getFunction('setCheckinStaff')(id, await staff.getAddress(), true)).wait();
    const purchase = await (await c.connect(buyer).getFunction('buyTicket')(id, 1, { value: price })).wait();
    const transfer = purchase.logs.map((log: { topics: string[]; data: string }) => c.interface.parseLog(log))
      .find((log: { name: string } | null) => log?.name === 'Transfer');
    const token = String(transfer.args.tokenId);
    const message = { tokenId: token, eventId: id, nonce: 0, deadline: await chain.now() + 90 };
    const signature = await buyer.signTypedData(proofDomain(31337, chain.deployment.address), checkinTypes, message);
    await provider.send('evm_setAutomine', [false]);
    let hashes: string[];
    try {
      hashes = await Promise.all([admin, staff].map(async signer =>
        (await c.connect(signer).getFunction('checkInWithProof')(token, id, 0, message.deadline, signature, { gasLimit: 300000 })).hash as string));
      await provider.send('evm_mine', []);
    } finally {
      await provider.send('evm_setAutomine', [true]);
    }
    const receipts = await Promise.all(hashes.map(hash => provider.getTransactionReceipt(hash)));
    assert.deepEqual(receipts.map(receipt => receipt?.status).sort(), [0, 1]);
    const state = await chain.ticket(token);
    assert.equal(state.nonce, '1');
    assert.equal(state.used, true);
    await Promise.all([indexer.sync(), indexer.sync()]);
    assert.equal(await CheckinLogModel.countDocuments({ scope: chain.scope, tokenId: token, result: 'confirmed' }), 1);
    assert.equal(await TransactionModel.countDocuments({ scope: chain.scope, tokenId: token, type: 'TicketCheckedIn' }), 1);
  });
  it('revalidates a verified admission after a staff revocation, transfer, nonce change or deadline', async () => {
    const now = Math.max(await chain.now(), Math.floor(Date.now()/1000));
    await (await c.getFunction('createEvent')(price, 1, now-5, now+600, now+900, now+3600, 'post-verify')).wait();
    const id = String(await c.getFunction('eventCount')());
    const staffAddress = await staff.getAddress(), buyerAddress = await buyer.getAddress();
    await (await c.getFunction('setCheckinStaff')(id, staffAddress, true)).wait();
    await (await c.connect(buyer).getFunction('buyTicket')(id, 1, {value:price})).wait();
    const token = String(await c.getFunction('totalSupply')());
    const message = { tokenId: token, eventId: id, nonce: '0', deadline: now+90 };
    const signature = await buyer.signTypedData(proofDomain(31337,chain.deployment.address),checkinTypes,message);
    const admission = { ...message, version:1, chainId:31337, contract:chain.deployment.address, signature };
    for (const changed of ['staff', 'owner', 'nonce', 'expiry']) {
      const snapshot = await provider.send('evm_snapshot', []);
      try {
        await request(app).post('/api/checkin/verify').set('Cookie', staffCookie).send({eventId:id,proof:admission}).expect(200);
        if (changed === 'expiry') await provider.send('evm_setNextBlockTimestamp',[message.deadline+1]);
        if (changed === 'owner') await (await c.connect(buyer).getFunction('transferFrom')(buyerAddress,await stranger.getAddress(),token)).wait();
        if (changed === 'nonce') await (await c.connect(buyer).getFunction('invalidateProof')(token)).wait();
        if (changed === 'staff') await (await c.getFunction('setCheckinStaff')(id,staffAddress,false)).wait();
        await provider.send('evm_setAutomine',[false]);
        const tx = await c.connect(staff).getFunction('checkInWithProof')(token,id,0,message.deadline,signature,{gasLimit:300000});
        await provider.send('evm_mine',[]);
        assert.equal((await provider.getTransactionReceipt(tx.hash))?.status,0,changed);
        assert.equal(await c.getFunction('isTicketUsed')(token),false);
      } finally { await provider.send('evm_setAutomine',[true]); await provider.send('evm_revert',[snapshot]); }
    }
  });

  it('recovers each durable boundary of projection cleanup while preserving drafts and other scopes', async () => {
    const scope = chain.scope;
    await indexer.sync();
    const canonicalCount = await TransactionModel.countDocuments({scope});
    const confirmedCount = await CheckinLogModel.countDocuments({scope,result:'confirmed'});
    const metadataId = 'restart-cut-fixture';
    const foreign = await EventModel.create({ ...metadata, scope:scope+'-other', organizer:chain.deployment.admin, metadataId:metadataId+'-other', metadataURI:metadataId, eventId:'99999' });
    const draft = await EventModel.create({ ...metadata, scope, organizer:chain.deployment.admin, metadataId, metadataURI:metadataId });
    try {
      for (let cut = 1; cut <= 4; cut++) {
        await EventModel.updateOne({_id:draft._id},{$set:{eventId:'99999',createdTx:'orphan'}});
        await CursorModel.deleteOne({scope});
        if (cut >= 2) await EventModel.updateMany({scope},{$unset:{eventId:1,createdTx:1}});
        if (cut >= 3) await CheckinLogModel.deleteMany({scope,transactionHash:{$exists:true}});
        if (cut >= 4) await TransactionModel.deleteMany({scope});
        const restarted = new Indexer(chain);
        await Promise.all([restarted.sync(),restarted.sync()]);
        assert.equal(await TransactionModel.countDocuments({scope}),canonicalCount);
        assert.equal(await CheckinLogModel.countDocuments({scope,result:'confirmed'}),confirmedCount);
        const restored = await EventModel.findById(draft._id).lean().orFail();
        assert.equal(restored.eventId,undefined);
        assert.equal(restored.name,metadata.name);
        assert.equal((await EventModel.findById(foreign._id).lean().orFail()).eventId,'99999');
      }
    } finally { await EventModel.deleteMany({_id:{$in:[foreign._id,draft._id]}}); }
  });

  it('shows admins system-wide event totals while organizers see only their own events', async () => {
    const role = await c.getFunction('ORGANIZER_ROLE')();
    const organizerAddress = await stranger.getAddress();
    await (await c.getFunction('grantRole')(role, organizerAddress)).wait();
    const now = Math.max(await chain.now(), Math.floor(Date.now() / 1000));
    await (await c.connect(stranger).getFunction('createEvent')(
      price, 1, now - 1, now + 600, now + 900, now + 3600, 'system-wide-overview-fixture',
    )).wait();
    await indexer.sync();

    const publicEvents = await request(app).get('/api/events?limit=50').expect(200);
    const adminOverview = await request(app).get('/api/statistics/overview').set('Cookie', adminCookie).expect(200);
    assert.equal(adminOverview.body.totalEvents, publicEvents.body.total);

    const organizerCookie = (await login(stranger)).cookie;
    const organizerEvents = await request(app).get('/api/events?managed=true&limit=50').set('Cookie', organizerCookie).expect(200);
    const organizerOverview = await request(app).get('/api/statistics/overview').set('Cookie', organizerCookie).expect(200);
    assert.equal(organizerEvents.body.total, 1);
    assert.equal(organizerOverview.body.totalEvents, 1);
    assert.equal(organizerEvents.body.items[0].organizer, organizerAddress.toLowerCase());
  });

});
