import { Contract, FetchRequest, JsonRpcProvider, ZeroHash, verifyTypedData, TypedDataEncoder } from 'ethers';
import { contractAbi, proofDomain, proofMessage, checkinTypes, lifecycles, type ChainEvent, type Deployment, type CheckinProof, type EventFinancials, type WalletSession } from '@nfticket/shared';
import { env } from '../config/index.js';
import { ApiError } from '../utils/errors.js';

export class ChainService {
  readonly provider: JsonRpcProvider;
  readonly contract: Contract;
  readonly scope: string;
  ready = false;
  constructor(readonly deployment: Deployment, rpcUrl = env.RPC_URL) {
    const request = new FetchRequest(rpcUrl);
    request.timeout = 5000;
    this.provider = new JsonRpcProvider(request, undefined, { cacheTimeout: -1 });
    this.contract = new Contract(deployment.address, contractAbi(deployment.version), this.provider);
    this.scope = `${deployment.chainId}:${deployment.address.toLowerCase()}:${deployment.blockHash}`;
  }
  get isV2() { return this.deployment.version === 2 || this.deployment.version === 3; }
  get isV3() { return this.deployment.version === 3; }
  async assertReady() {
    try {
      const network = await this.provider.getNetwork();
      const receipt = await this.provider.getTransactionReceipt(this.deployment.transactionHash);
      if (Number(network.chainId) !== this.deployment.chainId || !receipt || receipt.status !== 1 ||
          receipt.blockHash !== this.deployment.blockHash || receipt.blockNumber !== this.deployment.blockNumber ||
          receipt.contractAddress?.toLowerCase() !== this.deployment.address.toLowerCase() ||
          await this.provider.getCode(this.deployment.address) === '0x' ||
          (this.isV2 && await this.contract.getFunction('CONTRACT_VERSION')().catch(() => 0n) !== BigInt(this.deployment.version ?? 1))) {
        throw new ApiError(503, 'DEPLOYMENT_MISMATCH', 'Blockchain đã reset hoặc cấu hình không khớp. Deploy lại và khởi động lại API.');
      }
      this.ready = true;
    } catch (error) {
      this.ready = false;
      throw error;
    }
  }
  async now() { const b = await this.provider.getBlock('latest'); if (!b) throw new Error('No latest block'); return b.timestamp; }
  async roles(address: string): Promise<WalletSession> {
    const role = await this.contract.getFunction('ORGANIZER_ROLE')() as string;
    const [organizer, admin] = await Promise.all([this.contract.getFunction('hasRole')(role, address), this.contract.getFunction('hasRole')(ZeroHash, address)]);
    return { address, organizer: Boolean(organizer), admin: Boolean(admin) };
  }
  async event(id: string, blockTag?: number): Promise<ChainEvent> {
    const [r, lifecycle] = await Promise.all([
      this.contract.getFunction('getEventDetails')(id, { blockTag }) as Promise<readonly bigint[]>,
      this.isV2 ? this.lifecycle(id, blockTag) : undefined,
    ]);
    const offset = this.isV3 ? 1 : 0;
    return { eventId: r[0]!.toString(), organizer: String(r[1]!).toLowerCase(), price: r[2]!.toString(), maxSupply: Number(r[3]!), ...(this.isV3 ? { maxPerWallet: Number(r[4]!) } : {}), sold: Number(r[4 + offset]!), saleStart: Number(r[5 + offset]!), saleEnd: Number(r[6 + offset]!), eventStart: Number(r[7 + offset]!), eventEnd: Number(r[8 + offset]!), active: Boolean(r[9 + offset]!), metadataURI: String(r[10 + offset]!), revenue: r[11 + offset]!.toString(), withdrawable: r[12 + offset]!.toString(), ...(lifecycle ? { lifecycle } : {}) };
  }
  private async lifecycle(id: string, blockTag?: number) {
    const index = Number(await this.contract.getFunction('getEventLifecycle')(id, { blockTag }));
    const lifecycle = lifecycles[index];
    if (!lifecycle) throw new Error('Unsupported event lifecycle');
    return lifecycle;
  }
  async financials(id: string): Promise<EventFinancials> {
    this.requireV2();
    const blockTag = await this.provider.getBlockNumber();
    const [row, lifecycle] = await Promise.all([
      this.contract.getFunction('getEventFinancials')(id, { blockTag }) as Promise<readonly [bigint, bigint, bigint, bigint, bigint, bigint, boolean, boolean]>,
      this.lifecycle(id, blockTag),
    ]);
    const [gross, escrow, refundLiability, refunded, withdrawable, withdrawn, finalized, cancellationAvailable] = row;
    return { gross: String(gross), escrow: String(escrow), refundLiability: String(refundLiability), refunded: String(refunded),
      withdrawable: String(withdrawable), withdrawn: String(withdrawn), finalized, cancellationAvailable,
      settlementAvailable: lifecycle === 'COMPLETED' && !finalized, lifecycle };
  }
  requireV2() {
    if (!this.isV2) throw new ApiError(409, 'CONTRACT_VERSION_UNSUPPORTED', 'Nghiệp vụ này cần deployment NFTicket V2 trở lên.');
  }
  async requireOrganizer(address: string) {
    if (!(await this.roles(address)).organizer) throw new ApiError(403, 'ORGANIZER_REQUIRED', 'Ví chưa được cấp quyền tổ chức.');
  }
  async requireOwner(eventId: string, address: string) {
    const e = await this.event(eventId);
    if (e.organizer !== address.toLowerCase()) throw new ApiError(403, 'EVENT_OWNER_REQUIRED', 'Chỉ người tổ chức sự kiện này được quản lý.');
    return e;
  }
  async requireStaff(eventId: string, address: string) {
    if (!await this.contract.getFunction('isCheckinStaff')(eventId, address)) throw new ApiError(403, 'UNAUTHORIZED_STAFF', 'Ví không có quyền check-in sự kiện này.');
  }
  async ticketStatus(tokenId: string) {
    try {
      const r = await this.contract.getFunction('getTicketStatus')(tokenId) as readonly [bigint, string, boolean, bigint, bigint?, boolean?, boolean?];
      return { tokenId, eventId: r[0]!.toString(), owner: r[1].toLowerCase(), used: r[2], nonce: r[3].toString(),
        ...(this.isV2 && r[4] !== undefined ? { refund: { amount: String(r[4]!), claimable: r[5] === true, refunded: r[6] === true } } : {}) };
    } catch (err) {
      if ((err as { code?: string }).code === 'CALL_EXCEPTION') throw new ApiError(404, 'TICKET_NOT_FOUND', 'Vé không tồn tại trên Blockchain.');
      throw err;
    }
  }
  async ticket(tokenId: string) {
    const status = await this.ticketStatus(tokenId);
    return { ...status, tokenURI: await this.contract.getFunction('tokenURI')(tokenId) as string };
  }
  async verifyProof(proof: CheckinProof, staff: string) {
    if (proof.chainId !== this.deployment.chainId || proof.contract.toLowerCase() !== this.deployment.address.toLowerCase()) throw new ApiError(400, 'WRONG_DOMAIN', 'QR thuộc mạng hoặc hợp đồng khác.');
    await this.requireStaff(proof.eventId, staff);
    const now = Math.max(await this.now(), Math.floor(Date.now() / 1000));
    if (proof.deadline < now) throw new ApiError(409, 'QR_EXPIRED', 'QR đã hết hạn. Yêu cầu chủ vé tạo mã mới.');
    if (proof.deadline > now + 120) throw new ApiError(400, 'QR_TTL', 'Thời hạn QR vượt quá giới hạn.');
    const ticket = await this.ticket(proof.tokenId);
    if (ticket.eventId !== proof.eventId) throw new ApiError(409, 'WRONG_EVENT', 'Vé không thuộc sự kiện được chọn.');
    if (ticket.used) throw new ApiError(409, 'TICKET_USED', 'Vé đã được sử dụng.');
    if (ticket.refund?.refunded) throw new ApiError(409, 'TICKET_REFUNDED', 'Vé đã được hoàn tiền.');
    if (ticket.nonce !== proof.nonce) throw new ApiError(409, 'STALE_NONCE', 'QR đã bị thu hồi hoặc vé đã chuyển chủ.');
    const domain = proofDomain(proof.chainId, proof.contract);
    const message = proofMessage(proof);
    const ownerCode = await this.provider.getCode(ticket.owner);
    let valid = false;
    if (ownerCode === '0x') {
      try { valid = verifyTypedData(domain, checkinTypes, message, proof.signature).toLowerCase() === ticket.owner; } catch { /* invalid signature */ }
    } else {
      const owner = new Contract(ticket.owner, ['function isValidSignature(bytes32,bytes) view returns (bytes4)'], this.provider);
      try { valid = await owner.getFunction('isValidSignature')(TypedDataEncoder.hash(domain, checkinTypes, message), proof.signature) === '0x1626ba7e'; } catch { /* invalid ERC-1271 proof */ }
    }
    if (!valid) throw new ApiError(409, 'INVALID_SIGNATURE', 'Chữ ký không thuộc chủ sở hữu NFT hiện tại.');
    const e = await this.event(proof.eventId);
    if (e.lifecycle === 'CANCELLED') throw new ApiError(409, 'EVENT_CANCELLED', 'Sự kiện đã hủy.');
    const chainNow = await this.now();
    if (chainNow + 3600 < e.eventStart || chainNow > e.eventEnd) throw new ApiError(409, 'CHECKIN_CLOSED', 'Chỉ check-in từ 1 giờ trước sự kiện đến khi kết thúc.');
    return ticket;
  }
}
