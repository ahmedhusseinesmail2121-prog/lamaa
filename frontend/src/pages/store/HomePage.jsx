import { MAIN_TYPES, STORE_TYPES, typeInfo } from '../../lib/storeTypes';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Copy, Bike, ChevronLeft, Clock3, ShieldCheck, MapPin, Utensils, ChefHat } from 'lucide-react';
import { catalogApi, ordersApi } from '../../services/api';
import { useArea, useAuth, useToast } from '../../context/AppProviders';
import { AreaChip } from '../../components/AreaPicker';
import RestaurantCard, { RestaurantCardSkeleton } from '../../components/RestaurantCard';
import { EmptyState, ErrorState, StatusBadge, Toggle } from '../../components/ui';
import { money, num, offerText } from '../../lib/format';
import { PHOTOS, cuisinePhoto, photo } from '../../lib/photos';
import { Img } from '../../components/ui';
import BannerCarousel from '../../components/BannerCarousel';

const SORTS = [
  { value: '', label: 'المقترح ليك' },
  { value: 'rating', label: 'الأعلى تقييمًا' },
  { value: 'fastest', label: 'الأسرع توصيلًا' },
  { value: 'deliveryFee', label: 'أقل توصيل' },
  { value: 'newest', label: 'الأحدث' },
];

function ActiveOrderBanner() {
  const { user } = useAuth();
  const [order, setOrder] = useState(null);
  useEffect(() => { if (user?.role === 'Customer') ordersApi.mine('active').then((rows) => setOrder(rows[0] || null)).catch(() => {}); }, [user?.id]);
  if (!order) return null;
  return <Link to={`/orders/${order.id}`} className="active-order container">
    <span className="active-order-icon" aria-hidden="true"><Bike size={22} /></span>
    <span className="active-order-text"><b>طلبك من {order.restaurant.name}</b><StatusBadge status={order.status} /></span>
    <span className="active-order-cta">تابع الطلب <ChevronLeft size={16} /></span>
  </Link>;
}

function Offers({ offers }) {
  const toast = useToast();
  if (!offers.length) return null;
  const copy = (code) => { navigator.clipboard?.writeText(code); toast.success(`اتنسخ الكود ${code}. استخدمه في السلة.`); };
  return <section className="container section">
    <div className="section-head"><h2>عروض شغالة دلوقتي</h2></div>
    <div className="offers-row">
      {offers.map((o) => <article key={o.code} className="ticket">
        <div className="ticket-main">
          <b>{offerText(o)}</b>
          <small>{o.restaurantName ? `في ${o.restaurantName}` : 'على كل المحلات'}{o.minOrderAmount > 0 ? `، لطلب ${money(o.minOrderAmount)} أو أكتر` : ''}{o.firstOrderOnly ? '، لأول طلب' : ''}</small>
        </div>
        <button className="ticket-code" onClick={() => copy(o.code)} aria-label={`انسخ الكود ${o.code}`}><span dir="ltr">{o.code}</span><Copy size={14} /></button>
      </article>)}
    </div>
  </section>;
}

