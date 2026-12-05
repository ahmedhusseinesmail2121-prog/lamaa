import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { catalogApi } from '../../services/api';
import RestaurantCard, { RestaurantCardSkeleton } from '../../components/RestaurantCard';
import { EmptyState, Img } from '../../components/ui';
import { money, num } from '../../lib/format';
import { cuisinePhoto } from '../../lib/photos';
import { UtensilsCrossed } from 'lucide-react';
import { useArea } from '../../context/AppProviders';

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const [input, setInput] = useState(q);
  const [cuisines, setCuisines] = useState([]);
  const [state, setState] = useState({ loading: false, restaurants: [], dishes: [] });
  const { area } = useArea();

  useEffect(() => { catalogApi.cuisines().then(setCuisines).catch(() => {}); }, []);
  useEffect(() => {
    setInput(q);
    if (q.trim().length < 2) { setState({ loading: false, restaurants: [], dishes: [] }); return; }
    setState((s) => ({ ...s, loading: true }));
    catalogApi.search(q, area?.id).then((r) => setState({ loading: false, ...r })).catch(() => setState({ loading: false, restaurants: [], dishes: [] }));
  }, [q, area?.id]);
  useEffect(() => {
    const t = setTimeout(() => { if (input !== q) setParams(input.trim() ? { q: input.trim() } : {}, { replace: true }); }, 350);
    return () => clearTimeout(t);
  }, [input]);

  return <div className="container section search-page">
    <form className="search-big" role="search" onSubmit={(e) => { e.preventDefault(); setParams(input.trim() ? { q: input.trim() } : {}); }}>
      <Search size={20} aria-hidden="true" /><input autoFocus value={input} onChange={(e) => setInput(e.target.value)} placeholder="اكتب اسم محل أو أكلة" aria-label="بحث" />
    </form>

    {q.trim().length < 2 ? <>
      <h2 className="search-label">تصفّح حسب المطبخ</h2>
      <div className="cuisine-grid">{cuisines.map((c) => <Link key={c.name} to={`/search?q=${encodeURIComponent(c.name)}`} className="cuisine-tile"><span className="cuisine-tile-img">{cuisinePhoto(c.name) ? <Img src={cuisinePhoto(c.name, 400)} alt="" /> : <UtensilsCrossed size={28} />}</span><b>{c.name}</b><small>{num(c.count)} محل</small></Link>)}</div>
    </> : state.loading ? <div className="r-grid">{Array.from({ length: 3 }, (_, i) => <RestaurantCardSkeleton key={i} />)}</div>
      : !state.restaurants.length && !state.dishes.length ? <EmptyState icon="search" title={`مفيش نتايج لـ «${q}»`}>جرّب كلمة أقصر أو اسم الأكلة بطريقة تانية، زي «فراخ» بدل «تشيكن».</EmptyState>
        : <>
          {state.restaurants.length > 0 && <section className="section-tight"><h2 className="search-label">مطاعم <small>{num(state.restaurants.length)}</small></h2>
            <div className="r-grid">{state.restaurants.map((r) => <RestaurantCard key={r.id} restaurant={r} />)}</div></section>}
          {state.dishes.length > 0 && <section className="section-tight"><h2 className="search-label">أكلات <small>{num(state.dishes.length)}</small></h2>
            <div className="dish-grid">{state.dishes.map((d) => <Link key={d.id} to={`/r/${d.restaurantId}`} className={`dish ${!d.restaurantIsOpen ? 'is-closed' : ''}`}>
              <Img src={d.imageUrl} alt="" /><div><b>{d.name}</b><small>{d.restaurantName}</small><span>{money(d.price)}</span></div></Link>)}</div></section>}
        </>}
  </div>;
}
