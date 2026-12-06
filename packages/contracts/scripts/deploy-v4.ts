import hre from 'hardhat';
import type {} from '@nomicfoundation/hardhat-ethers';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deployLocalDisputeSafe } from './local-safe.js';
import { requireLocalDeployment } from './require-local-deployment.js';

const { ethers } = hre;
const base = new URL('../../../.local/', import.meta.url);
const filename = process.env.DEPLOYMENT_FILE ? resolve(process.env.DEPLOYMENT_FILE) : fileURLToPath(new URL('deployment-v4.json', base));
const instanceId = await requireLocalDeployment(hre);
try {
  await access(filename);
  throw new Error('V4 deployment manifest already exists. Use a fresh sandbox.');
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

const [admin, , , , , , firstOwner, secondOwner, thirdOwner] = await ethers.getSigners();
if (!admin || !firstOwner || !secondOwner || !thirdOwner) throw new Error('Missing isolated Hardhat test accounts.');
const court = await deployLocalDisputeSafe(admin, [firstOwner.address, secondOwner.address, thirdOwner.address]);
const courtAddress = await court.getAddress();
const ticket = await ethers.deployContract('EventTicketNFTV4', [admin.address, courtAddress]);
const receipt = await ticket.deploymentTransaction()?.wait();
const genesis = await ethers.provider.getBlock(0);
if (receipt?.status !== 1 || !genesis?.hash) throw new Error('Unable to verify the local V4 deployment.');
const address = await ticket.getAddress();
const code = await ethers.provider.getCode(address);
await mkdir(dirname(filename), { recursive: true });
await writeFile(filename, JSON.stringify({
  version: 4, address, court: courtAddress, chainId: 31337, instanceId,
  genesisHash: genesis.hash, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash,
  transactionHash: receipt.hash, runtimeCodeHash: ethers.keccak256(code), admin: admin.address,
  name: 'NFTicket V4 / Hardhat Local', explorer: null,
}, null, 2) + '\n', { flag: 'wx' });
console.log(`Sandbox V4 and Safe 2/3 deployed at ${address} and ${courtAddress}.`);
