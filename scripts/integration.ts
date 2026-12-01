import { spawn } from 'node:child_process';
// Reuse the isolated real-EVM/real-Mongo API suite; it starts/stops its own services.
const child = spawn(process.execPath, ['--import', 'tsx', '--test', 'apps/api/test/api.test.ts'], { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'test' } });
child.on('exit', code => { process.exitCode = code ?? 1; });
