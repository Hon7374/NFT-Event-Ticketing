import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Plus, CalendarDays, Ticket, Wallet, ScanLine, ArrowUpRight, Settings2, Pause, Play, X, Users, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { getAddress, id, Interface, ZeroAddress } from 'ethers';
import { contractAbi, metadataSchema, statusLabels, type EventFinancials, type EventMetadata, type EventView, type GovernanceStatus, type TransactionView } from '@nfticket/shared';
import toast from 'react-hot-toast';
import { useWallet } from '../context/Wallet';
import { useRemote } from '../hooks/useRemote';
import { useTransaction } from '../hooks/useTransaction';
import { api } from '../lib/api';
import { humanError } from '../lib/errors';
import { AuthGate, dateTime, Empty, ErrorState, eth, Loading, PageTitle, Pagination, short, TxNotice } from '../components/UI';
import { MetadataFields } from '../components/MetadataForm';
import { financialStage, transactionLabels, verifyFinancialReceipt } from '../lib/financial';

interface Overview { totalEvents: number; sold: number; revenue: string; withdrawable: string; checkedIn: number; transactions: TransactionView[]; }
interface EventStats { sold: number; remaining: number; revenue: string; withdrawable: string; checkedIn: number; transactions: TransactionView[]; }
function Transactions({ items }: { items: TransactionView[] }) {
  const { config } = useWallet();
  return items.length ? <div className="table-scroll" role="region" aria-label="Giao dịch đã xác nhận" tabIndex={0}><table><thead><tr><th>Giao dịch</th><th>Sự kiện</th><th>Nghiệp vụ</th><th>Số lượng</th><th>Giá trị</th><th>Block</th></tr></thead><tbody>{items.map((t, i) => <tr key={`${t.transactionHash}:${i}`}><td>{config?.deployment.explorer ? <a className="text-link" href={`${config.deployment.explorer}/tx/${t.transactionHash}`} target="_blank" rel="noreferrer">{short(t.transactionHash)}<ArrowUpRight size={14}/></a> : <code title={t.transactionHash}>{short(t.transactionHash)}</code>}</td><td>#{t.eventId}</td><td>{transactionLabels[t.type] ?? t.type}</td><td>{t.quantity ?? '—'}</td><td>{(t.totalPaid ?? t.payload?.amount) !== undefined ? `${eth((t.totalPaid ?? t.payload?.amount)!)} ETH` : '—'}</td><td>{t.blockNumber}</td></tr>)}</tbody></table></div> : <Empty title="Chưa có giao dịch" text="Giao dịch đã được Blockchain xác nhận sẽ xuất hiện tại đây."/>;
}
function Money({ label, wei, emphasized = false }: { label: string; wei: string; emphasized?: boolean }) {
  return <div className={emphasized ? 'available-row' : undefined} data-wei={wei}>
    <dt>{label}</dt><dd>{eth(wei)} <span>ETH</span></dd>
  </div>;
}

function ManageEvent({ initial, close }: { initial: EventView; close: () => void }) {
  const wallet = useWallet(), tx = useTransaction();
  const { data: e, error: eventError, reload } = useRemote<EventView>(`/events/${initial.eventId}`, wallet.revision);
  const { data: stats, error: statsError, loading: statsLoading, reload: reloadStats } = useRemote<EventStats>(`/statistics/events/${initial.eventId}`, wallet.revision);
  const v2 = (wallet.config?.deployment.version ?? 1) >= 2;
  const { data: financials, error: financialError, reload: reloadFinancials } = useRemote<EventFinancials>(v2 ? `/events/${initial.eventId}/financials` : null, wallet.revision);
  const governance = useRemote<GovernanceStatus>(wallet.config?.deployment.version === 4 ? `/events/${initial.eventId}/governance` : null, wallet.revision);
  const [confirmCancellation, setConfirmCancellation] = useState(false);
  useEffect(() => {
    const interval = setInterval(() => { reload(); if (v2) reloadFinancials(); governance.reload(); }, 15000);
    return () => clearInterval(interval);
  }, [v2, reload, reloadFinancials, governance.reload]);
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
      reloadStats();
      governance.reload();
      setConfirmCancellation(false);
      toast.success('Đã xác nhận thay đổi trên Blockchain.');
    }
  }
  async function saveMetadata(ev: FormEvent) {
    ev.preventDefault(); setSaving(true);
    try { await wallet.ensureSession(); const { name, description, location, image, category } = metadata; await api(`/events/${event.eventId}`, { method: 'PUT', body: JSON.stringify(metadataSchema.parse({ name, description, location, image, category })) }); toast.success('Đã cập nhật thông tin sự kiện.'); wallet.refresh(); }
    catch (err) { toast.error(humanError(err)); } finally { setSaving(false); }
  }
  const ownsEvent = event.organizer.toLowerCase() === wallet.address?.toLowerCase();
  const isV4 = wallet.config?.deployment.version === 4;
  const canChangeSale = Boolean(ownsEvent && e && event.lifecycle !== 'CANCELLED' && Math.max(event.chainTimestamp ?? 0, Date.now() / 1000) < event.saleEnd);
  const canWithdraw = ownsEvent && (v2 ? Boolean(financials && !financialError && BigInt(financials.withdrawable) > 0n) : Boolean(e && BigInt(event.withdrawable) > 0n));
  return <section className="management-panel panel"><div className="panel-title"><div><span className="eyebrow">QUẢN LÝ SỰ KIỆN #{event.eventId}</span><h2>{event.name}</h2></div><button className="icon-button" onClick={close} aria-label="Đóng quản lý"><X/></button></div><div className="mini-stats"><span><b>{event.sold}</b>Vé đã bán</span><span><b>{event.maxSupply - event.sold}</b>Vé còn lại</span><span><b>{stats?.checkedIn ?? (statsLoading ? 'Đang tải' : '—')}</b>Đã check-in</span><span><b>{eth(event.withdrawable)} ETH</b>Có thể rút</span></div>{eventError && <ErrorState message={eventError} retry={reload}/>} {statsError && <ErrorState message={statsError} retry={reloadStats}/>}<div className="management-actions">{canChangeSale && <button className="btn secondary" disabled={tx.busy} onClick={() => void write('updateEventStatus', [event.eventId, !event.active])}>{event.active ? <Pause size={17}/> : <Play size={17}/>}{event.active ? 'Tạm dừng bán vé' : 'Mở lại bán vé'}</button>}{!v2 && canWithdraw && <button className="btn primary" disabled={tx.busy} onClick={() => void write('withdrawEventRevenue', [event.eventId, wallet.address], v2 ? 'RevenueWithdrawn' : undefined)}><Wallet size={17}/>Rút doanh thu về ví</button>}<Link className="btn secondary" to={`/events/${event.eventId}`}>Xem trang sự kiện<ArrowUpRight size={17}/></Link></div>
    {financialError && <ErrorState message={financialError} retry={reloadFinancials}/>}
    {financials && <section className="financial-summary" aria-label="Tài chính sự kiện theo Blockchain">
      <div className="financial-summary-head">
        <h3>Tổng quan tài chính</h3>
        <span className="finance-stage">{financialStage(financials, isV4 ? governance.data : null)}</span>
      </div>
      <dl className="finance-metrics">
        <Money label="Tổng doanh thu" wei={financials.gross}/>
        <Money label="Tiền đang giữ" wei={financials.escrow}/>
        <Money label="Đủ điều kiện rút" wei={financials.withdrawable} emphasized/>
      </dl>
      <div className="financial-groups">
        <div className="financial-group">
          <h4>Hoàn tiền</h4>
          <dl>
            <Money label="Đã hoàn tiền" wei={financials.refunded}/>
            {isV4 && <Money label="Tổng khoản hoàn được xác lập" wei={String(BigInt(financials.refunded) + BigInt(financials.refundLiability))}/>}
            <Money label={isV4 ? 'Dự phòng hoàn tiền còn lại' : 'Nghĩa vụ hoàn tiền còn lại'} wei={financials.refundLiability}/>
          </dl>
          {isV4 && <p className="finance-note">Dự phòng còn lại là nghĩa vụ hoàn tiền chưa thanh toán và nằm trong tiền đang giữ.</p>}
        </div>
        <div className="financial-group">
          <h4>Phân bổ doanh thu</h4>
          <dl>
            {isV4 && <Money label="Doanh thu còn lại" wei={String(BigInt(financials.escrow) - BigInt(financials.refundLiability) + BigInt(financials.withdrawable))}/>}
            <Money label="Khoản đã hoàn" wei={financials.refunded}/>
            <Money label="Khoản dự phòng" wei={financials.refundLiability}/>
            <Money label="Đã rút về ví" wei={financials.withdrawn}/>
          </dl>
        </div>
      </div>
      {isV4 && governance.error && <ErrorState message={governance.error} retry={governance.reload}/>}
      <div className="management-actions">
        {canWithdraw && <button className="btn primary" disabled={tx.busy} onClick={() => void write('withdrawEventRevenue', [event.eventId, wallet.address], v2 ? 'RevenueWithdrawn' : undefined)}><Wallet size={17}/>Rút doanh thu về ví</button>}
        {isV4 && Boolean(governance.data?.disputeCount) && <Link className="btn secondary" to={`/events/${event.eventId}#governance`}>Xem tranh chấp</Link>}
        {ownsEvent && !financialError && financials.cancellationAvailable && !confirmCancellation && <button className="btn secondary" disabled={tx.busy} onClick={() => setConfirmCancellation(true)}>Hủy sự kiện</button>}
        {ownsEvent && !financialError && financials.cancellationAvailable && confirmCancellation && <div role="group" aria-label="Xác nhận hủy sự kiện"><p>Hủy vĩnh viễn. Chủ vé có thể nhận lại số ETH mua gốc.</p><button className="btn secondary" disabled={tx.busy} onClick={() => setConfirmCancellation(false)}>Giữ sự kiện</button><button className="btn danger" disabled={tx.busy} onClick={() => void write('cancelEvent', [event.eventId], 'EventCancelled')}>Xác nhận hủy</button></div>}
        {ownsEvent && !financialError && financials.settlementAvailable && <button className="btn primary" disabled={tx.busy} onClick={() => void write('finalizeEvent', [event.eventId], 'EventFinalized')}>Quyết toán sự kiện</button>}
      </div>
    </section>}
    <TxNotice state={tx.state}/><div className="staff-panel"><h3><Users size={19}/>Nhân viên kiểm soát vé</h3><p>Cấp hoặc thu hồi quyền cho từng ví theo sự kiện này.</p><form className="staff-form" onSubmit={ev => { ev.preventDefault(); try { const address = getAddress(staff); void write('setCheckinStaff', [event.eventId, address, staffEnabled]); } catch { toast.error('Địa chỉ ví không hợp lệ.'); } }}><input aria-label="Địa chỉ ví nhân viên" placeholder="0x… địa chỉ ví nhân viên" value={staff} onChange={ev => { setStaff(ev.target.value); setStaffResult(null); }} required pattern="0x[0-9a-fA-F]{40}"/><select aria-label="Thao tác phân quyền" value={String(staffEnabled)} onChange={ev => setStaffEnabled(ev.target.value === 'true')}><option value="true">Cấp quyền</option><option value="false">Thu hồi quyền</option></select><button className="btn primary" disabled={tx.busy}>Xác nhận</button><button className="btn secondary" type="button" onClick={() => { void wallet.contract().then(c => c.getFunction('isCheckinStaff')(event.eventId, getAddress(staff))).then(allowed => setStaffResult(allowed ? 'Ví có quyền check-in sự kiện này.' : 'Ví chưa có quyền check-in.')).catch(err => toast.error(humanError(err))); }}>Kiểm tra quyền</button></form>{staffResult && <p className="info-strip">{staffResult}</p>}</div>{event.metadataAvailable ? <details className="edit-details"><summary>Chỉnh sửa nội dung, địa điểm và ảnh sự kiện</summary><form onSubmit={ev => void saveMetadata(ev)}><MetadataFields value={metadata} onChange={setMetadata}/><button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu thông tin'}</button></form></details> : <p className="muted">Thông tin sự kiện chưa được đồng bộ để chỉnh sửa.</p>}<h3>Giao dịch sự kiện</h3>{stats ? <Transactions items={stats.transactions}/> : statsError ? <ErrorState message={statsError} retry={reloadStats}/> : <Loading/>}</section>;
}
function GrantOrganizer() {
  const wallet = useWallet();
  const tx = useTransaction();
  const [input, setInput] = useState(''), [action, setAction] = useState<'grant' | 'revoke'>('grant');
  const [result, setResult] = useState<{ recipient: string; granter: string; hash: string; action: 'grant' | 'revoke' } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<string | null>(null);
  const [organizers, setOrganizers] = useState<{ address: string; active: boolean }[]>([]);
  const [organizerSearch, setOrganizerSearch] = useState(''), [listLoading, setListLoading] = useState(true), [listError, setListError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      setListLoading(true); setListError(null);
      try {
        const contract = await wallet.contract(), role = id('ORGANIZER_ROLE'), start = wallet.config!.deployment.blockNumber;
        const roleGranted = contract.filters.RoleGranted, roleRevoked = contract.filters.RoleRevoked;
        if (!roleGranted || !roleRevoked) throw new Error('Hợp đồng không cung cấp lịch sử quyền nhà tổ chức.');
        const [granted, revoked] = await Promise.all([
          contract.queryFilter(roleGranted(role), start),
          contract.queryFilter(roleRevoked(role), start),
        ]);
        const changes = [...granted, ...revoked].flatMap(log => {
          const parsed = contract.interface.parseLog(log);
          return parsed ? [{ address: getAddress(String(parsed.args.account)), active: parsed.name === 'RoleGranted', block: log.blockNumber, index: log.index }] : [];
        }).sort((a, b) => a.block - b.block || a.index - b.index);
        const latest = new Map<string, boolean>();
        for (const change of changes) latest.set(change.address, change.active);
        if (active) setOrganizers([...latest].map(([address, isActive]) => ({ address, active: isActive })).sort((a, b) => a.address.localeCompare(b.address)));
      } catch (err) { if (active) setListError(humanError(err)); }
      finally { if (active) setListLoading(false); }
    })();
    return () => { active = false; };
  }, [wallet.address, wallet.revision, wallet.config, wallet.contract]);

  async function applyRole(target: string, mode: 'grant' | 'revoke') {
    if (tx.busy || !wallet.session?.admin) return;
    setError(null);
    const recipient = getAddress(target);
    const granter = getAddress(wallet.session.address);
    const contractAddress = wallet.config!.deployment.address.toLowerCase();
    const role = id('ORGANIZER_ROLE');
    const contractInterface = new Interface(contractAbi(wallet.config!.deployment.version));
    const receipt = await tx.run(async () => {
      if (!(await wallet.ensureSession()).admin) throw new Error('Ví hiện tại chưa có quyền quản trị.');
      const contract = await wallet.contract();
      const hasRole = Boolean(await contract.getFunction('hasRole')(role, recipient));
      if (mode === 'grant' && hasRole) {
        throw new Error(`Ví ${recipient} đã có quyền Nhà tổ chức.`);
      }
      if (mode === 'revoke' && !hasRole) throw new Error(`Ví ${recipient} hiện không có quyền Nhà tổ chức.`);
      return mode === 'grant' ? contract.getFunction('grantRole')(role, recipient) : contract.getFunction('revokeRole')(role, recipient);
    }, receipt => {
      const confirmed = receipt.logs.some(log => {
        if (log.address.toLowerCase() !== contractAddress) return false;
        const event = contractInterface.parseLog(log);
        return event?.name === (mode === 'grant' ? 'RoleGranted' : 'RoleRevoked') && event.args.role === role &&
          getAddress(String(event.args.account)) === recipient && getAddress(String(event.args.sender)) === granter;
      });
      if (!confirmed) throw new Error('Giao dịch chưa ghi nhận thay đổi quyền cho ví này. Hãy kiểm tra lại trạng thái.');
    });
    if (receipt) {
      setResult({ recipient, granter, hash: receipt.hash, action: mode });
      setInput('');
      setRevokeTarget(null);
      const isActive = mode === 'grant';
      setOrganizers(current => [...current.filter(row => row.address !== recipient), { address: recipient, active: isActive }].sort((a, b) => a.address.localeCompare(b.address)));
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (tx.busy || !wallet.session?.admin) return;
    setError(null);
    let recipient: string;
    try { recipient = getAddress(input.trim()); if (recipient === ZeroAddress) throw new Error(); }
    catch { setError('Nhập địa chỉ ví nhận quyền hợp lệ.'); return; }
    if (action === 'revoke') { setRevokeTarget(recipient); return; }
    await applyRole(recipient, 'grant');
  }

  const filteredOrganizers = organizers.filter(row => row.address.toLowerCase().includes(organizerSearch.trim().toLowerCase()));

  return <section className="panel admin-role" aria-labelledby="grant-title">
    <div className="role-section-heading"><div><span className="eyebrow">QUẢN LÝ QUYỀN</span><h2 id="grant-title"><ShieldCheck size={22}/>Nhà tổ chức</h2></div><span className="badge neutral">Quyền on-chain</span></div>
    <p>Tra cứu trạng thái quyền và cấp hoặc thu hồi vai trò bằng ví quản trị.</p>
    <form className="staff-form grant-form" onSubmit={event => void submit(event)}>
      <label className="field">Tác vụ<select value={action} onChange={event => { setAction(event.target.value as 'grant' | 'revoke'); setRevokeTarget(null); }} disabled={tx.busy}><option value="grant">Cấp quyền</option><option value="revoke">Thu hồi quyền</option></select></label>
      <label className="field">Địa chỉ ví nhà tổ chức<input value={input} onChange={event => { setInput(event.target.value); setError(null); setRevokeTarget(null); tx.reset(); }} placeholder="0x…" autoComplete="off" spellCheck={false} required pattern="0x[0-9a-fA-F]{40}" disabled={tx.busy}/></label>
      <button className={`btn ${action === 'grant' ? 'primary' : 'danger'}`} disabled={tx.busy}>{action === 'grant' ? 'Cấp quyền qua MetaMask' : 'Thu hồi quyền'}</button>
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
    {revokeTarget && <div className="revoke-confirm" role="group" aria-label="Xác nhận thu hồi quyền nhà tổ chức"><div><strong>Xác nhận thu hồi quyền</strong><code>{revokeTarget}</code><p>Ví này sẽ không thể tạo sự kiện mới bằng quyền nhà tổ chức.</p></div><button className="btn secondary" type="button" onClick={() => setRevokeTarget(null)}>Hủy</button><button className="btn danger" type="button" disabled={tx.busy} onClick={() => void applyRole(revokeTarget, 'revoke')}>Xác nhận qua MetaMask</button></div>}
    <TxNotice state={tx.state}/>
    {result && <section className="grant-result" aria-label="Thông tin thay đổi quyền vừa xác nhận" aria-live="polite">
      <h3><CheckCircle2 size={19}/>{result.action === 'grant' ? 'Đã cấp quyền nhà tổ chức' : 'Đã thu hồi quyền nhà tổ chức'}</h3>
      <dl>
        <div><dt>Ví thay đổi</dt><dd><code>{result.recipient}</code></dd></div>
        <div><dt>Vai trò</dt><dd>Nhà tổ chức (ORGANIZER_ROLE)</dd></div>
        <div><dt>Ví quản trị</dt><dd><code>{result.granter}</code></dd></div>
        <div><dt>Mã giao dịch</dt><dd>{wallet.config?.deployment.explorer ? <a className="text-link" href={`${wallet.config.deployment.explorer}/tx/${result.hash}`} target="_blank" rel="noreferrer"><code>{result.hash}</code></a> : <code>{result.hash}</code>}</dd></div>
      </dl>
    </section>}
    <section className="organizer-directory" aria-labelledby="organizer-directory-title"><div className="directory-heading"><div><h3 id="organizer-directory-title">Danh sách ví nhà tổ chức</h3><span>{organizers.filter(row => row.active).length} đang có quyền · {organizers.length} địa chỉ đã ghi nhận</span></div><label className="search-box role-search"><span className="sr-only">Tìm địa chỉ ví</span><input aria-label="Tìm ví nhà tổ chức" value={organizerSearch} onChange={event => setOrganizerSearch(event.target.value)} placeholder="Tìm địa chỉ ví…"/></label></div>
      {listLoading ? <Loading text="Đang đọc lịch sử phân quyền từ Blockchain…"/> : listError ? <ErrorState message={listError} retry={() => wallet.refresh()}/> : filteredOrganizers.length ? <div className="table-scroll" role="region" aria-label="Danh sách nhà tổ chức" tabIndex={0}><table><thead><tr><th>Địa chỉ ví</th><th>Trạng thái quyền</th><th>Thao tác</th></tr></thead><tbody>{filteredOrganizers.map(row => <tr key={row.address}><td><code>{row.address}</code></td><td><span className={`badge ${row.active ? 'open' : 'neutral'}`}>{row.active ? 'Đang hoạt động' : 'Đã thu hồi'}</span></td><td>{row.active && <button type="button" className="text-link" onClick={() => { setInput(row.address); setAction('revoke'); }}>Chọn thu hồi</button>}</td></tr>)}</tbody></table></div> : <Empty title="Chưa có ví nhà tổ chức phù hợp" text={organizerSearch ? 'Thử tìm bằng địa chỉ khác.' : 'Quyền đã cấp trên hợp đồng sẽ xuất hiện ở đây.'}/>}</section>
  </section>;
}

