import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChefHat, CookingPot, PartyPopper, Users } from 'lucide-react';
import { catalogApi, homeFoodApi } from '../../services/api';
import { useArea } from '../../context/AppProviders';
import RestaurantCard, { RestaurantCardSkeleton } from '../../components/RestaurantCard';
import { EmptyState, ErrorState, Img, Toggle } from '../../components/ui';
import { money, num } from '../../lib/format';

const SORTS = [
  { value: '', label: 'المقترح ليك' },
  { value: 'rating', label: 'الأعلى تقييمًا' },
  { value: 'newest', label: 'مطابخ جديدة' },
];

function DailyCard({ dish }) {
  const soldOut = dish.portionsLeft <= 0;
  return <Link to={`/r/${dish.restaurantId}`} className={`hf-dish ${soldOut ? 'is-out' : ''}`}>
    <div className="hf-dish-photo">
      <Img src={dish.imageUrl} alt="" fallback={<div className="img-fallback hf-dish-ph" aria-hidden="true"><CookingPot /></div>} />
      <span className="hf-stamp">{dish.isTomorrow ? 'احجز لبكرة' : 'النهارده'}</span>
    </div>
    <div className="hf-dish-body">
      <h3>{dish.name}</h3>
      <p>من {dish.kitchenName}</p>
      <div><b>{money(dish.price)}</b><span className="hf-left">{soldOut ? 'خلص' : `فاضل ${num(dish.portionsLeft)} طبق`}</span></div>
    </div>
  </Link>;
}

/** "Home food": cooks who sell from their own kitchen. Same ordering flow as restaurants, with its own look and features. */
export default function HomeKitchensPage() {
  const { area } = useArea();
  const [sort, setSort] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [daily, setDaily] = useState([]);
  const [code, setCode] = useState('');
  const navigate = useNavigate();
  const join = (e) => { e.preventDefault(); const key = code.trim().toUpperCase(); if (key.length >= 6) navigate(`/lamma/${encodeURIComponent(key)}`); };
  const [state, setState] = useState({ loading: true, rows: [], error: '' });

  const load = () => {
    setState((s) => ({ ...s, loading: true, error: '' }));
    catalogApi.restaurants({ areaId: area?.id, storeType: 'HomeKitchen', sort: sort || undefined, openOnly: openOnly || undefined })
      .then((rows) => setState({ loading: false, rows, error: '' }))
      .catch(() => setState({ loading: false, rows: [], error: 'اتأكد إن الـ API شغال وجرّب تاني.' }));
  };
  useEffect(load, [sort, openOnly, area?.id]);
  useEffect(() => { homeFoodApi.daily(area?.id).then(setDaily).catch(() => setDaily([])); }, [area?.id]);

  return <div className="homefood">
    <section className="hf-hero">
      <div className="container">
        <span className="hf-kicker"><ChefHat size={16} aria-hidden="true" /> أكل بيتي في المنوفية</span>
        <h1>من بيت أهلنا<br />لحد باب بيتك</h1>
        <p>ستات وشباب شاطرين بيطبخوا في بيوتهم. شوف طبخة النهارده، لِمّ أصحابك على طلب واحد، أو سيب العزومة علينا.</p>
        <div className="hf-actions">
          <a href="#daily" className="hf-action"><CookingPot size={22} aria-hidden="true" /><b>طبخة النهارده</b><small>أطباق بعدد محدود</small></a>
          <a href="#kitchens" className="hf-action"><Users size={22} aria-hidden="true" /><b>اعمل لَمّة</b><small>اختار مطبخ وابعت اللينك</small></a>
          <Link to="/banquets" className="hf-action"><PartyPopper size={22} aria-hidden="true" /><b>عندك عزومة؟</b><small>استقبل عروض المطابخ</small></Link>
        </div>
      </div>
    </section>

    <section className="container section" id="daily">
      <div className="section-head"><h2>طبخة النهارده وبكرة</h2></div>
      {daily.length > 0 ? <div className="hf-dishes">{daily.map((d) => <DailyCard key={d.id} dish={d} />)}</div>
        : <div className="hf-empty"><CookingPot size={30} aria-hidden="true" /><p>لسه محدش نزّل طبخة النهارده{area ? ` في ${area.name}` : ''}. بص على المطابخ تحت.</p></div>}
    </section>

    <section className="container section">
      <form className="hf-join-code" onSubmit={join}>
        <div><b>دخلت على لَمّة حد؟</b><small>اكتب الكود اللي وصلك</small></div>
        <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} dir="ltr" placeholder="ABCD2345" aria-label="كود اللَمّة" autoCapitalize="characters" />
        <button className="btn btn-primary" disabled={code.trim().length < 6}>ادخل</button>
      </form>
    </section>

    <section className="container section" id="kitchens">
      <div className="section-head"><h2>مطابخ بلدنا {!state.loading && <small>{num(state.rows.length)} مطبخ</small>}</h2></div>
      <div className="filter-bar">
        <div className="chips" role="radiogroup" aria-label="الترتيب">
          {SORTS.map((s) => <button key={s.value} role="radio" aria-checked={sort === s.value} className={`chip ${sort === s.value ? 'active' : ''}`} onClick={() => setSort(s.value)}>{s.label}</button>)}
        </div>
        <div className="filter-toggles"><Toggle checked={openOnly} onChange={setOpenOnly} label="فاتح دلوقتي" /></div>
      </div>
      {state.error ? <ErrorState message={state.error} onRetry={load} />
        : state.loading ? <div className="r-grid">{Array.from({ length: 3 }, (_, i) => <RestaurantCardSkeleton key={i} />)}</div>
          : state.rows.length === 0 ? <EmptyState icon="store" title={area ? `لسه مفيش مطابخ بيتي بتوصّل ${area.name}` : 'لسه مفيش مطابخ بيتي'}
            action={<Link to="/partners?type=HomeKitchen" className="btn btn-primary">سجّل مطبخك</Link>}>أول ما مطبخ ينضم هيظهر هنا.</EmptyState>
            : <div className="r-grid">{state.rows.map((r) => <RestaurantCard key={r.id} restaurant={r} />)}</div>}
    </section>

    <section className="container section">
      <div className="hf-join"><div><h2>بتطبخي حلو؟</h2><p>افتحي مطبخك على لَمّة من بيتك: نزّلي طبخة اليوم بالعدد اللي يريحك، واستقبلي عزومات.</p></div>
        <Link to="/partners?type=HomeKitchen" className="btn btn-primary">سجّلي مطبخك</Link></div>
    </section>
  </div>;
}
