import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ArrowLeft } from 'lucide-react';
import { catalogApi } from '../services/api';
import { useArea } from '../context/AppProviders';
import { Img, Logo, Spinner } from './ui';
import { money } from '../lib/format';

/** Header search with instant suggestions (restaurants + dishes) and keyboard navigation. */
export default function SearchBox() {
  const navigate = useNavigate();
  const { area } = useArea();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState({ restaurants: [], dishes: [] });
  const [active, setActive] = useState(-1);
  const wrap = useRef(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults({ restaurants: [], dishes: [] }); return; }
    setBusy(true);
    const t = setTimeout(() => {
      catalogApi.search(term, area?.id).then((r) => { setResults({ restaurants: r.restaurants.slice(0, 4), dishes: r.dishes.slice(0, 5) }); setActive(-1); })
        .catch(() => {}).finally(() => setBusy(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q, area?.id]);
  useEffect(() => {
    const close = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const items = [
    ...results.restaurants.map((r) => ({ key: `r${r.id}`, to: `/r/${r.id}`, render: () => <><Logo restaurant={r} size={34} /><span><b>{r.name}</b><small>{r.category}{!r.isOpen ? '، مقفول دلوقتي' : ''}</small></span></> })),
    ...results.dishes.map((d) => ({ key: `d${d.id}`, to: `/r/${d.restaurantId}`, render: () => <><Img src={d.imageUrl} alt="" className="sb-thumb" /><span><b>{d.name}</b><small>{d.restaurantName}</small></span><em>{money(d.price)}</em></> })),
  ];
  const go = (to) => { setOpen(false); setQ(''); navigate(to); };
  const submit = (e) => {
    e.preventDefault();
    if (active >= 0 && items[active]) return go(items[active].to);
    if (q.trim()) go(`/search?q=${encodeURIComponent(q.trim())}`);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(items.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(-1, i - 1)); }
    else if (e.key === 'Escape') setOpen(false);
  };
  const showPanel = open && q.trim().length >= 2;

  return <form className="header-search hide-sm" role="search" onSubmit={submit} ref={wrap}>
    {busy ? <Spinner size={18} /> : <Search size={18} aria-hidden="true" />}
    <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
      placeholder="دوّر على محل أو أكلة" aria-label="بحث" role="combobox" aria-expanded={showPanel} aria-controls="search-suggestions" aria-autocomplete="list" />
    {showPanel && <div className="sb-panel" id="search-suggestions" role="listbox">
      {results.restaurants.length > 0 && <h4>مطاعم</h4>}
      {items.slice(0, results.restaurants.length).map((it, i) => <button type="button" role="option" aria-selected={active === i} key={it.key} className={`sb-item ${active === i ? 'active' : ''}`} onMouseEnter={() => setActive(i)} onClick={() => go(it.to)}>{it.render()}</button>)}
      {results.dishes.length > 0 && <h4>أكلات</h4>}
      {items.slice(results.restaurants.length).map((it, j) => { const i = j + results.restaurants.length; return <button type="button" role="option" aria-selected={active === i} key={it.key} className={`sb-item ${active === i ? 'active' : ''}`} onMouseEnter={() => setActive(i)} onClick={() => go(it.to)}>{it.render()}</button>; })}
      {!busy && !items.length && <p className="sb-empty">مفيش نتايج لـ «{q}»</p>}
      <button type="submit" className="sb-all">كل نتايج «{q}» <ArrowLeft size={15} /></button>
    </div>}
  </form>;
}
