import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const [directory, scanner, ...targets] = process.argv.slice(2);
const native = process.env.NFTICKET_TRIVY_BINARY;
const cached = process.env.NFTICKET_TRIVY_USE_CACHED_DB === '1';
if (!directory || !(scanner?.match(/^.+@sha256:[a-f0-9]{64}$/) || scanner === 'native' && native) || targets.length === 0) {
  throw new Error('Usage: node scripts/v62-scan-images.mjs <new-directory> <trivy-image@sha256:digest|native> <name=image>...');
}
const images = targets.map(target => {
  const match = /^([a-z0-9][a-z0-9-]*)=(\S+)$/.exec(target);
  if (!match) throw new Error('Each target must be name=image');
  return { name: match[1], reference: match[2] };
});
if (new Set(images.map(image => image.name)).size !== images.length) throw new Error('Duplicate target name');

const output = resolve(directory);
await mkdir(output);
const archive = join(output, 'archives');
await mkdir(archive);
const commands = [];

async function hashFile(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function run(name, args, command = 'docker') {
  const startedAt = new Date();
  const child = spawnSync(command, args, {
    encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024, timeout: 10 * 60_000,
  });
  const endedAt = new Date();
  const logs = {};
  for (const [stream, body] of Object.entries({ stdout: child.stdout, stderr: (child.stderr ?? '') + (child.error?.message ?? '') })) {
    const file = `${name}.${stream}.log`;
    await writeFile(join(output, file), body ?? '');
    logs[stream] = { file, sha256: await hashFile(join(output, file)) };
  }
  commands.push({ command: [command, ...args], cwd: process.cwd(), startedAt, endedAt, durationMs: endedAt - startedAt, exitCode: child.status, signal: child.signal, logs });
  await writeFile(join(output, 'commands.json'), JSON.stringify(commands, null, 2) + '\n');
  return child;
}

const mount = `type=bind,source=${output},target=/evidence`;
const useNative = scanner === 'native';
const trivyPath = path => useNative ? join(output, path) : `/evidence/${path}`;
const cache = useNative ? resolve(process.env.NFTICKET_TRIVY_CACHE_DIR ?? join(output, 'trivy-cache')) : '/evidence/trivy-cache';
const runTrivy = (name, args) => useNative
  ? run(name, ['--cache-dir', cache, ...args], resolve(native))
  : run(name, ['run', '--rm', '--mount', mount, scanner, '--cache-dir', cache, ...args]);
const docker = await run('docker-version', ['version']);
if (docker.status !== 0) throw new Error('Docker unavailable. See command logs.');
const version = await runTrivy('scanner-version', ['--version']);
if (version.status !== 0) throw new Error('Trivy unavailable. See command logs.');
if (!cached) {
  const db = await runTrivy('database', ['image', '--download-db-only']);
  if (db.status !== 0) throw new Error('Trivy database unavailable. See command logs.');
}

const summary = [];
for (const { name, reference } of images) {
  const inspected = await run(`${name}-inspect`, ['image', 'inspect', reference]);
  if (inspected.status !== 0) throw new Error(`Image unavailable: ${reference}`);
  const [image] = JSON.parse(inspected.stdout);
  const tar = join(archive, `${name}.tar`);
  const saved = await run(`${name}-save`, ['image', 'save', '-o', tar, image.Id]);
  if (saved.status !== 0) throw new Error(`Could not save ${reference}`);
  const common = ['image', '--input', trivyPath(`archives/${name}.tar`), '--skip-db-update', '--timeout', '5m'];
  const scan = await runTrivy(`${name}-scan`, [...common, '--scanners', 'vuln,secret', '--format', 'json', '--output', trivyPath(`${name}.json`)]);
  const sbom = await runTrivy(`${name}-sbom`, [...common, '--format', 'cyclonedx', '--output', trivyPath(`${name}.cdx.json`)]);
  if (scan.status !== 0 || sbom.status !== 0) throw new Error(`Scan or SBOM failed for ${reference}`);
  const report = JSON.parse(await readFile(join(output, `${name}.json`), 'utf8'));
  const entries = report.Results ?? [];
  const vulnerabilities = entries.flatMap(entry => entry.Vulnerabilities ?? []);
  summary.push({
    name, reference, id: image.Id, digests: image.RepoDigests, platform: `${image.Os}/${image.Architecture}`,
    archiveSha256: await hashFile(tar), reportSha256: await hashFile(join(output, `${name}.json`)),
    sbomSha256: await hashFile(join(output, `${name}.cdx.json`)),
    critical: vulnerabilities.filter(item => item.Severity === 'CRITICAL').length,
    high: vulnerabilities.filter(item => item.Severity === 'HIGH').length,
    secrets: entries.reduce((count, entry) => count + (entry.Secrets?.length ?? 0), 0),
  });
  await writeFile(join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
}
await runTrivy('scanner-database-version', ['--version']);
if (summary.some(image => image.critical || image.high || image.secrets)) process.exitCode = 2;
