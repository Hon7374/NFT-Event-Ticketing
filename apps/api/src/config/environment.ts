import { readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { isIsolatedRpcUrl } from '@nfticket/shared';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  APP_ENV: z.enum(['development', 'test', 'staging', 'production']).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_BIND_HOST: z.enum(['127.0.0.1', '0.0.0.0']).default('127.0.0.1'),
  TRUST_PROXY_HOPS: z.enum(['0', '1']).default('0').transform(Number),
  WEB_ORIGIN: z.url().default('http://localhost:5173'),
  PUBLIC_API_URL: z.url().default('http://localhost:4000'),
  MONGODB_URI: z.string().max(4096).regex(/^mongodb(?:\+srv)?:\/\/[^\s]+$/).default('mongodb://127.0.0.1:27017/nfticket'),
  RPC_URL: z.url().max(4096).default('http://127.0.0.1:8545'),
  CHAIN_ID: z.coerce.number().int().positive().default(31337),
  CONTRACT_VERSION: z.enum(['1', '2', '3', '4']).default('4'),
  UPLOAD_DIR: z.string().min(1).default('.local/uploads'),
  DEPLOYMENT_FILE: z.string().min(1).optional(),
  CONFIRMATIONS: z.coerce.number().int().min(1).max(64).default(1),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(100).max(120000).default(15000),
  INDEXER_INTERVAL_MS: z.coerce.number().int().min(1000).default(3000),
  SEARCH_INDEX_ENABLED: z.enum(['0', '1']).default('0').transform(value => value === '1'),
  RATE_LIMIT_STORE: z.enum(['memory', 'mongo']).default('memory'),
  INDEXER_MODE: z.enum(['embedded', 'reader', 'worker']).default('embedded'),
  ESCROW_RECONCILE_ENABLED: z.enum(['0', '1']).default('0').transform(value => value === '1'),
  SESSION_GENERATION: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/).optional(),
  METRICS_TOKEN: z.string().regex(/^[A-Za-z0-9._~-]{32,256}$/).optional(),
  BACKUP_STATUS_FILE: z.string().refine(isAbsolute).optional(),
  RESTORE_STATUS_FILE: z.string().refine(isAbsolute).optional(),
  STRUCTURED_LOGGING: z.enum(['0', '1']).default('0').transform(value => value === '1'),
});

function settingsError(keys: string[]) {
  return new Error(`Invalid or missing API configuration: ${[...new Set(keys)].sort().join(', ')}`);
}

function secret(input: NodeJS.ProcessEnv, key: 'MONGODB_URI' | 'RPC_URL' | 'METRICS_TOKEN') {
  const value = input[key];
  const file = input[`${key}_FILE`];
  if (file === undefined) return value;
  if (value !== undefined || !isAbsolute(file)) throw settingsError([key]);
  try {
    const result = readFileSync(file, 'utf8').trimEnd();
    if (!result || result.length > 4096 || /[\r\n\0]/.test(result)) throw settingsError([key]);
    return result;
  } catch {
    throw settingsError([key]);
  }
}

function isHttpsOrigin(value: string) {
  const url = new URL(value);
  return url.protocol === 'https:' && url.origin === value;
}

export function readEnvironment(input: NodeJS.ProcessEnv) {
  const mongo = secret(input, 'MONGODB_URI');
  const rpc = secret(input, 'RPC_URL');
  const parsed = schema.safeParse({ ...input, MONGODB_URI: mongo, RPC_URL: rpc, METRICS_TOKEN: secret(input, 'METRICS_TOKEN') });
  if (!parsed.success) throw settingsError(parsed.error.issues.map(issue => String(issue.path[0])));
  const config = parsed.data;
  if (config.INDEXER_MODE === 'reader' && config.RATE_LIMIT_STORE !== 'mongo') {
    throw settingsError(['RATE_LIMIT_STORE']);
  }
  const appEnv = config.APP_ENV ?? config.NODE_ENV;
  const protectedEnvironment = appEnv === 'staging' || appEnv === 'production';
  if (protectedEnvironment !== (config.NODE_ENV === 'production') || (!protectedEnvironment && appEnv !== config.NODE_ENV)) {
    throw settingsError(['NODE_ENV', 'APP_ENV']);
  }
  if (config.CHAIN_ID !== 31337 || !isIsolatedRpcUrl(config.RPC_URL)) {
    throw settingsError([
      ...(config.CHAIN_ID === 31337 ? [] : ['CHAIN_ID']),
      ...(isIsolatedRpcUrl(config.RPC_URL) ? [] : ['RPC_URL']),
    ]);
  }
  if (protectedEnvironment) {
    const invalid = [
      ...(mongo && /^mongodb(?:\+srv)?:\/\/[^:/@\s]+:[^/@\s]+@[^/]+\/[^?\s/]+/.test(mongo) ? [] : ['MONGODB_URI']),
      ...(isHttpsOrigin(config.WEB_ORIGIN) ? [] : ['WEB_ORIGIN']),
      ...(isHttpsOrigin(config.PUBLIC_API_URL) ? [] : ['PUBLIC_API_URL']),
      ...(config.CONTRACT_VERSION === '4' ? [] : ['CONTRACT_VERSION']),
      ...(config.SESSION_GENERATION ? [] : ['SESSION_GENERATION']),
    ];
    if (invalid.length) throw settingsError(invalid);
  }
  return { ...config, APP_ENV: appEnv };
}
