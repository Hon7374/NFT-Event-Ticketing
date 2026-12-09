import { useEffect, useRef, useState, type FormEvent } from 'react';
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
  const [step, setStep] = useState(1);
  const headings = useRef<Array<HTMLHeadingElement | null>>([]);
  const previousStep = useRef(1);
  useEffect(() => { if (previousStep.current !== step) headings.current[step - 1]?.focus(); previousStep.current = step; }, [step]);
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
  function validateSchedule() {
    const seconds = Object.fromEntries(Object.entries(times).map(([key, value]) => [key, Math.floor(new Date(value).getTime() / 1000)])) as Record<keyof typeof times, number>;
    if (Object.values(seconds).some(n => !Number.isFinite(n)) || seconds.saleStart >= seconds.saleEnd ||
      seconds.saleEnd > seconds.eventStart || seconds.eventStart >= seconds.eventEnd || seconds.saleEnd <= Date.now() / 1000) {
      throw new Error('Cần: mở bán < đóng bán ≤ bắt đầu < kết thúc; đóng bán ở tương lai.');
    }
    return seconds;
  }
  function nextStep(group: Element | null | undefined) {
    const invalid = group?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(':invalid');
    if (invalid && !invalid.reportValidity()) return;
    setError(null);
    if (step === 2) {
      try { validateSchedule(); }
      catch (error) { setError(humanError(error)); return; }
    }
    setStep(step + 1);
  }
  async function submit(ev: FormEvent) {
    ev.preventDefault(); setError(null);
    if (step < 4) {
      nextStep(ev.currentTarget.querySelectorAll('fieldset[data-wizard-step]')[step - 1]);
      return;
    }
    let draft: { metadataId: string; metadataURI: string } | null = null;
    const receipt = await tx.run(async () => {
      const data = metadataSchema.parse(metadata);
      const seconds = validateSchedule();
      if (!Number.isInteger(supply) || supply < 1 || supply > 1_000_000) throw new Error('Số lượng vé từ 1 đến 1.000.000.');
      const wei = parseEther(price); if (wei < 0n) throw new Error('Giá vé không được âm.');
      await wallet.ensureSession();
      draft = await post<{ metadataId: string; metadataURI: string }>('/events', data);
      const c = await wallet.contract();
      return (wallet.config?.deployment.version ?? 1) >= 3
        ? c.getFunction('createEvent')(wei, supply, maxPerWallet, seconds.saleStart, seconds.saleEnd, seconds.eventStart, seconds.eventEnd, draft.metadataURI)
        : c.getFunction('createEvent')(wei, supply, seconds.saleStart, seconds.saleEnd, seconds.eventStart, seconds.eventEnd, draft.metadataURI);
    });
    if (receipt && draft) { const p = { metadataId: (draft as { metadataId: string }).metadataId, transactionHash: receipt.hash }; setPending(p); await publish(p); }
  }
  if (created) return <div className="success-card"><ShieldCheck size={48}/><h2>Sự kiện đã được xác nhận!</h2><p>{created.name} đã sẵn sàng đón người tham dự.</p><TxNotice state={tx.state}/><Link className="btn primary" to={`/events/${created.eventId}`}>Xem sự kiện<ArrowUpRight size={18}/></Link><Link className="btn secondary" to="/admin">Về quản trị</Link></div>;
  return <form className="event-form event-wizard" onSubmit={ev => void submit(ev)}>
    <ol className="wizard-progress" aria-label={`Bước ${step} trên 4`}>
      {['Thông tin', 'Lịch trình', 'Vé & giới hạn', 'Xem lại'].map((label, index) => <li key={label} className={step === index + 1 ? 'active' : step > index + 1 ? 'complete' : ''} aria-current={step === index + 1 ? 'step' : undefined}><span>{step > index + 1 ? '✓' : index + 1}</span>{label}</li>)}
    </ol>
    <fieldset disabled={tx.busy || saving || Boolean(pending)}>
      <fieldset data-wizard-step="1" className="wizard-panel" hidden={step !== 1} disabled={step !== 1}>
        <div className="form-section"><span className="section-number">01</span><div><h2 ref={element => { headings.current[0] = element; }} tabIndex={-1}>Thông tin sự kiện</h2><p>Cho người tham dự biết sự kiện này có gì đặc biệt.</p></div></div>
        <MetadataFields value={metadata} onChange={setMetadata} onUpload={uploadImage} uploading={uploading}/>
        <div className="wizard-actions"><span>Bước 1 / 4</span><button type="button" className="btn primary" onClick={ev => nextStep(ev.currentTarget.closest('fieldset'))}>Tiếp tục<ArrowUpRight size={18}/></button></div>
      </fieldset>
      <fieldset data-wizard-step="2" className="wizard-panel" hidden={step !== 2} disabled={step !== 2}>
        <div className="form-section"><span className="section-number">02</span><div><h2 ref={element => { headings.current[1] = element; }} tabIndex={-1}>Thời gian & địa điểm</h2><p>Thời gian nhập theo múi giờ của thiết bị; kiểm tra thứ tự trước khi ký.</p></div></div>
        <div className="form-row">{([['eventStart', 'Bắt đầu sự kiện'], ['eventEnd', 'Kết thúc sự kiện'], ['saleStart', 'Mở bán vé'], ['saleEnd', 'Đóng bán vé']] as const).map(([key, label]) => <label className="field" key={key}>{label}<input type="datetime-local" required value={times[key]} onChange={e => setTimes({ ...times, [key]: e.target.value })}/></label>)}</div>
        <div className="info-strip"><ShieldCheck size={20}/>Địa điểm và khu vực được lưu cùng metadata sự kiện. Giờ bán phải kết thúc trước giờ bắt đầu sự kiện.</div>
        <div className="wizard-actions"><button type="button" className="btn secondary" onClick={() => setStep(1)}>Quay lại</button><span>Bước 2 / 4</span><button type="button" className="btn primary" onClick={ev => nextStep(ev.currentTarget.closest('fieldset'))}>Tiếp tục<ArrowUpRight size={18}/></button></div>
      </fieldset>
      <fieldset data-wizard-step="3" className="wizard-panel" hidden={step !== 3} disabled={step !== 3}>
        <div className="form-section"><span className="section-number">03</span><div><h2 ref={element => { headings.current[2] = element; }} tabIndex={-1}>Giá vé & số lượng</h2><p>Các thông số này được ghi cố định vào Smart Contract.</p></div></div>
        <div className="form-row"><label className="field">Giá mỗi vé (ETH)<input type="text" inputMode="decimal" required pattern="[0-9]+(\.[0-9]{1,18})?" value={price} onChange={e => setPrice(e.target.value)}/><small>ETH giả lập trên Hardhat Local.</small></label><label className="field">Tổng số vé<input type="number" required min={1} max={1000000} step={1} value={supply} onChange={e => { const n = Number(e.target.value); setSupply(n); setMaxPerWallet(current => Math.min(current, n)); }}/></label>{(wallet.config?.deployment.version ?? 1) >= 3 && <label className="field">Giới hạn vé mỗi ví<input type="number" required min={1} max={supply} step={1} value={maxPerWallet} onChange={e => setMaxPerWallet(Number(e.target.value))}/><small>Mỗi ví mua tối đa số vé này cho sự kiện.</small></label>}</div>
        <div className="wizard-actions"><button type="button" className="btn secondary" onClick={() => setStep(2)}>Quay lại</button><span>Bước 3 / 4</span><button type="button" className="btn primary" onClick={ev => nextStep(ev.currentTarget.closest('fieldset'))}>Xem lại<ArrowUpRight size={18}/></button></div>
      </fieldset>
      <fieldset data-wizard-step="4" className="wizard-panel" hidden={step !== 4} disabled={step !== 4}>
        <div className="form-section"><span className="section-number">04</span><div><h2 ref={element => { headings.current[3] = element; }} tabIndex={-1}>Xem lại & xác nhận</h2><p>Kiểm tra metadata và cấu hình on-chain trước khi mở ví.</p></div></div>
        <div className="event-draft-summary">{metadata.image && <img src={metadata.image} alt={`Ảnh sự kiện ${metadata.name || 'đang tạo'}`}/>}<div><span className="eyebrow">BẢN XEM TRƯỚC</span><h3>{metadata.name || 'Chưa có tên sự kiện'}</h3><p>{metadata.location || 'Chưa có địa điểm'}</p><p>{times.eventStart ? new Date(times.eventStart).toLocaleString('vi-VN') : 'Chưa chọn thời gian'}</p></div><div className="draft-price"><strong>{price || '0'} ETH</strong><span>{supply} vé · tối đa {maxPerWallet} vé mỗi ví</span></div></div>
        <div className="info-strip"><ShieldCheck size={20}/>Giá vé, số lượng, giới hạn mua và lịch bán sẽ được ghi lên Hardhat Local. Bạn cần xác nhận giao dịch trong ví.</div>
        <div className="wizard-actions"><button type="button" className="btn secondary" onClick={() => setStep(3)}>Quay lại</button><span>Bước 4 / 4</span><button type="submit" className="btn primary" disabled={tx.busy || saving || uploading}>{tx.busy ? 'Đang tạo sự kiện…' : 'Xác nhận trong ví'}<ArrowUpRight size={18}/></button></div>
      </fieldset>
    </fieldset>
    <TxNotice state={tx.state}/>{error && <p className="form-error" role="alert">{error}</p>}{pending && <button type="button" className="btn secondary" disabled={saving} onClick={() => void publish(pending)}>{saving ? 'Đang đồng bộ…' : 'Thử đồng bộ metadata lại'}</button>}
  </form>;
}
export function CreateEventPage() {
  return <AuthGate organizer>
    <Link className="back-link" to="/admin"><ArrowLeft size={17}/>Quản lý sự kiện</Link>
    <PageTitle title="Tạo sự kiện" text="Thiết lập lịch bán và phát hành vé NFT cho sự kiện của bạn."/>
    <CreateForm/>
  </AuthGate>;
}
