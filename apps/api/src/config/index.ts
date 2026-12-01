import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import type { Deployment } from '@nfticket/shared';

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
dotenv.config({ path: resolve(root, '.env'), quiet: true });
const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.url().default('http://localhost:5173'),
  PUBLIC_API_URL: z.url().default('http://localhost:4000'),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/nfticket'),
  RPC_URL: z.url().default('http://127.0.0.1:8545'),
  CHAIN_ID: z.coerce.number().int().positive().default(31337),
  CONFIRMATIONS: z.coerce.number().int().min(1).max(64).default(1),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(100).max(120000).default(15000),
  INDEXER_INTERVAL_MS: z.coerce.number().int().min(1000).default(3000),
});
export const env = schema.parse(process.env);
export async function loadDeployment(): Promise<Deployment> {
  const d = JSON.parse(await readFile(resolve(root, '.local/deployment.json'), 'utf8')) as Deployment;
  if (!/^0x[0-9a-fA-F]{40}$/.test(d.address) || !d.blockHash || d.chainId !== env.CHAIN_ID) throw new Error('Invalid deployment or CHAIN_ID. Run npm run deploy and restart the API.');
  return d;
}
