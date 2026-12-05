import { typeInfo } from '../../lib/storeTypes';
import { useEffect, useState } from 'react';
import { Download, Megaphone, Pencil, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '../../layouts/DashboardLayout';
import { adminApi, catalogApi, errorMessage, issuesApi, partnersApi, platformApi } from '../../services/api';
import { useDialog, useToast } from '../../context/AppProviders';
import { Badge, BarChart, EmptyState, ErrorState, Field, ImageUpload, Img, Modal, PageLoader, Spinner, StatCard, Tabs, Toggle, useAsync } from '../../components/ui';
import { downloadCsv } from '../../lib/csv';
import { dateOnly, dateTime, money, num, PAYMENT } from '../../lib/format';

const ISSUE_TYPES = { MissingItem: 'صنف ناقص', WrongItem: 'صنف غلط', Quality: 'جودة الأكل', Late: 'تأخير', Courier: 'المندوب', Payment: 'الدفع', Other: 'حاجة تانية' };
const iso = (d) => d.toISOString().slice(0, 10);

/* ---------------- Complaints ---------------- */
export function IssuesPage() {
  const [status, setStatus] = useState('Open');
  const { data, loading, error, reload } = useAsync(() => issuesApi.list(status), [status]);
  const [resolving, setResolving] = useState(null);
  return <>
    <PageHeader title="بلاغات العملاء" sub="راجع المشكلة، ورجّع جزء من المبلغ أو كله لمحفظة العميل لو ليه حق." />
    <Tabs value={status} onChange={setStatus} tabs={[{ value: 'Open', label: 'مفتوحة' }, { value: 'Resolved', label: 'اتعوّضت' }, { value: 'Rejected', label: 'اترفضت' }, { value: 'all', label: 'الكل' }]} />
    {loading ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} /> : !data.length
      ? <EmptyState icon="inbox" title={status === 'Open' ? 'مفيش بلاغات مفتوحة' : 'مفيش بلاغات'}>البلاغات بتوصل هنا من صفحة الطلب عند العميل.</EmptyState>
      : <div className="issue-cards">{data.map((i) => <article key={i.id} className="panel issue-card">
        <div className="issue-top"><Badge tone="saffron">{ISSUE_TYPES[i.type]}</Badge><b dir="ltr">{i.order.orderNumber}</b><span className="muted">{i.order.restaurant}</span><small className="muted">{dateTime(i.createdAtUtc)}</small></div>
        <p>{i.description}</p>
        <small className="muted">{i.customer.fullName} · <span dir="ltr">{i.customer.phoneNumber}</span> · الطلب {money(i.order.total)} ({PAYMENT[i.order.paymentMethod]})</small>
        <details><summary>الأصناف</summary><ul>{i.items.map((x, k) => <li key={k}>{num(x.quantity)}× {x.productName}: {money(x.unitPrice * x.quantity)}</li>)}</ul></details>
        {i.status === 'Open' ? <button className="btn btn-primary btn-sm" onClick={() => setResolving(i)}>اتخذ قرار</button>
          : <p className={i.status === 'Resolved' ? 'ok-text' : 'muted'}>{i.status === 'Resolved' ? `اتعوّض ${money(i.refundAmount)}` : 'اترفض'}{i.resolutionNote ? `: ${i.resolutionNote}` : ''}</p>}
      </article>)}</div>}
    {resolving && <ResolveIssue issue={resolving} onClose={() => setResolving(null)} onDone={() => { setResolving(null); reload(); }} />}
  </>;
}

function ResolveIssue({ issue, onClose, onDone }) {
  const toast = useToast();
  const [decision, setDecision] = useState('Refund');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (decision === 'Refund' && !(Number(amount) > 0)) return setError('اكتب مبلغ التعويض');
    setBusy(true); setError('');
    try { await issuesApi.resolve(issue.id, { decision, refundAmount: Number(amount) || 0, note }); toast.success(decision === 'Refund' ? 'المبلغ اتضاف لمحفظة العميل' : 'البلاغ اتقفل'); onDone(); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return <Modal title={`بلاغ ${issue.order.orderNumber}`} onClose={onClose} size="sm"
    footer={<div className="dialog-actions"><button className="btn btn-ghost" onClick={onClose}>رجوع</button><button className="btn btn-primary" onClick={submit} disabled={busy}>{busy && <Spinner />} {decision === 'Refund' ? 'عوّض العميل' : 'اقفل البلاغ'}</button></div>}>
    <div className="seg" role="radiogroup" aria-label="القرار">{[['Refund', 'تعويض للمحفظة'], ['Reject', 'رفض']].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={decision === k} className={decision === k ? 'active' : ''} onClick={() => setDecision(k)}>{l}</button>)}</div>
    {decision === 'Refund' && <Field label={`المبلغ (أقصى ${money(issue.order.total)})`}>
      <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" dir="ltr" autoFocus />
      <div className="quick-amounts">{issue.items.map((x, k) => <button key={k} type="button" className="chip" onClick={() => setAmount(String(x.unitPrice * x.quantity))}>{x.productName}</button>)}<button type="button" className="chip" onClick={() => setAmount(String(issue.order.total))}>الطلب كله</button></div>
    </Field>}
    <Field label="رسالة للعميل (اختياري)"><textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    {error && <p className="error-box" role="alert">{error}</p>}
  </Modal>;
}

