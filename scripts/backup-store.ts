import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { z } from 'zod';

const maxBytes = 64 * 1024 * 1024;
const envSchema = z.object({
  header: z.object({ version: z.literal(1), createdAt: z.iso.datetime(), scope: z.string().max(256), records: z.number().int().min(0) }).strict(),
  iv: z.string().regex(/^[0-9a-f]{24}$/), tag: z.string().regex(/^[0-9a-f]{32}$/), ciphertext: z.base64(),
}).strict();
type Header = z.infer<typeof envSchema>['header'];
const sha = (data: Buffer | string) => createHash('sha256').update(data).digest();

async function key() {
  const path = process.env.NFTICKET_BACKUP_KEY_FILE;
  const direct = process.env.NFTICKET_BACKUP_KEY;
  if (path && (!isAbsolute(path) || direct !== undefined)) throw new Error('Specify a single backup key source via an absolute mounted file or environment.');
  const value = path ? (await readFile(path, 'utf8').catch(() => '')).trimEnd() : direct;
  if (!value || !/^[a-fA-F0-9]{64}$/.test(value)) throw new Error('Backup key must be 32 bytes encoded in hex.');
  return Buffer.from(value, 'hex');
}

export async function saveBackup(file: string, header: Header, payload: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', await key(), iv);
  cipher.setAAD(Buffer.from(JSON.stringify(header)));
  const ciphertext = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const record = JSON.stringify({ header, iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex'), ciphertext: ciphertext.toString('base64') });
  if (Buffer.byteLength(record) > maxBytes) throw new Error('Encrypted backup exceeds the snapshot size limit.');
  const digest = sha(record).toString('hex');
  await writeFile(resolve(file), record, { flag: 'wx', mode: 0o600 });
  await writeFile(resolve(`${file}.sha256`), `${digest}\n`, { flag: 'wx', mode: 0o600 });
  return { ...header, sha256: digest };
}

export async function openBackup(file: string, requiredScope?: string) {
  if ((await stat(file)).size > maxBytes || (await stat(`${file}.sha256`)).size > 67) throw Error('Backup exceeds the size limit.');
  const raw = await readFile(file);
  const expected = (await readFile(`${file}.sha256`, 'utf8')).trim();
  if (!/^[a-f0-9]{64}$/.test(expected) || !timingSafeEqual(sha(raw), Buffer.from(expected, 'hex'))) throw Error('Backup checksum mismatch.');
  const safe = envSchema.safeParse(JSON.parse(raw.toString('utf8')));
  if (!safe.success) throw Error('Invalid encrypted backup format.');
  const { header, iv, tag, ciphertext } = safe.data;
  if (requiredScope && header.scope !== requiredScope) throw Error('Backup deployment scope mismatch.');
  const decipher = createDecipheriv('aes-256-gcm', await key(), Buffer.from(iv, 'hex'));
  decipher.setAAD(Buffer.from(JSON.stringify(header)));
  decipher.setAuthTag(Buffer.from(tag, 'hex'));
  const plaintext = Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
  return { header, plaintext, sha256: expected };
}
