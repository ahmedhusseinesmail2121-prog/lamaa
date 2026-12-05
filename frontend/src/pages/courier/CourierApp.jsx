import { useEffect, useRef, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Bike, History, Phone, Navigation, Store, MapPin, Radio, CheckCircle2, PackageCheck, Wallet, Timer } from 'lucide-react';
import DashboardLayout, { PageHeader } from '../../layouts/DashboardLayout';
import { deliveryApi, errorMessage } from '../../services/api';
import { useDialog, useToast } from '../../context/AppProviders';
import { EmptyState, ErrorState, PageLoader, StatCard, StatusBadge, Toggle, useAsync } from '../../components/ui';
import PushToggle from '../../components/PushToggle';
import CourierCash from '../../components/CourierCash';
import { dateTime, money, num, PAYMENT } from '../../lib/format';

const mapsLink = (lat, lng, text) => lat != null && lng != null
  ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text || '')}`;

function useLocationSharing() {
  const watchRef = useRef(null);
  const lastSent = useRef(0);
  const [orderId, setOrderId] = useState('');
  const [error, setError] = useState('');
  const optedOut = useRef(new Set()); // orders the courier stopped sharing on (or where permission failed): don't auto-resume
  const stop = () => { if (watchRef.current !== null) navigator.geolocation?.clearWatch(watchRef.current); watchRef.current = null; setOrderId(''); };
  const stopManually = (id) => { optedOut.current.add(id); stop(); };
  /** Resumes sharing after a reload or tab change, unless the courier opted out. */
  const resume = (id) => { if (watchRef.current === null && !optedOut.current.has(id)) start(id); };
  const start = (id) => {
    if (!navigator.geolocation) return setError('المتصفح ده مش بيدعم تحديد الموقع.');
    optedOut.current.delete(id);
    stop(); setError('');
    watchRef.current = navigator.geolocation.watchPosition(async (pos) => {
      if (Date.now() - lastSent.current < 5000) return;
      lastSent.current = Date.now();
      try { await deliveryApi.updateLocation({ orderId: id, latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracyMeters: pos.coords.accuracy }); }
      catch (e) { setError(errorMessage(e)); }
    }, () => { stopManually(id); setError('مفيش إذن للموقع. فعّله من إعدادات المتصفح.'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 3000 });
    setOrderId(id);
  };
  useEffect(() => stop, []);
  return { sharingFor: orderId, start, stop, stopManually, resume, error };
}

function Countdown({ until }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  return <b className={left < 30 ? 'elapsed-late' : ''}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b>;
}

function Job({ o, onStatus, onOffer, busy, sharing }) {
  const live = o.status === 'OutForDelivery';
  const cash = o.paymentMethod === 'CashOnDelivery' && o.paymentStatus !== 'Paid';
  const offer = o.courierAssignmentStatus === 'Pending';
  if (offer) return <article className="job is-offer">
    <div className="job-head"><b>طلب جديد مستنيك</b><span className="offer-timer"><Timer size={16} /> <Countdown until={o.courierAssignmentExpiresAtUtc} /></span></div>
    <div className="job-legs">
      <div className="leg leg-pick"><span className="leg-dot"><Store size={15} /></span><div><small>استلم من</small><b>{o.restaurant.name}</b><small>{o.restaurant.address}</small></div><span /></div>
      <div className="leg leg-drop"><span className="leg-dot"><MapPin size={15} /></span><div><small>سلّم في</small><b>{o.deliveryAddress}</b></div><span /></div>
    </div>
    <div className="job-cash"><span>{cash ? 'هتحصّل كاش' : 'مدفوع أونلاين'}</span><span>{money(o.total)}</span></div>
    <div className="job-actions">
      <button className="btn btn-ghost" disabled={busy} onClick={() => onOffer(o, false)}>اعتذر</button>
      <button className="btn btn-primary" disabled={busy} onClick={() => onOffer(o, true)}>اقبل الطلب</button>
    </div>
  </article>;
  return <article className={`job ${live ? 'is-live' : ''}`}>
    <div className="job-head"><b dir="ltr">{o.orderNumber}</b><StatusBadge status={o.status} /></div>
    <div className="job-legs">
      <div className="leg leg-pick"><span className="leg-dot"><Store size={15} /></span><div><small>استلم من</small><b>{o.restaurant.name}</b><small>{o.restaurant.address}</small></div>
        <div className="leg-actions">{o.restaurant.phone && <a className="icon-btn" href={`tel:${o.restaurant.phone}`} aria-label="اتصل بالمطعم"><Phone size={18} /></a>}
          <a className="icon-btn" href={mapsLink(o.restaurant.latitude, o.restaurant.longitude, o.restaurant.address)} target="_blank" rel="noreferrer" aria-label="اتجاهات للمطعم"><Navigation size={18} /></a></div></div>
      <div className="leg leg-drop"><span className="leg-dot"><MapPin size={15} /></span><div><small>سلّم لـ</small><b>{o.customerName}</b><small>{o.deliveryAddress}</small></div>
        <div className="leg-actions"><a className="icon-btn" href={`tel:${o.customerPhone}`} aria-label="اتصل بالعميل"><Phone size={18} /></a>
          <a className="icon-btn" href={mapsLink(o.deliveryLatitude, o.deliveryLongitude, o.deliveryAddress)} target="_blank" rel="noreferrer" aria-label="اتجاهات للعميل"><Navigation size={18} /></a></div></div>
    </div>
    <p className="job-items">{o.items.map((i) => `${num(i.quantity)}× ${i.productName}${i.optionsSummary ? ` (${i.optionsSummary})` : ''}${i.note ? ` [${i.note}]` : ''}`).join('، ')}</p>
    {o.notes && <p className="job-items">ملاحظة: {o.notes}</p>}
    <div className="job-cash"><span>{cash ? 'حصّل من العميل' : PAYMENT[o.paymentMethod]}</span><span>{cash ? money(o.total) : 'مدفوع'}</span></div>
    {live && sharing.sharingFor === o.id && <p className="sharing"><Radio size={15} /> موقعك بيتشارك مع العميل</p>}
    <div className="job-actions">
      {['Accepted', 'Preparing'].includes(o.status) && <p className="muted">الطلب لسه بيتحضّر في المطعم. اتحرك ناحية المطعم.</p>}
      {o.status === 'ReadyForPickup' && <button className="btn btn-primary btn-lg" disabled={busy} onClick={() => onStatus(o, 'OutForDelivery')}><PackageCheck size={18} /> استلمت الطلب، يلا</button>}
      {live && <>
        <button className="btn btn-ghost" onClick={() => (sharing.sharingFor === o.id ? sharing.stopManually(o.id) : sharing.start(o.id))}><Radio size={16} /> {sharing.sharingFor === o.id ? 'وقّف المشاركة' : 'شارك موقعي'}</button>
        <a className="btn btn-ghost" href={mapsLink(o.deliveryLatitude, o.deliveryLongitude, o.deliveryAddress)} target="_blank" rel="noreferrer"><Navigation size={16} /> الخريطة</a>
        <button className="btn btn-primary btn-lg" disabled={busy} onClick={() => onStatus(o, 'Delivered')}><CheckCircle2 size={18} /> سلّمت الطلب</button>
      </>}
    </div>
  </article>;
}

function ActiveJobs() {
  const toast = useToast();
  const dialog = useDialog();
  const sharing = useLocationSharing();
  const me = useAsync(() => deliveryApi.me(), []);
  const jobs = useAsync(() => deliveryApi.myOrders('active'), []);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setInterval(() => jobs.reload(), 15000); return () => clearInterval(t); }, []);
  useEffect(() => { const live = jobs.data?.find((o) => o.status === 'OutForDelivery'); if (live) sharing.resume(live.id); }, [jobs.data]);

  const setShift = async (on) => {
    try { await deliveryApi.setShift(on); me.setData((m) => ({ ...m, isOnShift: on })); toast.success(on ? 'بدأت ورديتك. هتوصلك الطلبات هنا.' : 'خلصت الوردية'); }
    catch (e) { toast.error(errorMessage(e)); }
  };
  const onOffer = async (o, accept) => {
    setBusy(true);
    try { accept ? await deliveryApi.accept(o.id) : await deliveryApi.decline(o.id); toast.success(accept ? 'قبلت الطلب. اتحرك على المطعم.' : 'اعتذرت عن الطلب.'); jobs.reload(); me.reload(); }
    catch (e) { toast.error(errorMessage(e)); jobs.reload(); } finally { setBusy(false); }
  };
  const onStatus = async (o, status) => {
    let code;
    if (status === 'Delivered') {
      const cash = o.paymentMethod === 'CashOnDelivery';
      const message = cash ? `اتأكد إنك استلمت ${money(o.total)} كاش من العميل.` : 'الطلب مدفوع. سلّمه للعميل.';
      if (me.data?.requireDeliveryCode) {
        code = await dialog.prompt({ title: 'كود التسليم', message: `${message} اطلب من العميل الكود المكوّن من 4 أرقام الظاهر في صفحة طلبه.`, label: 'الكود', placeholder: '1234', required: true, confirmText: 'تأكيد التسليم' });
        if (!code) return;
      } else if (!await dialog.confirm({ title: 'تأكيد التسليم', message, confirmText: 'اتسلّم' })) return;
    }
    setBusy(true);
    try {
      await deliveryApi.updateStatus(o.id, status, code);
      if (status === 'OutForDelivery') sharing.start(o.id);
      if (status === 'Delivered') { sharing.stop(); toast.success('عاش! الطلب اتسلّم'); }
      jobs.reload(); me.reload();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };

  if (me.loading) return <PageLoader />;
  if (me.error) return <ErrorState message={me.error} onRetry={me.reload} />;
  const m = me.data;
  return <>
    <section className={`courier-shift ${m.isOnShift ? 'on' : ''}`}>
      <div><h2>{m.isOnShift ? 'إنت في الوردية' : 'إنت برّه الوردية'}</h2><p className="muted">{m.isOnShift ? 'الإدارة تقدر تبعتلك طلبات دلوقتي.' : 'ابدأ الوردية عشان يتبعتلك طلبات.'}</p></div>
      <Toggle checked={m.isOnShift} onChange={setShift} label={m.isOnShift ? 'شغال' : 'مش شغال'} />
    </section>
    <PushToggle hint="هيوصلك إشعار أول ما يتعرض عليك طلب." />
    <div className="stats">
      <StatCard label="طلبات شغالة" value={num(m.activeOrders)} icon={Bike} />
      <StatCard label="اتوصل النهارده" value={num(m.deliveredToday)} icon={CheckCircle2} />
      <StatCard label="أرباحك النهارده" value={money(m.earnedToday)} icon={Wallet} sub={`الإجمالي ${money(m.earnedTotal)}`} />
    </div>
    <CourierCash version={m.cashBalance} onChange={me.reload} />
    {sharing.error && <p className="error-box">{sharing.error}</p>}
    {jobs.loading && !jobs.data ? <PageLoader /> : !jobs.data?.length
      ? <EmptyState icon="bike" title="مفيش طلبات عليك دلوقتي">{m.isOnShift ? 'أول ما يتسند لك طلب هيظهر هنا وهيوصلك إشعار.' : 'ابدأ الوردية الأول.'}</EmptyState>
      : jobs.data.map((o) => <Job key={o.id} o={o} onStatus={onStatus} onOffer={onOffer} busy={busy} sharing={sharing} />)}
  </>;
}

function HistoryPage() {
  const { data, loading, error, reload } = useAsync(() => deliveryApi.myOrders('history'), []);
  if (loading) return <PageLoader />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return <>
    <PageHeader title="الطلبات اللي وصّلتها" />
    <div className="table-wrap"><table className="table"><thead><tr><th>الطلب</th><th>المطعم</th><th>العميل</th><th>الدفع</th><th>الإجمالي</th><th>اتسلّم</th></tr></thead>
      <tbody>{data.map((o) => <tr key={o.id}><td dir="ltr" className="num">{o.orderNumber}</td><td>{o.restaurant.name}</td><td>{o.customerName}</td><td>{PAYMENT[o.paymentMethod]}</td><td className="num">{money(o.total)}</td><td className="num">{o.status === 'Delivered' ? dateTime(o.deliveredAtUtc) : <StatusBadge status={o.status} short />}</td></tr>)}
        {!data.length && <tr><td colSpan={6} className="table-empty">لسه موصّلتش طلبات</td></tr>}</tbody></table></div>
  </>;
}

export default function CourierApp() {
  const nav = [
    { to: '/courier', label: 'طلباتي دلوقتي', icon: Bike, end: true },
    { to: '/courier/history', label: 'السجل', icon: History },
  ];
  return <Routes><Route element={<DashboardLayout title="المندوب" nav={nav} />}>
    <Route index element={<ActiveJobs />} />
    <Route path="history" element={<HistoryPage />} />
  </Route></Routes>;
}

