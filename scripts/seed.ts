import { Contract, parseEther } from 'ethers';
import { contractAbi, type EventMetadata, type EventView } from '@nfticket/shared';
import { ApiClient, localContext } from './local.js';

const { provider, deployment } = await localContext();
try {
  const admin = await provider.getSigner(0), staff = await provider.getSigner(2);
  const client = new ApiClient(); await client.login(admin);
  const c = new Contract(deployment.address, contractAbi(deployment.version), admin);
  const existing = await client.request<{ items: EventView[] }>('/events?managed=true&limit=50');
  const demos: Array<{ metadata: EventMetadata; price: string; supply: number; delay: number }> = [
    { metadata: { name: 'EPU Web3 Summit — Kiến tạo tương lai', description: 'Gặp gỡ cộng đồng công nghệ tại Đại học Điện lực. Tìm hiểu Ethereum, NFT và cách xây dựng ứng dụng phi tập trung. Phần thực hành giúp bạn tự tay ký giao dịch và khám phá quyền sở hữu số. Đây là sự kiện demo trên Blockchain local phục vụ học phần Lập trình Blockchain.', location: 'Hội trường A · Đại học Điện lực, Hà Nội', image: '/images/tech.svg', category: 'Công nghệ' }, price: '0.01', supply: 200, delay: 1800 },
    { metadata: { name: 'EPU Live Sessions — Chạm vào thanh âm', description: 'Một buổi biểu diễn acoustic kết nối cộng đồng sinh viên. Cùng những người bạn tận hưởng âm nhạc và lưu giữ tấm vé NFT trong ví. Sự kiện demo được tạo bằng giao dịch thật trên Hardhat local, không có thanh toán tiền thật.', location: 'Sân khấu ngoài trời · Cơ sở 1 EPU', image: '/images/music.svg', category: 'Âm nhạc' }, price: '0.005', supply: 150, delay: 86400 },
    { metadata: { name: 'Learning Lab — Từ ý tưởng đến DApp', description: 'Workshop học thuật về Solidity và EIP-712. Thực hành mô hình dữ liệu on-chain, xác minh chữ ký và xây dựng trải nghiệm Web3 an toàn. Mang theo laptop để cùng thử nghiệm. Sự kiện demo phục vụ báo cáo học phần tại EPU.', location: 'Phòng thực hành B302 · Đại học Điện lực', image: '/images/academic.svg', category: 'Học thuật' }, price: '0.002', supply: 60, delay: 172800 },
  ];
  for (const demo of demos) {
    const match = existing.items.find(e => e.name === demo.metadata.name);
    if (match && !process.argv.includes('--fresh')) { console.log(`Đã có sự kiện #${match.eventId}: ${match.name}`); continue; }
    const draft = await client.request<{ metadataId: string; metadataURI: string }>('/events', 'POST', demo.metadata);
    const now = Math.max((await provider.getBlock('latest'))!.timestamp, Math.floor(Date.now() / 1000));
    const args = [parseEther(demo.price), demo.supply, ...(deployment.version === 3 ? [Math.min(4, demo.supply)] : []), now - 60, now + demo.delay - 60, now + demo.delay, now + demo.delay + 10800, draft.metadataURI];
    const tx = await c.getFunction('createEvent')(...args);
    const receipt = await tx.wait(); if (!receipt || receipt.status !== 1) throw new Error('Event transaction failed');
    const event = await client.request<EventView>(`/events/drafts/${draft.metadataId}/publish`, 'POST', { transactionHash: receipt.hash });
    const staffTx = await c.getFunction('setCheckinStaff')(event.eventId, await staff.getAddress(), true); await staffTx.wait();
    console.log(`Đã tạo sự kiện #${event.eventId}: ${event.name} — tx ${receipt.hash}`);
  }
  await client.request('/sync', 'POST');
  console.log('Demo sẵn sàng: account #0 Admin, #1 Buyer, #2 Staff. Chưa tự mua vé hoặc giả lập check-in.');
} finally { provider.destroy(); }
