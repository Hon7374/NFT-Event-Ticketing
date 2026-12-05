import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { z } from 'zod';
import { recordJobStatus } from './job-status.js';
import { openBackup } from './backup-store.js';
import { selectRetainedBackups, type VerifiedBackup } from './backup-retention.js';
import { acquireBackupLock, recoverBackupLock } from './backup-lock.js';

const execute = promisify(execFile);
const format = z.object({ id: z.uuid(), createdAt: z.iso.datetime(), keyId: z.string().regex(/^[a-z0-9-]{1,64}$/i),
  scope: z.string().min(1).max(256), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
const [directory, expectedScope, intervalArg] = process.argv.slice(2);
if (directory === '--recover-lock') {
  if (!expectedScope || !isAbsolute(expectedScope) || intervalArg !== undefined) throw new Error('Provide one absolute spool directory.');
  console.log(JSON.stringify(await recoverBackupLock(expectedScope)));
  process.exit(0);
}
const configuredKeyId = process.env.NFTICKET_BACKUP_KEY_ID;
const keyPath = process.env.NFTICKET_BACKUP_KEY_FILE;
const interval = intervalArg === undefined ? 0 : Number(intervalArg);
if (!directory || !isAbsolute(directory) || !expectedScope || !configuredKeyId || !/^[a-z0-9-]{1,64}$/i.test(configuredKeyId) ||
    !keyPath || !isAbsolute(keyPath) || process.env.NFTICKET_BACKUP_KEY !== undefined ||
    !Number.isInteger(interval) || (intervalArg !== undefined && (interval < 60 || interval > 86400))) {
  throw new Error('Usage: node --import tsx scripts/backup-job.ts <absolute-spool> <expected-scope> [interval-seconds 60..86400]. Set a mounted key file and a nonsecret key ID.');
}
const spool = directory;
const keyId = configuredKeyId;
const scope = expectedScope;
const quarantine = process.env.NFTICKET_BACKUP_RETENTION === 'quarantine';
const scheduling = new AbortController();
process.once('SIGINT', () => scheduling.abort());
process.once('SIGTERM', () => scheduling.abort());

async function listVerified(checkChecksum = false) {
  const rows: VerifiedBackup[] = [];
  for (const entry of await readdir(spool, { withFileTypes: true })) {
    if (!entry.isDirectory() || !z.uuid().safeParse(entry.name).success) continue;
    const manifest = format.parse(JSON.parse(await readFile(join(spool, entry.name, 'verified.json'), 'utf8')));
    if (manifest.id !== entry.name || manifest.scope !== scope) throw new Error('Spool manifest scope or ID mismatch.');
    if (checkChecksum) {
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(join(spool, entry.name, 'snapshot.enc'))) hash.update(chunk);
      if (hash.digest('hex') !== manifest.sha256) throw new Error('Retention inventory contains a damaged snapshot.');
    }
    rows.push(manifest);
  }
  return rows;
}

async function scheduledBackup() {
  await mkdir(spool, { recursive: true });
  const release = await acquireBackupLock(spool);
  if (!release) {
    console.log(JSON.stringify({ status: 'skipped-lock', timestamp: new Date().toISOString() }));
    return;
  }
  try {
    await listVerified(); // Refuse a spool from another deployment before writing.
    for (let attempt = 1; ; attempt++) {
      const pending = await mkdtemp(join(spool, '.pending-'));
      const file = join(pending, 'snapshot.enc');
      try {
        await execute(process.execPath, ['--import', 'tsx', 'scripts/backup.ts', file], {
          timeout: 5 * 60_000, windowsHide: true, env: { ...process.env, NFTICKET_BACKUP_EXPECTED_SCOPE: scope },
        });
        const verified = await openBackup(file, scope);
        const id = randomUUID();
        await writeFile(join(pending, 'verified.json'), JSON.stringify({ id, createdAt: verified.header.createdAt,
          keyId, scope, sha256: verified.sha256 }), { flag: 'wx', mode: 0o600 });
        await rename(pending, join(spool, id));
        break;
      } catch {
        console.error(JSON.stringify({ status: 'backup-attempt-failed', attempt, timestamp: new Date().toISOString() }));
        if (attempt === 3 || scheduling.signal.aborted) throw new Error('Backup did not verify.');
        await delay(1000 * attempt);
      }
    }
    const inventory = await listVerified(quarantine);
    const plan = selectRetainedBackups(inventory, new Date());
    const minimum = new Set([...inventory].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 2).map(row => row.id));
    const eligible = plan.expired.filter(row => !minimum.has(row.id));
    const quarantined: string[] = [];
    for (const row of quarantine ? eligible : []) {
      await rename(join(spool, row.id), join(spool, `.expired-${row.id}`));
      quarantined.push(row.id);
    }
    await recordJobStatus(join(spool, '.status.json'), scope, 'success');
    console.log(JSON.stringify({ status: 'verified', timestamp: new Date().toISOString(), keyId,
      retained: inventory.filter(row => !eligible.some(candidate => candidate.id === row.id)).map(row => row.id),
      expired: eligible.map(row => row.id), quarantined }));
  } catch (error) {
    await recordJobStatus(join(spool, '.status.json'), scope, 'failed');
    throw error;
  } finally {
    await release();
  }
}

do {
  try { await scheduledBackup(); process.exitCode = 0; }
  catch {
    process.exitCode = 1;
    console.error(JSON.stringify({ status: 'backup-job-failed', timestamp: new Date().toISOString() }));
  }
  if (!interval || scheduling.signal.aborted) break;
  await delay(interval * 1000, undefined, { signal: scheduling.signal }).catch(error => {
    if (!scheduling.signal.aborted) throw error;
  });
} while (!scheduling.signal.aborted);
