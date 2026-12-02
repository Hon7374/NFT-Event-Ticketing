import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const [baseline, ...candidates] = process.argv.slice(2);
if (!baseline || candidates.length === 0) throw new Error('Usage: node scripts/v6-compare-artifacts.mjs <baseline> <candidate> [...]');
const hash = value => createHash('sha256').update(value).digest('hex');

function bytecode(value) {
  const binary = Buffer.from(value.slice(2), 'hex');
  const metadataStart = binary.length - 2 - binary.readUInt16BE(binary.length - 2);
  if (metadataStart < 0 || (binary[metadataStart] & 0xe0) !== 0xa0) throw Error('Expected Solidity CBOR metadata');
  return { fullHexSha256: hash(value), executableSha256: hash(binary.subarray(0, metadataStart)),
    metadataSha256: hash(binary.subarray(metadataStart)), bytes: binary.length };
}

function inspect(workspace) {
  const artifacts = resolve(workspace, 'packages/contracts/artifacts');
  const artifact = JSON.parse(readFileSync(resolve(artifacts, 'contracts/EventTicketNFT.sol/EventTicketNFT.json'), 'utf8'));
  const files = readdirSync(resolve(artifacts, 'build-info')).filter(file => file.endsWith('.json') && !file.endsWith('.output.json'));
  const build = files.map(file => JSON.parse(readFileSync(resolve(artifacts, 'build-info', file), 'utf8')))
    .find(info => Object.keys(info.input?.sources ?? {}).some(name => name.endsWith('/EventTicketNFT.sol')));
  if (!build) throw Error('Missing EventTicketNFT build info');
  const sourceName = Object.keys(build.input.sources).find(name => name.endsWith('/EventTicketNFT.sol'));
  const { evmVersion, optimizer, remappings = [] } = build.input.settings;
  return { workspace: resolve(workspace), solc: build.solcLongVersion, optimizer, evmVersion, remappings, sourceName,
    compiledSourceSha256: hash(build.input.sources[sourceName].content), abiSha256: hash(JSON.stringify(artifact.abi)),
    creation: bytecode(artifact.bytecode), runtime: bytecode(artifact.deployedBytecode),
    typedDataSourceSha256: hash(readFileSync(resolve(workspace, 'packages/shared/src/index.ts'), 'utf8').replaceAll('\r\n', '\n')) };
}

const reference = inspect(baseline);
const comparison = candidates.map(workspace => {
  const artifact = inspect(workspace);
  return { ...artifact, identicalAbi: artifact.abiSha256 === reference.abiSha256,
    identicalCompiler: artifact.solc === reference.solc && artifact.evmVersion === reference.evmVersion &&
      artifact.optimizer.enabled === reference.optimizer.enabled && artifact.optimizer.runs === reference.optimizer.runs,
    identicalExecutableBytecode: artifact.creation.executableSha256 === reference.creation.executableSha256 &&
      artifact.runtime.executableSha256 === reference.runtime.executableSha256,
    identicalFullBytecode: artifact.creation.fullHexSha256 === reference.creation.fullHexSha256 &&
      artifact.runtime.fullHexSha256 === reference.runtime.fullHexSha256,
    identicalTypedDataSource: artifact.typedDataSourceSha256 === reference.typedDataSourceSha256 };
});
console.log(JSON.stringify({ reference, comparison }, null, 2));
if (comparison.some(row => !row.identicalAbi || !row.identicalCompiler || !row.identicalExecutableBytecode || !row.identicalTypedDataSource)) process.exitCode = 1;
