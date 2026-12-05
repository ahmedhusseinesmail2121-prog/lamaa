import { STORE_TYPES } from '../../lib/storeTypes';
import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { LayoutDashboard, ClipboardList, Store, Bike, Users, Landmark, Wallet, TicketPercent, ShoppingBag, TrendingUp, XCircle, Plus, Pencil, Power, Zap, Eye, Clock3, MapPinned, Download, Banknote, ShieldCheck, ScrollText, LifeBuoy, Handshake, SlidersHorizontal, Image as ImageIcon, Megaphone, ChartColumn } from 'lucide-react';
import DashboardLayout, { PageHeader } from '../../layouts/DashboardLayout';
import { adminApi, couponsApi, deliveryApi, errorMessage, financeApi, managementApi } from '../../services/api';
import { useAuth, useDialog, useToast } from '../../context/AppProviders';
import { Badge, BarChart, EmptyState, ErrorState, Field, Modal, PageLoader, Spinner, StatCard, StatusBadge, Tabs, Toggle, useAsync, ImageUpload } from '../../components/ui';
import { downloadCsv } from '../../lib/csv';
import MapPinPicker from '../../components/MapPinPicker';
import CashRequests from '../../components/CashRequests';
import { ApplicationsPage, BannersPage, BroadcastPage, IssuesPage, PlatformSettingsPage, ReportsPage } from './AdminExtras';
import { OPEN_STATUSES, STATUS, dateOnly, dateTime, money, num, PAYMENT, rating, timeAgo } from '../../lib/format';

const ROLE = { Customer: 'عميل', Restaurant: 'مطعم', Courier: 'مندوب', Admin: 'أدمن' };

/* ------------------------------------------------------------------ Overview */
function Overview() {
  const [days, setDays] = useState(14);
  const { data, loading, error, reload } = useAsync(() => adminApi.dashboard(days), [days]);
  if (loading) return <PageLoader />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const c = data.counts;
  return <>
    <PageHeader title="نظرة عامة" sub="أرقام التشغيل والإيراد." actions={<div className="seg">{[7, 14, 30].map((d) => <button key={d} className={days === d ? 'active' : ''} onClick={() => setDays(d)}>{num(d)} يوم</button>)}</div>} />
    <div className="stats">
      <StatCard label="طلبات النهارده" value={num(data.today.orders)} icon={ShoppingBag} sub={`إيراد ${money(data.today.revenue)}`} />
      <StatCard label={`قيمة الطلبات (${num(days)} يوم)`} value={money(data.period.gmv)} icon={TrendingUp} sub={`${num(data.period.delivered)} طلب اتوصل`} />
      <StatCard label="إيراد لَمّة" value={money(data.period.revenue)} icon={Landmark} sub="عمولة + رسوم توصيل" />
      <StatCard label="نسبة الإلغاء" value={`${num(data.period.cancellationRate)}%`} icon={XCircle} sub={`${num(data.period.cancelled)} طلب`} />
      <StatCard label="جاهزة من غير مندوب" value={num(data.readyWithoutCourier)} icon={Bike} tone={data.readyWithoutCourier ? 'chili' : undefined} sub={`${num(c.couriersOnShift)} من ${num(c.couriers)} مندوب في الوردية`} />
      <StatCard label="محتاج مراجعة" value={num(c.pendingTopUps + c.pendingSettlements)} icon={Wallet} sub={`${num(c.pendingTopUps)} شحن، ${num(c.pendingSettlements)} تسوية`} />
    </div>
    <div className="grid-2">
      <section className="panel"><h2>الطلبات يوم بيوم</h2><BarChart data={data.series} valueKey="orders" format={num} labelFormat={dateOnly} /></section>
      <section className="panel"><h2>الطلبات المفتوحة دلوقتي</h2>
        {!data.openByStatus.length ? <p className="muted">مفيش طلبات مفتوحة.</p>
          : <ul className="list-plain">{OPEN_STATUSES.map((s) => { const n = data.openByStatus.find((x) => x.status === s)?.count; return n ? <li key={s}><StatusBadge status={s} /><b>{num(n)}</b></li> : null; })}</ul>}
        <Link to="/admin/orders" className="link">افتح الطلبات</Link>
      </section>
    </div>
    <div className="grid-2" style={{ marginTop: 16 }}>
      <section className="panel"><h2>أعلى المطاعم مبيعًا</h2>
        {!data.topRestaurants.length ? <p className="muted">لسه مفيش طلبات متوصلة.</p>
          : <ul className="list-plain">{data.topRestaurants.map((r) => <li key={r.restaurantId}><span>{r.name}</span><span className="muted">{num(r.orders)} طلب، {money(r.gmv)}</span></li>)}</ul>}
      </section>
      <section className="panel"><h2>المنصة</h2><ul className="list-plain">
        <li><span>العملاء</span><b>{num(c.customers)}</b></li>
        <li><span>المطاعم المفعّلة</span><b>{num(c.restaurants)}</b></li>
        <li><span>فاتحة دلوقتي</span><b>{num(c.openRestaurants)}</b></li>
        <li><span>المندوبين</span><b>{num(c.couriers)}</b></li>
      </ul></section>
    </div>
  </>;
}

/* ------------------------------------------------------------------ Orders & dispatch */
function AssignModal({ order, onClose, onDone }) {
  const toast = useToast();
  const { data, loading } = useAsync(() => deliveryApi.couriers(), []);
  const [busy, setBusy] = useState(false);
  const run = async (fn) => { setBusy(true); try { const r = await fn(); toast.success(`الطلب اتسند لـ ${r.courierName}`); onDone(); onClose(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); } };
  return <Modal title={`تعيين مندوب للطلب ${order.orderNumber}`} onClose={onClose}>
    <button className="btn btn-primary btn-block" disabled={busy} onClick={() => run(() => deliveryApi.autoAssign(order.id))}><Zap size={16} /> عيّن تلقائي (الأقل انشغالًا ثم الأقرب)</button>
    <h3 style={{ margin: '18px 0 10px', fontSize: 15 }}>أو اختار بنفسك</h3>
    {loading ? <PageLoader /> : !data.length ? <p className="muted">مفيش مندوبين. ضيف مندوب من صفحة المندوبين.</p>
      : <div className="choice-list">{data.map((c) => <button key={c.id} className="choice" disabled={busy} onClick={() => run(() => deliveryApi.assign(order.id, c.id))}>
        <Bike size={18} /><span><b>{c.fullName} {c.isOnShift ? <Badge tone="herb">في الوردية</Badge> : <Badge>برّه الوردية</Badge>}</b><small>{num(c.activeOrders)} طلب شغال، {num(c.deliveredToday)} اتوصل النهارده</small></span></button>)}</div>}
  </Modal>;
}

