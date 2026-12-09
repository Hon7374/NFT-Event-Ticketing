import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { JsonRpcProvider, type JsonRpcSigner } from 'ethers';
import dotenv from 'dotenv';
import { isIsolatedRpcUrl, type ContractVersion, type Deployment } from '@nfticket/shared';
dotenv.config({ path: resolve('.env'), quiet: true });
export async function localContext() {
  if (process.env.NODE_ENV === 'production') throw new Error('Development scripts are disabled in production.');
  const version = Number(process.env.CONTRACT_VERSION ?? '4') as ContractVersion;
  const manifest = version === 1 ? '.local/deployment.json' : `.local/deployment-v${version}.json`;
  const deployment = JSON.parse(await readFile(resolve(manifest), 'utf8')) as Deployment;
  const url = process.env.RPC_URL ?? 'http://127.0.0.1:8545';
  if (!isIsolatedRpcUrl(url)) throw new Error('Development scripts require an isolated Hardhat loopback RPC.');
  const provider = new JsonRpcProvider(url, undefined, { cacheTimeout: -1 });
  if ((await provider.getNetwork()).chainId !== 31337n || deployment.chainId !== 31337 || (deployment.version ?? 1) !== version) throw new Error('Local chain 31337 and matching contract version required.');
  const metadata = await provider.send('hardhat_metadata', []) as { chainId?: number; instanceId?: string; forkedNetwork?: unknown };
  if (metadata?.chainId !== 31337 || !metadata.instanceId || metadata.forkedNetwork != null ||
      (version === 4 && deployment.instanceId !== metadata.instanceId)) {
    throw new Error('Development scripts require the verified, non-forked local Hardhat instance.');
  }
  return { provider, deployment };
}
export class ApiClient {
  cookie = '';
  constructor(readonly base = process.env.PUBLIC_API_URL ?? 'http://localhost:4000') {}
  async request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const response = await fetch(`${this.base}/api${path}`, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(this.cookie ? { Cookie: this.cookie } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const cookie = response.headers.get('set-cookie'); if (cookie) this.cookie = cookie.split(';')[0]!;
    if (response.status === 204) return undefined as T;
    const data = await response.json() as { error?: { message: string } };
    if (!response.ok) throw new Error(`${response.status}: ${data.error?.message ?? 'API failed'}`);
    return data as T;
  }
  async login(signer: JsonRpcSigner) {
    const address = await signer.getAddress();
    const c = await this.request<{ nonce: string; message: string }>('/auth/nonce', 'POST', { address });
    return this.request('/auth/verify', 'POST', { address, nonce: c.nonce, signature: await signer.signMessage(c.message) });
  }
}
