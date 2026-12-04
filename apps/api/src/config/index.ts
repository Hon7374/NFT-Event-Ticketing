import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { addressSchema, hashSchema, isIsolatedRpcUrl, type ContractVersion, type Deployment } from '@nfticket/shared';
import { readEnvironment } from './environment.js';

function findRoot() {
  let dir = resolve(fileURLToPath(new URL('.', import.meta.url)));
  while (true) {
    const file = resolve(dir, 'package.json');
    if (existsSync(file) && (JSON.parse(readFileSync(file, 'utf8')) as { name?: string }).name === 'nfticket') return dir;
    const parent = resolve(dir, '..');
    if (dir === parent) throw new Error('Cannot find workspace root; set PROJECT_ROOT.');
    dir = parent;
  }
}
export const root = resolve(process.env.PROJECT_ROOT ?? findRoot());
if (process.env.NODE_ENV !== 'production' && process.env.APP_ENV !== 'staging' && process.env.APP_ENV !== 'production') {
  dotenv.config({ path: resolve(root, '.env'), quiet: true });
}
export const env = readEnvironment(process.env);
if (env.CONTRACT_VERSION === '4' && (env.CHAIN_ID !== 31337 || !isIsolatedRpcUrl(env.RPC_URL))) {
  throw new Error('V4 requires an isolated Hardhat loopback RPC on chain 31337.');
}
export const uploadDirectory = resolve(root, env.UPLOAD_DIR);
export async function loadDeployment(): Promise<Deployment> {
  const version = Number(env.CONTRACT_VERSION) as ContractVersion;
  const file = env.DEPLOYMENT_FILE ?? (version === 1 ? '.local/deployment.json' : `.local/deployment-v${version}.json`);
  const d = await readFile(resolve(root, file), 'utf8').then(contents => JSON.parse(contents) as Deployment)
    .catch(() => { throw new Error('Deployment manifest is missing or invalid.'); });
  if (!/^0x[0-9a-fA-F]{40}$/.test(d.address) || !d.blockHash || d.chainId !== env.CHAIN_ID || (d.version ?? 1) !== version) {
    throw new Error('Invalid deployment, CHAIN_ID or CONTRACT_VERSION. Check the deployment manifest.');
  }
  if (version === 4 && (!hashSchema.safeParse(d.instanceId).success || !hashSchema.safeParse(d.runtimeCodeHash).success ||
      !hashSchema.safeParse(d.genesisHash).success || !addressSchema.safeParse(d.court).success)) {
    throw new Error('V4 deployment identity is missing or invalid.');
  }
  return d;
}
