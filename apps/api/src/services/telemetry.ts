import { randomUUID, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { RequestHandler } from 'express';
import mongoose from 'mongoose';
import type { ChainService } from './chain.js';
import type { Indexer } from './indexer.js';
import { env } from '../config/index.js';

const limits = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10];

export function telemetry(chain: ChainService, indexer: Indexer, extraMetrics = () => [] as string[]) {
  const series = new Map<number, number>();
  const buckets = limits.map(() => 0);
  const started = performance.eventLoopUtilization();
  let active = 0, count = 0, total = 0;
  const record: RequestHandler = (_req, res, next) => {
    const requestId = randomUUID();
    const start = performance.now();
    res.setHeader('X-Request-Id', requestId);
    active++;
    res.once('close', () => {
      const elapsed = (performance.now() - start) / 1000;
      const status = res.writableFinished ? res.statusCode : 499;
      active--;
      count++;
      total += elapsed;
      series.set(status, (series.get(status) ?? 0) + 1);
      for (const [index, limit] of limits.entries()) if (elapsed <= limit) buckets[index]!++;
      if (env.STRUCTURED_LOGGING) console.log(JSON.stringify({ service: 'nfticket-api', timestamp: new Date().toISOString(),
        severity: status >= 500 ? 'error' : status >= 400 ? 'warning' : 'info', requestId, status, durationMs: Math.round(elapsed * 1000) }));
    });
    next();
  };
  const scrape: RequestHandler = (req, res) => {
    const token = env.METRICS_TOKEN;
    if (!token) { res.sendStatus(404); return; }
    const provided = Buffer.from(req.get('authorization') ?? '');
    const expected = Buffer.from(`Bearer ${token}`);
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) { res.sendStatus(401); return; }
    const sample = process.memoryUsage();
    const cpu = process.cpuUsage();
    const data = [
      '# TYPE nfticket_http_requests_total counter',
      ...[...series].map(([status, value]) => `nfticket_http_requests_total{status="${status}"} ${value}`),
      '# TYPE nfticket_http_request_duration_seconds histogram',
      ...limits.map((limit, index) => `nfticket_http_request_duration_seconds_bucket{le="${limit}"} ${buckets[index]}`),
      `nfticket_http_request_duration_seconds_bucket{le="+Inf"} ${count}`,
      `nfticket_http_request_duration_seconds_count ${count}`,
      `nfticket_http_request_duration_seconds_sum ${total}`,
      `nfticket_http_in_flight ${active}`,
      `nfticket_process_resident_bytes ${sample.rss}`,
      `nfticket_process_heap_bytes ${sample.heapUsed}`,
      `nfticket_process_cpu_seconds_total ${(cpu.system + cpu.user) / 1e6}`,
      `nfticket_process_uptime_seconds ${process.uptime()}`,
      `nfticket_event_loop_utilization ${performance.eventLoopUtilization(started).utilization}`,
      `nfticket_mongo_connected ${mongoose.connection.readyState === 1 ? 1 : 0}`,
      `nfticket_indexer_up ${indexer.lastError ? 0 : 1}`,
      `nfticket_indexer_confirmed_head ${indexer.confirmedHead}`,
      `nfticket_indexer_cursor ${indexer.cursorHeight}`,
      `nfticket_indexer_rebuilds_total ${indexer.rebuilds}`,
      `nfticket_indexer_latest_success_unixtime ${indexer.lastSuccessAt / 1000}`,
      `nfticket_chain_ready ${chain.ready ? 1 : 0}`,
      ...extraMetrics(),
    ];
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(data.join('\n') + '\n');
  };
  return { record, scrape };
}
