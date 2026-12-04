import { useEffect, useState, useRef, useId, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeCanvas } from 'qrcode.react';
import { Copy, X, QrCode, ShieldCheck, RefreshCw, ExternalLink } from 'lucide-react';
import { checkinTypes, proofDomain, type CheckinProof, type GovernanceStatus, type TicketView, type TransactionView } from '@nfticket/shared';
import toast from 'react-hot-toast';
import { useWallet } from '../context/Wallet';
import { api, post } from '../lib/api';
import { humanError } from '../lib/errors';
import { useRemote } from '../hooks/useRemote';
import { AuthGate, dateTime, Empty, ErrorState, eth, Loading, PageTitle, Pagination, short, TxNotice } from '../components/UI';
import { useTransaction } from '../hooks/useTransaction';
import { verifyFinancialReceipt } from '../lib/financial';
import { checkinUnavailable } from '../lib/eventTiming';

function qrUnavailable(ticket: TicketView, wallTime = Date.now()) {
  if (ticket.refund?.refunded) return 'Vé đã được hoàn tiền.';
  if (ticket.event.lifecycle === 'CANCELLED') return 'Sự kiện đã hủy.';
  if (ticket.used) return 'Vé đã được sử dụng.';
  return checkinUnavailable(ticket.event, wallTime);
}