function AdminContent({ section }: { section: 'dashboard' | 'events' | 'transactions' }) {
  const wallet = useWallet();
  const [page, setPage] = useState(1), [manage, setManage] = useState<EventView | null>(null);
  const [filters, setFilters] = useState({ search: '', status: '' });
  const { data: overview, error: overviewError, reload: reloadOverview } = useRemote<Overview>(section !== 'events' ? '/statistics/overview' : null, wallet.revision);
  const eventQuery = new URLSearchParams({ limit: '6', page: String(section === 'events' ? page : 1) });
  if (!wallet.session?.admin) eventQuery.set('managed', 'true');
  if (section === 'events' && filters.search) eventQuery.set('search', filters.search);
  if (section === 'events' && filters.status) eventQuery.set('status', filters.status);
  const { data, loading, error, reload } = useRemote<{ items: EventView[]; total: number }>(section !== 'transactions' ? `/events?${eventQuery}` : null, wallet.revision);
  const isAdmin = Boolean(wallet.session?.admin);
  const showEvents = section !== 'transactions', showTransactions = isAdmin && section !== 'events';
  function eventAction(event: EventView) {
    return wallet.session?.admin && event.organizer.toLowerCase() !== wallet.address?.toLowerCase()
      ? <Link className="btn secondary" to={`/events/${event.eventId}`}>Xem sự kiện<ArrowUpRight size={16}/></Link>
      : <button className="btn secondary" onClick={() => setManage(event)}><Settings2 size={17}/>Quản lý</button>;
  }
  function filterEvents(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setFilters({ search: String(values.get('search') ?? '').trim(), status: String(values.get('status') ?? '') });
    setPage(1);
    setManage(null);
  }
  return <>
    {section === 'dashboard' && (overviewError ? <ErrorState message={overviewError} retry={reloadOverview}/> : <div className="stats-grid">{[{ title: wallet.session?.admin ? 'Sự kiện toàn hệ thống' : 'Sự kiện của bạn', value: overview?.totalEvents, icon: CalendarDays }, { title: 'Vé đã bán', value: overview?.sold, icon: Ticket }, { title: isAdmin ? 'Tổng doanh thu' : 'Có thể rút từ sự kiện của bạn', value: overview ? `${eth(isAdmin ? overview.revenue : overview.withdrawable)} ETH` : undefined, icon: Wallet }, { title: 'Đã check-in', value: overview?.checkedIn, icon: ScanLine }].map(({ title, value, icon: Icon }) => <div className="stat-card" key={title}><div><small>{title}</small><strong>{value ?? '…'}</strong></div><span><Icon size={23}/></span></div>)}</div>)}
    {isAdmin && section === 'dashboard' && <nav className="admin-shortcuts" aria-label="Quản lý hệ thống">
      <Link className="btn secondary" to="/admin/organizers"><ShieldCheck size={18}/>Quản lý quyền nhà tổ chức</Link>
      <Link className="btn secondary" to="/admin/events"><CalendarDays size={18}/>Sự kiện toàn hệ thống</Link>
      <Link className="btn secondary" to="/admin/transactions"><Wallet size={18}/>Giao dịch hệ thống</Link>
    </nav>}
    {showEvents && <section aria-labelledby="managed-events-title">
      <div className="section-heading"><h2 id="managed-events-title">{section === 'dashboard' ? (isAdmin ? 'Sự kiện gần đây' : 'Sự kiện của bạn') : 'Danh sách sự kiện'}</h2></div>
      {section === 'events' && <form className="staff-form management-filter" role="search" aria-label="Lọc sự kiện quản lý" onSubmit={filterEvents}>
        <label className="field">Tìm sự kiện<input name="search" type="search" maxLength={120} defaultValue={filters.search}/></label>
        <label className="field">Trạng thái bán vé<select name="status" defaultValue={filters.status}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <button type="submit" className="btn secondary">Áp dụng</button>
      </form>}
      {loading ? <Loading/> : error ? <ErrorState message={error} retry={reload}/> : data?.items.length ? section === 'events' ? <>
        <div className="table-scroll management-table" role="region" aria-label="Danh sách sự kiện" tabIndex={0}>
          <table><thead><tr><th scope="col">Sự kiện</th><th scope="col">Bắt đầu</th><th scope="col">Trạng thái</th><th scope="col">Vé đã bán</th><th scope="col">Doanh thu</th><th scope="col">Thao tác</th></tr></thead>
            <tbody>{data.items.map(event => <tr className="admin-event admin-event-row" key={event.eventId}>
              <th scope="row"><Link to={`/events/${event.eventId}`}>{event.name}</Link></th>
              <td>{dateTime(event.eventStart)}</td><td><span className={`badge ${event.status}`}>{statusLabels[event.status]}</span></td>
              <td>{event.sold} / {event.maxSupply}</td><td>{eth(event.revenue)} ETH</td><td>{eventAction(event)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <Pagination page={page} total={data.total} limit={6} onChange={setPage}/>
      </> : <>
        <div className="admin-events">{data.items.slice(0, 3).map(event => <article className="admin-event" key={event.eventId}>
          <img src={event.image} alt=""/><div><small>{dateTime(event.eventStart)}</small><h3>{event.name}</h3><span>{event.sold} / {event.maxSupply} vé · {eth(event.revenue)} ETH</span></div>
          {eventAction(event)}
        </article>)}</div>
        <Link className="text-link" to="/admin/events">Tất cả sự kiện<ArrowUpRight size={15}/></Link>
      </> : filters.search || filters.status ? <Empty title="Không có sự kiện phù hợp" text="Đổi từ khóa hoặc chọn trạng thái khác."/>
        : <Empty title="Chưa có sự kiện để quản lý" text="Các sự kiện trong phạm vi của ví sẽ xuất hiện ở đây."/>}
      {manage && <ManageEvent key={`${manage.eventId}:${wallet.address}`} initial={manage} close={() => setManage(null)}/>}
    </section>}
    {showTransactions && <section className="panel"><div className="panel-title"><h2>Giao dịch gần đây</h2><span className="badge open">Đã xác nhận</span></div>{overview ? <Transactions items={overview.transactions}/> : overviewError ? <ErrorState message={overviewError} retry={reloadOverview}/> : <Loading/>}{section === 'dashboard' && <Link className="text-link" to="/admin/transactions">Xem giao dịch gần đây<ArrowUpRight size={15}/></Link>}</section>}
  </>;
}
function Workspace() {
  const wallet = useWallet();
  const { pathname } = useLocation();
  const admin = Boolean(wallet.session?.admin);
  const adminOnly = ['/admin/organizers', '/admin/transactions'].includes(pathname);
  if (adminOnly && !admin) return <Empty title="Chỉ dành cho quản trị viên" text="Ví hiện tại chưa có quyền quản trị hệ thống."><Link className="btn secondary" to="/admin">Về tổng quan</Link></Empty>;
  if (!admin && !wallet.canManageEvents) {
    const access = wallet.checkinEvents;
    if (access.loading) return <Loading/>;
    if (access.error) return <ErrorState message={access.error} retry={wallet.refresh}/>;
    return <Empty title="Ví chưa có quyền quản trị sự kiện" text="Khu vực này dành cho quản trị viên và ví có quyền tổ chức hoặc đang quản lý sự kiện."><button className="btn secondary" onClick={wallet.refresh}>Kiểm tra lại quyền</button><Link className="btn secondary" to="/events">Khám phá sự kiện</Link></Empty>;
  }
  const section = pathname === '/admin/transactions' ? 'transactions' : pathname === '/admin/events' ? 'events' : 'dashboard';
  const title = pathname === '/admin/organizers' ? 'Quản lý nhà tổ chức' : section === 'transactions' ? 'Giao dịch hệ thống' : section === 'events' ? 'Quản lý sự kiện' : admin ? 'Tổng quan quản trị' : 'Tổng quan tổ chức';
  return <>
    <PageTitle title={title} action={wallet.session?.organizer && !admin && section === 'events' ? <Link className="btn primary" to="/admin/events/create"><Plus size={18}/>Tạo sự kiện</Link> : undefined}/>
    {admin && pathname === '/admin/organizers' ? <GrantOrganizer/> : (admin || wallet.canManageEvents) && <AdminContent section={section}/>}
  </>;
}

export function AdminPage() {
  const wallet = useWallet();
  return <AuthGate><Workspace key={`${wallet.address}:${wallet.chainId}`}/></AuthGate>;
}
