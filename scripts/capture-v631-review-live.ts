import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import type { Deployment } from '@nfticket/shared';

const web = process.env.REVIEW_WEB_URL ?? 'http://localhost:5173';
const api = process.env.REVIEW_API_URL ?? 'http://localhost:14000';
const shots = resolve(process.env.NFTICKET_V4_SCREENSHOTS ?? 'docs/evidence/v6.3.1-reconciliation/screenshots-v4');
const healthResponse = await fetch(`${api}/api/health`);
const configResponse = await fetch(`${api}/api/config`);
if (!healthResponse.ok || !configResponse.ok) throw new Error('Review API health/config are not ready.');
const health = await healthResponse.json() as { ready: boolean };
const config = await configResponse.json() as { deployment: Deployment };
const list = await fetch(`${api}/api/events?page=1&limit=20`).then(r => r.json()) as { total: number; items: Array<{ eventId: string; name: string }> };
if (!health.ready || config.deployment.version !== 4 || list.total !== 6 || list.items.length !== 6) {
  throw new Error(`Expected a healthy V4 API with six demo events; got ready=${health.ready}, version=${config.deployment.version}, total=${list.total}.`);
}
const manifestPath = resolve(shots, 'screenshot-manifest.json');
const manifest = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) as Array<Record<string, unknown>> : [];
const executable = process.env.CHROME_PATH ?? [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(path => existsSync(path));
const browser = await chromium.launch({ headless: true, ...(executable ? { executablePath: executable } : {}) });
const errors: string[] = [];
try {
  await mkdir(shots, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    const url = new URL(response.url());
    if ((url.origin === new URL(web).origin || url.origin === new URL(api).origin) &&
        url.pathname.startsWith('/api/') && response.status() >= 400) errors.push(`${response.status()} ${url.pathname}`);
  });
  const rows: Array<Record<string, unknown>> = [];
  const capture = async (name: string, actor: string, route: string, expectedState: string) => {
    await page.evaluate(async () => {
      for (const image of Array.from(document.images)) image.loading = 'eager';
      await Promise.all(Array.from(document.images, image => image.decode().catch(() => undefined)));
      await document.fonts.ready;
    });
    const pageText = await page.locator('main').innerText();
    if (!pageText.trim() || errors.length) throw new Error(`Live review page is not ready: ${errors.join('; ')}`);
    const headings = (await page.locator('main h1, main h2').allTextContents()).map(value => value.trim()).filter(Boolean);
    const eventNames = (await page.locator('.event-card h3').allTextContents()).map(value => value.trim()).filter(Boolean);
    const booking = route === '/events/1' ? await page.locator('.booking-card').textContent() : null;
    const actualState = route === '/events/1'
      ? `Heading: ${headings[0] ?? 'missing'}; booking: ${(booking ?? 'missing').replace(/\s+/g, ' ').trim().slice(0, 150)}`
      : `${headings.join(' · ')}; ${eventNames.length} event cards${eventNames.length ? `: ${eventNames.slice(0, 6).join(' / ')}` : ''}`;
    const viewport = page.viewportSize()!;
    const filename = `${name}.png`;
    const viewportFilename = `${name}-viewport.png`;
    await page.screenshot({ path: resolve(shots, filename), fullPage: true, animations: 'disabled', timeout: 20000 });
    if (route === '/events/1') await page.locator('.booking-card').scrollIntoViewIfNeeded();
    await page.screenshot({ path: resolve(shots, viewportFilename), fullPage: false, animations: 'disabled', timeout: 20000 });
    rows.push({ filename, viewportFilename, actor, wallet: null, route, viewport,
      contractVersion: 4,
      deploymentScope: {
        name: config.deployment.name, chainId: config.deployment.chainId,
        address: config.deployment.address, court: config.deployment.court,
        instanceId: config.deployment.instanceId, genesisHash: config.deployment.genesisHash,
      },
      expectedState,
      actualState,
    });
  };

  await page.goto(`${web}/`, { waitUntil: 'networkidle' });
  await page.locator('.event-card').nth(5).waitFor();
  if (!(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))) throw new Error('Homepage overflows horizontally at 1440px.');
  await capture('v4-visitor-home-desktop', 'Visitor (no wallet)', '/', 'Homepage hero and six metadata-complete V4 demo events loaded from the review API.');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.event-card').nth(5).waitFor();
  if (!(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))) throw new Error('Homepage overflows horizontally at 390px.');
  await capture('v4-visitor-home-mobile', 'Visitor (no wallet)', '/', 'Mobile homepage with six real local V4 events, no horizontal page overflow.');

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${web}/events`, { waitUntil: 'networkidle' });
  await page.locator('.event-card').nth(5).waitFor();
  await capture('v4-visitor-discovery', 'Visitor (no wallet)', '/events', 'Event discovery shows all six V4 events with category and status filters.');

  await page.goto(`${web}/events/1`, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.locator('.booking-card').waitFor();
  for (const width of [320, 375, 390, 430, 768, 1024, 1366, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    const valid = await page.evaluate(() => {
      const article = document.querySelector('.detail-grid > article')!.getBoundingClientRect();
      const booking = document.querySelector('.detail-grid > .booking-card')!.getBoundingClientRect();
      return document.documentElement.scrollWidth <= innerWidth &&
        (innerWidth > 900 ? booking.left >= article.right && Math.abs(booking.top - article.top) <= 1 : booking.top >= article.bottom);
    });
    if (!valid) throw new Error(`Event detail booking layout is incorrect at ${width}px.`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await capture('v4-visitor-event-detail', 'Visitor (no wallet)', '/events/1', 'V4 event detail shows verified metadata, sale schedule, ticket terms, and purchase total.');
  await page.close();
  if (errors.length) throw new Error(`Live browser errors: ${errors.join('; ')}`);

  const replacements = new Map(rows.map(row => [row.filename, row]));
  const merged = manifest.filter(row => !replacements.has(String(row.filename)));
  merged.push(...rows);
  await writeFile(manifestPath, JSON.stringify(merged, null, 2) + '\n');
  console.log(`PASS captured ${rows.length} live visitor states from the persistent V4 review deployment.`);
} finally {
  await browser.close();
}