function QrModal({ ticket, close }: { ticket: TicketView; close: () => void }) {
  const wallet = useWallet(); const [proof, setProof] = useState<CheckinProof | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [now, setNow] = useState(Date.now());
  const alive = useRef(true), generating = useRef(false), dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    alive.current = true;
    const dialog = dialogRef.current!;
    dialog.setAttribute('closedby', 'any');
    // Safari without closedby: a drag beginning inside must not dismiss the QR.
    let pressedOutside = false;
    const outside = (event: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
    };
    const down = (event: PointerEvent) => { pressedOutside = outside(event); };
    const up = (event: PointerEvent) => { if (pressedOutside && outside(event)) dialog.close(); };
    const needsLightDismiss = !('closedBy' in HTMLDialogElement.prototype);
    if (needsLightDismiss) { dialog.addEventListener('pointerdown', down); dialog.addEventListener('pointerup', up); }
    dialog.showModal();
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { alive.current = false; clearInterval(tick); dialog.removeEventListener('pointerdown', down); dialog.removeEventListener('pointerup', up); dialog.close(); };
  }, []);
  const qrCanvas = useRef<HTMLCanvasElement>(null);
  async function downloadQr() {
    const canvas = qrCanvas.current;
    if (!proof || !canvas || proof.tokenId !== ticket.tokenId || generating.current) return;
    setError(null);
    try {
      const current = await api<TicketView>(`/tickets/${proof.tokenId}`);
      if (!alive.current || canvas !== qrCanvas.current) return;
      if (proof.deadline * 1000 <= Date.now() || qrUnavailable(current) || current.owner !== ticket.owner ||
          current.nonce !== proof.nonce || current.eventId !== proof.eventId) {
        setProof(null); setError('Mã đã hết hạn hoặc vé đã thay đổi. Hãy kiểm tra vé và tạo mã mới.'); return;
      }
      const link = document.createElement('a');
      link.download = `NFTicket-ve-${proof.tokenId}.png`;
      link.href = canvas.toDataURL('image/png');
      if (!link.href.startsWith('data:image/png')) throw new Error();
      link.click();
    } catch { if (alive.current && canvas === qrCanvas.current) setError('Không thể tải ảnh QR. Hãy kiểm tra kết nối và thử lại.'); }
  }
  const blocked = qrUnavailable(ticket, now);
  const activeProof = blocked ? null : proof;
  const seconds = activeProof ? Math.max(0, activeProof.deadline - Math.floor(now / 1000)) : 0;
  async function generate() {
    // A synchronous guard prevents multiple MetaMask signing prompts on fast double-clicks.
    if (generating.current) return;
    generating.current = true;
    setBusy(true); setError(null); setProof(null);
    try {
      const s = await wallet.signer();
      const current = await api<TicketView>(`/tickets/${ticket.tokenId}`);
      const blocked = qrUnavailable(current);
      if (blocked) throw new Error(blocked);
      if (current.owner !== (await s.getAddress()).toLowerCase()) throw new Error('Ví hiện tại không còn sở hữu vé này.');
      const deadline = Math.floor(Date.now() / 1000) + (wallet.config?.proofTtl ?? 90);
      const message = { tokenId: current.tokenId, eventId: current.eventId, nonce: current.nonce, deadline };
      const signature = await s.signTypedData(proofDomain(wallet.config!.deployment.chainId, wallet.config!.deployment.address, wallet.config!.deployment.version), checkinTypes, message);
      const latest = await api<TicketView>(`/tickets/${ticket.tokenId}`);
      if (latest.owner !== current.owner || latest.nonce !== current.nonce || qrUnavailable(latest)) throw new Error('Vé đã thay đổi trong lúc ký. Hãy kiểm tra lại trạng thái vé.');
      if (alive.current) { setNow(Date.now()); setProof({ version: 1, chainId: wallet.config!.deployment.chainId, contract: wallet.config!.deployment.address, ...message, signature }); }
    } catch (err) { if (alive.current) setError(humanError(err)); } finally { generating.current = false; if (alive.current) setBusy(false); }
  }
  return <dialog ref={dialogRef} className="qr-modal" aria-labelledby="qr-title" onClose={close}><button autoFocus className="modal-close icon-button" onClick={() => dialogRef.current?.close()} aria-label="Đóng QR"><X size={22}/></button><span className="eyebrow">VÉ NFT #{ticket.tokenId}</span><h2 id="qr-title">Sẵn sàng cho khoảnh khắc mới.</h2><p>{ticket.event.name}</p><div className={`qr-area ${seconds === 0 ? 'expired' : ''}`}>{activeProof && seconds > 0 ? <QRCodeCanvas ref={qrCanvas} value={JSON.stringify(activeProof)} size={650} style={{ width: 260, maxWidth: '100%', height: 'auto' }} level="M" marginSize={4}/> : <><QrCode size={100} strokeWidth={1}/><span>{activeProof ? 'QR đã hết hạn' : (blocked ?? 'Ký bằng ví để tạo QR check-in')}</span></>}</div>{activeProof && <div className={`qr-timer ${seconds < 15 ? 'urgent' : ''}`}>{seconds > 0 ? `Mã còn hiệu lực ${seconds} giây` : 'Hãy tạo mã mới trước khi vào cổng'}</div>}{error && <p className="form-error" role="alert">{error}</p>}{!blocked && <button className="btn primary full" disabled={busy} onClick={() => void generate()}><RefreshCw size={17}/>{busy ? 'Chờ ký trong MetaMask…' : activeProof ? 'Tạo QR mới' : 'Tạo mã QR check-in'}</button>}{activeProof && seconds > 0 && <><button type="button" className="btn secondary full" onClick={() => void downloadQr()}>Tải ảnh QR (PNG)</button><button className="btn secondary full" onClick={() => void navigator.clipboard.writeText(JSON.stringify(activeProof)).then(() => toast.success('Đã sao chép dữ liệu QR.')).catch(() => toast.error('Trình duyệt không cho sao chép. Hãy chọn dữ liệu bên dưới.'))}><Copy size={16}/>Sao chép dữ liệu QR</button><details className="qr-data"><summary>Dữ liệu để nhập thủ công</summary><textarea aria-label="Dữ liệu QR" readOnly value={JSON.stringify(activeProof)}/></details></>}<small className="qr-warning">Tải ảnh không gia hạn mã. Chỉ đưa mã cho nhân viên tại cổng. Người có bản chụp QR trong thời hạn vẫn có thể dùng mã trước bạn.</small></dialog>;
}
function DisputeControls({ ticket }: { ticket: TicketView }) {
  const wallet = useWallet(), tx = useTransaction();
  const input = useId();
  const endpoint = `/events/${ticket.eventId}/governance`;
  const { data, error, reload } = useRemote<GovernanceStatus>(ticket.disputeFiled ? null : endpoint, wallet.revision);
  if (ticket.disputeFiled) return <p>Đã xác nhận khiếu nại cho vé này.</p>;
  if (error) return <ErrorState message={error} retry={reload}/>;
  if (data?.phase !== 'DISPUTE_WINDOW' || ticket.event.price === '0') return null;
  const evidencePath = `${endpoint}/evidence/${ticket.tokenId}`;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const description = String(fields.get('description') ?? '');
    const file = fields.get('attachment');
    await tx.run(async () => {
      let attachment: { type: string; base64: string } | undefined;
      if (file instanceof File && file.size > 0) {
        if (file.size > 512 * 1024) throw new Error('Ảnh bằng chứng vượt quá 512 KiB.');
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        attachment = { type: file.type, base64: btoa(binary) };
      }
      await wallet.ensureSession();
      const { commitment } = await post<{ commitment: string }>(evidencePath, { description, attachment });
      const contract = await wallet.contract();
      return contract.getFunction('openDispute')(ticket.eventId, ticket.tokenId, commitment);
    });
  }
  return <form method="post" action={`/api${evidencePath}`} onSubmit={event => void submit(event)}>
    <label className="field" htmlFor={input}>Bằng chứng khiếu nại NFT #{ticket.tokenId}
      <textarea id={input} name="description" required minLength={10} maxLength={4000} aria-describedby={`${input}-help`}/>
    </label>
    <p id={`${input}-help`}>Thêm nội dung thử nghiệm, tối đa 4.000 ký tự. Hạn gửi {dateTime(data.filingEndsAt)}.</p>
    <label className="field" htmlFor={`${input}-file`}>Ảnh bằng chứng (tùy chọn, tối đa 512 KiB)
      <input id={`${input}-file`} name="attachment" type="file" accept="image/png,image/jpeg,image/webp"/>
    </label>
    <button type="submit" className="btn secondary full" disabled={tx.busy}>Ký gửi khiếu nại</button>
    <TxNotice state={tx.state}/>
  </form>;
}

