import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useWallet } from '../context/Wallet';
import { useRemote } from '../hooks/useRemote';
import { AuthenticateWalletButton, dateTime, Empty, ErrorState, Loading, PageTitle, Pagination } from '../components/UI';

const labels = {
  filing: 'Đang nhận khiếu nại',
  pending: 'Chờ phân xử',
  timeout: 'Đã quá hạn',
  resolved: 'Đã xử lý',
};
type CaseStatus = keyof typeof labels;
type CaseRow = {
  eventId: string; name: string; status: CaseStatus; disputeCount: number;
  filingEndsAt: number; resolutionEndsAt: number;
};

export function CourtPage() {
  const wallet = useWallet();
  const formId = useId();
  const [query, setQuery] = useState({ search: '', status: '' });
  const [page, setPage] = useState(1);
  const limit = 10;
  const authenticated = wallet.session && wallet.config?.deployment.version === 4;
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  const cases = useRemote<{ items: CaseRow[]; total: number }>(
    authenticated ? '/governance/cases?' + params : null, wallet.revision);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setQuery({ search: String(fields.get('search') ?? '').trim(), status: String(fields.get('status') ?? '') });
    setPage(1);
  }

  if (!wallet.config) return <Loading/>;
  if (wallet.config.deployment.version !== 4) {
    return <Empty title="Phân xử yêu cầu NFTicket V4" text="Chọn deployment thử nghiệm V4."/>;
  }
  if (!authenticated) return <Empty title="Xác thực quyền trọng tài" text="Kết nối và xác thực ví chủ sở hữu Safe.">
    <AuthenticateWalletButton/>
  </Empty>;

  return <>
    <PageTitle title="Hồ sơ phân xử"/>
    <section className="panel" aria-label="Danh sách hồ sơ phân xử">
      <form className="staff-form" role="search" aria-label="Tìm hồ sơ" onSubmit={filter}>
        <label className="field" htmlFor={formId + '-search'}>Tên hoặc nội dung sự kiện
          <input id={formId + '-search'} type="search" name="search" maxLength={120}/>
        </label>
        <label className="field" htmlFor={formId + '-status'}>Trạng thái hồ sơ
          <select id={formId + '-status'} name="status">
            <option value="">Tất cả trạng thái</option>
            {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button className="btn secondary" type="submit">Lọc hồ sơ</button>
      </form>
      <p role="status" className="muted">{cases.data ? `${cases.data.total} sự kiện có hồ sơ` : ''}</p>
      {cases.error ? <ErrorState message={cases.error} retry={cases.reload}/> : cases.loading ? <Loading/> :
        cases.data?.items.length ? <>
          <ul className="admin-events">
            {cases.data.items.map(item => <li className="admin-event" key={item.eventId}>
              <div><h3>{item.name}</h3>
                <p>{labels[item.status]} · {item.disputeCount} khiếu nại</p>
                <small>{item.status === 'filing'
                  ? 'Hạn khiếu nại ' + dateTime(item.filingEndsAt)
                  : 'Hạn phân xử ' + dateTime(item.resolutionEndsAt)}</small>
              </div>
              <Link className="btn secondary" to={`/events/${item.eventId}`}>Xem hồ sơ</Link>
            </li>)}
          </ul>
          <Pagination page={page} total={cases.data.total} limit={limit} onChange={setPage}/>
        </> : <Empty title="Chưa có hồ sơ phù hợp" text="Thử đổi nội dung tìm kiếm hoặc trạng thái."/>}
    </section>
  </>;
}
