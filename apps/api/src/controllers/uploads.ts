import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RequestHandler } from 'express';
import { ApiError } from '../utils/errors.js';

const types = new Map([
  ['image/png', { extension: 'png', matches: (b: Buffer) => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) }],
  ['image/jpeg', { extension: 'jpg', matches: (b: Buffer) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff }],
  ['image/webp', { extension: 'webp', matches: (b: Buffer) => b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' }],
]);
const maxBytes = 5 * 1024 * 1024;

export function identifyImage(contentType: string, bytes: Buffer) {
  const format = types.get(contentType);
  return format?.matches(bytes) ? format : undefined;
}

export function uploadController(directory: string) {
  const upload: RequestHandler = async (req, res) => {
    const contentType = req.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase() ?? '';
    const type = types.get(contentType);
    const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!type) throw new ApiError(415, 'UNSUPPORTED_IMAGE', 'Chỉ nhận ảnh PNG, JPEG hoặc WebP.');
    if (bytes.length === 0 || bytes.length > maxBytes || !identifyImage(contentType, bytes)) throw new ApiError(400, 'INVALID_IMAGE', 'Ảnh không hợp lệ hoặc vượt quá 5 MiB.');
    const filename = `${randomUUID()}.${type.extension}`;
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, filename), bytes, { flag: 'wx', mode: 0o600 });
    res.status(201).json({ image: `/api/uploads/${filename}` });
  };

  const get: RequestHandler = (req, res, next) => {
    const filename = req.params.filename;
    if (typeof filename !== 'string' || !/^[0-9a-f-]{36}\.(png|jpg|webp)$/.test(filename)) { res.status(404).end(); return; }
    const contentType = filename.endsWith('.png') ? 'image/png' : filename.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    res.set({ 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.sendFile(join(directory, filename), error => { if (error && !res.headersSent) next(error); });
  };
  return { upload, get };
}