function RefundControls({ ticket }: { ticket: TicketView }) {
  const wallet = useWallet(), tx = useTransaction();
  const refund = ticket.refund;
  async function claim() {
    const deployment = wallet.config!.deployment;
    await tx.run(async () => {
      await wallet.ensureSession();
      const current = await api<{ eligible: boolean }>(`/tickets/${ticket.tokenId}/refund`);
      if (!current.eligible) throw new Error('Ví hiện tại không đủ điều kiện hoàn tiền cho vé này.');
      const contract = await wallet.contract();
      return contract.getFunction('claimRefund')(ticket.tokenId, wallet.address);
    }, verifyFinancialReceipt(deployment.address, 'TicketRefunded', ticket.tokenId));
  }
  const dispute = wallet.config?.deployment.version === 4 ? <DisputeControls ticket={ticket}/> : null;
  if (!refund || (ticket.event.lifecycle !== 'CANCELLED' && !refund.claimable && !refund.refunded)) return dispute;
  return <div className="refund-controls">
    <p>{refund.refunded ? 'Đã hoàn' : 'Khoản hoàn'} {eth(refund.amount)} ETH</p>
    {refund.claimable && <button className="btn secondary full" disabled={tx.busy} onClick={() => void claim()}>Yêu cầu hoàn tiền</button>}
    <TxNotice state={tx.state}/>
    {dispute}
  </div>;
}

