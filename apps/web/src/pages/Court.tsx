import { useId, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EventGovernance } from '../components/EventGovernance';
import type { EventView } from '@nfticket/shared';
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
  const [route] = useSearchParams();
  const selected = route.get('case');
  const caseId = selected && /^[1-9][0-9]{0,14}$/.test(selected) ? selected : null;
  const limit = 10;
  const authenticated = wallet.session && wallet.config?.deployment.version === 4;
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  const cases = useRemote<{ items: CaseRow[]; total: number }>(
    authenticated && !caseId ? '/governance/cases?' + params : null, wallet.revision);
  const eventDetails = useRemote<EventView>(authenticated && caseId ? `/events/${caseId}` : null, wallet.revision);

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
  if (caseId) return <>
    <Link className="back-link" to="/governance">Tất cả hồ sơ</Link>
    <PageTitle title={eventDetails.data?.name ?? `Hồ sơ sự kiện #${caseId}`} />
    <EventGovernance key={caseId} eventId={caseId} caseWorkspace eventDetails={eventDetails.data ?? undefined}/>
  </>;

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
          <div className="table-scroll management-table case-table" role="region" aria-label="Bảng hồ sơ" tabIndex={0}>
            <table><thead><tr><th scope="col">Sự kiện</th><th scope="col">Trạng thái</th>
              <th scope="col">Khiếu nại</th><th scope="col">Thời hạn</th><th scope="col">Hồ sơ</th></tr></thead>
              <tbody>{cases.data.items.map(item => <tr key={item.eventId}>
                <th scope="row">{item.name}</th>
                <td><span className={`badge ${item.status === 'timeout' ? 'closed' : item.status === 'resolved' ? 'open' : 'neutral'}`}>{labels[item.status]}</span></td>
                <td>{item.disputeCount}</td>
                <td>{item.status === 'resolved' ? '—' : dateTime(item.status === 'filing' ? item.filingEndsAt : item.resolutionEndsAt)}</td>
                <td><Link className="btn secondary" to={`/governance?case=${item.eventId}`}>Xem hồ sơ</Link></td>
              </tr>)}</tbody>
            </table>
          </div>
          <Pagination page={page} total={cases.data.total} limit={limit} onChange={setPage}/>
        </> : <Empty title="Chưa có hồ sơ phù hợp" text="Thử đổi nội dung tìm kiếm hoặc trạng thái."/>}
    </section>
  </>;
}