function OrdersPage() {
  const toast = useToast();
  const dialog = useDialog();
  const [filters, setFilters] = useState({ scope: 'open', status: '', q: '' });
  const [q, setQ] = useState('');
  const [assigning, setAssigning] = useState(null);
  const query = { scope: filters.scope || undefined, status: filters.status || undefined, q: filters.q || undefined };
  const { data, loading, error, reload, setData } = useAsync(() => managementApi.orders({ ...query, take: 100 }), [filters]);
  useEffect(() => { const t = setTimeout(() => setFilters((f) => ({ ...f, q })), 400); return () => clearTimeout(t); }, [q]);
  const cancel = async (o) => {
    const note = await dialog.prompt({ title: `إلغاء ${o.orderNumber}`, message: 'لو مدفوع من المحفظة هيترجع للعميل تلقائيًا.', label: 'السبب', required: true, confirmText: 'ألغِ الطلب', danger: true });
    if (!note) return;
    try { await managementApi.updateOrderStatus(o.id, 'Cancelled', note); toast.success('الطلب اتلغى'); reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  return <>
    <PageHeader title="الطلبات" sub="تابع كل الطلبات وعيّن المندوبين." actions={<>
      <button className="btn btn-ghost btn-sm" disabled={!data?.length} onClick={() => downloadCsv(`lamma-orders-${new Date().toISOString().slice(0, 10)}.csv`, [
        { label: 'رقم الطلب', value: (o) => o.orderNumber }, { label: 'التاريخ', value: (o) => new Date(o.createdAtUtc).toLocaleString('ar-EG') },
        { label: 'المطعم', value: (o) => o.restaurant.name }, { label: 'العميل', value: (o) => o.customerName }, { label: 'الموبايل', value: (o) => o.customerPhone },
        { label: 'الحالة', value: (o) => STATUS[o.status]?.short || o.status }, { label: 'الدفع', value: (o) => PAYMENT[o.paymentMethod] },
        { label: 'الأكل', value: (o) => o.subtotal }, { label: 'الخصم', value: (o) => o.discountAmount }, { label: 'التوصيل', value: (o) => o.deliveryFee },
        { label: 'الإجمالي', value: (o) => o.total }, { label: 'صافي المطعم', value: (o) => o.restaurantPayoutAmount }, { label: 'عمولة لَمّة', value: (o) => o.platformCommissionAmount },
        { label: 'المندوب', value: (o) => o.courier?.fullName || '' },
      ], data)}><Download size={15} /> تصدير CSV</button>
      <button className="btn btn-ghost btn-sm" onClick={reload}>تحديث</button></>} />
    <div className="toolbar">
      <div className="seg" style={{ margin: 0 }}>{[['open', 'المفتوحة'], ['today', 'النهارده'], ['', 'الكل']].map(([v, l]) => <button key={v} className={filters.scope === v ? 'active' : ''} onClick={() => setFilters({ ...filters, scope: v })}>{l}</button>)}</div>
      <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} aria-label="الحالة"><option value="">كل الحالات</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.short}</option>)}</select>
      <input className="grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="رقم الطلب أو اسم/موبايل العميل" aria-label="بحث" />
    </div>
    {loading && !data ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} />
      : <div className="table-wrap"><table className="table"><thead><tr><th>الطلب</th><th>المطعم</th><th>العميل</th><th>الإجمالي</th><th>الحالة</th><th>المندوب</th><th></th></tr></thead>
        <tbody>{data.map((o) => { const assignable = ['Accepted', 'Preparing', 'ReadyForPickup'].includes(o.status); return <tr key={o.id}>
          <td><span dir="ltr" className="num">{o.orderNumber}</span><small>{timeAgo(o.createdAtUtc)}</small></td>
          <td>{o.restaurant.name}</td>
          <td>{o.customerName}<small dir="ltr">{o.customerPhone}</small></td>
          <td className="num">{money(o.total)}<small>{PAYMENT[o.paymentMethod]}</small></td>
          <td><StatusBadge status={o.status} short />{o.cancellationReason && <small>{o.cancellationReason}</small>}</td>
          <td>{o.courier ? o.courier.fullName : assignable ? <span className={o.status === 'ReadyForPickup' ? 'elapsed-late' : 'muted'}>محتاج مندوب</span> : '—'}</td>
          <td><div className="cell-actions">
            {assignable && <button className="btn btn-ghost btn-sm" onClick={() => setAssigning(o)}><Bike size={15} /> {o.courier ? 'غيّر' : 'عيّن'}</button>}
            {!['Delivered', 'Cancelled', 'OutForDelivery'].includes(o.status) && <button className="btn btn-danger-ghost btn-sm" onClick={() => cancel(o)}>ألغِ</button>}
          </div></td></tr>; })}
          {!data.length && <tr><td colSpan={7} className="table-empty">مفيش طلبات بالفلاتر دي</td></tr>}</tbody></table></div>}
    {data?.length >= 100 && data.length % 100 === 0 && <LoadMore load={() => ((skip) => managementApi.orders({ ...query, take: 100, skip }))(data.length)} onMore={(rows) => setData((d) => [...d, ...rows])} />}
    {assigning && <AssignModal order={assigning} onClose={() => setAssigning(null)} onDone={reload} />}
  </>;
}

/* ------------------------------------------------------------------ Restaurants */
const emptyRestaurant = { storeType: 'Restaurant', name: '', nameEn: '', category: '', description: '', address: '', phone: '', imageUrl: '', logoUrl: '', deliveryFee: 15, deliveryMinutes: 30, minOrderAmount: 0, isFeatured: false, ownerFullName: '', ownerEmail: '', ownerPassword: '' };

function RestaurantsPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => managementApi.myRestaurants(), []);
  const [creating, setCreating] = useState(null);
  const [busy, setBusy] = useState(false);
  const patch = async (r, body) => { try { await adminApi.updateRestaurant(r.id, body); reload(); } catch (e) { toast.error(errorMessage(e)); } };
  const dialog = useDialog();
  const editCommission = async (r) => {
    const v = await dialog.prompt({ title: `عمولة ${r.name}`, message: 'النسبة اللي لَمّة بتاخدها من قيمة الأكل بعد الخصم. بتطبق على الطلبات الجديدة بس.', label: 'العمولة %', defaultValue: String(+(Number(r.commissionRate ?? 0.05) * 100).toFixed(2)), required: true, confirmText: 'احفظ' });
    if (v === null) return;
    const pct = Number(v);
    if (!Number.isFinite(pct) || pct < 0 || pct > 50) return toast.error('اكتب نسبة من 0 لـ 50');
    await patch(r, { commissionRate: pct / 100 }); toast.success('اتحفظت العمولة');
  };
  const create = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const f = creating;
      await managementApi.createRestaurant({ ...f, deliveryFee: Number(f.deliveryFee), deliveryMinutes: Number(f.deliveryMinutes), minOrderAmount: Number(f.minOrderAmount), ownerEmail: f.ownerEmail || null });
      toast.success(`${f.name} اتضاف`); setCreating(null); reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  const set = (k) => (e) => setCreating({ ...creating, [k]: e.target.value });
  return <>
    <PageHeader title="المحلات" sub="مطاعم وصيدليات وسوبر ماركت ومطابخ بيتي. فعّل أو أوقف أي محل، واختار المميز للصفحة الرئيسية." actions={<button className="btn btn-primary btn-sm" onClick={() => setCreating(emptyRestaurant)}><Plus size={16} /> محل جديد</button>} />
    {loading ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} />
      : <div className="table-wrap"><table className="table"><thead><tr><th>المحل</th><th>المسؤول</th><th>التقييم</th><th>الأصناف</th><th>العمولة</th><th>الحالة</th><th>ظاهر</th><th>مميز</th><th></th></tr></thead>
        <tbody>{data.map((r) => <tr key={r.id}>
          <td><b>{r.name}</b><small>{r.category}</small><select className="inline-select" aria-label={`نوع ${r.name}`} value={r.storeType || 'Restaurant'} onChange={(e) => patch(r, { storeType: e.target.value })}>{Object.values(STORE_TYPES).map((t) => <option key={t.value} value={t.value}>{t.one}</option>)}</select></td>
          <td>{r.owner ? <>{r.owner.fullName}<small dir="ltr">{r.owner.email}</small></> : <span className="muted">مفيش</span>}</td>
          <td className="num">{r.ratingCount ? `${rating(r.rating)} (${num(r.ratingCount)})` : '—'}</td>
          <td className="num">{num(r.productsCount)}</td>
          <td><button className="link-btn" onClick={() => editCommission(r)}>{num(+(Number(r.commissionRate ?? 0.05) * 100).toFixed(2))}%</button></td>
          <td>{r.isOpen ? <Badge tone="herb">فاتح</Badge> : <Badge>مقفول</Badge>}</td>
          <td><Toggle checked={r.isActive} onChange={(v) => patch(r, { isActive: v })} /></td>
          <td><Toggle checked={r.isFeatured} onChange={(v) => patch(r, { isFeatured: v })} /></td>
          <td><div className="cell-actions"><Link className="btn btn-ghost btn-sm" to="/restaurant" onClick={() => localStorage.setItem('lamma_restaurant_id', r.id)}><Pencil size={15} /> إدارة المنيو</Link></div></td>
        </tr>)}</tbody></table></div>}
    {creating && <Modal title="محل جديد" onClose={() => setCreating(null)} size="lg">
      <form className="form-grid" onSubmit={create}>
        <Field label="نوع المحل"><select value={creating.storeType} onChange={set('storeType')}>{Object.values(STORE_TYPES).map((t) => <option key={t.value} value={t.value}>{t.one}</option>)}</select></Field>
        <Field label="الاسم"><input required value={creating.name} onChange={set('name')} /></Field>
        <Field label="التصنيف"><input value={creating.category} onChange={set('category')} placeholder="برجر" /></Field>
        <Field label="العنوان"><input value={creating.address} onChange={set('address')} /></Field>
        <Field label="التليفون"><input value={creating.phone} onChange={set('phone')} dir="ltr" /></Field>
        <Field label="وصف قصير" className="span-2"><input value={creating.description} onChange={set('description')} /></Field>
        <Field label="رسوم التوصيل"><input type="number" min="0" value={creating.deliveryFee} onChange={set('deliveryFee')} /></Field>
        <Field label="وقت التوصيل (دقيقة)"><input type="number" min="5" value={creating.deliveryMinutes} onChange={set('deliveryMinutes')} /></Field>
        <Field label="الحد الأدنى للطلب"><input type="number" min="0" value={creating.minOrderAmount} onChange={set('minOrderAmount')} /></Field>
        <div className="check-row"><Toggle checked={creating.isFeatured} onChange={(v) => setCreating({ ...creating, isFeatured: v })} label="مميز" /></div>
        <div className="span-2"><ImageUpload value={creating.imageUrl} onChange={(u) => setCreating({ ...creating, imageUrl: u })} label="صورة الغلاف" aspect="wide" /></div>
        <h3 className="span-2" style={{ fontSize: 15, marginTop: 6 }}>حساب صاحب المطعم (اختياري)</h3>
        <Field label="الاسم"><input value={creating.ownerFullName} onChange={set('ownerFullName')} /></Field>
        <Field label="البريد الإلكتروني"><input type="email" value={creating.ownerEmail} onChange={set('ownerEmail')} dir="ltr" /></Field>
        <Field label="كلمة المرور" hint="10 حروف على الأقل"><input type="text" value={creating.ownerPassword} onChange={set('ownerPassword')} dir="ltr" minLength={creating.ownerEmail ? 10 : undefined} /></Field>
        <div className="span-2 dialog-actions"><button type="button" className="btn btn-ghost" onClick={() => setCreating(null)}>رجوع</button><button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} ضيف المطعم</button></div>
      </form>
    </Modal>}
  </>;
}

/* ------------------------------------------------------------------ Couriers */
function CouriersPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => deliveryApi.couriers(), []);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const create = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await deliveryApi.createCourier(form); toast.success('اتضاف المندوب'); setForm(null); reload(); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  return <>
    <PageHeader title="المندوبين" actions={<button className="btn btn-primary btn-sm" onClick={() => setForm({ fullName: '', email: '', phone: '', password: '' })}><Plus size={16} /> مندوب جديد</button>} />
    {loading ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} /> : !data.length ? <EmptyState icon="bike" title="مفيش مندوبين لسه" />
      : <div className="table-wrap"><table className="table"><thead><tr><th>المندوب</th><th>الموبايل</th><th>الوردية</th><th>شغال على</th><th>اتوصل النهارده</th><th>آخر موقع</th></tr></thead>
        <tbody>{data.map((c) => <tr key={c.id}><td><b>{c.fullName}</b><small dir="ltr">{c.email}</small></td><td dir="ltr" className="num">{c.phoneNumber || '—'}</td>
          <td>{c.isOnShift ? <Badge tone="herb">في الوردية</Badge> : <Badge>برّه</Badge>}</td><td className="num">{num(c.activeOrders)}</td><td className="num">{num(c.deliveredToday)}</td><td>{c.lastLocationAtUtc ? timeAgo(c.lastLocationAtUtc) : '—'}</td></tr>)}</tbody></table></div>}
    {form && <Modal title="مندوب جديد" onClose={() => setForm(null)} size="sm"><form className="form-narrow" onSubmit={create}>
      <Field label="الاسم"><input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
      <Field label="البريد الإلكتروني"><input required type="email" dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
      <Field label="الموبايل"><input dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
      <Field label="كلمة المرور" hint="10 حروف على الأقل. ابعتها للمندوب."><input required minLength={10} dir="ltr" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
      <button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} ضيف المندوب</button>
    </form></Modal>}
  </>;
}

