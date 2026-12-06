import { BrowserRouter, Route, Routes, Link } from 'react-router-dom';
import { lazy } from 'react';
import { Toaster } from 'react-hot-toast';
import { WalletProvider } from './context/Wallet';
import { Layout } from './components/Layout';
import { Empty } from './components/UI';
const EventsPage = lazy(() => import('./pages/Events').then(m => ({ default: m.EventsPage })));
const EventDetailPage = lazy(() => import('./pages/EventDetail').then(m => ({ default: m.EventDetailPage })));
const MyTicketsPage = lazy(() => import('./pages/MyTickets').then(m => ({ default: m.MyTicketsPage })));
const AdminPage = lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminPage })));
const CreateEventPage = lazy(() => import('./pages/CreateEvent').then(m => ({ default: m.CreateEventPage })));
const CourtPage = lazy(() => import('./pages/Court').then(m => ({ default: m.CourtPage })));
const CheckinPage = lazy(() => import('./pages/Checkin').then(m => ({ default: m.CheckinPage })));
export function App() { return <BrowserRouter><WalletProvider><Routes><Route element={<Layout/>}><Route path="/" element={<EventsPage home/>}/><Route path="/events" element={<EventsPage/>}/><Route path="/events/:id" element={<EventDetailPage/>}/><Route path="/my-tickets" element={<MyTicketsPage/>}/><Route path="/admin" element={<AdminPage/>}/><Route path="/admin/organizers" element={<AdminPage/>}/><Route path="/admin/events" element={<AdminPage/>}/><Route path="/admin/transactions" element={<AdminPage/>}/><Route path="/admin/events/create" element={<CreateEventPage/>}/><Route path="/governance" element={<CourtPage/>}/><Route path="/checkin" element={<CheckinPage/>}/><Route path="*" element={<Empty title="Trang không tồn tại" text="Quay lại khám phá những trải nghiệm đang chờ bạn."><Link className="btn primary" to="/">Về trang chủ</Link></Empty>}/></Route></Routes><Toaster position="bottom-right" toastOptions={{ duration: 4500, style: { fontFamily: 'inherit', fontSize: '14px' } }}/></WalletProvider></BrowserRouter>; }
