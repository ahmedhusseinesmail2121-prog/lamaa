import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, Star, X, ImagePlus, Loader2, RefreshCw, Utensils, SearchX, ReceiptText, Wallet, ShoppingBag, Heart, MapPin, Store, ClipboardList, Bike, TicketPercent, AlertTriangle, Inbox } from 'lucide-react';
import { STATUS, num } from '../lib/format';
import { cuisinePhoto } from '../lib/photos';
import { mediaUrl, managementApi, errorMessage } from '../services/api';

export function Modal({ title, onClose, children, size = 'md', footer }) {
  const ref = useRef(null);
  const titleId = useId();
  // Keep the latest onClose in a ref so the effect runs once per open (otherwise focus jumps to the first field on every keystroke).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && closeRef.current?.();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.querySelector('input,textarea,select,button:not(.modal-close)')?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, []);
  return createPortal(<div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
    <div className={`modal modal-${size}`} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}>
      <header className="modal-head"><h2 id={titleId}>{title}</h2><button className="icon-btn modal-close" aria-label="إغلاق" onClick={onClose}><X size={20} /></button></header>
      <div className="modal-body">{children}</div>
      {footer && <footer className="modal-foot">{footer}</footer>}
    </div>
  </div>, document.body);
}

/**
 * Image with graceful fallbacks: tries src, then fallbackSrc, then a neutral placeholder with an icon.
 * Fades in once loaded to avoid layout flashes.
 */
export function Img({ src, fallbackSrc, fallback, alt = '', className = '', ...rest }) {
  const sources = [src, fallbackSrc].filter(Boolean).map(mediaUrl);
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { setIndex(0); setLoaded(false); }, [src, fallbackSrc]);
  if (index >= sources.length) return fallback || <div className={`img-fallback ${className}`} role={alt ? 'img' : undefined} aria-label={alt || undefined}><Utensils aria-hidden="true" /></div>;
  return <img src={sources[index]} alt={alt} className={`${className} img-fade ${loaded ? 'is-loaded' : ''}`} loading="lazy" decoding="async"
    onLoad={() => setLoaded(true)} onError={() => { setLoaded(false); setIndex((i) => i + 1); }} {...rest} />;
}
/** Restaurant cover: falls back to a photo of its cuisine. */
export const CuisineImg = ({ category, ...p }) => <Img fallbackSrc={cuisinePhoto(category, 900)} {...p} />;

const PALETTE = ['#b4321d', '#2f5d50', '#7a4a1f', '#3b4a6b', '#7b2d4f', '#5b5f1f', '#1f5c6b', '#6b3b1f'];
/** Stable brand color for a store, derived from its name. */
export const colorFor = (name = '') => PALETTE[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length];
/** Professional initials badge used when a restaurant has no logo. */
export function Monogram({ name = '', size = 40, className = '' }) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  // Arabic letters join when placed together, so Arabic names get one letter; Latin names get two initials.
  const latin = /^[A-Za-z]/.test(words[0] || '');
  const letters = latin ? ((words[0]?.[0] || '') + (words[1]?.[0] || '')).toUpperCase() : (words[0]?.[0] || '؟');
  return <span className={`monogram ${className}`} style={{ width: size, height: size, fontSize: size * 0.38, background: colorFor(name) }} aria-hidden="true">{letters}</span>;
}
export const Logo = ({ restaurant, size = 40, className = '' }) => restaurant.logoUrl
  ? <Img src={restaurant.logoUrl} alt="" className={`logo-img ${className}`} style={{ width: size, height: size }} />
  : <Monogram name={restaurant.name} size={size} className={className} />;

const EMPTY_ICONS = { search: SearchX, receipt: ReceiptText, wallet: Wallet, star: Star, bag: ShoppingBag, heart: Heart, pin: MapPin, store: Store, menu: ClipboardList, bike: Bike, ticket: TicketPercent, inbox: Inbox };

export function Stars({ value = 0, size = 16, onChange }) {
  return <span className={`stars ${onChange ? 'stars-input' : ''}`} role={onChange ? 'radiogroup' : 'img'} aria-label={`${value} من 5`}>
    {[1, 2, 3, 4, 5].map((i) => onChange
      ? <button type="button" key={i} role="radio" aria-checked={value === i} aria-label={`${i} نجوم`} onClick={() => onChange(i)}><Star size={size} className={i <= value ? 'on' : ''} /></button>
      : <Star key={i} size={size} className={i <= Math.round(value) ? 'on' : ''} />)}
  </span>;
}

export function Stepper({ value, onChange, min = 0, max = 50, size = 'md' }) {
  return <div className={`stepper stepper-${size}`}>
    <button type="button" aria-label="زوّد" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}><Plus size={16} /></button>
    <output aria-live="polite">{num(value)}</output>
    <button type="button" aria-label="قلّل" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}><Minus size={16} /></button>
  </div>;
}

export const Spinner = ({ size = 18 }) => <Loader2 size={size} className="spin" aria-hidden="true" />;
export const Skeleton = ({ h = 16, w = '100%', r = 10, style }) => <span className="skeleton" style={{ height: h, width: w, borderRadius: r, ...style }} />;