/* ------------------------------------------------------------------ Courier cash */
function CashPage() {
  const toast = useToast();
  const dialog = useDialog();
  const { data, loading, error, reload } = useAsync(() => deliveryApi.cash(), []);
  const record = async (c) => {
    const v = await dialog.prompt({ title: `استلام كاش من ${c.fullName}`, message: `معاه دلوقتي ${money(c.balance)}.`, label: 'المبلغ المستلم', defaultValue: c.balance > 0 ? String(c.balance) : '', required: true, confirmText: 'سجّل الاستلام' });
    if (!v) return;
    try { await deliveryApi.recordHandover(c.id, { amount: Number(v) }); toast.success('اتسجل الاستلام'); reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const total = (data || []).reduce((s, c) => s + Math.max(0, c.balance), 0);
  return <>
    <PageHeader title="كاش المندوبين" sub="الفلوس اللي المندوبين حصّلوها من طلبات الكاش، وسلّموا منها كام للإدارة." />
    <div className="stats"><StatCard label="كاش لسه مع المندوبين" value={money(total)} icon={Banknote} tone={total > 0 ? 'chili' : undefined} /></div>
    <CashRequests load={() => deliveryApi.pendingHandovers()} decide={(id, accept) => deliveryApi.decideHandover(id, accept)} onChange={reload} />
    {loading ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} />
      : <div className="table-wrap"><table className="table"><thead><tr><th>المندوب</th><th>حصّل</th><th>سلّم</th><th>معاه دلوقتي</th><th>أرباحه</th><th>آخر تسليم</th><th></th></tr></thead>
        <tbody>{data.map((c) => <tr key={c.id}><td><b>{c.fullName}</b><small dir="ltr">{c.phoneNumber}</small></td><td className="num">{money(c.collected)}</td><td className="num">{money(c.handedOver)}</td>
          <td className="num"><b className={c.balance > 0 ? 'elapsed-late' : ''}>{money(c.balance)}</b></td><td className="num">{money(c.earned)}</td><td>{c.lastHandoverAtUtc ? timeAgo(c.lastHandoverAtUtc) : '—'}</td>
          <td><div className="cell-actions"><button className="btn btn-ghost btn-sm" onClick={() => record(c)}>استلمت كاش</button></div></td></tr>)}
          {!data.length && <tr><td colSpan={7} className="table-empty">مفيش مندوبين</td></tr>}</tbody></table></div>}
  </>;
}

/* ------------------------------------------------------------------ Users */
function UsersPage() {
  const toast = useToast();
  const dialog = useDialog();
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => { const t = setTimeout(() => setTerm(q), 400); return () => clearTimeout(t); }, [q]);
  const { data, loading, error, reload, setData } = useAsync(() => adminApi.users({ role: role || undefined, q: term || undefined, take: 100 }), [role, term]);
  const toggle = async (u, isActive) => {
    if (!isActive && !await dialog.confirm({ title: `توقف حساب ${u.fullName}؟`, message: 'مش هيقدر يسجّل دخول لحد ما تفعّله تاني.', confirmText: 'أوقف الحساب', danger: true })) return;
    try { await adminApi.setUserActive(u.id, isActive); reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  return <>
    <PageHeader title="المستخدمين" />
    <div className="toolbar">
      <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="الدور"><option value="">كل الأدوار</option>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <input className="grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="الاسم أو البريد أو الموبايل" aria-label="بحث" />
    </div>
    {loading && !data ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} />
      : <div className="table-wrap"><table className="table"><thead><tr><th>الاسم</th><th>الدور</th><th>الموبايل</th><th>الطلبات</th><th>آخر دخول</th><th>مفعّل</th></tr></thead>
        <tbody>{data.map((u) => <tr key={u.id}><td><b>{u.fullName}</b><small dir="ltr">{u.email}</small></td><td>{ROLE[u.role] || u.role}</td><td dir="ltr" className="num">{u.phoneNumber || '—'}</td><td className="num">{num(u.ordersCount)}</td><td>{u.lastLoginAtUtc ? timeAgo(u.lastLoginAtUtc) : '—'}</td>
          <td><Toggle checked={u.isActive} onChange={(v) => toggle(u, v)} /></td></tr>)}
          {!data.length && <tr><td colSpan={6} className="table-empty">مفيش نتايج</td></tr>}</tbody></table></div>}
    {data?.length >= 100 && data.length % 100 === 0 && <LoadMore load={() => ((skip) => adminApi.users({ role: role || undefined, q: term || undefined, take: 100, skip }))(data.length)} onMore={(rows) => setData((d) => [...d, ...rows])} />}
  </>;
}

/* ------------------------------------------------------------------ Finance */
function FinancePage() {
  const toast = useToast();
  const dialog = useDialog();
  const [status, setStatus] = useState('Pending');
  const overview = useAsync(() => financeApi.overview(), []);
  const list = useAsync(() => financeApi.settlements(status ? { status } : {}), [status]);
  const delivered = useAsync(() => managementApi.orders({ status: 'Delivered', take: 200 }), []);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const pay = async (s) => {
    const ref = await dialog.prompt({ title: `تسجيل دفع ${money(s.amount)} لـ ${s.beneficiary}`, label: 'رقم التحويل أو الإيصال (اختياري)', confirmText: 'سجّل الدفع' });
    if (ref === null) return;
    try { await financeApi.markPaid(s.id, { paymentReference: ref }); toast.success('اتسجل الدفع'); list.reload(); overview.reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const create = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await financeApi.createSettlement({ ...form, amount: Number(form.amount) }); toast.success('اتسجلت المستحقات'); setForm(null); list.reload(); overview.reload(); }
    catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  const o = overview.data;
  return <>
    <PageHeader title="المالية والتسويات" sub="آخر 30 يوم. التسويات سجلات إدارية للدفع اللي بيتم برّه النظام." actions={<button className="btn btn-primary btn-sm" onClick={() => setForm({ orderId: '', settlementType: 'Restaurant', amount: '', notes: '' })}><Plus size={16} /> مستحقات جديدة</button>} />
    {o && <div className="stats">
      <StatCard label="مبيعات الأكل" value={money(o.grossProductSales)} sub={`${num(o.orderCount)} طلب اتوصل`} icon={ShoppingBag} />
      <StatCard label="إيراد لَمّة" value={money(o.platformGrossRevenue)} sub={`عمولة ${money(o.platformCommission)} + توصيل ${money(o.deliveryRevenue)}`} icon={Landmark} />
      <StatCard label="مستحقات المطاعم" value={money(o.restaurantPayouts)} sub={`معلّق ${money(o.pendingRestaurantSettlements)}`} icon={Store} />
      <StatCard label="اتدفع" value={money(o.paidSettlements)} icon={Wallet} />
    </div>}
    <Tabs value={status} onChange={setStatus} tabs={[{ value: 'Pending', label: 'معلّقة' }, { value: 'Paid', label: 'مدفوعة' }, { value: '', label: 'الكل' }]} />
    {list.loading && !list.data ? <PageLoader /> : <div className="table-wrap"><table className="table"><thead><tr><th>الطلب</th><th>النوع</th><th>المستفيد</th><th>المبلغ</th><th>الحالة</th><th></th></tr></thead>
      <tbody>{(list.data || []).map((s) => <tr key={s.id}><td dir="ltr" className="num">{s.orderNumber}</td><td>{s.settlementType === 'Restaurant' ? 'مطعم' : 'مندوب'}</td><td>{s.beneficiary}</td><td className="num">{money(s.amount)}</td>
        <td>{s.status === 'Paid' ? <><Badge tone="herb">مدفوعة</Badge><small>{dateTime(s.paidAtUtc)} {s.paymentReference}</small></> : <Badge tone="saffron">معلّقة</Badge>}</td>
        <td><div className="cell-actions">{s.status === 'Pending' && <button className="btn btn-ghost btn-sm" onClick={() => pay(s)}>سجّل الدفع</button>}</div></td></tr>)}
        {!list.data?.length && <tr><td colSpan={6} className="table-empty">مفيش تسويات هنا</td></tr>}</tbody></table></div>}
    {form && <Modal title="مستحقات جديدة" onClose={() => setForm(null)} size="sm"><form className="form-narrow" onSubmit={create}>
      <Field label="الطلب"><select required value={form.orderId} onChange={(e) => { const ord = delivered.data?.find((x) => x.id === e.target.value); setForm({ ...form, orderId: e.target.value, amount: form.settlementType === 'Restaurant' ? ord?.restaurantPayoutAmount ?? '' : form.amount }); }}>
        <option value="">اختار طلب اتوصل</option>{(delivered.data || []).map((x) => <option key={x.id} value={x.id}>{x.orderNumber}، {x.restaurant.name}، {money(x.total)}</option>)}</select></Field>
      <Field label="لمين؟"><select value={form.settlementType} onChange={(e) => { const ord = delivered.data?.find((x) => x.id === form.orderId); setForm({ ...form, settlementType: e.target.value, amount: e.target.value === 'Restaurant' ? ord?.restaurantPayoutAmount ?? '' : '' }); }}><option value="Restaurant">المطعم</option><option value="Courier">المندوب</option></select></Field>
      <Field label="المبلغ" hint={form.settlementType === 'Restaurant' ? 'بيتحسب تلقائي من الطلب' : 'حسب اتفاقك مع المندوب'}><input required type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} readOnly={form.settlementType === 'Restaurant'} /></Field>
      <Field label="ملاحظات"><input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
      <button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} سجّل المستحقات</button>
    </form></Modal>}
  </>;
}

