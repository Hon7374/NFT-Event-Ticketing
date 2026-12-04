import { z } from 'zod';
import { ticketAbi } from './abi.js';
import { ticketAbiV2 } from './abi-v2.js';
import { ticketAbiV3 } from './abi-v3.js';
import { ticketAbiV4 } from './abi-v4.js';
export { ticketAbi } from './abi.js';
export { ticketAbiV2 } from './abi-v2.js';
export { ticketAbiV3 } from './abi-v3.js';
export { ticketAbiV4 } from './abi-v4.js';
export type ContractVersion = 1 | 2 | 3 | 4;
export const contractAbi = (version?: ContractVersion) => version === 4 ? ticketAbiV4 : version === 3 ? ticketAbiV3 : version === 2 ? ticketAbiV2 : ticketAbi;

export const addressSchema = z.string().regex(/^0x[0-9a-fA-F]{40}$/, 'Địa chỉ ví không hợp lệ');
export const uintSchema = z.string().regex(/^(0|[1-9][0-9]{0,77})$/, 'Số nguyên không hợp lệ').refine(s => { try { return BigInt(s) <= (1n << 256n) - 1n; } catch { return false; } }, 'Vượt giới hạn uint256');
export const idSchema = z.string().regex(/^[1-9][0-9]{0,14}$/, 'ID không hợp lệ');
export const hashSchema = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
export const proofSchema = z.object({
  version: z.literal(1), chainId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  contract: addressSchema, tokenId: idSchema, eventId: idSchema, nonce: uintSchema,
  deadline: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  signature: z.string().regex(/^0x([0-9a-fA-F]{2})+$/).max(8192),
}).strict();
export type CheckinProof = z.infer<typeof proofSchema>;
export const checkinTypes = { CheckIn: [
  { name: 'tokenId', type: 'uint256' }, { name: 'eventId', type: 'uint256' },
  { name: 'nonce', type: 'uint256' }, { name: 'deadline', type: 'uint256' },
] };
export function proofDomain(chainId: number, contract: string, version?: ContractVersion) {
  return { name: version === 4 ? 'NFTicket V4' : 'NFTicket', version: '1', chainId, verifyingContract: contract };
}
export function isIsolatedRpcUrl(input: string) {
  const url = new URL(input);
  return url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname) &&
    !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash;
}
export function proofMessage(proof: Pick<CheckinProof, 'tokenId' | 'eventId' | 'nonce' | 'deadline'>) {
  return { tokenId: proof.tokenId, eventId: proof.eventId, nonce: proof.nonce, deadline: proof.deadline };
}
const imageSchema = z.string().max(2048).refine(s => s.startsWith('/images/') || /^\/api\/uploads\/[0-9a-f-]{36}\.(png|jpg|webp)$/.test(s) || /^https?:\/\//.test(s), 'Ảnh phải là ảnh mẫu, ảnh tải lên hoặc URL HTTP(S)');
export const metadataSchema = z.object({
  name: z.string().trim().min(3).max(120), description: z.string().trim().min(10).max(6000),
  location: z.string().trim().min(3).max(240), image: imageSchema,
  category: z.enum(['Công nghệ', 'Âm nhạc', 'Học thuật', 'Cộng đồng']),
}).strict();
export type EventMetadata = z.infer<typeof metadataSchema>;
export interface ChainEvent {
  eventId: string; organizer: string; price: string; maxSupply: number; maxPerWallet?: number; sold: number;
  saleStart: number; saleEnd: number; eventStart: number; eventEnd: number; active: boolean;
  metadataURI: string; revenue: string; withdrawable: string;
  lifecycle?: EventLifecycle;
}
export const lifecycles = ['UPCOMING', 'SALE_OPEN', 'SALE_CLOSED', 'SOLD_OUT', 'ONGOING', 'COMPLETED', 'CANCELLED'] as const;
export type EventLifecycle = typeof lifecycles[number];
export const governancePhases = ['UPCOMING', 'SALE_OPEN', 'SALE_CLOSED', 'ONGOING', 'DISPUTE_WINDOW', 'DISPUTED',
  'RESOLVED', 'REFUND_AVAILABLE', 'FINALIZED', 'CANCELLED', 'SETTLEMENT_AVAILABLE'] as const;
export interface GovernanceStatus {
  phase: typeof governancePhases[number]; filingEndsAt: number; resolutionEndsAt: number;
  disputeCount: number; decision: string | null; court: string; chainTimestamp: number;
}
export type SaleStatus = 'open' | 'upcoming' | 'closed' | 'paused' | 'soldout' | 'cancelled';
export function saleStatus(e: ChainEvent, now = Math.floor(Date.now() / 1000)): SaleStatus {
  if (e.lifecycle === 'CANCELLED') return 'cancelled';
  if (!e.active) return 'paused';
  if (now >= e.saleEnd) return 'closed';
  if (e.sold >= e.maxSupply) return 'soldout';
  return now < e.saleStart ? 'upcoming' : 'open';
}
export interface EventView extends ChainEvent, EventMetadata { metadataId: string | null; status: SaleStatus; metadataAvailable: boolean; chainTimestamp?: number; }
export interface CheckinEventsPage { items: EventView[]; total: number; managesEvents: boolean; }
export interface RefundStatus { amount: string; claimable: boolean; refunded: boolean; }
export interface EventFinancials {
  gross: string; escrow: string; refundLiability: string; refunded: string; withdrawable: string; withdrawn: string;
  finalized: boolean; cancellationAvailable: boolean; settlementAvailable: boolean; lifecycle: EventLifecycle;
}
export interface TicketView { tokenId: string; eventId: string; owner: string; used: boolean; nonce: string; tokenURI: string; event: EventView; refund?: RefundStatus; disputeFiled?: boolean; }
export interface Deployment {
  address: string; chainId: number; blockNumber: number; blockHash: string; transactionHash: string;
  genesisHash: string; admin: string; rpcUrl: string; name: string; explorer: string | null;
  version?: ContractVersion;
  court?: string;
  instanceId?: string;
  runtimeCodeHash?: string;
}
export interface AppConfig { deployment: Omit<Deployment, 'rpcUrl'> & { rpcUrl?: string }; proofTtl: number; confirmations: number; }
export interface WalletSession { address: string; organizer: boolean; admin: boolean; }
export interface TransactionView { transactionHash: string; blockNumber: number; type: string; eventId?: string; tokenId?: string; buyer?: string; quantity?: number; totalPaid?: string; payload?: Record<string, string>; }
export interface CheckinLogView { transactionHash?: string; tokenId: string; eventId: string; staff: string; result: string; createdAt: string; }
export const statusLabels: Record<SaleStatus, string> = { open: 'Đang mở bán', upcoming: 'Sắp mở bán', closed: 'Đã đóng bán', paused: 'Tạm dừng bán', soldout: 'Hết vé', cancelled: 'Đã hủy' };
