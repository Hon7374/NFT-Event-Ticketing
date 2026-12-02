import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readEnvironment } from '../src/config/environment.js';
import { hashToken } from '../src/middlewares/auth.js';

const password = randomBytes(16).toString('hex');
const mongoUrl = new URL('mongodb://mongo.internal/nfticket');
mongoUrl.username = 'scoped';
mongoUrl.password = password;
const mongo = mongoUrl.toString();
const rpc = `https://rpc.example.test/${password}`;
const staging = {
  NODE_ENV: 'production', APP_ENV: 'staging', CHAIN_ID: '11155111',
  WEB_ORIGIN: 'https://staging.example.test', PUBLIC_API_URL: 'https://staging.example.test',
  MONGODB_URI: mongo, RPC_URL: rpc, SESSION_GENERATION: 'staging-1',
};

test('validates deployment environment and rejects local defaults for production', () => {
  assert.equal(readEnvironment({}).APP_ENV, 'development');
  assert.equal(readEnvironment({ NODE_ENV: 'test' }).APP_ENV, 'test');
  assert.equal(readEnvironment(staging).APP_ENV, 'staging');
  assert.throws(() => readEnvironment({ NODE_ENV: 'production' }), /CHAIN_ID.*MONGODB_URI.*RPC_URL.*SESSION_GENERATION/);
  assert.throws(() => readEnvironment({ ...staging, NODE_ENV: 'development' }), /APP_ENV.*NODE_ENV/);
  assert.throws(() => readEnvironment({ ...staging, CHAIN_ID: '31337' }), /CHAIN_ID/);
});

test('loads rotated file-mounted credentials and rejects double configuration without disclosing values', () => {
  const directory = mkdtempSync(join(tmpdir(), 'nfticket-env-'));
  try {
    const file = join(directory, 'mongo');
    const input = { ...staging, MONGODB_URI: undefined, MONGODB_URI_FILE: file };
    writeFileSync(file, `${mongo}\n`);
    assert.equal(readEnvironment(input).MONGODB_URI, mongo);
    const rotated = mongo.replace(password, randomBytes(16).toString('hex'));
    writeFileSync(file, rotated);
    assert.equal(readEnvironment(input).MONGODB_URI, rotated);
    const sanitized = (error: Error) => error.message === 'Invalid or missing API configuration: MONGODB_URI';
    assert.throws(() => readEnvironment({ ...input, MONGODB_URI: mongo }), sanitized);
    writeFileSync(file, `unexpected-format:${password}`);
    assert.throws(() => readEnvironment(input), sanitized);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('session rotation changes the stored lookup key with deterministic scope separation', () => {
  const token = randomBytes(32).toString('hex');
  assert.equal(hashToken(token, 'staging-1'), hashToken(token, 'staging-1'));
  assert.notEqual(hashToken(token, 'staging-1'), hashToken(token, 'staging-2'));
  assert.notEqual(hashToken(token, 'staging-1'), hashToken(token, 'production-1'));
});