/* ------------------------------------------------------------------ Wallet top-ups */
function TopUpsPage() {
  const toast = useToast();
  const dialog = useDialog();
  const [status, setStatus] = useState('Pending');
  const { data, loading, reload } = useAsync(() => financeApi.topUpRequests(status ? { status } : {}), [status]);
  const [proof, setProof] = useState(null);
  const view = async (t) => { try { setProof({ t, url: await financeApi.topUpProof(t.id) }); } catch (e) { toast.error(errorMessage(e)); } };
  const review = async (t, decision) => {
    const note = await dialog.prompt(decision === 'Approve'
      ? { title: `إضافة ${money(t.amount)} لمحفظة ${t.customer}`, message: 'اتأكد إن التحويل وصل فعلًا بنفس المبلغ ورقم العملية.', label: 'ملاحظة للعميل (اختياري)', confirmText: 'وافق وضيف الرصيد' }
      : { title: 'رفض طلب الشحن', label: 'سبب الرفض (هيوصل للعميل)', required: true, confirmText: 'ارفض', danger: true });
    if (note === null) return;
    try { await financeApi.reviewTopUp(t.id, { decision, adminNote: note }); toast.success(decision === 'Approve' ? 'الرصيد اتضاف' : 'الطلب اترفض'); setProof(null); reload(); }
    catch (e) { toast.error(errorMessage(e)); }
  };
  return <>
    <PageHeader title="شحن المحافظ" sub="راجع صورة التحويل ورقم العملية قبل الموافقة. الموافقة بتضيف الرصيد مرة واحدة بس." />
    <Tabs value={status} onChange={setStatus} tabs={[{ value: 'Pending', label: 'محتاجة مراجعة' }, { value: 'Approved', label: 'اتقبلت' }, { value: 'Rejected', label: 'اترفضت' }]} />
    {loading ? <PageLoader /> : <div className="table-wrap"><table className="table"><thead><tr><th>العميل</th><th>المبلغ</th><th>رقم العملية</th><th>الوقت</th><th></th></tr></thead>
      <tbody>{data.map((t) => <tr key={t.id}><td><b>{t.customer}</b><small dir="ltr">{t.email}</small></td><td className="num">{money(t.amount)}</td><td dir="ltr" className="num">{t.transferReference}</td><td>{timeAgo(t.createdAtUtc)}{t.adminNote && <small>{t.adminNote}</small>}</td>
        <td><div className="cell-actions"><button className="btn btn-ghost btn-sm" onClick={() => view(t)}><Eye size={15} /> الإثبات</button>
          {t.status === 'Pending' && <><button className="btn btn-primary btn-sm" onClick={() => review(t, 'Approve')}>وافق</button><button className="btn btn-danger-ghost btn-sm" onClick={() => review(t, 'Reject')}>ارفض</button></>}</div></td></tr>)}
        {!data.length && <tr><td colSpan={5} className="table-empty">مفيش طلبات</td></tr>}</tbody></table></div>}
    {proof && <Modal title={`إثبات تحويل ${money(proof.t.amount)}`} onClose={() => setProof(null)} size="lg"
      footer={proof.t.status === 'Pending' && <div className="dialog-actions" style={{ margin: 0 }}><button className="btn btn-danger-ghost" onClick={() => review(proof.t, 'Reject')}>ارفض</button><button className="btn btn-primary" onClick={() => review(proof.t, 'Approve')}>وافق وضيف الرصيد</button></div>}>
      <p className="muted" style={{ marginBottom: 10 }}>رقم العملية: <b dir="ltr">{proof.t.transferReference}</b></p>
      <img src={proof.url} alt="صورة إثبات التحويل" className="proof-img" />
    </Modal>}
  </>;
}

