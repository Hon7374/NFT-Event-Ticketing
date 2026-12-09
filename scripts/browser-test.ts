import { formats, imageProof, qrFixture } from './qr-browser.js';
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createTestRpc } from '../packages/contracts/test-rpc.js';
import { Contract, ContractFactory, FetchRequest, JsonRpcProvider, ZeroHash, type JsonRpcSigner } from 'ethers';
import { createServer, preview } from 'vite';
import mongoose from 'mongoose';
import type { Server } from 'node:http';
import { checkinTypes, proofDomain, proofMessage } from '@nfticket/shared';
import type { Deployment, CheckinProof } from '@nfticket/shared';

// Browser transport uses unlocked accounts on an isolated real EVM. No fake receipts,
// signatures, NFT state or API responses. MetaMask extension itself is a manual check.
const webPort = Number(process.env.NFTICKET_BROWSER_WEB_PORT ?? 5175);
const apiPort = Number(process.env.NFTICKET_BROWSER_API_PORT ?? 4005);
const browserOrigin = `http://localhost:${webPort}`;
process.env.WEB_ORIGIN = browserOrigin;
process.env.PUBLIC_API_URL = `http://localhost:${apiPort}`;
process.env.NODE_ENV = 'test';
const { createApp } = await import('../apps/api/src/app.js');
const { ChainService } = await import('../apps/api/src/services/chain.js');
const { initModels } = await import('../apps/api/src/models/index.js');
const out = resolve('.local/browser'); await mkdir(out, { recursive: true });
const mongo = await MongoMemoryServer.create({ binary: { version: '8.0.17', downloadDir: resolve('.cache/mongodb') } });
const rpc = await createTestRpc(); const rpcAddress = await rpc.listen();
const rpcUrl = `http://127.0.0.1:${rpcAddress.port}`;
const rpcRequest = new FetchRequest(rpcUrl);
rpcRequest.timeout = 15_000;
const provider = new JsonRpcProvider(rpcRequest, undefined, { cacheTimeout: -1 });
let browser: Browser | undefined, failurePage: Page | undefined, apiServer: Server | undefined, chain: InstanceType<typeof ChainService> | undefined, vite: { close(): Promise<void> } | undefined;
const results: string[] = [], consoleErrors: string[] = [], apiErrors: string[] = [];
function pass(message: string) { results.push(message); console.log(`PASS ${message}`); }
try {
  await mongoose.connect(mongo.getUri('nfticket_browser_test')); await initModels();
  const signers: JsonRpcSigner[] = await Promise.all([0, 1, 2, 3, 4, 5].map(n => provider.getSigner(n)));
  const artifact = JSON.parse(await readFile(resolve('packages/contracts/artifacts/contracts/EventTicketNFT.sol/EventTicketNFT.json'), 'utf8')) as { abi: ConstructorParameters<typeof ContractFactory>[0]; bytecode: string };
  const deployed = await new ContractFactory(artifact.abi, artifact.bytecode, signers[0]).deploy(await signers[0]!.getAddress()); await deployed.waitForDeployment();
  const receipt = (await deployed.deploymentTransaction()!.wait())!;
  const deployment: Deployment = { address: await deployed.getAddress(), chainId: 31337, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash, transactionHash: receipt.hash, genesisHash: (await provider.getBlock(0))!.hash!, admin: await signers[0]!.getAddress(), rpcUrl, name: 'Browser Test Hardhat', explorer: null };
  chain = new ChainService(deployment, rpcUrl);
  const c = new Contract(deployment.address, artifact.abi, provider);
  const startApi = () => new Promise<Server>((ok, fail) => {
    const server = createApp(chain!).app.listen(apiPort, '127.0.0.1', () => ok(server));
    server.once('error', fail);
  });
  apiServer = await startApi();
  const browserServerOptions = { host: '127.0.0.1', port: webPort, strictPort: true, proxy: { '/api': `http://127.0.0.1:${apiPort}` } };
  if (process.argv.includes('--built')) {
    const production = await preview({ root: resolve('apps/web'), configFile: resolve('apps/web/vite.config.ts'), preview: browserServerOptions });
    vite = { close: () => new Promise<void>(ok => production.httpServer.close(() => ok())) };
  } else {
    const development = await createServer({ root: resolve('apps/web'), configFile: resolve('apps/web/vite.config.ts'), server: browserServerOptions });
    await development.listen(); vite = development;
  }
  const executable = process.env.CHROME_PATH ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => existsSync(p));
  browser = await chromium.launch({ ...(executable ? { executablePath: executable } : {}), headless: true, downloadsPath: resolve(out, 'downloads') });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1040 } }); failurePage = page;
  page.setDefaultTimeout(20000);
  const evidence = process.argv.includes('--evidence');
  const evidenceDirectory = resolve(process.env.NFTICKET_EVIDENCE_DIR ?? `.local/browser-evidence/${Date.now()}`);
  if (evidence) await mkdir(evidenceDirectory, { recursive: true });
  const capture = async (name: string) => {
    if (!evidence) return;
    // Allow account/receipt effects to render, then wait for page data, not tx spinners.
    await page.waitForTimeout(150);
    await page.waitForFunction("Array.from(document.querySelectorAll('main .state')).every(e => !e.textContent.includes('Đang tải'))");
    await page.screenshot({ path: resolve(evidenceDirectory, name + '.png'), fullPage: true, animations: 'disabled', timeout: 15000, mask: [page.locator('.qr-area'), page.locator('textarea')] });
  };
  const statsLoaded = async () => { await page.waitForFunction("Array.from(document.querySelectorAll('.stat-card strong,.mini-stats b')).length > 0 && Array.from(document.querySelectorAll('.stat-card strong,.mini-stats b')).every(e => !e.textContent.includes('…') && !e.textContent.includes('Đang tải'))"); };
  page.on('pageerror', err => consoleErrors.push(err.message));
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.origin !== browserOrigin || !url.pathname.startsWith('/api/') || response.status() < 400) return;
    apiErrors.push(`${response.status()} ${response.request().method()} ${url.pathname}`);
    if (apiErrors.length > 10) apiErrors.shift();
  });
  let rejectTx = false;
  let selected = 0, reportedChainId = 31337, typedSigningRequests = 0;
  let holdTypedSignature = false, rejectTypedSignature = false, releaseTypedSignature: (() => void) | undefined;
  await page.exposeFunction('walletRpc', async ({ method, params = [] }: { method: string; params?: unknown[] }) => {
    if (method === 'eth_sendTransaction' && rejectTx) throw new Error('User rejected the request.');
    if (method === 'eth_accounts' || method === 'eth_requestAccounts') return selected < 0 ? [] : [await signers[selected]!.getAddress()];
    if (method === 'eth_chainId') return `0x${reportedChainId.toString(16)}`;
    if (method === 'wallet_switchEthereumChain' || method === 'wallet_addEthereumChain') return null;
    if (method === 'eth_signTypedData_v4') {
      typedSigningRequests++;
      if (holdTypedSignature) await new Promise<void>(done => { releaseTypedSignature = done; });
      if (rejectTypedSignature) throw new Error('User rejected the request.');
    }
    return provider.send(method, params);
  });
  await page.exposeFunction('selectWallet', async (index: number) => { selected = index; if (index < 0) return null; return await signers[selected]!.getAddress(); });
  await page.exposeFunction('selectChain', async (chainId: number) => { reportedChainId = chainId; });
  await page.addInitScript({ content: `(() => {
    const host = window;
    const listeners = new Map();
    Object.defineProperty(window, 'ethereum', { value: { request: p => host.walletRpc(p), on: (event, fn) => { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); }, removeListener: (event, fn) => listeners.get(event)?.delete(fn) } });
    host.testSwitchWallet = async index => { const address = await host.selectWallet(index); for (const fn of listeners.get('accountsChanged') ?? []) fn(address ? [address] : []); };
    host.testSwitchChain = async chainId => { await host.selectChain(chainId); for (const fn of listeners.get('chainChanged') ?? []) fn('0x' + chainId.toString(16)); };
  })();` });
  const switchAccount = async (index: number) => { await page.evaluate(async n => { await (window as unknown as { testSwitchWallet: (i: number) => Promise<void> }).testSwitchWallet(n); }, index); };
  const authenticate = async () => { await page.getByRole('button', { name: 'Xác thực ví', exact: true }).click(); };
  await page.goto(browserOrigin + '/'); await page.getByRole('heading', { name: 'Chưa có sự kiện mở bán', exact: true }).waitFor(); pass('Home loads with honest empty on-chain state');
  await page.evaluate(async () => { await (window as unknown as { testSwitchChain: (i: number) => Promise<void> }).testSwitchChain(1); });
  await page.goto(browserOrigin + '/admin'); await page.getByRole('heading', { name: 'Chuyển sang đúng mạng', exact: true }).waitFor();
  await page.evaluate(async () => { await (window as unknown as { testSwitchChain: (i: number) => Promise<void> }).testSwitchChain(31337); }); pass('Wrong network blocks protected workflows and displays switch action');
  const menu = page.getByRole('navigation', { name: 'Điều hướng chính' });
  const assertLinks = async (selector: string, labels: string[]) => {
    try {
      await page.waitForFunction(({ selector: query, expected }) => {
        const links = document.querySelectorAll(query);
        return Array.from(links, link => link.textContent?.trim()).join('|') === expected.join('|');
      }, { selector, expected: labels });
    } catch {
      const actual = (await page.locator(selector).allTextContents()).map(text => text.trim());
      assert.deepEqual(actual, labels, `Navigation mismatch at ${page.url()}`);
    }
  };
  const assertMenu = (labels: string[]) => assertLinks('.main-nav a', labels);
  const assertWorkspaceMenu = (labels: string[]) => assertLinks('.workspace-nav a', labels);
  await switchAccount(-1); await page.goto(browserOrigin + '/events');
  await assertMenu(['Trang chủ', 'Khám phá', 'Vé của tôi']);
  const adminAddress = await signers[5]!.getAddress();
  const grantRecipient = await signers[3]!.getAddress();
  await (await c.connect(signers[0]!).getFunction('grantRole')(ZeroHash, adminAddress)).wait();
  await switchAccount(5); await page.goto(browserOrigin + '/admin/organizers');
  await page.getByRole('button', { name: 'Xác thực ví', exact: true }).click();
  await assertWorkspaceMenu(['Tổng quan quản trị', 'Nhà tổ chức', 'Sự kiện', 'Giao dịch']);
  const grantInput = page.getByLabel('Địa chỉ ví nhà tổ chức', { exact: true });
  await grantInput.fill(grantRecipient);
  assert.equal(await page.getByRole('link', { name: 'Tạo sự kiện', exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Cấp quyền qua MetaMask' }).click();
  const grantResult = page.getByRole('region', { name: 'Thông tin thay đổi quyền vừa xác nhận' });
  await grantResult.getByText(grantRecipient, { exact: true }).waitFor();
  await grantResult.getByText(adminAddress, { exact: true }).waitFor();
  assert.match(await grantResult.textContent() ?? '', /ORGANIZER_ROLE.*0x[0-9a-f]{64}/s);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.setViewportSize({ width: 1440, height: 1040 });
  assert.equal(await c.getFunction('hasRole')(await c.getFunction('ORGANIZER_ROLE')(), grantRecipient), true);
  const nonceAfterGrant = await provider.getTransactionCount(adminAddress);
  await grantInput.fill(grantRecipient);
  await page.getByRole('button', { name: 'Cấp quyền qua MetaMask' }).click();
  await page.locator('.tx-notice.error').getByText(/đã có quyền Nhà tổ chức/).waitFor();
  assert.equal(await provider.getTransactionCount(adminAddress), nonceAfterGrant);
  await page.goto(browserOrigin + '/admin/events/create');
  await page.getByRole('heading', { name: 'Ví chưa có quyền tổ chức' }).waitFor();
  assert.equal(await page.getByLabel('Tên sự kiện', { exact: true }).count(), 0);
  await switchAccount(3); await page.goto(browserOrigin + '/events');
  await page.getByRole('button', { name: 'Xác thực quyền', exact: true }).click();
  await menu.getByRole('link', { name: 'Tổ chức', exact: true }).click();
  await assertWorkspaceMenu(['Tổng quan tổ chức', 'Sự kiện', 'Tạo sự kiện']);
  await page.getByRole('link', { name: 'Tạo sự kiện', exact: true }).first().waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Cấp quyền nhà tổ chức' }).count(), 0);
  await switchAccount(1); await page.goto(browserOrigin + '/admin');
  await page.getByRole('button', { name: 'Xác thực ví', exact: true }).click();
  await page.getByRole('heading', { name: 'Ví chưa có quyền quản trị sự kiện' }).waitFor();
  await assertWorkspaceMenu([]);
  await page.goto(browserOrigin + '/checkin');
  await page.getByRole('heading', { name: 'Chưa được phân công sự kiện' }).waitFor();
  assert.equal(await page.getByLabel('Sự kiện check-in').count(), 0);
  pass('Guest, Admin, newly granted Organizer and Buyer see only actions their wallet can perform');
  await switchAccount(0);
  await page.goto(browserOrigin + '/admin/events/create'); await page.getByRole('button', { name: 'Xác thực ví', exact: true }).waitFor(); await authenticate();
  await page.getByLabel('Tên sự kiện', { exact: true }).fill('EPU Browser E2E — Vé NFT');
  await page.getByLabel('Địa điểm', { exact: true }).fill('Hội trường Đại học Điện lực');
  await page.getByLabel('Mô tả sự kiện', { exact: true }).fill('Sự kiện kiểm thử tự động bằng trình duyệt, với giao dịch Ethereum và MongoDB thực tế.');
  await page.getByLabel(/Ảnh bìa \(URL hoặc ảnh có sẵn\)/).fill('/images/tech.svg');
  const eventInfoStep = page.locator('fieldset[data-wizard-step="1"]:not([hidden])');
  await eventInfoStep.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  const scheduleStep = page.locator('fieldset[data-wizard-step="2"]:not([hidden])');
  await scheduleStep.getByRole('heading', { name: 'Thời gian & địa điểm' }).waitFor();
  const localInput = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const now = Date.now();
  for (const [label, offset] of [['Bắt đầu sự kiện', 1800000], ['Kết thúc sự kiện', 10800000], ['Mở bán vé', -60000], ['Đóng bán vé', 1500000]] as const) {
    await scheduleStep.getByLabel(label, { exact: true }).fill(localInput(new Date(now + offset)));
  }
  await scheduleStep.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await page.locator('fieldset[data-wizard-step="3"]:not([hidden])').getByRole('button', { name: 'Xem lại', exact: true }).click();
  await capture('05-create-event');
  await page.getByRole('button', { name: 'Xác nhận trong ví', exact: true }).click();
  await page.getByText('Sự kiện đã được xác nhận!', { exact: true }).waitFor({ timeout: 30000 }); pass('Organizer creates event through UI and confirms real EventCreated receipt');
  await page.getByRole('link', { name: 'Xem sự kiện', exact: true }).click(); await page.getByRole('heading', { name: 'EPU Browser E2E — Vé NFT' }).waitFor();
  await capture('03-event-detail');
  await capture('04-wallet-connected-eip1193');
  await switchAccount(1);
  await capture('07-purchase');
  await provider.send('evm_setAutomine', [false]);
  await page.getByRole('button', { name: 'Mua vé NFT', exact: true }).click();
  await page.locator('.tx-notice.pending').waitFor();
  assert.equal(await c.getFunction('totalSupply')(), 0n);
  assert.equal(await page.getByRole('button', { name: 'Đang xử lý…', exact: true }).isDisabled(), true);
  await page.evaluate(() => { const button = document.querySelector<HTMLButtonElement>('.booking-card button.btn.primary'); for (let i=0;i<5;i++) button?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  assert.equal((await provider.getTransactionCount(await signers[1]!.getAddress(), 'pending')) - (await provider.getTransactionCount(await signers[1]!.getAddress(), 'latest')), 1);
  await capture('19-purchase-pending');
  await provider.send('evm_mine', []); await provider.send('evm_setAutomine', [true]);
  pass('Pending purchase disables repeated submissions and has exactly one real transaction');
  await page.getByText('Blockchain đã xác nhận giao dịch thành công.', { exact: true }).waitFor({ timeout: 30000 });
  assert.equal(await c.getFunction('ownerOf')(1), await signers[1]!.getAddress()); pass('Buyer purchases NFT through UI; ERC721 ownership verified on-chain');
  await capture('08-nft-mint-confirmed');
  await page.getByRole('link', { name: 'Xem vé của tôi', exact: true }).click();
  await page.locator('.owned-ticket').waitFor(); await capture('09-owned-nfts');
  const ownedCard = page.locator('.owned-ticket').first();
  const cardToken = await ownedCard.locator('.ticket-number').innerText();
  const openQr = page.getByRole('button', { name: 'Mở vé và tạo QR', exact: true });
  await openQr.focus();
  let releasePoll: (() => void) | undefined;
  let notifyPolling: (() => void) | undefined;
  const pollStarted = new Promise<void>(done => { notifyPolling = done; });
  const pollHeld = new Promise<void>(done => { releasePoll = done; });
  await page.route('**/api/tickets/owner/**', async route => { notifyPolling?.(); await pollHeld; await route.continue(); });
  await page.clock.install({ time: Date.now() });
  await page.clock.fastForward(15001);
  await pollStarted;
  assert.equal(await ownedCard.locator('.ticket-number').innerText(), cardToken);
  assert.equal(await page.getByText('Đang tải dữ liệu…', { exact: true }).count(), 0);
  assert.equal(await openQr.evaluate(element => element === document.activeElement), true);
  await page.screenshot({ path: resolve(out, 'tickets-polling-retains-content.png'), fullPage: true, animations: 'disabled', timeout: 15000 });
  const pollFinished = page.waitForResponse(response => response.url().includes('/api/tickets/owner/') && response.ok());
  releasePoll?.(); await pollFinished;
  await page.unroute('**/api/tickets/owner/**');
  await page.clock.setSystemTime(Date.now());
  pass('My Tickets retains rendered NFT and keyboard focus during a delayed 15-second poll');
  await switchAccount(0);
  await page.getByRole('button', { name: 'Xác thực ví', exact: true }).waitFor();
  assert.equal(await page.locator('.owned-ticket').count(), 0);
  await authenticate();
  await page.getByText('Tấm vé đầu tiên đang chờ bạn', { exact: true }).waitFor();
  assert.equal(await page.locator('.owned-ticket').count(), 0);
  await switchAccount(1); await authenticate(); await page.locator('.owned-ticket').waitFor();
  pass('Wallet changes clear the prior owner tickets and reload the correct collection');
  await openQr.click();
  holdTypedSignature = true; rejectTypedSignature = true;
  const beforeSigning = typedSigningRequests;
  await page.getByRole('dialog').getByRole('button', { name: 'Tạo mã QR check-in', exact: true }).evaluate(button => {
    for (let i = 0; i < 8; i++) button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  for (let i = 0; i < 100 && typedSigningRequests === beforeSigning; i++) await new Promise(done => setTimeout(done, 50));
  assert.equal(typedSigningRequests - beforeSigning, 1);
  assert.equal(await page.getByRole('dialog').getByRole('button', { name: 'Chờ ký trong MetaMask…', exact: true }).isDisabled(), true);
  await page.screenshot({ path: resolve(out, 'qr-single-signing-request.png'), fullPage: true, animations: 'disabled', timeout: 15000, mask: [page.locator('.qr-area'), page.locator('textarea')] });
  releaseTypedSignature?.();
  await page.getByRole('dialog').getByRole('alert').waitFor();
  holdTypedSignature = false; rejectTypedSignature = false;
  const retryQr = page.getByRole('dialog').getByRole('button', { name: 'Tạo mã QR check-in', exact: true });
  assert.equal(await retryQr.isEnabled(), true);
  await retryQr.click();
  await page.getByText(/Mã còn hiệu lực \d+ giây/).waitFor();
  assert.equal(typedSigningRequests - beforeSigning, 2);
  pass('Repeated QR clicks create one pending signing request and rejection releases the lock for retry');
  const backgroundFocused = await page.locator('.main-nav a').first().evaluate((element: HTMLElement) => { element.focus(); return element === document.activeElement; });
  assert.equal(backgroundFocused, false, 'Background controls must reject focus while QR modal is open');
  assert.equal(await page.getByRole('dialog').evaluate(element => element.matches(':modal')), true);
  pass('QR modal makes background controls inert even to programmatic focus');
  await page.getByRole('button', { name: 'Đóng QR', exact: true }).focus();
  await page.keyboard.press('Shift+Tab');
  // Native dialog permits focus in browser chrome (document.activeElement=body).
  // It must exclude both background controls and the textarea in closed details.
  assert.equal(await page.evaluate(() => document.activeElement === document.body || Boolean(document.querySelector('dialog:modal')?.contains(document.activeElement))), true);
  assert.notEqual(await page.evaluate(() => document.activeElement?.tagName), 'TEXTAREA');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Đóng QR');
  await page.getByText('Dữ liệu để nhập thủ công', { exact: true }).click();
  let raw = await page.getByLabel('Dữ liệu QR', { exact: true }).inputValue(); const proof = JSON.parse(raw) as CheckinProof;
  assert.equal(proof.tokenId, '1'); assert.ok(proof.signature.startsWith('0x')); await page.screenshot({ path: resolve(out, 'qr.png'), fullPage: true, animations: 'disabled', timeout: 15000 }); pass('Owner signs EIP712 and receives a QR with countdown');
  await capture('10-valid-signed-qr');
  await page.clock.fastForward(92000); await page.getByText('QR đã hết hạn', { exact: true }).waitFor();
  await page.clock.setSystemTime(Date.now());
  await page.getByRole('dialog').getByRole('button', { name: 'Tạo QR mới', exact: true }).click();
  await page.getByText(/Mã còn hiệu lực \d+ giây/).waitFor();
  raw = await page.getByLabel('Dữ liệu QR', { exact: true }).inputValue();
  await page.evaluate(`(() => {
    const original = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function () {
      HTMLCanvasElement.prototype.toDataURL = original;
      throw new Error('fixture export error');
    };
  })()`);
  await page.getByRole('button', { name: 'Tải ảnh QR (PNG)' }).click();
  await page.getByRole('dialog').getByRole('alert').filter({hasText:'Không thể tải ảnh QR'}).waitFor();
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Tải ảnh QR (PNG)' }).click();
  const download = await downloadEvent;
  assert.equal(download.suggestedFilename(),'NFTicket-ve-1.png');
  assert.equal(await page.getByRole('dialog').getByRole('alert').count(),0);
  pass('Canvas export failure is recoverable and the new PNG uses the signed token ID');
  const qrPath = await download.path();
  assert.ok(qrPath);
  pass('Signed QR countdown expires and owner can sign a fresh QR');
  await page.keyboard.press('Escape'); assert.equal(await page.getByRole('dialog').count(), 0);
  pass('QR modal excludes background/hidden controls from keyboard focus and closes with Escape');
  assert.equal(await openQr.evaluate(element => element === document.activeElement), true);
  await openQr.click();
  await page.getByRole('dialog').waitFor();
  await page.mouse.click(4, 4);
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  pass('QR dialog restores invoker focus and supports backdrop dismissal');
  await (await c.connect(signers[0]!).getFunction('setCheckinStaff')(1, await signers[2]!.getAddress(), true)).wait();
  const schedule=await c.getFunction('getEventDetails')(1);
  await (await c.connect(signers[0]!).getFunction('createEvent')(schedule.price,10,schedule.saleStart,schedule.saleEnd,schedule.eventStart,schedule.eventEnd,'https://example.invalid/qr-fixture')).wait();
  await (await c.connect(signers[0]!).getFunction('setCheckinStaff')(2,await signers[2]!.getAddress(),true)).wait();
  const futureStart = Math.floor(Date.now() / 1000) + 7200;
  await (await c.connect(signers[3]!).getFunction('createEvent')(schedule.price, 10, futureStart - 3600, futureStart - 60, futureStart, futureStart + 3600, 'https://example.invalid/unassigned')).wait();
  await (await c.connect(signers[0]!).getFunction('createEvent')(schedule.price, 10, futureStart - 3600, futureStart - 60, futureStart, futureStart + 3600, 'https://example.invalid/future')).wait();
  await (await c.connect(signers[0]!).getFunction('setCheckinStaff')(4, await signers[2]!.getAddress(), true)).wait();
  await page.goto(browserOrigin + '/events/3');
  await page.locator('.booking-card').getByText(/Sắp mở bán/).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Mua vé NFT', exact: true }).count(), 0);
  await switchAccount(2); await page.goto(browserOrigin + '/checkin');
  await page.getByRole('button', { name: 'Xác thực ví', exact: true }).waitFor(); await authenticate();
  await assertWorkspaceMenu(['Check-in']);
  const checkinOptions = page.getByLabel('Sự kiện check-in');
  assert.equal(await checkinOptions.locator('option[value="3"]').count(), 0);
  await checkinOptions.selectOption('4');
  await page.getByText(/Check-in mở lúc/).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Bật camera quét QR' }).count(), 0);
  pass('Staff sees assigned events only, and time-gated purchase and check-in actions stay hidden');
  await page.route('**/api/checkin/history?*', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'TEST_OUTAGE', message: 'Lịch sử tạm mất kết nối (kiểm thử lỗi 503).' } }) }));
  await page.getByLabel('Sự kiện check-in').selectOption('1');
  await page.getByText('Lịch sử tạm mất kết nối (kiểm thử lỗi 503).', { exact: true }).waitFor();
  await page.unroute('**/api/checkin/history?*');
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await page.getByText('Chưa có lượt kiểm tra nào.', { exact: true }).waitFor();
  pass('Check-in history errors are distinct from empty data and recover with retry');
  await page.getByText('Quét từ ảnh hoặc nhập QR thủ công', { exact: true }).click();
  const upload = page.getByLabel('Chọn ảnh QR từ máy');
  await upload.setInputFiles({ name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('invalid image') });
  await page.getByText(/Không đọc được mã QR/).waitFor();
  await upload.setInputFiles({ name: 'ticket.png', mimeType: 'image/png', buffer: await readFile(qrPath) });
  await page.waitForFunction(expected => document.querySelector('textarea')?.value === expected, raw);
  pass('Downloaded ticket PNG decodes to the signed proof after retrying an invalid image');
  await capture('11-checkin-scanner-manual');
  await page.getByLabel('Dữ liệu QR check-in').fill('{broken');
  await page.getByRole('button', { name: 'Kiểm tra vé', exact: true }).click();
  await page.getByText('Dữ liệu QR không phải JSON hợp lệ.', { exact: true }).waitFor();
  await page.getByLabel('Dữ liệu QR check-in').fill('{}');
  await page.getByRole('button', { name: 'Kiểm tra vé', exact: true }).click();
  await page.getByText('Dữ liệu QR không đúng cấu trúc.', { exact: false }).waitFor();
  assert.equal(await c.getFunction('isTicketUsed')(1), false);
  pass('Malformed JSON and incomplete QR schema produce clear errors without using a ticket');
  const png = await readFile(qrPath);
  const originalFile = {name:'ticket.png',mimeType:'image/png',buffer:png};
  await formats(page,png,raw);
  pass('QR-E2E-02/03/09/10: JPEG and WebP verify; blank, wrong type, oversized and damaged images recover');
  async function verifyNegativeImage(value: CheckinProof, expected: string, name: string) {
    const bytes=await imageProof(page,JSON.stringify(value)); await qrFixture(name+'.png',bytes);
    await upload.setInputFiles({name:name+'.png',mimeType:'image/png',buffer:bytes});
    await page.waitForFunction(v=>document.querySelector('textarea')?.value===v,JSON.stringify(value));
    await page.getByRole('button',{name:'Kiểm tra vé',exact:true}).click();
    await page.getByRole('alert').filter({hasText:expected}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Xác nhận check-in qua MetaMask',exact:true}).count(),0);
  }
  // Deliberately delay only image decoding. The UI must keep the new text when the old task finishes.
  await page.evaluate(`(() => {
    const original = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function() {
      File.prototype.arrayBuffer = original;
      const eventualBytes = original.call(this);
      return new Promise(resolve => { window.resumeOldDecode = () => eventualBytes.then(resolve); });
    };
  })()`);
  await upload.setInputFiles(originalFile);
  await page.waitForFunction(()=> 'resumeOldDecode' in window);
  await page.getByLabel('Dữ liệu QR check-in').fill('new manual input');
  await page.evaluate(()=> (window as unknown as {resumeOldDecode():Promise<void>}).resumeOldDecode());
  assert.equal(await page.getByLabel('Dữ liệu QR check-in').inputValue(),'new manual input');
  assert.equal(await page.getByRole('button',{name:'Xác nhận check-in qua MetaMask',exact:true}).count(),0);
  pass('Late image decode cannot overwrite a newer manual input or restore its verification');
  const base: CheckinProof=JSON.parse(raw);
  const shortProof={...base,deadline:Math.max((await provider.getBlock('latest'))!.timestamp,Math.floor(Date.now()/1000))+2};
  shortProof.signature=await signers[1]!.signTypedData(proofDomain(31337,deployment.address),checkinTypes,proofMessage(shortProof));
  await provider.send('evm_setNextBlockTimestamp',[shortProof.deadline+1]); await provider.send('evm_mine',[]);
  await verifyNegativeImage(shortProof,'hết hạn','expired');
  const otherSignature=await signers[0]!.signTypedData(proofDomain(31337,deployment.address),checkinTypes,proofMessage(base));
  await verifyNegativeImage({...base,signature:otherSignature},'Chữ ký','wrong-signer');
  await page.getByLabel('Sự kiện check-in').selectOption('2');
  await upload.setInputFiles(originalFile);await page.waitForFunction(v=>document.querySelector('textarea')?.value===v,raw);
  await page.getByRole('button',{name:'Kiểm tra vé',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'sự kiện đang chọn'}).waitFor();
  await page.getByLabel('Sự kiện check-in').selectOption('1');
  pass('QR-E2E-06: unmodified image refused at a different actual event');
  await verifyNegativeImage({...base,nonce:'19'},'thu hồi','wrong-nonce');
  await verifyNegativeImage({...base,chainId:1},'mạng','wrong-chain');
  assert.equal(await c.getFunction('isTicketUsed')(1),false);
  pass('QR-E2E-04/05: expired and wrong-signer images rejected; event, nonce and chain bindings enforced');
  await page.getByRole('button', { name: 'Bật camera quét QR', exact: true }).click();
  await page.getByText('Không mở được camera:', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Tắt camera', exact: true }).click();
  pass('Camera access failure leaves the manual QR workflow available');
  // Resolve a pending permission request only after switching to the PNG input.
  await page.evaluate(`(() => {
    const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:()=>new Promise(ok=>{
      const canvas=document.createElement('canvas'); const stream=canvas.captureStream();
      window.testLateCamera=()=>ok(stream); window.testTrack=stream.getTracks()[0];
      Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:original});
    })});
  })()`);
  await page.getByRole('button',{name:'Bật camera quét QR'}).click();
  await page.waitForFunction(()=> 'testLateCamera' in window);
  await upload.setInputFiles(originalFile);
  await page.waitForFunction(v=>document.querySelector('textarea')?.value===v,raw);
  await page.evaluate(()=> (window as unknown as {testLateCamera():void}).testLateCamera());
  await page.waitForFunction(()=> (window as unknown as {testTrack:MediaStreamTrack}).testTrack.readyState==='ended');
  pass('QR-E2E-11: a late synthetic media permission result releases its track after switching to image');
  await page.getByRole('button', { name: 'Kiểm tra vé', exact: true }).click();
  await page.getByRole('heading', { name: 'Vé hợp lệ', exact: true }).waitFor();
  const peer=await browser.newPage(); peer.setDefaultTimeout(20000);
  let sendRequested!: () => void, forwardPeer!: () => void;
  const peerRequested = new Promise<void>(done => { sendRequested = done; });
  const relayPeer = new Promise<void>(done => { forwardPeer = done; });
  await peer.exposeFunction('walletRpc',async ({method,params=[]}:{method:string;params?: unknown[]})=>{
    if(method==='eth_accounts'||method==='eth_requestAccounts')return [await signers[0]!.getAddress()];
    if(method==='eth_sendTransaction'){
      sendRequested(); await relayPeer;
      const input:Record<string,unknown>={...(params[0] as Record<string,unknown>),gas:'0x493e0',maxPriorityFeePerGas:'0x0',maxFeePerGas:'0x77359400'};
      delete input.gasPrice;
      return provider.send(method,[input]);
    }
    return provider.send(method,params);
  });
  await peer.addInitScript({content:"window.ethereum={request:p=>window.walletRpc(p),on(){},removeListener(){}};"});
  await peer.goto(browserOrigin + '/checkin');
  await peer.getByRole('button',{name:'Xác thực ví',exact:true}).click();
  await peer.getByLabel('Sự kiện check-in').selectOption('1');
  await peer.getByText('Quét từ ảnh hoặc nhập QR thủ công', { exact: true }).click();
  await peer.getByLabel('Chọn ảnh QR từ máy').setInputFiles(originalFile);
  await peer.getByRole('button',{name:'Kiểm tra vé',exact:true}).click();
  await peer.getByRole('heading',{name:'Vé hợp lệ',exact:true}).waitFor();
  await provider.send('evm_setAutomine', [false]);
  failurePage=peer;
  await peer.getByRole('button',{name:'Xác nhận check-in qua MetaMask',exact:true}).click();
  await Promise.race([peerRequested,peer.locator('.tx-notice.error').waitFor().then(async () => { throw new Error(await peer.locator('.tx-notice.error').innerText()); })]);
  await page.getByRole('button', { name: 'Xác nhận check-in qua MetaMask', exact: true }).click();
  await page.locator('.tx-notice.pending').waitFor();
  assert.equal(await c.getFunction('isTicketUsed')(1), false);
  assert.equal(await page.getByLabel('Dữ liệu QR check-in').isDisabled(), true);
  assert.equal(await page.getByLabel('Sự kiện check-in').isDisabled(), true);
  assert.equal(await page.getByRole('heading', { name: 'Check-in thành công', exact: true }).count(), 0);
  await capture('20-checkin-pending');
  // A second authorized signer submits the same admission while the UI
  // transaction is still pending. Lower priority makes the UI winner repeatable.
  const competingProof: CheckinProof = JSON.parse(raw);
  forwardPeer();
  const pendingPeer=peer.locator('.tx-notice.pending code');await pendingPeer.waitFor();
  const peerHash=(await pendingPeer.getAttribute('title'))!;
  await provider.send('evm_mine', []); await provider.send('evm_setAutomine', [true]);
  pass('Pending check-in locks event/input and never reports success before a real receipt');
  await page.getByRole('heading', { name: 'Check-in thành công', exact: true }).waitFor({ timeout: 30000 });
  assert.equal((await provider.getTransactionReceipt(peerHash))?.status, 0);
  assert.equal(await c.getFunction('ticketNonces')(1), 1n);
  await peer.locator('.tx-notice.error').waitFor();
  assert.equal(await peer.getByRole('heading',{name:'Check-in thành công',exact:true}).count(),0);
  failurePage=page; await peer.close();
  pass('QR-E2E-08: both independent staff browser contexts verified and submitted the same image');
  pass('Two pending admissions yield one confirmed UI check-in and one reverted receipt');
  assert.equal(await c.getFunction('isTicketUsed')(1), true); pass('Authorized staff verifies QR and commits a real on-chain check-in');
  await capture('12-checkin-confirmed');
  const logs=await c.queryFilter(c.filters.TicketCheckedIn!(),0,'latest');
  const hit=logs.find(l=>'args' in l && l.args.tokenId===1n);
  assert.ok(hit); const confirmedReceipt=await provider.getTransactionReceipt(hit.transactionHash);
  assert.equal(confirmedReceipt?.status,1); assert.equal(confirmedReceipt?.from.toLowerCase(),(await signers[2]!.getAddress()).toLowerCase());
  const entry=page.locator('tbody tr').filter({has:page.getByRole('cell',{name:'#1',exact:true})}).filter({hasText:'Đã check-in'});
  await entry.first().waitFor();assert.equal(await entry.count(),1);
  await qrFixture('receipt.json',JSON.stringify({receipt:confirmedReceipt!.toJSON(),tokenId:'1',nonceBefore:base.nonce,nonceAfter:String(await c.getFunction('ticketNonces')(1)),used:true,confirmedHistoryRows:1},null,2));
  await upload.setInputFiles(originalFile); await page.waitForFunction(v=>document.querySelector('textarea')?.value===v,raw);
  pass('QR-E2E-01: downloaded PNG to real staff receipt, used, nonce and unique history; same image reimported');

  await page.getByRole('button', { name: 'Kiểm tra vé', exact: true }).click(); await page.getByText('Vé đã được sử dụng.', { exact: true }).waitFor(); pass('UI rejects QR reuse after successful check-in');
  await page.screenshot({ path: resolve(out, 'checkin.png'), fullPage: true, animations: 'disabled', timeout: 15000 }); await capture('13-duplicate-checkin-rejected');
  // Exercise the opposite mining order on a fresh ticket and keep the same scanner open.
  const eventPrice = (await c.getFunction('getEventDetails')(1)).price;
  await (await c.connect(signers[1]!).getFunction('buyTicket')(1, 2, { value: eventPrice * 2n })).wait();
  async function admission(tokenId: string) {
    const unsigned = { ...competingProof, tokenId, nonce: '0', deadline: Math.max(Math.floor(Date.now()/1000),(await provider.getBlock('latest'))!.timestamp) + 90 };
    return { ...unsigned, signature: await signers[1]!.signTypedData(proofDomain(31337, deployment.address), checkinTypes, proofMessage(unsigned)) };
  }
  const loser = await admission('2');
  const raceImage=await imageProof(page,JSON.stringify(loser));
  await upload.setInputFiles({name:'race.png',mimeType:'image/png',buffer:raceImage});
  await page.waitForFunction(v=>document.querySelector('textarea')?.value===v,JSON.stringify(loser));
  await page.getByRole('button', { name: 'Kiểm tra vé', exact: true }).click();
  await page.getByRole('heading', { name: 'Vé hợp lệ', exact: true }).waitFor();
  await provider.send('evm_setAutomine', [false]);
  let winnerHash: string, loserHash: string;
  try {
    await page.getByRole('button', { name: 'Xác nhận check-in qua MetaMask', exact: true }).click();
    const notice = page.locator('.tx-notice.pending code');
    await notice.waitFor();
    loserHash = (await notice.getAttribute('title'))!;
    const pending = await provider.getTransaction(loserHash);
    const priority = (pending!.maxPriorityFeePerGas ?? pending!.gasPrice) + 10000000000n;
    const winner = await c.connect(signers[0]!).getFunction('checkInWithProof')(2, 1, 0, loser.deadline, loser.signature,
      { gasLimit: 300000, maxPriorityFeePerGas: priority, maxFeePerGas: priority + 10000000000n });
    winnerHash = winner.hash;
    await provider.send('evm_mine', []);
  } finally { await provider.send('evm_setAutomine', [true]); }
  await page.locator('.tx-notice.error').waitFor({ timeout: 30000 });
  assert.equal((await provider.getTransactionReceipt(loserHash))?.status, 0);
  assert.equal((await provider.getTransactionReceipt(winnerHash))?.status, 1);
  assert.equal(await c.getFunction('ticketNonces')(2), 1n);
  assert.equal(await c.getFunction('isTicketUsed')(2), true);
  assert.equal(await page.getByRole('heading', { name: 'Check-in thành công', exact: true }).count(), 0);
  const confirmed = page.locator('tbody tr').filter({ has: page.getByRole('cell', { name: '#2', exact: true }) }).filter({ hasText: 'Đã check-in' });
  await confirmed.first().waitFor();
  assert.equal(await confirmed.count(), 1);
  await page.getByLabel('Dữ liệu QR check-in').fill(JSON.stringify(await admission('3')));
  await page.getByRole('button', { name: 'Kiểm tra vé', exact: true }).click();
  await page.getByRole('heading', { name: 'Vé hợp lệ', exact: true }).waitFor();
  pass('Losing UI receives status zero, displays an error, sees one confirmed entry and verifies another ticket without reload');
  console.log(JSON.stringify({ loserHash, winnerHash, tokenId: '2', receiptStatuses: [0, 1] }));
  const verifyButton = page.getByRole('button',{name:'Kiểm tra vé',exact:true});
  const submit = page.getByRole('button',{name:'Xác nhận check-in qua MetaMask',exact:true});
  const input = page.getByLabel('Dữ liệu QR check-in');
  async function ready(token: string) {
    const qr = await admission(token);
    const manualEntry = page.locator('details.manual-entry:not([open]) > summary');
    if (await manualEntry.count()) await manualEntry.click();
    await input.fill(JSON.stringify(qr));
    await verifyButton.click();
    await submit.waitFor({timeout:15000});
  }
  const staffAddress=await signers[2]!.getAddress();
  const staffContract=c.connect(signers[0]!).getFunction('setCheckinStaff');
  await (await staffContract(1,staffAddress,false)).wait();
  const eventAccessRemoved = page.getByRole('heading', { name: 'Chọn sự kiện để bắt đầu', exact: true });
  if (await submit.isVisible()) {
    try {
      await submit.click({ timeout: 3000 });
    } catch (error) {
      if (!(await eventAccessRemoved.isVisible())) throw error;
    }
  }
  await page.locator('.tx-notice.error').or(eventAccessRemoved).first().waitFor();
  assert.equal(await c.getFunction('isCheckinStaff')(1, staffAddress), false);
  assert.equal(await c.getFunction('isTicketUsed')(3),false);
  assert.equal(await page.getByRole('heading',{name:'Check-in thành công',exact:true}).count(),0);
  await (await staffContract(1,staffAddress,true)).wait();
  await page.reload();
  await page.getByLabel('Sự kiện check-in').selectOption('1');
  await ready('3');
  pass('Revoking staff permission after verification prevents check-in; reauthorization allows a fresh verify');
  rejectTx = true;
  await submit.click();
  await page.locator('.tx-notice.error').waitFor();
  rejectTx = false;
  assert.equal(await c.getFunction('isTicketUsed')(3),false);
  pass('Explicit wallet rejection keeps the admission unused');
  async function queue(token:string) {
    await ready(token);
    await provider.send('evm_setAutomine',[false]);
    await submit.click();
    const notice=page.locator('.tx-notice.pending code');
    await notice.waitFor();
    const tx=await provider.getTransaction((await notice.getAttribute('title'))!);
    assert.ok(tx);return tx;
  }
  for (const cancel of [true,false]) {
    const original=await queue('3');
    const fee=(original.maxFeePerGas ?? original.gasPrice)*3n + 10000000000n;
    const replacement=await signers[2]!.sendTransaction({nonce:original.nonce,to:cancel?original.from:original.to,
      data:cancel?'0x':original.data,value:0,gasLimit:cancel?21000n:original.gasLimit,maxPriorityFeePerGas:fee,maxFeePerGas:fee+2000000000n});
    await provider.send('evm_mine',[]);await provider.send('evm_setAutomine',[true]);
    assert.equal((await provider.getTransactionReceipt(replacement.hash))?.status,1);
    await page.locator(cancel?'.tx-notice.error':'.tx-notice.success').waitFor({timeout:60000});
    assert.equal(await c.getFunction('isTicketUsed')(3),!cancel);
    assert.equal(await c.getFunction('ticketNonces')(3),cancel?0n:1n);
    pass(cancel?'Cancellation replaces pending admission and UI shows failure':'Repriced admission follows replacement receipt and shows one success');
  }
  await (await c.connect(signers[1]!).getFunction('buyTicket')(1,3,{value:eventPrice*3n})).wait();
  const oldOwnerProof = await admission('6');
  const beforeTransfer = await imageProof(page,JSON.stringify(oldOwnerProof));
  await (await c.connect(signers[1]!).getFunction('transferFrom')(await signers[1]!.getAddress(),await signers[2]!.getAddress(),6)).wait();
  await qrFixture('before-transfer.png',beforeTransfer);
  await upload.setInputFiles({name:'before-transfer.png',mimeType:'image/png',buffer:beforeTransfer});
  await page.waitForFunction(v=>document.querySelector('textarea')?.value===v,JSON.stringify(oldOwnerProof));
  await verifyButton.click(); await page.getByRole('alert').filter({hasText:'chuyển chủ'}).waitFor();
  assert.equal(await c.getFunction('isTicketUsed')(6),false);
  pass('QR-E2E-07: original owner image rejected after actual NFT transfer');
  for (const action of ['chain','disconnect']) {
    const token=action==='chain'?'4':'5';
    const tx=await queue(token);
    if(action==='chain') {
      await page.evaluate(() => (window as unknown as {testSwitchChain(n:number):Promise<void>}).testSwitchChain(1));
      await page.getByRole('heading',{name:'Chuyển sang đúng mạng',exact:true}).waitFor();
    } else {
      await switchAccount(-1);
      await page.getByRole('button',{name:'Kết nối ví',exact:true}).first().waitFor();
    }
    await provider.send('evm_mine',[]);await provider.send('evm_setAutomine',[true]);
    assert.equal((await provider.getTransactionReceipt(tx.hash))?.status,1);
    assert.equal(await c.getFunction('isTicketUsed')(token),true);
    assert.equal(await page.getByRole('heading',{name:'Check-in thành công',exact:true}).count(),0);
    pass('Pending receipt stays on chain without a stale success in new wallet context: '+action);
    if(action==='chain'){
      await page.evaluate(() => (window as unknown as {testSwitchChain(n:number):Promise<void>}).testSwitchChain(31337));
      await page.getByRole('button',{name:'Xác thực ví',exact:true}).waitFor();await authenticate();
      await page.getByLabel('Sự kiện check-in').selectOption('1');
    }
  }
  await switchAccount(0); await page.goto(browserOrigin + '/admin'); await page.getByRole('button', { name: 'Xác thực ví', exact: true }).waitFor(); await authenticate();
  await statsLoaded(); await capture('06-admin-dashboard-loaded'); await capture('14-transaction-history'); await capture('15-revenue-statistics');
  await page.route('**/api/statistics/overview', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'TEST_OUTAGE', message: 'Thống kê tạm mất kết nối (kiểm thử lỗi 503).' } }) }));
  await page.reload(); await page.getByText('Thống kê tạm mất kết nối (kiểm thử lỗi 503).', { exact: true }).first().waitFor();
  assert.equal(await page.locator('.panel').getByText('Đang tải dữ liệu…', { exact: true }).count(), 0);
  await page.unroute('**/api/statistics/overview'); await page.getByRole('button', { name: 'Thử lại', exact: true }).first().click();
  await statsLoaded(); pass('Dashboard statistics failures show retry and recover instead of endless loading');
  await page.goto(browserOrigin + '/admin/events');
  await page.route('**/api/statistics/events/1', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'TEST_OUTAGE', message: 'Thống kê sự kiện tạm mất kết nối (kiểm thử lỗi 503).' } }) }));
  await page.locator('.admin-event-row').filter({hasText:'EPU Browser E2E'}).getByRole('button', { name: 'Quản lý', exact: true }).click();
  await page.getByText('Thống kê sự kiện tạm mất kết nối (kiểm thử lỗi 503).', { exact: true }).first().waitFor();
  assert.equal(await page.locator('.management-panel').getByText('Đang tải dữ liệu…', { exact: true }).count(), 0);
  await page.unroute('**/api/statistics/events/1');
  await page.locator('.management-panel').getByRole('button', { name: 'Thử lại', exact: true }).first().click();
  await statsLoaded(); pass('Event management statistics recover from errors without permanent ellipses');
  await statsLoaded();
  await page.getByRole('button', { name: 'Rút doanh thu về ví', exact: true }).click(); await page.getByText('Blockchain đã xác nhận giao dịch thành công.', { exact: true }).waitFor({ timeout: 30000 });
  assert.equal((await c.getFunction('getEventDetails')(1)).withdrawable, 0n); pass('Dashboard displays confirmed data and withdraws real event revenue');
  await statsLoaded(); await page.screenshot({ path: resolve(out, 'admin.png'), fullPage: true, animations: 'disabled', timeout: 15000 });
  await page.goto(browserOrigin + '/'); await page.locator('.event-card').first().waitFor(); await page.screenshot({ path: resolve(out, 'home-desktop.png'), fullPage: true, animations: 'disabled', timeout: 15000 });
  await capture('01-home'); await page.goto(browserOrigin + '/events'); await page.locator('.event-card').first().waitFor(); await capture('02-event-list');
  const searchRequests: string[] = [];
  const countSearch = (request: import('playwright').Request) => {
    const url = new URL(request.url());
    if (url.pathname === '/api/events' && !url.searchParams.has('staff')) searchRequests.push(request.url());
  };
  page.on('request', countSearch);
  const searched = page.waitForResponse(response => new URL(response.url()).searchParams.get('search') === 'EPU Browser' && response.ok());
  await page.getByRole('searchbox', { name: 'Tìm kiếm sự kiện' }).pressSequentially('EPU Browser', { delay: 40 });
  await searched; await page.locator('.event-card').first().waitFor();
  assert.equal(searchRequests.length, 1);
  page.off('request', countSearch);
  await page.getByRole('button', { name: 'Công nghệ', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Công nghệ', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.locator('.event-card').first().waitFor();
  pass('Search batches rapid input into one real API request and preserves category filtering');
  await page.goto(browserOrigin + '/events');
  await page.keyboard.press('Tab');
  await page.getByRole('link', { name: 'Đến nội dung chính' }).press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'main-content');
  assert.match(await page.title(), /Khám phá sự kiện/);
  pass('Keyboard skip link bypasses repeated navigation and route title identifies the page');
  const precedingQuota = await page.request.get(browserOrigin + '/api/config');
  assert.ok(precedingQuota.ok() || precedingQuota.status() === 429, `API availability before viewport checks: HTTP ${precedingQuota.status()}`);
  console.log(`Viewport checks start after HTTP ${precedingQuota.status()} with rate limit ${precedingQuota.headers().ratelimit ?? 'unavailable'}.`);
  // Give the viewport checks their own request budget while retaining the wallet session and chain fixtures.
  await new Promise<void>((ok, fail) => apiServer!.close(error => error ? fail(error) : ok()));
  apiServer = await startApi();
  for (const width of [390, 768]) for (const path of ['/', '/events', '/events/1', '/my-tickets', '/admin', '/admin/events/create', '/checkin']) {
    await page.setViewportSize({ width, height: 900 }); await page.goto(browserOrigin + path);
    if (path === '/' || path === '/events') await page.locator('.event-card').first().waitFor();
    else if (path === '/events/1') await page.getByRole('button', { name: 'Mua vé NFT', exact: true }).waitFor();
    else if (path === '/my-tickets') await page.getByText('Tấm vé đầu tiên đang chờ bạn', { exact: true }).waitFor();
    else if (path === '/admin') await page.locator('.admin-event').first().waitFor();
    else if (path === '/admin/events/create') await page.getByLabel('Tên sự kiện', { exact: true }).waitFor();
    else await page.getByLabel('Sự kiện check-in').waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); assert.equal(overflow, false, `Horizontal overflow at ${path}`);
  }
  await page.goto(browserOrigin + '/'); await page.locator('.event-card').first().waitFor(); await page.screenshot({ path: resolve(out, 'home-mobile.png'), fullPage: true, animations: 'disabled', timeout: 15000 }); pass('All required routes fit mobile 390px and tablet 768px viewports');
  const missingWalletPage = await browser.newPage(); missingWalletPage.on('pageerror', err => consoleErrors.push(err.message));
  await missingWalletPage.goto(browserOrigin + '/'); await missingWalletPage.getByRole('button', { name: 'Kết nối ví', exact: true }).click();
  await missingWalletPage.getByText('Chưa cài MetaMask. Truy cập metamask.io để cài ví.', { exact: true }).waitFor(); await missingWalletPage.close(); pass('A browser without MetaMask receives an actionable connection error');
  assert.deepEqual(consoleErrors, []); pass('No uncaught browser JavaScript errors');
  const performanceLabel = process.argv.find(arg => arg.startsWith('--performance='))?.split('=')[1];
  if (performanceLabel) {
    if (!process.argv.includes('--built') || !['before', 'after'].includes(performanceLabel)) throw new Error('Measure with --built --performance=before|after');
    const { measureWeb } = await import('./measure-web.js');
    await measureWeb(browser, performanceLabel);
  }
  await writeFile(resolve(out, process.argv.includes('--built') ? 'results-build.json' : 'results.json'), JSON.stringify({ checkedAt: new Date().toISOString(), engine: 'Chromium', mode: process.argv.includes('--built') ? 'production-build' : 'development', results, consoleErrors, limitation: 'Injected EIP1193 bridge signs and sends real local transactions; MetaMask extension dialogs and physical camera remain manual checks.' }, null, 2));
} catch (err) {
  if (failurePage) {
    const state = await failurePage.locator('main').innerText({ timeout: 3000 }).catch(() => '');
    const failure = `${String(err)}\n${consoleErrors.join('\n')}\n${state}`;
    if (process.env.CI) console.error(`Page ${failurePage.url()}\nRecent API errors:\n${apiErrors.join('\n')}\nPage content:\n${state.slice(0, 2000)}`);
    await failurePage.screenshot({ path: resolve(out, 'failure.png'), fullPage: true, animations: 'disabled', timeout: 15000 }).catch(() => undefined);
    await writeFile(resolve(out, 'failure.txt'), failure).catch(() => undefined);
  }
  throw err;
} finally {
  await browser?.close(); await vite?.close();
  await new Promise<void>(ok => { if (!apiServer) ok(); else apiServer.close(() => ok()); });
  chain?.provider.destroy(); provider.destroy(); await rpc.close(); await mongoose.disconnect(); await mongo.stop();
}
