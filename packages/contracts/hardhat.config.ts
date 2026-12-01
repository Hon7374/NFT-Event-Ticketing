import { defineConfig } from 'hardhat/config';
import hardhatEthers from '@nomicfoundation/hardhat-ethers';
import chaiMatchers from '@nomicfoundation/hardhat-ethers-chai-matchers';
import hardhatMocha from '@nomicfoundation/hardhat-mocha';
import networkHelpers from '@nomicfoundation/hardhat-network-helpers';
import typechain from '@nomicfoundation/hardhat-typechain';
import dotenv from 'dotenv';
dotenv.config({ path: '../../.env', quiet: true });

export default defineConfig({
  plugins: [hardhatEthers, chaiMatchers, hardhatMocha, networkHelpers, typechain],
  solidity: { version: '0.8.28', settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun' } },
  networks: {
    hardhatMainnet: { type: 'edr-simulated', chainType: 'l1', chainId: 31337 },
    localhost: { type: 'http', chainType: 'l1', url: process.env.RPC_URL ?? 'http://127.0.0.1:8545', chainId: 31337 },
    ...(process.env.SEPOLIA_RPC_URL ? { sepolia: { type: 'http' as const, chainType: 'l1' as const, url: process.env.SEPOLIA_RPC_URL, chainId: 11155111, accounts: process.env.DEPLOYER_PRIVATE_KEY ? [process.env.DEPLOYER_PRIVATE_KEY] : [] } } : {}),
  },
  test: { mocha: { timeout: 30000 } },
});
