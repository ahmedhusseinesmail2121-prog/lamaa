import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { LayoutDashboard, ClipboardList, UtensilsCrossed, Star, Settings, TrendingUp, ShoppingBag, Clock3, XCircle, Plus, Pencil, Trash2, Phone, MessageSquareReply, Truck, Copy, X, Printer, Volume2, VolumeX, BellRing, Users, Landmark, FileUp, ChefHat } from 'lucide-react';
import DashboardLayout, { PageHeader } from '../../layouts/DashboardLayout';
import { catalogApi, connectNotifications, errorMessage, managementApi } from '../../services/api';
import { useDialog, useToast } from '../../context/AppProviders';
import { BarChart, EmptyState, ErrorState, Field, Img, ImageUpload, Modal, PageLoader, Spinner, StatCard, Stars, StatusBadge, Tabs, Toggle, useAsync } from '../../components/ui';
import PushToggle from '../../components/PushToggle';
import { FinancePage, MenuImport, TeamPage } from './RestaurantExtras';
import HomeFoodManage from './HomeFoodManage';
import { dateOnly, dateTime, money, num, rating, timeAgo, PAYMENT } from '../../lib/format';

const Ctx = createContext(null);

/** Short two-tone chime generated with WebAudio (no audio file needed). */
function playChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.frequency.value = freq; osc.type = 'sine';
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.35);
      osc.connect(gain).connect(ctx.destination); osc.start(ctx.currentTime + i * 0.18); osc.stop(ctx.currentTime + i * 0.18 + 0.4);
    });
  } catch { /* audio not available */ }
}

/** Listens for "new order" notifications: chime, browser notification, tab title badge. */
function useNewOrderAlerts(onNewOrder) {
  const [sound, setSound] = useState(() => localStorage.getItem('lamma_sound') !== 'off');
  const [permission, setPermission] = useState(() => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission));
  const [unseen, setUnseen] = useState(0);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  useEffect(() => {
    let connection; let alive = true;
    connectNotifications((item) => {
      if (!alive || item.type !== 'Order' || !item.title?.includes('طلب جديد')) return;
      if (soundRef.current) playChime();
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden)
        new Notification(item.title, { body: item.message, icon: '/icons/icon-192.png', tag: item.id });
      setUnseen((n) => n + 1);
      onNewOrder?.();
    }).then((c) => { connection = c; }).catch(() => {});
    return () => { alive = false; connection?.stop(); };
  }, []);
  useEffect(() => {
    const base = 'لوحة المطعم | لَمّة';
    document.title = unseen ? `(${unseen}) طلب جديد | لَمّة` : base;
    const clear = () => { if (!document.hidden) setUnseen(0); };
    document.addEventListener('visibilitychange', clear);
    return () => { document.removeEventListener('visibilitychange', clear); document.title = 'لَمّة | اطلب أكلك'; };
  }, [unseen]);
  const toggleSound = () => { const next = !sound; setSound(next); localStorage.setItem('lamma_sound', next ? 'on' : 'off'); if (next) playChime(); };
  const askPermission = async () => { if (typeof Notification !== 'undefined') setPermission(await Notification.requestPermission()); };
  return { sound, toggleSound, permission, askPermission };
}

function AlertControls({ alerts }) {
  return <>
    <button className="icon-btn" onClick={alerts.toggleSound} aria-label={alerts.sound ? 'اقفل صوت الطلبات الجديدة' : 'شغّل صوت الطلبات الجديدة'} title={alerts.sound ? 'صوت التنبيه شغال' : 'صوت التنبيه مقفول'}>{alerts.sound ? <Volume2 size={20} /> : <VolumeX size={20} />}</button>
    {alerts.permission === 'default' && <button className="btn btn-ghost btn-sm hide-sm" onClick={alerts.askPermission}><BellRing size={15} /> فعّل إشعارات المتصفح</button>}
  </>;
}

