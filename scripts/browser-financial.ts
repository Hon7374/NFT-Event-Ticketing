import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Server } from 'node:http';
import { Contract, ContractFactory, JsonRpcProvider, parseEther } from 'ethers';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer } from 'vite';
import type { Deployment } from '@nfticket/shared';
import { createTestRpc } from '../packages/contracts/test-rpc.js';

const web = 'http://localhost:5186';
const api = 'http://127.0.0.1:4016';
const version = process.argv.includes('--v3') ? 3 : 2;
const contractName = `EventTicketNFTV${version}`;
process.env.NODE_ENV = 'test';
process.env.WEB_ORIGIN = web;
process.env.PUBLIC_API_URL = api;
const { createApp } = await import('../apps/api/src/app.js');
const { ChainService } = await import('../apps/api/src/services/chain.js');
const { initModels } = await import('../apps/api/src/models/index.js');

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
  const contract = await new ContractFactory(artifact.abi, artifact.bytecode, organizer).deploy(organizer.address);
  const receipt = (await contract.deploymentTransaction()!.wait())!;
  const deployment: Deployment = { version, address: await contract.getAddress(), chainId: 31337,
    blockNumber: receipt.blockNumber, blockHash: receipt.blockHash, transactionHash: receipt.hash, genesisHash: (await provider.getBlock(0))!.hash!,
    admin: organizer.address, rpcUrl, name: 'Browser Finance Local', explorer: null };
  chain = new ChainService(deployment, rpcUrl);
  const c = new Contract(deployment.address, artifact.abi, organizer);
  const price = parseEther('0.02'), now = await chain.now(), end = now + 7800;
  for (let id = 1; id <= 2; id++) {
    const walletLimit = version === 3 ? [1] : [];
    await (await c.getFunction('createEvent')(price, 5, ...walletLimit, now - 10, now + 600, now + 7200, end, `https://example.test/event/${id}`)).wait();
  }
  await (await c.connect(buyer).getFunction('buyTicket')(2, 1, { value: price })).wait();
  const { app } = createApp(chain);
  server = await new Promise<Server>((done, fail) => {
    const listener = app.listen(4016, '127.0.0.1', () => done(listener));
    listener.once('error', fail);
  });
  vite = await createServer({ root: resolve('apps/web'), configFile: resolve('apps/web/vite.config.ts'),
    server: { host: '127.0.0.1', port: 5186, strictPort: true, proxy: { '/api': api } } });
  await vite.listen();
  const executable = process.env.CHROME_PATH ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
  browser = await chromium.launch({ executablePath: executable });

  async function wallet(page: Page, address: string, path: string) {
    page.setDefaultTimeout(25000);
    await page.exposeFunction('walletRpc', ({ method, params = [] }: { method: string; params?: unknown[] }) =>
      ['eth_accounts', 'eth_requestAccounts'].includes(method) ? [address] : provider.send(method, params));
    await page.addInitScript({ content: 'window.ethereum={request:p=>window.walletRpc(p),on(){},removeListener(){}};' });
    await page.goto(web + path);
  }

  const buyerPage = await browser.newPage();
  await wallet(buyerPage, buyer.address, '/events/1');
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