export function PageLoader({ label = 'بنحمّل...' }) {
  return <div className="page-loader" role="status"><Spinner size={28} /><span>{label}</span></div>;
}

export function EmptyState({ icon = 'inbox', title, children, action }) {
  const Icon = EMPTY_ICONS[icon] || Inbox;
  return <div className="empty"><div className="empty-icon" aria-hidden="true"><Icon size={30} strokeWidth={1.6} /></div><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}

export function ErrorState({ message, onRetry }) {
  return <div className="empty empty-error"><div className="empty-icon" aria-hidden="true"><AlertTriangle size={30} strokeWidth={1.6} /></div><h3>مش قادرين نحمّل البيانات</h3><p>{message}</p>
    {onRetry && <button className="btn btn-ghost" onClick={onRetry}><RefreshCw size={16} /> جرّب تاني</button>}</div>;
}

export function StatusBadge({ status, short }) {
  const s = STATUS[status] || { label: status, short: status, tone: 'muted' };
  return <span className={`badge badge-${s.tone}`}>{short ? s.short : s.label}</span>;
}
export const Badge = ({ tone = 'muted', children }) => <span className={`badge badge-${tone}`}>{children}</span>;

export function Toggle({ checked, onChange, label, disabled }) {
  return <label className={`toggle ${disabled ? 'is-disabled' : ''}`}>
    <input type="checkbox" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    <span className="toggle-track" aria-hidden="true"><span /></span>
    {label && <span className="toggle-label">{label}</span>}
  </label>;
}

export function Field({ label, hint, error, children, className = '' }) {
  return <label className={`field ${error ? 'has-error' : ''} ${className}`}><span>{label}</span>{children}{error ? <small className="field-error">{error}</small> : hint && <small className="hint">{hint}</small>}</label>;
}

export function Tabs({ tabs, value, onChange }) {
  return <div className="tabs" role="tablist">{tabs.map((t) => <button key={t.value} role="tab" aria-selected={value === t.value} className={value === t.value ? 'active' : ''} onClick={() => onChange(t.value)}>
    {t.label}{t.count != null && <span className="tab-count">{num(t.count)}</span>}</button>)}</div>;
}

export function StatCard({ label, value, sub, icon: Icon, tone }) {
  return <article className={`stat ${tone ? `stat-${tone}` : ''}`}>
    <div className="stat-top"><span>{label}</span>{Icon && <Icon size={18} aria-hidden="true" />}</div>
    <b>{value}</b>{sub && <small>{sub}</small>}
  </article>;
}

/** Tiny dependency-free bar chart. */
export function BarChart({ data, valueKey, labelKey = 'date', format = (v) => v, height = 160, labelFormat }) {
  const max = Math.max(1, ...data.map((d) => Number(d[valueKey] || 0)));
  return <div className="bar-chart" style={{ height }} role="img" aria-label="رسم بياني">
    {data.map((d, i) => { const v = Number(d[valueKey] || 0); return <div className="bar-col" key={i} title={`${labelFormat ? labelFormat(d[labelKey]) : d[labelKey]}: ${format(v)}`}>
      <div className="bar" style={{ height: `${Math.max(2, (v / max) * 100)}%` }}><span className="bar-tip">{format(v)}</span></div>
      <small>{labelFormat ? labelFormat(d[labelKey]) : d[labelKey]}</small>
    </div>; })}
  </div>;
}

/** Uploads to the API and returns the public URL through onChange. */
export function ImageUpload({ value, onChange, label = 'الصورة', aspect = 'square' }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pick = async (file) => {
    if (!file) return;
    setBusy(true); setError('');
    try { const r = await managementApi.uploadImage(file); onChange(r.url); }
    catch (e) { setError(errorMessage(e, 'تعذر رفع الصورة')); }
    finally { setBusy(false); }
  };
  return <div className="field"><span>{label}</span>
    <div className={`upload upload-${aspect}`}>
      {value ? <Img src={value} alt="" /> : <div className="upload-empty"><ImagePlus size={22} /><small>JPG أو PNG أو WEBP حتى 4 ميجا</small></div>}
      <label className="upload-btn">{busy ? <Spinner /> : <ImagePlus size={16} />} {value ? 'تغيير' : 'رفع صورة'}
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => pick(e.target.files?.[0])} hidden /></label>
    </div>
    <input className="upload-url" value={value || ''} onChange={(e) => onChange(e.target.value)} placeholder="أو الصق رابط صورة https://..." dir="ltr" />
    {error && <small className="field-error">{error}</small>}
  </div>;
}

export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const latest = useRef(0);
  useEffect(() => () => { latest.current = -1; }, []);
  const run = async () => {
    const id = ++latest.current;
    setState((s) => ({ ...s, loading: true, error: '' }));
    try { const data = await fn(); if (latest.current === id) setState({ loading: false, data, error: '' }); return data; }
    catch (e) { if (latest.current === id) setState({ loading: false, data: null, error: errorMessage(e) }); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { run(); }, deps);
  return { ...state, reload: run, setData: (data) => setState((s) => ({ ...s, data: typeof data === 'function' ? data(s.data) : data })) };
}