/** Opens a printable kitchen ticket for an order. */
function printTicket(order, restaurantName) {
  const w = window.open('', '_blank', 'width=380,height=640');
  if (!w) return;
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rows = order.items.map((i) => `<tr><td class="q">${i.quantity}×</td><td>${esc(i.productName)}${i.optionsSummary ? `<div class="o">${esc(i.optionsSummary)}</div>` : ''}${i.note ? `<div class="o">* ${esc(i.note)}</div>` : ''}</td></tr>`).join('');
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(order.orderNumber)}</title>
  <style>body{font-family:Tahoma,Arial,sans-serif;margin:16px;font-size:14px;color:#000}h1{font-size:18px;margin:0 0 4px}h2{font-size:22px;margin:8px 0}.m{color:#444;font-size:12px}
  table{width:100%;border-collapse:collapse;margin:10px 0}td{padding:6px 0;border-bottom:1px dashed #999;vertical-align:top}.q{width:40px;font-weight:bold;font-size:16px}.o{font-size:12px;color:#333}
  .n{border:2px solid #000;padding:8px;margin:8px 0;font-weight:bold}.t{display:flex;justify-content:space-between;font-weight:bold;font-size:16px;margin-top:8px}@media print{button{display:none}}</style></head>
  <body><h1>${esc(restaurantName)}</h1><div class="m">${new Date(order.createdAtUtc).toLocaleString('ar-EG')}</div>
  <h2 dir="ltr" style="text-align:right">#${esc(order.orderNumber.split('-').pop())}</h2><div class="m">${esc(order.orderNumber)}</div>
  <table>${rows}</table>${order.notes ? `<div class="n">ملاحظات: ${esc(order.notes)}</div>` : ''}
  <div>${esc(order.customerName)} <span dir="ltr">${esc(order.customerPhone)}</span></div><div class="m">${esc(order.deliveryAddress)}</div>
  <div class="t"><span>${order.paymentMethod === 'CashOnDelivery' ? 'كاش عند الاستلام' : 'مدفوع من المحفظة'}</span><span>${Number(order.total).toFixed(2)} ج.م</span></div>
  <button onclick="print()" style="margin-top:16px;width:100%;padding:10px">اطبع</button><script>setTimeout(()=>print(),300)<\/script></body></html>`);
  w.document.close();
}
const useRestaurant = () => useContext(Ctx);

function OpenSwitch() {
  const { current, setRestaurants } = useRestaurant();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!current) return null;
  const change = async (isOpen) => {
    setBusy(true);
    try { await managementApi.setOpen(current.id, isOpen); setRestaurants((rs) => rs.map((r) => (r.id === current.id ? { ...r, isOpen } : r))); toast.success(isOpen ? 'المطعم فاتح وبيستقبل طلبات' : 'المطعم اتقفل مؤقتًا'); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  return <div className={`open-switch ${current.isOpen ? 'is-open' : ''}`}><Toggle checked={current.isOpen} onChange={change} disabled={busy} label={current.isOpen ? 'بيستقبل طلبات' : 'مقفول'} /></div>;
}

function BusyControl() {
  const { current, setRestaurants } = useRestaurant();
  const toast = useToast();
  if (!current) return null;
  const active = current.busyUntilUtc && new Date(current.busyUntilUtc) > new Date() ? current.busyExtraMinutes : 0;
  const change = async (extra) => {
    try {
      const r = await managementApi.setBusy(current.id, extra, extra ? 60 : 0);
      setRestaurants((rs) => rs.map((x) => (x.id === current.id ? { ...x, busyExtraMinutes: r.busyExtraMinutes, busyUntilUtc: r.busyUntilUtc } : x)));
      toast.success(extra ? `وضع الزحمة شغال: +${extra} دقيقة على وقت التوصيل لمدة ساعة` : 'رجعنا للوقت العادي');
    } catch (e) { toast.error(errorMessage(e)); }
  };
  return <select className={`busy-select ${active ? 'is-busy' : ''}`} value={active} onChange={(e) => change(Number(e.target.value))} aria-label="وضع الزحمة">
    <option value={0}>الضغط عادي</option><option value={10}>زحمة +10 د</option><option value={20}>زحمة +20 د</option><option value={30}>زحمة جدًا +30 د</option>
  </select>;
}

function Picker() {
  const { restaurants, current, setCurrentId } = useRestaurant();
  if (restaurants.length < 2) return <b className="hide-sm">{current?.name}</b>;
  return <select className="restaurant-picker" aria-label="اختار المطعم" value={current?.id} onChange={(e) => setCurrentId(e.target.value)}>
    {restaurants.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>;
}

/* ------------------------------------------------------------------ Overview */
function Overview() {
  const { current } = useRestaurant();
  const [days, setDays] = useState(7);
  const { data, loading, error, reload } = useAsync(() => managementApi.stats(current.id, days), [current.id, days]);
  if (loading) return <PageLoader />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return <>
    <PageHeader title={`أهلًا، ${current.name}`} sub="ملخص شغلك النهارده وآخر الأيام." actions={<div className="seg">{[7, 14, 30].map((d) => <button key={d} className={days === d ? 'active' : ''} onClick={() => setDays(d)}>{num(d)} يوم</button>)}</div>} />
    <div className="stats">
      <StatCard label="طلبات النهارده" value={num(data.today.orders)} icon={ShoppingBag} sub={data.pendingOrders ? `${num(data.pendingOrders)} مستني قبولك` : 'مفيش طلبات مستنية'} tone={data.pendingOrders ? 'chili' : undefined} />
      <StatCard label="مبيعات النهارده" value={money(data.today.revenue)} icon={TrendingUp} />
      <StatCard label={`صافي مستحقاتك (${num(days)} يوم)`} value={money(data.period.netPayout)} icon={TrendingUp} sub={`بعد عمولة 2% من ${money(data.period.grossSales)}`} />
      <StatCard label="متوسط الطلب" value={money(data.period.averageBasket)} icon={Clock3} sub={`${num(data.period.delivered)} طلب اتوصل`} />
      <StatCard label="التقييم" value={data.restaurant.ratingCount ? rating(data.restaurant.rating) : '—'} icon={Star} sub={`${num(data.restaurant.ratingCount)} تقييم`} />
      <StatCard label="الملغي" value={num(data.period.cancelled)} icon={XCircle} />
    </div>
    <div className="grid-2">
      <section className="panel"><h2>الطلبات يوم بيوم</h2><BarChart data={data.series} valueKey="orders" format={num} labelFormat={dateOnly} /></section>
      <section className="panel"><h2>الأكثر مبيعًا</h2>
        {!data.topProducts.length ? <p className="muted">لسه مفيش مبيعات في الفترة دي.</p>
          : <ul className="list-plain">{data.topProducts.map((p) => <li key={p.productId}><span>{p.name}</span><span className="muted">{num(p.quantity)} قطعة، {money(p.revenue)}</span></li>)}</ul>}
      </section>
    </div>
  </>;
}

/* ------------------------------------------------------------------ Orders board */
const COLUMNS = [
  { status: 'Pending', title: 'جديدة', next: 'Accepted', nextLabel: 'اقبل الطلب' },
  { status: 'Accepted', title: 'مقبولة', next: 'Preparing', nextLabel: 'ابدأ التحضير' },
  { status: 'Preparing', title: 'بتتحضّر', next: 'ReadyForPickup', nextLabel: 'جاهز للمندوب' },
  { status: 'ReadyForPickup', title: 'مستنية المندوب' },
];

function OrderCard({ o, col, onMove, onCancel, busy }) {
  const minutes = Math.floor((Date.now() - new Date(o.createdAtUtc).getTime()) / 60000);
  return <article className={`ocard ${o.status === 'Pending' ? 'is-new' : ''}`}>
    <div className="ocard-top"><b dir="ltr">#{o.orderNumber.split('-').pop()}</b><small className={minutes > 20 && o.status !== 'ReadyForPickup' ? 'elapsed-late' : ''}>{timeAgo(o.createdAtUtc)}</small></div>
    <ul>{o.items.map((i, k) => <li key={k}><b>{num(i.quantity)}×</b> {i.productName}{i.optionsSummary && <span className="line-options">{i.optionsSummary}</span>}{i.note && <span className="line-note-text">ملاحظة: {i.note}</span>}</li>)}</ul>
    {o.scheduledForUtc && <p className="ocard-sched">مجدول لـ {dateTime(o.scheduledForUtc)}</p>}
    {o.notes && <p className="ocard-note">{o.notes}</p>}
    <div className="ocard-foot"><span>{o.customerName}</span><b>{money(o.total)}</b></div>
    <small className="muted">{PAYMENT[o.paymentMethod]}{o.courier ? `، المندوب: ${o.courier.fullName}` : ''}</small>
    <div className="ocard-actions">
      {col.next && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => onMove(o, col.next)}>{col.nextLabel}</button>}
      {o.status !== 'ReadyForPickup' && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onCancel(o)} aria-label="ارفض أو ألغِ">{o.status === 'Pending' ? 'ارفض' : 'ألغِ'}</button>}
      <a className="btn btn-ghost btn-sm" href={`tel:${o.customerPhone}`} aria-label="اتصل بالعميل"><Phone size={15} /></a>
      <button className="btn btn-ghost btn-sm" onClick={() => printTicket(o, o.restaurant?.name || '')} aria-label="اطبع تذكرة المطبخ"><Printer size={15} /></button>
    </div>
  </article>;
}

function OrdersBoard() {
  const { current } = useRestaurant();
  const toast = useToast();
  const dialog = useDialog();
  const [view, setView] = useState('board');
  const [busy, setBusy] = useState(false);
  const { alertTick } = useRestaurant();
  const { data, loading, error, reload } = useAsync(() => managementApi.orders({ restaurantId: current.id, scope: view === 'board' ? 'open' : undefined, take: 200 }), [current.id, view, alertTick]);
  useEffect(() => { if (view !== 'board') return; const t = setInterval(reload, 20000); return () => clearInterval(t); }, [view, current.id]);

  const move = async (o, status, note) => {
    setBusy(true);
    try { await managementApi.updateOrderStatus(o.id, status, note); toast.success('اتحدّث الطلب'); await reload(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  const cancel = async (o) => {
    const reason = await dialog.prompt({ title: o.status === 'Pending' ? 'رفض الطلب' : 'إلغاء الطلب', message: 'السبب هيوصل للعميل. لو الطلب مدفوع من المحفظة الفلوس هترجعله تلقائيًا.', label: 'السبب', placeholder: 'صنف خلص، المطعم زحمة...', required: true, confirmText: 'أكّد', danger: true });
    if (reason) move(o, 'Cancelled', reason);
  };

  return <>
    <PageHeader title="الطلبات" sub="الطلبات بتتحدث كل 20 ثانية. الطلبات الجديدة متعلّمة بالأصفر." actions={<button className="btn btn-ghost btn-sm" onClick={reload}>تحديث</button>} />
    <Tabs value={view} onChange={setView} tabs={[{ value: 'board', label: 'الشغالة' }, { value: 'history', label: 'كل الطلبات' }]} />
    {loading && !data ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} /> : view === 'board'
      ? <div className="board">{COLUMNS.map((col) => { const list = data.filter((o) => o.status === col.status); return <section key={col.status} className="board-col" aria-label={col.title}>
        <div className="board-col-head">{col.title}<span>{num(list.length)}</span></div>
        {list.length ? list.map((o) => <OrderCard key={o.id} o={o} col={col} busy={busy} onMove={move} onCancel={cancel} />) : <p className="board-empty">مفيش طلبات هنا</p>}
      </section>; })}</div>
      : <div className="table-wrap"><table className="table"><thead><tr><th>الطلب</th><th>العميل</th><th>الأصناف</th><th>الإجمالي</th><th>صافيك</th><th>الحالة</th><th>الوقت</th></tr></thead>
        <tbody>{data.map((o) => <tr key={o.id}><td dir="ltr" className="num">{o.orderNumber}</td><td>{o.customerName}<small dir="ltr">{o.customerPhone}</small></td>
          <td>{o.items.map((i) => `${num(i.quantity)}× ${i.productName}${i.optionsSummary ? ` (${i.optionsSummary})` : ''}`).join('، ')}</td><td className="num">{money(o.total)}</td><td className="num">{money(o.restaurantPayoutAmount)}</td>
          <td><StatusBadge status={o.status} short />{o.cancellationReason && <small>{o.cancellationReason}</small>}</td><td className="num">{dateTime(o.createdAtUtc)}</td></tr>)}
          {!data.length && <tr><td colSpan={7} className="table-empty">مفيش طلبات لسه</td></tr>}</tbody></table></div>}
  </>;
}

/* ------------------------------------------------------------------ Menu */
const emptyProduct = { name: '', nameEn: '', description: '', imageUrl: '', price: '', menuCategoryId: '', isAvailable: true, isPopular: false, sortOrder: 0 };

let tempKey = 0;
const withKeys = (groups = []) => groups.map((g) => ({ ...g, _k: g.id || `g${++tempKey}`, options: g.options.map((o) => ({ ...o, _k: o.id || `o${++tempKey}` })) }));
const GROUP_PRESETS = [
  { label: 'الحجم', name: 'الحجم', minSelect: 1, maxSelect: 1, options: [{ name: 'عادي', priceDelta: 0 }, { name: 'كبير', priceDelta: 30 }] },
  { label: 'إضافات', name: 'إضافات', minSelect: 0, maxSelect: 3, options: [{ name: '', priceDelta: 0 }] },
  { label: 'مجموعة فاضية', name: '', minSelect: 0, maxSelect: 1, options: [{ name: '', priceDelta: 0 }] },
];

/** Editor for a product's choice groups (size, extras ...). */
function OptionGroupsEditor({ groups, onChange }) {
  const update = (k, patch) => onChange(groups.map((g) => (g._k === k ? { ...g, ...patch } : g)));
  const updateOption = (gk, ok, patch) => onChange(groups.map((g) => (g._k === gk ? { ...g, options: g.options.map((o) => (o._k === ok ? { ...o, ...patch } : o)) } : g)));
  const addGroup = (preset) => onChange([...groups, ...withKeys([{ name: preset.name, minSelect: preset.minSelect, maxSelect: preset.maxSelect, options: preset.options.map((o) => ({ ...o, isAvailable: true })) }])]);
  return <div className="og-editor">
    {groups.map((g) => <div key={g._k} className="og-card">
      <div className="og-head">
        <Field label="اسم المجموعة"><input value={g.name} onChange={(e) => update(g._k, { name: e.target.value })} placeholder="الحجم، إضافات، الصوص..." required /></Field>
        <Field label={Number(g.minSelect) > 0 ? 'أقل عدد (إجباري)' : 'أقل عدد (اختياري)'}><input type="number" min="0" max={g.options.length} value={g.minSelect} onChange={(e) => update(g._k, { minSelect: Number(e.target.value) })} /></Field>
        <Field label="أقصى عدد"><input type="number" min="1" max={g.options.length} value={g.maxSelect} onChange={(e) => update(g._k, { maxSelect: Number(e.target.value) })} /></Field>
        <button type="button" className="icon-btn" aria-label="امسح المجموعة" onClick={() => onChange(groups.filter((x) => x._k !== g._k))}><Trash2 size={17} /></button>
      </div>
      {g.options.map((o) => <div key={o._k} className="og-option">
        <input value={o.name} onChange={(e) => updateOption(g._k, o._k, { name: e.target.value })} placeholder="اسم الاختيار" aria-label="اسم الاختيار" />
        <input type="number" min="0" step="0.5" value={o.priceDelta} onChange={(e) => updateOption(g._k, o._k, { priceDelta: e.target.value })} aria-label="السعر الإضافي" placeholder="+ جنيه" />
        <Toggle checked={o.isAvailable !== false} onChange={(v) => updateOption(g._k, o._k, { isAvailable: v })} label={o.isAvailable !== false ? 'متاح' : 'خلصان'} />
        <button type="button" className="icon-btn" aria-label="امسح الاختيار" disabled={g.options.length < 2} onClick={() => update(g._k, { options: g.options.filter((x) => x._k !== o._k) })}><X size={16} /></button>
      </div>)}
      <button type="button" className="link-btn" onClick={() => update(g._k, { options: [...g.options, { _k: `o${++tempKey}`, name: '', priceDelta: 0, isAvailable: true }] })}><Plus size={15} /> اختيار تاني</button>
    </div>)}
    <div className="chips">{GROUP_PRESETS.map((pr) => <button type="button" key={pr.label} className="chip" onClick={() => addGroup(pr)}><Plus size={14} /> {pr.label}</button>)}</div>
  </div>;
}

function ProductEditor({ initial, categories, onSave, onClose }) {
  const [p, setP] = useState({ ...emptyProduct, ...initial, price: initial?.price ?? '', menuCategoryId: initial?.menuCategoryId || '', optionGroups: withKeys(initial?.optionGroups) });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setP({ ...p, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    const optionGroups = p.optionGroups.map((g) => ({
      id: g.id, name: g.name, minSelect: Number(g.minSelect) || 0, maxSelect: Number(g.maxSelect) || 1,
      options: g.options.filter((o) => o.name.trim()).map((o) => ({ id: o.id, name: o.name, priceDelta: Number(o.priceDelta) || 0, isAvailable: o.isAvailable !== false })),
    }));
    try { await onSave({ ...p, price: Number(p.price), menuCategoryId: p.menuCategoryId || null, sortOrder: Number(p.sortOrder) || 0, optionGroups }); onClose(); }
    finally { setBusy(false); }
  };
  return <Modal title={initial?.id ? 'تعديل صنف' : 'صنف جديد'} onClose={onClose} size="lg">
    <form onSubmit={submit} className="form-grid">
      <Field label="اسم الصنف"><input required value={p.name} onChange={set('name')} /></Field>
      <Field label="السعر (جنيه)"><input required type="number" min="1" step="0.5" value={p.price} onChange={set('price')} inputMode="decimal" /></Field>
      <Field label="القسم"><select value={p.menuCategoryId} onChange={set('menuCategoryId')}><option value="">من غير قسم</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label="الاسم بالإنجليزي" hint="بيساعد في البحث"><input value={p.nameEn} onChange={set('nameEn')} dir="ltr" /></Field>
      <Field label="الوصف" className="span-2"><textarea rows={2} maxLength={500} value={p.description} onChange={set('description')} placeholder="المكونات، الحجم، الإضافات..." /></Field>
      <div className="span-2"><ImageUpload value={p.imageUrl} onChange={(url) => setP({ ...p, imageUrl: url })} label="صورة الصنف" /></div>
      <div className="span-2"><h3 style={{ fontSize: 15, margin: '6px 0 4px' }}>الاختيارات والإضافات</h3><p className="hint" style={{ marginBottom: 10 }}>زي الحجم أو الإضافات. السعر اللي هنا بيتضاف على سعر الصنف.</p>
        <OptionGroupsEditor groups={p.optionGroups} onChange={(optionGroups) => setP({ ...p, optionGroups })} /></div>
      <div className="span-2 check-row"><Toggle checked={p.isAvailable} onChange={(v) => setP({ ...p, isAvailable: v })} label="متاح للطلب" /><Toggle checked={p.isPopular} onChange={(v) => setP({ ...p, isPopular: v })} label="علّمه «الأكثر طلبًا»" /></div>
      <div className="span-2 dialog-actions"><button type="button" className="btn btn-ghost" onClick={onClose}>رجوع</button><button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} احفظ الصنف</button></div>
    </form>
  </Modal>;
}

function MenuEditor() {
  const { current } = useRestaurant();
  const toast = useToast();
  const dialog = useDialog();
  const { data, loading, error, reload, setData } = useAsync(() => managementApi.menu(current.id), [current.id]);
  const [cat, setCat] = useState('all');
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState('');
  const [importing, setImporting] = useState(false);
  if (loading) return <PageLoader />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const { categories, products } = data;
  const shown = products.filter((p) => (cat === 'all' || (cat === 'none' ? !p.menuCategoryId : p.menuCategoryId === cat)) && (!query || p.name.includes(query)));

  const saveProduct = async (p) => {
    try { p.id ? await managementApi.updateProduct(current.id, p.id, p) : await managementApi.addProduct(current.id, p); toast.success('اتحفظ الصنف'); reload(); }
    catch (e) { toast.error(errorMessage(e)); throw e; }
  };
  const toggle = async (p, isAvailable) => {
    setData((d) => ({ ...d, products: d.products.map((x) => (x.id === p.id ? { ...x, isAvailable } : x)) }));
    try { await managementApi.setProductAvailable(current.id, p.id, isAvailable); } catch (e) { toast.error(errorMessage(e)); reload(); }
  };
  const addCategory = async () => {
    const name = await dialog.prompt({ title: 'قسم جديد', label: 'اسم القسم', placeholder: 'مثلًا: ساندوتشات', required: true, confirmText: 'ضيف القسم' });
    if (!name) return;
    try { await managementApi.addCategory(current.id, { name, sortOrder: categories.length }); reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const renameCategory = async (c) => {
    const name = await dialog.prompt({ title: 'تعديل القسم', label: 'اسم القسم', defaultValue: c.name, required: true, confirmText: 'احفظ' });
    if (!name) return;
    try { await managementApi.updateCategory(current.id, c.id, { name, sortOrder: c.sortOrder }); reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const deleteCategory = async (c) => {
    if (!await dialog.confirm({ title: `تمسح قسم «${c.name}»؟`, message: 'الأصناف اللي فيه مش هتتمسح، هتتنقل لـ «من غير قسم».', confirmText: 'امسح القسم', danger: true })) return;
    try { await managementApi.deleteCategory(current.id, c.id); setCat('all'); reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const activeCat = categories.find((c) => c.id === cat);

  return <>
    <PageHeader title="المنيو" sub={`${num(products.length)} صنف في ${num(categories.length)} قسم. الصنف المقفول مش بيظهر للعملاء.`}
      actions={<><button className="btn btn-ghost btn-sm" onClick={() => setImporting(true)}><FileUp size={16} /> رفع من ملف</button><button className="btn btn-ghost btn-sm" onClick={addCategory}><Plus size={16} /> قسم</button><button className="btn btn-primary btn-sm" onClick={() => setEditing({ menuCategoryId: activeCat?.id || '' })}><Plus size={16} /> صنف جديد</button></>} />
    <div className="menu-editor">
      <nav className="cat-list" aria-label="أقسام المنيو">
        <button className={cat === 'all' ? 'active' : ''} onClick={() => setCat('all')}>كل الأصناف <small>{num(products.length)}</small></button>
        {categories.map((c) => <button key={c.id} className={cat === c.id ? 'active' : ''} onClick={() => setCat(c.id)}>{c.name} <small>{num(c.productsCount)}</small></button>)}
        {products.some((p) => !p.menuCategoryId) && <button className={cat === 'none' ? 'active' : ''} onClick={() => setCat('none')}>من غير قسم</button>}
      </nav>
      <div>
        <div className="toolbar">
          <input className="grow" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="دوّر على صنف" aria-label="بحث" />
          {activeCat && <><button className="btn btn-ghost btn-sm" onClick={() => renameCategory(activeCat)}><Pencil size={15} /> اسم القسم</button><button className="btn btn-danger-ghost btn-sm" onClick={() => deleteCategory(activeCat)}><Trash2 size={15} /> امسح القسم</button></>}
        </div>
        {!shown.length ? <EmptyState icon="menu" title="مفيش أصناف هنا" action={<button className="btn btn-primary" onClick={() => setEditing({ menuCategoryId: activeCat?.id || '' })}>ضيف أول صنف</button>} />
          : shown.map((p) => <article key={p.id} className={`prod-admin ${p.isAvailable ? '' : 'is-off'}`}>
            <Img src={p.imageUrl} alt="" />
            <div><b>{p.name} {p.isPopular && <span className="p-hot">الأكثر طلبًا</span>}</b><small>{money(p.price)}{p.optionGroups?.length ? `، ${p.optionGroups.map((g) => g.name).join(' و')}` : ''}{p.description ? `، ${p.description}` : ''}</small></div>
            <Toggle checked={p.isAvailable} onChange={(v) => toggle(p, v)} label={p.isAvailable ? 'متاح' : 'خلصان'} />
            <button className="icon-btn" aria-label={`تعديل ${p.name}`} onClick={() => setEditing(p)}><Pencil size={17} /></button>
          </article>)}
      </div>
    </div>
    {editing && <ProductEditor initial={editing} categories={categories} onSave={saveProduct} onClose={() => setEditing(null)} />}
    {importing && <MenuImport restaurantId={current.id} onClose={() => setImporting(false)} onDone={reload} />}
  </>;
}

/* ------------------------------------------------------------------ Reviews */
function ReviewsPage() {
  const { current } = useRestaurant();
  const toast = useToast();
  const dialog = useDialog();
  const { data, loading, reload } = useAsync(() => managementApi.reviews(current.id), [current.id]);
  if (loading) return <PageLoader />;
  const reply = async (r) => {
    const text = await dialog.prompt({ title: `رد على ${r.customer}`, label: 'ردك هيظهر للعملاء تحت التقييم', defaultValue: r.restaurantReply || '', multiline: true, required: true, confirmText: 'انشر الرد' });
    if (!text) return;
    try { await managementApi.replyReview(current.id, r.id, text); toast.success('اتنشر الرد'); reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  return <>
    <PageHeader title="التقييمات" sub={`متوسط ${current.ratingCount ? rating(current.rating) : '—'} من ${num(current.ratingCount)} تقييم`} />
    {!data.length ? <EmptyState icon="star" title="لسه مفيش تقييمات">التقييمات بتظهر بعد ما العملاء يستلموا طلباتهم.</EmptyState>
      : <ul className="review-list">{data.map((r) => <li key={r.id}>
        <div className="review-head"><b>{r.customer}</b><Stars value={r.rating} size={14} /><small>{timeAgo(r.createdAtUtc)}، طلب {r.orderNumber}</small></div>
        {r.comment && <p>{r.comment}</p>}
        {r.restaurantReply ? <blockquote><b>ردك:</b> {r.restaurantReply}</blockquote> : null}
        <div><button className="link-btn" onClick={() => reply(r)}><MessageSquareReply size={15} /> {r.restaurantReply ? 'عدّل الرد' : 'رد'}</button></div>
      </li>)}</ul>}
  </>;
}

/* ------------------------------------------------------------------ Hours & delivery */
const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];

function HoursEditor({ restaurantId }) {
  const toast = useToast();
  const { data, loading } = useAsync(() => managementApi.hours(restaurantId), [restaurantId]);
  const [days, setDays] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!data) return;
    setDays(DAYS.map((_, d) => data.filter((h) => h.dayOfWeek === d).map((h) => ({ opensAt: h.opensAt, closesAt: h.closesAt }))));
  }, [data]);
  if (loading || !days) return <PageLoader />;
  const setDay = (d, slots) => setDays((x) => x.map((v, i) => (i === d ? slots : v)));
  const copyToAll = (d) => { setDays((x) => x.map(() => days[d].map((s) => ({ ...s })))); toast.info(`نسخنا مواعيد ${DAYS[d]} لكل الأيام. متنساش تحفظ.`); };
  const save = async () => {
    setBusy(true);
    try {
      const hours = days.flatMap((slots, d) => slots.map((s) => ({ dayOfWeek: d, opensAt: s.opensAt, closesAt: s.closesAt })));
      const r = await managementApi.setHours(restaurantId, hours);
      toast.success(r.saved === 0 ? 'اتشالت المواعيد. المطعم بيستقبل طلبات طول ما زرار الفتح شغال.' : r.isOpenNow ? 'اتحفظت المواعيد. المطعم فاتح دلوقتي.' : `اتحفظت المواعيد. المطعم مقفول دلوقتي، ${r.nextOpening || ''}`);
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  const overnight = (s) => s.closesAt && s.opensAt && s.closesAt < s.opensAt;
  return <section className="panel">
    <div className="panel-head"><h2>مواعيد العمل</h2><button className="btn btn-primary btn-sm" onClick={save} disabled={busy}>{busy && <Spinner />} احفظ المواعيد</button></div>
    <p className="hint" style={{ marginBottom: 12 }}>برّه المواعيد دي المطعم بيظهر مقفول للعملاء ومبيستقبلش طلبات. لو سبت كل الأيام فاضية، المطعم بيعتمد على زرار الفتح والقفل بس.</p>
    <div className="week">{DAYS.map((name, d) => { const slots = days[d]; return <div key={d} className={`day-row ${slots.length ? '' : 'is-closed'}`}>
      <b>{name}</b>
      <Toggle checked={slots.length > 0} onChange={(v) => setDay(d, v ? [{ opensAt: '11:00', closesAt: '23:00' }] : [])} label={slots.length ? 'شغال' : 'إجازة'} />
      <div className="day-slots">{slots.map((s, i) => <div key={i} className="slot">
        <input type="time" value={s.opensAt} onChange={(e) => setDay(d, slots.map((x, j) => (j === i ? { ...x, opensAt: e.target.value } : x)))} aria-label={`${name} من`} />
        <span>لـ</span>
        <input type="time" value={s.closesAt} onChange={(e) => setDay(d, slots.map((x, j) => (j === i ? { ...x, closesAt: e.target.value } : x)))} aria-label={`${name} لحد`} />
        {overnight(s) && <small>بعد نص الليل</small>}
        {slots.length > 1 && <button className="icon-btn" aria-label="امسح الفترة" onClick={() => setDay(d, slots.filter((_, j) => j !== i))}><X size={16} /></button>}
      </div>)}
        {slots.length > 0 && slots.length < 3 && <button className="link-btn" onClick={() => setDay(d, [...slots, { opensAt: '18:00', closesAt: '23:00' }])}><Plus size={14} /> فترة تانية</button>}</div>
      {slots.length > 0 ? <button className="btn btn-ghost btn-sm" onClick={() => copyToAll(d)} title="انسخ لكل الأيام"><Copy size={15} /><span className="hide-sm"> لكل الأيام</span></button> : <span />}
    </div>; })}</div>
  </section>;
}

function ZonesEditor({ restaurant }) {
  const toast = useToast();
  const areas = useAsync(() => catalogApi.areas(), []);
  const zones = useAsync(() => managementApi.zones(restaurant.id), [restaurant.id]);
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  useEffect(() => {
    if (!areas.data || !zones.data) return;
    setRows(areas.data.map((a) => {
      const z = zones.data.find((x) => x.areaId === a.id);
      return { areaId: a.id, name: a.name, city: a.city, on: !!z, deliveryFee: z?.deliveryFee ?? restaurant.deliveryFee, minOrderAmount: z?.minOrderAmount ?? '', deliveryMinutes: z?.deliveryMinutes ?? '' };
    }));
  }, [areas.data, zones.data]);
  if (!rows) return <PageLoader />;
  const set = (id, patch) => setRows((r) => r.map((x) => (x.areaId === id ? { ...x, ...patch } : x)));
  const active = rows.filter((x) => x.on);
  const save = async () => {
    setBusy(true);
    try {
      await managementApi.setZones(restaurant.id, active.map((x) => ({ areaId: x.areaId, deliveryFee: Number(x.deliveryFee) || 0, minOrderAmount: x.minOrderAmount === '' ? null : Number(x.minOrderAmount), deliveryMinutes: x.deliveryMinutes === '' ? null : Number(x.deliveryMinutes) })));
      toast.success(active.length ? `اتحفظت ${active.length} منطقة توصيل` : 'المطعم بيوصل لكل المناطق بالإعدادات الافتراضية');
      zones.reload();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  const shown = rows.filter((x) => !q || x.name.includes(q) || x.city.includes(q));
  return <section className="panel">
    <div className="panel-head"><h2>مناطق التوصيل <small className="muted">{active.length ? `${active.length} منطقة` : 'كل المناطق'}</small></h2><button className="btn btn-primary btn-sm" onClick={save} disabled={busy}>{busy && <Spinner />} احفظ المناطق</button></div>
    <p className="hint" style={{ marginBottom: 12 }}>
      {active.length ? 'العملاء في المناطق المختارة بس يقدروا يطلبوا. لكل منطقة رسوم وحد أدنى ووقت خاص بيها، ولو سبت الحد الأدنى أو الوقت فاضي هيتاخد من بيانات المطعم.'
        : `مفيش مناطق مختارة، يعني المطعم بيوصل لكل المناطق، ورسوم التوصيل بتتحسب بالمسافة. اختار مناطق عشان تحدد بتوصل فين بالظبط.`}
    </p>
    <div className="toolbar"><input className="grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر على منطقة" aria-label="بحث عن منطقة" /></div>
    <div className="table-wrap"><table className="table"><thead><tr><th>بيوصل؟</th><th>المنطقة</th><th>رسوم التوصيل</th><th>الحد الأدنى</th><th>الوقت (دقيقة)</th></tr></thead>
      <tbody>{shown.map((x) => <tr key={x.areaId} className={`zone-row ${x.on ? '' : 'is-off'}`}>
        <td><Toggle checked={x.on} onChange={(v) => set(x.areaId, { on: v })} /></td>
        <td><b>{x.name}</b><small>{x.city}</small></td>
        <td className="muted">بالمسافة</td>
        <td><input type="number" min="0" value={x.minOrderAmount} disabled={!x.on} placeholder={String(restaurant.minOrderAmount)} onChange={(e) => set(x.areaId, { minOrderAmount: e.target.value })} aria-label={`الحد الأدنى ${x.name}`} /></td>
        <td><input type="number" min="5" value={x.deliveryMinutes} disabled={!x.on} placeholder={String(restaurant.deliveryMinutes)} onChange={(e) => set(x.areaId, { deliveryMinutes: e.target.value })} aria-label={`وقت ${x.name}`} /></td>
      </tr>)}</tbody></table></div>
  </section>;
}

function DeliveryPage() {
  const { current } = useRestaurant();
  return <>
    <PageHeader title="المواعيد والتوصيل" sub="امتى المطعم بيستقبل طلبات، وبيوصل لأنهي مناطق." />
    <HoursEditor restaurantId={current.id} />
    <ZonesEditor restaurant={current} />
  </>;
}

/* ------------------------------------------------------------------ Settings */
function SettingsPage() {
  const { current, reload } = useRestaurant();
  const toast = useToast();
  const [f, setF] = useState(current);
  const [busy, setBusy] = useState(false);
  useEffect(() => setF(current), [current.id]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    const lat = f.latitude === '' || f.latitude == null ? null : Number(f.latitude);
    const lng = f.longitude === '' || f.longitude == null ? null : Number(f.longitude);
    try {
      await managementApi.updateRestaurant(current.id, { ...f, deliveryFee: Number(f.deliveryFee), deliveryMinutes: Number(f.deliveryMinutes), minOrderAmount: Number(f.minOrderAmount), latitude: lat, longitude: lng });
      toast.success('اتحفظت بيانات المطعم'); reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  const locate = () => navigator.geolocation?.getCurrentPosition((p) => setF((x) => ({ ...x, latitude: p.coords.latitude.toFixed(6), longitude: p.coords.longitude.toFixed(6) })), () => toast.error('مقدرناش نحدد الموقع'));
  return <>
    <PageHeader title="بيانات المطعم" sub="البيانات دي بتظهر للعملاء في صفحة المطعم." />
    <PushToggle hint="هيوصلك إشعار بكل طلب جديد حتى لو اللوحة مقفولة." />
    <form className="panel" onSubmit={save}>
      <div className="form-grid">
        <Field label="اسم المطعم"><input required value={f.name} onChange={set('name')} /></Field>
        <Field label="الاسم بالإنجليزي"><input value={f.nameEn || ''} onChange={set('nameEn')} dir="ltr" /></Field>
        <Field label="نوع المطبخ" hint="مثلًا: برجر، مشويات، حلويات"><input value={f.category || ''} onChange={set('category')} /></Field>
        <Field label="تليفون المطعم"><input value={f.phone || ''} onChange={set('phone')} dir="ltr" inputMode="tel" /></Field>
        <Field label="وصف قصير" className="span-2"><input value={f.description || ''} onChange={set('description')} maxLength={500} /></Field>
        <Field label="العنوان" className="span-2"><input value={f.address || ''} onChange={set('address')} /></Field>
        <Field label="رسوم التوصيل" hint="بتتحسب لكل طلب: 10 جنيه + 3 لكل كيلو. حدد مكان المحل على الخريطة عشان الحساب يبقى مظبوط."><input value="بالمسافة" disabled readOnly /></Field>
        <Field label="وقت التوصيل (دقيقة)"><input type="number" min="5" max="240" value={f.deliveryMinutes} onChange={set('deliveryMinutes')} /></Field>
        <Field label="الحد الأدنى للطلب (جنيه)"><input type="number" min="0" value={f.minOrderAmount} onChange={set('minOrderAmount')} /></Field>
        <div />
        <div className="span-2"><ImageUpload value={f.imageUrl} onChange={(url) => setF({ ...f, imageUrl: url })} label="صورة الغلاف" aspect="wide" /></div>
        <div className="span-2"><ImageUpload value={f.logoUrl} onChange={(url) => setF({ ...f, logoUrl: url })} label="اللوجو" /></div>
        <Field label="خط العرض (Latitude)"><input type="number" step="any" value={f.latitude ?? ''} onChange={set('latitude')} dir="ltr" /></Field>
        <Field label="خط الطول (Longitude)"><input type="number" step="any" value={f.longitude ?? ''} onChange={set('longitude')} dir="ltr" /></Field>
      </div>
      <div className="dialog-actions"><button type="button" className="btn btn-ghost" onClick={locate}>استخدم موقعي الحالي</button><button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} احفظ البيانات</button></div>
    </form>
  </>;
}

/* ------------------------------------------------------------------ Shell */
export default function RestaurantPortal() {
  const { data: restaurants, loading, error, reload, setData: setRestaurants } = useAsync(() => managementApi.myRestaurants(), []);
  const [currentId, setCurrentId] = useState(() => localStorage.getItem('lamma_restaurant_id') || '');
  const current = useMemo(() => restaurants?.find((r) => r.id === currentId) || restaurants?.[0], [restaurants, currentId]);
  useEffect(() => { if (current) localStorage.setItem('lamma_restaurant_id', current.id); }, [current?.id]);

  // Owner: everything. Manager: everything except team & money. Staff (cashier): orders only.
  const role = current?.myRole || 'Owner';
  const full = role !== 'Staff';
  const nav = [
    full && { to: '/restaurant', label: 'نظرة عامة', icon: LayoutDashboard, end: true },
    { to: '/restaurant/orders', label: 'الطلبات', icon: ClipboardList, badge: current?.openOrders || null },
    full && { to: '/restaurant/menu', label: 'المنيو', icon: UtensilsCrossed },
    full && current?.storeType === 'HomeKitchen' && { to: '/restaurant/home-food', label: 'أكل بيتي', icon: ChefHat },
    full && { to: '/restaurant/delivery', label: 'المواعيد والتوصيل', icon: Truck },
    full && { to: '/restaurant/reviews', label: 'التقييمات', icon: Star },
    role === 'Owner' && { to: '/restaurant/finance', label: 'الحسابات', icon: Landmark },
    full && { to: '/restaurant/team', label: 'الفريق', icon: Users },
    full && { to: '/restaurant/settings', label: 'بيانات المطعم', icon: Settings },
  ].filter(Boolean);
  const [alertTick, setAlertTick] = useState(0);
  const alerts = useNewOrderAlerts(() => { setAlertTick((t) => t + 1); reload(); });
  const value = { restaurants: restaurants || [], current, setCurrentId, setRestaurants, reload, alertTick };
  return <Ctx.Provider value={value}>
    <Routes><Route element={<DashboardLayout title="لوحة المطعم" nav={nav} headerExtra={current && <><Picker /><OpenSwitch /><BusyControl /><AlertControls alerts={alerts} /></>} />}>
      <Route path="*" element={loading && !restaurants ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} /> : !current
        ? <EmptyState icon="store" title="مفيش مطعم مربوط بحسابك">كلّم إدارة لَمّة عشان يربطوا مطعمك بالحساب ده.</EmptyState>
        : <Routes>
          <Route index element={full ? <Overview /> : <OrdersBoard />} />
          <Route path="orders" element={<OrdersBoard />} />
          {full && <>
            <Route path="menu" element={<MenuEditor />} />
            <Route path="delivery" element={<DeliveryPage />} />
            {current.storeType === 'HomeKitchen' && <Route path="home-food" element={<HomeFoodManage restaurant={current} />} />}
            <Route path="reviews" element={<ReviewsPage />} />
            <Route path="team" element={<TeamPage restaurant={current} />} />
            <Route path="settings" element={<SettingsPage />} />
          </>}
          {role === 'Owner' && <Route path="finance" element={<FinancePage restaurant={current} />} />}
        </Routes>} />
    </Route></Routes>
  </Ctx.Provider>;
}
