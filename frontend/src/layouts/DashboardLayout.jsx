import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, LogOut, Store } from 'lucide-react';
import NotificationBell from '../components/NotificationBell';
import { useAuth } from '../context/AppProviders';
import { Brand, ThemeButton } from './StoreLayout';

/**
 * Shared shell for restaurant, courier and admin portals.
 * nav: [{ to, label, icon, end?, badge? }]
 */
export default function DashboardLayout({ title, nav, headerExtra }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => { setOpen(false); }, [pathname]);
  return <div className="dash">
    <a href="#dash-main" className="skip-link">تخطّى للمحتوى</a>
    <aside className={`dash-side ${open ? 'open' : ''}`}>
      <div className="dash-side-head"><Brand to={nav[0]?.to || '/'} /><span className="dash-role">{title}</span>
        <button className="icon-btn dash-close" aria-label="إغلاق القائمة" onClick={() => setOpen(false)}><X size={20} /></button></div>
      <nav className="dash-nav" aria-label={title}>
        {nav.map((n) => <NavLink key={n.to} to={n.to} end={n.end}><n.icon size={19} /><span>{n.label}</span>{n.badge ? <b className="nav-badge">{n.badge}</b> : null}</NavLink>)}
      </nav>
      <div className="dash-side-foot">
        <Link to="/" className="dash-store-link"><Store size={18} /> افتح المتجر</Link>
        <div className="dash-user"><span className="avatar">{user?.fullName?.[0]}</span><div><b>{user?.fullName}</b><small dir="ltr">{user?.email}</small></div>
          <button className="icon-btn" aria-label="تسجيل خروج" onClick={() => { logout(); navigate('/login'); }}><LogOut size={18} /></button></div>
      </div>
    </aside>
    {open && <div className="dash-scrim" onClick={() => setOpen(false)} />}
    <div className="dash-body">
      <header className="dash-top">
        <button className="icon-btn dash-burger" aria-label="فتح القائمة" onClick={() => setOpen(true)}><Menu size={22} /></button>
        <div className="dash-top-extra">{headerExtra}</div>
        <ThemeButton /><NotificationBell />
      </header>
      <main id="dash-main" className="dash-main"><Outlet /></main>
    </div>
  </div>;
}

export function PageHeader({ title, sub, actions }) {
  return <div className="page-head"><div><h1>{title}</h1>{sub && <p className="muted">{sub}</p>}</div>{actions && <div className="page-actions">{actions}</div>}</div>;
}
