import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import request from 'supertest';
import mongoose from 'mongoose';
import type { JsonRpcSigner } from 'ethers';
import { checkinTypes, proofDomain } from '@nfticket/shared';
import { createApp } from '../apps/api/src/app.js';
import type { ChainService } from '../apps/api/src/services/chain.js';
import { setTimeout as delay } from 'node:timers/promises';

export async function measureLoad(chain: ChainService, admin: JsonRpcSigner, buyer: JsonRpcSigner, staff: JsonRpcSigner,
  count: number, directory: string, label: string) {
  const levels = (process.env.NFTICKET_BENCH_CONCURRENCY ?? '1,5,10,25,50').split(',').map(Number);
  const minSamples = Number(process.env.NFTICKET_BENCH_SAMPLES ?? 20);
  const profile = process.env.NFTICKET_BENCH_PROFILE ?? 'load';
  assert.ok(['load', 'stress', 'spike', 'soak'].includes(profile));
  assert.ok(levels.every(n => Number.isInteger(n) && n >= 1 && n <= 100));
  assert.ok(Number.isInteger(minSamples) && minSamples >= 10 && minSamples <= 200);
  const initial = createApp(chain);
  await initial.indexer.sync();
  async function login(signer: JsonRpcSigner) {
    const address = await signer.getAddress();
    const nonce = (await request(initial.app).post('/api/auth/nonce').send({ address }).expect(200)).body;
    const signature = await signer.signMessage(nonce.message);
    const verified = await request(initial.app).post('/api/auth/verify').send({ address, signature, nonce: nonce.nonce }).expect(200);
    return String(verified.headers['set-cookie']![0]).split(';')[0]!;
  }
  const staffCookie = await login(staff), adminCookie = await login(admin);
  const owner = await buyer.getAddress();
  const cases = [
    { name: 'page', path: '/events?limit=5' }, { name: 'search', path: '/events?search=benchmark%201' },
    { name: 'filter', path: '/events?status=open' }, { name: 'event', path: '/events/1' },
    { name: 'wallet', path: '/tickets/owner/' + owner }, { name: 'nft', path: '/tickets/1' },
    { name: 'dashboard', path: '/statistics/overview', cookie: adminCookie },
    { name: 'staff', path: '/events?staff=true', cookie: staffCookie },
    { name: 'verify', path: '/checkin/verify', cookie: staffCookie },
    { name: 'history', path: '/checkin/history?eventId=1', cookie: staffCookie },
    { name: 'health', path: '/health' },
    ...(chain.isV2 ? [{ name: 'escrow', path: '/events/1/financials' }] : []),
  ];
  let rpc = 0, queries = 0;
  const onRpc = (event: {action: string; payload?: unknown}) => {
    if (event.action === 'sendRpcPayload') rpc += Array.isArray(event.payload) ? event.payload.length : 1;
  };
  await chain.provider.on('debug', onRpc);
  mongoose.set('debug', () => { queries++; });
  const rows = [];
  try {
    const selected = process.env.NFTICKET_BENCH_WORKLOADS?.split(',');
    for (const spec of cases.filter(item => !selected || selected.includes(item.name))) for (const concurrency of levels) {
      const app = createApp(chain).app;
      const message = { tokenId: '1', eventId: '1', nonce: '0', deadline: Math.max(Math.floor(Date.now()/1000), await chain.now()) + 100 };
      const proof = { ...message, version: 1, chainId: 31337, contract: chain.deployment.address,
        signature: await buyer.signTypedData(proofDomain(31337, chain.deployment.address), checkinTypes, message) };
      function send() {
        const path = '/api' + spec.path;
        const call = spec.name === 'verify' ? request(app).post(path).send({ eventId: '1', proof }) : request(app).get(path);
        if (spec.cookie) call.set('Cookie', spec.cookie);
        return call.timeout({ deadline: 30000 });
      }
      await send().expect(200);
      if (profile === 'soak') {
        const seconds = Number(process.env.NFTICKET_BENCH_SOAK_SECONDS ?? 1800);
        assert.ok(Number.isInteger(seconds) && seconds >= 30 && seconds <= 7200);
        const started = performance.now();
        const samples = [];
        const memory = [];
        while (performance.now() - started < seconds * 1000) {
          const at = performance.now();
          try { const result = await send(); samples.push({ ms: performance.now() - at, status: result.status }); }
          catch { samples.push({ ms: performance.now() - at, status: 0 }); }
          if (samples.length % 15 === 1) memory.push({ elapsedMs: performance.now() - started, ...process.memoryUsage() });
          await delay(Math.max(0, 1000 - (performance.now() - at)));
        }
        const errors = samples.filter(sample => sample.status !== 200).length;
        rows.push({ profile, workload: spec.name, concurrency: 1, durationMs: performance.now() - started, seconds, samples, memory, errors });
        continue;
      }
      for (let round = 1; round <= 2; round++) {
        const samples: Array<{ ms: number; status: number; timeout: boolean }> = [];
        const total = Math.max(concurrency, minSamples);
        let next = 0;
        rpc = 0; queries = 0;
        const cpu = process.cpuUsage(), start = performance.now();
        async function worker() {
          while (next++ < total) {
            const at = performance.now();
            try { const response = await send(); samples.push({ ms: performance.now()-at, status: response.status, timeout: false }); }
            catch (err) { samples.push({ ms: performance.now()-at, status: 0, timeout: Boolean((err as {timeout?:number}).timeout) }); }
          }
        }
        await Promise.all(Array.from({length: concurrency}, worker));
        const elapsed = performance.now() - start;
        const sorted = samples.map(s => s.ms).sort((a,b) => a-b);
        const percentile = (p: number) => sorted[Math.ceil(total*p)-1];
        rows.push({ workload: spec.name, round, concurrency, samples, p50: percentile(.50), p95: percentile(.95),
          p99: samples.length >= 100 ? percentile(.99) : null, averageMs: sorted.reduce((a,b) => a+b,0)/total,
          requestsPerSecond: total*1000/elapsed, errors: samples.filter(s => s.status!==200).length,
          rateLimited: samples.filter(s=>s.status===429).length, timeouts: samples.filter(s=>s.timeout).length,
          rpc, queries, cpuMicros: process.cpuUsage(cpu), rssBytes: process.memoryUsage().rss });
      }
      if (profile === 'stress' || profile === 'spike') {
        // Recovery uses the same application and its ordinary limiter window.
        await delay(61_000);
        const start = performance.now();
        const recovered = await send();
        rows.push({ profile, workload: spec.name, concurrency, recoveryStatus: recovered.status, recoveryProbeMs: performance.now() - start, errors: recovered.status === 200 ? 0 : 1 });
      }
    }
  } finally {
    mongoose.set('debug', false);
    await chain.provider.off('debug', onRpc);
    await writeFile(resolve(directory, 'load-'+label+'.json'), JSON.stringify({ count, levels, minSamples, profile, rounds: 2, warmups: 1,
      environment: 'Isolated real EVM/Mongo; fresh app limiter per workload and level, production default limit; rates count HTTP requests', rows }));
  }
  assert.ok(rows.every(row => row.errors === ((profile === 'stress' || profile === 'spike') && 'rateLimited' in row ? row.rateLimited : 0)),
    'Load measurements include unexpected unsuccessful responses');
}