export default function HomePage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [cuisines, setCuisines] = useState([]);
  const [offers, setOffers] = useState([]);
  const [filters, setFilters] = useState({ cuisine: '', sort: '', freeDelivery: false, openOnly: false });
  const [state, setState] = useState({ loading: true, rows: [], error: '' });
  const [type, setType] = useState(''); // '' = restaurants, pharmacies and supermarkets together
  const [typeCounts, setTypeCounts] = useState([]);
  const { area } = useArea();

  useEffect(() => {
    catalogApi.offers().then(setOffers).catch(() => {});
    catalogApi.storeTypes().then(setTypeCounts).catch(() => {});
  }, []);
  const storeType = type || MAIN_TYPES.join(',');
  useEffect(() => { catalogApi.cuisines(storeType).then(setCuisines).catch(() => {}); }, [storeType]);
  const load = () => {
    setState((s) => ({ ...s, loading: true, error: '' }));
    const params = { areaId: area?.id, storeType, sort: filters.sort || undefined, cuisine: filters.cuisine || undefined, freeDelivery: filters.freeDelivery || undefined, openOnly: filters.openOnly || undefined };
    catalogApi.restaurants(params).then((rows) => setState({ loading: false, rows, error: '' }))
      .catch(() => setState({ loading: false, rows: [], error: 'اتأكد إن الـ API شغال وجرّب تاني.' }));
  };
  useEffect(load, [filters, area?.id, storeType]);

  const featured = useMemo(() => state.rows.filter((r) => r.isFeatured && r.isOpen), [state.rows]);
  const showFeatured = !filters.cuisine && !filters.sort && !filters.freeDelivery && !filters.openOnly && featured.length > 0;
  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));
  const countOf = (t) => typeCounts.find((x) => x.type === t)?.count || 0;
  const changeType = (t) => {
    setType(t); setFilters((f) => ({ ...f, cuisine: '' }));
    if (t) document.getElementById('restaurants')?.scrollIntoView({ behavior: 'smooth' });
  };
  const listTitle = type ? STORE_TYPES[type].label : 'كل المحلات';

  return <>
    <section className="hero">
      <div className="container hero-inner">
        <div className="hero-copy">
          <h1>أكلك ودواءك وطلباتك من أحسن محلات المنوفية، لحد باب البيت.</h1>
          <p>اختار منطقتك، اطلب في دقيقة، وتابع المندوب على الخريطة لحظة بلحظة.</p>
          <form className="hero-search" role="search" onSubmit={(e) => { e.preventDefault(); navigate(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search'); }}>
            <div className="hero-search-area"><AreaChip /></div>
            <div className="hero-search-input"><Search size={20} aria-hidden="true" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر على محل أو أكلة" aria-label="ابحث عن محل أو أكلة أو منتج" /></div>
            <button className="btn btn-primary">دوّر</button>
          </form>
          <ul className="hero-points">
            <li><Clock3 size={17} aria-hidden="true" /> وقت ومصاريف التوصيل باينين قبل ما تطلب</li>
            <li><MapPin size={17} aria-hidden="true" /> تتبّع مباشر للمندوب</li>
            <li><ShieldCheck size={17} aria-hidden="true" /> دفع كاش أو من المحفظة</li>
          </ul>
        </div>
        <div className="hero-media" aria-hidden="true">
          <Img src={photo(PHOTOS.hero, 1100)} alt="" className="hero-photo" />
        </div>
      </div>
    </section>

    <div className="container homefood home-food-top">
      <Link to="/home-kitchens" className="hf-strip">
        <span className="hf-strip-icon" aria-hidden="true"><ChefHat size={20} /></span>
        <span className="hf-strip-text"><b>أكل بيتي</b><small>طبخة النهارده، لَمّة، وعزومات</small></span>
        <ChevronLeft size={18} aria-hidden="true" />
      </Link>
    </div>

    <nav className="container categories" aria-label="أقسام لَمّة">
      {MAIN_TYPES.map((t) => { const { icon: Icon, label } = STORE_TYPES[t]; return <button key={t} className={`category cat-${t} ${type === t ? 'active' : ''}`} aria-pressed={type === t} onClick={() => changeType(type === t ? '' : t)}>
        <span className="category-icon" aria-hidden="true"><Icon size={26} /></span><b>{label}</b>{typeCounts.length > 0 && countOf(t) === 0 && <small>قريبًا</small>}</button>; })}
      <Link to="/home-kitchens" className="category cat-HomeKitchen">
        <span className="category-icon" aria-hidden="true"><ChefHat size={26} /></span><b>{STORE_TYPES.HomeKitchen.label}</b></Link>
    </nav>

    <BannerCarousel />

    {cuisines.length > 0 && <section className="container cuisine-strip" aria-label="التصنيفات">
      <button className={`cuisine ${!filters.cuisine ? 'active' : ''}`} aria-pressed={!filters.cuisine} onClick={() => set({ cuisine: '' })}>
        <span className="cuisine-img cuisine-all"><Utensils size={24} /></span><b>الكل</b></button>
      {cuisines.map((c) => <button key={c.name} className={`cuisine ${filters.cuisine === c.name ? 'active' : ''}`} aria-pressed={filters.cuisine === c.name} onClick={() => set({ cuisine: filters.cuisine === c.name ? '' : c.name })}>
        <span className="cuisine-img">{cuisinePhoto(c.name) ? <Img src={cuisinePhoto(c.name, 160)} alt="" /> : <Utensils size={24} />}</span><b>{c.name}</b></button>)}
    </section>}

    <ActiveOrderBanner />
    <Offers offers={offers} />

    {showFeatured && <section className="container section">
      <div className="section-head"><h2>محلات بنحبها</h2></div>
      <div className="h-scroll">{featured.map((r) => <RestaurantCard key={r.id} restaurant={r} compact />)}</div>
    </section>}

    <section className="container section" id="restaurants">
      <div className="section-head">
        <h2>{filters.cuisine ? `${listTitle}: ${filters.cuisine}` : listTitle}{area ? ` بتوصّل ${area.name}` : ''} {!state.loading && <small>{num(state.rows.length)} محل</small>}</h2>
      </div>
      <div className="filter-bar">
        <div className="chips" role="radiogroup" aria-label="الترتيب">
          {SORTS.map((s) => <button key={s.value} role="radio" aria-checked={filters.sort === s.value} className={`chip ${filters.sort === s.value ? 'active' : ''}`} onClick={() => set({ sort: s.value })}>{s.label}</button>)}
        </div>
        <div className="filter-toggles">
          <Toggle checked={filters.freeDelivery} onChange={(v) => set({ freeDelivery: v })} label="توصيل مجاني" />
          <Toggle checked={filters.openOnly} onChange={(v) => set({ openOnly: v })} label="فاتح دلوقتي" />
        </div>
      </div>
      {state.error ? <ErrorState message={state.error} onRetry={load} />
        : state.loading ? <div className="r-grid">{Array.from({ length: 6 }, (_, i) => <RestaurantCardSkeleton key={i} />)}</div>
          : state.rows.length === 0 ? <EmptyState icon="search" title={area && !filters.cuisine && !filters.freeDelivery && !filters.openOnly ? `لسه مفيش ${type ? listTitle : 'محلات'} بتوصّل ${area.name}` : 'مفيش محلات بالفلاتر دي'} action={<button className="btn btn-ghost" onClick={() => setFilters({ cuisine: '', sort: '', freeDelivery: false, openOnly: false })}>امسح الفلاتر</button>}>جرّب تشيل فلتر أو تختار قسم تاني.</EmptyState>
            : <div className="r-grid">{state.rows.map((r) => <RestaurantCard key={r.id} restaurant={r} />)}</div>}
    </section>

    <section className="container section partners">
      <article className="partner-card">
        <Img src={photo(PHOTOS.partner, 900)} alt="" />
        <div><h2>عندك مطعم أو صيدلية أو محل؟</h2><p>اعرض منتجاتك لعملاء كتير في منطقتك واستقبل الطلبات من لوحة تحكم واحدة، من غير رسوم اشتراك.</p>
          <Link className="btn btn-primary" to="/partners">سجّل محلك</Link></div>
      </article>
      <article className="partner-card">
        <Img src={photo(PHOTOS.rider, 900)} alt="" />
        <div><h2>اشتغل مندوب توصيل</h2><p>اختار ورديتك براحتك، واستلم طلباتك من تطبيق بسيط فيه العنوان والاتجاهات والمبلغ المطلوب.</p>
          <a className="btn btn-ghost" href="mailto:riders@lamma.app">قدّم دلوقتي</a></div>
      </article>
    </section>
  </>;
}
