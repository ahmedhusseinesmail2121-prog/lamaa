import { STORE_TYPES, typeInfo } from '../../lib/storeTypes';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BadgePercent, ChartNoAxesColumn, Smartphone, CheckCircle2 } from 'lucide-react';
import { catalogApi, errorMessage, partnersApi } from '../../services/api';
import { Field, Img, Spinner, useAsync } from '../../components/ui';
import { isPhone } from '../../lib/format';
import { PHOTOS, photo } from '../../lib/photos';

const PERKS = [
  [Smartphone, 'لوحة طلبات على أي جهاز', 'تنبيه بصوت وإشعار لكل طلب، وطباعة بون المطبخ من الموبايل أو اللابتوب.'],
  [ChartNoAxesColumn, 'حساباتك قدامك', 'المبيعات والعمولة والتحويلات يوم بيوم، وتقدر تنزّلها CSV.'],
  [BadgePercent, 'من غير رسوم اشتراك', 'بتدفع عمولة على الطلبات اللي بتوصلك بس.'],
];

export default function PartnerPage() {
  const areas = useAsync(() => catalogApi.areas().catch(() => []), []);
  const cuisines = useAsync(() => catalogApi.cuisines().catch(() => []), []);
  const [params] = useSearchParams();
  const [f, setF] = useState({ storeType: STORE_TYPES[params.get('type')] ? params.get('type') : 'Restaurant', restaurantName: '', ownerName: '', phone: '', email: '', category: '', areaId: '', address: '', branchesCount: '', notes: '' });
  const info = typeInfo(f.storeType);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const err = {};
    if (f.restaurantName.trim().length < 2) err.restaurantName = `اكتب ${info.nameLabel.toLowerCase()}`;
    if (f.ownerName.trim().length < 2) err.ownerName = 'اكتب اسمك';
    if (!isPhone(f.phone)) err.phone = 'رقم موبايل مصري من 11 رقم';
    if (f.address.trim().length < 5) err.address = 'اكتب العنوان';
    setErrors(err);
    if (Object.keys(err).length) return;
    setBusy(true); setError('');
    try {
      const r = await partnersApi.apply({ ...f, email: f.email || null, areaId: f.areaId || null, branchesCount: f.branchesCount ? Number(f.branchesCount) : null });
      setDone(r.message);
    } catch (e2) { setError(errorMessage(e2)); } finally { setBusy(false); }
  };

  return <div className="partner-page">
    <section className="partner-hero">
      <Img src={photo(PHOTOS.heroSide, 1600)} alt="" className="partner-hero-img" />
      <div className="container partner-hero-text">
        <h1>خلّي مطبخك يوصل لكل البيوت اللي حواليك</h1>
        <p>سجّل مطعمك أو صيدليتك أو محلك أو مطبخك البيتي في لَمّة، وإحنا نوصّل طلباتك لعملاء جداد في منطقتك.</p>
      </div>
    </section>
    <div className="container section partner-grid">
      <ul className="perks">{PERKS.map(([Icon, title, text]) => <li key={title}><Icon size={22} /><div><b>{title}</b><p>{text}</p></div></li>)}</ul>
      <section className="panel partner-form">
        {done ? <div className="partner-done"><CheckCircle2 size={40} /><h2>{done}</h2><p className="muted">هنكلمك على {f.phone} عشان نكمّل التفاصيل ونجهّز المنيو.</p></div>
          : <form onSubmit={submit} noValidate>
            <h2>بيانات النشاط</h2>
            <div className="chip-grid" role="radiogroup" aria-label="نوع النشاط">{Object.values(STORE_TYPES).map((t) => <button type="button" key={t.value} role="radio" aria-checked={f.storeType === t.value} className={`chip ${f.storeType === t.value ? 'active' : ''}`} onClick={() => setF({ ...f, storeType: t.value })}>{t.one}</button>)}</div>
            <div className="form-grid">
              <Field label={info.nameLabel} error={errors.restaurantName}><input value={f.restaurantName} onChange={set('restaurantName')} /></Field>
              <Field label={info.categoryLabel}><input list="cuisine-list" value={f.category} onChange={set('category')} placeholder={info.categoryHint} />
                <datalist id="cuisine-list">{(cuisines.data || []).map((c) => <option key={c.name || c} value={c.name || c} />)}</datalist></Field>
              <Field label="اسمك" error={errors.ownerName}><input value={f.ownerName} onChange={set('ownerName')} autoComplete="name" /></Field>
              <Field label="رقم الموبايل" error={errors.phone}><input value={f.phone} onChange={set('phone')} dir="ltr" inputMode="tel" autoComplete="tel" placeholder="01xxxxxxxxx" /></Field>
              <Field label="البريد الإلكتروني (اختياري)"><input value={f.email} onChange={set('email')} dir="ltr" type="email" autoComplete="email" /></Field>
              <Field label="المنطقة"><select value={f.areaId} onChange={set('areaId')}><option value="">اختار</option>{(areas.data || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
              <Field label="العنوان" error={errors.address} className="span-2"><input value={f.address} onChange={set('address')} /></Field>
              <Field label="عدد الفروع"><input value={f.branchesCount} onChange={set('branchesCount')} inputMode="numeric" /></Field>
              <Field label="حاجة عايز تقولها لنا" className="span-2"><textarea rows={3} value={f.notes} onChange={set('notes')} maxLength={1000} /></Field>
            </div>
            {error && <p className="error-box" role="alert">{error}</p>}
            <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy && <Spinner />} ابعت طلب الانضمام</button>
          </form>}
      </section>
    </div>
  </div>;
}
