import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runPreflight } from './demo-preflight.mjs';

const deployment = { chainId: 31337, address: '0x' + '1'.repeat(40) };
const mockFetch = (behavior = {}) => async (url, init) => {
  const uri = String(url);
  if (uri.endsWith('/api/health')) return Response.json({ ready: true, mongo: true, blockchain: true });
  if (uri.endsWith('/api/config')) return Response.json({ deployment });
  if (uri.endsWith('5173')) return new Response('<!doctype html><html></html>', { headers: { 'content-type': 'text/html' } });
  const data = JSON.parse(init.body);
  if (data.method === 'eth_chainId') return Response.json({ jsonrpc: '2.0', id: 1, result: behavior.chainId ?? '0x7a69' });
  if (data.method === 'eth_getCode') return Response.json({ jsonrpc: '2.0', id: 1, result: behavior.noCode ? '0x' : '0x6001600055' });
  throw new Error('Unexpected request');
};

describe('demo preflight read-only smoke checks', () => {
  it('accepts healthy local services with the deployed contract', async () => {
    const result = await runPreflight({}, mockFetch());
    assert.equal(result.ok, true);
    assert.equal(result.checks.length, 4);
  });
  it('rejects mismatched chain ID and missing bytecode', async () => {
    const wrongChain = await runPreflight({}, mockFetch({ chainId: '0x1' }));
    assert.equal(wrongChain.ok, false);
    assert.match(wrongChain.checks.at(-1).detail, /chain 1/i);
    const missingContract = await runPreflight({}, mockFetch({ noCode: true }));
    assert.equal(missingContract.ok, false);
    assert.match(missingContract.checks.at(-1).detail, /bytecode/i);
  });
});
