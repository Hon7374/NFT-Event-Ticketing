import type { HardhatRuntimeEnvironment } from 'hardhat/types';
import type {} from '@nomicfoundation/hardhat-ethers';

export async function requireLocalDeployment(hre: HardhatRuntimeEnvironment) {
  const { ethers, network } = hre;
  const url = network.name === 'localhost' && 'url' in network.config ? new URL(network.config.url) : null;
  if (!url || url.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Deployment requires an isolated HTTP loopback Hardhat RPC.');
  }
  const metadata = await ethers.provider.send('hardhat_metadata', []) as
    { chainId?: number; instanceId?: string; forkedNetwork?: unknown } | null;
  if (metadata?.chainId !== 31337 || !/^0x[0-9a-fA-F]{64}$/.test(metadata.instanceId ?? '') ||
      metadata.forkedNetwork != null || (await ethers.provider.getNetwork()).chainId !== 31337n) {
    throw new Error('Deployment requires a verified, non-forked Hardhat chain 31337.');
  }
  return metadata.instanceId!;
}
