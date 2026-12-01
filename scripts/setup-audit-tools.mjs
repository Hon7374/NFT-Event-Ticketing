import { mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const root = resolve('.cache/audit-tools');
await mkdir(root, { recursive: true });
async function json(url) { const r = await fetch(url, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); }
async function download(url, name, checksum) {
  const target = resolve(root, name);
  let data;
  try { data = await readFile(target); } catch {
    console.log(`Downloading ${name}`);
    const r = await fetch(url, { signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error(`${r.status} ${url}`);
    data = Buffer.from(await r.arrayBuffer());
    if (checksum && createHash('sha256').update(data).digest('hex') !== checksum) throw new Error(`SHA256 mismatch: ${name}`);
    await writeFile(target, data);
  }
  if (checksum && createHash('sha256').update(data).digest('hex') !== checksum) throw new Error(`Cached SHA256 mismatch: ${name}`);
  return target;
}
function expand(archive, destination) {
  const script = `Expand-Archive -LiteralPath '${archive.replaceAll("'", "''")}' -DestinationPath '${destination.replaceAll("'", "''")}' -Force`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', script], { stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) throw new Error('Archive extraction failed');
}
if (process.argv.includes('--metamask')) {
  const release = await json('https://api.github.com/repos/MetaMask/metamask-extension/releases/latest');
  const asset = release.assets.find(a => /^metamask-chrome-[\d.]+\.zip$/.test(a.name));
  if (!asset) throw new Error('Stable MetaMask Chrome release not found');
  const sumAsset = release.assets.find(a => a.name === 'SHA256SUMS');
  const sums = await (await fetch(sumAsset.browser_download_url)).text();
  const line = sums.split('\n').find(line => line.endsWith(asset.name));
  const archive = await download(asset.browser_download_url, asset.name, line?.split(/\s+/)[0]);
  const path = resolve(root, 'metamask');
  expand(archive, path);
  await writeFile(resolve(root, 'metamask.json'), JSON.stringify({ version: release.tag_name, path, source: asset.browser_download_url }, null, 2));
  console.log(`Real MetaMask extension extracted: ${release.tag_name}`);
} else {
  const java = (await json('https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jre&os=windows'))[0];
  const zip = await download(java.binary.package.link, 'jre.zip', java.binary.package.checksum);
  try { await access(resolve(root, 'jre')); } catch { expand(zip, resolve(root, 'jre')); }
  const release = await json('https://api.github.com/repos/plantuml/plantuml/releases/latest');
  const asset = release.assets.find(a => /^plantuml-mit-[\d.]+\.jar$/.test(a.name));
  if (!asset) throw new Error('PlantUML MIT jar not found');
  await download(asset.browser_download_url, 'plantuml.jar', asset.digest?.replace('sha256:', ''));
  await writeFile(resolve(root, 'uml-tools.json'), JSON.stringify({ plantuml: release.tag_name, source: asset.browser_download_url, java: java.version.semver }, null, 2));
  console.log('Portable JRE + PlantUML ready under .cache/audit-tools');
}