/* ------------------------------------------------------------------ Coupons */
const local = (d) => { const x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const emptyCoupon = () => ({ code: '', description: '', discountType: 'Percentage', discountValue: 10, maxDiscountAmount: 50, minOrderAmount: 0, startsAtUtc: local(Date.now()), expiresAtUtc: local(Date.now() + 30 * 864e5), usageLimit: '', perUserLimit: 1, firstOrderOnly: false, isActive: true, isPublic: true, restaurantId: '' });

function CouponsPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => Promise.all([couponsApi.list(), managementApi.myRestaurants()]), []);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  if (loading) return <PageLoader />;
  if (error || !data) return <ErrorState message={error} onRetry={reload} />;
  const [coupons, restaurants] = data;
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    const p = { ...form, code: form.code.trim().toUpperCase(), discountValue: Number(form.discountValue), minOrderAmount: Number(form.minOrderAmount), maxDiscountAmount: form.discountType === 'Percentage' ? Number(form.maxDiscountAmount) : null,
      startsAtUtc: new Date(form.startsAtUtc).toISOString(), expiresAtUtc: new Date(form.expiresAtUtc).toISOString(), usageLimit: form.usageLimit ? Number(form.usageLimit) : null, perUserLimit: Number(form.perUserLimit), restaurantId: form.restaurantId || null };
    try { form.id ? await couponsApi.update(form.id, p) : await couponsApi.create(p); toast.success('اتحفظ الكوبون'); setForm(null); reload(); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  const toggleActive = async (c) => {
    try { c.isActive ? await couponsApi.deactivate(c.id) : await couponsApi.update(c.id, { ...c, isActive: true }); reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const now = Date.now();
  return <>
    <PageHeader title="الكوبونات والعروض" sub="الكوبونات العامة بتظهر للعملاء في الرئيسية وصفحة المطعم." actions={<button className="btn btn-primary btn-sm" onClick={() => setForm(emptyCoupon())}><Plus size={16} /> كوبون جديد</button>} />
    {!coupons.length ? <EmptyState icon="ticket" title="مفيش كوبونات" /> : coupons.map((c) => { const expired = new Date(c.expiresAtUtc).getTime() < now; return <article key={c.id} className="coupon-card">
      <span className="coupon-code" dir="ltr">{c.code}</span>
      <div><b>{c.description || (c.discountType === 'Percentage' ? `خصم ${num(c.discountValue)}% لحد ${money(c.maxDiscountAmount)}` : `خصم ${money(c.discountValue)}`)}</b>
        <small>{c.restaurantName || 'كل المطاعم'}، استُخدم {num(c.usageCount)}{c.usageLimit ? ` من ${num(c.usageLimit)}` : ''} مرة، لحد {dateOnly(c.expiresAtUtc)}{c.firstOrderOnly ? '، لأول طلب' : ''}</small>
        <span>{!c.isActive ? <Badge>متوقف</Badge> : expired ? <Badge tone="chili">انتهى</Badge> : <Badge tone="herb">شغال</Badge>} {c.isPublic && <Badge tone="saffron">ظاهر للعملاء</Badge>}</span></div>
      <div className="cell-actions"><button className="icon-btn" aria-label="تعديل" onClick={() => setForm({ ...c, startsAtUtc: local(c.startsAtUtc), expiresAtUtc: local(c.expiresAtUtc), usageLimit: c.usageLimit ?? '', maxDiscountAmount: c.maxDiscountAmount ?? 50, restaurantId: c.restaurantId || '', description: c.description || '' })}><Pencil size={17} /></button>
        <button className="icon-btn" aria-label={c.isActive ? 'إيقاف' : 'تفعيل'} onClick={() => toggleActive(c)}><Power size={17} /></button></div>
    </article>; })}
    {form && <Modal title={form.id ? 'تعديل كوبون' : 'كوبون جديد'} onClose={() => setForm(null)} size="lg"><form className="form-grid" onSubmit={save}>
      <Field label="الكود" hint="حروف إنجليزي وأرقام"><input required maxLength={40} dir="ltr" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></Field>
      <Field label="النص اللي يظهر للعميل"><input maxLength={160} value={form.description} onChange={set('description')} placeholder="خصم 20% على أول طلب" /></Field>
      <Field label="نوع الخصم"><select value={form.discountType} onChange={set('discountType')}><option value="Percentage">نسبة %</option><option value="Fixed">مبلغ ثابت</option></select></Field>
      <Field label={form.discountType === 'Percentage' ? 'النسبة %' : 'المبلغ'}><input required type="number" min="0.01" max={form.discountType === 'Percentage' ? 100 : undefined} step="0.01" value={form.discountValue} onChange={set('discountValue')} /></Field>
      {form.discountType === 'Percentage' && <Field label="أقصى خصم (جنيه)"><input required type="number" min="1" value={form.maxDiscountAmount} onChange={set('maxDiscountAmount')} /></Field>}
      <Field label="أقل قيمة للطلب"><input type="number" min="0" value={form.minOrderAmount} onChange={set('minOrderAmount')} /></Field>
      <Field label="المطعم"><select value={form.restaurantId} onChange={set('restaurantId')}><option value="">كل المطاعم</option>{restaurants.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      <Field label="يبدأ"><input required type="datetime-local" value={form.startsAtUtc} onChange={set('startsAtUtc')} /></Field>
      <Field label="ينتهي"><input required type="datetime-local" value={form.expiresAtUtc} onChange={set('expiresAtUtc')} /></Field>
      <Field label="إجمالي مرات الاستخدام" hint="فاضي = من غير حد"><input type="number" min="1" value={form.usageLimit} onChange={set('usageLimit')} /></Field>
      <Field label="مرات لكل عميل"><input required type="number" min="1" max="100" value={form.perUserLimit} onChange={set('perUserLimit')} /></Field>
      <div className="span-2 check-row">
        <Toggle checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} label="شغال" />
        <Toggle checked={form.isPublic} onChange={(v) => setForm({ ...form, isPublic: v })} label="يظهر للعملاء" />
        <Toggle checked={form.firstOrderOnly} onChange={(v) => setForm({ ...form, firstOrderOnly: v })} label="لأول طلب بس" />
      </div>
      <div className="span-2 dialog-actions"><button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>رجوع</button><button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} احفظ الكوبون</button></div>
    </form></Modal>}
  </>;
}

/* ------------------------------------------------------------------ Delivery areas */
function AreasPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => adminApi.areas(), []);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const payload = { name: form.name, city: form.city, isActive: form.isActive, sortOrder: Number(form.sortOrder) || 0 };
      if (form.latitude != null && form.longitude != null) { payload.latitude = form.latitude; payload.longitude = form.longitude; }
      form.id ? await adminApi.updateArea(form.id, payload) : await adminApi.createArea(payload);
      toast.success('اتحفظت المنطقة'); setForm(null); reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  const toggle = async (a, isActive) => { try { await adminApi.updateArea(a.id, { name: a.name, city: a.city, isActive, sortOrder: a.sortOrder }); reload(); } catch (e) { toast.error(errorMessage(e)); } };
  const cities = [...new Set((data || []).map((a) => a.city))];
  return <>
    <PageHeader title="مناطق التوصيل" sub="العملاء بيختاروا منطقتهم من القائمة دي، والمطاعم بتحدد بتوصل لأنهي منطقة منها." actions={<button className="btn btn-primary btn-sm" onClick={() => setForm({ name: '', city: cities[0] || 'المنوفية', isActive: true, sortOrder: 0 })}><Plus size={16} /> منطقة جديدة</button>} />
    {loading ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} />
      : <div className="table-wrap"><table className="table"><thead><tr><th>المنطقة</th><th>المدينة</th><th>مطاعم بتوصلها</th><th>عناوين عملاء</th><th>ظاهرة</th><th></th></tr></thead>
        <tbody>{data.map((a) => <tr key={a.id}><td><b>{a.name}</b>{a.latitude == null && <small className="muted">من غير موقع على الخريطة</small>}</td><td>{a.city}</td><td className="num">{num(a.restaurants)}</td><td className="num">{num(a.addresses)}</td>
          <td><Toggle checked={a.isActive} onChange={(v) => toggle(a, v)} /></td>
          <td><div className="cell-actions"><button className="icon-btn" aria-label={`تعديل ${a.name}`} onClick={() => setForm(a)}><Pencil size={16} /></button></div></td></tr>)}
          {!data.length && <tr><td colSpan={6} className="table-empty">مفيش مناطق</td></tr>}</tbody></table></div>}
    {form && <Modal title={form.id ? 'تعديل منطقة' : 'منطقة جديدة'} onClose={() => setForm(null)} size="sm"><form className="form-narrow" onSubmit={save}>
      <Field label="اسم المنطقة"><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مدينة نصر" /></Field>
      <Field label="المدينة"><input required list="cities" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /><datalist id="cities">{cities.map((c) => <option key={c} value={c} />)}</datalist></Field>
      <div className="field"><span>مركز المنطقة على الخريطة</span>
        <MapPinPicker latitude={form.latitude} longitude={form.longitude} onChange={(p) => setForm((f) => ({ ...f, latitude: p.latitude, longitude: p.longitude }))} />
        <small className="hint">حرّك الخريطة وحط الدبوس في نص المنطقة. العميل لما يحدد مكانه بيتختار له أقرب منطقة تلقائي.</small></div>
      <Field label="الترتيب" hint="الأصغر يظهر الأول جوه المدينة"><input type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} /></Field>
      <Toggle checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} label="ظاهرة للعملاء" />
      <button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} احفظ المنطقة</button>
    </form></Modal>}
  </>;
}

