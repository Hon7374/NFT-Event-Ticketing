import { Contract, getAddress } from 'ethers';
import { contractAbi } from '@nfticket/shared';
import { localContext } from './local.js';
const address = getAddress(process.argv[2] ?? '');
const { provider, deployment } = await localContext();
try {
  const admin = await provider.getSigner(0);
  const c = new Contract(deployment.address, contractAbi(deployment.version), admin);
  const tx = await c.getFunction('grantRole')(await c.getFunction('ORGANIZER_ROLE')(), address);
  const receipt = await tx.wait();
  if (!receipt || receipt.status !== 1) throw new Error('Role grant failed');
  console.log(`Organizer granted: ${address}; confirmed tx ${receipt.hash}`);
} finally { provider.destroy(); }
