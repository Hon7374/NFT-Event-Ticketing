import { readFile } from 'node:fs/promises';
import { Contract, JsonRpcProvider, parseEther } from 'ethers';
import { contractAbi, metadataSchema } from '@nfticket/shared';
import type { Deployment, EventMetadata } from '@nfticket/shared';

const api = process.env.REVIEW_API_URL ?? 'http://127.0.0.1:14000';
const rpc = process.env.RPC_URL ?? 'http://127.0.0.1:18545';
const deployment = JSON.parse(await readFile(process.env.DEPLOYMENT_FILE ?? '.local/deployment-v4.json', 'utf8')) as Deployment;
const provider = new JsonRpcProvider(rpc, undefined, { cacheTimeout: -1 });
const [admin, organizer] = await Promise.all([provider.getSigner(0), provider.getSigner(3)]);
const contract = new Contract(deployment.address, contractAbi(4), admin);

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}/api${path}`, init);
  if (!response.ok) throw new Error(`${init?.method ?? 'GET'} ${path} returned ${response.status}: ${await response.text()}`);
  return await response.json() as T;
}

const health = await json<{ ready: boolean }>('/health');
const config = await json<{ deployment: Deployment }>('/config');
if (!health.ready || config.deployment.version !== 4 ||
    config.deployment.address.toLowerCase() !== deployment.address.toLowerCase() ||
    config.deployment.instanceId !== deployment.instanceId) {
  throw new Error('The review API is not bound to the expected isolated V4 deployment.');
}
const [chain, metadata, events] = await Promise.all([
  provider.getNetwork(),
  provider.send('hardhat_metadata', []) as Promise<{ chainId?: number; instanceId?: string; forkedNetwork?: unknown }>,
  json<{ total: number }>('/events?page=1&limit=1'),
]);
if (chain.chainId !== 31337n || metadata.chainId !== 31337 || metadata.instanceId !== deployment.instanceId ||
    metadata.forkedNetwork != null || Number(await contract.getFunction('CONTRACT_VERSION')()) !== 4 ||
    await contract.getFunction('eventCount')() !== 0n || events.total !== 0) {
  throw new Error('Refusing to seed: chain identity is wrong or the isolated demo dataset is already non-empty.');
}

const organizerAddress = await organizer.getAddress();
const role = await contract.getFunction('ORGANIZER_ROLE')() as string;
if (!(await contract.getFunction('hasRole')(role, organizerAddress))) {
  const grant = await contract.getFunction('grantRole')(role, organizerAddress);
  if ((await grant.wait())?.status !== 1) throw new Error('Organizer #3 role grant did not confirm.');
}

const nonce = await json<{ nonce: string; message: string }>('/auth/nonce', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
  body: JSON.stringify({ address: organizerAddress }),
});
const signature = await organizer.signMessage(nonce.message);
const login = await fetch(`${api}/api/auth/verify`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
  body: JSON.stringify({ address: organizerAddress, nonce: nonce.nonce, signature }),
});
if (!login.ok) throw new Error(`Organizer #3 review sign-in failed with ${login.status}.`);
const session = login.headers.get('set-cookie')?.split(';', 1)[0];
if (!session) throw new Error('The API did not issue an Organizer #3 session cookie.');