/* ------------------------------------------------------------------ Admin accounts & audit */
const PERMS = [['orders', 'الطلبات والتوصيل'], ['finance', 'المالية'], ['catalog', 'المطاعم والمناطق'], ['users', 'المستخدمين'], ['marketing', 'التسويق']];

function AdminsPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => adminApi.admins(), []);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const toggle = (list, p) => (list.includes(p) ? list.filter((x) => x !== p) : [...list, p]);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      form.id ? await adminApi.setAdminPermissions(form.id, form.permissions) : await adminApi.createAdmin(form);
      toast.success('اتحفظ'); setForm(null); reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  return <>
    <PageHeader title="حسابات الإدارة" sub="كل موظف يشوف الجزء الخاص بشغله بس. المدير العام بيشوف كل حاجة." actions={<button className="btn btn-primary btn-sm" onClick={() => setForm({ fullName: '', email: '', password: '', permissions: ['orders'] })}><Plus size={16} /> موظف جديد</button>} />
    {loading ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} />
      : <div className="table-wrap"><table className="table"><thead><tr><th>الاسم</th><th>الصلاحيات</th><th>آخر دخول</th><th></th></tr></thead>
        <tbody>{data.map((a) => <tr key={a.id}><td><b>{a.fullName}</b><small dir="ltr">{a.email}</small></td>
          <td>{a.isSuperAdmin ? <Badge tone="chili">مدير عام</Badge> : a.permissions.map((p) => <Badge key={p}>{PERMS.find((x) => x[0] === p)?.[1] || p}</Badge>)}</td>
          <td>{a.lastLoginAtUtc ? timeAgo(a.lastLoginAtUtc) : '—'}</td>
          <td><div className="cell-actions">{!a.isSuperAdmin && <button className="btn btn-ghost btn-sm" onClick={() => setForm({ id: a.id, fullName: a.fullName, permissions: a.permissions })}><Pencil size={15} /> الصلاحيات</button>}</div></td></tr>)}</tbody></table></div>}
    {form && <Modal title={form.id ? `صلاحيات ${form.fullName}` : 'موظف إدارة جديد'} onClose={() => setForm(null)} size="sm"><form className="form-narrow" onSubmit={save}>
      {!form.id && <>
        <Field label="الاسم"><input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
        <Field label="البريد"><input required type="email" dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="كلمة المرور" hint="10 حروف على الأقل"><input required type="password" autoComplete="new-password" minLength={10} dir="ltr" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
      </>}
      <fieldset className="option-group" style={{ marginTop: 0 }}><legend><b>الصلاحيات</b></legend>
        {PERMS.map(([k, l]) => <label key={k} className={`option-row ${form.permissions.includes(k) ? 'active' : ''}`}><input type="checkbox" checked={form.permissions.includes(k)} onChange={() => setForm({ ...form, permissions: toggle(form.permissions, k) })} /><span>{l}</span></label>)}
      </fieldset>
      <button className="btn btn-primary" disabled={busy || !form.permissions.length}>{busy && <Spinner />} احفظ</button>
    </form></Modal>}
  </>;
}

