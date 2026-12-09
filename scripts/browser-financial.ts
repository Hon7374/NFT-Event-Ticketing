import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { Server } from 'node:http';
import { Contract, ContractFactory, JsonRpcProvider, ZeroAddress, id as hashText, keccak256, parseEther } from 'ethers';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, preview } from 'vite';
import type { Deployment } from '@nfticket/shared';
import { createTestRpc } from '../packages/contracts/test-rpc.js';
import { deployLocalDisputeSafe } from '../packages/contracts/scripts/local-safe.js';

const webPort = Number(process.env.NFTICKET_FINANCIAL_WEB_PORT ?? 5186);
const apiPort = Number(process.env.NFTICKET_FINANCIAL_API_PORT ?? 4016);
assert.ok([webPort, apiPort].every(port => Number.isInteger(port) && port > 0 && port <= 65535) && webPort !== apiPort);
const web = `http://localhost:${webPort}`;
const api = `http://127.0.0.1:${apiPort}`;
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
let browser: Browser | undefined, server: Server | undefined, vite: { close(): Promise<void> } | undefined;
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
    const listener = app.listen(apiPort, '127.0.0.1', () => done(listener));
    listener.once('error', fail);
  });
  const webServerOptions = { host: '127.0.0.1', port: webPort, strictPort: true, proxy: { '/api': api } };
  if (process.argv.includes('--built')) {
    const outDir = process.env.NFTICKET_FINANCIAL_BUILD_DIR;
    const production = await preview({
      root: resolve('apps/web'), configFile: resolve('apps/web/vite.config.ts'), preview: webServerOptions,
      ...(outDir ? { build: { outDir: resolve(outDir) } } : {}),
    });
    vite = { close: () => new Promise<void>(done => production.httpServer.close(() => done())) };
  } else {
    const development = await createServer({ root: resolve('apps/web'), configFile: resolve('apps/web/vite.config.ts'), server: webServerOptions });
    await development.listen(); vite = development;
  }
  const executable = process.env.CHROME_PATH ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
  browser = await chromium.launch({ executablePath: executable });

  const writes: string[] = [];
  const rejectNextWrite = new WeakSet<Page>();
  const wrongChain = new WeakSet<Page>();
  const walletAddresses = new WeakMap<Page, string>();
  const walletActors = new WeakMap<Page, string>();
  const actorLabels = new Map<string, string>([
    [organizer.address.toLowerCase(), 'Admin #0'],
    [buyer.address.toLowerCase(), 'Buyer #1'],
    [(await provider.getSigner(2)).address.toLowerCase(), 'Staff #2'],
    [(await provider.getSigner(6)).address.toLowerCase(), 'Arbitrator #6'],
    [(await provider.getSigner(7)).address.toLowerCase(), 'Arbitrator #7'],
  ]);
  async function wallet(page: Page, address: string, path: string) {
    walletAddresses.set(page, address);
    walletActors.set(page, actorLabels.get(address.toLowerCase()) ?? 'Buyer · ví nhận');
    page.setDefaultTimeout(25000);
    page.on('response', response => {
      if (response.url().includes('/api/') && [429, 503].includes(response.status())) {
        console.error('Fixture API', response.status(), new URL(response.url()).pathname);
      }
    });
    await page.exposeFunction('walletRpc', async ({ method, params = [] }: { method: string; params?: unknown[] }) => {
      if (method === 'eth_chainId' && wrongChain.has(page)) return '0x1';
      if (['eth_accounts', 'eth_requestAccounts'].includes(method)) return [address];
      if (method === 'eth_sendTransaction' && rejectNextWrite.delete(page)) return { fixtureWalletRejection: true };
      const result = await provider.send(method, params);
      if (method === 'eth_sendTransaction') writes.push(String(result));
      return result;
    });
    await page.addInitScript({ content: `window.ethereum={async request(p) {
      const response=await window.walletRpc(p);
      if (response?.fixtureWalletRejection) throw Object.assign(new Error('User rejected the request.'), {code:4001});
      return response;
    },on(){},removeListener(){}};` });
    await page.goto(web + path);
  }

  const initialWrites: Record<number, string[]> = {};
  const earlyScreenshotManifest: Array<Record<string, unknown>> = [];
  const screenshots = version === 4 ? process.env.NFTICKET_V4_SCREENSHOTS : undefined;
    const screenshotStates: Record<string, string> = {
      'v4-visitor-home-desktop': 'Trang chủ sự kiện đã tải.',
      'v4-visitor-home-mobile': 'Trang chủ đã tải tại viewport di động 390px.',
      'v4-visitor-discovery': 'Danh sách sự kiện đã tải.',
      'v4-visitor-event-detail': 'Chi tiết sự kiện và booking đã tải.',
      'v4-admin-dashboard': 'Dashboard Admin đã tải với dữ liệu sự kiện.',
      'v4-admin-events': 'Danh sách sự kiện Admin đã tải.',
      'v4-admin-organizer-management': 'Quản lý Organizer đã tải.',
      'v4-admin-transactions': 'Bảng giao dịch có các giao dịch đã xác nhận.',
      'v4-admin-revoke': 'Thu hồi quyền Organizer đã xác nhận on-chain.',
      'v4-admin-grant': 'Cấp quyền Organizer đã xác nhận on-chain.',
      'v4-organizer-dashboard': 'Dashboard Organizer #3 đã tải.',
      'v4-organizer-create-event': 'Form tạo sự kiện nhiều bước đã mở.',
      'v4-organizer-event-management': 'Tài chính V4 và quản lý sự kiện đã tải.',
      'v4-organizer-settlement': 'Quyết toán và rút doanh thu đã xác nhận.',
      'v4-buyer-ticket-wallet': 'Ví vé Buyer đã tải.',
      'v4-buyer-purchase-success': 'Mua vé đã nhận receipt on-chain thành công.',
      'v4-buyer-qr': 'QR EIP-712 được ký trong sandbox; dữ liệu kỹ thuật đóng.',
      'v4-buyer-transfer': 'Vé NFT đã được chuyển đến chủ sở hữu mới.',
      'v4-buyer-cancel-refund': 'Hoàn tiền sau hủy sự kiện đã xác nhận.',
      'v4-buyer-full-refund': 'Claim hoàn tiền 100% sau phân xử đã xác nhận.',
      'v4-buyer-dispute': 'Tranh chấp của Buyer đã được gửi.',
      'v4-buyer-partial-refund': 'Claim hoàn tiền một phần đã xác nhận.',
      'v4-buyer-timeout-refund': 'Claim hoàn tiền sau hết hạn phân xử đã xác nhận.',
      'v4-staff-checkin': 'Staff đã xác nhận check-in thành công.',
      'v4-staff-checkin-pending': 'Check-in đã gửi; chưa được báo thành công trước receipt.',
      'v4-staff-duplicate-rejected': 'QR đã dùng bị từ chối khi xác minh lại.',
      'v4-staff-scanner': 'Scanner chờ vé mới; camera vật lý chưa được mở trong automation.',
      'v4-staff-scanner-mobile': 'Scanner Staff tại viewport 390×844; camera vật lý chưa được mở trong automation.',
      'v4-arbitrator-case-list': 'Arbitrator đã mở danh sách hồ sơ.',
      'v4-arbitrator-evidence-review': 'Arbitrator truy xuất bằng chứng riêng được phân quyền.',
      'v4-arbitrator-resolution-proposal': 'Tỷ lệ hoàn tiền và hash quyết định đã được nhập trước khi ký.',
      'v4-arbitrator-single-approval': 'Một signer duyệt; Safe chưa đạt quorum.',
      'v4-arbitrator-quorum': 'Hai trọng tài đã duyệt cùng đề xuất; giao dịch thực thi chưa được gửi.',
      'v4-arbitrator-resolution': 'Hai signer đạt quorum và resolution đã thực thi.',
    };
    type CaptureProof = { eventId?: number; ticketId?: number; transactionHash?: string; refundBps?: number; originalPrice?: string; refundAmount?: string; refundLiability?: string; transactionType?: string; safeTxHash?: string; expectedState?: string };
    async function capture(page: Page, name: string, redact: string[] = [], viewportFocus?: string, proof?: CaptureProof) {
      if (!screenshots) return;
      await mkdir(screenshots, { recursive: true });
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        for (const image of Array.from(document.images)) image.loading = 'eager';
      });
      await page.waitForFunction(() => document.fonts.status === 'loaded' &&
        Array.from(document.images).every(image => image.complete && image.naturalWidth > 0), undefined, { timeout: 20_000 });
      await page.screenshot({ path: resolve(screenshots, name + '.png'), animations: 'disabled', fullPage: true,
        ...(redact.length ? { mask: redact.map(selector => page.locator(selector)), maskColor: '#25355F' } : {}) });
      const focus = viewportFocus ? page.locator(viewportFocus) : null;
      if (focus) await focus.scrollIntoViewIfNeeded();
      const options = { path: resolve(screenshots, name + '-viewport.png'), animations: 'disabled' as const,
        ...(redact.length ? { mask: redact.map(selector => page.locator(selector)), maskColor: '#25355F' } : {}) };
      if (focus && proof) await focus.screenshot(options);
      else await page.screenshot(options);
      if (viewportFocus) await page.evaluate(() => window.scrollTo(0, 0));
      const visibleHeadings = (await page.locator('h1, h2, h3').allTextContents()).map(value => value.trim()).filter(Boolean);
      const status = await page.locator('.tx-notice:visible strong').allTextContents();
      const shownHash = await page.locator('.tx-notice:visible code[title]').first().getAttribute('title', { timeout: 500 }).catch(() => null);
      const route = new URL(page.url());
      const routeEvent = route.pathname.match(/^\/events\/(\d+)$/)?.[1] ?? route.searchParams.get('case');
      earlyScreenshotManifest.push({ filename: `${name}.png`, viewportFilename: `${name}-viewport.png`, actor: walletActors.get(page) ?? 'Visitor (no wallet)', wallet: walletAddresses.get(page) ?? null,
        route: route.pathname + route.search, viewport: page.viewportSize(), contractVersion: deployment.version,
        deploymentScope: { name: 'Hardhat Local', chainId: 31337, address: deployment.address, court: deployment.court, instanceId: deployment.instanceId, genesisHash: deployment.genesisHash },
        viewportFocus: viewportFocus ?? null, captureType: focus && proof ? 'component' : 'viewport', screenshotId: name, testId: name,
        ...(routeEvent ? { eventId: Number(routeEvent) } : {}), ...(shownHash ? { transactionHash: shownHash } : {}), ...proof,
        expectedState: proof?.expectedState ?? screenshotStates[name] ?? name, actualState: focus && proof ? (await focus.innerText()).trim() : [...visibleHeadings, ...status] });
    }
  const organizer3 = version === 4 ? await provider.getSigner(3) : undefined;
  if (version === 4) {
    if (!organizer3) throw new Error('Missing independent Organizer account #3.');
    const adminSetup = await browser.newPage();
    await wallet(adminSetup, organizer.address, '/admin/organizers');
    await adminSetup.getByRole('button', { name: 'Xác thực ví', exact: true }).click();
    const organizerRole = await c.getFunction('ORGANIZER_ROLE')();
    const organizer3Address = await organizer3.getAddress();
    actorLabels.set(organizer3Address.toLowerCase(), 'Organizer #3');
    await adminSetup.getByLabel('Địa chỉ ví nhà tổ chức', { exact: true }).fill(organizer3Address);
    await adminSetup.getByRole('button', { name: 'Cấp quyền qua MetaMask' }).click();
    await adminSetup.getByRole('heading', { name: 'Đã cấp quyền nhà tổ chức' }).waitFor();
    assert.equal(await c.getFunction('hasRole')(organizerRole, organizer3Address), true);
    await adminSetup.close();

    const creator = await browser.newPage();
    await wallet(creator, organizer3Address, '/admin');
    await creator.getByRole('button', { name: 'Xác thực ví', exact: true }).click();
    await creator.getByRole('heading', { name: 'Tổng quan tổ chức' }).waitFor();
    const pickerValue = (second: number) => {
      const date = new Date(second * 1000);
      const padded = (value: number) => String(value).padStart(2, '0');
      return `${date.getFullYear()}-${padded(date.getMonth() + 1)}-${padded(date.getDate())}T${padded(date.getHours())}:${padded(date.getMinutes())}`;
    };
    const fixtures = [
      { id: 1, name: 'Sự kiện #1 — Hội nghị Công nghệ Blockchain 2026', category: 'Công nghệ', location: 'Trung tâm hội thảo · Đại học Điện lực', description: 'Hội nghị về hạ tầng Blockchain, danh tính số và vé NFT với các phiên trình bày từ cộng đồng nghiên cứu.', image: '/images/tech.svg' },
      { id: 2, name: 'Sự kiện #2 — Đêm nhạc Chạm đến tương lai', category: 'Âm nhạc', location: 'Sân khấu Nhà văn hóa sinh viên', description: 'Đêm nhạc cộng đồng với các ban nhạc trẻ và khu vực giao lưu sau chương trình.', image: '/images/music.svg' },
      { id: 3, name: 'Sự kiện #3 — Workshop thiết kế sản phẩm số', category: 'Cộng đồng', location: 'Phòng Lab đổi mới sáng tạo', description: 'Workshop thực hành dành cho người học và nhóm xây dựng sản phẩm số.', image: '/images/community.svg' },
      { id: 4, name: 'Sự kiện #4 — Triển lãm sáng tạo công nghệ trẻ', category: 'Công nghệ', location: 'Sảnh triển lãm A', description: 'Không gian trưng bày dự án sinh viên về trải nghiệm số, phần cứng và ứng dụng Blockchain.', image: '/images/expo.svg' },
      { id: 5, name: 'Sự kiện #5 — Hội thảo học thuật dữ liệu mở', category: 'Học thuật', location: 'Hội trường A', description: 'Các phiên thảo luận về dữ liệu mở, quản trị thông tin và phương pháp nghiên cứu có trách nhiệm.', image: '/images/academic.svg' },
      { id: 6, name: 'Sự kiện #6 — Ngày hội kết nối sinh viên', category: 'Cộng đồng', location: 'Quảng trường Đại học Điện lực', description: 'Ngày hội câu lạc bộ với các hoạt động trải nghiệm, tư vấn và kết nối tân sinh viên.', image: '/images/community.svg' },
    ] as const;
    for (const fixture of fixtures) {
      await creator.goto(web + '/admin/events/create');
      if (fixture.id === 1) {
        await creator.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
        assert.equal(await creator.locator('fieldset[data-wizard-step="1"]').isVisible(), true);
      }
      await creator.getByLabel('Tên sự kiện', { exact: true }).fill(fixture.name);
      await creator.getByRole('heading', { name: 'Tạo sự kiện' }).waitFor();
      await creator.locator('.wizard-panel:not([hidden]) select').selectOption({ label: fixture.category });
      await creator.getByLabel('Địa điểm', { exact: true }).fill(fixture.location);
      await creator.getByLabel('Mô tả sự kiện', { exact: true }).fill(fixture.description);
      await creator.getByLabel(/Ảnh bìa \(URL hoặc ảnh có sẵn\)/).fill(fixture.image);
      if (fixture.id === 1) await capture(creator, 'v4-form-step-1', [], 'fieldset[data-wizard-step="1"]', { expectedState: 'Thông tin sự kiện và ảnh bìa hợp lệ.' });
      await creator.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      for (const [label, timestamp] of [['Mở bán vé', now - 60], ['Đóng bán vé', now + 600],
        ['Bắt đầu sự kiện', now + 7200], ['Kết thúc sự kiện', end]] as const) {
        await creator.getByLabel(label, { exact: true }).fill(pickerValue(timestamp));
      }
      if (fixture.id === 1) {
        await creator.getByLabel('Kết thúc sự kiện', { exact: true }).fill(pickerValue(now + 7100));
        await creator.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
        await creator.getByRole('alert').filter({ hasText: 'đóng bán ở tương lai' }).waitFor();
        await creator.getByLabel('Kết thúc sự kiện', { exact: true }).fill(pickerValue(end));
        await capture(creator, 'v4-form-step-2', [], 'fieldset[data-wizard-step="2"]', { expectedState: 'Bốn mốc thời gian được sửa sau khi sai thứ tự.' });
      }
      await creator.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await creator.getByLabel(/Giá mỗi vé \(ETH\)/).fill('0.02');
      await creator.getByLabel('Tổng số vé', { exact: true }).fill('5');
      await creator.getByLabel(/Giới hạn vé mỗi ví/).fill('1');
      if (fixture.id === 1) await capture(creator, 'v4-form-step-3', [], 'fieldset[data-wizard-step="3"]', { expectedState: 'Giá, số vé và giới hạn mỗi ví đã nhập.' });
      await creator.getByRole('button', { name: 'Xem lại', exact: true }).click();
      const writeStart = writes.length;
      if (fixture.id === 1) {
        await creator.getByRole('button', { name: 'Quay lại', exact: true }).click();
        assert.equal(await creator.getByLabel('Tổng số vé', { exact: true }).inputValue(), '5');
        assert.equal(await creator.getByLabel(/Giới hạn vé mỗi ví/).inputValue(), '1');
        await creator.getByRole('button', { name: 'Xem lại', exact: true }).click();
        await creator.locator('.event-draft-summary').getByRole('heading', { name: fixture.name, exact: true }).waitFor();
        await capture(creator, 'v4-form-step-4', [], 'fieldset[data-wizard-step="4"]', { expectedState: 'Bản xem lại giữ dữ liệu đã nhập.' });
        rejectNextWrite.add(creator);
        await creator.getByRole('button', { name: 'Xác nhận trong ví', exact: true }).click();
        await creator.locator('.tx-notice.error').getByText(/từ chối/i).waitFor();
        assert.equal(writes.length, writeStart);
        assert.equal(await c.getFunction('eventCount')(), 0n);
        await capture(creator, 'v4-form-rejected', [], '.tx-notice.error', { expectedState: 'Ví mô phỏng từ chối; không gửi giao dịch.' });
        assert.equal(await creator.locator('fieldset[data-wizard-step="4"]').isVisible(), true);
        console.log('PASS V4 wizard validates, preserves input and preview, and recovers from wallet rejection');
      }
      if (fixture.id === 1) await provider.send('evm_setAutomine', [false]);
      await creator.getByRole('button', { name: 'Xác nhận trong ví', exact: true }).click();
      if (fixture.id === 1) {
        await creator.locator('.tx-notice.pending').waitFor();
        assert.equal(await c.getFunction('eventCount')(), 0n);
        await capture(creator, 'v4-form-pending', [], '.tx-notice.pending', { transactionHash: writes.at(-1), transactionType: 'EventCreated', expectedState: 'Giao dịch đã gửi; chưa tạo sự kiện trước receipt.' });
        await provider.send('evm_mine', []);
        await provider.send('evm_setAutomine', [true]);
      }
      await creator.getByRole('heading', { name: 'Sự kiện đã được xác nhận!' }).waitFor();
      if (fixture.id === 1) await capture(creator, 'v4-form-created', [], undefined, { eventId: 1, transactionHash: writes.at(-1), transactionType: 'EventCreated', expectedState: 'Sự kiện #1 được tạo và đồng bộ.' });
      initialWrites[fixture.id] = writes.slice(writeStart);
      assert.equal(await c.getFunction('eventCount')(), BigInt(fixture.id));
    }
    await creator.close();
    console.log('PASS V4 independent Organizer account #3 created six metadata-complete events through the four-step form');
  }  const buyerPage = await browser.newPage();
  await wallet(buyerPage, buyer.address, version === 4 ? '/events/2' : '/events/1');
  if (version === 4) {
    const start = writes.length;
    await provider.send('evm_setAutomine', [false]);
    await buyerPage.getByRole('button', { name: 'Mua vé NFT' }).click();
    await buyerPage.locator('.tx-notice.pending').waitFor();
    const purchaseHash = writes.at(-1);
    const purchase = { eventId: 2, ticketId: 1, transactionHash: purchaseHash, transactionType: 'TicketPurchased' };
    await capture(buyerPage, 'v4-buyer-purchase-pending', [], '.tx-notice.pending', {
      eventId: 2, transactionHash: purchaseHash, transactionType: purchase.transactionType, expectedState: 'Giao dịch mua sự kiện #2 đang chờ xác nhận.',
    });
    await provider.send('evm_mine', []);
    await provider.send('evm_setAutomine', [true]);
    await buyerPage.locator('.tx-notice.success').waitFor();
    assert.equal((await provider.getTransactionReceipt(purchaseHash!))?.status, 1);
    assert.equal(await c.getFunction('ownerOf')(1), buyer.address);
    await capture(buyerPage, 'v4-buyer-purchase-success', [], '.tx-notice.success', purchase);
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
    const screenshotManifest = earlyScreenshotManifest;
    async function checkResponsive(page: Page, actor: string) {
      const original = page.viewportSize() ?? { width: 1280, height: 900 };
      for (const width of [320, 375, 390, 430, 768, 1024, 1366, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        const overflow = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1);
        const offenders = overflow ? await page.evaluate(() => Array.from(document.body.querySelectorAll('*'))
          .map(element => {
            const rect = element.getBoundingClientRect();
            let clippingAncestor: Element | null = element.parentElement;
            while (clippingAncestor && !['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(clippingAncestor).overflowX)) clippingAncestor = clippingAncestor.parentElement;
            return { tag: element.tagName, className: String(element.className).slice(0, 90), right: Math.round(rect.right),
              left: Math.round(rect.left), width: Math.round(rect.width), clippingAncestor: clippingAncestor?.className ?? null };
          })
          .filter(element => element.right > window.innerWidth + 1)
          .sort((a, b) => b.right - a.right).slice(0, 12)) : [];
        const layout = overflow ? await page.evaluate(() => {
          const target = document.querySelector('.workspace-link.active');
          const chain: Element[] = [];
          for (let element = target; element && chain.length < 5; element = element.parentElement) chain.push(element);
          return chain.map(element => {
            const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
            return { tag: element.tagName, className: String(element.className).slice(0, 90), left: Math.round(rect.left),
              right: Math.round(rect.right), width: Math.round(rect.width), clientWidth: element.clientWidth,
              scrollWidth: element.scrollWidth, overflowX: style.overflowX, minWidth: style.minWidth, display: style.display };
          });
        }) : [];
        assert.equal(overflow, false, `${actor} horizontal overflow at ${width}px on ${new URL(page.url()).pathname}: ${JSON.stringify({ offenders, layout })}`);
      }
      await page.setViewportSize(original);
      console.log(`PASS V4 responsive viewport sweep ${actor}: 320, 375, 390, 430, 768, 1024, 1366, 1440, 1920px`);
    }
    async function waitForLoading(page: Page, label = 'Đang tải dữ liệu…') {
      await page.waitForFunction(text => !Array.from(document.querySelectorAll('.state p'))
        .some(element => element.textContent?.trim() === text), label);
    }
    const visitorPage = await browser.newPage();
    await visitorPage.goto(web + '/');
    await visitorPage.locator('.home-hero').waitFor();
    await visitorPage.locator('.event-card').first().waitFor();
    await waitForLoading(visitorPage);
    await capture(visitorPage, 'v4-visitor-home-desktop');
    await checkResponsive(visitorPage, 'Visitor home');
    await visitorPage.setViewportSize({ width: 390, height: 844 });
    await capture(visitorPage, 'v4-visitor-home-mobile');
    await visitorPage.goto(web + '/events');
    await visitorPage.locator('.event-card').first().waitFor();
    await capture(visitorPage, 'v4-visitor-discovery');
    await checkResponsive(visitorPage, 'Visitor discovery');
    await visitorPage.goto(web + '/events/1');
    await visitorPage.locator('.booking-card').waitFor();
    await capture(visitorPage, 'v4-visitor-event-detail', [], '.booking-card');
    await checkResponsive(visitorPage, 'Visitor event detail');
    await visitorPage.close();
    const organizer3Address = await (await provider.getSigner(3)).getAddress();
    const organizerPage = await browser.newPage();
    await wallet(organizerPage, organizer3Address, '/admin');
    await organizerPage.getByRole('button', { name: 'Xác thực ví', exact: true }).click();
    await organizerPage.getByRole('heading', { name: 'Tổng quan tổ chức' }).waitFor();
    await waitForLoading(organizerPage);
    await organizerPage.locator('.admin-event').first().waitFor();
    await capture(organizerPage, 'v4-organizer-dashboard');
    await checkResponsive(organizerPage, 'Organizer #3 dashboard');
    await organizerPage.goto(web + '/admin/events/create');
    await organizerPage.getByRole('heading', { name: 'Tạo sự kiện' }).waitFor();
    await capture(organizerPage, 'v4-organizer-create-event');
    await checkResponsive(organizerPage, 'Organizer create-event form');
    await organizerPage.goto(web + '/admin');
    await organizerPage.getByRole('heading', { name: 'Tổng quan tổ chức' }).waitFor();
    await organizerPage.goto(web + '/admin/events');
    await waitForLoading(organizerPage);
    await organizerPage.locator('.admin-event').filter({ hasText: 'Sự kiện #1 —' }).getByRole('button', { name: 'Quản lý' }).click();
    await organizerPage.getByRole('region', { name: 'Tài chính sự kiện theo Blockchain' }).waitFor();
    await waitForLoading(organizerPage);
    const finance = organizerPage.getByRole('region', { name: 'Tài chính sự kiện theo Blockchain' });
    for (const [label, wei] of [['Tổng doanh thu', price], ['Tiền đang giữ', price], ['Đủ điều kiện rút', 0n]] as const) {
      assert.equal(await finance.getByText(label, { exact: true }).locator('..').getAttribute('data-wei'), String(wei));
    }
    assert.equal(await finance.getByRole('button', { name: 'Rút doanh thu về ví' }).count(), 0);
    await capture(organizerPage, 'v4-organizer-event-management', [], '[aria-label="Tài chính sự kiện theo Blockchain"]', { eventId: 1 });
    await checkResponsive(organizerPage, 'Organizer #3 event management');
    await organizerPage.getByRole('button', { name: 'Đóng quản lý' }).click();
    const advance = async (timestamp: number) => {
      await provider.send('evm_setNextBlockTimestamp', [timestamp]);
      await provider.send('evm_mine', []);
    };
    const authenticate = (page: Page) => page.getByRole('button', { name: /^Xác thực (ví|quyền)$/ }).first().click();
    async function verifyTx(page: Page) {
      await page.locator('.tx-notice.wallet, .tx-notice.pending, .tx-notice.success, .tx-notice.error, .form-error').first().waitFor();
      const failure = page.locator('.tx-notice.error, .form-error').first();
      if (await failure.count()) {
        const message = await failure.innerText({ timeout: 1000 }).catch(() => 'unknown error');
        assert.fail('Wallet operation failed: ' + message);
      }
      try { await page.locator('.tx-notice.success').first().waitFor({ timeout: 8000 }); }
      catch (error) {
        const notices = await page.locator('.tx-notice, .form-error').allTextContents().catch(() => [] as string[]);
        const block = await provider.getBlockNumber().catch(() => -1);
        const owner = await c.getFunction('ownerOf')(6).catch(() => 'unavailable');
        console.error('Wallet operation diagnostic', JSON.stringify({ url: page.url(), notices, block, ticketSixOwner: owner }));
        throw error;
      }
    }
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
    await adminPage.getByRole('heading', { name: 'Tổng quan quản trị' }).waitFor();
    const candidate = (await provider.getSigner(4)).address;
    await adminPage.goto(web + '/admin/organizers');
    await adminPage.getByRole('heading', { name: 'Quản lý nhà tổ chức' }).waitFor();
    const roleField = adminPage.getByLabel('Địa chỉ ví nhà tổ chức', { exact: true });
    const role = await c.getFunction('ORGANIZER_ROLE')();
    assert.equal(await c.getFunction('hasRole')(role, candidate), false);
    await roleField.waitFor();
    await waitForLoading(adminPage);
    await capture(adminPage, 'v4-admin-organizer-management');
    await roleField.fill(candidate);
    await adminPage.getByRole('button', { name: 'Cấp quyền qua MetaMask' }).click();
    await adminPage.getByRole('heading', { name: 'Đã cấp quyền nhà tổ chức' }).waitFor();
    assert.equal(await c.getFunction('hasRole')(role, candidate), true);
    await capture(adminPage, 'v4-admin-grant', [], '.grant-result', { transactionHash: writes.at(-1) });
    await adminPage.goto(web + '/admin');
    await adminPage.getByRole('heading', { name: 'Tổng quan quản trị' }).waitFor();
    await waitForLoading(adminPage);
    await adminPage.locator('.stat-card strong').first().waitFor();
    await capture(adminPage, 'v4-admin-dashboard');
    await checkResponsive(adminPage, 'Admin #0 dashboard');
    await adminPage.goto(web + '/admin/events');
    await waitForLoading(adminPage);
    await adminPage.locator('.admin-event').first().waitFor();
    await capture(adminPage, 'v4-admin-events');
    await checkResponsive(adminPage, 'Admin event management list');
    await adminPage.getByLabel('Tìm sự kiện', { exact: true }).fill('Sự kiện #1');
    await adminPage.getByRole('button', { name: 'Áp dụng', exact: true }).click();
    await adminPage.waitForFunction(() => document.querySelectorAll('.admin-event-row').length === 1);
    await adminPage.locator('.admin-event-row').filter({ hasText: 'Sự kiện #1 —' }).waitFor();
    await adminPage.goto(web + '/admin/transactions');
    await adminPage.getByRole('heading', { name: 'Giao dịch hệ thống' }).waitFor();
    await adminPage.locator('.table-scroll tbody tr').first().waitFor();
    await waitForLoading(adminPage);
    await capture(adminPage, 'v4-admin-transactions');
    await checkResponsive(adminPage, 'Admin transaction table');
    await adminPage.goto(web + '/admin/organizers');
    await roleField.waitFor();
    await waitForLoading(adminPage);
    await checkResponsive(adminPage, 'Admin Organizer access table');
    await roleField.fill(candidate);
    await adminPage.getByLabel('Tác vụ').selectOption('revoke');
    await adminPage.getByRole('button', { name: 'Thu hồi quyền', exact: true }).click();
    await adminPage.getByRole('button', { name: 'Xác nhận qua MetaMask' }).click();
    await adminPage.getByRole('heading', { name: 'Đã thu hồi quyền nhà tổ chức' }).waitFor();
    assert.equal(await c.getFunction('hasRole')(role, candidate), false);
    await capture(adminPage, 'v4-admin-revoke', [], '.grant-result', { transactionHash: writes.at(-1) });
    console.log('PASS V4 admin grants and revokes organizer access with matching on-chain receipts');

    async function awaitRequestBudget() {
      const deadline = Date.now() + 65000;
      do {
        const probe = await fetch(api + '/api/events?limit=1');
        const policy = probe.headers.get('ratelimit') ?? '';
        const remaining = Number(policy.match(/r=(\d+)/)?.[1] ?? '300');
        const seconds = Number(policy.match(/t=(\d+)/)?.[1] ?? '1');
        if (probe.ok && remaining >= 40) return;
        if (!probe.ok && probe.status !== 429) throw new Error(`Fixture API warmup failed with ${probe.status}`);
        await delay(Math.max(1000, seconds * 1000 + 100));
      } while (Date.now() < deadline);
      throw new Error('The sandbox request budget did not recover.');
    }

    async function manage(eventId: number) {
      await awaitRequestBudget();
      await organizerPage.goto(web + '/admin/events');
      const pageResponse = await organizerPage.request.get(web + '/api/events?managed=true&limit=6');
      if (!pageResponse.ok()) {
        console.error('Managed events probe', pageResponse.status(), await pageResponse.text());
      }
      await organizerPage.locator('.admin-event').filter({ hasText: `Sự kiện #${eventId} —` })
        .getByRole('button', { name: 'Quản lý' }).click();
    }
    async function withdraw(eventId: number, amount: bigint) {
      await manage(eventId);
      await organizerPage.getByRole('button', { name: 'Rút doanh thu về ví' }).click();
      await verifyTx(organizerPage);
      assert.equal((await chain!.financials(String(eventId))).withdrawn, String(amount));
    }
    async function claim(token: number) {
      await buyerPage.goto(web + '/my-tickets');
      const card = buyerCard(token);
      await card.getByRole('button', { name: 'Yêu cầu hoàn tiền' }).click();
      await card.getByText('Đã hoàn tiền', { exact: true }).waitFor();
      assert.equal(await card.getByRole('button', { name: 'Yêu cầu hoàn tiền' }).count(), 0);
      assert.equal(await card.getByRole('button', { name: 'Chuyển nhượng vé NFT' }).count(), 0);
      assert.equal((await c.getFunction('getRefundStatus')(token)).refunded, true);
    }
    async function captureRefund(name: string, eventId: number, token: number, bps: number) {
      const amount = price * BigInt(bps) / 10000n;
      const refund = await c.getFunction('getRefundStatus')(token);
      assert.equal(refund.amount, amount);
      assert.equal(refund.refunded, true);
      const transactionHash = writes.at(-1);
      assert.ok(transactionHash);
      const receipt = await provider.getTransactionReceipt(transactionHash);
      assert.equal(receipt?.status, 1);
      assert.ok(receipt?.logs.some(log => {
        if (log.address.toLowerCase() !== deployment.address.toLowerCase()) return false;
        const event = c.interface.parseLog(log);
        return event?.name === 'TicketRefunded' && event.args[1] === BigInt(token) && event.args[0] === BigInt(eventId);
      }));
      const finances = await chain!.financials(String(eventId));
      await buyerCard(token).getByText(bps === 10000 ? 'Đã hoàn toàn bộ' : 'Đã hoàn một phần', { exact: true }).waitFor();
      await capture(buyerPage, name, [], `.owned-ticket[data-ticket-id="${token}"]`, {
        eventId, ticketId: token, transactionHash, refundBps: bps, originalPrice: String(price),
        refundAmount: String(amount), refundLiability: finances.refundLiability,
      });
    }

    for (const eventId of [3, 4, 5, 6]) {
      await awaitRequestBudget();
      const start = writes.length;
      await buyerPage.goto(web + '/events/' + eventId);
      await buyerPage.getByRole('button', { name: 'Mua vé NFT' }).click();
      await verifyTx(buyerPage);
      (initialWrites[eventId] ??= []).push(...writes.slice(start));
    }

    await buyerPage.goto(web + '/my-tickets');
    await buyerPage.locator('.owned-ticket').first().waitFor();
    await waitForLoading(buyerPage);
    const transferable = buyerCard(6);
    await transferable.getByRole('button', { name: 'Chuyển nhượng vé NFT' }).click();
    await transferable.getByLabel('Địa chỉ ví nhận').fill(candidate);
    await capture(buyerPage, 'v4-buyer-transfer-form', [], '.owned-ticket[data-ticket-id="6"]', { eventId: 6, ticketId: 6, expectedState: 'Chủ vé đã nhập ví nhận.' });
    await transferable.getByRole('button', { name: 'Xác nhận chuyển' }).click();
    await buyerPage.getByText('Đã chuyển vé NFT #6 đến ví nhận.', { exact: true }).waitFor();
    assert.equal(await c.getFunction('ownerOf')(6), candidate);
    const recipientPage = await browser.newPage();
    await wallet(recipientPage, candidate, '/my-tickets');
    await authenticate(recipientPage);
    const received = recipientPage.locator('.owned-ticket').filter({ hasText: 'NFT #6' });
    await received.waitFor();
    await capture(recipientPage, 'v4-buyer-transfer', [], '.owned-ticket[data-ticket-id="6"]', {
      eventId: 6, ticketId: 6, transactionHash: writes.at(-1), transactionType: 'Transfer',
    });
    await received.getByRole('button', { name: 'Chuyển nhượng vé NFT' }).click();
    await received.getByLabel('Địa chỉ ví nhận').fill(buyer.address);
    await received.getByRole('button', { name: 'Xác nhận chuyển' }).click();
    await recipientPage.getByText('Đã chuyển vé NFT #6 đến ví nhận.', { exact: true }).waitFor();
    assert.equal(await c.getFunction('ownerOf')(6), buyer.address);
    await recipientPage.close();
    console.log('PASS V4 buyer safely transfers an eligible NFT and the confirmed owner can transfer it back');
    await buyerPage.goto(web + '/my-tickets');
    await buyerPage.locator('.owned-ticket').first().waitFor();
    await capture(buyerPage, 'v4-buyer-ticket-wallet');
    await checkResponsive(buyerPage, 'Buyer ticket wallet');
    let before = await state(3), writeStart = writes.length;
    await manage(3);
    await organizerPage.getByRole('button', { name: 'Hủy sự kiện', exact: true }).click();
    await organizerPage.getByRole('button', { name: 'Xác nhận hủy', exact: true }).click();
    await verifyTx(organizerPage);
    await claim(3);
    assert.equal((await state(3)).financials.refunded, String(price));
    await record('B cancellation and owner refund', 3, before, writeStart);
    await captureRefund('v4-buyer-cancel-refund', 3, 3, 10000);

    const proofTime = now + 3650;
    before = await state(2);
    writeStart = writes.length;
    const staffSigner = await provider.getSigner(2);
    await manage(2);
    await organizerPage.getByLabel('Địa chỉ ví nhân viên').fill(staffSigner.address);
    await organizerPage.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await verifyTx(organizerPage);
    assert.equal(await c.getFunction('isCheckinStaff')(2, staffSigner.address), true);
    await organizerPage.getByRole('button', { name: 'Kiểm tra quyền' }).click();
    await organizerPage.getByText('Ví có quyền check-in sự kiện này.', { exact: true }).waitFor();
    await capture(organizerPage, 'v4-organizer-staff', [], '.staff-panel', { eventId: 2, transactionHash: writes.at(-1), transactionType: 'RoleGranted', expectedState: 'Quyền nhân viên được xác nhận trên V4.' });
    await advance(proofTime);
    const staffPage = await browser.newPage();
    await Promise.all([buyerPage.clock.setFixedTime(new Date(proofTime * 1000)), staffPage.clock.setFixedTime(new Date(proofTime * 1000))]);
    await buyerPage.goto(web + '/my-tickets');
    await buyerCard(1).getByRole('button', { name: 'Mở vé và tạo QR' }).click();
    const dialog = buyerPage.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Tạo mã QR check-in' }).click();
    await dialog.getByRole('button', { name: 'Tải ảnh QR (PNG)' }).waitFor();
    for (const width of [320, 375, 390, 430, 768, 1280, 1440]) {
      await buyerPage.setViewportSize({ width, height: width <= 430 ? 640 : 900 });
      assert.ok(await dialog.evaluate(element => {
        const canvas = element.querySelector('canvas')!.getBoundingClientRect();
        return canvas.width >= 188 && canvas.x >= 0 && canvas.right <= innerWidth && canvas.bottom <= innerHeight;
      }), `QR must fit without clipping at ${width}px`);
      assert.equal(await dialog.locator('details').getAttribute('open'), null);
    }
    await buyerPage.setViewportSize({ width: 390, height: 844 });
    await capture(buyerPage, 'v4-buyer-qr', [], 'dialog.qr-modal', { eventId: 2, ticketId: 1 });
    await buyerPage.setViewportSize({ width: 1280, height: 900 });
    await checkResponsive(buyerPage, 'Buyer QR modal');
    const qrDownload = buyerPage.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Tải ảnh QR (PNG)' }).click();
    assert.match((await qrDownload).suggestedFilename(), /^NFTicket-ve-\d+\.png$/);
    await dialog.getByText('Dữ liệu để nhập thủ công').click();
    const raw = await dialog.getByLabel('Dữ liệu QR', { exact: true }).inputValue();
    await dialog.getByRole('button', { name: 'Đóng QR' }).click();
    await wallet(staffPage, staffSigner.address, '/checkin');
    await authenticate(staffPage);
    await staffPage.getByLabel('Sự kiện check-in').selectOption('2');
    await staffPage.getByText('Quét từ ảnh hoặc nhập QR thủ công', { exact: true }).click();
    await staffPage.getByLabel('Dữ liệu QR check-in').fill(raw);
    await staffPage.getByRole('button', { name: 'Kiểm tra vé' }).click();
    await staffPage.getByRole('heading', { name: 'Vé hợp lệ', exact: true }).waitFor();
    await provider.send('evm_setAutomine', [false]);
    await staffPage.getByRole('button', { name: 'Xác nhận check-in qua MetaMask' }).click();
    await staffPage.locator('.tx-notice.pending').waitFor();
    assert.equal(await c.getFunction('isTicketUsed')(1), false);
    assert.equal(await staffPage.getByRole('heading', { name: 'Check-in thành công', exact: true }).count(), 0);
    await capture(staffPage, 'v4-staff-checkin-pending', ['.manual-qr textarea']);
    await provider.send('evm_mine', []);
    await provider.send('evm_setAutomine', [true]);
    await verifyTx(staffPage);
    assert.equal(await c.getFunction('isTicketUsed')(1), true);
    const checkinHash = writes.at(-1);
    assert.ok(checkinHash);
    assert.equal((await provider.getTransactionReceipt(checkinHash))?.status, 1);
    const nonceAfterCheckin = await c.getFunction('ticketNonces')(1);
    await capture(staffPage, 'v4-staff-checkin', ['.manual-qr textarea'], '.verify-panel', { eventId: 2, ticketId: 1, transactionHash: checkinHash });
    const writesAfterCheckin = writes.length;
    await staffPage.getByLabel('Dữ liệu QR check-in').fill(raw);
    await staffPage.getByRole('button', { name: 'Kiểm tra vé' }).click();
    const rejection = staffPage.locator('.verification-error');
    await rejection.getByText(/^Vé đã (?:được )?sử dụng\.?$/i).waitFor();
    assert.equal(await staffPage.getByRole('button', { name: 'Xác nhận check-in qua MetaMask' }).count(), 0);
    assert.equal(await staffPage.locator('.tx-notice.success').count(), 0);
    assert.equal(writes.length, writesAfterCheckin);
    assert.equal(await c.getFunction('ticketNonces')(1), nonceAfterCheckin);
    await indexer.sync();
    assert.equal(await TransactionModel.countDocuments({ scope: chain!.scope, type: 'TicketCheckedIn', tokenId: '1' }), 1);
    await capture(staffPage, 'v4-staff-duplicate-rejected', ['.manual-qr textarea'], '.verify-panel', { eventId: 2, ticketId: 1 });
    await buyerPage.goto(web + '/my-tickets');
    assert.equal(await buyerCard(1).getByRole('button', { name: 'Chuyển nhượng vé NFT' }).count(), 0);
    await staffPage.getByLabel('Dữ liệu QR check-in').fill('');
    await capture(staffPage, 'v4-staff-scanner');
    await checkResponsive(staffPage, 'Staff #2 scanner');
    await staffPage.setViewportSize({ width: 390, height: 844 });
    await staffPage.locator('.manual-entry[open] > summary').click();
    // Capture mode already resets scroll. Verify the same initial viewport
    // when screenshots are disabled and Playwright has scrolled the form.
    await staffPage.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await staffPage.waitForFunction(() => window.scrollY === 0);
    assert.equal(await staffPage.evaluate(() => ['.camera-area', '.scanner-start', '.scanner-verify'].every(selector => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight;
    })), true, 'Staff camera and both actions must fit the first mobile viewport');
    await capture(staffPage, 'v4-staff-scanner-mobile');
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
    await organizerPage.getByRole('button', { name: 'Quyết toán sự kiện' }).click();
    await verifyTx(organizerPage);
    await withdraw(2, price);
    await organizerPage.getByText('Đã giải ngân', { exact: true }).waitFor();
    assert.equal(await finance.getByText('Đã rút về ví', { exact: true }).locator('..').getAttribute('data-wei'), String(price));
    await capture(organizerPage, 'v4-organizer-settlement', [], '[aria-label="Tài chính sự kiện theo Blockchain"]', {
      eventId: 2, transactionHash: writes.at(-1), transactionType: 'RevenueWithdrawn',
    });
    assert.equal(await c.getFunction('ownerOf')(1), buyer.address);
    await record('A admission, settlement and withdrawal', 2, before, writeStart);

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
    await outsider.goto(web + '/governance?case=1');
    await outsider.getByRole('heading', { name: 'Hồ sơ dành cho trọng tài' }).waitFor();
    await capture(outsider, 'v4-unauthorized-role', [], undefined, { eventId: 1, expectedState: 'Ví ngoài Safe bị từ chối quyền truy cập.' });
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
        // The authorization link appears only after the wallet session and Safe
        // access have resolved. Do not reload while authentication is pending.
        await page.getByRole('link', { name: 'Phân xử', exact: true }).click();
        if (eventId === 1 && pages.length === 0) {
          await page.getByText('4 sự kiện có hồ sơ').waitFor();
          await page.getByRole('rowheader', { name: /^Sự kiện #1 —/ }).waitFor();
          await page.getByLabel('Trạng thái hồ sơ').selectOption('pending');
          await page.getByRole('button', { name: 'Lọc hồ sơ' }).click();
          await page.getByText('4 sự kiện có hồ sơ').waitFor();
          await capture(page, 'v4-arbitrator-case-list');
          await checkResponsive(page, 'Arbitrator #6 case list');
        }
        await page.getByRole('row').filter({ hasText: `Sự kiện #${eventId} —` }).getByRole('link', { name: 'Xem hồ sơ' }).click();
        await page.getByLabel('Mã NFT để xem bằng chứng').fill(String(token));
        await page.getByRole('button', { name: 'Xem bằng chứng' }).click();
        await page.getByText(evidence, { exact: true }).waitFor();
        if (eventId === 1) await page.getByRole('link', { name: 'Tải ảnh bằng chứng' }).waitFor();
        if (eventId === 1 && pages.length === 0) {
          await capture(page, 'v4-arbitrator-evidence-review', [], '.court-evidence', { eventId, ticketId: token });
        }
        await page.getByLabel(/Tỷ lệ hoàn/).fill(String(bps / 100));
        await page.getByText('Chi tiết kỹ thuật của đề xuất', { exact: true }).click();
        await page.getByLabel('Hash quyết định của hội đồng').fill(decision);
        await page.getByText('Tổng dự phòng hoàn', { exact: true }).waitFor();
        if (eventId === 1 && pages.length === 0) {
          for (const [input, expected] of [['0', '0.0'], ['0,01', '0.000002'], ['30', '0.006'], ['99,99', '0.019998'], ['100', '0.02']]) {
            await page.getByLabel(/Tỷ lệ hoàn/).fill(input!);
            assert.equal(await page.getByText('Hoàn mỗi vé', { exact: true }).locator('xpath=following-sibling::dd[1]').textContent(), expected + ' ETH');
          }
          await page.getByLabel(/Tỷ lệ hoàn/).fill(String(bps / 100));
          await page.getByText('0/3 trọng tài đã duyệt', { exact: true }).waitFor();
        }
        if (eventId === 1 && pages.length === 0) {
          await capture(page, 'v4-arbitrator-resolution-proposal', [], '.court-proposal', { eventId, ticketId: token });
        }
        await page.getByRole('button', { name: 'Duyệt trong Safe' }).click();
        await verifyTx(page);
        await page.getByText(`${pages.length + 1}/3 trọng tài đã duyệt`, { exact: true }).waitFor();
        if (eventId === 1 && pages.length === 1) {
          const safeTxHash = (await page.locator('.court-hashes code').textContent())!;
          assert.equal(await c.getFunction('decisionHash')(eventId), '0x' + '0'.repeat(64));
          await capture(page, 'v4-arbitrator-quorum', [], '.court-proposal', {
            eventId, ticketId: token, transactionHash: writes.at(-1), transactionType: 'Safe approveHash', safeTxHash,
          });
        }
        if (pages.length === 0) {
          if (eventId === 1) {
            if (!court) throw new Error('V4 review is missing the deployed Safe.');
            const firstOwner = courtOwners[0]!;
            const safe = court.connect(firstOwner);
            const data = c.interface.encodeFunctionData('resolveDispute', [eventId, bps, decision]);
            const nonce = await safe.getFunction('nonce')() as bigint;
            const safeHash = await safe.getFunction('getTransactionHash')(
              await c.getAddress(), 0n, data, 0, 0n, 0n, 0n, ZeroAddress, ZeroAddress, nonce,
            ) as string;
            const before = await safe.getFunction('approvedHashes')(firstOwner.address, safeHash) as bigint;
            assert.equal(before, 1n);
            const duplicate = await safe.getFunction('approveHash')(safeHash);
            assert.equal((await duplicate.wait())?.status, 1);
            const after = await safe.getFunction('approvedHashes')(firstOwner.address, safeHash) as bigint;
            assert.equal(after, before, 'A duplicate Safe approval must remain one unique signer.');
            console.log('PASS V4 duplicate approval does not increase the unique Safe signer count');
          }
          const prior = writes.length;
          assert.equal(await page.getByRole('button', { name: 'Thực thi sau hai lượt duyệt' }).isDisabled(), true);
          assert.equal(writes.length, prior);
          assert.equal(await c.getFunction('decisionHash')(eventId), '0x' + '0'.repeat(64));
          if (eventId === 1) {
            await capture(page, 'v4-arbitrator-single-approval', [], 'section[aria-label="Trọng tài Safe"]');
            await checkResponsive(page, 'Arbitrator #6 single approval');
          }
        }
        pages.push(page);
      }
      await pages[1]!.getByRole('button', { name: 'Thực thi sau hai lượt duyệt' }).click();
      await pages[1]!.getByText('Quyết định đã thực thi', { exact: true }).waitFor();
      assert.equal(await c.getFunction('decisionHash')(eventId), decision);
      if (eventId === 1) {
        await capture(pages[1]!, 'v4-arbitrator-resolution', [], 'section[aria-label="Trọng tài Safe"]');
        await checkResponsive(pages[1]!, 'Arbitrator #7 quorum resolution');
      }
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
      if (bps > 0) {
        await claim(token);
        await captureRefund(eventId === 4 ? 'v4-buyer-full-refund' : 'v4-buyer-partial-refund', eventId, token, bps);
      }
      if (bps < 10000) await withdraw(eventId, price - amount);
      else {
        await manage(eventId);
        await organizerPage.getByRole('region', { name: 'Tài chính sự kiện theo Blockchain' }).waitFor();
        assert.equal(await organizerPage.getByRole('button', { name: 'Rút doanh thu về ví' }).count(), 0);
      }
      assert.equal((await state(eventId)).financials.refunded, String(amount));
      await record(scenario, eventId, baselines.get(eventId)!, writeStart);
    }

    writeStart = writes.length;
    await advance(end + 17 * 86400);
    await buyerPage.goto(web + '/events/5');
    await buyerPage.getByRole('button', { name: 'Kích hoạt hoàn tiền khi hết hạn phân xử' }).click();
    await verifyTx(buyerPage);
    await buyerPage.getByRole('button', { name: 'Kích hoạt hoàn tiền khi hết hạn phân xử' }).waitFor({ state: 'hidden' });
    await claim(5);
    await captureRefund('v4-buyer-timeout-refund', 5, 5, 10000);
    assert.equal((await state(5)).financials.refunded, String(price));
    assert.equal(await c.getFunction('totalLiability')(), 0n);
    assert.equal(await provider.getBalance(deployment.address), 0n);
    await record('E timeout and refund', 5, baselines.get(5)!, writeStart);
    const wrongNetworkPage = await browser.newPage();
    wrongChain.add(wrongNetworkPage);
    await wallet(wrongNetworkPage, buyer.address, '/events/1');
    await wrongNetworkPage.getByRole('button', { name: 'Đổi mạng' }).waitFor();
    assert.equal(await wrongNetworkPage.getByRole('button', { name: 'Mua vé NFT' }).isVisible(), false);
    await capture(wrongNetworkPage, 'v4-wrong-network', [], undefined, { eventId: 1, expectedState: 'Ứng dụng yêu cầu đổi sang mạng Hardhat Local.' });
    await wrongNetworkPage.close();

    await awaitRequestBudget();
    const other = await provider.getSigner(4);
    await (await c.getFunction('grantRole')(role, other.address)).wait();
    const secondNow = await chain.now();
    await (await c.connect(other).getFunction('createEvent')(price, 5, 1, secondNow + 60,
      secondNow + 600, secondNow + 1200, secondNow + 2400, 'https://example.test/organizer-isolation')).wait();
    const secondOrganizer = await browser.newPage();
    actorLabels.set(other.address.toLowerCase(), 'Organizer #4');
    await wallet(secondOrganizer, other.address, '/admin/events');
    await authenticate(secondOrganizer);
    await secondOrganizer.getByRole('heading', { name: 'Danh sách sự kiện' }).waitFor();
    for (const [page, expectedIds] of [[secondOrganizer, ['7']], [organizerPage, ['6', '5', '4', '3', '2', '1']]] as const) {
      const owned = await page.evaluate(async () => {
        const response = await fetch('/api/events?managed=true&limit=9');
        if (!response.ok) throw Error(String(response.status));
        const payload = await response.json();
        return (payload.items as { eventId: string }[]).map(event => event.eventId);
      });
      assert.deepEqual(owned.sort(), [...expectedIds].sort());
    }
    assert.equal(await secondOrganizer.locator('.admin-event-row').count(), 1);
    assert.equal(await secondOrganizer.getByRole('link', { name: 'Giao dịch', exact: true }).count(), 0);
    await capture(secondOrganizer, 'v4-organizer-isolation', [], undefined, { eventId: 7, expectedState: 'Nhà tổ chức #4 chỉ thấy sự kiện do ví #4 tạo.' });
    await secondOrganizer.close();
    console.log('PASS V4 two independent organizers only see their own events');
    if (screenshots) {
      await writeFile(resolve(screenshots, 'deployment-verification.json'), JSON.stringify({
        deployment, receiptStatus: receipt.status, threshold: String(await court!.getFunction('getThreshold')()),
        owners: await court!.getFunction('getOwners')(), headAtVerification: await provider.getBlockNumber(),
        rpcScope: 'loopback-only ephemeral integration fixture',
      }, null, 2) + '\n');
      await writeFile(resolve(screenshots, 'financial-receipts.json'), JSON.stringify(evidenceRows, null, 2) + '\n');
      const fingerprints = new Set<string>();
      assert.equal(new Set(screenshotManifest.map(row => row.filename)).size, screenshotManifest.length, 'Screenshot IDs must be unique');
      const manifest = await Promise.all(screenshotManifest.map(async row => {
        const imageFingerprint = createHash('sha256').update(await readFile(resolve(screenshots, String(row.viewportFilename)))).digest('hex');
        assert.ok(!fingerprints.has(imageFingerprint), `Duplicated screenshot: ${row.filename}`);
        fingerprints.add(imageFingerprint);
        const id = String(row.filename).replace(/\.png$/, '');
        const receipt = typeof row.transactionHash === 'string' ? await provider.getTransactionReceipt(row.transactionHash) : null;
        const pending = id.endsWith('-pending');
        const transactionType = row.transactionType ?? (receipt?.logs.flatMap(log => {
          try { return c.interface.parseLog(log)?.name ?? []; } catch { return []; }
        }).filter(name => name !== 'Transfer').at(-1) ?? null);
        return { screenshotId: id, testId: id, ...row, transactionType,
          receiptStatus: pending ? 'pending_at_capture' : receipt?.status ?? null, imageFingerprint };
      }));
      await writeFile(resolve(screenshots, 'screenshot-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    }
  } else {
  const organizerPage = await browser.newPage();
  await wallet(organizerPage, organizer.address, '/admin/events');
  await organizerPage.getByRole('button', { name: 'Xác thực ví', exact: true }).click();
  await organizerPage.locator('.admin-event').filter({ hasText: 'Sự kiện #1' }).getByRole('button', { name: 'Quản lý' }).click();
  await organizerPage.getByRole('button', { name: 'Hủy sự kiện', exact: true }).click();
  await organizerPage.getByRole('button', { name: 'Xác nhận hủy', exact: true }).click();
  const financialSummary = organizerPage.getByRole('region', { name: 'Tài chính sự kiện theo Blockchain' });
  await financialSummary.getByText('Đã hủy', { exact: true }).waitFor();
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
