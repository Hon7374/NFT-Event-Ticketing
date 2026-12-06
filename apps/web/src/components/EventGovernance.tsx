import { useEffect, useId, useState, type FormEvent } from 'react';
import { Contract, ZeroAddress, concat, id, zeroPadValue } from 'ethers';
import { type EventView, type GovernanceStatus, type TransactionView } from '@nfticket/shared';
import { Link } from 'react-router-dom';
import { useWallet } from '../context/Wallet';
import { useRemote } from '../hooks/useRemote';
import { useTransaction } from '../hooks/useTransaction';
import { api } from '../lib/api';
import { humanError } from '../lib/errors';
import { dateTime, Empty, ErrorState, eth, Loading, Pagination, short, TxNotice } from './UI';

const safeAbi = [
  'function nonce() view returns (uint256)',
  'function getOwners() view returns (address[])',
  'function getTransactionHash(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,uint256) view returns (bytes32)',
  'function approvedHashes(address,bytes32) view returns (uint256)',
  'function approveHash(bytes32)',
  'function execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes) returns (bool)',
];
const walletDecisionTopic = id('DecisionRecorded(uint256,bytes32,uint256)');
type Evidence = { description: string; commitment: string; attachment?: { type: 'image/png' | 'image/jpeg' | 'image/webp'; base64: string } };
const phaseLabels: Record<GovernanceStatus['phase'], string> = {
  UPCOMING: 'Sắp diễn ra', SALE_OPEN: 'Đang mở bán', SALE_CLOSED: 'Đã đóng bán', ONGOING: 'Đang diễn ra',
  DISPUTE_WINDOW: 'Đang nhận khiếu nại', DISPUTED: 'Đang chờ phân xử', RESOLVED: 'Đã phân xử',
  REFUND_AVAILABLE: 'Có khoản hoàn', FINALIZED: 'Đã quyết toán', CANCELLED: 'Đã hủy',
  SETTLEMENT_AVAILABLE: 'Có thể quyết toán',
};

function percentToBps(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ''] = normalized.split('.');
  const bps = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return bps <= 10000 ? bps : null;
}

