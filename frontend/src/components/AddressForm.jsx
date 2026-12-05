import { lazy, Suspense, useRef, useState } from 'react';
import { Field, Spinner, Toggle } from './ui';
import { isPhone } from '../lib/format';
import { useArea } from '../context/AppProviders';

const MapPinPicker = lazy(() => import('./MapPinPicker'));

const LABELS = ['البيت', 'الشغل', 'تاني'];

/** Arabic-insensitive form of a place name (diacritics, alef/yaa/taa-marbuta variants, "حي/قسم/مدينة" prefixes). */
const norm = (s) => String(s || '').replace(/[ً-ٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/^(حي|قسم|مدينه|منطقه)\s+/, '').trim().toLowerCase();

const MAX_AREA_KM = 12;
/** Nearest delivery area that has coordinates, if the pin is within MAX_AREA_KM of its centre. */
function nearestArea(areas, lat, lng) {
  if (lat == null || lng == null) return null;
  const rad = Math.PI / 180;
  let best = null; let bestKm = Infinity;
  for (const ar of areas) {
    if (ar.latitude == null || ar.longitude == null) continue;
    const dLat = (ar.latitude - lat) * rad; const dLng = (ar.longitude - lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat * rad) * Math.cos(ar.latitude * rad) * Math.sin(dLng / 2) ** 2;
    const km = 12742 * Math.asin(Math.sqrt(h));
    if (km < bestKm) { best = ar; bestKm = km; }
  }
  return bestKm <= MAX_AREA_KM ? best : null;
}

/** Finds the delivery area that best matches the place names returned by reverse geocoding (most specific name first). */
function matchArea(areas, places) {
  for (const place of places) {
    const p = norm(place);
    const hit = areas.find((ar) => { const n = norm(ar.name); return n.length >= 3 && (p === n || p.includes(n) || (p.length >= 3 && n.includes(p))); });
    if (hit) return hit;
  }
  return null;
}
export const emptyAddress = (phone = '') => ({ label: 'البيت', areaId: '', area: '', street: '', building: '', floor: '', apartment: '', landmark: '', phone, latitude: null, longitude: null, isDefault: false });

export default function AddressForm({ initial, onSubmit, onCancel, submitText = 'حفظ العنوان', busy }) {
  const { areas } = useArea();
  const [a, setA] = useState({ ...initial, areaId: initial.areaId || '' });
  const [errors, setErrors] = useState({});
  // Fields the customer typed or picked themselves; the map never overwrites those.
  const edited = useRef(new Set(['street', 'building', 'areaId'].filter((k) => initial[k])));
  const set = (k) => (e) => { edited.current.add(k); setA((x) => ({ ...x, [k]: e.target.value })); };

  // Moving the pin refreshes street, building and area until the customer edits that field.
  const onPin = (p) => setA((x) => {
    const next = { ...x, latitude: p.latitude, longitude: p.longitude };
    if (p.street && !edited.current.has('street')) next.street = p.street;
    if (p.building && !edited.current.has('building')) next.building = p.building;
    if (areas.length && !edited.current.has('areaId')) {
      // Coordinates first (instant, no name guessing); place names from the geocoder only as a fallback.
      const match = nearestArea(areas, p.latitude, p.longitude) || (p.places?.length ? matchArea(areas, p.places) : null);
      if (match) next.areaId = match.id;
    }
    return next;
  });
  const submit = (e) => {
    e.preventDefault();
    const err = {};
    if (areas.length ? !a.areaId : a.area.trim().length < 2) err.area = 'اختار المنطقة';
    if (a.street.trim().length < 3) err.street = 'اكتب اسم الشارع';
    if (!isPhone(a.phone)) err.phone = 'رقم موبايل مصري من 11 رقم';
    setErrors(err);
    if (!Object.keys(err).length) onSubmit({ ...a, areaId: a.areaId || null, area: areas.find((x) => x.id === a.areaId)?.name || a.area });
  };

  return <form className="address-form" onSubmit={submit} noValidate>
    <Suspense fallback={<div className="pin-picker pin-loading"><Spinner /></div>}><MapPinPicker latitude={a.latitude} longitude={a.longitude} onChange={onPin} /></Suspense>
    <div className="seg" role="radiogroup" aria-label="نوع العنوان">{LABELS.map((l) => <button type="button" key={l} role="radio" aria-checked={a.label === l} className={a.label === l ? 'active' : ''} onClick={() => setA({ ...a, label: l })}>{l}</button>)}</div>
    <div className="form-grid">
      <Field label="المنطقة" error={errors.area}>{areas.length
        ? <select value={a.areaId} onChange={set('areaId')}><option value="">اختار المنطقة</option>
          {Object.entries(areas.reduce((acc, x) => { (acc[x.city] ||= []).push(x); return acc; }, {})).map(([city, list]) => <optgroup key={city} label={city}>{list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}
        </select>
        : <input value={a.area} onChange={set('area')} placeholder="مدينة نصر" />}</Field>
      <Field label="الشارع" error={errors.street}><input value={a.street} onChange={set('street')} placeholder="شارع مكرم عبيد" /></Field>
      <Field label="رقم العمارة"><input value={a.building} onChange={set('building')} /></Field>
      <Field label="الدور"><input value={a.floor} onChange={set('floor')} inputMode="numeric" /></Field>
      <Field label="الشقة"><input value={a.apartment} onChange={set('apartment')} /></Field>
      <Field label="رقم الموبايل" error={errors.phone}><input value={a.phone} onChange={set('phone')} inputMode="tel" dir="ltr" placeholder="01xxxxxxxxx" /></Field>
      <Field label="علامة مميزة" className="span-2"><input value={a.landmark} onChange={set('landmark')} placeholder="جنب صيدلية...، قدام بنك..." /></Field>
    </div>
    <Toggle checked={a.isDefault} onChange={(v) => setA({ ...a, isDefault: v })} label="خليه العنوان الأساسي" />
    <div className="dialog-actions">
      {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>رجوع</button>}
      <button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} {submitText}</button>
    </div>
  </form>;
}
