import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { keccak256 } from 'ethers';

const require = createRequire(import.meta.url);
const [operation, output] = process.argv.slice(2);
if (!['freeze', 'check'].includes(operation) || !output) throw new Error('Usage: node scripts/v631-fingerprint.mjs <freeze|check> <file>');
const sha = data => createHash('sha256').update(data).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const frozen = operation === 'check' ? JSON.parse(readFileSync(output, 'utf8')) : null;
const scopes = ['runtime','dependencies','harness','infrastructure','packaging'];
let repositoryRoot;
try { repositoryRoot = realpathSync(git('rev-parse', '--show-toplevel').trim()); } catch { /* Extracted source has no Git metadata. */ }
const repository = repositoryRoot === realpathSync(process.cwd());
if (operation === 'freeze' && !repository) throw new Error('Freeze requires the candidate repository root.');
const inputPaths = repository ? git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean) :
  scopes.flatMap(name => frozen[name].files.map(file => file.path));
for (const path of inputPaths) {
  if (typeof path !== 'string' || !path || /[\\:\0]/.test(path) || path.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Invalid fingerprint input path');
  }
}
const paths = [...new Set(inputPaths)].sort();
const scope = include => {
  const files = paths.filter(include).map(path => ({ path, sha256: sha(readFileSync(path)) }));
  return { sha256: sha(files.map(file => file.path + '\0' + file.sha256 + '\n').join('')), files };
};
const contractNames = ['EventTicketNFT', 'EventTicketNFTV2', 'EventTicketNFTV3', 'EventTicketNFTV4'];
const contracts = Object.fromEntries(contractNames.map(name => {
  const path = `packages/contracts/contracts/${name}.sol`;
  const artifact = JSON.parse(readFileSync(`packages/contracts/artifacts/contracts/${name}.sol/${name}.json`));
  return [name, { sourceSha256: sha(readFileSync(path)), abiSha256: sha(JSON.stringify(artifact.abi)),
    creationBytecodeKeccak256: keccak256(artifact.bytecode), runtimeTemplateKeccak256: keccak256(artifact.deployedBytecode) }];
}));
const safeFile = require.resolve('@safe-global/safe-smart-account/build/artifacts/contracts/Safe.sol/Safe.json');
const safe = JSON.parse(readFileSync(safeFile));
const record = {
  format: 1, revision: repository ? git('rev-parse', 'HEAD').trim() : frozen.revision, capturedAt: new Date().toISOString(),
  algorithm: 'SHA-256 of raw file bytes. Scope hash over sorted POSIX path + NUL + lowercase hex SHA-256 + LF. Bytecode uses Keccak-256.',
  runtime: scope(path => /^(?:apps\/(?:api|web)\/(?:src|public)\/|packages\/shared\/src\/|packages\/contracts\/(?:contracts|scripts)\/)/.test(path) ||
    /^(?:\.env\.example|scripts\/(?:start-local|start-lock)\.mjs|scripts\/(?:seed|local|mongo|backup|backup-job|backup-lock|backup-retention|job-status|restore|backup-store)\.ts)$/.test(path)),
  dependencies: scope(path => /(?:^|\/)(?:package(?:-lock)?\.json|\.npmrc)$/.test(path)),
  harness: scope(path => /^(?:tests\/|(?:apps\/(?:api|web)|packages\/contracts)\/test\/|foundry\.toml$|scripts\/(?:browser|integration|benchmark|load-benchmark|v6-evidence|v631-))/.test(path)),
  infrastructure: scope(path => /^(?:infra\/|docker-compose\.yml$|\.github\/)/.test(path)),
  packaging: scope(path => /^scripts\/(?:handoff|release)[\w-]*\.py$/.test(path)),
  contracts,
  financialCoreSha256: sha(readFileSync('packages/contracts/contracts/prototype/EventTicketDisputePrototype.sol')),
  safe: { packageArtifactSha256: sha(readFileSync(safeFile)), runtimeKeccak256: keccak256(safe.deployedBytecode) },
};
if (operation === 'freeze') writeFileSync(output, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' });
else {
  for (const key of scopes) {
    if (frozen[key].sha256 !== record[key].sha256) throw new Error(`${key} does not match the frozen file set`);
  }
  for (const key of ['contracts','financialCoreSha256','safe']) {
    if (JSON.stringify(frozen[key]) !== JSON.stringify(record[key])) throw new Error(`${key} fingerprint mismatch`);
  }
  console.log('PASS candidate scope hashes, contract artifacts, financial core and Safe');
}
