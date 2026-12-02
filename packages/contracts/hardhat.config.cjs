const { resolve } = require('node:path');
require('@nomicfoundation/hardhat-ethers');
require('@nomicfoundation/hardhat-chai-matchers');
require('@typechain/hardhat');
require('dotenv').config({ path: resolve(__dirname, '../../.env'), quiet: true });

module.exports = {
  solidity: { version: '0.8.28', settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun' } },
  networks: {
    hardhat: { chainId: 31337, loggingEnabled: false },
    localhost: { url: process.env.RPC_URL ?? 'http://127.0.0.1:8545', chainId: 31337 },
    ...(process.env.SEPOLIA_RPC_URL ? { sepolia: { url: process.env.SEPOLIA_RPC_URL, chainId: 11155111, accounts: process.env.DEPLOYER_PRIVATE_KEY ? [process.env.DEPLOYER_PRIVATE_KEY] : [] } } : {}),
  },
  typechain: { outDir: 'types', target: 'ethers-v6' },
  mocha: { timeout: 30000 },
};
