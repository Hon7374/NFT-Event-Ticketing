import assert from 'node:assert/strict';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Browser } from 'playwright';

// Lab-only measurements against the actual production app/API on an isolated EVM.
export async function measureWeb(browser: Browser, label: string) {
  const assets = [];
  for (const file of await readdir('apps/web/dist/assets')) {
    const data = await readFile(resolve('apps/web/dist/assets', file));
    assets.push({ file, bytes: data.length, gzipBytes: gzipSync(data).length });
  }
  const samples = [];
  for (let i = 0; i < 5; i++) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1040 } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const metrics = { lcp: 0, cls: 0, longTasks: 0 };
      Object.assign(window, { labMetrics: metrics });
      new PerformanceObserver(list => { for (const entry of list.getEntries()) metrics.lcp = entry.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver(list => {
        for (const entry of list.getEntries() as (PerformanceEntry & { hadRecentInput: boolean; value: number })[]) if (!entry.hadRecentInput) metrics.cls += entry.value;
      }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver(list => { metrics.longTasks += list.getEntries().length; }).observe({ type: 'longtask', buffered: true });
    });
    const start = performance.now();
    await page.goto('http://localhost:5175/');
    await page.locator('.event-card').waitFor();
    const dataReadyMs = performance.now() - start;
    await page.waitForTimeout(400);
    const metrics = await page.evaluate(() => ({
      ...(window as unknown as { labMetrics: { lcp: number; cls: number; longTasks: number } }).labMetrics,
      scriptBytes: performance.getEntriesByType('resource').filter(e => new URL(e.name).pathname.endsWith('.js')).reduce((n, e) => n + (e as PerformanceResourceTiming).encodedBodySize, 0),
    }));
    const requests: string[] = [];
    page.on('request', request => { if (new URL(request.url()).pathname === '/api/events') requests.push(request.url()); });
    const input = page.getByRole('textbox', { name: 'Tìm kiếm sự kiện' });
    await input.pressSequentially('EPU Browser', { delay: 60 });
    await page.waitForTimeout(600);
    await page.locator('.event-card').waitFor();
    assert.equal(await input.inputValue(), 'EPU Browser');
    samples.push({ ...metrics, dataReadyMs, searchRequests: requests.length });
    await context.close();
  }
  const result = { measuredAt: new Date().toISOString(), label, browser: browser.version(), viewport: '1440x1040', network: 'loopback; no throttling; fresh browser context/cache each sample', samples, assets,
    limitation: 'Local lab observations, not Lighthouse or field p75 Core Web Vitals. LCP observed after data ready +400ms; CLS is the observed initial-load sum; no field INP claim.' };
  const output = resolve(process.env.NFTICKET_EVIDENCE_DIR ?? `.local/measurements/${Date.now()}`);
  await mkdir(output, { recursive: true });
  await writeFile(resolve(output, `performance-${label}.json`), JSON.stringify(result, null, 2));
  console.log(`MEASURE ${label}: ${samples.map(s => s.searchRequests).join(',')} search requests; initial script bytes ${samples[0]?.scriptBytes}`);
}
