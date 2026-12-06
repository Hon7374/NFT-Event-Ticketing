import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, MapPin, Ticket, LoaderCircle, AlertCircle, ShieldCheck, Wallet, ExternalLink, CheckCircle2, RefreshCw } from 'lucide-react';
import { formatEther } from 'ethers';
import { statusLabels, type EventView } from '@nfticket/shared';
import toast from 'react-hot-toast';
import { useWallet } from '../context/Wallet';
import { humanError } from '../lib/errors';
import type { TxState } from '../hooks/useTransaction';

export const short = (s: string) => `${s.slice(0, 6)}…${s.slice(-4)}`;
export const dateTime = (seconds: number) => new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(seconds * 1000));
export const eth = (wei: string) => formatEther(wei);
export function Loading({ text = 'Đang tải dữ liệu…' }: { text?: string }) { return <div className="state"><LoaderCircle className="spin" size={30}/><p>{text}</p></div>; }
export function ErrorState({ message, retry }: { message: string; retry?: () => void }) { return <div className="state error" role="alert"><AlertCircle size={32}/><h3>Không thể tải dữ liệu</h3><p>{message}</p>{retry && <button className="btn secondary" onClick={retry}><RefreshCw size={16}/>Thử lại</button>}</div>; }
export function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) { return <div className="state"><span className="empty-icon"><Ticket size={30}/></span><h3>{title}</h3><p>{text}</p>{children}</div>; }
export function PageTitle({ eyebrow, title, text, action }: { eyebrow?: string; title: string; text?: string; action?: ReactNode }) { return <div className="page-title"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1>{text && <p>{text}</p>}</div>{action}</div>; }
export function EventCard({ event: e }: { event: EventView }) {
  const { config } = useWallet();
  const simulated = config?.deployment.name === 'Hardhat Local';
  return <Link to={`/events/${e.eventId}`} className="event-card"><div className="event-image"><img src={e.image} alt={e.name} loading="lazy" width="960" height="540"/><span className={`badge ${e.status}`}>{statusLabels[e.status]}</span><span className="poster-index">{e.category}</span></div><div className="event-body"><div className="card-meta"><CalendarDays size={15}/>{dateTime(e.eventStart)}</div><h3>{e.name}</h3><div className="card-meta"><MapPin size={15}/><span>{e.location}</span></div><div className="card-bottom"><div><small>Giá vé</small><strong>{eth(e.price)} <span>{simulated ? 'ETH giả lập' : 'ETH'}</span></strong></div><span className="round-arrow"><ArrowRight size={20}/></span></div><div className="capacity"><div style={{ width: `${e.sold / e.maxSupply * 100}%` }}/></div><div className="capacity-label"><span>{e.sold} vé đã bán</span><span>Còn {e.maxSupply - e.sold} vé</span></div></div></Link>;
}
export function TxNotice({ state }: { state: TxState }) {
  const { config } = useWallet();
  if (!state) return null;
    return <div className={`tx-notice ${state.phase}`} role="status" aria-live="polite">{state.phase === 'success' ? <CheckCircle2 size={20}/> : state.phase === 'error' ? <AlertCircle size={20}/> : <LoaderCircle size={20} className="spin"/>}<div><strong>{state.message}</strong>{state.outcome === 'replaced' && state.phase === 'success' && <small>Đã xác nhận giao dịch thay thế cùng nội dung.</small>}{config?.deployment.name === 'Hardhat Local' && <small className="tx-network-note">Hardhat Local · ETH giả lập</small>}{state.hash && (config?.deployment.explorer ? <a href={`${config.deployment.explorer}/tx/${state.hash}`} target="_blank" rel="noreferrer">{short(state.hash)} <ExternalLink size={13}/></a> : <code title={state.hash}>Tx: {state.hash}</code>)}</div></div>;
}
export function AuthenticateWalletButton({ compact = false }: { compact?: boolean }) {
  const wallet = useWallet();
  const [busy, setBusy] = useState(false);
  return <button className={compact ? 'btn primary wallet-button' : 'btn primary'} disabled={busy} onClick={() => {
    setBusy(true);
    void wallet.ensureSession().catch(err => toast.error(humanError(err))).finally(() => setBusy(false));
  }}><ShieldCheck size={18}/>{busy ? 'Chờ ký trong ví…' : compact ? 'Xác thực quyền' : 'Xác thực ví'}</button>;
}
export function AuthGate({ children, organizer = false }: { children: ReactNode; organizer?: boolean }) {
  const wallet = useWallet();
  if (!wallet.address) return <Empty title="Kết nối ví để tiếp tục" text="Sử dụng MetaMask để truy cập vé và quyền của bạn."><button className="btn primary" onClick={() => void wallet.connect()} disabled={wallet.busy}><Wallet size={18}/>Kết nối MetaMask</button></Empty>;
  if (!wallet.config) return wallet.configError ? <ErrorState message={wallet.configError} retry={wallet.retryConfig}/> : <Loading/>;
  if (wallet.chainId !== wallet.config.deployment.chainId) return <Empty title="Chuyển sang đúng mạng" text={`Trang này sử dụng ${wallet.config.deployment.name} (Chain ID ${wallet.config.deployment.chainId}).`}><button className="btn primary" onClick={() => void wallet.switchNetwork()}>Chuyển mạng</button></Empty>;
  if (!wallet.session) return <Empty title="Xác thực quyền sở hữu ví" text="Ký một thông điệp đăng nhập. Thao tác này không tốn phí gas."><AuthenticateWalletButton/></Empty>;
  if (organizer && !wallet.session.organizer) return <Empty title="Ví chưa có quyền tổ chức" text="Quản trị viên có thể cấp quyền tạo sự kiện cho địa chỉ ví của bạn."><button className="btn secondary" onClick={wallet.refresh}>Kiểm tra lại quyền</button></Empty>;
  return <>{children}</>;
}
export function Pagination({ page, total, limit, onChange }: { page: number; total: number; limit: number; onChange: (page: number) => void }) {
  const pages = Math.ceil(total / limit);
  if (pages <= 1) return null;
  return <nav className="pagination" aria-label="Phân trang"><button className="btn secondary" disabled={page === 1} onClick={() => onChange(page - 1)}>Trước</button><span>{page} / {pages}</span><button className="btn secondary" disabled={page === pages} onClick={() => onChange(page + 1)}>Sau</button></nav>;
}
