import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Camera, CameraOff, ShieldCheck, ScanLine, CheckCircle2, Clock3 } from 'lucide-react';
import { proofSchema, type CheckinProof, type CheckinLogView, type CheckinEventsPage, type EventView, type TicketView } from '@nfticket/shared';
import toast from 'react-hot-toast';
import { useWallet } from '../context/Wallet';
import { useRemote } from '../hooks/useRemote';
import { useTransaction } from '../hooks/useTransaction';
import { post } from '../lib/api';
import { humanError } from '../lib/errors';
import { CameraScanner } from '../components/QrCamera';
import { decodeQrImage } from '../lib/qrImage';
import { checkinUnavailable } from '../lib/eventTiming';
import { AuthGate, Empty, ErrorState, Loading, PageTitle, Pagination, short, TxNotice } from '../components/UI';

const resultLabels: Record<string, string> = { confirmed: 'Đã check-in', verified: 'Đã xác minh, chưa check-in', TICKET_USED: 'Vé đã sử dụng', QR_EXPIRED: 'QR hết hạn', INVALID_SIGNATURE: 'Chữ ký không hợp lệ', STALE_NONCE: 'Nonce cũ', WRONG_DOMAIN: 'Sai mạng / hợp đồng', CHECKIN_CLOSED: 'Ngoài giờ check-in', TICKET_NOT_FOUND: 'Vé không tồn tại', WRONG_EVENT: 'Sai sự kiện' };
function CheckinContent({ events }: { events: EventView[] }) {
  const wallet = useWallet(), tx = useTransaction(); const [eventId, setEventId] = useState(''), [raw, setRaw] = useState(''), [camera, setCamera] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [verified, setVerified] = useState<{ proof: CheckinProof; ticket: TicketView } | null>(null), [now, setNow] = useState(Date.now());
  const selectedEvent = events.find(event => event.eventId === eventId);
  const checkinProblem = selectedEvent ? checkinUnavailable(selectedEvent, now) : null;
  const { data: history, loading: historyLoading, error: historyError, reload: reloadHistory } = useRemote<{ items: CheckinLogView[]; total: number; confirmed: number }>(selectedEvent ? `/checkin/history?eventId=${selectedEvent.eventId}&limit=20` : null, wallet.revision);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const verification = useRef(0);
  const verifying = useRef(false);
  const imageOperation = useRef<AbortController | null>(null);
  const decodeQueue = useRef(Promise.resolve());
  const [reading, setReading] = useState(false);
  function invalidate(value = '') {
    imageOperation.current?.abort(); imageOperation.current = null;
    verification.current++;
    setReading(false); setVerified(null); setError(null); setRaw(value); tx.reset();
  }
  useLayoutEffect(() => () => { verification.current++; imageOperation.current?.abort(); }, []);
  function readQrImage(file: File) {
    invalidate(); setCamera(false); setReading(true);
    const controller = new AbortController();
    imageOperation.current = controller;
    const timeout = window.setTimeout(() => {
      if (!controller.signal.aborted) {
        controller.abort(); setReading(false); setError('Đọc ảnh quá lâu. Hãy chọn ảnh nhỏ hơn.');
      }
    }, 15000);
    decodeQueue.current = decodeQueue.current.then(async () => {
      if (controller.signal.aborted) return;
      const value = await decodeQrImage(file, controller.signal);
      if (controller.signal.aborted) return;
      setRaw(value); toast.success('Đã đọc ảnh QR. Nhấn Kiểm tra vé để xác minh.');
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Không mở được ảnh QR.');
    }).finally(() => {
      window.clearTimeout(timeout);
      if (!controller.signal.aborted) setReading(false);
    });
  }
  async function verify() {
    if (verifying.current || tx.busy || !selectedEvent || checkinUnavailable(selectedEvent)) return;
    verifying.current = true; const attempt = ++verification.current;
    setCamera(false); setBusy(true); setError(null); setVerified(null);
    try {
      await wallet.ensureSession();
      const proof = proofSchema.parse(JSON.parse(raw));
      if (proof.eventId !== eventId) throw new Error('Vé không thuộc sự kiện đang chọn.');
      const result = await post<{ valid: boolean; ticket: TicketView }>('/checkin/verify', { proof, eventId });
      if (attempt === verification.current && result.valid) setVerified({ proof, ticket: result.ticket }); reloadHistory();
    } catch (err) { if (attempt === verification.current) setError(humanError(err)); reloadHistory(); } finally { verifying.current = false; setBusy(false); }
  }
  async function checkin() {
    if (!selectedEvent || checkinUnavailable(selectedEvent) || !verified || verified.proof.eventId !== eventId || verified.proof.deadline * 1000 <= Date.now()) return;
    const p = verified.proof;
    const receipt = await tx.run(async () => {
      await wallet.ensureSession();
      await post('/checkin/verify', { proof: p, eventId });
      const c = await wallet.contract();
      return c.getFunction('checkInWithProof')(p.tokenId, p.eventId, p.nonce, p.deadline, p.signature);
    });
    setVerified(null);
    reloadHistory();
    if (receipt) toast.success('Check-in thành công trên Blockchain.');
  }
  const expired = verified ? verified.proof.deadline <= Math.floor(now / 1000) : false;
  return <>
    <div className="checkin-selector panel">
      <label className="field">Sự kiện đang kiểm soát
        <select disabled={busy || tx.busy} aria-label="Sự kiện check-in" value={eventId} onChange={ev => { invalidate(); setEventId(ev.target.value); setCamera(false); }}>
          <option value="">Chọn sự kiện được phân quyền</option>
          {events.map(e => <option key={e.eventId} value={e.eventId}>{e.name} (#{e.eventId})</option>)}
        </select>
      </label>
      <span><ShieldCheck size={18}/>Ví nhân viên: {short(wallet.address!)}</span>
    </div>
    {selectedEvent && !checkinProblem && <section className="gate-summary" aria-label="Tình hình check-in">
      <div className="gate-event-name"><span className="eyebrow">ĐANG KIỂM SOÁT</span><h2>{selectedEvent.name}</h2><span>{selectedEvent.location}</span></div>
      <div className="gate-stat"><strong>{selectedEvent.sold}</strong><span>Vé đã bán</span></div>
      <div className="gate-stat"><strong>{history?.confirmed ?? '—'}</strong><span>Đã check-in{historyLoading ? ' · đang tải' : ''}</span></div>
      <div className="gate-stat"><strong>{history ? Math.max(0, selectedEvent.sold - history.confirmed) : '—'}</strong><span>Đã bán, chưa vào cổng</span></div>
    </section>}
    {selectedEvent && !checkinProblem ? <div className="checkin-grid">
      <section className="panel scanner-panel">
        <div className="panel-title"><div><span className="eyebrow">QUÉT VÉ</span><h2>Quét vé tại cổng</h2></div><ScanLine size={24}/></div>
        <div className="camera-area">{camera ? <CameraScanner onScan={value => { invalidate(value); setCamera(false); toast.success('Đã đọc QR. Nhấn kiểm tra để xác minh vé.'); }}/> : <><span className="scan-frame"><QrIcon/></span><p>Camera sẵn sàng khi bạn bật quét</p><small>Chỉ giao dịch được xác nhận mới ghi nhận check-in.</small></>}</div>
        <button className="btn primary full scanner-start" disabled={busy || tx.busy} onClick={() => { invalidate(); setCamera(v => !v); }}>{camera ? <CameraOff size={18}/> : <Camera size={18}/>} {camera ? 'Tắt camera' : 'Bật camera quét QR'}</button>
        <details className="manual-entry"><summary>Quét từ ảnh hoặc nhập QR thủ công</summary>
          <label className="field manual-qr">Chọn ảnh QR từ máy
            <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy || tx.busy} onChange={ev => { const file = ev.currentTarget.files?.[0]; ev.currentTarget.value = ''; if (file) void readQrImage(file); }}/>
          </label>
          {reading && <p role="status">Đang đọc ảnh QR…</p>}
          <label className="field manual-qr">Dữ liệu QR<textarea disabled={busy || tx.busy} aria-label="Dữ liệu QR check-in" rows={5} value={raw} onChange={e => { invalidate(e.target.value); setCamera(false); }} placeholder="Dán dữ liệu QR của người tham dự" maxLength={10000}/></label>
          <button className="btn secondary full" disabled={!raw.trim() || busy || tx.busy} onClick={() => void verify()}><ShieldCheck size={18}/>{busy ? 'Đang xác minh…' : 'Kiểm tra vé'}</button>
        </details>
      </section>
      <div>
        <section className="panel verify-panel"><span className="eyebrow">KẾT QUẢ XÁC MINH</span><h2>Trạng thái vé</h2>
          {error ? <div className="verification-error" role="alert"><ShieldCheck size={35}/><h3>Không thể chấp nhận vé</h3><p>{error}</p></div> : verified ? <div className="verification-success"><CheckCircle2 size={42}/><h3>{expired ? 'QR đã hết hạn' : 'Vé hợp lệ'}</h3><p>{verified.ticket.event.name}</p><dl><dt>Token ID</dt><dd>#{verified.ticket.tokenId}</dd><dt>Chủ sở hữu</dt><dd title={verified.ticket.owner}>{short(verified.ticket.owner)}</dd><dt>Trạng thái</dt><dd>Chưa sử dụng</dd><dt>Hiệu lực QR</dt><dd>{Math.max(0, verified.proof.deadline - Math.floor(now / 1000))} giây</dd></dl><button className="btn primary full" disabled={expired || tx.busy} onClick={() => void checkin()}>{tx.busy ? 'Đang xác nhận…' : 'Xác nhận check-in qua MetaMask'}</button></div> : <Empty title={tx.state?.phase === 'success' ? 'Check-in thành công' : 'Chờ một tấm vé'} text={tx.state?.phase === 'success' ? 'Giao dịch đã được xác nhận. Sẵn sàng quét vé tiếp theo.' : 'Quét hoặc nhập QR để kiểm tra với Blockchain.'}/>}<TxNotice state={tx.state}/>
        </section>
        <div className="info-strip"><Clock3 size={20}/>Xác minh QR chưa sử dụng vé. Chỉ giao dịch được xác nhận trên Blockchain mới ghi nhận check-in.</div>
      </div>
    </div> : <Empty title={selectedEvent ? 'Chưa thể check-in' : 'Chọn sự kiện để bắt đầu'} text={checkinProblem ?? 'Chọn một sự kiện bạn được phân công.'}/>}
    {selectedEvent && <section className="panel checkin-history"><div className="section-heading"><div><span className="eyebrow">HOẠT ĐỘNG TẠI CỔNG</span><h2>Lịch sử kiểm tra vé</h2></div><span className="badge neutral">{history?.total ?? 0} lượt ghi nhận</span></div>{historyLoading ? <Loading text="Đang tải lịch sử…"/> : historyError ? <ErrorState message={historyError} retry={reloadHistory}/> : history?.items.length ? <div className="table-scroll" role="region" aria-label="Lịch sử kiểm tra và check-in" tabIndex={0}><table><thead><tr><th>Thời gian</th><th>Vé NFT</th><th>Kết quả</th><th>Giao dịch</th></tr></thead><tbody>{history.items.map((h, i) => <tr key={`${h.createdAt}:${i}`}><td>{new Date(h.createdAt).toLocaleTimeString('vi-VN')}</td><td>#{h.tokenId}</td><td><span className={`badge ${h.result === 'confirmed' ? 'open' : 'neutral'}`}>{resultLabels[h.result] ?? h.result}</span></td><td title={h.transactionHash}>{h.transactionHash ? short(h.transactionHash) : 'Chưa có giao dịch'}</td></tr>)}</tbody></table></div> : <p className="muted">Chưa có lượt kiểm tra nào.</p>}</section>}
  </>;

}
function QrIcon() { return <ScanLine size={76} strokeWidth={1}/>; }
function CheckinWorkspace() {
  const wallet = useWallet();
  const access = wallet.checkinEvents;
  const [requestedPage, setPage] = useState(1);
  const page = Math.min(requestedPage, Math.max(1, Math.ceil((access.data?.total ?? 0) / 50)));
  const currentPage = useRemote<CheckinEventsPage>(page > 1 ? `/events?staff=true&limit=50&page=${page}` : null, wallet.revision);
  const reloadAccess = access.reload;
  const reloadPage = currentPage.reload;
  useEffect(() => {
    const timer = setInterval(() => { reloadAccess(); if (page > 1) reloadPage(); }, 15000);
    return () => clearInterval(timer);
  }, [reloadAccess, reloadPage, page]);

  if (access.loading) return <Loading/>;
  if (access.error) return <ErrorState message={access.error} retry={wallet.refresh}/>;
  if (!access.data?.total) return <Empty title="Chưa được phân công sự kiện" text="Nhà tổ chức cần cấp quyền check-in cho ví của bạn theo từng sự kiện."><button className="btn secondary" onClick={wallet.refresh}>Kiểm tra lại quyền</button></Empty>;
  const events = page === 1 ? access : currentPage;
  return <>
    <PageTitle title="Check-in sự kiện" text="Xác minh mã QR và ghi nhận vé đã sử dụng."/>
    <Pagination page={page} total={access.data.total} limit={50} onChange={setPage}/>
    {events.loading ? <Loading/> : events.error ? <ErrorState message={events.error} retry={events.reload}/> :
      <CheckinContent key={page} events={events.data?.items ?? []}/>}
  </>;
}
export function CheckinPage() {
  const wallet = useWallet();
  return <AuthGate><CheckinWorkspace key={`${wallet.address}:${wallet.chainId}`}/></AuthGate>;
}
