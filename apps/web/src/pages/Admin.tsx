import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus, CalendarDays, Ticket, Wallet, ScanLine, ArrowUpRight, Settings2, Pause, Play, X, Users, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { getAddress, id, Interface, ZeroAddress } from 'ethers';
import { contractAbi, metadataSchema, type EventFinancials, type EventMetadata, type EventView, type TransactionView } from '@nfticket/shared';
import toast from 'react-hot-toast';
import { useWallet } from '../context/Wallet';
import { useRemote } from '../hooks/useRemote';
import { useTransaction } from '../hooks/useTransaction';
import { api } from '../lib/api';
import { humanError } from '../lib/errors';
import { AuthGate, dateTime, Empty, ErrorState, eth, Loading, PageTitle, Pagination, short, TxNotice } from '../components/UI';
import { MetadataFields } from '../components/MetadataForm';
import { lifecycleLabels, transactionLabels, verifyFinancialReceipt } from '../lib/financial';

interface Overview { totalEvents: number; sold: number; revenue: string; withdrawable: string; checkedIn: number; transactions: TransactionView[]; }
interface EventStats { sold: number; remaining: number; revenue: string; withdrawable: string; checkedIn: number; transactions: TransactionView[]; }
function Transactions({ items }: { items: TransactionView[] }) {
  const { config } = useWallet();
  return items.length ? <div className="table-scroll"><table><thead><tr><th>Giao dịch</th><th>Sự kiện</th><th>Nghiệp vụ</th><th>Số lượng</th><th>Giá trị</th><th>Block</th></tr></thead><tbody>{items.map((t, i) => <tr key={`${t.transactionHash}:${i}`}><td>{config?.deployment.explorer ? <a className="text-link" href={`${config.deployment.explorer}/tx/${t.transactionHash}`} target="_blank" rel="noreferrer">{short(t.transactionHash)}<ArrowUpRight size={14}/></a> : <code title={t.transactionHash}>{short(t.transactionHash)}</code>}</td><td>#{t.eventId}</td><td>{transactionLabels[t.type] ?? t.type}</td><td>{t.quantity ?? '—'}</td><td>{(t.totalPaid ?? t.payload?.amount) !== undefined ? `${eth((t.totalPaid ?? t.payload?.amount)!)} ETH` : '—'}</td><td>{t.blockNumber}</td></tr>)}</tbody></table></div> : <Empty title="Chưa có giao dịch" text="Giao dịch đã được Blockchain xác nhận sẽ xuất hiện tại đây."/>;
}
function ManageEvent({ initial, close }: { initial: EventView; close: () => void }) {
  const wallet = useWallet(), tx = useTransaction();
  const { data: e, error: eventError, reload } = useRemote<EventView>(`/events/${initial.eventId}`, wallet.revision);
  const { data: stats, error: statsError, loading: statsLoading, reload: reloadStats } = useRemote<EventStats>(`/statistics/events/${initial.eventId}`, wallet.revision);
  const v2 = (wallet.config?.deployment.version ?? 1) >= 2;
  const { data: financials, error: financialError, reload: reloadFinancials } = useRemote<EventFinancials>(v2 ? `/events/${initial.eventId}/financials` : null, wallet.revision);
  const [confirmCancellation, setConfirmCancellation] = useState(false);
  useEffect(() => {
    const interval = setInterval(() => { reload(); if (v2) reloadFinancials(); }, 15000);
    return () => clearInterval(interval);
  }, [v2, reload, reloadFinancials]);
  const [metadata, setMetadata] = useState<EventMetadata>(initial), [staff, setStaff] = useState(''), [staffEnabled, setStaffEnabled] = useState(true), [saving, setSaving] = useState(false);
  const [staffResult, setStaffResult] = useState<string | null>(null);
  const event = e ?? initial;
  async function write(method: string, args: unknown[], action?: 'EventCancelled' | 'EventFinalized' | 'RevenueWithdrawn') {
    const address = wallet.config?.deployment.address;
    const verify = action && address ? verifyFinancialReceipt(address, action, event.eventId) : undefined;
    const receipt = await tx.run(async () => {
      await wallet.ensureSession();
      const contract = await wallet.contract();
      return contract.getFunction(method)(...args);
    }, verify);
    if (receipt) {
      reload();
      reloadFinancials();
      setConfirmCancellation(false);
      toast.success('Đã xác nhận thay đổi trên Blockchain.');
    }
  }
  async function saveMetadata(ev: FormEvent) {
    ev.preventDefault(); setSaving(true);
    try { await wallet.ensureSession(); const { name, description, location, image, category } = metadata; await api(`/events/${event.eventId}`, { method: 'PUT', body: JSON.stringify(metadataSchema.parse({ name, description, location, image, category })) }); toast.success('Đã cập nhật thông tin sự kiện.'); wallet.refresh(); }
    catch (err) { toast.error(humanError(err)); } finally { setSaving(false); }
  }
  const canChangeSale = Boolean(e && event.lifecycle !== 'CANCELLED' && Math.max(event.chainTimestamp ?? 0, Date.now() / 1000) < event.saleEnd);
  const canWithdraw = Boolean(e && BigInt(event.withdrawable) > 0n);
  return <section className="management-panel panel"><div className="panel-title"><div><span className="eyebrow">QUẢN LÝ SỰ KIỆN #{event.eventId}</span><h2>{event.name}</h2></div><button className="icon-button" onClick={close} aria-label="Đóng quản lý"><X/></button></div><div className="mini-stats"><span><b>{event.sold}</b>Vé đã bán</span><span><b>{event.maxSupply - event.sold}</b>Vé còn lại</span><span><b>{stats?.checkedIn ?? (statsLoading ? 'Đang tải' : '—')}</b>Đã check-in</span><span><b>{eth(event.withdrawable)} ETH</b>Có thể rút</span></div>{eventError && <ErrorState message={eventError} retry={reload}/>} {statsError && <ErrorState message={statsError} retry={reloadStats}/>}<div className="management-actions">{canChangeSale && <button className="btn secondary" disabled={tx.busy} onClick={() => void write('updateEventStatus', [event.eventId, !event.active])}>{event.active ? <Pause size={17}/> : <Play size={17}/>}{event.active ? 'Tạm dừng bán vé' : 'Mở lại bán vé'}</button>}{canWithdraw && <button className="btn primary" disabled={tx.busy} onClick={() => void write('withdrawEventRevenue', [event.eventId, wallet.address], v2 ? 'RevenueWithdrawn' : undefined)}><Wallet size={17}/>Rút doanh thu về ví</button>}<Link className="btn secondary" to={`/events/${event.eventId}`}>Xem trang sự kiện<ArrowUpRight size={17}/></Link></div>
    {financialError && <ErrorState message={financialError} retry={reloadFinancials}/>}
    {financials && <section className="staff-panel" aria-label="Ký quỹ và quyết toán">
      <h3>{lifecycleLabels[financials.lifecycle]}</h3>
      <div className="mini-stats">
        <span><b>{eth(financials.gross)} ETH</b>Doanh thu gốc</span>
        <span><b>{eth(financials.escrow)} ETH</b>Đang ký quỹ</span>
        <span><b>{eth(financials.refundLiability)} ETH</b>Còn phải hoàn</span>
        <span><b>{eth(financials.refunded)} ETH</b>Đã hoàn</span>
        <span><b>{eth(financials.withdrawn)} ETH</b>Đã rút</span>
      </div>
      <div className="management-actions">
        {financials.cancellationAvailable && !confirmCancellation && <button className="btn secondary" disabled={tx.busy} onClick={() => setConfirmCancellation(true)}>Hủy sự kiện</button>}
        {financials.cancellationAvailable && confirmCancellation && <div role="group" aria-label="Xác nhận hủy sự kiện">
          <p>Hủy vĩnh viễn. Chủ vé có thể nhận lại số ETH mua gốc.</p>
          <button className="btn secondary" disabled={tx.busy} onClick={() => setConfirmCancellation(false)}>Giữ sự kiện</button>
          <button className="btn primary" disabled={tx.busy} onClick={() => void write('cancelEvent', [event.eventId], 'EventCancelled')}>Xác nhận hủy</button>
        </div>}
        {financials.settlementAvailable && <button className="btn primary" disabled={tx.busy} onClick={() => void write('finalizeEvent', [event.eventId], 'EventFinalized')}>Quyết toán sự kiện</button>}
      </div>
    </section>}
    <TxNotice state={tx.state}/><div className="staff-panel"><h3><Users size={19}/>Nhân viên kiểm soát</h3><p>Cấp hoặc thu hồi quyền cho từng ví theo sự kiện này.</p><form className="staff-form" onSubmit={ev => { ev.preventDefault(); try { const address = getAddress(staff); void write('setCheckinStaff', [event.eventId, address, staffEnabled]); } catch { toast.error('Địa chỉ ví không hợp lệ.'); } }}><input aria-label="Địa chỉ ví nhân viên" placeholder="0x… địa chỉ ví nhân viên" value={staff} onChange={ev => { setStaff(ev.target.value); setStaffResult(null); }} required pattern="0x[0-9a-fA-F]{40}"/><select aria-label="Thao tác phân quyền" value={String(staffEnabled)} onChange={ev => setStaffEnabled(ev.target.value === 'true')}><option value="true">Cấp quyền</option><option value="false">Thu hồi quyền</option></select><button className="btn primary" disabled={tx.busy}>Xác nhận</button><button className="btn secondary" type="button" onClick={() => { void wallet.contract().then(c => c.getFunction('isCheckinStaff')(event.eventId, getAddress(staff))).then(allowed => setStaffResult(allowed ? 'Ví có quyền check-in sự kiện này.' : 'Ví chưa có quyền check-in.')).catch(err => toast.error(humanError(err))); }}>Kiểm tra quyền</button></form>{staffResult && <p className="info-strip">{staffResult}</p>}</div>{event.metadataAvailable ? <details className="edit-details"><summary>Chỉnh sửa nội dung, địa điểm và ảnh sự kiện</summary><form onSubmit={ev => void saveMetadata(ev)}><MetadataFields value={metadata} onChange={setMetadata}/><button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu thông tin'}</button></form></details> : <p className="muted">Thông tin sự kiện chưa được đồng bộ để chỉnh sửa.</p>}<h3>Giao dịch sự kiện</h3>{stats ? <Transactions items={stats.transactions}/> : statsError ? <ErrorState message={statsError} retry={reloadStats}/> : <Loading/>}</section>;
}
function GrantOrganizer() {
  const wallet = useWallet();
  const tx = useTransaction();
  const [input, setInput] = useState('');
  const [grant, setGrant] = useState<{ recipient: string; granter: string; hash: string; revoked: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (tx.busy || !wallet.session?.admin) return;
    const revoked = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'revoke';
    setError(null);
    let recipient: string;
    try {
      recipient = getAddress(input.trim());
      if (recipient === ZeroAddress) throw new Error();
    } catch {
      setError('Nhập địa chỉ ví nhận quyền hợp lệ.');
      return;
    }
    const granter = getAddress(wallet.session.address);
    const contractAddress = wallet.config!.deployment.address.toLowerCase();
    const role = id('ORGANIZER_ROLE');
    const contractInterface = new Interface(contractAbi(wallet.config!.deployment.version));
    const receipt = await tx.run(async () => {
      if (!(await wallet.ensureSession()).admin) throw new Error('Ví hiện tại chưa có quyền quản trị.');
      const contract = await wallet.contract();
      const hasRole = Boolean(await contract.getFunction('hasRole')(role, recipient));
      if (hasRole !== revoked) {
        throw new Error(revoked ? 'Ví này chưa có quyền Nhà tổ chức.' : `Ví ${recipient} đã có quyền Nhà tổ chức.`);
      }
      return contract.getFunction(revoked ? 'revokeRole' : 'grantRole')(role, recipient);
    }, receipt => {
      const confirmed = receipt.logs.some(log => {
        if (log.address.toLowerCase() !== contractAddress) return false;
        const event = contractInterface.parseLog(log);
        return event?.name === (revoked ? 'RoleRevoked' : 'RoleGranted') && event.args.role === role &&
          getAddress(String(event.args.account)) === recipient && getAddress(String(event.args.sender)) === granter;
      });
      if (!confirmed) throw new Error('Giao dịch chưa ghi nhận thay đổi quyền. Hãy kiểm tra lại quyền của ví.');
    });
    if (receipt) {
      setGrant({ recipient, granter, hash: receipt.hash, revoked });
      setInput('');
    }
  }

  return <section className="panel admin-role" aria-labelledby="grant-title">
    <h2 id="grant-title"><ShieldCheck size={22}/>Cấp quyền nhà tổ chức</h2>
    <p>Ví nhận quyền có thể tạo sự kiện. Mỗi sự kiện do ví tạo sự kiện đó quản lý.</p>
    <form className="staff-form grant-form" onSubmit={event => void submit(event)}>
      <label className="field">Địa chỉ ví nhà tổ chức mới
        <input value={input} onChange={event => { setInput(event.target.value); setError(null); tx.reset(); }} placeholder="0x…" autoComplete="off" spellCheck={false} required disabled={tx.busy}/>
      </label>
      <button type="submit" className="btn primary" value="grant" disabled={tx.busy}>Cấp quyền qua MetaMask</button>
      <button type="submit" className="btn secondary" value="revoke" disabled={tx.busy}>Thu hồi quyền qua MetaMask</button>
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
    <TxNotice state={tx.state}/>
    {grant && <section className="grant-result" aria-label={grant.revoked ? 'Thông tin ví vừa bị thu hồi quyền' : 'Thông tin ví vừa được cấp quyền'} aria-live="polite">
      <h3><CheckCircle2 size={19}/>{grant.revoked ? 'Đã thu hồi quyền nhà tổ chức' : 'Đã cấp quyền nhà tổ chức'}</h3>
      <dl>
        <div><dt>Ví được cập nhật</dt><dd><code>{grant.recipient}</code></dd></div>
        <div><dt>{grant.revoked ? 'Quyền đã thu hồi' : 'Quyền đã cấp'}</dt><dd>Nhà tổ chức (ORGANIZER_ROLE)</dd></div>
        <div><dt>Ví quản trị</dt><dd><code>{grant.granter}</code></dd></div>
        <div><dt>Mã giao dịch</dt><dd>{wallet.config?.deployment.explorer
          ? <a className="text-link" href={`${wallet.config.deployment.explorer}/tx/${grant.hash}`} target="_blank" rel="noreferrer"><code>{grant.hash}</code></a>
          : <code>{grant.hash}</code>}</dd></div>
      </dl>
    </section>}
  </section>;
}

function AdminContent() {
  const wallet = useWallet();
  const [page, setPage] = useState(1), [manage, setManage] = useState<EventView | null>(null);
  const { data: overview, error: overviewError, reload: reloadOverview } = useRemote<Overview>('/statistics/overview', wallet.revision);
  const { data, loading, error, reload } = useRemote<{ items: EventView[]; total: number }>(`/events?managed=true&limit=6&page=${page}`, wallet.revision);
  return <>{overviewError ? <ErrorState message={overviewError} retry={reloadOverview}/> : <div className="stats-grid">{[{ title: 'Sự kiện của bạn', value: overview?.totalEvents, icon: CalendarDays }, { title: 'Vé đã bán', value: overview?.sold, icon: Ticket }, { title: 'Tổng doanh thu', value: overview ? `${eth(overview.revenue)} ETH` : undefined, icon: Wallet }, { title: 'Đã check-in', value: overview?.checkedIn, icon: ScanLine }].map(({ title, value, icon: Icon }) => <div className="stat-card" key={title}><div><small>{title}</small><strong>{value ?? '…'}</strong></div><span><Icon size={23}/></span></div>)}</div>}
  <div className="section-heading"><h2>Sự kiện đang quản lý</h2><span className="muted">Dữ liệu bán vé từ Blockchain</span></div>{loading ? <Loading/> : error ? <ErrorState message={error} retry={reload}/> : data?.items.length ? <><div className="admin-events">{data.items.map(e => <article className="admin-event" key={e.eventId}><img src={e.image} alt={e.name}/><div><small>{dateTime(e.eventStart)}</small><h3>{e.name}</h3><span>{e.sold} / {e.maxSupply} vé · {eth(e.revenue)} ETH</span></div><button className="btn secondary" onClick={() => setManage(e)}><Settings2 size={17}/>Quản lý</button></article>)}</div><Pagination page={page} total={data.total} limit={6} onChange={setPage}/></> : <Empty title="Bắt đầu với sự kiện đầu tiên" text="Tạo sự kiện và phát hành vé NFT trực tiếp từ ví của bạn."><Link className="btn primary" to="/admin/events/create"><Plus size={17}/>Tạo sự kiện</Link></Empty>}{manage && <ManageEvent key={`${manage.eventId}:${wallet.address}`} initial={manage} close={() => setManage(null)}/>}
  <section className="panel"><div className="panel-title"><h2>Giao dịch gần đây</h2><span className="badge open">Đã xác nhận</span></div>{overview ? <Transactions items={overview.transactions}/> : overviewError ? <ErrorState message={overviewError} retry={reloadOverview}/> : <Loading/>}</section></>;
}
function Workspace() {
  const wallet = useWallet();
  const admin = Boolean(wallet.session?.admin);
  if (!admin && !wallet.canManageEvents) {
    const access = wallet.checkinEvents;
    if (access.loading) return <Loading/>;
    if (access.error) return <ErrorState message={access.error} retry={wallet.refresh}/>;
    return <Empty title="Ví chưa có quyền quản trị sự kiện" text="Khu vực này dành cho quản trị viên và ví có quyền tổ chức hoặc đang quản lý sự kiện."><button className="btn secondary" onClick={wallet.refresh}>Kiểm tra lại quyền</button><Link className="btn secondary" to="/events">Khám phá sự kiện</Link></Empty>;
  }
  return <>
    <PageTitle title={admin ? 'Quản trị' : 'Quản lý sự kiện'} action={wallet.session?.organizer ? <Link className="btn primary" to="/admin/events/create"><Plus size={18}/>Tạo sự kiện</Link> : undefined}/>
    {admin && <GrantOrganizer/>}
    {wallet.canManageEvents && <AdminContent/>}
  </>;
}

export function AdminPage() {
  const wallet = useWallet();
  return <AuthGate><Workspace key={`${wallet.address}:${wallet.chainId}`}/></AuthGate>;
}
