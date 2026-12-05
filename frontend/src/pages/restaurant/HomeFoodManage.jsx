import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Phone } from 'lucide-react';
import { errorMessage, homeFoodApi } from '../../services/api';
import { useToast } from '../../context/AppProviders';
import { PageHeader } from '../../layouts/DashboardLayout';
import { EmptyState, ErrorState, Field, Img, PageLoader, Tabs, useAsync } from '../../components/ui';
import { dateOnly, money, num } from '../../lib/format';

const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

function DishRow({ kitchenId, dish, today, onSaved }) {
  const toast = useToast();
  const live = dish.dailyDate && dish.dailyDate >= today;
  const [date, setDate] = useState(live ? dish.dailyDate : today);
  const [portions, setPortions] = useState(live ? dish.dailyPortions : 10);
  const [busy, setBusy] = useState(false);
  const save = async (payload, done) => {
    setBusy(true);
    try { await homeFoodApi.setDaily(kitchenId, dish.id, payload); toast.success(done); onSaved(); }
    catch (e) { toast.error(errorMessage(e)); }
    finally { setBusy(false); }
  };
  const options = [{ value: today, label: 'النهارده' }, { value: addDays(today, 1), label: 'بكرة (حجز)' }];
  if (!options.some((o) => o.value === date)) options.push({ value: date, label: dateOnly(date) });
  return <li className="hf-manage-dish">
    <Img src={dish.imageUrl} alt="" />
    <div><b>{dish.name}</b><small>{money(dish.price)}{live ? ` · منشور ليوم ${dateOnly(dish.dailyDate)}، فاضل ${num(dish.dailyPortions)}` : dish.dailyDate ? ' · طبخة قديمة، مخفية عن العملاء' : ' · صنف عادي في المنيو'}</small></div>
    <select value={date} onChange={(e) => setDate(e.target.value)} aria-label="اليوم">{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
    <input type="number" min="0" max="500" value={portions} onChange={(e) => setPortions(e.target.value)} aria-label="عدد الأطباق" />
    <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => save({ date, portions: Number(portions) }, 'اتنشرت الطبخة')}>{live ? 'حدّث' : 'نزّلها طبخة اليوم'}</button>
    {dish.dailyDate && <button className="link-btn" disabled={busy} onClick={() => save({ date: null, portions: null }, 'رجعت صنف عادي')}>رجّعه صنف عادي</button>}
  </li>;
}

function Profile({ kitchenId, story, socialUrl }) {
  const toast = useToast();
  const [form, setForm] = useState({ story, socialUrl });
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { setForm(await homeFoodApi.saveProfile(kitchenId, form)); toast.success('اتحفظت'); }
    catch (err) { toast.error(errorMessage(err)); }
    finally { setBusy(false); }
  };
  return <form className="panel hf-form" onSubmit={save}>
    <h2>حكايتك</h2>
    <Field label="عرّفي الناس بنفسك وبأكلك"><textarea rows={4} maxLength={1000} value={form.story} onChange={(e) => setForm({ ...form, story: e.target.value })} /></Field>
    <Field label="رابط صفحتك" hint="تيك توك أو فيسبوك أو إنستجرام أو يوتيوب"><input dir="ltr" placeholder="https://www.tiktok.com/@..." value={form.socialUrl} onChange={(e) => setForm({ ...form, socialUrl: e.target.value })} /></Field>
    <button className="btn btn-primary" disabled={busy}>احفظ</button>
  </form>;
}

function Banquets({ kitchenId }) {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => homeFoodApi.kitchenBanquets(kitchenId), [kitchenId]);
  const [drafts, setDrafts] = useState({});
  const send = async (b) => {
    const d = { price: b.mine?.price ?? '', note: b.mine?.note ?? '', ...drafts[b.id] };
    try { await homeFoodApi.quote(kitchenId, b.id, { price: Number(d.price), note: d.note }); toast.success('عرضك اتبعت'); reload(); }
    catch (e) { toast.error(errorMessage(e)); }
  };
  if (loading && !data) return <PageLoader />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data.length) return <EmptyState icon="inbox" title="مفيش طلبات عزومات دلوقتي">أول ما عميل في منطقتك يطلب هيوصلك إشعار.</EmptyState>;
  return data.map((b) => {
    const draft = { price: b.mine?.price ?? '', note: b.mine?.note ?? '', ...drafts[b.id] };
    const edit = (patch) => setDrafts((s) => ({ ...s, [b.id]: { ...s[b.id], ...patch } }));
    return <article key={b.id} className="panel">
      <div className="panel-head"><h2>{num(b.people)} فرد · {dateOnly(b.eventDate)} · {b.areaName}</h2>
        <span className="badge badge-saffron">{b.mine?.status === 'Accepted' ? 'عرضك اتقبل' : b.mine?.status === 'Rejected' ? 'اختار عرض تاني' : b.status === 'Cancelled' ? 'اتلغت' : b.mine ? 'مستني رد' : 'جديد'}</span></div>
      <p>{b.details}</p>{b.budget > 0 && <p className="muted">الميزانية {money(b.budget)}</p>}
      {b.phone && <p><b>{b.customer}</b> <a className="btn btn-ghost btn-sm" href={`tel:${b.phone}`}><Phone size={14} /> <span dir="ltr">{b.phone}</span></a></p>}
      {b.status === 'Open' && <div className="hf-quote-form">
        <input type="number" min="1" placeholder="سعرك" aria-label="السعر" value={draft.price} onChange={(e) => edit({ price: e.target.value })} />
        <input maxLength={500} placeholder="العرض شامل إيه؟" aria-label="تفاصيل العرض" value={draft.note} onChange={(e) => edit({ note: e.target.value })} />
        <button className="btn btn-primary btn-sm" disabled={!draft.price} onClick={() => send(b)}>{b.mine ? 'عدّل العرض' : 'ابعت العرض'}</button>
      </div>}
    </article>;
  });
}

export default function HomeFoodManage({ restaurant }) {
  const [view, setView] = useState('daily');
  const { data, loading, error, reload } = useAsync(() => homeFoodApi.kitchen(restaurant.id), [restaurant.id]);
  useEffect(() => { setView('daily'); }, [restaurant.id]);
  return <>
    <PageHeader title="أكل بيتي" sub="طبخة اليوم، حكايتك، والعزومات" />
    <Tabs value={view} onChange={setView} tabs={[{ value: 'daily', label: 'طبخة اليوم' }, { value: 'banquets', label: 'العزومات' }, { value: 'profile', label: 'حكايتك' }]} />
    {view === 'banquets' ? <Banquets kitchenId={restaurant.id} />
      : loading && !data ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} />
        : view === 'profile' ? <Profile key={restaurant.id} kitchenId={restaurant.id} story={data.story} socialUrl={data.socialUrl} />
          : !data.dishes.length ? <EmptyState icon="menu" title="ضيف أصنافك الأول" action={<Link to="/restaurant/menu" className="btn btn-primary">افتح المنيو</Link>}>طبخة اليوم بتختارها من أصناف المنيو.</EmptyState>
            : <ul className="panel hf-manage">{data.dishes.map((d) => <DishRow key={`${d.id}-${d.dailyDate}-${d.dailyPortions}`} kitchenId={restaurant.id} dish={d} today={data.today} onSaved={reload} />)}</ul>}
  </>;
}
