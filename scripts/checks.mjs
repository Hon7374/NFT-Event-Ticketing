import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

if (!process.env.npm_execpath) throw Error('Run through npm run verify:record.');
const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
const directory = resolve(process.env.NFTICKET_EVIDENCE_DIR ?? `docs/evidence/runs/${stamp}`);
await mkdir(directory, { recursive: true });
const browserOnly = process.argv.includes('--browser-only');
const checks = browserOnly ? [['build', ['run', 'build']], ['browser-dev', ['run', 'test:browser']], ['browser-production', ['run', 'test:browser', '--', '--built']]] : [
  ['compile', ['run', 'compile']], ['typecheck', ['run', 'typecheck']], ['lint', ['run', 'lint']],
  ['contract', ['run', 'test', '-w', '@nfticket/contracts']], ['api', ['run', 'test', '-w', '@nfticket/api']],
  ['frontend', ['run', 'test:unit', '-w', '@nfticket/web']], ['preflight-unit', ['run', 'demo:check:test']],
  ['release-unit', ['run', 'test:release']], ['build', ['run', 'build']],
  ['browser-dev', ['run', 'test:browser']], ['browser-production', ['run', 'test:browser', '--', '--built', '--evidence', '--performance=after']],
  ...(!process.argv.includes('--skip-live') ? [['demo-preflight', ['run', 'demo:check']]] : []),
];
const results = [];
for (const [name, args] of checks) {
  const startedAt = new Date().toISOString();
  let output = '';
  const child = spawn(process.execPath, [process.env.npm_execpath, ...args], { cwd: resolve('.'), windowsHide: true,
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', NFTICKET_EVIDENCE_DIR: directory } });
  const collect = chunk => { output += chunk; process.stdout.write(chunk); };
  child.stdout.on('data', collect); child.stderr.on('data', collect);
  const exitCode = await new Promise((done, fail) => { child.once('error', fail); child.once('close', code => done(code ?? 1)); });
  const log = `${name}-${stamp}.txt`;
  await writeFile(resolve(directory, log), output);
  const count = output.match(/(\d+) passing/)?.[1] ?? output.match(/(?:ℹ|#) pass (\d+)/)?.[1]
    ?? (name.startsWith('browser') ? String((output.match(/^PASS /gm) ?? []).length) : output.match(/Ran (\d+) tests?/)?.[1]);
  results.push({ name, command: `npm ${args.join(' ')}`, cwd: resolve('.'), startedAt, endedAt: new Date().toISOString(), exitCode,
    status: exitCode === 0 ? 'PASS' : 'FAIL', log, logSha256: createHash('sha256').update(output).digest('hex'), ...(count ? { passed: Number(count) } : {}) });
  await writeFile(resolve(directory, `checks-${stamp}.json`), JSON.stringify({ node: process.version, results, complete: results.length === checks.length && results.every(result => result.exitCode === 0) }, null, 2));
  if (exitCode !== 0) { process.exitCode = exitCode; break; }
}
