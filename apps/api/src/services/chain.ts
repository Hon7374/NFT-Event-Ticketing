import { Contract, FetchRequest, JsonRpcProvider, ZeroHash, keccak256, verifyTypedData, TypedDataEncoder } from 'ethers';
import { contractAbi, proofDomain, proofMessage, checkinTypes, lifecycles, governancePhases, isIsolatedRpcUrl, type ChainEvent, type Deployment, type CheckinProof, type EventFinancials, type GovernanceStatus, type WalletSession } from '@nfticket/shared';
import { env } from '../config/index.js';
import { ApiError } from '../utils/errors.js';

// Runtime bytecode from the locked @safe-global/safe-smart-account 1.5.0 artifact.
const safeSingletonHash = '0xdda019cbd7c867a533a2a86e5c53434fdc50b13122b5a5ddb4a8df61b31c20f2';

export class ChainService {
  readonly provider: JsonRpcProvider;
  readonly contract: Contract;
  readonly scope: string;
  ready = false;
  constructor(readonly deployment: Deployment, rpcUrl = env.RPC_URL) {
    if (deployment.chainId !== 31337 || !isIsolatedRpcUrl(rpcUrl)) {
      throw new Error('NFTicket may connect only to a Hardhat loopback RPC on chain 31337.');
    }
    const request = new FetchRequest(rpcUrl);
    request.timeout = 5000;
    this.provider = new JsonRpcProvider(request, undefined, { cacheTimeout: -1 });
    this.contract = new Contract(deployment.address, contractAbi(deployment.version), this.provider);
    this.scope = `${deployment.chainId}:${deployment.address.toLowerCase()}:${deployment.blockHash}`;
  }
  get isV2() { return (this.deployment.version ?? 1) >= 2; }
  get isV3() { return (this.deployment.version ?? 1) >= 3; }
  async assertReady() {
    try {
      const [network, receipt, code, metadata, genesis] = await Promise.all([
        this.provider.getNetwork(),
        this.provider.getTransactionReceipt(this.deployment.transactionHash),
        this.provider.getCode(this.deployment.address),
        this.provider.send('hardhat_metadata', []) as Promise<{ chainId?: number; instanceId?: string; forkedNetwork?: unknown }>,
        this.provider.getBlock(0),
      ]);
      if (Number(network.chainId) !== this.deployment.chainId || !receipt || receipt.status !== 1 ||
          receipt.blockHash !== this.deployment.blockHash || receipt.blockNumber !== this.deployment.blockNumber ||
          receipt.contractAddress?.toLowerCase() !== this.deployment.address.toLowerCase() ||
          code === '0x' || metadata?.chainId !== 31337 || !metadata.instanceId || metadata.forkedNetwork != null ||
          genesis?.hash !== this.deployment.genesisHash ||
          (this.isV2 && await this.contract.getFunction('CONTRACT_VERSION')().catch(() => 0n) !== BigInt(this.deployment.version ?? 1))) {
        throw new ApiError(503, 'DEPLOYMENT_MISMATCH', 'Blockchain đã reset hoặc cấu hình không khớp. Deploy lại và khởi động lại API.');
      }
      if (this.deployment.version === 4) {
        const court = await this.contract.getFunction('court')() as string;
        if (metadata.instanceId !== this.deployment.instanceId || keccak256(code) !== this.deployment.runtimeCodeHash ||
            court.toLowerCase() !== this.deployment.court?.toLowerCase()) {
          throw new ApiError(503, 'DEPLOYMENT_MISMATCH', 'Không xác minh được deployment V4 trên Hardhat Local.');
        }
        const proxy = new Contract(court, ['function masterCopy() view returns (address)'], this.provider);
        const singleton = await proxy.getFunction('masterCopy')() as string;
        if (keccak256(await this.provider.getCode(singleton)) !== safeSingletonHash) {
          throw new ApiError(503, 'DEPLOYMENT_MISMATCH', 'Không xác minh được implementation Safe của deployment V4.');
        }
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
    const settlementAvailable = this.deployment.version === 4
      ? await this.governancePhase(id, blockTag) === 'SETTLEMENT_AVAILABLE'
      : lifecycle === 'COMPLETED' && !finalized;
    return { gross: String(gross), escrow: String(escrow), refundLiability: String(refundLiability), refunded: String(refunded),
      withdrawable: String(withdrawable), withdrawn: String(withdrawn), finalized, cancellationAvailable,
      settlementAvailable, lifecycle };
  }
  async governance(eventId: string, blockTag?: number): Promise<GovernanceStatus> {
    if (this.deployment.version !== 4) throw new ApiError(409, 'GOVERNANCE_UNAVAILABLE', 'Phân xử cần NFTicket V4.');
    const block = blockTag ?? await this.provider.getBlockNumber();
    const options = { blockTag: block };
    const [phase, deadlines, disputeCount, decision, blockData] = await Promise.all([
      this.governancePhase(eventId, block),
      this.contract.getFunction('disputeDeadlines')(eventId, options) as Promise<[bigint, bigint]>,
      this.contract.getFunction('disputeCount')(eventId, options) as Promise<bigint>,
      this.contract.getFunction('decisionHash')(eventId, options) as Promise<string>,
      this.provider.getBlock(block),
    ]);
    if (!blockData) throw new Error('Missing governance block');
    return { phase, filingEndsAt: Number(deadlines[0]), resolutionEndsAt: Number(deadlines[1]),
      disputeCount: Number(disputeCount), decision: decision === ZeroHash ? null : decision, court: this.deployment.court!,
      chainTimestamp: blockData.timestamp };
  }
  private async governancePhase(eventId: string, blockTag: number) {
    const phase = governancePhases[Number(await this.contract.getFunction('getGovernancePhase')(eventId, { blockTag }))];
    if (!phase) throw new Error('Unsupported governance phase');
    return phase;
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
        ...(this.deployment.version === 4 ? { disputeFiled: Boolean(await this.contract.getFunction('disputeFiledByTicket')(tokenId)) } : {}),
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
    const domain = proofDomain(proof.chainId, proof.contract, this.deployment.version);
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
