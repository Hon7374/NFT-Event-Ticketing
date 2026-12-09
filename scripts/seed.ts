import { Contract, parseEther, ZeroHash } from 'ethers';
import { contractAbi, type EventMetadata, type EventView } from '@nfticket/shared';
import { ApiClient, localContext } from './local.js';

const { provider, deployment } = await localContext();
try {
  const [deployer, buyer, staff, organizer, recipient, admin] = await Promise.all([0, 1, 2, 3, 4, 5].map(i => provider.getSigner(i)));
  const client = new ApiClient();
  const config = await client.request<{ deployment: { address: string; blockHash: string } }>('/config');
  if (config.deployment.address.toLowerCase() !== deployment.address.toLowerCase() || config.deployment.blockHash !== deployment.blockHash) {
    throw new Error('API và seed cần dùng cùng deployment Hardhat local.');
  }
  const c = new Contract(deployment.address, contractAbi(deployment.version), deployer);
  const organizerRole = await c.getFunction('ORGANIZER_ROLE')() as string;
  for (const [role, signer] of [[organizerRole, organizer!], [ZeroHash, admin!]] as const) {
    const address = await signer.getAddress();
    if (!await c.getFunction('hasRole')(role, address)) await (await c.getFunction('grantRole')(role, address)).wait();
  }
  await client.login(organizer!);
  const organizerContract = c.connect(organizer!);
  const staffAddress = await staff!.getAddress(), buyerAddress = await buyer!.getAddress();
  const fresh = process.argv.includes('--fresh');
  const demos: Array<{ metadata: EventMetadata; price: string; supply: number; delay: number }> = [
    { metadata: { name: 'EPU Web3 Summit — Kiến tạo tương lai', description: 'Gặp gỡ cộng đồng công nghệ tại Đại học Điện lực. Tìm hiểu Ethereum, NFT và cách xây dựng ứng dụng phi tập trung. Phần thực hành giúp bạn tự tay ký giao dịch và khám phá quyền sở hữu số. Đây là sự kiện demo trên Blockchain local phục vụ học phần Lập trình Blockchain.', location: 'Hội trường A · Đại học Điện lực, Hà Nội', image: '/images/tech.svg', category: 'Công nghệ' }, price: '0.01', supply: 200, delay: 1800 },
    { metadata: { name: 'EPU Live Sessions — Chạm vào thanh âm', description: 'Một buổi biểu diễn acoustic kết nối cộng đồng sinh viên. Cùng những người bạn tận hưởng âm nhạc và lưu giữ tấm vé NFT trong ví. Sự kiện demo được tạo bằng giao dịch thật trên Hardhat local, không có thanh toán tiền thật.', location: 'Sân khấu ngoài trời · Cơ sở 1 EPU', image: '/images/music.svg', category: 'Âm nhạc' }, price: '0.005', supply: 150, delay: 86400 },
    { metadata: { name: 'Learning Lab — Từ ý tưởng đến DApp', description: 'Workshop học thuật về Solidity và EIP-712. Thực hành mô hình dữ liệu on-chain, xác minh chữ ký và xây dựng trải nghiệm Web3 an toàn. Mang theo laptop để cùng thử nghiệm. Sự kiện demo phục vụ báo cáo học phần tại EPU.', location: 'Phòng thực hành B302 · Đại học Điện lực', image: '/images/academic.svg', category: 'Học thuật' }, price: '0.002', supply: 60, delay: 172800 },
  ];
  for (const [index, demo] of demos.entries()) {
    const existing = await client.request<{ items: EventView[] }>(`/events?managed=true&search=${encodeURIComponent(demo.metadata.name)}&limit=50`);
    let event = fresh ? undefined : existing.items.find(item => item.name === demo.metadata.name);
    if (!event) {
      const draft = await client.request<{ metadataId: string; metadataURI: string }>('/events', 'POST', demo.metadata);
      const now = Math.max((await provider.getBlock('latest'))!.timestamp, Math.floor(Date.now() / 1000));
      const saleStart = index === 2 ? now + 3600 : now - 60;
      const args = [parseEther(demo.price), demo.supply, ...((deployment.version ?? 1) >= 3 ? [4] : []), saleStart, now + demo.delay - 60, now + demo.delay, now + demo.delay + 10800, draft.metadataURI];
      const receipt = await (await organizerContract.getFunction('createEvent')(...args)).wait();
      if (!receipt || receipt.status !== 1) throw new Error('Event transaction failed');
      event = await client.request<EventView>(`/events/drafts/${draft.metadataId}/publish`, 'POST', { transactionHash: receipt.hash });
      console.log(`Đã tạo sự kiện #${event.eventId}: ${event.name} (${event.status})`);
    } else {
      console.log(`Đã có sự kiện #${event.eventId}: ${event.name} (${event.status})`);
    }
    if (index !== 0) continue;
    if (!await c.getFunction('isCheckinStaff')(event.eventId, staffAddress)) {
      await (await organizerContract.getFunction('setCheckinStaff')(event.eventId, staffAddress, true)).wait();
    }
    const purchases = await c.queryFilter(c.getEvent('TicketPurchased')(event.eventId, buyerAddress), deployment.blockNumber);
    if (!purchases.length && event.status === 'open') {
      const transaction = await c.connect(buyer!).getFunction('buyTicket')(event.eventId, 1, { value: BigInt(event.price) });
      await transaction.wait();
      console.log(`Buyer #1 đã nhận một vé NFT cho sự kiện #${event.eventId}.`);
    }
  }
  await client.request('/sync', 'POST');
  console.log('Ví demo Hardhat local:');
  for (const [label, signer] of [['Admin #5', admin!], ['Organizer #3', organizer!], ['Staff #2', staff!], ['Buyer #1', buyer!], ['Ví thử nhận quyền #4', recipient!]] as const) {
    console.log(`${label}  ${await signer.getAddress()}`);
  }
} finally { provider.destroy(); }
