import { readdir, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { deflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
const tools = resolve('.cache/audit-tools');
const sources = (await readdir('docs/uml/src')).filter(f => f.endsWith('.puml')).sort();
if (process.argv.includes('--server')) {
  const server = process.env.PLANTUML_SERVER ?? 'https://www.plantuml.com/plantuml';
  const standard = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  const files = [];
  for (const source of sources) {
    const text = await readFile(resolve('docs/uml/src', source));
    const encoded = deflateRawSync(text).toString('base64').replace(/[A-Za-z0-9+/=]/g, c => c === '=' ? '0' : alphabet[standard.indexOf(c)]);
    for (const format of ['svg', 'png']) {
      await mkdir(`docs/uml/${format}`, { recursive: true });
      const response = await fetch(`${server}/${format}/${encoded}`, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`PlantUML rejected ${source}: ${response.status}`);
      const data = Buffer.from(await response.arrayBuffer());
      if (format === 'svg' && (!data.toString().includes('<svg') || /Syntax Error|An error has occurred/.test(data.toString()))) throw new Error(`Invalid SVG: ${source}`);
      if (format === 'png' && data.subarray(1, 4).toString() !== 'PNG') throw new Error(`Invalid PNG: ${source}`);
      const target = `docs/uml/${format}/${source.replace('.puml', `.${format}`)}`;
      await writeFile(target, data); files.push({ path: target, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') });
    }
    console.log(`Rendered ${source}`);
  }
  await writeFile('docs/uml/render-result.json', JSON.stringify({ renderedAt: new Date().toISOString(), count: sources.length, formats: ['svg', 'png'], renderer: server, files }, null, 2));
  process.exit(0);
}
async function findJava(dir) {
  for (const item of await readdir(dir, { withFileTypes: true })) {
    if (item.isFile() && item.name === 'java.exe') return join(dir, item.name);
    if (item.isDirectory()) { const found = await findJava(join(dir, item.name)); if (found) return found; }
  }
}
const java = [process.env.JAVA_HOME && join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'),
  ...(process.platform === 'win32' ? ['C:/Program Files/Android/openjdk/jdk-21.0.8/bin/java.exe', 'C:/Program Files (x86)/Android/openjdk/jdk-21.0.8/bin/java.exe'] : []),
  await findJava(join(tools, 'jre')).catch(() => undefined)].find(p => p && existsSync(p));
if (!java) throw new Error('Java missing. Run node scripts/setup-audit-tools.mjs first, or set JAVA_HOME.');
const files = [];
for (const format of ['svg', 'png']) {
  const output = resolve(`docs/uml/${format}`); await mkdir(output, { recursive: true });
  const result = spawnSync(java, ['-Djava.awt.headless=true', '-jar', join(tools, 'plantuml.jar'), '-charset', 'UTF-8', `-t${format}`, '-failfast2', '-o', output, ...sources.map(f => resolve('docs/uml/src', f))], { encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) throw new Error(`${result.stdout}\n${result.stderr}`);
  for (const file of sources) {
    const target = join(output, file.replace('.puml', `.${format}`));
    const data = await readFile(target);
    if (!data.length || (format === 'svg' && /Syntax Error|An error has occurred/.test(data.toString('utf8')))) throw new Error(`Invalid diagram: ${target}`);
    files.push({ path: `docs/uml/${format}/${file.replace('.puml', `.${format}`)}`, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') });
  }
}
await writeFile('docs/uml/render-result.json', JSON.stringify({ renderedAt: new Date().toISOString(), count: sources.length, formats: ['svg', 'png'], files, plantuml: JSON.parse(await readFile(join(tools, 'uml-tools.json'), 'utf8')) }, null, 2));
console.log(`Rendered ${sources.length} validated PlantUML sources as SVG and PNG.`);
