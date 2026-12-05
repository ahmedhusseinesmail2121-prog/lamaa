import { typeInfo } from '../../lib/storeTypes';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Heart, Search, Plus, Share2, MapPin, Star, ShoppingBag, ArrowRight, Clock3, Truck, Users, ExternalLink, PartyPopper } from 'lucide-react';
import { catalogApi, errorMessage, homeFoodApi } from '../../services/api';
import { useArea, useAuth, useCart, useToast } from '../../context/AppProviders';
import ProductModal from '../../components/ProductModal';
import { CuisineImg, EmptyState, ErrorState, Img, Logo, PageLoader, Stars, Stepper, Tabs, useAsync } from '../../components/ui';
import { RestaurantMeta } from '../../components/RestaurantCard';
import { money, num, offerText, rating, timeAgo } from '../../lib/format';

/** Label for a home kitchen's dish of the day, relative to the server's date. */
function dailyLabel(product, today) {
  if (!product.dailyDate) return '';
  if (product.dailyPortions <= 0) return 'خلص';
  const left = `فاضل ${num(product.dailyPortions)}`;
  return product.dailyDate === today ? `طبخة النهارده · ${left}` : `حجز مسبق (جدولة) · ${left}`;
}

function CookCorner({ restaurant, cook }) {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const startGroup = async () => {
    if (!user) return navigate(`/login?next=${encodeURIComponent(`/r/${restaurant.id}`)}`);
    try { const g = await homeFoodApi.createGroup(restaurant.id); navigate(`/lamma/${g.code}`); }
    catch (e) { toast.error(errorMessage(e)); }
  };
  return <section className="homefood cook-corner">
    {cook?.story && <div className="cook-story"><h2>حكاية المطبخ</h2><p>{cook.story}</p></div>}
    <div className="cook-actions">
      <button className="btn btn-primary" onClick={startGroup}><Users size={17} /> اعمل لَمّة على المطبخ ده</button>
      <Link to="/banquets" className="btn btn-ghost"><PartyPopper size={16} /> اطلب عزومة</Link>
      {cook?.socialUrl && <a className="btn btn-ghost" href={cook.socialUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /> شوف صفحة المطبخ</a>}
    </div>
  </section>;
}

function ProductRow({ product, restaurant, onOpen, canOrder: open, today }) {
  const soldOut = !!product.dailyDate && product.dailyPortions <= 0;
  const canOrder = open && !soldOut;
  const daily = dailyLabel(product, today);
  const cart = useCart();
  const toast = useToast();
  const hasOptions = product.optionGroups?.length > 0;
  const qty = cart.quantityOf(product.id);
  const quickAdd = async (e) => {
    e.stopPropagation();
    if (hasOptions) return onOpen(product);
    if (await cart.add(product, restaurant)) toast.success(`${product.name} اتضاف للسلة`);
  };
  return <article className="p-row" onClick={() => onOpen(product)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(product)}>
    <div className="p-info">
      <h4>{product.name}{product.isPopular && <span className="p-hot">الأكثر طلبًا</span>}</h4>
      {daily && <span className="p-daily">{daily}</span>}
      {product.description && <p>{product.description}</p>}
      <b>{hasOptions && <span className="p-from">يبدأ من </span>}{money(product.price)}</b>
    </div>
    <div className="p-media">
      <Img src={product.imageUrl} alt="" />
      {canOrder && (qty > 0 && !hasOptions
        ? <div className="p-stepper" onClick={(e) => e.stopPropagation()}><Stepper size="sm" value={qty} onChange={(v) => cart.setQuantity(cart.plainKey(product.id), v)} /></div>
        : <button className="p-add" aria-label={`ضيف ${product.name}`} onClick={quickAdd}>{qty > 0 ? <b>{num(qty)}</b> : <Plus size={18} />}</button>)}
    </div>
  </article>;
}

function CartSide({ restaurant }) {
  const cart = useCart();
  const mine = cart.restaurant?.id === restaurant.id && cart.items.length > 0;
  if (!restaurant.isOpen) return <aside className="cart-side"><div className="cart-side-empty"><Clock3 size={28} /><b>المحل مقفول دلوقتي</b><small>{restaurant.nextOpening || 'تقدر تتفرج على المنيو وتطلب لما يفتح.'}</small></div></aside>;
  if (restaurant.deliversToArea === false) return <aside className="cart-side"><div className="cart-side-empty"><Truck size={28} /><b>مش بيوصل لمنطقتك</b><small>غيّر المنطقة من فوق أو اختار محل تاني.</small></div></aside>;
  if (!mine) return <aside className="cart-side"><div className="cart-side-empty"><ShoppingBag size={28} /><b>سلتك فاضية</b><small>ضيف أصناف من المنيو وهتلاقيها هنا.</small></div></aside>;
  const remaining = Math.max(0, restaurant.minOrderAmount - cart.subtotal);
  return <aside className="cart-side">
    <h3>سلتك</h3>
    <ul className="cart-side-list">{cart.items.map((x) => <li key={x.key}><span className="cs-name">{x.name}{x.optionsSummary && <span className="line-options">{x.optionsSummary}</span>}</span><Stepper size="sm" value={x.quantity} onChange={(v) => cart.setQuantity(x.key, v)} /><b>{money(x.price * x.quantity)}</b></li>)}</ul>
    <div className="cart-side-sum"><span>المجموع</span><b>{money(cart.subtotal)}</b></div>
    {remaining > 0 && <p className="hint-box">فاضل {money(remaining)} وتوصل للحد الأدنى للطلب.</p>}
    <Link to="/cart" className={`btn btn-primary btn-block ${remaining > 0 ? 'is-disabled' : ''}`} aria-disabled={remaining > 0} onClick={(e) => remaining > 0 && e.preventDefault()}>كمّل الطلب</Link>
  </aside>;
}

function Reviews({ restaurant, breakdown }) {
  const { data, loading } = useAsync(() => catalogApi.reviews(restaurant.id), [restaurant.id]);
  const total = breakdown.reduce((s, x) => s + x.count, 0);
  return <div className="reviews">
    <div className="reviews-summary">
      <div className="reviews-score"><b>{restaurant.ratingCount ? rating(restaurant.rating) : '—'}</b><Stars value={restaurant.rating} /><small>{num(restaurant.ratingCount)} تقييم</small></div>
      <div className="reviews-bars">{[5, 4, 3, 2, 1].map((s) => { const c = breakdown.find((x) => x.rating === s)?.count || 0; return <div key={s}><span>{num(s)}</span><i><em style={{ width: `${total ? (c / total) * 100 : 0}%` }} /></i><small>{num(c)}</small></div>; })}</div>
    </div>
    {loading ? <PageLoader /> : !data?.length ? <EmptyState icon="star" title="لسه مفيش تقييمات">اطلب وكن أول واحد يقيّم.</EmptyState>
      : <ul className="review-list">{data.map((r) => <li key={r.id}><div className="review-head"><b>{r.customer}</b><Stars value={r.rating} size={14} /><small>{timeAgo(r.createdAtUtc)}</small></div>
        {r.comment && <p>{r.comment}</p>}{r.restaurantReply && <blockquote><b>رد المحل:</b> {r.restaurantReply}</blockquote>}</li>)}</ul>}
  </div>;
}

export default function RestaurantPage() {
  const { id } = useParams();
  const { area, openPicker } = useArea();
  const { data, loading, error, reload } = useAsync(() => catalogApi.restaurant(id, area?.id), [id, area?.id]);
  const { user, favorites, toggleFavorite } = useAuth();
  const toast = useToast();
  const [view, setView] = useState('menu');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('');
  const [open, setOpen] = useState(null);
  const sectionRefs = useRef({});

  const sections = useMemo(() => {
    if (!data) return [];
    const term = query.trim();
    const products = term ? data.products.filter((p) => p.name.includes(term) || p.description?.includes(term) || p.nameEn?.toLowerCase().includes(term.toLowerCase())) : data.products;
    const result = [];
    const popular = products.filter((p) => p.isPopular);
    if (!term && popular.length) result.push({ id: 'popular', name: 'الأكثر طلبًا', items: popular });
    for (const c of data.categories) { const items = products.filter((p) => p.menuCategoryId === c.id); if (items.length) result.push({ id: c.id, name: c.name, items }); }
    const other = products.filter((p) => !p.menuCategoryId || !data.categories.some((c) => c.id === p.menuCategoryId));
    if (other.length) result.push({ id: 'other', name: data.categories.length ? 'أصناف تانية' : 'المنيو', items: other });
    return result;
  }, [data, query]);

  useEffect(() => {
    if (!sections.length) return;
    const obs = new IntersectionObserver((entries) => {
      const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible) setActive(visible.target.dataset.section);
    }, { rootMargin: '-140px 0px -60% 0px' });
    Object.values(sectionRefs.current).forEach((el) => el && obs.observe(el));
    return () => obs.disconnect();
  }, [sections, view]);

  if (loading) return <PageLoader />;
  if (error) return <div className="container section"><ErrorState message={error} onRetry={reload} /></div>;
  const r = data.restaurant;
  const fav = favorites.has(r.id);
  const canOrder = r.isOpen && r.deliversToArea !== false;
  const todayHours = data.hours.filter((h) => h.dayOfWeek === data.today);
  const jump = (sid) => { const el = sectionRefs.current[sid]; if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 130, behavior: 'smooth' }); };
  const share = async () => {
    const url = window.location.href;
    try { if (navigator.share) await navigator.share({ title: r.name, url }); else { await navigator.clipboard.writeText(url); toast.success('اتنسخ الرابط'); } } catch { /* user cancelled */ }
  };

  return <div className="restaurant-page">
    <div className="r-hero">
      <CuisineImg category={r.category} src={r.imageUrl} alt="" className="r-hero-img" />
      <Link to="/" className="icon-btn r-hero-back" aria-label="رجوع"><ArrowRight size={20} /></Link>
    </div>
    <div className="container">
      <section className="r-head">
        <div className="r-head-main">
          <Logo restaurant={r} size={72} className="r-head-logo" />
          <div>
            <h1>{r.name}</h1>
            <p className="r-head-sub">{r.category}{r.description ? ` — ${r.description}` : ''}</p>
            {r.address && <p className="r-head-addr"><MapPin size={14} /> {r.address}</p>}
          </div>
        </div>
        <div className="r-head-actions">
          {(!user || user.role === 'Customer') && <button className={`btn btn-ghost btn-sm ${fav ? 'is-fav' : ''}`} aria-pressed={fav} onClick={async () => { if (!user) return toast.info('سجّل دخولك عشان تحفظ المحل'); await toggleFavorite(r.id); }}><Heart size={16} /> {fav ? 'في المفضلة' : 'حفظ'}</button>}
          <button className="btn btn-ghost btn-sm" onClick={share}><Share2 size={16} /> مشاركة</button>
        </div>
        <div className="r-head-facts">
          <RestaurantMeta r={r} />
          {r.minOrderAmount > 0 && <span className="fact">أقل طلب {money(r.minOrderAmount)}</span>}
          {data.hours.length > 0 && <span className="hours-today"><Clock3 size={15} />{todayHours.length ? `النهارده ${todayHours.map((h) => `${h.opensAt} لـ ${h.closesAt}`).join('، ')}` : 'النهارده إجازة'}</span>}
        </div>
        {data.hours.length > 0 && <details className="hours-details r-head-full"><summary>مواعيد الأسبوع</summary>
          <table className="hours-table"><tbody>{[0, 1, 2, 3, 4, 5, 6].map((day) => { const slots = data.hours.filter((h) => h.dayOfWeek === day); return <tr key={day} className={day === data.today ? 'is-today' : ''}><td>{['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'][day]}</td><td>{slots.length ? slots.map((h) => `${h.opensAt} لـ ${h.closesAt}`).join('، ') : 'مقفول'}</td></tr>; })}</tbody></table>
        </details>}
        {data.offers.length > 0 && <div className="r-offers">{data.offers.map((o) => <span key={o.code} className="r-offer-pill">{offerText(o)} بكود <b dir="ltr">{o.code}</b></span>)}</div>}
      </section>

      {!r.isOpen && <div className="closed-banner" role="status"><Clock3 size={20} /><span><b>المحل مقفول دلوقتي.</b> {r.nextOpening ? `${r.nextOpening}.` : 'تقدر تتفرج على المنيو.'}</span></div>}
      {r.isOpen && !area && data.deliveryAreas.length > 0 && <div className="area-banner"><p>اختار منطقتك عشان تعرف رسوم التوصيل لعندك.</p><button className="btn btn-ghost btn-sm" onClick={openPicker}>اختار المنطقة</button></div>}
      {r.deliversToArea === false && <div className="area-banner is-warn"><p><b>{r.name} مش بيوصل {area?.name}.</b> بيوصل: {data.deliveryAreas.map((z) => z.areaName).join('، ')}.</p><button className="btn btn-ghost btn-sm" onClick={openPicker}>غيّر المنطقة</button></div>}

      {r.storeType === 'HomeKitchen' && <CookCorner restaurant={r} cook={data.cook} />}

      <Tabs value={view} onChange={setView} tabs={[{ value: 'menu', label: typeInfo(r.storeType).menu }, { value: 'reviews', label: 'التقييمات', count: r.ratingCount }]} />

      {view === 'reviews' ? <Reviews restaurant={r} breakdown={data.ratingBreakdown} /> : <div className="menu-layout">
        <div className="menu-main">
          <div className="menu-sticky">
            <div className="menu-search"><Search size={17} aria-hidden="true" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`دوّر في منيو ${r.name}`} aria-label="بحث في المنيو" /></div>
            {sections.length > 1 && <nav className="menu-tabs" aria-label="أقسام المنيو">{sections.map((s) => <button key={s.id} className={active === s.id ? 'active' : ''} onClick={() => jump(s.id)}>{s.name}</button>)}</nav>}
          </div>
          {sections.length === 0 ? <EmptyState icon={query ? 'search' : 'menu'} title={query ? `مفيش «${query}» في المنيو` : 'المنيو لسه فاضي'} />
            : sections.map((s) => <section key={s.id} className="menu-section" data-section={s.id} ref={(el) => { sectionRefs.current[s.id] = el; }}>
              <h2>{s.name} <small>{num(s.items.length)}</small></h2>
              <div className="p-list">{s.items.map((p) => <ProductRow key={`${s.id}-${p.id}`} product={p} restaurant={r} onOpen={setOpen} canOrder={canOrder} today={data.date} />)}</div>
            </section>)}
        </div>
        <CartSide restaurant={r} />
      </div>}
    </div>
    {open && <ProductModal product={open} restaurant={r} onClose={() => setOpen(null)} canOrder={canOrder && !(open.dailyDate && open.dailyPortions <= 0)} blockedText={!r.isOpen ? 'المحل مقفول دلوقتي' : r.deliversToArea === false ? 'مش بيوصل لمنطقتك' : 'خلص'} />}
  </div>;
}

export function RatingInline({ value }) { return <span className="r-rating"><Star size={14} />{rating(value)}</span>; }
