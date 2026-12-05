import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { Server } from 'node:http';
import { Contract, ContractFactory, JsonRpcProvider, id as hashText, keccak256, parseEther } from 'ethers';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer } from 'vite';
import type { Deployment } from '@nfticket/shared';
import { createTestRpc } from '../packages/contracts/test-rpc.js';
import { deployLocalDisputeSafe } from '../packages/contracts/scripts/local-safe.js';

const web = 'http://localhost:5186';
const api = 'http://127.0.0.1:4016';
const version = process.argv.includes('--v4') ? 4 : process.argv.includes('--v3') ? 3 : 2;
const contractName = `EventTicketNFTV${version}`;
process.env.NODE_ENV = 'test';
process.env.WEB_ORIGIN = web;
process.env.PUBLIC_API_URL = api;
const { createApp } = await import('../apps/api/src/app.js');
const { ChainService } = await import('../apps/api/src/services/chain.js');
const { initModels, TransactionModel, DisputeEvidenceModel } = await import('../apps/api/src/models/index.js');

const mongo = await MongoMemoryServer.create({ binary: { version: '8.0.17' } });
const rpc = await createTestRpc();
const { port } = await rpc.listen();
const rpcUrl = `http://127.0.0.1:${port}`;
const provider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1 });
let chain: InstanceType<typeof ChainService> | undefined;
let browser: Browser | undefined, server: Server | undefined, vite: Awaited<ReturnType<typeof createServer>> | undefined;
try {
  await mongoose.connect(mongo.getUri('nfticket_browser_financial'));
  await initModels();
  const [organizer, buyer] = await Promise.all([provider.getSigner(0), provider.getSigner(1)]);
  const artifact = JSON.parse(await readFile(`packages/contracts/artifacts/contracts/${contractName}.sol/${contractName}.json`, 'utf8'));
  const courtOwners = await Promise.all([6, 7, 8].map(index => provider.getSigner(index)));
  const court = version === 4 ? await deployLocalDisputeSafe(organizer, courtOwners.map(owner => owner.address)) : null;
  const contract = await new ContractFactory(artifact.abi, artifact.bytecode, organizer)
    .deploy(organizer.address, ...(court ? [await court.getAddress()] : []));
  const receipt = (await contract.deploymentTransaction()!.wait())!;
  const deployment: Deployment = { version, address: await contract.getAddress(), chainId: 31337,
    blockNumber: receipt.blockNumber, blockHash: receipt.blockHash, transactionHash: receipt.hash, genesisHash: (await provider.getBlock(0))!.hash!,
    admin: organizer.address, rpcUrl, name: 'Browser Finance Local', explorer: null,
    ...(court ? { court: await court.getAddress(), instanceId: (await provider.send('hardhat_metadata', [])).instanceId,
      runtimeCodeHash: keccak256(await provider.getCode(await contract.getAddress())) } : {}) };
  chain = new ChainService(deployment, rpcUrl);
  const c = new Contract(deployment.address, artifact.abi, organizer);
  const price = parseEther('0.02'), now = await chain.now();
  const end = version === 4 ? Math.floor((now + 7800) / 60) * 60 : now + 7800;
  async function createFixtureEvent(id: number) {
    const walletLimit = version >= 3 ? [1] : [];
    await (await c.getFunction('createEvent')(price, 5, ...walletLimit, now - 10, now + 600, now + 7200, end, `https://example.test/event/${id}`)).wait();
  }
  if (version !== 4) {
    for (const id of [1, 2]) await createFixtureEvent(id);
    await (await c.connect(buyer).getFunction('buyTicket')(2, 1, { value: price })).wait();
  }
  const { app, indexer } = createApp(chain);
  server = await new Promise<Server>((done, fail) => {
    const listener = app.listen(4016, '127.0.0.1', () => done(listener));
    listener.once('error', fail);
  });
  vite = await createServer({ root: resolve('apps/web'), configFile: resolve('apps/web/vite.config.ts'),
    server: { host: '127.0.0.1', port: 5186, strictPort: true, proxy: { '/api': api } } });
  await vite.listen();
  const executable = process.env.CHROME_PATH ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
  browser = await chromium.launch({ executablePath: executable });

  const writes: string[] = [];
  async function wallet(page: Page, address: string, path: string) {
    page.setDefaultTimeout(25000);
    page.on('response', response => {
      if (response.url().includes('/api/') && [429, 503].includes(response.status())) {
        console.error('Fixture API', response.status(), new URL(response.url()).pathname);
      }
    });
    await page.exposeFunction('walletRpc', async ({ method, params = [] }: { method: string; params?: unknown[] }) => {
      if (['eth_accounts', 'eth_requestAccounts'].includes(method)) return [address];
      const result = await provider.send(method, params);
      if (method === 'eth_sendTransaction') writes.push(String(result));
      return result;
    });
    await page.addInitScript({ content: 'window.ethereum={request:p=>window.walletRpc(p),on(){},removeListener(){}};' });
    await page.goto(web + path);
  }

  const initialWrites: Record<number, string[]> = {};
  if (version === 4) {
    const creator = await browser.newPage();
    await wallet(creator, organizer.address, '/admin/events/create');
    await creator.getByRole('button', { name: 'Xác thực ví', exact: true }).click();
    const pickerValue = (second: number) => {
      const date = new Date(second * 1000);
      const padded = (value: number) => String(value).padStart(2, '0');
      return `${date.getFullYear()}-${padded(date.getMonth() + 1)}-${padded(date.getDate())}T${padded(date.getHours())}:${padded(date.getMinutes())}`;
    };
    for (const id of [1, 2, 3]) {
      if (id !== 1) await creator.goto(web + '/admin/events/create');
      await creator.getByLabel('Tên sự kiện', { exact: true }).fill(`Sự kiện #${id} — V4 E2E`);
      await creator.getByLabel('Địa điểm', { exact: true }).fill('Hội trường fixture');
      await creator.getByLabel('Mô tả sự kiện', { exact: true }).fill('Sự kiện giả lập do Organizer tạo bằng biểu mẫu trình duyệt.');
      await creator.getByLabel('Giá mỗi vé (ETH)', { exact: true }).fill('0.02');
      await creator.getByLabel('Tổng số vé', { exact: true }).fill('5');
      await creator.getByLabel(/Giới hạn vé mỗi ví/).fill('1');
      for (const [label, timestamp] of [['Mở bán vé', now - 60], ['Đóng bán vé', now + 600],
        ['Bắt đầu sự kiện', now + 7200], ['Kết thúc sự kiện', end]] as const) {
        await creator.getByLabel(label, { exact: true }).fill(pickerValue(timestamp));
      }
      const start = writes.length;
      await creator.getByRole('button', { name: 'Xác nhận tạo qua MetaMask' }).click();
      await creator.getByRole('heading', { name: 'Sự kiện đã được xác nhận!' }).waitFor();
      initialWrites[id] = writes.slice(start);
      assert.equal(await c.getFunction('eventCount')(), BigInt(id));
    }
    await creator.close();
    for (const id of [4, 5, 6]) await createFixtureEvent(id);
    console.log('PASS V4 Organizer created and published named events in the browser');
  }
  const buyerPage = await browser.newPage();
  await wallet(buyerPage, buyer.address, version === 4 ? '/events/2' : '/events/1');
  if (version === 4) {
    const start = writes.length;
    await buyerPage.getByRole('button', { name: 'Mua vé NFT' }).click();
    await buyerPage.locator('.tx-notice.success').waitFor();
    initialWrites[2]!.push(...writes.slice(start));
    await buyerPage.goto(web + '/events/1');
  }
  await buyerPage.getByRole('button', { name: 'Mua vé NFT' }).click();
  await buyerPage.locator('.tx-notice.success').waitFor();
  if (version === 3) {
    await buyerPage.getByText('Ví này đã mua đủ 1 vé cho sự kiện.').waitFor();
    assert.equal(await buyerPage.getByRole('button', { name: 'Mua vé NFT', exact: true }).count(), 0);
    assert.equal(await buyerPage.getByLabel('Số lượng vé').count(), 0);
    console.log('PASS V3 buy controls hide when this wallet reaches its on-chain purchase limit');
  }
  const purchaser = await c.getFunction('getEventFinancials')(1);
  assert.equal(purchaser.escrow, price);
  assert.equal(purchaser.withdrawable, 0n);

  if (version === 4) {
    const screenshots = process.env.NFTICKET_V4_SCREENSHOTS;
    async function capture(page: Page, name: string) {
      if (!screenshots) return;
      await mkdir(screenshots, { recursive: true });
      await page.evaluate(async () => {
        window.scrollTo(0, 0);
        await document.fonts.ready;
        await Promise.all(Array.from(document.images).map(image => image.decode().catch(() => undefined)));
      });
      await page.screenshot({ path: resolve(screenshots, name + '.png'), animations: 'disabled', fullPage: true });
    }
    const advance = async (timestamp: number) => {
      await provider.send('evm_setNextBlockTimestamp', [timestamp]);
      await provider.send('evm_mine', []);
    };
    const authenticate = (page: Page) => page.getByRole('button', { name: /^Xác thực (ví|quyền)$/ }).first().click();
    const verifyTx = (page: Page) => page.locator('.tx-notice.success').first().waitFor();
    const buyerCard = (token: number) => buyerPage.locator('.owned-ticket')
      .filter({ has: buyerPage.getByText(new RegExp(`NFT #${token}(?![0-9])`)) });
    const evidenceRows: unknown[] = [];
    async function state(eventId: number) {
      await indexer.sync();
      const [financials, governance, projection] = await Promise.all([
        chain!.financials(String(eventId)), chain!.governance(String(eventId)),
        TransactionModel.find({ scope: chain!.scope, eventId: String(eventId) }).select('type transactionHash blockNumber').sort('blockNumber logIndex').lean(),
      ]);
      return { financials, governance, projection: projection.map(row => ({ type: row.type, transactionHash: row.transactionHash, blockNumber: row.blockNumber })) };
    }
    async function record(name: string, eventId: number, before: Awaited<ReturnType<typeof state>>, writeStart: number) {
      const after = await state(eventId);
      const initial = new Set(before.projection.map(item => item.transactionHash));
      const related = new Set(after.projection.filter(item => !initial.has(item.transactionHash)).map(item => item.transactionHash));
      for (const hash of initialWrites[eventId] ?? []) related.add(hash);
      const inWindow = new Set(writes.slice(writeStart));
      const receipts = (await Promise.all(writes.filter(hash => related.has(hash) || inWindow.has(hash))
        .map(hash => provider.getTransactionReceipt(hash))))
        .filter(item => item && (related.has(item.hash) || item.to?.toLowerCase() === deployment.court?.toLowerCase()));
      assert.ok(receipts.length > 0 && receipts.every(item => item?.status === 1), `Browser writes for ${name} must be confirmed`);
      evidenceRows.push({ name, eventId, before, after, receipts: receipts.map(item => ({ hash: item!.hash, blockNumber: item!.blockNumber })) });
      console.log('PASS V4 ' + name);
    }
    await buyerPage.getByText('ETH giả lập / vé', { exact: true }).waitFor();
    assert.equal(await buyerPage.locator('.network-warning').count(), 0, 'The booking page must not have an always-on warning banner');

    const adminPage = await browser.newPage();
    await wallet(adminPage, organizer.address, '/admin');
    await authenticate(adminPage);
    const candidate = (await provider.getSigner(4)).address;
    const roleField = adminPage.getByLabel('Địa chỉ ví nhà tổ chức mới');
    const role = await c.getFunction('ORGANIZER_ROLE')();
    await roleField.fill(candidate);
    await adminPage.getByRole('button', { name: 'Cấp quyền qua MetaMask' }).click();
    await adminPage.getByRole('heading', { name: 'Đã cấp quyền nhà tổ chức' }).waitFor();
    assert.equal(await c.getFunction('hasRole')(role, candidate), true);
    await capture(adminPage, 'v4-admin-grant');
    await roleField.fill(candidate);
    await adminPage.getByRole('button', { name: 'Thu hồi quyền qua MetaMask' }).click();
    await adminPage.getByRole('heading', { name: 'Đã thu hồi quyền nhà tổ chức' }).waitFor();
    assert.equal(await c.getFunction('hasRole')(role, candidate), false);
    await capture(adminPage, 'v4-admin-revoke');
    console.log('PASS V4 admin grants and revokes organizer access with matching on-chain receipts');

    async function awaitRequestBudget() {
      const deadline = Date.now() + 65000;
      do {
        const probe = await fetch(api + '/api/events?limit=1');
        const policy = probe.headers.get('ratelimit') ?? '';
        const remaining = Number(policy.match(/r=(\d+)/)?.[1] ?? '300');
        const seconds = Number(policy.match(/t=(\d+)/)?.[1] ?? '1');
        if (probe.ok && remaining >= 70) return;
        if (!probe.ok && probe.status !== 429) throw new Error(`Fixture API warmup failed with ${probe.status}`);
        await delay(Math.max(1000, seconds * 1000 + 100));
      } while (Date.now() < deadline);
      throw new Error('The sandbox request budget did not recover.');
    }

    async function manage(eventId: number) {
      await awaitRequestBudget();
      await adminPage.goto(web + '/admin');
      const pageResponse = await adminPage.request.get(web + '/api/events?managed=true&limit=6');
      if (!pageResponse.ok()) {
        console.error('Managed events probe', pageResponse.status(), await pageResponse.text());
      }
      await adminPage.locator('.admin-event').filter({ hasText: `Sự kiện #${eventId} —` })
        .getByRole('button', { name: 'Quản lý' }).click();
    }
    async function withdraw(eventId: number, amount: bigint) {
      await manage(eventId);
      await adminPage.getByRole('button', { name: 'Rút doanh thu về ví' }).click();
      await verifyTx(adminPage);
      assert.equal((await chain!.financials(String(eventId))).withdrawn, String(amount));
    }
    async function claim(token: number) {
      await buyerPage.goto(web + '/my-tickets');
      const card = buyerCard(token);
      await card.getByRole('button', { name: 'Yêu cầu hoàn tiền' }).click();
      await card.getByText('Đã hoàn tiền', { exact: true }).waitFor();
      assert.equal(await card.getByRole('button', { name: 'Yêu cầu hoàn tiền' }).count(), 0);
      assert.equal((await c.getFunction('getRefundStatus')(token)).refunded, true);
    }

    for (const eventId of [3, 4, 5, 6]) {
      await awaitRequestBudget();
      const start = writes.length;
      await buyerPage.goto(web + '/events/' + eventId);
      await buyerPage.getByRole('button', { name: 'Mua vé NFT' }).click();
      await verifyTx(buyerPage);
      (initialWrites[eventId] ??= []).push(...writes.slice(start));
    }

    let before = await state(3), writeStart = writes.length;
    await manage(3);
    await adminPage.getByRole('button', { name: 'Hủy sự kiện', exact: true }).click();
    await adminPage.getByRole('button', { name: 'Xác nhận hủy', exact: true }).click();
    await verifyTx(adminPage);
    await claim(3);
    assert.equal((await state(3)).financials.refunded, String(price));
    await record('B cancellation and owner refund', 3, before, writeStart);
    await capture(buyerPage, 'v4-buyer-cancel-refund');

    const proofTime = now + 3650;
    before = await state(2);
    writeStart = writes.length;
    const staffSigner = await provider.getSigner(2);
    await manage(2);
    await adminPage.getByLabel('Địa chỉ ví nhân viên').fill(staffSigner.address);
    await adminPage.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await verifyTx(adminPage);
    await advance(proofTime);
    const staffPage = await browser.newPage();
    await Promise.all([buyerPage.clock.setFixedTime(new Date(proofTime * 1000)), staffPage.clock.setFixedTime(new Date(proofTime * 1000))]);
    await buyerPage.goto(web + '/my-tickets');
    await buyerCard(1).getByRole('button', { name: 'Tạo mã QR check-in' }).click();
    const dialog = buyerPage.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Tạo mã QR check-in' }).click();
    await dialog.getByText('Dữ liệu để nhập thủ công').click();
    const raw = await dialog.getByLabel('Dữ liệu QR', { exact: true }).inputValue();
    await dialog.getByRole('button', { name: 'Đóng QR' }).click();
    await wallet(staffPage, staffSigner.address, '/checkin');
    await authenticate(staffPage);
    await staffPage.getByLabel('Sự kiện check-in').selectOption('2');
    await staffPage.getByLabel('Dữ liệu QR check-in').fill(raw);
    await staffPage.getByRole('button', { name: 'Kiểm tra vé' }).click();
    await staffPage.getByRole('button', { name: 'Xác nhận check-in qua MetaMask' }).click();
    await verifyTx(staffPage);
    assert.equal(await c.getFunction('isTicketUsed')(1), true);
    await staffPage.getByLabel('Dữ liệu QR check-in').fill('');
    await capture(staffPage, 'v4-staff-checkin');
    await staffPage.close();
    await buyerPage.clock.setFixedTime(new Date());

    await advance(end);
    const evidence = 'Nội dung bằng chứng mô phỏng dùng trong bài kiểm thử.';
    const disputes = [[1, 2], [4, 4], [5, 5], [6, 6]] as const;
    const baselines = new Map<number, Awaited<ReturnType<typeof state>>>();
    for (const [eventId, token] of disputes) {
      await awaitRequestBudget();
      baselines.set(eventId, await state(eventId));
      await buyerPage.goto(web + '/my-tickets');
      const card = buyerCard(token);
      await card.getByLabel(/Bằng chứng khiếu nại/).fill(evidence);
      if (eventId === 1) {
        await card.getByLabel(/Ảnh bằng chứng/).setInputFiles({
          name: 'synthetic.png', mimeType: 'image/png',
          buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a47cAAAAASUVORK5CYII=', 'base64'),
        });
      }
      await card.getByRole('button', { name: 'Ký gửi khiếu nại' }).click();
      await card.getByText('Đã xác nhận khiếu nại cho vé này.').waitFor();
      assert.equal(await DisputeEvidenceModel.countDocuments({ scope: chain!.scope, eventId: String(eventId), tokenId: String(token) }), 1);
      if (eventId === 1) await capture(buyerPage, 'v4-buyer-dispute');
    }

    await advance(end + 3 * 86400);
    await manage(2);
    await adminPage.getByRole('button', { name: 'Quyết toán sự kiện' }).click();
    await verifyTx(adminPage);
    await withdraw(2, price);
    assert.equal(await c.getFunction('ownerOf')(1), buyer.address);
    await record('A admission, settlement and withdrawal', 2, before, writeStart);
    await capture(adminPage, 'v4-organizer-settlement');

    await awaitRequestBudget();
    const outsider = await browser.newPage();
    await wallet(outsider, candidate, '/events/1');
    await authenticate(outsider);
    await outsider.getByRole('button', { name: 'Ngắt kết nối' }).waitFor();
    await outsider.locator('.wallet-chip').waitFor();
    const denied = await outsider.evaluate(async () => Promise.all([
      fetch('/api/governance/cases').then(r => r.status),
      fetch('/api/events/1/governance/evidence/2').then(r => r.status),
    ]));
    assert.deepEqual(denied, [403, 403]);
    assert.equal(await outsider.getByRole('button', { name: 'Duyệt trong Safe' }).count(), 0);
    evidenceRows.push({ name: 'G unauthorized evidence, list and approval UI', statuses: denied, safeApprovalVisible: false });
    console.log('PASS V4 G unauthorized case and evidence access');
    await outsider.close();

    async function resolveThroughSafe(eventId: number, token: number, bps: number) {
      const decision = hashText(`Browser Safe decision ${eventId} ${bps}`);
      const pages: Page[] = [];
      for (const owner of courtOwners.slice(0, 2)) {
        await awaitRequestBudget();
        const page = await browser!.newPage();
        await wallet(page, owner.address, '/events/' + eventId);
        await authenticate(page);
        if (eventId === 1 && pages.length === 0) {
          await page.getByRole('link', { name: 'Phân xử', exact: true }).click();
          await page.getByText('4 sự kiện có hồ sơ').waitFor();
          await page.getByRole('heading', { name: 'Sự kiện #1 — V4 E2E', exact: true }).waitFor();
          await page.getByLabel('Trạng thái hồ sơ').selectOption('pending');
          await page.getByRole('button', { name: 'Lọc hồ sơ' }).click();
          await page.getByText('4 sự kiện có hồ sơ').waitFor();
          await capture(page, 'v4-arbitrator-case-list');
          await page.goto(web + '/events/1');
        }
        await page.getByLabel('Mã NFT để xem bằng chứng').fill(String(token));
        await page.getByRole('button', { name: 'Xem bằng chứng' }).click();
        await page.getByText(evidence, { exact: true }).waitFor();
        if (eventId === 1) await page.getByRole('link', { name: 'Tải ảnh bằng chứng' }).waitFor();
        await page.getByLabel(/Tỷ lệ hoàn/).fill(String(bps));
        await page.getByLabel('Hash quyết định của hội đồng').fill(decision);
        await page.getByRole('button', { name: 'Duyệt trong Safe' }).click();
        await verifyTx(page);
        await page.getByText(new RegExp(`^${pages.length + 1}/2 lượt duyệt`)).waitFor();
        if (pages.length === 0) {
          const prior = writes.length;
          await page.getByRole('button', { name: 'Thực thi sau hai lượt duyệt' }).click();
          await page.locator('.tx-notice.error').waitFor();
          assert.equal(writes.length, prior);
          assert.equal(await c.getFunction('decisionHash')(eventId), '0x' + '0'.repeat(64));
          if (eventId === 1) await capture(page, 'v4-arbitrator-single-approval');
        }
        pages.push(page);
      }
      await pages[1]!.getByRole('button', { name: 'Thực thi sau hai lượt duyệt' }).click();
      await pages[1]!.getByText(decision, { exact: true }).waitFor();
      if (eventId === 1) await capture(pages[1]!, 'v4-arbitrator-resolution');
      await Promise.all(pages.map(page => page.close()));
    }

    for (const [eventId, token, bps, scenario] of [
      [1, 2, 3000, 'C partial refund and residual revenue'],
      [4, 4, 10000, 'D full refund'],
      [6, 6, 0, 'F denied dispute and revenue release'],
    ] as const) {
      writeStart = writes.length;
      await resolveThroughSafe(eventId, token, bps);
      const amount = price * BigInt(bps) / 10000n;
      assert.equal((await state(eventId)).financials.refundLiability, String(amount));
      if (bps > 0) await claim(token);
      if (bps < 10000) await withdraw(eventId, price - amount);
      else {
        await manage(eventId);
        await adminPage.getByRole('region', { name: 'Ký quỹ và quyết toán' }).waitFor();
        assert.equal(await adminPage.getByRole('button', { name: 'Rút doanh thu về ví' }).count(), 0);
      }
      assert.equal((await state(eventId)).financials.refunded, String(amount));
      await record(scenario, eventId, baselines.get(eventId)!, writeStart);
      if (eventId === 1) await capture(buyerPage, 'v4-buyer-partial-refund');
    }

    writeStart = writes.length;
    await advance(end + 17 * 86400);
    await buyerPage.goto(web + '/events/5');
    await buyerPage.getByRole('button', { name: 'Kích hoạt hoàn tiền khi hết hạn phân xử' }).click();
    await verifyTx(buyerPage);
    await buyerPage.getByRole('button', { name: 'Kích hoạt hoàn tiền khi hết hạn phân xử' }).waitFor({ state: 'hidden' });
    await claim(5);
    assert.equal((await state(5)).financials.refunded, String(price));
    assert.equal(await c.getFunction('totalLiability')(), 0n);
    assert.equal(await provider.getBalance(deployment.address), 0n);
    await record('E timeout and refund', 5, baselines.get(5)!, writeStart);
    if (screenshots) await writeFile(resolve(screenshots, 'financial-receipts.json'), JSON.stringify(evidenceRows, null, 2) + '\n');
  } else {
  const organizerPage = await browser.newPage();
  await wallet(organizerPage, organizer.address, '/admin');
  await organizerPage.getByRole('button', { name: 'Xác thực ví', exact: true }).click();
  await organizerPage.locator('.admin-event').filter({ hasText: 'Sự kiện #1' }).getByRole('button', { name: 'Quản lý' }).click();
  await organizerPage.getByRole('button', { name: 'Hủy sự kiện', exact: true }).click();
  await organizerPage.getByRole('button', { name: 'Xác nhận hủy', exact: true }).click();
  await organizerPage.getByText('Đã hủy', { exact: true }).first().waitFor();
  assert.equal(await c.getFunction('getEventLifecycle')(1), 6n);

  await buyerPage.goto(`${web}/my-tickets`);
  const refundedCard = buyerPage.locator('.owned-ticket').filter({ hasText: 'Sự kiện #1' });
  await refundedCard.getByRole('button', { name: 'Yêu cầu hoàn tiền' }).click();
  await refundedCard.getByText('Đã hoàn tiền', { exact: true }).waitFor();
  await buyerPage.getByRole('listitem').filter({ hasText: 'Vé NFT #2' }).waitFor();
  assert.equal((await c.getFunction('getRefundStatus')(2)).refunded, true);
  assert.equal((await c.getFunction('getEventFinancials')(1)).refunded, price);
  console.log(`PASS V${version} browser purchase, cancellation, owner refund and confirmed history`);

  await provider.send('evm_setNextBlockTimestamp', [end + 1]);
  await provider.send('evm_mine', []);
  await organizerPage.getByRole('button', { name: 'Đóng quản lý' }).click();
  await organizerPage.locator('.admin-event').filter({ hasText: 'Sự kiện #2' }).getByRole('button', { name: 'Quản lý' }).click();
  await organizerPage.getByRole('button', { name: 'Quyết toán sự kiện' }).click();
  await organizerPage.locator('.tx-notice.success code').waitFor();
  await organizerPage.getByRole('button', { name: 'Rút doanh thu về ví' }).click();
  await organizerPage.getByRole('cell', { name: 'Rút doanh thu', exact: true }).first().waitFor();
  assert.equal(await c.getFunction('totalLiability')(), 0n);
  assert.equal(await provider.getBalance(deployment.address), 0n);
  console.log(`PASS V${version} browser settlement and withdrawal reconcile aggregate liability`);
  }
} finally {
  await browser?.close();
  await vite?.close();
  if (server) await new Promise<void>(done => server!.close(() => done()));
  chain?.provider.destroy();
  provider.destroy();
  await rpc.close();
  await mongoose.disconnect();
  await mongo.stop();
}
