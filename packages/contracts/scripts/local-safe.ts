import { createRequire } from 'node:module';
import { Contract, ContractFactory, ZeroAddress, type InterfaceAbi, type Signer } from 'ethers';

const require = createRequire(import.meta.url);
const artifacts = '@safe-global/safe-smart-account/build/artifacts/contracts';
type Artifact = { abi: InterfaceAbi; bytecode: string };
const safe: Artifact = require(artifacts + '/Safe.sol/Safe.json');
const factory: Artifact = require(artifacts + '/proxies/SafeProxyFactory.sol/SafeProxyFactory.json');

export async function deployLocalDisputeSafe(deployer: Signer, owners: readonly string[]) {
  if (owners.length !== 3 || new Set(owners.map(owner => owner.toLowerCase())).size !== 3) {
    throw new Error('The local dispute Safe requires three distinct test owners.');
  }
  const singleton = await new ContractFactory(safe.abi, safe.bytecode, deployer).deploy();
  const proxyFactory = await new ContractFactory(factory.abi, factory.bytecode, deployer).deploy();
  await Promise.all([singleton.waitForDeployment(), proxyFactory.waitForDeployment()]);
  const setup = singleton.interface.encodeFunctionData('setup', [
    owners, 2, ZeroAddress, '0x', ZeroAddress, ZeroAddress, 0, ZeroAddress,
  ]);
  const createProxy = proxyFactory.getFunction('createProxyWithNonce');
  const args = [await singleton.getAddress(), setup, 0] as const;
  const proxy = await createProxy.staticCall(...args) as string;
  const transaction = await createProxy(...args);
  await transaction.wait();
  return new Contract(proxy, safe.abi, deployer);
}
