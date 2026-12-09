import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, CalendarDays, MapPin, ScanLine, Search, ShieldCheck, SlidersHorizontal, Ticket } from 'lucide-react';
import { statusLabels, type EventView } from '@nfticket/shared';
import { useRemote } from '../hooks/useRemote';
import { useWallet } from '../context/Wallet';
import { Empty, ErrorState, EventCard, Loading, PageTitle, Pagination, eth } from '../components/UI';
const categories = ['Tất cả', 'Công nghệ', 'Âm nhạc', 'Học thuật', 'Cộng đồng'];
interface EventsResult { items: EventView[]; total: number; }
export function EventsPage({ home = false }: { home?: boolean }) {
  const wallet = useWallet();
  const { revision } = wallet;
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ search: '', category: 'Tất cả', status: '', page: 1 });
  const { category, status, page } = filters;
  useEffect(() => {
    const timer = setTimeout(() => setFilters(current => current.search === search.trim() ? current : { ...current, search: search.trim(), page: 1 }), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const query = new URLSearchParams({ page: String(page), limit: '9', ...(filters.search ? { search: filters.search } : {}), ...(category !== 'Tất cả' ? { category } : {}), ...(status ? { status } : {}) });
  const { data, loading, error, reload } = useRemote<EventsResult>(`/events?${query}`, revision);
  const featured = data?.items.find(event => event.status === 'open') ?? data?.items[0];
  const hasActiveFilters = Boolean(search || status || category !== 'Tất cả');
  function clearFilters() { setSearch(''); setFilters({ search: '', category: 'Tất cả', status: '', page: 1 }); }
  return <>{home ? <section className="home-hero" aria-labelledby="home-title">
      <div className="home-hero-copy"><h1 id="home-title">Khám phá sự kiện cùng NFTicket</h1><p>Tìm đêm nhạc, hội nghị, triển lãm và workshop. Mua vé và quản lý vé ngay trong ví của bạn.</p><div className="home-hero-actions"><a href="#event-search" className="btn primary">Tìm sự kiện<Search size={18} aria-hidden="true"/></a><Link to="/my-tickets" className="text-link">Vé của tôi<ArrowUpRight size={17}/></Link></div><div className="home-trust"><span><ShieldCheck size={17}/>Vé xác thực trên Blockchain</span><span><Ticket size={17}/>ETH giả lập trên Hardhat Local</span></div></div>
      <div className="home-feature-wrap"><img className="home-event-photo" src="/images/concert-hero.webp" alt="" width="1440" height="860" fetchPriority="high"/>{featured ? <Link to={`/events/${featured.eventId}`} className="home-featured" aria-label={`Sự kiện nổi bật: ${featured.name}`}>
        <img src={featured.image} alt=""/><span className={`badge ${featured.status}`}>{statusLabels[featured.status]}</span>
        <div className="home-feature-info"><span className="eyebrow">{featured.category} · SỰ KIỆN NỔI BẬT</span><h2>{featured.name}</h2><p><CalendarDays size={15}/>{new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(featured.eventStart * 1000))}</p><p><MapPin size={15}/>{featured.location}</p><strong>{eth(featured.price)} ETH <small>mỗi vé{wallet.config?.deployment.name === 'Hardhat Local' ? ' · ETH giả lập' : ''}</small></strong></div>
      </Link> : <div className="home-feature-empty" role="status"><Ticket size={30}/><strong>{loading ? 'Đang tìm sự kiện nổi bật…' : 'Khám phá những sự kiện mới'}</strong><span>{error ? 'Danh sách sẽ hiện khi API kết nối lại.' : 'Xem danh sách sự kiện và chọn trải nghiệm phù hợp.'}</span><Link to="/events" className="text-link">Đến trang khám phá<ArrowRight size={16}/></Link></div>}</div>
    </section> : <PageTitle eyebrow="KHÁM PHÁ / SỰ KIỆN" title="Tìm sự kiện phù hợp với bạn" text="Lọc theo tên, địa điểm, danh mục hoặc trạng thái bán vé."/>}
    {home ? <div className="section-heading"><div><h2>Khám phá sự kiện</h2></div><Link to="/events" className="text-link">Tất cả sự kiện<ArrowRight size={17}/></Link></div> : null}
    <section className={home ? "event-explorer home-explorer" : "event-explorer"} aria-label="Danh sách sự kiện"><div className="search-row"><label className="search-box"><Search size={19} aria-hidden="true"/><input id="event-search" type="search" aria-label="Tìm kiếm sự kiện" placeholder="Tìm tên sự kiện, địa điểm…" value={search} maxLength={120} onChange={e => setSearch(e.target.value)}/></label><label className="status-filter"><SlidersHorizontal size={17} aria-hidden="true"/><span className="sr-only">Trạng thái sự kiện</span><select aria-label="Trạng thái sự kiện" value={status} onChange={e => setFilters(current => ({ ...current, status: e.target.value, page: 1 }))}><option value="">Mọi trạng thái</option><option value="open">Đang mở bán</option><option value="upcoming">Sắp mở bán</option><option value="soldout">Hết vé</option><option value="paused">Tạm dừng</option><option value="closed">Đã đóng bán</option><option value="cancelled">Đã hủy</option></select></label></div><div className="category-row">{categories.map(c => <button key={c} className={`category ${category === c ? 'selected' : ''}`} aria-pressed={category === c} onClick={() => setFilters(current => ({ ...current, category: c, page: 1 }))}>{c === 'Tất cả' && <Ticket size={15} aria-hidden="true"/>} {c}</button>)}{data && <span className="result-count" role="status">{data.total} sự kiện</span>}</div>{hasActiveFilters && <div className="active-filters"><span>Đang lọc:{search && <b> “{search}”</b>}{category !== 'Tất cả' && <b> {category}</b>}{status && <b> {statusLabels[status as keyof typeof statusLabels]}</b>}</span><button type="button" className="text-link" onClick={clearFilters}>Xóa bộ lọc</button></div>}{loading ? <Loading/> : error ? <ErrorState message={error} retry={reload}/> : data?.items.length ? <><div className="event-grid">{data.items.map(e => <EventCard key={e.eventId} event={e}/>)}</div><Pagination page={page} total={data.total} limit={9} onChange={page => setFilters(current => ({ ...current, page }))}/></> : <Empty title={hasActiveFilters ? 'Không có sự kiện phù hợp' : 'Chưa có sự kiện mở bán'} text={hasActiveFilters ? 'Xóa một hoặc nhiều bộ lọc để xem thêm sự kiện.' : 'Sự kiện mới sẽ xuất hiện tại đây khi được công bố.'}>{hasActiveFilters && <button type="button" className="btn secondary" onClick={clearFilters}>Xóa bộ lọc</button>}</Empty>}</section>
    {home && <section className="benefits"><div className="benefit-heading"><span className="eyebrow">TẤM VÉ CỦA TƯƠNG LAI</span><h2>Trải nghiệm trọn vẹn.<br/>An tâm từ tấm vé đầu tiên.</h2><p>Công nghệ hoạt động phía sau, để bạn tận hưởng khoảnh khắc phía trước.</p></div><div className="benefit"><span><Ticket/></span><h3>Vé nằm trong ví của bạn</h3><p>Mỗi tấm vé là một NFT độc nhất. Kiểm tra quyền sở hữu trực tiếp trên Blockchain.</p></div><div className="benefit"><span><ScanLine/></span><h3>Check-in bằng chữ ký ví</h3><p>QR có thời hạn, được chủ vé ký. Mỗi vé chỉ có thể check-in thành công một lần.</p></div></section>}
  </>;
}
