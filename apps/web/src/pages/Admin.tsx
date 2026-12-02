import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus, CalendarDays, Ticket, Wallet, ScanLine, ArrowUpRight, Settings2, Pause, Play, X, Users, ShieldCheck } from 'lucide-react';
import { getAddress } from 'ethers';
import { metadataSchema, type EventFinancials, type EventMetadata, type EventView, type TransactionView } from '@nfticket/shared';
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
    if (!v2) return;
    const interval = setInterval(reloadFinancials, 15000);
    return () => clearInterval(interval);
  }, [v2, reloadFinancials]);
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
  return <section className="management-panel panel"><div className="panel-title"><div><span className="eyebrow">QUẢN LÝ SỰ KIỆN #{event.eventId}</span><h2>{event.name}</h2></div><button className="icon-button" onClick={close} aria-label="Đóng quản lý"><X/></button></div><div className="mini-stats"><span><b>{event.sold}</b>Vé đã bán</span><span><b>{event.maxSupply - event.sold}</b>Vé còn lại</span><span><b>{stats?.checkedIn ?? (statsLoading ? 'Đang tải' : '—')}</b>Đã check-in</span><span><b>{eth(event.withdrawable)} ETH</b>Có thể rút</span></div>{eventError && <ErrorState message={eventError} retry={reload}/>} {statsError && <ErrorState message={statsError} retry={reloadStats}/>}<div className="management-actions"><button className="btn secondary" disabled={tx.busy || !e || (v2 && ['CANCELLED', 'COMPLETED', 'ONGOING'].includes(event.lifecycle ?? ''))} onClick={() => void write('updateEventStatus', [event.eventId, !event.active])}>{event.active ? <Pause size={17}/> : <Play size={17}/>}{event.active ? 'Tạm dừng bán vé' : 'Mở lại bán vé'}</button><button className="btn primary" disabled={tx.busy || !e || BigInt(event.withdrawable) === 0n} onClick={() => void write('withdrawEventRevenue', [event.eventId, wallet.address], v2 ? 'RevenueWithdrawn' : undefined)}><Wallet size={17}/>Rút doanh thu về ví</button><Link className="btn secondary" to={`/events/${event.eventId}`}>Xem trang sự kiện<ArrowUpRight size={17}/></Link></div>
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
    <TxNotice state={tx.state}/><div className="staff-panel"><h3><Users size={19}/>Nhân viên kiểm soát</h3><p>Cấp hoặc thu hồi quyền cho từng ví theo sự kiện này.</p><form className="staff-form" onSubmit={ev => { ev.preventDefault(); try { const address = getAddress(staff); void write('setCheckinStaff', [event.eventId, address, staffEnabled]); } catch { toast.error('Địa chỉ ví không hợp lệ.'); } }}><input aria-label="Địa chỉ ví nhân viên" placeholder="0x… địa chỉ ví nhân viên" value={staff} onChange={ev => { setStaff(ev.target.value); setStaffResult(null); }} required pattern="0x[0-9a-fA-F]{40}"/><select aria-label="Thao tác phân quyền" value={String(staffEnabled)} onChange={ev => setStaffEnabled(ev.target.value === 'true')}><option value="true">Cấp quyền</option><option value="false">Thu hồi quyền</option></select><button className="btn primary" disabled={tx.busy}>Xác nhận</button><button className="btn secondary" type="button" onClick={() => { void wallet.contract().then(c => c.getFunction('isCheckinStaff')(event.eventId, getAddress(staff))).then(allowed => setStaffResult(allowed ? 'Ví có quyền check-in sự kiện này.' : 'Ví chưa có quyền check-in.')).catch(err => toast.error(humanError(err))); }}>Kiểm tra quyền</button></form>{staffResult && <p className="info-strip">{staffResult}</p>}</div><details className="edit-details"><summary>Chỉnh sửa nội dung, địa điểm và ảnh sự kiện</summary><form onSubmit={ev => void saveMetadata(ev)}><MetadataFields value={metadata} onChange={setMetadata}/><button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu thông tin'}</button></form></details><h3>Giao dịch sự kiện</h3>{stats ? <Transactions items={stats.transactions}/> : statsError ? <ErrorState message={statsError} retry={reloadStats}/> : <Loading/>}</section>;
}
function AdminContent() {
  const wallet = useWallet(), tx = useTransaction(); const [page, setPage] = useState(1), [manage, setManage] = useState<EventView | null>(null), [organizer, setOrganizer] = useState('');
  const { data: overview, error: overviewError, reload: reloadOverview } = useRemote<Overview>('/statistics/overview', wallet.revision);
  const { data, loading, error, reload } = useRemote<{ items: EventView[]; total: number }>(`/events?managed=true&limit=6&page=${page}`, wallet.revision);
  return <>{overviewError ? <ErrorState message={overviewError} retry={reloadOverview}/> : <div className="stats-grid">{[{ title: 'Sự kiện của bạn', value: overview?.totalEvents, icon: CalendarDays }, { title: 'Vé đã bán', value: overview?.sold, icon: Ticket }, { title: 'Tổng doanh thu', value: overview ? `${eth(overview.revenue)} ETH` : undefined, icon: Wallet }, { title: 'Đã check-in', value: overview?.checkedIn, icon: ScanLine }].map(({ title, value, icon: Icon }) => <div className="stat-card" key={title}><div><small>{title}</small><strong>{value ?? '…'}</strong></div><span><Icon size={23}/></span></div>)}</div>}
  <div className="section-heading"><h2>Sự kiện đang quản lý</h2><span className="muted">Dữ liệu bán vé từ Blockchain</span></div>{loading ? <Loading/> : error ? <ErrorState message={error} retry={reload}/> : data?.items.length ? <><div className="admin-events">{data.items.map(e => <article className="admin-event" key={e.eventId}><img src={e.image} alt={e.name}/><div><small>{dateTime(e.eventStart)}</small><h3>{e.name}</h3><span>{e.sold} / {e.maxSupply} vé · {eth(e.revenue)} ETH</span></div><button className="btn secondary" onClick={() => setManage(e)}><Settings2 size={17}/>Quản lý</button></article>)}</div><Pagination page={page} total={data.total} limit={6} onChange={setPage}/></> : <Empty title="Bắt đầu với sự kiện đầu tiên" text="Tạo sự kiện và phát hành vé NFT trực tiếp từ ví của bạn."><Link className="btn primary" to="/admin/events/create"><Plus size={17}/>Tạo sự kiện</Link></Empty>}{manage && <ManageEvent key={`${manage.eventId}:${wallet.address}`} initial={manage} close={() => setManage(null)}/>}
  {wallet.session?.admin && <details className="panel admin-role"><summary><ShieldCheck size={19}/>Cấp quyền nhà tổ chức</summary><p>Ví có ORGANIZER_ROLE được tạo sự kiện. Quyền quản lý vẫn thuộc người tổ chức từng sự kiện.</p><form className="staff-form" onSubmit={ev => { ev.preventDefault(); void tx.run(async () => { await wallet.ensureSession(); const c = await wallet.contract(); return c.getFunction('grantRole')(await c.getFunction('ORGANIZER_ROLE')(), getAddress(organizer)); }); }}><input aria-label="Ví nhà tổ chức mới" required pattern="0x[0-9a-fA-F]{40}" value={organizer} onChange={ev => setOrganizer(ev.target.value)} placeholder="0x… địa chỉ nhà tổ chức"/><button className="btn primary" disabled={tx.busy}>Cấp quyền qua MetaMask</button></form><TxNotice state={tx.state}/></details>}
  <section className="panel"><div className="panel-title"><h2>Giao dịch gần đây</h2><span className="badge open">Đã xác nhận</span></div>{overview ? <Transactions items={overview.transactions}/> : overviewError ? <ErrorState message={overviewError} retry={reloadOverview}/> : <Loading/>}</section></>;
}
export function AdminPage() { const wallet = useWallet(); return <><PageTitle eyebrow="KHÔNG GIAN NHÀ TỔ CHỨC" title="Quản trị sự kiện" text="Từ phát hành vé đến khoảnh khắc đón khách. Tất cả trong tầm tay." action={<Link className="btn primary" to="/admin/events/create"><Plus size={18}/>Tạo sự kiện</Link>}/><AuthGate organizer><AdminContent key={`${wallet.address}:${wallet.chainId}`}/></AuthGate></>; }
