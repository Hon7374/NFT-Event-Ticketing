import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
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
    const listener = app.listen(4016, '127.0.0.1', () => done(listener));
    listener.once('error', fail);
  });
  const webServerOptions = { host: '127.0.0.1', port: 5186, strictPort: true, proxy: { '/api': api } };
  if (process.argv.includes('--built')) {
    const production = await preview({ root: resolve('apps/web'), configFile: resolve('apps/web/vite.config.ts'), preview: webServerOptions });
    vite = { close: () => new Promise<void>(done => production.httpServer.close(() => done())) };
  } else {
    const development = await createServer({ root: resolve('apps/web'), configFile: resolve('apps/web/vite.config.ts'), server: webServerOptions });
    await development.listen(); vite = development;
  }
  const executable = process.env.CHROME_PATH ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
  browser = await chromium.launch({ executablePath: executable });

  const writes: string[] = [];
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
      if (['eth_accounts', 'eth_requestAccounts'].includes(method)) return [address];
      const result = await provider.send(method, params);
      if (method === 'eth_sendTransaction') writes.push(String(result));
      return result;
    });
    await page.addInitScript({ content: 'window.ethereum={request:p=>window.walletRpc(p),on(){},removeListener(){}};' });
    await page.goto(web + path);
  }

  const initialWrites: Record<number, string[]> = {};
  const earlyScreenshotManifest: Array<Record<string, unknown>> = [];
  const organizer3 = version === 4 ? await provider.getSigner(3) : undefined;
  if (version === 4) {
    if (!organizer3) throw new Error('Missing independent Organizer account #3.');
    const adminSetup = await browser.newPage();
    await wallet(adminSetup, organizer.address, '/admin/organizers');
    await adminSetup.getByRole('button', { name: 'Xác thực ví', exact: true }).click();
    const organizerRole = await c.getFunction('ORGANIZER_ROLE')();
    const organizer3Address = await organizer3.getAddress();
    actorLabels.set(organizer3Address.toLowerCase(), 'Organizer #3');
    await adminSetup.getByLabel('Địa chỉ ví nhà tổ chức').fill(organizer3Address);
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
      await creator.getByLabel('Tên sự kiện', { exact: true }).fill(fixture.name);
      await creator.getByRole('heading', { name: 'Tạo sự kiện' }).waitFor();
      await creator.locator('.wizard-panel:not([hidden]) select').selectOption({ label: fixture.category });
      await creator.getByLabel('Địa điểm', { exact: true }).fill(fixture.location);
      await creator.getByLabel('Mô tả sự kiện', { exact: true }).fill(fixture.description);
      await creator.getByLabel(/Ảnh bìa \(URL hoặc ảnh có sẵn\)/).fill(fixture.image);
      await creator.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      for (const [label, timestamp] of [['Mở bán vé', now - 60], ['Đóng bán vé', now + 600],
        ['Bắt đầu sự kiện', now + 7200], ['Kết thúc sự kiện', end]] as const) {
        await creator.getByLabel(label, { exact: true }).fill(pickerValue(timestamp));
      }
      await creator.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await creator.getByLabel(/Giá mỗi vé \(ETH\)/).fill('0.02');
      await creator.getByLabel('Tổng số vé', { exact: true }).fill('5');
      await creator.getByLabel(/Giới hạn vé mỗi ví/).fill('1');
      await creator.getByRole('button', { name: 'Xem lại', exact: true }).click();
      const writeStart = writes.length;
      await creator.getByRole('button', { name: 'Xác nhận trong ví', exact: true }).click();
      await creator.getByRole('heading', { name: 'Sự kiện đã được xác nhận!' }).waitFor();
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
    const screenshotDirectory = process.env.NFTICKET_V4_SCREENSHOTS;
    if (screenshotDirectory) {
      await mkdir(screenshotDirectory, { recursive: true });
      await buyerPage.evaluate(async () => { await document.fonts.ready; });
      await buyerPage.screenshot({ path: resolve(screenshotDirectory, 'v4-buyer-purchase-pending.png'), fullPage: true });
      await buyerPage.screenshot({ path: resolve(screenshotDirectory, 'v4-buyer-purchase-pending-viewport.png'), fullPage: false });
      earlyScreenshotManifest.push({ filename: 'v4-buyer-purchase-pending.png', viewportFilename: 'v4-buyer-purchase-pending-viewport.png', actor: 'Buyer #1', wallet: buyer.address, route: '/events/2', viewport: buyerPage.viewportSize(),
        contractVersion: 4, deploymentScope: { name: 'Hardhat Local', chainId: 31337, address: deployment.address, court: deployment.court, instanceId: deployment.instanceId, genesisHash: deployment.genesisHash },
        expectedState: 'Giao dịch mua đã gửi; NFT chưa mint trước receipt.', actualState: await buyerPage.locator('.tx-notice.pending').innerText() });
    }
    await provider.send('evm_mine', []);
    await provider.send('evm_setAutomine', [true]);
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
    const screenshotManifest: Array<Record<string, unknown>> = [...earlyScreenshotManifest];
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
      'v4-organizer-dashboard': 'Dashboard Organizer #3 đã tải.',
      'v4-organizer-create-event': 'Form tạo sự kiện nhiều bước đã mở.',
      'v4-organizer-event-management': 'Tài chính V4 và quản lý sự kiện đã tải.',
      'v4-organizer-settlement': 'Quyết toán và rút doanh thu đã xác nhận.',
      'v4-buyer-ticket-wallet': 'Ví vé Buyer đã tải.',
      'v4-buyer-purchase-success': 'Mua vé đã nhận receipt on-chain thành công.',
      'v4-buyer-qr': 'QR EIP-712 được ký và tạo; vùng mã đã được che trong ảnh.',
      'v4-buyer-transfer': 'Vé NFT đã được chuyển đến chủ sở hữu mới.',
      'v4-buyer-cancel-refund': 'Hoàn tiền sau hủy sự kiện đã xác nhận.',
      'v4-buyer-full-refund': 'Claim hoàn tiền 100% sau phân xử đã xác nhận.',
      'v4-buyer-dispute': 'Tranh chấp của Buyer đã được gửi.',
      'v4-buyer-partial-refund': 'Claim hoàn tiền một phần đã xác nhận.',
      'v4-staff-checkin': 'Staff đã xác nhận check-in thành công.',
      'v4-staff-checkin-pending': 'Check-in đã gửi; chưa được báo thành công trước receipt.',
      'v4-staff-duplicate-rejected': 'QR đã dùng bị từ chối khi xác minh lại.',
      'v4-staff-scanner': 'Scanner chờ vé mới; camera vật lý chưa được mở trong automation.',
      'v4-staff-scanner-mobile': 'Scanner Staff tại viewport 390×844; camera vật lý chưa được mở trong automation.',
      'v4-arbitrator-case-list': 'Arbitrator đã mở danh sách hồ sơ.',
      'v4-arbitrator-evidence-review': 'Arbitrator truy xuất bằng chứng riêng được phân quyền.',
      'v4-arbitrator-resolution-proposal': 'Tỷ lệ hoàn tiền và hash quyết định đã được nhập trước khi ký.',
      'v4-arbitrator-single-approval': 'Một signer duyệt; Safe chưa đạt quorum.',
      'v4-arbitrator-resolution': 'Hai signer đạt quorum và resolution đã thực thi.',
    };
    async function capture(page: Page, name: string, redact: string[] = [], viewportFocus?: string) {
      if (!screenshots) return;
      await mkdir(screenshots, { recursive: true });
      await page.evaluate(async () => {
        window.scrollTo(0, 0);
        await document.fonts.ready;
        await Promise.all(Array.from(document.images).map(image => image.decode().catch(() => undefined)));
      });
      await page.screenshot({ path: resolve(screenshots, name + '.png'), animations: 'disabled', fullPage: true,
        ...(redact.length ? { mask: redact.map(selector => page.locator(selector)), maskColor: '#25355F' } : {}) });
      if (viewportFocus) await page.locator(viewportFocus).scrollIntoViewIfNeeded();
      await page.screenshot({ path: resolve(screenshots, name + '-viewport.png'), animations: 'disabled', fullPage: false,
        ...(redact.length ? { mask: redact.map(selector => page.locator(selector)), maskColor: '#25355F' } : {}) });
      if (viewportFocus) await page.evaluate(() => window.scrollTo(0, 0));
      const visibleHeadings = (await page.locator('h1, h2, h3').allTextContents()).map(value => value.trim()).filter(Boolean);
      screenshotManifest.push({ filename: `${name}.png`, viewportFilename: `${name}-viewport.png`, actor: walletActors.get(page) ?? 'Visitor (no wallet)', wallet: walletAddresses.get(page) ?? null,
        route: new URL(page.url()).pathname, viewport: page.viewportSize(), contractVersion: deployment.version,
        deploymentScope: { name: 'Hardhat Local', chainId: 31337, address: deployment.address, court: deployment.court, instanceId: deployment.instanceId, genesisHash: deployment.genesisHash },
        viewportFocus: viewportFocus ?? null, expectedState: screenshotStates[name] ?? name, actualState: visibleHeadings });
    }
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
    await capture(visitorPage, 'v4-visitor-event-detail');
    await checkResponsive(visitorPage, 'Visitor event detail');
    await visitorPage.close();
    await capture(buyerPage, 'v4-buyer-purchase-success');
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
    await capture(organizerPage, 'v4-organizer-event-management', [], '[aria-label="Tài chính sự kiện theo Blockchain"]');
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
      assert.equal(await failure.count(), 0, `Wallet operation failed: ${await failure.innerText().catch(() => 'unknown error')}`);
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
    await adminPage.getByRole('heading', { name: 'Quản lý Organizer' }).waitFor();
    const roleField = adminPage.getByLabel('Địa chỉ ví nhà tổ chức');
    const role = await c.getFunction('ORGANIZER_ROLE')();
    await roleField.fill(candidate);
    await adminPage.getByRole('button', { name: 'Cấp quyền qua MetaMask' }).click();
    await adminPage.getByRole('heading', { name: 'Đã cấp quyền nhà tổ chức' }).waitFor();
    assert.equal(await c.getFunction('hasRole')(role, candidate), true);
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
    await adminPage.goto(web + '/admin/transactions');
    await adminPage.getByRole('heading', { name: 'Giao dịch hệ thống' }).waitFor();
    await adminPage.locator('.table-scroll tbody tr').first().waitFor();
    await waitForLoading(adminPage);
    await capture(adminPage, 'v4-admin-transactions');
    await checkResponsive(adminPage, 'Admin transaction table');
    await adminPage.goto(web + '/admin/organizers');
    await roleField.waitFor();
    await waitForLoading(adminPage);
    await capture(adminPage, 'v4-admin-organizer-management');
    await checkResponsive(adminPage, 'Admin Organizer access table');
    await capture(adminPage, 'v4-admin-grant');
    await roleField.fill(candidate);
    await adminPage.getByLabel('Tác vụ').selectOption('revoke');
    await adminPage.getByRole('button', { name: 'Thu hồi quyền', exact: true }).click();
    await adminPage.getByRole('button', { name: 'Xác nhận qua MetaMask' }).click();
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
    await transferable.getByRole('button', { name: 'Xác nhận chuyển' }).click();
    await buyerPage.getByText('Đã chuyển vé NFT #6 đến ví nhận.', { exact: true }).waitFor();
    assert.equal(await c.getFunction('ownerOf')(6), candidate);
    const recipientPage = await browser.newPage();
    await wallet(recipientPage, candidate, '/my-tickets');
    await authenticate(recipientPage);
    const received = recipientPage.locator('.owned-ticket').filter({ hasText: 'NFT #6' });
    await received.waitFor();
    await capture(recipientPage, 'v4-buyer-transfer');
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
    await capture(buyerPage, 'v4-buyer-cancel-refund');

    const proofTime = now + 3650;
    before = await state(2);
    writeStart = writes.length;
    const staffSigner = await provider.getSigner(2);
    await manage(2);
    await organizerPage.getByLabel('Địa chỉ ví nhân viên').fill(staffSigner.address);
    await organizerPage.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await verifyTx(organizerPage);
    await advance(proofTime);
    const staffPage = await browser.newPage();
    await Promise.all([buyerPage.clock.setFixedTime(new Date(proofTime * 1000)), staffPage.clock.setFixedTime(new Date(proofTime * 1000))]);
    await buyerPage.goto(web + '/my-tickets');
    await buyerCard(1).getByRole('button', { name: 'Mở vé và tạo QR' }).click();
    const dialog = buyerPage.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Tạo mã QR check-in' }).click();
    await dialog.getByRole('button', { name: 'Tải ảnh QR (PNG)' }).waitFor();
    await capture(buyerPage, 'v4-buyer-qr', ['.qr-area', '.qr-data']);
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
    await capture(staffPage, 'v4-staff-checkin', ['.manual-qr textarea']);
    await staffPage.getByLabel('Dữ liệu QR check-in').fill(raw);
    await staffPage.getByRole('button', { name: 'Kiểm tra vé' }).click();
    await staffPage.getByText('Vé đã sử dụng', { exact: false }).waitFor();
    assert.equal(await staffPage.getByRole('button', { name: 'Xác nhận check-in qua MetaMask' }).count(), 0);
    await capture(staffPage, 'v4-staff-duplicate-rejected', ['.manual-qr textarea']);
    await buyerPage.goto(web + '/my-tickets');
    assert.equal(await buyerCard(1).getByRole('button', { name: 'Chuyển nhượng vé NFT' }).count(), 0);
    await staffPage.getByLabel('Dữ liệu QR check-in').fill('');
    await capture(staffPage, 'v4-staff-scanner');
    await checkResponsive(staffPage, 'Staff #2 scanner');
    await staffPage.setViewportSize({ width: 390, height: 844 });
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
    await capture(organizerPage, 'v4-organizer-settlement', [], '[aria-label="Tài chính sự kiện theo Blockchain"]');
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
          await page.getByRole('heading', { name: /^Sự kiện #1 —/ }).waitFor();
          await page.getByLabel('Trạng thái hồ sơ').selectOption('pending');
          await page.getByRole('button', { name: 'Lọc hồ sơ' }).click();
          await page.getByText('4 sự kiện có hồ sơ').waitFor();
          await capture(page, 'v4-arbitrator-case-list');
          await checkResponsive(page, 'Arbitrator #6 case list');
          await page.goto(web + '/events/1');
        }
        await page.getByLabel('Mã NFT để xem bằng chứng').fill(String(token));
        await page.getByRole('button', { name: 'Xem bằng chứng' }).click();
        await page.getByText(evidence, { exact: true }).waitFor();
        if (eventId === 1) await page.getByRole('link', { name: 'Tải ảnh bằng chứng' }).waitFor();
      if (eventId === 1) await capture(page, 'v4-arbitrator-evidence-review', [], 'section[aria-label="Trọng tài Safe"]');
        await page.getByLabel(/Tỷ lệ hoàn/).fill(String(bps));
        await page.getByLabel('Hash quyết định của hội đồng').fill(decision);
      if (eventId === 1) await capture(page, 'v4-arbitrator-resolution-proposal', [], 'section[aria-label="Trọng tài Safe"]');
        await page.getByRole('button', { name: 'Duyệt trong Safe' }).click();
        await verifyTx(page);
        await page.getByText(new RegExp(`^${pages.length + 1}/2 lượt duyệt`)).waitFor();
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
          await page.getByRole('button', { name: 'Thực thi sau hai lượt duyệt' }).click();
          await page.locator('.tx-notice.error').waitFor();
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
      await pages[1]!.getByText(decision, { exact: true }).waitFor();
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
      if (bps > 0) await claim(token);
      if (eventId === 4) await capture(buyerPage, 'v4-buyer-full-refund');
      if (bps < 10000) await withdraw(eventId, price - amount);
      else {
        await manage(eventId);
        await organizerPage.getByRole('region', { name: 'Tài chính sự kiện theo Blockchain' }).waitFor();
        assert.equal(await organizerPage.getByRole('button', { name: 'Rút doanh thu về ví' }).count(), 0);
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
    if (screenshots) {
      await writeFile(resolve(screenshots, 'financial-receipts.json'), JSON.stringify(evidenceRows, null, 2) + '\n');
      await writeFile(resolve(screenshots, 'screenshot-manifest.json'), JSON.stringify(screenshotManifest, null, 2) + '\n');
    }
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
