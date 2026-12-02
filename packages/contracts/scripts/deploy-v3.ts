import hre from 'hardhat';
import type {} from '@nomicfoundation/hardhat-ethers';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const { ethers, network } = hre;
const manifest = fileURLToPath(new URL('../../../.local/deployment-v3.json', import.meta.url));
if (network.name !== 'localhost' || !('url' in network.config) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(network.config.url).hostname) ||
    (await ethers.provider.getNetwork()).chainId !== 31337n) {
  throw new Error('Deploy V3 only to the isolated loopback chain 31337.');
}
const exists = await access(manifest).then(() => true, error => {
  if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
  throw error;
});
if (exists) throw new Error('V3 deployment manifest already exists. Use a fresh development workspace for a new deployment.');
const [deployer] = await ethers.getSigners();
if (!deployer) throw new Error('No isolated deployer configured.');
const contract = await ethers.deployContract('EventTicketNFTV3', [deployer.address]);
const receipt = await contract.deploymentTransaction()!.wait();
if (!receipt || receipt.status !== 1) throw new Error('V2 deployment was not confirmed.');
const genesis = await ethers.provider.getBlock(0);
if (!genesis?.hash) throw new Error('Cannot verify deployment genesis block.');
const deployment = {
  version: 3, address: await contract.getAddress(), chainId: 31337, blockNumber: receipt.blockNumber,
  blockHash: receipt.blockHash, transactionHash: receipt.hash, genesisHash: genesis.hash, admin: deployer.address,
  name: 'NFTicket V3 · Hardhat Local', explorer: null,
};
await mkdir(fileURLToPath(new URL('../../../.local/', import.meta.url)), { recursive: true });
await writeFile(manifest, JSON.stringify(deployment, null, 2) + '\n', { flag: 'wx' });
console.log(`Deployed NFTicket V3 at ${deployment.address}, block ${receipt.blockNumber}.`);
