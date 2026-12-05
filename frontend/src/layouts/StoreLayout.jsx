import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ChefHat, ShoppingBag, Search, Home, ReceiptText, User, Moon, Sun, LogOut, Wallet, Heart, LayoutDashboard, ChevronDown, Gift } from 'lucide-react';
import NotificationBell from '../components/NotificationBell';
import AreaPicker, { AreaChip } from '../components/AreaPicker';
import SearchBox from '../components/SearchBox';
import { useAuth, useCart, useTheme, homeForRole } from '../context/AppProviders';
import { money, num } from '../lib/format';

export function Brand({ to = '/' }) {
  return <Link to={to} className="brand" aria-label="لَمّة — الرئيسية">
    <span className="brand-mark" aria-hidden="true">لَ</span>
    <span className="brand-word">لَمّة</span>
  </Link>;
}

export function ThemeButton() {
  const { theme, toggle } = useTheme();
  return <button className="icon-btn" onClick={toggle} aria-label={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الليلي'}>{theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}</button>;
}

function AccountMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const first = user.fullName?.split(' ')[0] || 'حسابي';
  const isCustomer = user.role === 'Customer';
  return <div className="menu" ref={ref}>
    <button className="account-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}><span className="avatar">{first[0]}</span><span className="hide-sm">{first}</span><ChevronDown size={16} /></button>
    {open && <div className="menu-panel" onClick={() => setOpen(false)}>
      {!isCustomer && <Link to={homeForRole(user.role)}><LayoutDashboard size={17} /> لوحة التحكم</Link>}
      <Link to="/orders"><ReceiptText size={17} /> طلباتي</Link>
      <Link to="/account"><User size={17} /> حسابي وعناويني</Link>
      <Link to="/account?tab=favorites"><Heart size={17} /> المفضلة</Link>
      <Link to="/wallet"><Wallet size={17} /> المحفظة</Link>
      <Link to="/rewards"><Gift size={17} /> نقاطي ودعواتي</Link>
      <hr />
      <button onClick={() => { logout(); navigate('/'); }}><LogOut size={17} /> تسجيل خروج</button>
    </div>}
  </div>;
}

function Header() {
  const { user } = useAuth();
  const { count } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const showSearch = location.pathname !== '/';
  return <header className="site-header">
    <div className="container header-row">
      <Brand />
      {showSearch && <AreaChip />}
      {showSearch && <SearchBox />}
      <div className="header-actions">
        <Link to="/home-kitchens" className="header-homefood hide-sm"><ChefHat size={17} aria-hidden="true" /> أكل بيتي</Link>
        <ThemeButton />
        {user && <NotificationBell />}
        {user ? <AccountMenu /> : <Link to="/login" className="btn btn-ghost btn-sm">دخول</Link>}
        <Link to="/cart" className="cart-btn hide-sm" aria-label={`السلة، ${count} أصناف`}><ShoppingBag size={19} /><span>السلة</span>{count > 0 && <b>{num(count)}</b>}</Link>
      </div>
    </div>
  </header>;
}

function BottomNav() {
  const { count } = useCart();
  const { user } = useAuth();
  return <nav className="bottom-nav" aria-label="التنقل الرئيسي">
    <NavLink to="/" end><Home size={21} /><span>الرئيسية</span></NavLink>
    <NavLink to="/search"><Search size={21} /><span>بحث</span></NavLink>
    <NavLink to="/cart" className="bn-cart"><ShoppingBag size={21} />{count > 0 && <b>{num(count)}</b>}<span>السلة</span></NavLink>
    <NavLink to="/orders"><ReceiptText size={21} /><span>طلباتي</span></NavLink>
    <NavLink to={user ? '/account' : '/login'}><User size={21} /><span>{user ? 'حسابي' : 'دخول'}</span></NavLink>
  </nav>;
}

/** Floating "view basket" bar on mobile restaurant pages. */
function CartBar() {
  const cart = useCart();
  const { pathname } = useLocation();
  if (!cart.count || !pathname.startsWith('/r/')) return null;
  return <Link to="/cart" className="cart-bar"><span className="cart-bar-count">{num(cart.count)}</span><span>شوف السلة</span><b>{money(cart.subtotal)}</b></Link>;
}

function Footer() {
  return <footer className="site-footer">
    <div className="container footer-grid">
      <div><Brand /><p>اطلب من مطاعم وصيدليات ومحلات المنوفية، وتابع طلبك لحد باب البيت.</p></div>
      <div><h4>لَمّة</h4><Link to="/search">كل المحلات</Link><Link to="/home-kitchens">أكل بيتي</Link><Link to="/orders">طلباتي</Link><Link to="/wallet">محفظة لَمّة</Link></div>
      <div><h4>الشركاء</h4><Link to="/partners">سجّل محلك</Link><a href="mailto:riders@lamma.app">اشتغل مندوب</a></div>
      <div><h4>المساعدة</h4><Link to="/help">الأسئلة الشائعة</Link><a href="mailto:support@lamma.app">support@lamma.app</a><span>كل يوم من 10 الصبح لـ 2 بالليل</span></div>
    </div>
    <div className="container footer-bottom"><span>© {new Date().getFullYear()} لَمّة</span><nav><Link to="/terms">الشروط والأحكام</Link><Link to="/privacy">سياسة الخصوصية</Link></nav></div>
  </footer>;
}

export default function StoreLayout() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return <div className="store">
    <a href="#main" className="skip-link">تخطّى للمحتوى</a>
    <Header />
    <main id="main" className="store-main"><Outlet /></main>
    <Footer />
    <CartBar />
    <AreaPicker />
    <BottomNav />
  </div>;
}
