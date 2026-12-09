import { openBackup } from './backup-store.js';

const [file, scope] = process.argv.slice(2);
if (!file) throw Error('Usage: npm run backup:verify -- <backup-file> [expected-deployment-scope]');
const { header, sha256 } = await openBackup(file, scope);
console.log(JSON.stringify({ ...header, sha256, authenticated: true }));