function CourtPanel({ eventId, status, eventDetails }: { eventId: string; status: GovernanceStatus; eventDetails?: EventView }) {
  const wallet = useWallet(), tx = useTransaction();
  const form = useId();
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [evidenceError, setEvidenceError] = useState('');
  const [decisionAction, setDecisionAction] = useState<'approve' | 'execute' | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [proposal, setProposal] = useState({ percentage: '', decision: '' });
  const isOpen = status.phase === 'DISPUTED' && status.chainTimestamp < status.resolutionEndsAt;
  const refundBps = percentToBps(proposal.percentage);
  const validDraft = refundBps !== null && /^0x[0-9a-fA-F]{64}$/.test(proposal.decision);
  const exposure = eventDetails && refundBps !== null ? {
    refundPerTicket: BigInt(eventDetails.price) * BigInt(refundBps) / 10000n,
    gross: BigInt(eventDetails.revenue),
    sold: BigInt(eventDetails.sold),
  } : null;
  const reserve = exposure ? exposure.refundPerTicket * exposure.sold : null;
  const quorum = useRemote<{ safeTxHash: string; nonce: string; threshold: number; owners: Array<{ address: string; approved: boolean }> }>(
    validDraft && isOpen ? `/events/${eventId}/governance/quorum?${new URLSearchParams({ refundBps: String(refundBps), decision: proposal.decision })}` : null, wallet.revision);
  const approvalCount = quorum.data?.owners.filter(owner => owner.approved).length ?? 0;
  const hasQuorum = Boolean(quorum.data && approvalCount >= quorum.data.threshold);
  const approvedByWallet = quorum.data?.owners.some(owner =>
    owner.approved && owner.address.toLowerCase() === wallet.address?.toLowerCase());
  const history = useRemote<{ items: TransactionView[]; total: number }>(
    `/events/${eventId}/governance/history?page=${historyPage}&limit=10`, wallet.revision);
  async function read(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const tokenId = String(new FormData(event.currentTarget).get('tokenId'));
    setEvidence(null); setEvidenceError('');
    try {
      const item = await api<Evidence>(`/events/${eventId}/governance/evidence/${tokenId}`);
      setEvidence(item);
    } catch (error) {
      setEvidenceError(humanError(error));
    }
  }
  async function handleDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    const bps = percentToBps(String(fields.get('percentage')));
    if (bps === null) return;
    const decision = String(fields.get('decision'));
    const execute = fields.get('intent') === 'execute';
    if (!isOpen || !validDraft || tx.busy || (execute && !hasQuorum)) return;
    setDecisionAction(execute ? 'execute' : 'approve');
    await tx.run(async () => {
      const signer = await wallet.signer();
      const ticket = await wallet.contract();
      const safe = new Contract(status.court, safeAbi, signer);
      const data = ticket.interface.encodeFunctionData('resolveDispute', [eventId, bps, decision]);
      const args = [await ticket.getAddress(), 0n, data, 0, 0n, 0n, 0n, ZeroAddress, ZeroAddress] as const;
      const nonce = await safe.getFunction('nonce')() as bigint;
      const hash = await safe.getFunction('getTransactionHash')(...args, nonce) as string;
      if (!execute) return safe.getFunction('approveHash')(hash);
      const owners = await safe.getFunction('getOwners')() as string[];
      const approvals = await Promise.all(owners.map(async owner => ({
        owner: owner.toLowerCase(),
        approved: (await safe.getFunction('approvedHashes')(owner, hash) as bigint) !== 0n,
      })));
      const signed = approvals.filter(entry => entry.approved).map(entry => entry.owner).sort().slice(0, 2);
      if (signed.length !== 2) throw new Error('Cần hai trọng tài duyệt chính xác cùng quyết định và cùng nonce Safe.');
      const signatures = concat(signed.map(owner => concat([zeroPadValue(owner, 32), zeroPadValue('0x', 32), '0x01'])));
      return safe.getFunction('execTransaction')(...args, signatures);
    }, execute ? receipt => {
      if (!receipt.logs.some(log => log.address.toLowerCase() === wallet.config!.deployment.address.toLowerCase() &&
          log.topics[0] === walletDecisionTopic)) throw new Error('Safe chưa ghi nhận quyết định phân xử.');
    } : undefined);
  }

  return <section className="court-workspace" aria-label="Trọng tài Safe">
    <div className="court-evidence">
    <h3>Dòng thời gian hồ sơ</h3>
    {history.error ? <ErrorState message={history.error} retry={history.reload}/> : history.loading ? <Loading/> :
      history.data?.items.length ? <>
        <ol className="case-timeline">{history.data.items.map(item => <li key={`${item.transactionHash}:${item.type}:${item.tokenId ?? ''}`}>
          {item.type === 'DisputeFiled' ? `Khiếu nại NFT #${item.tokenId}` :
            item.type === 'DecisionRecorded' ? 'Ghi quyết định Safe' : 'Đã phân xử'} · block {item.blockNumber}
          <details className="court-technical"><summary>Mã giao dịch</summary><code>{item.transactionHash}</code></details>
        </li>)}</ol>
        <Pagination page={historyPage} total={history.data.total} limit={10} onChange={setHistoryPage}/>
      </> : <p>Chưa có khiếu nại đã được xác nhận.</p>}
    <form method="post" onSubmit={event => void read(event)}>
      <label className="field" htmlFor={`${form}-token`}>Mã NFT để xem bằng chứng
        <input id={`${form}-token`} name="tokenId" required pattern="[1-9][0-9]{0,14}" inputMode="numeric"/>
      </label>
      <button className="btn secondary" type="submit">Xem bằng chứng</button>
    </form>
    <div role="status">{evidenceError}{evidence && <><p>{evidence.description}</p><details className="court-technical"><summary>Mã xác thực bằng chứng</summary><code>{evidence.commitment}</code></details></>}</div>
    {evidence?.attachment && <a download={`bang-chung.${evidence.attachment.type.split('/')[1]}`}
      href={`data:${evidence.attachment.type};base64,${evidence.attachment.base64}`}>Tải ảnh bằng chứng</a>}
    </div>
    {isOpen &&
      <form className="court-proposal" method="post" onSubmit={event => void handleDecision(event)}>
        <h3>Đề xuất phân xử</h3>
        <label className="field" htmlFor={`${form}-rate`}>Tỷ lệ hoàn (%)
          <input id={`${form}-rate`} name="percentage" type="text" inputMode="decimal" maxLength={6} required
            placeholder="0–100" aria-invalid={Boolean(proposal.percentage && refundBps === null)} value={proposal.percentage}
            onChange={event => setProposal(previous => ({ ...previous, percentage: event.target.value }))}/>
        </label>
        {proposal.percentage && refundBps === null && <p className="form-error">Nhập tỷ lệ từ 0 đến 100, tối đa hai chữ số thập phân.</p>}
        {exposure && reserve !== null && <dl className="court-exposure">
          <dt>Hoàn mỗi vé</dt><dd>{eth(exposure.refundPerTicket.toString())} ETH</dd>
          <dt>Tổng dự phòng hoàn</dt><dd>{eth(reserve.toString())} ETH</dd>
          <dt>Doanh thu còn lại dự kiến</dt><dd>{eth((exposure.gross - reserve).toString())} ETH</dd>
        </dl>}
        <details className="court-technical"><summary>Chi tiết kỹ thuật của đề xuất</summary>
        <label className="field" htmlFor={`${form}-decision`}>Hash quyết định của hội đồng
          <input id={`${form}-decision`} name="decision" pattern="0x[0-9A-Fa-f]{64}" required spellCheck={false} value={proposal.decision}
            onChange={event => setProposal(previous => ({ ...previous, decision: event.target.value }))}/>
        </label>
        {quorum.data && <dl className="court-hashes">
          <dt>Nonce Safe</dt><dd>{quorum.data.nonce}</dd>
          <dt>Hash đề xuất Safe</dt><dd><code>{quorum.data.safeTxHash}</code></dd>
        </dl>}
        </details>
        {quorum.error && <ErrorState message={quorum.error} retry={quorum.reload}/>}
        {quorum.data && <>
          <div className="court-quorum">
            <p role="status"><strong>{approvalCount}/{quorum.data.owners.length} trọng tài đã duyệt</strong>
              <span>{decisionAction === 'execute' && tx.state?.phase === 'pending' ? 'Đang thực thi'
                : hasQuorum ? 'Đủ chữ ký · Chờ thực thi' : `Cần ${quorum.data.threshold} lượt duyệt để thực thi`}</span>
            </p>
            <ul>{quorum.data.owners.map(owner => <li key={owner.address}>
              <code title={owner.address}>{short(owner.address)}</code>
              <span className={`badge ${owner.approved ? 'open' : 'neutral'}`}>{owner.approved ? 'Đã duyệt' : 'Chưa duyệt'}</span>
            </li>)}</ul>
          </div>
        </>}
        <div className="court-actions">
          <button className="btn secondary" type="submit" name="intent" value="approve" disabled={tx.busy || !validDraft || !quorum.data || approvedByWallet}>Duyệt trong Safe</button>
          <button className="btn primary" type="submit" name="intent" value="execute" disabled={tx.busy || !validDraft || !hasQuorum}>Thực thi sau hai lượt duyệt</button>
        </div>
      </form>}
    <TxNotice state={tx.state}/>
  </section>;
}

