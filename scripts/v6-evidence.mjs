import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const [directory, profile = 'regression'] = process.argv.slice(2);
if (!directory) throw new Error('Usage: node scripts/v6-evidence.mjs <evidence-directory> [install|regression|toolchain|browser|build|audit|deployment]');
const evidence = resolve(directory);
mkdirSync(evidence, { recursive: true });
const manifest = join(evidence, `${profile}-commands.json`);
if (existsSync(manifest)) throw new Error('Choose a new evidence directory for each run');

const cwd = process.cwd();
const npm = process.platform === 'win32'
  ? join(process.execPath, '..', 'node_modules', 'npm', 'bin', 'npm-cli.js')
  : null;
const npmProgram = npm && existsSync(npm) ? process.execPath : 'npm';
const npmPrefix = npmProgram === process.execPath ? [npm] : [];
const env = { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' };
const sha = data => createHash('sha256').update(data).digest('hex');
const fileHash = file => existsSync(file) ? sha(readFileSync(file)) : null;
const exclude = new Set(['docs', '.archify', 'node_modules', '.git', '.cache', '.local', '.agents', 'dist-submission', 'dist', 'artifacts', 'cache', 'types', 'coverage', '__pycache__',
  'RELEASE_FREEZE_V6_1.json', 'SUBMISSION-SOURCE_MANIFEST_V6.1.json', 'DEMO_MANIFEST_V6.1.json']);

function sources(path) {
  return readdirSync(path, { withFileTypes: true }).flatMap(entry => {
    const child = join(path, entry.name);
    if (entry.isDirectory() && !exclude.has(entry.name)) return sources(child);
    if (entry.isFile() && !exclude.has(entry.name) && !/^RELEASE_FREEZE_/.test(entry.name) && !/^\.env($|\.(?!example$))/.test(entry.name)) return [child];
    return [];
  });
}

const candidatePath = process.env.NFTICKET_CANDIDATE_RECORD;
const candidate = candidatePath ? JSON.parse(readFileSync(candidatePath, 'utf8')) : null;
if (candidate) {
  const checked = spawnSync(process.execPath, ['scripts/v631-fingerprint.mjs', 'check', candidatePath], { cwd, env, encoding: 'utf8' });
  if (checked.status !== 0) throw new Error(checked.stderr || 'Candidate verification failed before running evidence commands.');
}

function fingerprints() {
  const files = Object.fromEntries(sources(cwd).sort().map(path => [relative(cwd, path).replaceAll('\\', '/'), fileHash(path)]));
  const testHarness = Object.fromEntries(Object.entries(files).filter(([name]) => /(?:\btest\/|\btest[.-]|^(?:scripts|tests)\/|^foundry\.toml$)/.test(name)));
  return {
    runtimeSource: sha(JSON.stringify(files)),
    dependencies: files['package-lock.json'],
    contract: files['packages/contracts/contracts/EventTicketNFT.sol'],
    contractV2: files['packages/contracts/contracts/EventTicketNFTV2.sol'] ?? null,
    contractV4: files['packages/contracts/contracts/EventTicketNFTV4.sol'] ?? null,
    canonicalCandidate: candidate ? { runtime: candidate.runtime.sha256, dependencies: candidate.dependencies.sha256,
      harness: candidate.harness.sha256, infrastructure: candidate.infrastructure.sha256,
      packaging: candidate.packaging.sha256, v4: candidate.contracts.EventTicketNFTV4.sourceSha256 } : null,
    contractV3: files['packages/contracts/contracts/EventTicketNFTV3.sol'] ?? null,
    disputePrototype: files['packages/contracts/contracts/prototype/EventTicketDisputePrototype.sol'] ?? null,
    databaseSchema: files['apps/api/src/models/index.ts'] ?? null,
    compilerConfiguration: files['packages/contracts/hardhat.config.ts'] ?? files['packages/contracts/hardhat.config.cjs'],
    testHarness: sha(JSON.stringify(testHarness)),
  };
}

const audits = [
  ['audit-full', ['audit', '--json']], ['audit-production', ['audit', '--omit=dev', '--json']],
  ['dependency-tree', ['ls', '--all', '--json']], ['explain-hardhat', ['explain', 'hardhat', '--json']],
  ['explain-zod', ['explain', 'zod', '--json']],
  ...['ws', 'serialize-javascript', 'tmp'].map(name => [`explain-${name}`, ['explain', name, '--json']]),
];
const profiles = {
  install: [['npm-ci', ['ci', '--fetch-retries=2', '--fetch-timeout=90000', '--maxsockets=4']]],
  build: [['build', ['run', 'build']]],
  deployment: [['deploy-smoke', ['exec', '--', 'tsx', 'scripts/v6-deploy-smoke.ts']]],
  audit: audits,
  toolchain: [
    ['compile', ['run', 'compile']], ['contract', ['run', 'test', '-w', '@nfticket/contracts']],
    ['typecheck', ['run', 'typecheck']], ['lint', ['run', 'lint']], ['integration', ['run', 'test:integration']],
  ],
  browser: [['browser-dev', ['run', 'test:browser']], ['browser-built', ['run', 'test:browser:build']]],
  regression: [
    ['compile', ['run', 'compile']], ['typecheck', ['run', 'typecheck']], ['lint', ['run', 'lint']],
    ['test', ['test']], ['build', ['run', 'build']], ['integration', ['run', 'test:integration']],
    ['browser-dev', ['run', 'test:browser']], ['browser-built', ['run', 'test:browser:build']],
    ...(JSON.parse(readFileSync('package.json', 'utf8')).scripts['test:browser:v2'] ? [['browser-v2', ['run', 'test:browser:v2']]] : []),
    ...(JSON.parse(readFileSync('package.json', 'utf8')).scripts['test:browser:v4'] ? [['browser-v4', ['run', 'test:browser:v4']]] : []),
    ['release', ['run', 'test:release']], ['preflight', ['run', 'demo:check:test']],
  ],
};
if (!Object.hasOwn(profiles, profile)) throw new Error(`Unknown profile: ${profile}`);
const npmVersion = spawnSync(npmProgram, [...npmPrefix, '--version'], { encoding: 'utf8', env }).stdout?.trim();
const environment = { node: process.version, npm: npmVersion, platform: process.platform, arch: process.arch,
  hardhat: JSON.parse(readFileSync('packages/contracts/package.json', 'utf8')).devDependencies.hardhat,
  mongoSystemBinarySha256: process.env.MONGOMS_SYSTEM_BINARY ? fileHash(process.env.MONGOMS_SYSTEM_BINARY) : null,
  usedSystemCertificateStore: process.env.NODE_USE_SYSTEM_CA === '1' };
const results = [];
for (const [name, args] of profiles[profile]) {
  const startedAt = new Date();
  const source = fingerprints();
  const child = spawnSync(npmProgram, [...npmPrefix, ...args], {
    cwd, env, windowsHide: true, maxBuffer: 32 * 1024 * 1024, timeout: 540_000, encoding: 'utf8',
  });
  const output = { stdout: child.stdout ?? '', stderr: (child.stderr ?? '') + (child.error ? `\n${child.error.message}\n` : '') };
  const endedAt = new Date();
  const logs = Object.fromEntries(Object.entries(output).map(([stream, content]) => {
    const file = `${name}.${stream}.log`;
    writeFileSync(join(evidence, file), content, { flag: 'wx' });
    return [stream, { file, bytes: Buffer.byteLength(content), sha256: sha(content) }];
  }));
  results.push({ name, command: ['npm', ...args], cwd, startedAt, endedAt, durationMs: endedAt - startedAt,
    exitCode: child.status, signal: child.signal, source, logs });
  writeFileSync(manifest, JSON.stringify({ environment, results }, null, 2) + '\n');
  console.log(`${name}: ${child.status ?? child.error?.code ?? child.signal}`);
  if (child.status !== 0) {
    for (const [stream, content] of Object.entries(output)) {
      if (content.trim()) console.error(`[${name}/${stream}]\n${content.slice(-8_000)}`);
    }
  }
}
if (results.some(result => result.exitCode !== 0)) process.exitCode = 1;