function RefundHistory() {
  const wallet = useWallet();
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useRemote<{ items: TransactionView[]; total: number }>(`/tickets/refunds/history?page=${page}`, wallet.revision);
  return <section className="panel"><h2>Lịch sử hoàn tiền</h2>
    {loading ? <Loading/> : error ? <ErrorState message={error} retry={reload}/> : data?.items.length ? <>
      <ul>{data.items.map(item => <li key={`${item.transactionHash}:${item.tokenId}`}>
        Vé NFT #{item.tokenId} · {eth(item.payload?.amount ?? '0')} ETH · <code title={item.transactionHash}>{short(item.transactionHash)}</code>
      </li>)}</ul>
      <Pagination page={page} total={data.total} limit={12} onChange={setPage}/>
    </> : <p>Chưa có khoản hoàn đã xác nhận.</p>}
  </section>;
}

function TicketList() {
  const wallet = useWallet(); const [page, setPage] = useState(1), [selected, setSelected] = useState<TicketView | null>(null);
  const { data, loading, error, reload } = useRemote<{ items: TicketView[]; total: number }>(wallet.address ? `/tickets/owner/${wallet.address}?page=${page}&limit=12` : null, `${wallet.address}:${wallet.revision}`);
  useEffect(() => { setSelected(null); setPage(1); }, [wallet.address, wallet.chainId]);
  useEffect(() => { const t = setInterval(reload, 15000); return () => clearInterval(t); }, [reload]);
  const currentSelection = selected && (data ? data.items.find(ticket => ticket.tokenId === selected.tokenId) : selected);
  return <>{loading ? <Loading/> : error ? <ErrorState message={error} retry={reload}/> : data?.items.length ? <><div className="ticket-grid">{data.items.map(t => { const blocked = qrUnavailable(t); return <article className="owned-ticket" key={t.tokenId}><img src={t.event.image} alt={t.event.name}/><div className="owned-ticket-body"><div className="ticket-id-row"><span className="eyebrow">NFT #{t.tokenId}</span><span className={`badge ${blocked ? 'closed' : 'open'}`}>{t.refund?.refunded ? 'Đã hoàn tiền' : t.event.lifecycle === 'CANCELLED' ? 'Sự kiện đã hủy' : t.used ? 'Đã sử dụng' : 'Chưa sử dụng'}</span></div><h3><Link to={`/events/${t.eventId}`}>{t.event.name}</Link></h3><p>{dateTime(t.event.eventStart)}</p><small>{t.event.location}</small><div className="ticket-divider"/><div className="nft-info"><span>Chủ sở hữu</span><code title={t.owner}>{short(t.owner)}</code></div>{blocked ? <p className="muted">{t.used ? 'Vé đã check-in' : blocked}</p> : <button className="btn primary full" onClick={() => setSelected(t)}><QrCode size={18}/>Tạo mã QR check-in</button>}<RefundControls ticket={t}/>{wallet.config?.deployment.explorer && <a className="text-link" href={`${wallet.config.deployment.explorer}/token/${wallet.config.deployment.address}?a=${t.tokenId}`} target="_blank" rel="noreferrer">Xem NFT trên Explorer<ExternalLink size={14}/></a>}</div></article>; })}</div><Pagination page={page} total={data.total} limit={12} onChange={setPage}/></> : <Empty title="Tấm vé đầu tiên đang chờ bạn" text="NFT được gửi về ví sau khi giao dịch mua được xác nhận."><Link className="btn primary" to="/events">Khám phá sự kiện</Link></Empty>}{(wallet.config?.deployment.version ?? 1) >= 2 && <RefundHistory key={wallet.address}/>}
  {currentSelection && <QrModal key={`${wallet.address}:${wallet.chainId}:${currentSelection.tokenId}`} ticket={currentSelection} close={() => setSelected(null)}/>}</>;
}
export function MyTicketsPage() {
  const { address, chainId, refresh } = useWallet();
  return <AuthGate>
    <PageTitle title="Vé của tôi" action={<button className="btn secondary" onClick={refresh}><RefreshCw size={17}/>Làm mới</button>}/>
    <div className="info-strip"><ShieldCheck size={19}/>Quyền sở hữu và trạng thái sử dụng được đọc từ Blockchain.</div>
    <TicketList key={`${address}:${chainId}`}/>
  </AuthGate>;
}
