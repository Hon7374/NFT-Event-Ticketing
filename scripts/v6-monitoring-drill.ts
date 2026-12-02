import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { ContractFactory, JsonRpcProvider } from 'ethers';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createTestRpc } from '../packages/contracts/test-rpc.js';
import type { Deployment } from '@nfticket/shared';

const [prometheus, alertmanager, output = '.local/monitoring-drill'] = process.argv.slice(2);
assert.ok(prometheus && alertmanager, 'Provide Prometheus and Alertmanager executable paths');
const root = resolve(output);
await mkdir(root, { recursive: false });
const host = '127.0.0.1';
const bind = (port: number) => `${host}:${port}`;
const url = (port: number) => `http://${bind(port)}`;
const report: Record<string, unknown> = { startedAt: new Date().toISOString(), target: 'local EVM, MongoDB, and API' };
const processes: ChildProcess[] = [];
const notifications: { name: string; status: string; timestamp: string }[] = [];
const token = randomBytes(32).toString('hex');
const credentialFile = resolve(root, 'metrics-token');
process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';
process.env.METRICS_TOKEN = token;
const { createApp } = await import('../apps/api/src/app.js');
const { ChainService } = await import('../apps/api/src/services/chain.js');
const { initModels } = await import('../apps/api/src/models/index.js');

async function listen(server: Server, port = 0) {
  await new Promise<void>((done, fail) => {
    server.once('error', fail).listen(port, host, done);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return address.port;
}

async function close(server: Server) {
  await new Promise<void>((done, fail) => server.close(error => error ? fail(error) : done()));
}

async function waitFor<T>(description: string, read: () => Promise<T | undefined>, timeout = 120_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await read().catch(() => undefined);
    if (value !== undefined) return value;
    await pause(1000);
  }
  throw new Error(description + ' timed out');
}

function start(executable: string, args: string[], env: NodeJS.ProcessEnv = {}) {
  const { METRICS_TOKEN: _token, ...baseEnv } = process.env;
  const child = spawn(executable, args, { env: { ...baseEnv, ...env }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  child.on('error', error => { report.childError = error.message; });
  child.stderr?.resume();
  child.stdout?.resume();
  processes.push(child);
  return child;
}

let api: Server | undefined;
let mongo: MongoMemoryServer | undefined;
let rpc: Awaited<ReturnType<typeof createTestRpc>> | undefined;
let provider: JsonRpcProvider | undefined;
let chain: InstanceType<typeof ChainService> | undefined;
try {
  mongo = await MongoMemoryServer.create({ binary: { version: '8.0.17' } });
  await mongoose.connect(mongo.getUri('nfticket_monitoring_drill'));
  await initModels();
  rpc = await createTestRpc();
  const rpcUrl = url((await rpc.listen()).port);
  provider = new JsonRpcProvider(rpcUrl);
  const admin = await provider.getSigner(0);
  const artifact = JSON.parse(await readFile('packages/contracts/artifacts/contracts/EventTicketNFTV2.sol/EventTicketNFTV2.json', 'utf8'));
  const ticket = await new ContractFactory(artifact.abi, artifact.bytecode, admin).deploy(admin.address);
  const receipt = (await ticket.deploymentTransaction()!.wait())!;
  const deployment: Deployment = {
    version: 2, address: await ticket.getAddress(), chainId: 31337, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash,
    transactionHash: receipt.hash, genesisHash: (await provider.getBlock(0))!.hash!, admin: admin.address, name: 'Monitoring fixture',
    rpcUrl, explorer: null,
  };
  chain = new ChainService(deployment, rpcUrl);
  const { app, indexer } = createApp(chain);
  await indexer.sync();
  api = createServer(app);
  const apiPort = await listen(api);
  const probes = [createServer(), createServer(), createServer()];
  const [promPort, alertsPort, receiverPort] = await Promise.all(probes.map(server => listen(server))) as [number, number, number];
  await Promise.all(probes.map(close));
  const promConfig = resolve(root, 'prometheus.yml'), alertConfig = resolve(root, 'alertmanager.yml');
  const prometheusConfig = (await readFile('infra/monitoring/prometheus.yml', 'utf8'))
    .replace('/etc/prometheus/alerts.yml', resolve('infra/monitoring/alerts.yml').replaceAll('\\', '/'))
    .replace('/run/secrets/metrics_token', credentialFile.replaceAll('\\', '/'))
    .replace('alertmanager:9093', bind(alertsPort)).replace('api:4000', bind(apiPort));
  const alertmanagerConfig = (await readFile('infra/monitoring/alertmanager.yml', 'utf8'))
    .replace('http://alert-receiver:8080/alerts', url(receiverPort) + '/alerts');
  await writeFile(credentialFile, token, { flag: 'wx', mode: 0o600 });
  await writeFile(promConfig, prometheusConfig);
  await writeFile(alertConfig, alertmanagerConfig);
  const receiver = start(process.execPath, ['infra/monitoring/local-alerts.mjs'], { NFTICKET_ALERT_PORT: String(receiverPort), NFTICKET_ALERT_BIND_HOST: host });
  receiver.stdout?.setEncoding('utf8');
  let buffer = '';
  receiver.stdout?.on('data', (chunk: string) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop()!;
    for (const line of lines) if (line.trim()) notifications.push(JSON.parse(line));
  });
  start(resolve(alertmanager), [`--config.file=${alertConfig}`, `--storage.path=${resolve(root, 'alertdata')}`, `--web.listen-address=${bind(alertsPort)}`, '--cluster.listen-address=']);
  start(resolve(prometheus), [`--config.file=${promConfig}`, `--storage.tsdb.path=${resolve(root, 'promdata')}`, `--web.listen-address=${bind(promPort)}`]);
  async function query(expression: string) {
    const response = await fetch(url(promPort) + '/api/v1/query?query=' + encodeURIComponent(expression), { signal: AbortSignal.timeout(3000) });
    const result = await response.json() as { data: { result: { value: [number, string] }[] } };
    return result.data.result[0]?.value[1];
  }
  assert.equal((await fetch(url(apiPort) + '/metrics')).status, 401);
  await waitFor('Authenticated scrape', async () => await query('nfticket_chain_ready') === '1' ? true : undefined);
  report.authenticatedScrapeAt = new Date().toISOString();
  await close(api);
  api = undefined;
  report.apiStoppedAt = new Date().toISOString();
  const notification = (status: string) => waitFor(status, async () => notifications.find(event => event.name === 'NFTicketAPIDown' && event.status === status), 480_000);
  report.firing = await notification('firing');
  api = createServer(app);
  await listen(api, apiPort);
  await waitFor('API scrape recovered', async () => await query('up{job="nfticket"}') === '1' ? true : undefined);
  report.resolved = await notification('resolved');
  report.status = 'PASS LOCAL';
} catch (error) {
  report.status = 'FAIL';
  report.error = (error as Error).message;
  throw error;
} finally {
  report.endedAt = new Date().toISOString();
  await writeFile(resolve(root, 'monitoring-drill.json'), JSON.stringify(report, null, 2) + '\n');
  await writeFile(credentialFile, '', { flag: 'w' });
  await Promise.all(processes.map(async child => {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  }));
  if (api) await close(api);
  chain?.provider.destroy();
  provider?.destroy();
  await mongoose.disconnect();
  await rpc?.close();
  await mongo?.stop();
}
