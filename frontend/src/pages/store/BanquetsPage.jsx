import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PartyPopper, Phone, Star } from 'lucide-react';
import { errorMessage, homeFoodApi } from '../../services/api';
import { useArea, useAuth, useDialog, useToast } from '../../context/AppProviders';
import { EmptyState, ErrorState, Field, PageLoader, Spinner, useAsync } from '../../components/ui';
import { dateOnly, isPhone, money, num, rating } from '../../lib/format';

const STATUS = { Open: 'مستنية عروض', Accepted: 'اتفقتوا', Cancelled: 'ملغية' };
const isoDay = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function RequestForm({ onCreated }) {
  const { user } = useAuth();
  const { area, areas } = useArea();
  const toast = useToast();
  const [form, setForm] = useState({ areaId: area?.id || '', eventDate: isoDay(2), people: 15, budget: '', details: '', phone: user?.phoneNumber || '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (!form.areaId) return setError('اختار المنطقة.');
    if (!isPhone(form.phone)) return setError('اكتب رقم موبايل مصري صحيح.');
    if (form.details.trim().length < 10) return setError('اكتب عايز إيه بالتفصيل شوية.');
    setBusy(true);
    try {
      const r = await homeFoodApi.createBanquet({ ...form, people: Number(form.people), budget: form.budget ? Number(form.budget) : null });
      toast.success(r.notifiedKitchens ? `طلبك وصل لـ ${r.notifiedKitchens} مطبخ` : 'طلبك اتسجل. لسه مفيش مطابخ في منطقتك.');
      setForm((f) => ({ ...f, details: '', budget: '' }));
      onCreated();
    } catch (err) { setError(errorMessage(err, 'مقدرناش نبعت الطلب')); }
    finally { setBusy(false); }
  };
  return <form className="panel hf-form" onSubmit={submit}>
    <h2>احكيلنا عن العزومة</h2>
    <div className="hf-fields">
      <Field label="المنطقة"><select value={form.areaId} onChange={set('areaId')}><option value="">اختار</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
      <Field label="يوم العزومة"><input type="date" min={isoDay(1)} max={isoDay(60)} value={form.eventDate} onChange={set('eventDate')} required /></Field>
      <Field label="عدد الأفراد"><input type="number" min="5" max="500" value={form.people} onChange={set('people')} required /></Field>
      <Field label="الميزانية (اختياري)"><input type="number" min="0" value={form.budget} onChange={set('budget')} /></Field>
      <Field label="رقم الموبايل" hint="بيظهر بس للمطبخ اللي تقبل عرضه"><input dir="ltr" inputMode="tel" value={form.phone} onChange={set('phone')} /></Field>
    </div>
    <Field label="عايز إيه؟"><textarea rows={3} maxLength={1000} value={form.details} onChange={set('details')} placeholder="مثلًا: محشي مشكل وفراخ محمرة ورز معمر، على الغدا الساعة 3" /></Field>
    {error && <p className="error-box" role="alert">{error}</p>}
    <button className="btn btn-primary" disabled={busy}>{busy ? <Spinner /> : 'ابعت للمطابخ'}</button>
  </form>;
}

export default function BanquetsPage() {
  const dialog = useDialog();
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => homeFoodApi.myBanquets(), []);
  const run = async (fn, done) => { try { await fn(); toast.success(done); reload(); } catch (e) { toast.error(errorMessage(e)); } };
  const accept = async (b, q) => {
    if (await dialog.confirm({ title: 'تقبل العرض ده؟', message: `${q.kitchenName} بمبلغ ${money(q.price)}. رقمك هيظهر للمطبخ ورقمه هيظهر لك، والدفع بينكم مباشرة.`, confirmText: 'اقبل العرض' }))
      run(() => homeFoodApi.acceptQuote(b.id, q.id), 'العرض اتقبل. كلّم المطبخ واتفقوا على التفاصيل.');
  };
  const cancel = async (b) => { if (await dialog.confirm({ title: 'تلغي العزومة؟', confirmText: 'إلغي', danger: true })) run(() => homeFoodApi.cancelBanquet(b.id), 'اتلغت'); };

  return <div className="homefood">
    <div className="container section hf-banquets">
      <header className="lamma-head">
        <span className="home-kitchen-icon" aria-hidden="true"><PartyPopper size={28} /></span>
        <div><h1 className="page-title">عزومتك علينا</h1><p className="muted">اكتب عايز إيه، ومطابخ البيوت القريبة منك تبعتلك عروضها. تختار اللي يعجبك. <Link to="/home-kitchens" className="link">رجوع لأكل بيتي</Link></p></div>
      </header>
      <RequestForm onCreated={reload} />
      <h2 className="hf-subtitle">عزوماتي</h2>
      {loading && !data ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} /> : !data.length ? <EmptyState icon="inbox" title="لسه مطلبتش عزومة" />
        : data.map((b) => <article key={b.id} className="panel">
          <div className="panel-head"><h2>{num(b.people)} فرد · {dateOnly(b.eventDate)} · {b.areaName}</h2><span className="badge badge-saffron">{STATUS[b.status] || b.status}</span></div>
          <p>{b.details}</p>{b.budget > 0 && <p className="muted">الميزانية {money(b.budget)}</p>}
          {b.quotes.length === 0 ? <p className="muted">لسه مفيش عروض.</p> : <ul className="hf-quotes">{b.quotes.map((q) => <li key={q.id} className={q.status === 'Accepted' ? 'is-accepted' : q.status === 'Rejected' ? 'is-rejected' : ''}>
            <div><Link to={`/r/${q.restaurantId}`}><b>{q.kitchenName}</b></Link>{q.ratingCount > 0 && <small><Star size={12} /> {rating(q.rating)}</small>}{q.note && <p>{q.note}</p>}</div>
            <b>{money(q.price)}</b>
            {b.status === 'Open' && <button className="btn btn-primary btn-sm" onClick={() => accept(b, q)}>اقبل</button>}
            {q.phone && <a className="btn btn-ghost btn-sm" href={`tel:${q.phone}`}><Phone size={14} /> <span dir="ltr">{q.phone}</span></a>}
          </li>)}</ul>}
          {b.status === 'Open' && <button className="link-btn danger" onClick={() => cancel(b)}>إلغي العزومة</button>}
        </article>)}
    </div>
  </div>;
}