/* ---------------- Restaurant applications ---------------- */
export function ApplicationsPage() {
  const toast = useToast();
  const dialog = useDialog();
  const [status, setStatus] = useState('Pending');
  const { data, loading, error, reload } = useAsync(() => partnersApi.list(status), [status]);
  const [busy, setBusy] = useState('');
  const review = async (a, decision) => {
    let note = null;
    if (decision === 'Reject') { note = await dialog.prompt({ title: `رفض ${a.restaurantName}`, label: 'السبب (للسجل)', confirmText: 'ارفض' }); if (note === null) return; }
    else if (!await dialog.confirm({ title: `توافق على ${a.restaurantName}؟`, message: 'هيتعمل حساب لصاحب المطعم برقم موبايله، والمطعم هيتعمل مقفول ومخفي لحد ما المنيو يجهز وتفعّله من صفحة المطاعم.', confirmText: 'وافق' })) return;
    setBusy(a.id);
    try {
      const r = await partnersApi.review(a.id, { decision, note });
      toast.success(decision === 'Approve' ? 'اتعمل المطعم وحساب صاحبه' : 'اترفض الطلب');
      if (r.devSetPasswordLink) await dialog.confirm({ title: 'لينك كلمة المرور (بيئة التطوير)', message: r.devSetPasswordLink, confirmText: 'تمام' });
      reload();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(''); }
  };
  return <>
    <PageHeader title="طلبات انضمام المطاعم" sub="بتيجي من صفحة «سجّل مطعمك معانا»." />
    <Tabs value={status} onChange={setStatus} tabs={[{ value: 'Pending', label: 'جديدة' }, { value: 'Approved', label: 'اتقبلت' }, { value: 'Rejected', label: 'اترفضت' }]} />
    {loading ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} /> : !data.length
      ? <EmptyState icon="store" title="مفيش طلبات هنا">شارك لينك /partners مع المطاعم اللي عايز تضمها.</EmptyState>
      : <div className="table-wrap"><table className="table"><thead><tr><th>المطعم</th><th>صاحبه</th><th>الموبايل</th><th>المنطقة</th><th>الفروع</th><th>التاريخ</th><th /></tr></thead>
        <tbody>{data.map((a) => <tr key={a.id}>
          <td><b>{a.restaurantName}</b><br /><small className="muted">{typeInfo(a.storeType).one} · {a.category} · {a.address}</small>{a.notes && <><br /><small>{a.notes}</small></>}</td>
          <td>{a.ownerName}{a.email && <><br /><small dir="ltr" className="muted">{a.email}</small></>}</td>
          <td dir="ltr"><a className="link" href={`tel:${a.phone}`}>{a.phone}</a></td><td>{a.area || '—'}</td><td>{a.branchesCount || '—'}</td><td>{dateOnly(a.createdAtUtc)}</td>
          <td>{a.status === 'Pending' ? <div className="row-actions">
            <button className="btn btn-primary btn-sm" disabled={busy === a.id} onClick={() => review(a, 'Approve')}>{busy === a.id ? <Spinner /> : 'وافق'}</button>
            <button className="btn btn-ghost btn-sm" disabled={busy === a.id} onClick={() => review(a, 'Reject')}>ارفض</button></div>
            : <Badge tone={a.status === 'Approved' ? 'herb' : 'muted'}>{a.status === 'Approved' ? 'اتقبل' : 'اترفض'}</Badge>}</td>
        </tr>)}</tbody></table></div>}
  </>;
}

