import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarDays, MapPin, ArrowLeft, ShieldCheck, Ticket, Wallet, Minus, Plus, Clock3, ArrowUpRight } from 'lucide-react';
import type { EventView } from '@nfticket/shared';
import { statusLabels } from '@nfticket/shared';
import { useWallet } from '../context/Wallet';
import { useRemote } from '../hooks/useRemote';
import { EventGovernance } from '../components/EventGovernance';
import { useTransaction } from '../hooks/useTransaction';
import { humanError } from '../lib/errors';
import { dateTime, eth, ErrorState, Loading, short, TxNotice } from '../components/UI';
export function EventDetailPage() {
  const { id } = useParams(); const wallet = useWallet();
  const v4 = wallet.config?.deployment.version === 4;
  const { data: e, loading, error, reload } = useRemote<EventView>(`/events/${id}`, v4 ? wallet.config?.deployment.address : wallet.revision);
  const [requestedQuantity, setQuantity] = useState(1);
  const [quota, setQuota] = useState<{ key: string; purchased?: number; error?: string } | null>(null);
  const [quotaRetry, setQuotaRetry] = useState(0);
  const tx = useTransaction();
  const perWalletLimit = e?.maxPerWallet;
  const rightNetwork = Boolean(wallet.config && wallet.chainId === wallet.config.deployment.chainId);
  const quotaKey = e?.status === 'open' && perWalletLimit !== undefined && wallet.address && rightNetwork
    ? `${e.eventId}:${wallet.address}:${wallet.config?.deployment.address}:${wallet.revision}:${quotaRetry}` : null;
  const currentQuota = quotaKey && quota?.key === quotaKey ? quota : null;
  const address = wallet.address, contract = wallet.contract;
  useEffect(() => {
    if (!quotaKey || !id || !address) return;
    let active = true;
    void contract().then(c => c.getFunction('purchasedBy')(id, address)).then(value => {
      if (active) setQuota({ key: quotaKey, purchased: Number(value) });
    }).catch(err => {
      if (active) setQuota({ key: quotaKey, error: humanError(err) });
    });
    return () => { active = false; };
  }, [quotaKey, id, address, contract]);
  useEffect(() => { setQuantity(1); }, [id, address]);
  useEffect(() => { if (v4) reload(); }, [reload, v4, wallet.revision]);
  useEffect(() => {
    const timer = setInterval(reload, 15000);
    return () => clearInterval(timer);
  }, [reload]);
  if (loading) return <Loading/>;
  if (error || !e) return <ErrorState message={error ?? 'Không tìm thấy sự kiện.'} retry={reload}/>;
  const remaining = e.maxSupply - e.sold;
  const buyerRemaining = perWalletLimit === undefined ? remaining : Math.max(0, perWalletLimit - (currentQuota?.purchased ?? perWalletLimit));
  const purchaseMaximum = Math.max(0, Math.min(10, remaining, buyerRemaining));
  const quantity = Math.max(1, Math.min(purchaseMaximum, requestedQuantity));
  const total = BigInt(e.price) * BigInt(quantity);
  async function buy() {
    if (!id || !address || !rightNetwork || e?.status !== 'open' || quantity > purchaseMaximum) return;
    const receipt = await tx.run(async () => {
      await wallet.ensureSession();
      const c = await contract();
      const s = await wallet.signer();
      if (await s.provider.getBalance(s.address) < total) throw new Error(wallet.config?.deployment.version === 4
        ? 'Ví thiếu ETH giả lập. Hãy dùng tài khoản thử nghiệm đã được Hardhat cấp sẵn số dư.'
        : 'Ví không đủ ETH để mua vé. Bạn cần thêm ETH cho phí gas.');
      return c.getFunction('buyTicket')(id, quantity, { value: total });
    });
    if (receipt) { setQuantity(1); reload(); }
  }
  return <div className="detail-page"><Link className="back-link" to="/events"><ArrowLeft size={17}/>Khám phá sự kiện</Link><div className="detail-poster"><img src={e.image} alt={e.name}/></div><div className="detail-grid"><article><div className="detail-badges"><span className="badge neutral">{e.category}</span><span className={`badge ${e.status}`}>{statusLabels[e.status]}</span></div><h1>{e.name}</h1><div className="event-facts"><div><CalendarDays/><span><small>Thời gian sự kiện · giờ Việt Nam</small><strong>{dateTime(e.eventStart)}</strong><small>Đến {dateTime(e.eventEnd)}</small></span></div><div><MapPin/><span><small>Địa điểm</small><strong>{e.location}</strong></span></div></div><div className="detail-description"><h2>Về sự kiện</h2><p>{e.description}</p></div><div className="organizer-box"><span className="organizer-avatar"><Wallet size={23}/></span><div><small>Đơn vị tổ chức · ví Blockchain</small><strong title={e.organizer}>{short(e.organizer)}</strong></div><ShieldCheck size={22}/></div><div className="detail-description"><h2>Thông tin vé NFT</h2><p>Vé được phát hành theo chuẩn ERC-721 sau khi giao dịch mua được xác nhận. Tạo mã QR bằng chữ ký ví trong “Vé của tôi” khi đến cổng. Check-in mở từ 1 giờ trước sự kiện.</p>{v4 && <details className="ticket-policy"><summary>Chuyển nhượng, hoàn tiền và phân xử</summary><ul><li>Vé chưa check-in có thể chuyển nhượng trước khi sự kiện kết thúc, nếu sự kiện chưa hủy.</li><li>Khi sự kiện bị hủy, chủ vé hiện tại có thể yêu cầu hoàn toàn bộ giá vé gốc cho vé chưa sử dụng.</li><li>Sau sự kiện, chủ vé có thể gửi khiếu nại trong thời hạn công bố. Hội đồng có thể quyết định hoàn một phần hoặc toàn bộ. Nếu hết hạn phân xử mà chưa có quyết định, chủ vé có thể kích hoạt quy trình hoàn tiền theo hợp đồng.</li></ul></details>}</div></article><aside className="booking-card">
    <div className="booking-eyebrow"><Ticket size={18}/>VÉ THAM DỰ SỰ KIỆN</div>
    <div className="booking-price">{eth(e.price)}<span>{v4 ? 'ETH giả lập' : 'ETH'} / vé</span></div>
    <div className="booking-stock"><span>Còn {remaining} / {e.maxSupply} vé</span><span>{Math.round(e.sold / e.maxSupply * 100)}% đã bán</span></div>
    <div className="capacity"><div style={{ width: `${e.sold / e.maxSupply * 100}%` }}/></div>
    {e.status !== 'open' ? <p className="info-strip" role="status">{statusLabels[e.status]}{e.status === 'upcoming' ? ` · ${dateTime(e.saleStart)}` : ''}</p> :
      !wallet.address ? <button className="btn primary full" disabled={wallet.busy} onClick={() => void wallet.connect()}><Wallet size={18}/>Kết nối ví để mua vé</button> :
      !wallet.config ? wallet.configError ? <ErrorState message={wallet.configError} retry={wallet.retryConfig}/> : <p className="muted">Đang tải cấu hình mạng…</p> :
      !rightNetwork ? <button className="btn primary full" onClick={() => void wallet.switchNetwork()}>Chuyển mạng để mua vé</button> :
      currentQuota?.error ? <ErrorState message={currentQuota.error} retry={() => setQuotaRetry(n => n + 1)}/> :
      quotaKey && !currentQuota ? <p className="muted" role="status">Đang kiểm tra giới hạn mua của ví…</p> :
      purchaseMaximum === 0 ? <p className="info-strip" role="status">{remaining > 0 ? `Ví này đã mua đủ ${perWalletLimit} vé cho sự kiện.` : 'Sự kiện đã hết vé.'}</p> : <>
        <div className="quantity-row"><label htmlFor="ticket-quantity">Số lượng vé</label><div className="stepper">
          <button aria-label="Giảm số lượng" disabled={quantity <= 1 || tx.busy} onClick={() => setQuantity(quantity - 1)}><Minus size={16}/></button>
          <input id="ticket-quantity" disabled={tx.busy} type="number" min="1" max={purchaseMaximum} value={quantity} onChange={event => setQuantity(Math.max(1, Math.min(purchaseMaximum, Number.parseInt(event.target.value) || 1)))}/>
          <button aria-label="Tăng số lượng" disabled={quantity >= purchaseMaximum || tx.busy} onClick={() => setQuantity(quantity + 1)}><Plus size={16}/></button>
        </div></div>
        <small className="gas-note">{perWalletLimit !== undefined ? `Ví đã mua ${currentQuota?.purchased ?? 0}/${perWalletLimit} vé.` : `Tối đa ${purchaseMaximum} vé mỗi giao dịch.`}</small>
        <div className="total-row"><span>Tổng thanh toán</span><strong>{eth(total.toString())} ETH</strong></div>
        <small className="gas-note">Chưa bao gồm phí gas của mạng Blockchain.</small>
        <button className="btn primary full" onClick={() => void buy()} disabled={tx.busy}>{tx.busy ? 'Đang xử lý…' : 'Mua vé NFT'}<ArrowUpRight size={19}/></button>
      </>}
    <TxNotice state={tx.state}/>
    {tx.state?.phase === 'success' && <Link className="btn secondary full" to="/my-tickets">Xem vé của tôi<Ticket size={17}/></Link>}
    <div className="booking-notes"><span><ShieldCheck size={15}/>Chỉ phát hành khi giao dịch thành công</span><span><Clock3 size={15}/>Đóng bán lúc {dateTime(e.saleEnd)}</span></div>
  </aside></div>{wallet.config?.deployment.version === 4 && <EventGovernance key={e.eventId} eventId={e.eventId}/>}</div>;
}
