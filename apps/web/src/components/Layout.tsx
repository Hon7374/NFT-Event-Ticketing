import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Suspense, useEffect } from 'react';
import { Ticket, Wallet, ArrowUpRight, LogOut, ShieldCheck, Circle, AlertTriangle } from 'lucide-react';
import { useRemote } from '../hooks/useRemote';
import { useWallet } from '../context/Wallet';
import { AuthenticateWalletButton, short, Loading } from './UI';
export function Layout() {
  const wallet = useWallet();
  const court = useRemote<{ isOwner: boolean }>(
    wallet.config?.deployment.version === 4 && wallet.session ? '/governance/access' : null, wallet.revision);
  const { pathname } = useLocation();
  useEffect(() => {
    const title = pathname === '/' ? 'Trang chủ' : pathname === '/events' ? 'Khám phá sự kiện' : pathname.startsWith('/events/') ? 'Chi tiết sự kiện' : pathname === '/my-tickets' ? 'Vé của tôi' : pathname === '/admin/events/create' ? 'Tạo sự kiện' : pathname === '/admin' ? 'Quản trị sự kiện' : pathname === '/checkin' ? 'Check-in' : pathname === '/governance' ? 'Hồ sơ phân xử' : 'Không tìm thấy trang';
    document.title = `${title} | NFTicket`;
  }, [pathname]);
  const wrongNetwork = wallet.address && wallet.config && wallet.chainId !== wallet.config.deployment.chainId;
  const canCheckIn = !wallet.checkinEvents.error && Boolean(wallet.checkinEvents.data?.total);
  const publicPage = pathname === '/' || pathname === '/events' || pathname.startsWith('/events/');
  const showAuthentication = publicPage && wallet.config && !wrongNetwork && !wallet.session;
  return <>
    <a className="skip-link" href="#main-content">Đến nội dung chính</a>
    <header className="site-header">
      <div className="header-inner">
        <Link to="/" className="logo" aria-label="NFTicket trang chủ"><span className="logo-mark"><Ticket size={25}/></span>NFTicket<span className="logo-dot">.</span></Link>
        <nav className="main-nav" aria-label="Điều hướng chính">
          <NavLink to="/events">Khám phá</NavLink>
          {wallet.address && <NavLink to="/my-tickets">Vé của tôi</NavLink>}
          {(wallet.session?.admin || wallet.canManageEvents) && <NavLink to="/admin">{wallet.session?.admin ? 'Quản trị' : 'Tổ chức'}</NavLink>}
          {court.data?.isOwner && <NavLink to="/governance">Phân xử</NavLink>}
          {canCheckIn && <NavLink to="/checkin">Check-in</NavLink>}
        </nav>
        <div className="wallet-nav">{wallet.address ? <>
          {showAuthentication ? <AuthenticateWalletButton compact key={wallet.address}/> : <span className="wallet-chip" title={wallet.address}><Circle size={8} fill="currentColor"/>{short(wallet.address)}</span>}
          <button className="icon-button" title="Ngắt kết nối" aria-label="Ngắt kết nối" onClick={() => void wallet.disconnect()}><LogOut size={18}/></button>
        </> : <button className="btn primary wallet-button" onClick={() => void wallet.connect()} disabled={wallet.busy}><Wallet size={17}/>{wallet.busy ? 'Đang kết nối…' : 'Kết nối ví'}</button>}</div>
      </div>
    </header>
    {wrongNetwork && <div className="network-warning"><AlertTriangle size={17} aria-hidden="true"/>Ví đang kết nối sai mạng.<button type="button" onClick={() => void wallet.switchNetwork()}>Chuyển sang {wallet.config!.deployment.name}<ArrowUpRight size={14} aria-hidden="true"/></button></div>}
    <main id="main-content" tabIndex={-1} className="container"><Suspense fallback={<Loading/>}><Outlet/></Suspense></main>
    <footer className="site-footer"><div className="container footer-inner"><div><Link to="/" className="logo"><span className="logo-mark small"><Ticket size={19}/></span>NFTicket.</Link><p>Mỗi tấm vé, một trải nghiệm thuộc về bạn.</p></div><div className="footer-note"><span><ShieldCheck size={16}/>Quyền sở hữu xác thực trên Blockchain</span><small>Đồ án Lập trình Blockchain • Đại học Điện lực</small><small>{wallet.config ? `${wallet.config.deployment.name} · Chain ${wallet.config.deployment.chainId} · ${short(wallet.config.deployment.address)}` : 'Blockchain Event Ticketing'}</small></div></div></footer>
  </>;
}
