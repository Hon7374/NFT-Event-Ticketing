import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { preview } from 'vite';
import { chromium } from 'playwright';
import { register } from 'tsx/esm/api';

const run = promisify(execFile);
const root = process.cwd();
register();
const { createTestRpc } = await import(pathToFileURL(resolve(root, 'packages/contracts/test-rpc.ts')).href);
const version = process.argv.includes('--v4') ? 4
  : process.argv.includes('--v3') || process.env.NFTICKET_VERIFY_V3 === '1' ? 3
  : process.argv.includes('--v2') || process.env.NFTICKET_VERIFY_V2 === '1' ? 2 : 1;
const npm = process.env.npm_execpath ?? process.env.NFTICKET_NPM_CLI ?? resolve(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
const host = '127.0.0.1';
async function freePort() {
  const probe = createServer();
  await new Promise((ok, fail) => probe.once('error', fail).listen(0, host, ok));
  const port = probe.address().port;
  await new Promise(ok => probe.close(ok));
  return port;
}
let mongo, rpc, api, web, browser;
try {
  mongo = await MongoMemoryServer.create({
    binary: { version: '8.0.17', systemBinary: process.env.MONGOMS_SYSTEM_BINARY },
    instance: { ip: host, dbName: 'nfticket_zip_check', storageEngine: 'wiredTiger' },
  });
  rpc = await createTestRpc();
  const rpcAddress = await rpc.listen();
  const rpcUrl = 'http://' + host + ':' + rpcAddress.port;
  const apiPort = await freePort();
  let webPort = await freePort();
  while (webPort === apiPort) webPort = await freePort();
  const apiUrl = 'http://' + host + ':' + apiPort;
  const webUrl = 'http://' + host + ':' + webPort;
  const env = {
    ...process.env, NODE_ENV: 'development', PROJECT_ROOT: root, PORT: String(apiPort), WEB_ORIGIN: webUrl,
    PUBLIC_API_URL: apiUrl, RPC_URL: rpcUrl, CHAIN_ID: '31337', MONGODB_URI: mongo.getUri('nfticket_zip_check'),
    NFTICKET_API_URL: apiUrl, NFTICKET_WEB_URL: webUrl, NFTICKET_RPC_URL: rpcUrl,
    CONTRACT_VERSION: String(version),
  };
  const script = (name) => run(process.execPath, [npm, 'run', name], { cwd: root, env, timeout: 120000, windowsHide: true });
  await script(version > 1 ? `deploy:v${version}` : 'deploy');
  console.log('Compiled contract deployed from the extracted archive.');
  async function startApi() {
    const bridge = "process.once('message', () => { process.disconnect(); process.emit('SIGTERM'); process.emit('SIGINT'); });";
    api = spawn(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(bridge), resolve('apps/api/dist/server.js')], {
      cwd: root, env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe', 'ipc']
    });
    let apiError = '';
    api.stderr.on('data', data => { apiError = (apiError + data.toString()).slice(-2400); });
    const cutoff = Date.now() + 60000;
    let healthy = false;
    while (!healthy && Date.now() < cutoff) {
      if (api.exitCode !== null) throw new Error('API exited ' + api.exitCode + ' ' + apiError);
      try {
        const health = await (await fetch(apiUrl + '/api/health', { signal: AbortSignal.timeout(2500) })).json();
        healthy = health.ready === true && health.mongo === true && health.blockchain === true;
      } catch { /* The API may still be establishing the first database connection. */ }
      if (!healthy) await pause(400);
    }
    assert.ok(healthy, 'API health timed out');
  }
  await startApi();
  web = await preview({ root: resolve('apps/web'), configFile: resolve('apps/web/vite.config.ts'), logLevel: 'error',
    preview: { host, port: webPort, strictPort: true, proxy: { '/api': apiUrl } } });
  const preflight = await script('demo:check');
  assert.equal((preflight.stdout.match(/^PASS /gm) ?? []).length, 4);
  const demo = await script('demo');
  assert.equal((demo.stdout.match(/^PASS /gm) ?? []).length, 4);
  console.log(preflight.stdout.trim());
  console.log(demo.stdout.trim());
  await script('seed');
  const events = await (await fetch(webUrl + '/api/events')).json();
  assert.equal(events.total, 3);
  const ended = once(api, 'exit', { signal: AbortSignal.timeout(20000) });
  api.send('shutdown');
  const [exitCode] = await ended;
  assert.equal(exitCode, 0);
  await startApi();
  const restored = await (await fetch(apiUrl + '/api/events')).json();
  assert.deepEqual(restored.items.map(e => e.eventId), events.items.map(e => e.eventId));
  assert.equal(restored.total, events.total);
  browser = await chromium.launch({ executablePath: process.env.NFTICKET_BROWSER_PATH || process.env.CHROME_PATH || chromium.executablePath(), headless: true });
  const page = await browser.newPage();
  await page.goto(webUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.getByText(/EPU Web3 Summit/).first().waitFor({ state: 'visible', timeout: 45000 });
  assert.equal(await page.locator('.event-grid > *:visible').count(), 3);
  console.log(JSON.stringify({ deploy: true, version, gracefulExitCode: exitCode, restartEvents: restored.total, apiReady: true, preflightPassed: 4, demoEvents: events.total,
    visibleCardsInBuiltWeb: 3, pageTitle: await page.title() }));
} catch (err) {
  console.error(err.message);
  if (err.stderr) console.error(String(err.stderr).slice(-2500));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (web) await new Promise(ok => web.httpServer.close(ok));
  if (api && api.exitCode === null && api.signalCode === null) {
    const end = once(api, 'exit');
    api.kill();
    await end;
  }
  if (rpc) await rpc.close();
  if (mongo) await mongo.stop();
}