/* ---------------- Platform settings ---------------- */
export function PlatformSettingsPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => platformApi.settings(), []);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setF({ ...data, serviceFeePercent: Number(data.serviceFeePercent) * 100 }); }, [data]);
  if (loading || (!f && !error)) return <PageLoader />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    const n = (v) => Number(v) || 0;
    try {
      await platformApi.saveSettings({
        serviceFeeFixed: n(f.serviceFeeFixed), serviceFeePercent: n(f.serviceFeePercent) / 100, serviceFeeMax: n(f.serviceFeeMax),
        surgeEnabled: !!f.surgeEnabled, surgeFee: n(f.surgeFee), surgeFrom: f.surgeFrom || null, surgeTo: f.surgeTo || null,
        pointsPerPound: n(f.pointsPerPound), pointValue: n(f.pointValue), minPointsToRedeem: Math.round(n(f.minPointsToRedeem)),
        referralBonus: n(f.referralBonus), referralMinOrder: n(f.referralMinOrder), maxScheduleDays: Math.round(n(f.maxScheduleDays)),
      });
      toast.success('الإعدادات اتحفظت وبقت شغالة');
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  const example = Math.min(Number(f.serviceFeeMax) > 0 ? Number(f.serviceFeeMax) : Infinity, Number(f.serviceFeeFixed || 0) + 200 * Number(f.serviceFeePercent || 0) / 100);
  return <>
    <PageHeader title="إعدادات المنصة" sub="الرسوم والنقاط والدعوات. التغيير بيطبق على الطلبات الجديدة خلال 30 ثانية." />
    <form onSubmit={save} className="settings-stack">
      <section className="panel"><h2>رسوم الخدمة</h2>
        <div className="form-grid three">
          <Field label="مبلغ ثابت (جنيه)"><input value={f.serviceFeeFixed} onChange={set('serviceFeeFixed')} inputMode="decimal" dir="ltr" /></Field>
          <Field label="نسبة من الأكل %"><input value={f.serviceFeePercent} onChange={set('serviceFeePercent')} inputMode="decimal" dir="ltr" /></Field>
          <Field label="أقصى رسوم (0 = من غير حد)"><input value={f.serviceFeeMax} onChange={set('serviceFeeMax')} inputMode="decimal" dir="ltr" /></Field>
        </div>
        <small className="muted">مثال: طلب أكله بـ 200 جنيه رسوم خدمته {money(example)}.</small>
      </section>
      <section className="panel"><h2>رسوم وقت الذروة</h2>
        <Toggle checked={!!f.surgeEnabled} onChange={(v) => setF({ ...f, surgeEnabled: v })} label="شغّل رسوم زيادة على التوصيل" />
        {f.surgeEnabled && <div className="form-grid three">
          <Field label="المبلغ الزيادة"><input value={f.surgeFee} onChange={set('surgeFee')} inputMode="decimal" dir="ltr" /></Field>
          <Field label="من الساعة"><input type="time" value={f.surgeFrom || ''} onChange={set('surgeFrom')} /></Field>
          <Field label="لحد الساعة"><input type="time" value={f.surgeTo || ''} onChange={set('surgeTo')} /></Field>
        </div>}
        <small className="muted">من غير مواعيد = طول اليوم (مفيد في المطر أو المناسبات).</small>
      </section>
      <section className="panel"><h2>نقاط الولاء</h2>
        <div className="form-grid three">
          <Field label="نقاط لكل جنيه"><input value={f.pointsPerPound} onChange={set('pointsPerPound')} inputMode="decimal" dir="ltr" /></Field>
          <Field label="قيمة النقطة (جنيه)"><input value={f.pointValue} onChange={set('pointValue')} inputMode="decimal" dir="ltr" /></Field>
          <Field label="أقل رصيد للاستخدام"><input value={f.minPointsToRedeem} onChange={set('minPointsToRedeem')} inputMode="numeric" dir="ltr" /></Field>
        </div>
        <small className="muted">طلب بـ 200 جنيه بيكسب {num(Math.floor(200 * Number(f.pointsPerPound || 0)))} نقطة = {money(Math.floor(200 * Number(f.pointsPerPound || 0)) * Number(f.pointValue || 0))}. الخصم بالنقاط لحد نص قيمة الأكل.</small>
      </section>
      <section className="panel"><h2>الدعوات والجدولة</h2>
        <div className="form-grid three">
          <Field label="هدية الدعوة لكل طرف"><input value={f.referralBonus} onChange={set('referralBonus')} inputMode="decimal" dir="ltr" /></Field>
          <Field label="أقل قيمة لأول طلب"><input value={f.referralMinOrder} onChange={set('referralMinOrder')} inputMode="decimal" dir="ltr" /></Field>
          <Field label="الجدولة لحد كام يوم (0 = مقفولة)"><input value={f.maxScheduleDays} onChange={set('maxScheduleDays')} inputMode="numeric" dir="ltr" /></Field>
        </div>
      </section>
      <div><button className="btn btn-primary btn-lg" disabled={busy}>{busy && <Spinner />} احفظ الإعدادات</button></div>
    </form>
  </>;
}

