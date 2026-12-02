import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import type { Deployment } from '@nfticket/shared';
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
export const uploadDirectory = resolve(root, env.UPLOAD_DIR);
export async function loadDeployment(): Promise<Deployment> {
  const version = Number(env.CONTRACT_VERSION) as 1 | 2 | 3;
  const file = env.DEPLOYMENT_FILE ?? (version === 3 ? '.local/deployment-v3.json' : version === 2 ? '.local/deployment-v2.json' : '.local/deployment.json');
  const d = await readFile(resolve(root, file), 'utf8').then(contents => JSON.parse(contents) as Deployment)
    .catch(() => { throw new Error('Deployment manifest is missing or invalid.'); });
  if (!/^0x[0-9a-fA-F]{40}$/.test(d.address) || !d.blockHash || d.chainId !== env.CHAIN_ID || (d.version ?? 1) !== version) {
    throw new Error('Invalid deployment, CHAIN_ID or CONTRACT_VERSION. Check the deployment manifest.');
  }
  return d;
}
