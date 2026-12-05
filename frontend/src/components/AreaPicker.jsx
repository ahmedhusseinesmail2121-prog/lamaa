import { useEffect, useMemo, useState } from 'react';
import { MapPin, Search, Check, ChevronDown } from 'lucide-react';
import { Modal } from './ui';
import { useArea, useAuth } from '../context/AppProviders';
import { meApi } from '../services/api';

/** Header chip: "التوصيل إلى <area>". */
export function AreaChip({ compact }) {
  const { area, openPicker } = useArea();
  return <button className={`area-chip ${area ? '' : 'is-empty'}`} onClick={openPicker} aria-label={area ? `التوصيل إلى ${area.name}، غيّر المنطقة` : 'اختار منطقة التوصيل'}>
    <MapPin size={17} aria-hidden="true" />
    <span>{!compact && <small>التوصيل إلى</small>}<b>{area?.name || 'اختار منطقتك'}</b></span>
    <ChevronDown size={15} aria-hidden="true" />
  </button>;
}

export default function AreaPicker() {
  const { area, areas, setArea, pickerOpen, closePicker } = useArea();
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [saved, setSaved] = useState([]);
  useEffect(() => {
    if (!pickerOpen) return;
    setQ('');
    if (user?.role === 'Customer') meApi.addresses().then((rows) => setSaved(rows.filter((x) => x.areaId))).catch(() => {});
  }, [pickerOpen, user?.id]);
  const grouped = useMemo(() => {
    const term = q.trim();
    const list = term ? areas.filter((a) => a.name.includes(term) || a.city.includes(term)) : areas;
    return list.reduce((acc, a) => { (acc[a.city] ||= []).push(a); return acc; }, {});
  }, [areas, q]);
  if (!pickerOpen) return null;
  const choose = (a) => { setArea(a); closePicker(); };

  return <Modal title="هنوصّل فين؟" onClose={closePicker} size="sm">
    <p className="muted" style={{ marginBottom: 12 }}>اختار منطقتك عشان نوريك المطاعم اللي بتوصلها ورسوم التوصيل الصح.</p>
    {saved.length > 0 && <div className="area-saved">
      {saved.map((a) => <button key={a.id} className={`choice ${area?.id === a.areaId ? 'active' : ''}`} onClick={() => choose({ id: a.areaId, name: a.area, city: '' })}>
        <MapPin size={18} /><span><b>{a.label}</b><small>{a.fullAddress}</small></span></button>)}
    </div>}
    <div className="menu-search" style={{ marginBottom: 10 }}><Search size={17} aria-hidden="true" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر على منطقتك" aria-label="بحث عن منطقة" autoFocus /></div>
    <div className="area-list">
      {Object.keys(grouped).length === 0 ? <p className="muted center">مش لاقيين «{q}». جرّب اسم تاني.</p>
        : Object.entries(grouped).map(([city, list]) => <section key={city}>
          <h4>{city}</h4>
          {list.map((a) => <button key={a.id} className={area?.id === a.id ? 'active' : ''} onClick={() => choose(a)}>{a.name}{area?.id === a.id && <Check size={16} />}</button>)}
        </section>)}
    </div>
  </Modal>;
}
