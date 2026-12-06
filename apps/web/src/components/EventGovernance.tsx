import { useEffect, useId, useState, type FormEvent } from 'react';
import { Contract, ZeroAddress, concat, id, zeroPadValue } from 'ethers';
import { type GovernanceStatus, type TransactionView } from '@nfticket/shared';
import { useWallet } from '../context/Wallet';
import { useRemote } from '../hooks/useRemote';
import { useTransaction } from '../hooks/useTransaction';
import { api } from '../lib/api';
import { humanError } from '../lib/errors';
import { dateTime, ErrorState, Loading, Pagination, TxNotice } from './UI';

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

function CourtPanel({ eventId, status }: { eventId: string; status: GovernanceStatus }) {
  const wallet = useWallet(), tx = useTransaction();
  const form = useId();
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [evidenceError, setEvidenceError] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [proposal, setProposal] = useState({ refundBps: '', decision: '' });
  const isOpen = status.phase === 'DISPUTED' && status.chainTimestamp < status.resolutionEndsAt;
  const validDraft = /^\d{1,5}$/.test(proposal.refundBps) && Number(proposal.refundBps) <= 10000 &&
    /^0x[0-9a-fA-F]{64}$/.test(proposal.decision);
  const quorum = useRemote<{ nonce: string; threshold: number; owners: Array<{ address: string; approved: boolean }> }>(
    validDraft && isOpen ? `/events/${eventId}/governance/quorum?${new URLSearchParams(proposal)}` : null, wallet.revision);
  const approvalCount = quorum.data?.owners.filter(owner => owner.approved).length ?? 0;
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
    const bps = Number(fields.get('refundBps'));
    const decision = String(fields.get('decision'));
    const execute = fields.get('intent') === 'execute';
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

  return <section aria-label="Trọng tài Safe">
    <h3>Hồ sơ tranh chấp của sự kiện</h3>
    {history.error ? <ErrorState message={history.error} retry={history.reload}/> : history.loading ? <Loading/> :
      history.data?.items.length ? <>
        <ul>{history.data.items.map(item => <li key={`${item.transactionHash}:${item.type}:${item.tokenId ?? ''}`}>
          {item.type === 'DisputeFiled' ? `Khiếu nại NFT #${item.tokenId}` :
            item.type === 'DecisionRecorded' ? 'Ghi quyết định Safe' : 'Đã phân xử'} · block {item.blockNumber}
        </li>)}</ul>
        <Pagination page={historyPage} total={history.data.total} limit={10} onChange={setHistoryPage}/>
      </> : <p>Chưa có khiếu nại đã được xác nhận.</p>}
    <form method="post" onSubmit={event => void read(event)}>
      <label className="field" htmlFor={`${form}-token`}>Mã NFT để xem bằng chứng
        <input id={`${form}-token`} name="tokenId" required pattern="[1-9][0-9]{0,14}" inputMode="numeric"/>
      </label>
      <button className="btn secondary" type="submit">Xem bằng chứng</button>
    </form>
    <div role="status">{evidenceError}{evidence && <><p>{evidence.description}</p><code>{evidence.commitment}</code></>}</div>
    {evidence?.attachment && <a download={`bang-chung.${evidence.attachment.type.split('/')[1]}`}
      href={`data:${evidence.attachment.type};base64,${evidence.attachment.base64}`}>Tải ảnh bằng chứng</a>}
    {isOpen &&
      <form method="post" onSubmit={event => void handleDecision(event)}>
        <label className="field" htmlFor={`${form}-rate`}>Tỷ lệ hoàn (điểm cơ bản, 10.000 = 100%)
          <input id={`${form}-rate`} name="refundBps" type="number" min={0} max={10000} step={1} required value={proposal.refundBps}
            onChange={event => setProposal(previous => ({ ...previous, refundBps: event.target.value }))}/>
        </label>
        <label className="field" htmlFor={`${form}-decision`}>Hash quyết định của hội đồng
          <input id={`${form}-decision`} name="decision" pattern="0x[0-9A-Fa-f]{64}" required spellCheck={false} value={proposal.decision}
            onChange={event => setProposal(previous => ({ ...previous, decision: event.target.value }))}/>
        </label>
        {quorum.error && <ErrorState message={quorum.error} retry={quorum.reload}/>}
        {quorum.data && <>
          <p role="status">{approvalCount}/{quorum.data.threshold} lượt duyệt · Safe nonce {quorum.data.nonce}</p>
          <progress aria-label="Lượt duyệt quyết định trong Safe"
            max={quorum.data.threshold} value={Math.min(approvalCount, quorum.data.threshold)}/>
          <ul>{quorum.data.owners.map(owner => <li key={owner.address}>
            <code>{owner.address}</code> · {owner.approved ? 'Đã duyệt' : 'Chưa duyệt'}
          </li>)}</ul>
        </>}
        <button className="btn secondary" type="submit" name="intent" value="approve" disabled={tx.busy}>Duyệt trong Safe</button>
        <button className="btn primary" type="submit" name="intent" value="execute" disabled={tx.busy}>Thực thi sau hai lượt duyệt</button>
      </form>}
    <TxNotice state={tx.state}/>
  </section>;
}

export function EventGovernance({ eventId }: { eventId: string }) {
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
  const timedOut = status.phase === 'DISPUTED' && status.chainTimestamp >= status.resolutionEndsAt;
  return <section className="panel event-governance">
    <h2>Phân xử và quyết toán</h2>
    <p>{phaseLabels[status.phase]} · {status.disputeCount} khiếu nại</p>
    <p>Hạn khiếu nại {dateTime(status.filingEndsAt)}. Hạn phân xử {dateTime(status.resolutionEndsAt)}.</p>
    {status.decision && <p>Hash quyết định <code>{status.decision}</code></p>}
    {timedOut && wallet.address && <button className="btn secondary" type="button" disabled={tx.busy}
      onClick={() => void tx.run(async () => (await wallet.contract()).getFunction('resolveTimedOutDispute')(eventId))}>
      Kích hoạt hoàn tiền khi hết hạn phân xử
    </button>}
    <TxNotice state={tx.state}/>
    {court.data?.isOwner && <CourtPanel eventId={eventId} status={status} key={wallet.session?.address}/>}
  </section>;
}