const latest = await provider.getBlock('latest');
if (!latest) throw new Error('The isolated review chain has no latest block.');
const start = latest.timestamp;
const demos: Array<{ data: EventMetadata; day: number; hours: number; price: string; supply: number }> = [
  { data: { name: 'Đêm nhạc Thành Phố Sáng Đèn', category: 'Âm nhạc', location: 'Nhà thi đấu Phú Thọ, TP. Hồ Chí Minh', description: 'Một đêm nhạc ngoài trời với các ban nhạc trẻ, khu ẩm thực và không gian gặp gỡ cộng đồng yêu âm nhạc.', image: '/images/music.svg' }, day: 7, hours: 19, price: '0.018', supply: 1200 },
  { data: { name: 'Future Tech Vietnam 2027', category: 'Công nghệ', location: 'Thiskyhall Sala Convention Center, TP. Hồ Chí Minh', description: 'Hội nghị công nghệ về trí tuệ nhân tạo, hạ tầng số và sản phẩm mới với các phiên chia sẻ từ chuyên gia trong ngành.', image: '/images/tech.svg' }, day: 12, hours: 9, price: '0.032', supply: 800 },
  { data: { name: 'Workshop Thiết Kế Sản Phẩm Số', category: 'Cộng đồng', location: 'The Hive Thảo Điền, TP. Hồ Chí Minh', description: 'Buổi thực hành nhóm nhỏ về nghiên cứu người dùng, phác thảo luồng sản phẩm và kiểm thử ý tưởng với người hướng dẫn.', image: '/images/community.svg' }, day: 16, hours: 14, price: '0.009', supply: 80 },
  { data: { name: 'Sắc Màu Đương Đại — Triển Lãm 2027', category: 'Cộng đồng', location: 'Bảo tàng Mỹ thuật TP. Hồ Chí Minh', description: 'Triển lãm giới thiệu tác phẩm của các nghệ sĩ trẻ Việt Nam trong hội họa, nhiếp ảnh và sắp đặt tương tác.', image: '/images/expo.svg' }, day: 21, hours: 10, price: '0.012', supply: 260 },
  { data: { name: 'Hội Thảo Nghiên Cứu & Đổi Mới', category: 'Học thuật', location: 'Đại học Quốc gia TP. Hồ Chí Minh', description: 'Diễn đàn học thuật kết nối sinh viên, giảng viên và nhà nghiên cứu qua các phiên trình bày và thảo luận chuyên đề.', image: '/images/academic.svg' }, day: 25, hours: 8, price: '0.006', supply: 320 },
  { data: { name: 'Ngày Hội Sinh Viên Kết Nối', category: 'Cộng đồng', location: 'Khuôn viên Đại học Bách khoa, TP. Hồ Chí Minh', description: 'Hoạt động cộng đồng trong khuôn viên trường với câu lạc bộ, âm nhạc, trò chơi và các gian hàng sinh viên.', image: '/images/students.svg' }, day: 30, hours: 16, price: '0.004', supply: 500 },
];
const results: Array<Record<string, unknown>> = [];
for (let index = 0; index < demos.length; index++) {
  const demo = demos[index]!;
  const data = metadataSchema.parse(demo.data);
  const eventStart = start + demo.day * 86400 + demo.hours * 3600;
  const saleStart = start - 3600;
  const saleEnd = eventStart - 3600;
  const eventEnd = eventStart + 3 * 3600;
  const draft = await json<{ metadataId: string; metadataURI: string }>('/events', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: session, Origin: 'http://localhost:5173' },
    body: JSON.stringify(data),
  });
  const tx = await contract.connect(organizer).getFunction('createEvent')(
    parseEther(demo.price), demo.supply, 4, saleStart, saleEnd, eventStart, eventEnd, draft.metadataURI,
  );
  const receipt = await tx.wait();
  if (receipt?.status !== 1) throw new Error(`On-chain creation failed for ${data.name}.`);
  const published = await json<{ eventId: string; name: string; metadataAvailable: boolean }>(`/events/drafts/${draft.metadataId}/publish`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: session, Origin: 'http://localhost:5173' },
    body: JSON.stringify({ transactionHash: receipt.hash }),
  });
  if (!published.metadataAvailable || published.name !== data.name) throw new Error(`Metadata verification failed for ${data.name}.`);
  results.push({ eventId: published.eventId, name: data.name, category: data.category, image: data.image,
    priceWei: String(parseEther(demo.price)), supply: demo.supply, saleStart, saleEnd, eventStart, eventEnd,
    metadataURI: draft.metadataURI, transactionHash: receipt.hash, blockNumber: receipt.blockNumber });
  console.log(`PASS review demo event #${published.eventId}: ${data.name} (confirmed V4 receipt)`);
}
const visible = await json<{ items: Array<{ eventId: string; name: string }>; total: number }>('/events?page=1&limit=20');
if (visible.total !== demos.length || visible.items.some(item => !item.name || item.name.includes('chưa có metadata'))) {
  throw new Error('The published on-chain demo events are not all visible with their metadata.');
}
await import('node:fs/promises').then(({ writeFile }) => writeFile(
  process.env.REVIEW_DEMO_EVIDENCE ?? 'docs/evidence/v6.3.1-reconciliation/demo-events-v4.json', JSON.stringify({
    chainId: 31337, contract: deployment.address, instanceId: deployment.instanceId,
    organizer: organizerAddress, total: results.length, events: results,
  }, null, 2) + '\n', { flag: 'wx' },
));
console.log(`PASS published ${results.length} verified V4 demo events in the isolated review database.`);
provider.destroy();
