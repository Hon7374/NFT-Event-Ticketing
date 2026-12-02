import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { HardhatRuntimeEnvironment, JsonRpcServer } from 'hardhat/types';

const require = createRequire(import.meta.url);

export async function createTestRpc(): Promise<JsonRpcServer> {
  const config = process.env.HARDHAT_CONFIG;
  const network = process.env.HARDHAT_NETWORK;
  process.env.HARDHAT_CONFIG = fileURLToPath(new URL('hardhat.config.cjs', import.meta.url));
  process.env.HARDHAT_NETWORK = 'hardhat';
  let hre: HardhatRuntimeEnvironment;
  try {
    hre = require('hardhat') as HardhatRuntimeEnvironment;
  } finally {
    if (config === undefined) delete process.env.HARDHAT_CONFIG;
    else process.env.HARDHAT_CONFIG = config;
    if (network === undefined) delete process.env.HARDHAT_NETWORK;
    else process.env.HARDHAT_NETWORK = network;
  }
  if (hre.network.name !== 'hardhat' || hre.config.networks.hardhat.chainId !== 31337 || hre.config.networks.hardhat.forking?.enabled) {
    throw new Error('RPC fixtures require an isolated Hardhat network');
  }
  return hre.run('node:create-server', { hostname: '127.0.0.1', port: 0, provider: hre.network.provider }) as Promise<JsonRpcServer>;
}
