import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { parseEther } from 'ethers';
import { ArrowLeft, ArrowUpRight, ShieldCheck } from 'lucide-react';
import { metadataSchema, type EventView } from '@nfticket/shared';
import { useWallet } from '../context/Wallet';
import { api, post } from '../lib/api';
import { humanError } from '../lib/errors';
import { useTransaction } from '../hooks/useTransaction';
import { AuthGate, PageTitle, TxNotice } from '../components/UI';
import { MetadataFields, initialMetadata } from '../components/MetadataForm';

function CreateForm() {
  const wallet = useWallet(), tx = useTransaction();
  const [metadata, setMetadata] = useState(initialMetadata), [price, setPrice] = useState('0.01'), [supply, setSupply] = useState(100), [maxPerWallet, setMaxPerWallet] = useState(4), [uploading, setUploading] = useState(false);
  const [times, setTimes] = useState({ saleStart: '', saleEnd: '', eventStart: '', eventEnd: '' });
  const [error, setError] = useState<string | null>(null), [created, setCreated] = useState<EventView | null>(null), [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<{ metadataId: string; transactionHash: string } | null>(null);
  async function uploadImage(file: File) {
    if (file.size > 5 * 1024 * 1024) { setError('Ảnh tối đa 5 MiB.'); return; }
    setUploading(true); setError(null);
    try {
      await wallet.ensureSession();
      const result = await api<{ image: string }>('/uploads', { method: 'POST', body: file, headers: { 'Content-Type': file.type } });
      setMetadata(current => ({ ...current, image: result.image }));
    } catch (err) { setError(humanError(err)); }
    finally { setUploading(false); }
  }
  async function publish(p: { metadataId: string; transactionHash: string }) {
    setSaving(true);
    try { await wallet.ensureSession(); const e = await post<EventView>(`/events/drafts/${p.metadataId}/publish`, { transactionHash: p.transactionHash }); setCreated(e); setPending(null); wallet.refresh(); }
    catch (err) { setError(`Sự kiện đã tạo trên Blockchain; cần đồng bộ metadata: ${humanError(err)}`); }
    finally { setSaving(false); }
  }
  async function submit(ev: FormEvent) {
    ev.preventDefault(); setError(null);
    let draft: { metadataId: string; metadataURI: string } | null = null;
    const receipt = await tx.run(async () => {
      const data = metadataSchema.parse(metadata);
      const seconds = Object.fromEntries(Object.entries(times).map(([key, value]) => [key, Math.floor(new Date(value).getTime() / 1000)])) as Record<keyof typeof times, number>;
      if (Object.values(seconds).some(n => !Number.isFinite(n)) || seconds.saleStart >= seconds.saleEnd || seconds.saleEnd > seconds.eventStart || seconds.eventStart >= seconds.eventEnd || seconds.saleEnd <= Date.now() / 1000) throw new Error('Cần: mở bán < đóng bán ≤ bắt đầu < kết thúc; đóng bán ở tương lai.');
      if (!Number.isInteger(supply) || supply < 1 || supply > 1_000_000) throw new Error('Số lượng vé từ 1 đến 1.000.000.');
      const wei = parseEther(price); if (wei < 0n) throw new Error('Giá vé không được âm.');
      await wallet.ensureSession();
      draft = await post<{ metadataId: string; metadataURI: string }>('/events', data);
      const c = await wallet.contract();
      return wallet.config?.deployment.version === 3
        ? c.getFunction('createEvent')(wei, supply, maxPerWallet, seconds.saleStart, seconds.saleEnd, seconds.eventStart, seconds.eventEnd, draft.metadataURI)
        : c.getFunction('createEvent')(wei, supply, seconds.saleStart, seconds.saleEnd, seconds.eventStart, seconds.eventEnd, draft.metadataURI);
    });
    if (receipt && draft) { const p = { metadataId: (draft as { metadataId: string }).metadataId, transactionHash: receipt.hash }; setPending(p); await publish(p); }
  }
  if (created) return <div className="success-card"><ShieldCheck size={48}/><h2>Sự kiện đã được xác nhận!</h2><p>{created.name} đã sẵn sàng đón người tham dự.</p><TxNotice state={tx.state}/><Link className="btn primary" to={`/events/${created.eventId}`}>Xem sự kiện<ArrowUpRight size={18}/></Link><Link className="btn secondary" to="/admin">Về quản trị</Link></div>;
  return <form className="event-form" onSubmit={ev => void submit(ev)}><fieldset disabled={tx.busy || saving || Boolean(pending)}><div className="form-section"><span className="section-number">01</span><div><h2>Câu chuyện sự kiện</h2><p>Thông tin giúp người tham dự khám phá sự kiện của bạn.</p></div></div><MetadataFields value={metadata} onChange={setMetadata} onUpload={uploadImage} uploading={uploading}/><div className="form-section"><span className="section-number">02</span><div><h2>Thời gian & phát hành</h2><p>Thời gian nhập theo múi giờ của thiết bị; xem lại trước khi ký.</p></div></div><div className="form-row">{([['eventStart', 'Bắt đầu sự kiện'], ['eventEnd', 'Kết thúc sự kiện'], ['saleStart', 'Mở bán vé'], ['saleEnd', 'Đóng bán vé']] as const).map(([key, label]) => <label className="field" key={key}>{label}<input type="datetime-local" required value={times[key]} onChange={e => setTimes({ ...times, [key]: e.target.value })}/></label>)}</div><div className="form-row"><label className="field">Giá mỗi vé (ETH)<input type="text" inputMode="decimal" required pattern="[0-9]+(\.[0-9]{1,18})?" value={price} onChange={e => setPrice(e.target.value)}/></label><label className="field">Tổng số vé<input type="number" required min={1} max={1000000} step={1} value={supply} onChange={e => { const n = Number(e.target.value); setSupply(n); setMaxPerWallet(current => Math.min(current, n)); }}/></label>{wallet.config?.deployment.version === 3 && <label className="field">Giới hạn vé mỗi ví<input type="number" required min={1} max={supply} step={1} value={maxPerWallet} onChange={e => setMaxPerWallet(Number(e.target.value))}/><small>Mỗi ví mua tối đa số vé này cho sự kiện.</small></label>}</div><div className="info-strip"><ShieldCheck size={20}/>Giá vé, số lượng, giới hạn mua và lịch bán được lưu cố định trên Blockchain. Sau khi tạo, bạn có thể sửa nội dung mô tả và tạm dừng bán.</div><button type="submit" className="btn primary" disabled={tx.busy || saving || uploading}>{tx.busy ? 'Đang tạo sự kiện…' : 'Xác nhận tạo qua MetaMask'}<ArrowUpRight size={18}/></button></fieldset><TxNotice state={tx.state}/>{error && <p className="form-error" role="alert">{error}</p>}{pending && <button type="button" className="btn secondary" disabled={saving} onClick={() => void publish(pending)}>{saving ? 'Đang đồng bộ…' : 'Thử đồng bộ metadata lại'}</button>}</form>;
}
export function CreateEventPage() { return <><Link className="back-link" to="/admin"><ArrowLeft size={17}/>Quản trị sự kiện</Link><PageTitle eyebrow="DÀNH CHO NHÀ TỔ CHỨC" title="Tạo trải nghiệm tiếp theo." text="Phát hành vé NFT cho sự kiện của bạn qua một giao dịch Blockchain."/><AuthGate organizer><CreateForm/></AuthGate></>; }