function AuditPage() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => { setTerm(q); setPage(1); }, 400); return () => clearTimeout(t); }, [q]);
  const { data, loading, error, reload } = useAsync(() => adminApi.audit({ q: term || undefined, page }), [term, page]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return <>
    <PageHeader title="سجل العمليات" sub="كل تعديل بيعمله أي حد من الإدارة أو المطاعم بيتسجل هنا." />
    <div className="toolbar"><input className="grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="اسم المستخدم أو المسار" aria-label="بحث" /></div>
    {loading && !data ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} /> : <>
      <div className="table-wrap"><table className="table"><thead><tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>المسار</th><th>IP</th></tr></thead>
        <tbody>{data.items.map((a) => <tr key={a.id}><td className="num">{dateTime(a.createdAtUtc)}</td><td>{a.userName}<small>{ROLE[a.role] || a.role}</small></td><td><Badge tone={a.method === 'DELETE' ? 'chili' : 'info'}>{a.method}</Badge></td><td dir="ltr" className="num">{a.path}</td><td dir="ltr" className="num">{a.ip}</td></tr>)}
          {!data.items.length && <tr><td colSpan={5} className="table-empty">مفيش عمليات</td></tr>}</tbody></table></div>
      <Pager page={page} pages={pages} onChange={setPage} />
    </>}
  </>;
}

export function Pager({ page, pages, onChange }) {
  if (pages <= 1) return null;
  return <nav className="pager" aria-label="الصفحات"><button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>السابق</button><span>صفحة {num(page)} من {num(pages)}</span><button className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>التالي</button></nav>;
}

function LoadMore({ load, onMore }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (done) return null;
  const more = async () => { setBusy(true); try { const rows = await load(); onMore(rows); if (rows.length < 100) setDone(true); } finally { setBusy(false); } };
  return <div className="load-more"><button className="btn btn-ghost" onClick={more} disabled={busy}>{busy && <Spinner />} اعرض أكتر</button></div>;
}

export default function AdminPortal() {
  const { can, user } = useAuth();
  const isSuper = user?.isSuperAdmin ?? !user?.permissions?.length;
  const [counts, setCounts] = useState({});
  useEffect(() => { adminApi.dashboard(1).then((d) => setCounts({ ready: d.readyWithoutCourier, topups: d.counts.pendingTopUps })).catch(() => {}); }, []);
  const nav = [
    { to: '/admin', label: 'نظرة عامة', icon: LayoutDashboard, end: true },
    can('orders') && { to: '/admin/orders', label: 'الطلبات', icon: ClipboardList, badge: counts.ready || null },
    can('catalog') && { to: '/admin/restaurants', label: 'المطاعم', icon: Store },
    can('orders') && { to: '/admin/issues', label: 'بلاغات العملاء', icon: LifeBuoy },
    can('catalog') && { to: '/admin/applications', label: 'طلبات الانضمام', icon: Handshake },
    can('orders') && { to: '/admin/couriers', label: 'المندوبين', icon: Bike },
    can('finance') && { to: '/admin/cash', label: 'كاش المندوبين', icon: Banknote },
    can('catalog') && { to: '/admin/areas', label: 'مناطق التوصيل', icon: MapPinned },
    can('users') && { to: '/admin/users', label: 'المستخدمين', icon: Users },
    can('finance') && { to: '/admin/finance', label: 'المالية', icon: Landmark },
    can('finance') && { to: '/admin/topups', label: 'شحن المحافظ', icon: Wallet, badge: counts.topups || null },
    can('finance') && { to: '/admin/reports', label: 'التقارير', icon: ChartColumn },
    can('marketing') && { to: '/admin/coupons', label: 'الكوبونات', icon: TicketPercent },
    can('marketing') && { to: '/admin/banners', label: 'البانرات', icon: ImageIcon },
    can('marketing') && { to: '/admin/broadcast', label: 'إشعار جماعي', icon: Megaphone },
    can('finance') && { to: '/admin/settings', label: 'إعدادات المنصة', icon: SlidersHorizontal },
    isSuper && { to: '/admin/admins', label: 'حسابات الإدارة', icon: ShieldCheck },
    isSuper && { to: '/admin/audit', label: 'سجل العمليات', icon: ScrollText },
  ].filter(Boolean);
  return <Routes><Route element={<DashboardLayout title="الإدارة" nav={nav} headerExtra={<span className="muted hide-sm"><Clock3 size={15} style={{ verticalAlign: -2 }} /> {new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</span>} />}>
    <Route index element={<Overview />} />
    <Route path="orders" element={<Guard perm="orders"><OrdersPage /></Guard>} />
    <Route path="restaurants" element={<Guard perm="catalog"><RestaurantsPage /></Guard>} />
    <Route path="couriers" element={<Guard perm="orders"><CouriersPage /></Guard>} />
    <Route path="areas" element={<Guard perm="catalog"><AreasPage /></Guard>} />
    <Route path="cash" element={<Guard perm="finance"><CashPage /></Guard>} />
    <Route path="admins" element={<Guard perm="super"><AdminsPage /></Guard>} />
    <Route path="audit" element={<Guard perm="super"><AuditPage /></Guard>} />
    <Route path="users" element={<Guard perm="users"><UsersPage /></Guard>} />
    <Route path="finance" element={<Guard perm="finance"><FinancePage /></Guard>} />
    <Route path="topups" element={<Guard perm="finance"><TopUpsPage /></Guard>} />
    <Route path="coupons" element={<Guard perm="marketing"><CouponsPage /></Guard>} />
    <Route path="issues" element={<Guard perm="orders"><IssuesPage /></Guard>} />
    <Route path="applications" element={<Guard perm="catalog"><ApplicationsPage /></Guard>} />
    <Route path="reports" element={<Guard perm="finance"><ReportsPage /></Guard>} />
    <Route path="banners" element={<Guard perm="marketing"><BannersPage /></Guard>} />
    <Route path="broadcast" element={<Guard perm="marketing"><BroadcastPage /></Guard>} />
    <Route path="settings" element={<Guard perm="finance"><PlatformSettingsPage /></Guard>} />
  </Route></Routes>;
}

/** Mirrors the sidebar permissions so a staff member can't open a section by typing its URL. */
function Guard({ perm, children }) {
  const { can, user } = useAuth();
  const isSuper = user?.isSuperAdmin ?? !user?.permissions?.length;
  const allowed = perm === 'super' ? isSuper : can(perm);
  return allowed ? children : <Navigate to="/admin" replace />;
}
