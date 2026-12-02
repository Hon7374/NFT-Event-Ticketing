import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarDays, MapPin, ArrowLeft, ShieldCheck, Ticket, Wallet, Minus, Plus, Clock3, ArrowUpRight } from 'lucide-react';
import type { EventView } from '@nfticket/shared';
import { statusLabels } from '@nfticket/shared';
import { useWallet } from '../context/Wallet';
import { useRemote } from '../hooks/useRemote';
import { useTransaction } from '../hooks/useTransaction';
import { dateTime, eth, ErrorState, Loading, short, TxNotice } from '../components/UI';
export function EventDetailPage() {
  const { id } = useParams(); const wallet = useWallet();
  const { data: e, loading, error, reload } = useRemote<EventView>(`/events/${id}`, wallet.revision);
  const [quantity, setQuantity] = useState(1), [purchased, setPurchased] = useState(0), [limitReady, setLimitReady] = useState(false); const tx = useTransaction();
  const perWalletLimit = e?.maxPerWallet;
  useEffect(() => {
    let active = true;
    if (!id || !wallet.address || wallet.chainId !== wallet.config?.deployment.chainId || wallet.config?.deployment.version !== 3) { setPurchased(0); setLimitReady(true); return; }
    setLimitReady(false);
    void wallet.contract().then(c => c.getFunction('purchasedBy')(id, wallet.address)).then(value => { if (active) { setPurchased(Number(value)); setLimitReady(true); } }).catch(() => { if (active) setLimitReady(true); });
    return () => { active = false; };
  }, [id, wallet.address, wallet.chainId, wallet.config?.deployment.chainId, wallet.config?.deployment.version, wallet.revision]);
  if (loading) return <Loading/>; if (error || !e) return <ErrorState message={error ?? 'Không tìm thấy sự kiện.'} retry={reload}/>;
  const remaining = e.maxSupply - e.sold;
  const buyerRemaining = perWalletLimit === undefined ? remaining : Math.max(0, perWalletLimit - purchased);
  const purchaseMaximum = Math.max(0, Math.min(10, remaining, buyerRemaining));
  const total = BigInt(e.price) * BigInt(quantity);
  async function buy() {
    const receipt = await tx.run(async () => {
      await wallet.ensureSession();
      const c = await wallet.contract();
      const s = await wallet.signer();
      if (await s.provider.getBalance(s.address) < total) throw new Error('Ví không đủ ETH để mua vé. Bạn cần thêm ETH cho phí gas.');
      return c.getFunction('buyTicket')(id, quantity, { value: total });
    });
    if (receipt) { reload(); if (perWalletLimit !== undefined) setPurchased(n => n + quantity); }
  }
  return <div className="detail-page"><Link className="back-link" to="/events"><ArrowLeft size={17}/>Khám phá sự kiện</Link><div className="detail-poster"><img src={e.image} alt={e.name}/></div><div className="detail-grid"><article><div className="detail-badges"><span className="badge neutral">{e.category}</span><span className={`badge ${e.status}`}>{statusLabels[e.status]}</span></div><h1>{e.name}</h1><div className="event-facts"><div><CalendarDays/><span><small>Thời gian sự kiện · giờ Việt Nam</small><strong>{dateTime(e.eventStart)}</strong><small>Đến {dateTime(e.eventEnd)}</small></span></div><div><MapPin/><span><small>Địa điểm</small><strong>{e.location}</strong></span></div></div><div className="detail-description"><h2>Về sự kiện</h2><p>{e.description}</p></div><div className="organizer-box"><span className="organizer-avatar"><Wallet size={23}/></span><div><small>Đơn vị tổ chức · ví Blockchain</small><strong title={e.organizer}>{short(e.organizer)}</strong></div><ShieldCheck size={22}/></div><div className="detail-description"><h2>Thông tin vé NFT</h2><p>Vé được phát hành theo chuẩn ERC-721 sau khi giao dịch mua được xác nhận. Tạo mã QR bằng chữ ký ví trong “Vé của tôi” khi đến cổng. Check-in mở từ 1 giờ trước sự kiện.</p></div></article><aside className="booking-card"><div className="booking-eyebrow"><Ticket size={18}/>VÉ THAM DỰ SỰ KIỆN</div><div className="booking-price">{eth(e.price)}<span>ETH / vé</span></div><p className="muted">Thanh toán trực tiếp bằng ví của bạn.</p><div className="booking-stock"><span>Còn {remaining} / {e.maxSupply} vé</span><span>{Math.round(e.sold / e.maxSupply * 100)}% đã bán</span></div><div className="capacity"><div style={{ width: `${e.sold / e.maxSupply * 100}%` }}/></div><div className="quantity-row"><label>Số lượng vé</label><div className="stepper"><button aria-label="Giảm số lượng" disabled={quantity <= 1 || tx.busy} onClick={() => setQuantity(n => n - 1)}><Minus size={16}/></button><input disabled={tx.busy} aria-label="Số lượng vé" type="number" min="1" max={Math.max(1, purchaseMaximum)} value={quantity} onChange={ev => setQuantity(Math.max(1, Math.min(purchaseMaximum || 1, Number.parseInt(ev.target.value) || 1)))}/><button aria-label="Tăng số lượng" disabled={quantity >= purchaseMaximum || tx.busy} onClick={() => setQuantity(n => n + 1)}><Plus size={16}/></button></div></div><small className="gas-note">{perWalletLimit !== undefined ? `Max ${perWalletLimit} per wallet; purchased ${purchased}` : `Max ${Math.min(10, remaining)} per transaction`}</small><div className="total-row"><span>Tổng thanh toán</span><strong>{eth(total.toString())} ETH</strong></div><small className="gas-note">Chưa bao gồm phí gas của mạng Blockchain.</small>{!wallet.address ? <button className="btn primary full" onClick={() => void wallet.connect()}><Wallet size={18}/>Kết nối ví để mua vé</button> : wallet.chainId !== wallet.config?.deployment.chainId ? <button className="btn primary full" onClick={() => void wallet.switchNetwork()}>Chuyển mạng để mua vé</button> : <button className="btn primary full" onClick={() => void buy()} disabled={tx.busy || e.status !== 'open' || quantity > remaining || quantity > buyerRemaining || !limitReady}>{tx.busy ? 'Đang xử lý…' : e.status === 'open' ? 'Mua vé NFT' : statusLabels[e.status]}<ArrowUpRight size={19}/></button>}<TxNotice state={tx.state}/>{tx.state?.phase === 'success' && <Link className="btn secondary full" to="/my-tickets">Xem vé của tôi<Ticket size={17}/></Link>}<div className="booking-notes"><span><ShieldCheck size={15}/>Chỉ phát hành khi giao dịch thành công</span><span><Clock3 size={15}/>Đóng bán: {dateTime(e.saleEnd)}</span></div></aside></div></div>;
}