/* ---------------- Home banners ---------------- */
const emptyBanner = { title: '', subtitle: '', imageUrl: '', linkUrl: '', buttonText: '', sortOrder: 0, isActive: true, startsAtUtc: '', endsAtUtc: '' };
const toLocalInput = (v) => (v ? new Date(new Date(v).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');

export function BannersPage() {
  const toast = useToast();
  const dialog = useDialog();
  const { data, loading, error, reload } = useAsync(() => adminApi.banners(), []);
  const [editing, setEditing] = useState(null);
  const remove = async (b) => {
    if (!await dialog.confirm({ title: `تمسح «${b.title}»؟`, confirmText: 'امسح', danger: true })) return;
    try { await adminApi.deleteBanner(b.id); toast.success('البانر اتمسح'); reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const toggle = async (b, isActive) => { try { await adminApi.updateBanner(b.id, { ...b, isActive }); reload(); } catch (e) { toast.error(errorMessage(e)); } };
  return <>
    <PageHeader title="بانرات الصفحة الرئيسية" sub="عروض وإعلانات بتظهر فوق في الصفحة الرئيسية، بالترتيب." actions={<button className="btn btn-primary" onClick={() => setEditing(emptyBanner)}><Plus size={16} /> بانر جديد</button>} />
    {loading ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} /> : !data.length
      ? <EmptyState icon="ticket" title="مفيش بانرات" action={<button className="btn btn-primary" onClick={() => setEditing(emptyBanner)}>ضيف أول بانر</button>}>استخدمها للعروض الكبيرة أو المطاعم الجديدة.</EmptyState>
      : <div className="banner-admin">{data.map((b) => <article key={b.id} className="panel banner-row">
        <Img src={b.imageUrl} alt="" />
        <div><b>{b.title}</b>{b.subtitle && <small className="muted">{b.subtitle}</small>}<small className="muted">ترتيب {num(b.sortOrder)}{b.endsAtUtc ? ` · لحد ${dateTime(b.endsAtUtc)}` : ''}</small></div>
        <Toggle checked={b.isActive} onChange={(v) => toggle(b, v)} />
        <button className="icon-btn" aria-label="تعديل" onClick={() => setEditing({ ...b, startsAtUtc: toLocalInput(b.startsAtUtc), endsAtUtc: toLocalInput(b.endsAtUtc) })}><Pencil size={16} /></button>
        <button className="icon-btn" aria-label="مسح" onClick={() => remove(b)}><Trash2 size={16} /></button>
      </article>)}</div>}
    {editing && <BannerEditor initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
  </>;
}

function BannerEditor({ initial, onClose, onSaved }) {
  const toast = useToast();
  const [b, setB] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setB({ ...b, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const payload = { ...b, sortOrder: Number(b.sortOrder) || 0, startsAtUtc: b.startsAtUtc ? new Date(b.startsAtUtc).toISOString() : null, endsAtUtc: b.endsAtUtc ? new Date(b.endsAtUtc).toISOString() : null };
    try { b.id ? await adminApi.updateBanner(b.id, payload) : await adminApi.createBanner(payload); toast.success('البانر اتحفظ'); onSaved(); }
    catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return <Modal title={b.id ? 'تعديل البانر' : 'بانر جديد'} onClose={onClose}>
    <form onSubmit={save}>
      <ImageUpload value={b.imageUrl} onChange={(u) => setB({ ...b, imageUrl: u })} label="الصورة (عريضة 3:1)" aspect="wide" />
      <div className="form-grid">
        <Field label="العنوان" className="span-2"><input value={b.title} onChange={set('title')} maxLength={120} /></Field>
        <Field label="سطر تحت العنوان" className="span-2"><input value={b.subtitle || ''} onChange={set('subtitle')} maxLength={200} /></Field>
        <Field label="اللينك"><input value={b.linkUrl || ''} onChange={set('linkUrl')} dir="ltr" placeholder="/r/... أو /search?q=بيتزا" /></Field>
        <Field label="كلام الزرار"><input value={b.buttonText || ''} onChange={set('buttonText')} placeholder="اطلب دلوقتي" maxLength={40} /></Field>
        <Field label="يبدأ"><input type="datetime-local" value={b.startsAtUtc || ''} onChange={set('startsAtUtc')} /></Field>
        <Field label="ينتهي"><input type="datetime-local" value={b.endsAtUtc || ''} onChange={set('endsAtUtc')} /></Field>
        <Field label="الترتيب"><input value={b.sortOrder} onChange={set('sortOrder')} inputMode="numeric" dir="ltr" /></Field>
      </div>
      <Toggle checked={b.isActive} onChange={(v) => setB({ ...b, isActive: v })} label="ظاهر" />
      {error && <p className="error-box" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="btn btn-ghost" onClick={onClose}>رجوع</button><button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} احفظ</button></div>
    </form>
  </Modal>;
}

/* ---------------- Broadcast ---------------- */
const AUDIENCES = { Customers: 'كل العملاء', Area: 'عملاء منطقة', Inactive: 'عملاء مطلبوش من 30 يوم', Restaurants: 'المطاعم', Couriers: 'المندوبين' };

export function BroadcastPage() {
  const toast = useToast();
  const dialog = useDialog();
  const history = useAsync(() => adminApi.broadcasts(), []);
  const areas = useAsync(() => catalogApi.areas(), []);
  const [f, setF] = useState({ title: '', message: '', link: '', audience: 'Customers', areaId: '' });
  const [count, setCount] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setCount(null);
    if (f.audience === 'Area' && !f.areaId) return;
    const t = setTimeout(() => adminApi.estimateBroadcast({ audience: f.audience, areaId: f.areaId || undefined }).then((r) => setCount(r.count)).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [f.audience, f.areaId]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const send = async (e) => {
    e.preventDefault();
    if (f.title.trim().length < 2 || f.message.trim().length < 2) return toast.error('اكتب العنوان والرسالة');
    if (!await dialog.confirm({ title: `تبعت لـ ${num(count || 0)} مستخدم؟`, message: 'الرسالة هتوصل كإشعار في الموقع، وكإشعار على الموبايل للي مفعّل الإشعارات. مينفعش تتسحب.', confirmText: 'ابعت' })) return;
    setBusy(true);
    try { const r = await adminApi.sendBroadcast({ ...f, link: f.link || null, areaId: f.areaId || null }); toast.success(r.message); setF({ ...f, title: '', message: '', link: '' }); history.reload(); }
    catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  return <>
    <PageHeader title="إشعار جماعي" sub="ابعت عرض أو خبر لمجموعة من المستخدمين مرة واحدة." />
    <div className="broadcast-grid">
      <form className="panel" onSubmit={send}>
        <Field label="مين يوصله؟"><select value={f.audience} onChange={set('audience')}>{Object.entries(AUDIENCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {f.audience === 'Area' && <Field label="المنطقة"><select value={f.areaId} onChange={set('areaId')}><option value="">اختار</option>{(areas.data || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>}
        <Field label="العنوان"><input value={f.title} onChange={set('title')} maxLength={120} placeholder="خصم 30% النهارده بس" /></Field>
        <Field label="الرسالة"><textarea rows={3} value={f.message} onChange={set('message')} maxLength={500} /></Field>
        <Field label="يفتح صفحة (اختياري)"><input value={f.link} onChange={set('link')} dir="ltr" placeholder="/search?q=بيتزا" /></Field>
        <button className="btn btn-primary btn-block" disabled={busy || !count}>{busy ? <Spinner /> : <Megaphone size={16} />} {count === null ? 'ابعت' : `ابعت لـ ${num(count)} مستخدم`}</button>
      </form>
      <section className="panel"><h2>اتبعت قبل كده</h2>
        {history.loading ? <PageLoader /> : !history.data?.length ? <p className="muted">لسه مفيش.</p>
          : <ul className="tx-list">{history.data.map((b) => <li key={b.id}><div><b>{b.title}</b><small className="muted">{AUDIENCES[b.audience]} · {dateTime(b.createdAtUtc)}</small></div><span className="muted">{num(b.recipients)}</span></li>)}</ul>}
      </section>
    </div>
  </>;
}

/* ---------------- Reports ---------------- */
export function ReportsPage() {
  const [range, setRange] = useState(() => ({ from: iso(new Date(Date.now() - 29 * 864e5)), to: iso(new Date()) }));
  const { data, loading, error, reload } = useAsync(() => adminApi.reports(range), [range.from, range.to]);
  const [tab, setTab] = useState('area');
  const exportTab = () => {
    const sets = {
      area: ['by-area.csv', [{ label: 'المنطقة', value: (r) => r.name }, { label: 'الطلبات', value: (r) => r.orders }, { label: 'المبيعات', value: (r) => r.sales }, { label: 'متوسط الطلب', value: (r) => r.avg }], data.byArea],
      restaurant: ['by-restaurant.csv', [{ label: 'المطعم', value: (r) => r.name }, { label: 'الطلبات', value: (r) => r.orders }, { label: 'المبيعات', value: (r) => r.sales }, { label: 'العمولة', value: (r) => r.commission }, { label: 'ملغي', value: (r) => r.cancelled }], data.byRestaurant],
      time: ['by-hour.csv', [{ label: 'الساعة', value: (r) => r.hour }, { label: 'الطلبات', value: (r) => r.orders }], data.byHour],
      cancel: ['cancellations.csv', [{ label: 'السبب', value: (r) => r.reason }, { label: 'العدد', value: (r) => r.count }], data.cancellations],
    };
    downloadCsv(...sets[tab]);
  };
  return <>
    <PageHeader title="التقارير" sub="الطلبات اللي اتوصلت في الفترة، بالمنطقة والوقت والمطعم."
      actions={<div className="range-pick">
        <input type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} aria-label="من" />
        <input type="date" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} aria-label="إلى" />
      </div>} />
    {loading ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} /> : <>
      <div className="stats">
        <StatCard label="قيمة الطلبات (GMV)" value={money(data.totals.gmv)} sub={`${num(data.totals.delivered)} طلب اتوصل`} />
        <StatCard label="إيراد المنصة" value={money(data.totals.commission + data.totals.serviceFees)} sub={`عمولة ${money(data.totals.commission)} + خدمة ${money(data.totals.serviceFees)}`} />
        <StatCard label="متوسط الطلب" value={money(data.totals.avgOrder)} />
        <StatCard label="نسبة الإلغاء" value={`${num(data.totals.orders ? Math.round((data.totals.cancelled / data.totals.orders) * 100) : 0)}%`} sub={`${num(data.totals.cancelled)} طلب`} tone={data.totals.cancelled / Math.max(1, data.totals.orders) > 0.1 ? 'chili' : undefined} />
      </div>
      <div className="panel-head"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'area', label: 'المناطق' }, { value: 'time', label: 'الأوقات' }, { value: 'restaurant', label: 'المطاعم' }, { value: 'cancel', label: 'الإلغاء' }]} />
        <button className="btn btn-ghost btn-sm" onClick={exportTab}><Download size={15} /> CSV</button></div>
      {tab === 'area' && <ReportTable cols={['المنطقة', 'الطلبات', 'المبيعات', 'متوسط الطلب']} rows={data.byArea.map((r) => [r.name, num(r.orders), money(r.sales), money(r.avg)])} />}
      {tab === 'time' && <div className="report-charts">
        <section className="panel"><h2>الطلبات حسب الساعة</h2><BarChart data={data.byHour} valueKey="orders" labelKey="hour" labelFormat={(h) => `${h}`} format={num} /></section>
        <section className="panel"><h2>الطلبات حسب اليوم</h2><BarChart data={data.byWeekday} valueKey="orders" labelKey="day" labelFormat={(d) => d} format={num} /></section>
        <section className="panel"><h2>طرق الدفع</h2><ReportTable bare cols={['الطريقة', 'الطلبات', 'القيمة']} rows={data.byPayment.map((r) => [PAYMENT[r.method] || r.method, num(r.orders), money(r.sales)])} /></section>
      </div>}
      {tab === 'restaurant' && <ReportTable cols={['المطعم', 'الطلبات', 'المبيعات', 'العمولة', 'ملغي']} rows={data.byRestaurant.map((r) => [r.name, num(r.orders), money(r.sales), money(r.commission), num(r.cancelled)])} />}
      {tab === 'cancel' && <ReportTable cols={['السبب', 'العدد']} rows={data.cancellations.map((r) => [r.reason, num(r.count)])} />}
    </>}
  </>;
}

function ReportTable({ cols, rows, bare }) {
  if (!rows.length) return <EmptyState icon="receipt" title="مفيش بيانات في الفترة دي">جرّب فترة أطول.</EmptyState>;
  const table = <table className="table"><thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k} className={k ? 'num' : ''}>{c}</td>)}</tr>)}</tbody></table>;
  return bare ? table : <div className="table-wrap">{table}</div>;
}
