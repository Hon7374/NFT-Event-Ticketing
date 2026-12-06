import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Suspense, useEffect } from 'react';
import {
  ArrowUpRight, CalendarDays, Circle, Compass, LayoutDashboard,
  LogOut, ScanLine, ShieldCheck, Ticket, Wallet,
} from 'lucide-react';
import { useRemote } from '../hooks/useRemote';
import { useWallet } from '../context/Wallet';
import { AuthenticateWalletButton, short, Loading } from './UI';

const pageTitles: Record<string, string> = {
  '/': 'Trang chủ', '/events': 'Khám phá sự kiện', '/my-tickets': 'Vé của tôi',
  '/admin': 'Tổng quan', '/admin/organizers': 'Quản lý Organizer', '/admin/events': 'Quản lý sự kiện', '/admin/transactions': 'Giao dịch hệ thống', '/admin/events/create': 'Tạo sự kiện', '/checkin': 'Check-in sự kiện', '/governance': 'Hồ sơ phân xử',
};

function Brand() {
  return <Link to="/" className="logo" aria-label="NFTicket — Trang chủ">
    <span className="logo-mark"><Ticket size={21} aria-hidden="true"/></span>
    <span>NFTicket<span className="logo-dot">.</span></span>
  </Link>;
}

export function Layout() {
  const wallet = useWallet();
  const court = useRemote<{ isOwner: boolean }>(
    wallet.config?.deployment.version === 4 && wallet.session ? '/governance/access' : null, wallet.revision);
  const { pathname } = useLocation();
  const workspace = pathname.startsWith('/admin') || pathname === '/checkin' || pathname === '/governance';

  useEffect(() => {
    const title = pathname.startsWith('/events/') ? 'Chi tiết sự kiện' : pageTitles[pathname] ?? 'Không tìm thấy trang';
    document.title = `${title} | NFTicket`;
  }, [pathname]);

  const wrongNetwork = Boolean(wallet.address && wallet.config && wallet.chainId !== wallet.config.deployment.chainId);
  const publicPage = pathname === '/' || pathname === '/events' || pathname.startsWith('/events/');
  const showAuthentication = publicPage && wallet.config && !wrongNetwork && !wallet.session;
  const canCheckIn = !wallet.checkinEvents.error && Boolean(wallet.checkinEvents.data?.total);
  const managementLabel = pathname === '/governance' ? 'Không gian phân xử' : pathname === '/checkin' ? 'Cổng check-in' : wallet.session?.admin ? 'Quản trị hệ thống' : wallet.session?.organizer ? 'Không gian tổ chức' : 'Không gian quản lý';

  const walletControl = wallet.address ? <div className="wallet-control">
    {showAuthentication ? <AuthenticateWalletButton compact key={wallet.address}/> : <span className={`wallet-chip${wrongNetwork ? ' is-warning' : ''}`} title={wallet.address}>
      <Circle size={8} fill="currentColor" aria-hidden="true"/>{short(wallet.address)}
    </span>}
    <button className="icon-button" type="button" aria-label="Ngắt kết nối ví" title="Ngắt kết nối ví" onClick={() => void wallet.disconnect()}><LogOut size={17}/></button>
  </div> : <button className="btn primary wallet-button" type="button" onClick={() => void wallet.connect()} disabled={wallet.busy}>
    <Wallet size={17} aria-hidden="true"/>{wallet.busy ? 'Đang kết nối…' : 'Kết nối ví'}
  </button>;

  return <div className={workspace ? 'app-shell workspace-shell' : 'app-shell public-shell'}>
    <a className="skip-link" href="#main-content">Đến nội dung chính</a>
    {workspace ? <>
      <header className="workspace-topbar">
        <div className="workspace-brand"><Brand/><span className="topbar-divider" aria-hidden="true"/><span className="workspace-label">{managementLabel}</span></div>
        <div className="workspace-top-actions">
          {wrongNetwork && <button className="network-switch" type="button" onClick={() => void wallet.switchNetwork()}>Chuyển sang {wallet.config!.deployment.name}<ArrowUpRight size={14}/></button>}
          {wallet.config && <span className="network-status"><Circle size={8} fill="currentColor" aria-hidden="true"/>{wallet.config.deployment.name}{wallet.config.deployment.name === 'Hardhat Local' ? ' · ETH giả lập' : ''}</span>}
          {walletControl}
        </div>
      </header>
      <div className="workspace-frame">
        <aside className="workspace-sidebar" aria-label="Điều hướng không gian quản lý">
          <div className="sidebar-heading">KHÔNG GIAN LÀM VIỆC</div>
          <nav className="workspace-nav" aria-label="Quản lý">
            {(wallet.session?.admin || wallet.canManageEvents) && <NavLink end to="/admin" className={({ isActive }) => `workspace-link${isActive ? ' active' : ''}`}>
              <LayoutDashboard size={18} aria-hidden="true"/><span>{wallet.session?.admin ? 'Tổng quan quản trị' : 'Tổng quan tổ chức'}</span>
            </NavLink>}
            {wallet.session?.admin && <NavLink to="/admin/organizers" className={({ isActive }) => `workspace-link${isActive ? ' active' : ''}`}><ShieldCheck size={18} aria-hidden="true"/><span>Nhà tổ chức</span></NavLink>}
            {(wallet.session?.admin || wallet.canManageEvents) && <NavLink to="/admin/events" className={({ isActive }) => `workspace-link${isActive ? ' active' : ''}`}><CalendarDays size={18} aria-hidden="true"/><span>Sự kiện</span></NavLink>}
            {wallet.session?.admin && <NavLink to="/admin/transactions" className={({ isActive }) => `workspace-link${isActive ? ' active' : ''}`}><Wallet size={18} aria-hidden="true"/><span>Giao dịch</span></NavLink>}
            {wallet.session?.organizer && <NavLink to="/admin/events/create" className={({ isActive }) => `workspace-link${isActive ? ' active' : ''}`}>
              <CalendarDays size={18} aria-hidden="true"/><span>Tạo sự kiện</span>
            </NavLink>}
            {court.data?.isOwner && <NavLink to="/governance" className={({ isActive }) => isActive ? 'workspace-link active' : 'workspace-link'}>
              <ShieldCheck size={18} aria-hidden="true"/><span>Hồ sơ phân xử</span>
            </NavLink>}
            {canCheckIn && <NavLink to="/checkin" className={({ isActive }) => `workspace-link${isActive ? ' active' : ''}`}>
              <ScanLine size={18} aria-hidden="true"/><span>Check-in</span>
            </NavLink>}
          </nav>
          <div className="sidebar-divider"/>
          <Link className="workspace-link public-link" to="/events"><Compass size={18} aria-hidden="true"/><span>Khám phá sự kiện</span></Link>
          <Link className="workspace-link public-link" to="/my-tickets"><Ticket size={18} aria-hidden="true"/><span>Vé của tôi</span></Link>
          <div className="sidebar-note"><ShieldCheck size={17} aria-hidden="true"/><span>Quyền truy cập được xác minh từ ví và hệ thống.</span></div>
        </aside>
        <main id="main-content" tabIndex={-1} className="workspace-main">
          <Suspense fallback={<Loading/>}><Outlet/></Suspense>
        </main>
      </div>
    </> : <>
      <header className="site-header">
        <div className="header-inner">
          <Brand/>
          <nav className="main-nav" aria-label="Điều hướng chính">
            <NavLink end to="/">Trang chủ</NavLink>
            <NavLink to="/events"><Compass size={16} aria-hidden="true"/>Khám phá</NavLink>
            <NavLink to="/my-tickets"><Ticket size={16} aria-hidden="true"/>Vé của tôi</NavLink>
            {(wallet.session?.admin || wallet.canManageEvents) && <Link className="nav-workspace" to="/admin"><LayoutDashboard size={16} aria-hidden="true"/>{wallet.session?.admin ? 'Quản trị' : 'Tổ chức'}</Link>}
            {court.data?.isOwner && <Link className="nav-workspace" to="/governance"><ShieldCheck size={16} aria-hidden="true"/>Phân xử</Link>}
            {canCheckIn && <Link to="/checkin"><ScanLine size={16} aria-hidden="true"/>Check-in</Link>}
          </nav>
          <div className="wallet-nav">
            {wrongNetwork && <button className="network-switch" type="button" onClick={() => void wallet.switchNetwork()}>Đổi mạng</button>}
            {walletControl}
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="container public-main">
        <Suspense fallback={<Loading/>}><Outlet/></Suspense>
      </main>
      <footer className="site-footer">
        <div className="container footer-inner">
          <div><Brand/><p>Mỗi tấm vé, một trải nghiệm thuộc về bạn.</p></div>
          <div className="footer-note"><span><ShieldCheck size={16} aria-hidden="true"/>Quyền sở hữu vé được xác thực</span>
            <small>Blockchain Event Ticketing</small>
            <small>{wallet.config ? `${wallet.config.deployment.name} · Chain ${wallet.config.deployment.chainId} · ${short(wallet.config.deployment.address)}` : 'NFTicket · Vé sự kiện kỹ thuật số'}</small>
          </div>
        </div>
      </footer>
    </>}
  </div>;
}
