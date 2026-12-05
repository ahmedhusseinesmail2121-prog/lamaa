import { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { LocateFixed, MapPin } from 'lucide-react';
import { Spinner } from './ui';

const CAIRO = [30.5876, 31.0105]; // default view: Shebin El Kom, Menoufia

/** Free reverse geocoding with OpenStreetMap Nominatim (max ~1 request/second, so it's debounced). */
async function reverseGeocode(lat, lng, signal) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=ar&zoom=18&addressdetails=1`;
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('geocode');
  const j = await res.json();
  const a = j.address || {};
  return {
    street: a.road || a.pedestrian || a.residential || '',
    building: a.house_number || '',
    district: a.suburb || a.neighbourhood || a.city_district || a.quarter || '',
    // Every place name Nominatim returned, most specific first; the form matches them against the delivery areas.
    places: [a.neighbourhood, a.suburb, a.quarter, a.city_district, a.district, a.town, a.village, a.city, a.county, a.state_district].filter(Boolean),
    label: [a.road, a.suburb || a.neighbourhood, a.city || a.town || a.state].filter(Boolean).join('، ') || j.display_name || '',
  };
}

function CenterWatcher({ onMove }) {
  const map = useMapEvents({ moveend: () => { const c = map.getCenter(); onMove(+c.lat.toFixed(6), +c.lng.toFixed(6)); } });
  return null;
}
function Recenter({ target }) {
  const map = useMap();
  useEffect(() => { if (target) map.setView(target, Math.max(map.getZoom(), 17)); }, [map, target]);
  return null;
}

/**
 * Talabat-style picker: the pin stays in the middle, the customer moves the map under it.
 * Calls onChange({ latitude, longitude, street?, building?, district?, label }).
 */
export default function MapPinPicker({ latitude, longitude, onChange }) {
  const start = latitude != null && longitude != null ? [Number(latitude), Number(longitude)] : null;
  const [target, setTarget] = useState(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef(); const abort = useRef();
  const touched = useRef(!!start);

  const handleMove = (lat, lng) => {
    if (!touched.current) return; // ignore the initial default view
    clearTimeout(timer.current); abort.current?.abort();
    onChange({ latitude: lat, longitude: lng });
    timer.current = setTimeout(async () => {
      const ctrl = new AbortController(); abort.current = ctrl; setBusy(true);
      try { const r = await reverseGeocode(lat, lng, ctrl.signal); setLabel(r.label); onChange({ latitude: lat, longitude: lng, ...r }); }
      catch { /* address stays as typed */ } finally { setBusy(false); }
    }, 900);
  };

  const locate = () => {
    if (!navigator.geolocation) return setError('المتصفح ده مش بيدعم تحديد الموقع.');
    setLocating(true); setError('');
    navigator.geolocation.getCurrentPosition(
      (p) => { touched.current = true; setTarget([p.coords.latitude, p.coords.longitude]); setLocating(false); },
      () => { setLocating(false); setError('مقدرناش نحدد موقعك. حرّك الخريطة وحط الدبوس على بيتك.'); },
      { enableHighAccuracy: true, timeout: 15000 });
  };

  useEffect(() => () => { clearTimeout(timer.current); abort.current?.abort(); }, []);

  return <div className="pin-picker">
    <div className="pin-map" onPointerDown={() => { touched.current = true; }} onWheel={() => { touched.current = true; }}>
      <MapContainer center={start || CAIRO} zoom={start ? 17 : 12} scrollWheelZoom style={{ height: '100%', width: '100%' }} attributionControl>
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; OpenStreetMap' />
        <CenterWatcher onMove={handleMove} />
        <Recenter target={target} />
      </MapContainer>
      <span className="pin-center" aria-hidden="true"><MapPin size={34} strokeWidth={2.4} /></span>
      <button type="button" className="pin-locate" onClick={locate} disabled={locating} aria-label="موقعي الحالي">{locating ? <Spinner /> : <LocateFixed size={18} />}</button>
    </div>
    <p className="pin-label">{busy ? <><Spinner /> بنجيب العنوان…</> : latitude != null ? (label || 'المكان اتحدد. حرّك الخريطة لو محتاج تظبطه.') : 'حرّك الخريطة وحط الدبوس على مكانك بالظبط، أو دوس على زرار موقعي.'}</p>
    {error && <small className="field-error">{error}</small>}
  </div>;
}
