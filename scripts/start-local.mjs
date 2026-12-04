import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync } from 'node:fs';
import { createConnection } from 'node:net';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const manifest = resolve('.local/deployment-v4.json');
const lockPath = resolve('.local/start-v4.lock');
const env = {
  ...process.env, NODE_ENV: 'development', APP_ENV: 'development',
  RPC_URL: 'http://127.0.0.1:8545', CHAIN_ID: '31337', CONTRACT_VERSION: '4',
  WEB_ORIGIN: 'http://localhost:5173', PUBLIC_API_URL: 'http://127.0.0.1:4000',
  MONGODB_URI: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/nfticket',
  DEPLOYMENT_FILE: manifest,
};
const children = [];
function npm(name) {
  if (!process.env.npm_execpath) throw new Error('Run npm run start:local.');
  const child = spawn(process.execPath, [process.env.npm_execpath, 'run', name], { env, stdio: 'inherit', windowsHide: true });
  children.push(child);
  return child;
}
async function run(name) {
  const [code] = await once(npm(name), 'exit');
  if (code !== 0) throw new Error(`npm run ${name} failed.`);
}
function listening(port) {
  return new Promise(resolve => {
    const socket = createConnection({ host: '127.0.0.1', port });
    socket.setTimeout(750);
    const complete = ok => { socket.destroy(); resolve(ok); };
    socket.once('connect', () => complete(true));
    socket.once('timeout', () => complete(false));
    socket.once('error', () => complete(false));
  });
}
async function waitFor(probe, label) {
  const until = Date.now() + 120_000;
  while (Date.now() < until) {
    if (await probe().catch(() => false)) return;
    await delay(500);
  }
  throw new Error(`${label} did not become ready. Check the process log.`);
}
async function identity() {
  const response = await fetch('http://127.0.0.1:8545', {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(2000),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'hardhat_metadata', params: [] }),
  });
  const { result } = await response.json();
  return result?.chainId === 31337 && typeof result.instanceId === 'string' && result.forkedNetwork == null
    ? result.instanceId : null;
}
async function ready() {
  const [health, config, web] = await Promise.all([
    fetch('http://127.0.0.1:4000/api/health', { signal: AbortSignal.timeout(2000) }),
    fetch('http://127.0.0.1:4000/api/config', { signal: AbortSignal.timeout(2000) }),
    fetch('http://127.0.0.1:5173/', { signal: AbortSignal.timeout(2000) }),
  ]);
  if (!health.ok || !config.ok || !web.ok) return false;
  const { deployment } = await config.json();
  if (!existsSync(manifest)) return false;
  const expected = JSON.parse(readFileSync(manifest, 'utf8'));
  return (await health.json()).ready === true && deployment.version === 4 &&
    deployment.chainId === 31337 && deployment.instanceId === await identity() &&
    deployment.address.toLowerCase() === expected.address.toLowerCase() &&
    deployment.blockHash === expected.blockHash && deployment.instanceId === expected.instanceId;
}
let lock;
function unlock() {
  if (lock === undefined) return;
  closeSync(lock);
  unlinkSync(lockPath);
  lock = undefined;
}
try {
  const [chain, mongo, api, web] = await Promise.all([8545,27017,4000,5173].map(listening));
  if (api || web) {
    if (!await ready()) throw new Error('Ports 4000 or 5173 are busy with an unverified instance. No process was changed.');
    console.log('Reusing NFTicket V4 at http://localhost:5173.');
  } else {
    mkdirSync(resolve('.local'), { recursive: true });
    try {
      lock = openSync(lockPath, 'wx');
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      throw new Error('Another startup owns .local/start-v4.lock. Check the startup process and ports before retrying.');
    }
    process.once('exit', unlock);
    if (chain !== existsSync(manifest)) {
      throw new Error('Existing Hardhat and V4 manifest do not match. Choose an isolated workspace; no chain or deployment was changed.');
    }
    if (!chain) {
      await run('compile');
      npm('chain');
      await waitFor(identity, 'Hardhat');
      await run('deploy:v4');
    } else if (!await identity()) throw new Error('Port 8545 is not a non-forked Hardhat instance.');
    if (!mongo) {
      npm('mongo');
      await waitFor(() => listening(27017), 'MongoDB');
    }
    npm('dev');
    await waitFor(ready, 'NFTicket V4 API / web');
    if (!chain && process.argv.includes('--seed')) await run('seed');
    console.log('NFTicket V4 ready at http://localhost:5173.');
    unlock();
    await new Promise(() => {});
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  for (const child of children.reverse()) if (child.exitCode === null) child.kill();
  process.exitCode = 1;
}
