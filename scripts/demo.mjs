import { runPreflight } from './demo-preflight.mjs';

const options = Object.fromEntries([
  ['apiUrl', process.env.NFTICKET_API_URL],
  ['webUrl', process.env.NFTICKET_WEB_URL],
  ['rpcUrl', process.env.NFTICKET_RPC_URL],
].filter(([, value]) => value));
const result = await runPreflight(options);
for (const item of result.checks) console.log(`${item.ok ? 'PASS' : 'FAIL'} ${item.name}: ${item.detail}`);
if (!result.ok) {
  console.error('Chưa thể demo. Khởi động các dịch vụ theo README, rồi chạy lại npm run demo.');
  process.exitCode = 1;
} else {
  console.log(`NFTicket demo sẵn sàng: ${options.webUrl ?? 'http://localhost:5173'}`);
  console.log('Hardhat Local 31337. Sau khi seed, dùng Admin #5, Organizer #3, Staff #2 và Buyer #1 để thử giao diện.');
}