export function EventGovernance({ eventId, caseWorkspace = false, eventDetails }: { eventId: string; caseWorkspace?: boolean; eventDetails?: EventView }) {
  const wallet = useWallet(), tx = useTransaction();
  const endpoint = `/events/${eventId}/governance`;
  const current = useRemote<GovernanceStatus>(endpoint, wallet.config?.deployment.address);
  const court = useRemote<{ isOwner: boolean }>(wallet.session ? endpoint + '/court' : null, wallet.session?.address);
  const reload = current.reload;
  useEffect(() => {
    reload();
    const timer = setInterval(reload, 15000);
    return () => clearInterval(timer);
  }, [reload, wallet.revision]);
  if (current.loading) return <Loading/>;
  if (current.error) return <ErrorState message={current.error} retry={current.reload}/>;
  const status = current.data;
  if (!status) return null;
  if (caseWorkspace && court.loading) return <Loading/>;
  if (caseWorkspace && court.error) return <ErrorState message={court.error} retry={court.reload}/>;
  if (caseWorkspace && !court.data?.isOwner) return <Empty title="Hồ sơ dành cho trọng tài" text="Cần xác thực ví có quyền trong Safe."/>;
  const timedOut = status.phase === 'DISPUTED' && status.chainTimestamp >= status.resolutionEndsAt;
  return <section id="governance" className="panel event-governance">
    <h2>Phân xử và quyết toán</h2>
    <p>{phaseLabels[status.phase]} · {status.disputeCount} khiếu nại</p>
    <p>Hạn khiếu nại {dateTime(status.filingEndsAt)}. Hạn phân xử {dateTime(status.resolutionEndsAt)}.</p>
    {status.decision && <div className="case-decision"><strong>Quyết định đã thực thi</strong><details className="court-technical"><summary>Hash quyết định</summary><code>{status.decision}</code></details></div>}
    {timedOut && wallet.address && <button className="btn secondary" type="button" disabled={tx.busy}
      onClick={() => void tx.run(async () => (await wallet.contract()).getFunction('resolveTimedOutDispute')(eventId))}>
      Kích hoạt hoàn tiền khi hết hạn phân xử
    </button>}
    <TxNotice state={tx.state}/>
    {court.data?.isOwner && (caseWorkspace ? <CourtPanel eventId={eventId} status={status} eventDetails={eventDetails} key={wallet.session?.address}/>
      : <Link className="btn secondary" to={`/governance?case=${eventId}`}>Mở hồ sơ phân xử</Link>)}
  </section>;
}
