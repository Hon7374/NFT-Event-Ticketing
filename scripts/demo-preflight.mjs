/** Read-only startup checks for a LOCAL NFTicket presentation. Never writes to EVM or MongoDB. */
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const DEFAULTS = {
  apiUrl: 'http://127.0.0.1:4000',
  webUrl: 'http://127.0.0.1:5173',
  rpcUrl: 'http://127.0.0.1:8545',
  expectedChainId: 31337,
};

export async function runPreflight(options = {}, request = fetch) {
  const config = { ...DEFAULTS, ...options };
  const checks = [];
  let deployment = null;
  async function get(url, init = {}) {
    const result = await request(url, { ...init, signal: AbortSignal.timeout(5000) });
    if (!result.ok) throw new Error(`HTTP ${result.status}`);
    return result;
  }
  async function check(name, fn) {
    try { const detail = await fn(); checks.push({ name, ok: true, detail }); }
    catch (err) { checks.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) }); }
  }

  await check('Backend + MongoDB + Blockchain ready', async () => {
    const health = await (await get(`${config.apiUrl}/api/health`)).json();
    if (health.ready !== true || health.mongo !== true || health.blockchain !== true) throw new Error('API chưa sẵn sàng; kiểm tra MongoDB/Hardhat/deploy.');
    return 'Health ready';
  });
  await check('Cấu hình hợp đồng', async () => {
    const response = await (await get(`${config.apiUrl}/api/config`)).json();
    deployment = response.deployment;
    if (deployment?.chainId !== config.expectedChainId || !/^0x[0-9a-fA-F]{40}$/.test(deployment?.address ?? '')) {
      throw new Error(`Cấu hình không phải chainId ${config.expectedChainId} / địa chỉ contract hợp lệ.`);
    }
    return `Chain ${deployment.chainId}; contract ${deployment.address}`;
  });
  await check('Frontend sẵn sàng', async () => {
    const response = await get(config.webUrl);
    if (!(response.headers.get('content-type') ?? '').includes('text/html')) throw new Error('Không nhận được HTML từ Web.');
    return 'Trang Web trả HTML';
  });
  await check('Hardhat Local + contract bytecode', async () => {
    if (!deployment) throw new Error('API config chưa hợp lệ; không thể đối chiếu contract.');
    async function rpc(method, params = []) {
      const response = await (await get(config.rpcUrl, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      })).json();
      if (response.error || typeof response.result !== 'string') throw new Error(response.error?.message ?? `RPC ${method} không có kết quả.`);
      return response.result;
    }
    const chainId = Number(BigInt(await rpc('eth_chainId')));
    if (chainId !== config.expectedChainId) throw new Error(`RPC ở chain ${chainId}, mong đợi ${config.expectedChainId}.`);
    const code = await rpc('eth_getCode', [deployment.address, 'latest']);
    if (code === '0x' || !/^0x[0-9a-fA-F]+$/.test(code)) throw new Error('Không có bytecode Smart Contract tại địa chỉ API công bố.');
    return `Chain ${chainId}; contract bytecode hiện diện`;
  });
  return { ok: checks.every(c => c.ok), checks };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await runPreflight({
    apiUrl: process.env.NFTICKET_API_URL ?? DEFAULTS.apiUrl,
    webUrl: process.env.NFTICKET_WEB_URL ?? DEFAULTS.webUrl,
    rpcUrl: process.env.NFTICKET_RPC_URL ?? DEFAULTS.rpcUrl,
  });
  for (const item of result.checks) console.log(`${item.ok ? 'PASS' : 'FAIL'}  ${item.name}: ${item.detail}`);
  if (!result.ok) {
    console.error('Nếu các dịch vụ chưa chạy, hãy khởi động MongoDB, Hardhat, deploy, API rồi Web theo README.');
    process.exitCode = 1;
  } else console.log('NFTicket local preflight: READY (read-only).');
}
