import { useState } from 'react';
import { Download, FileUp, Trash2, UserPlus } from 'lucide-react';
import { PageHeader } from '../../layouts/DashboardLayout';
import { errorMessage, managementApi } from '../../services/api';
import { useDialog, useToast } from '../../context/AppProviders';
import { BarChart, Badge, EmptyState, ErrorState, Field, Modal, PageLoader, Spinner, StatCard, useAsync } from '../../components/ui';
import { downloadCsv, parseCsv } from '../../lib/csv';
import CashRequests from '../../components/CashRequests';
import { dateOnly, dateTime, isPhone, money, num } from '../../lib/format';

const ROLES = { Manager: 'مدير: كل حاجة ماعدا الفريق والحسابات', Staff: 'كاشير: الطلبات بس' };

export function TeamPage({ restaurant }) {
  const toast = useToast();
  const dialog = useDialog();
  const { data, loading, error, reload } = useAsync(() => managementApi.team(restaurant.id), [restaurant.id]);
  const [adding, setAdding] = useState(false);
  const owner = restaurant.myRole === 'Owner';
  const remove = async (m) => {
    if (!await dialog.confirm({ title: `تشيل ${m.fullName}؟`, message: 'مش هيقدر يدخل لوحة المطعم تاني.', confirmText: 'شيله', danger: true })) return;
    try { await managementApi.removeMember(restaurant.id, m.id); toast.success('اتشال من الفريق'); reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  return <>
    <PageHeader title="فريق المطعم" sub="كل واحد بيدخل برقم موبايله والكود، من غير كلمة سر مشتركة."
      actions={owner && <button className="btn btn-primary" onClick={() => setAdding(true)}><UserPlus size={16} /> ضيف حد</button>} />
    {loading ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} /> : !data.length
      ? <EmptyState icon="inbox" title="لسه مفيش فريق" action={owner && <button className="btn btn-primary" onClick={() => setAdding(true)}>ضيف أول شخص</button>}>ضيف الكاشير أو المدير عشان يستلموا الطلبات من أجهزتهم.</EmptyState>
      : <div className="table-wrap"><table className="table">
        <thead><tr><th>الاسم</th><th>الموبايل</th><th>الصلاحية</th><th>آخر دخول</th>{owner && <th />}</tr></thead>
        <tbody>{data.map((m) => <tr key={m.id}>
          <td>{m.fullName}</td><td dir="ltr">{m.phoneNumber}</td>
          <td><Badge tone={m.role === 'Manager' ? 'saffron' : 'muted'}>{m.role === 'Manager' ? 'مدير' : 'كاشير'}</Badge></td>
          <td className="muted">{m.lastLoginAtUtc ? dateTime(m.lastLoginAtUtc) : 'لسه مدخلش'}</td>
          {owner && <td><button className="icon-btn" aria-label={`شيل ${m.fullName}`} onClick={() => remove(m)}><Trash2 size={16} /></button></td>}
        </tr>)}</tbody></table></div>}
    {adding && <AddMember restaurantId={restaurant.id} onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}
  </>;
}

function AddMember({ restaurantId, onClose, onDone }) {
  const toast = useToast();
  const [f, setF] = useState({ fullName: '', phone: '', role: 'Staff' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (f.fullName.trim().length < 2) return setError('اكتب الاسم');
    if (!isPhone(f.phone)) return setError('رقم موبايل مصري من 11 رقم');
    setBusy(true); setError('');
    try { const r = await managementApi.addMember(restaurantId, f); toast.success(r.message); onDone(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return <Modal title="ضيف حد للفريق" onClose={onClose} size="sm">
    <form onSubmit={submit} className="form-stack">
      <Field label="الاسم"><input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} autoFocus /></Field>
      <Field label="رقم الموبايل"><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} dir="ltr" inputMode="tel" placeholder="01xxxxxxxxx" /></Field>
      <div className="choice-list" role="radiogroup" aria-label="الصلاحية">{Object.entries(ROLES).map(([k, label]) =>
        <label key={k} className={`choice ${f.role === k ? 'active' : ''}`}><input type="radio" name="role" checked={f.role === k} onChange={() => setF({ ...f, role: k })} /><span><b>{k === 'Manager' ? 'مدير' : 'كاشير'}</b><small>{label.split(': ')[1]}</small></span></label>)}</div>
      {error && <p className="error-box" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="btn btn-ghost" onClick={onClose}>رجوع</button><button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} ضيف</button></div>
    </form>
  </Modal>;
}

const iso = (d) => d.toISOString().slice(0, 10);

export function FinancePage({ restaurant }) {
  const [range, setRange] = useState(() => ({ from: iso(new Date(Date.now() - 29 * 864e5)), to: iso(new Date()) }));
  const { data, loading, error, reload } = useAsync(() => managementApi.finance(restaurant.id, range), [restaurant.id, range.from, range.to]);
  const t = data?.totals || { orders: 0, sales: 0, discounts: 0, commission: 0, payout: 0, cashOrders: 0 };
  return <>
    <PageHeader title="الحسابات" sub={`عمولة المنصة ${num((restaurant.commissionRate || 0) * 100)}% من قيمة الأكل بعد الخصم.`}
      actions={<div className="range-pick">
        <input type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} aria-label="من" />
        <input type="date" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} aria-label="إلى" />
      </div>} />
    <CashRequests load={() => managementApi.cashHandovers(restaurant.id)} decide={(id, accept) => managementApi.decideCash(restaurant.id, id, accept)} onChange={reload} deps={[restaurant.id]} />
    {loading ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} /> : <>
      <div className="stats">
        <StatCard label="مبيعات الفترة" value={money(t.sales)} sub={`${num(t.orders)} طلب اتوصل`} />
        <StatCard label="عمولة المنصة" value={money(t.commission)} sub={t.discounts ? `خصومات ${money(t.discounts)}` : undefined} />
        <StatCard label="صافي ليك" value={money(t.payout)} />
        <StatCard label="مستحق ليك لسه" value={money(data.balanceDue)} tone={data.balanceDue > 0 ? 'saffron' : undefined} sub={`اتحوّل ${money(data.paidTotal)} · كاش من المندوبين ${money(data.cashReceived || 0)}`} />
      </div>
      {data.daily.length > 0 && <section className="panel"><h2>صافي كل يوم</h2><BarChart data={data.daily} valueKey="payout" labelKey="day" labelFormat={dateOnly} format={money} /></section>}
      <section className="panel">
        <div className="panel-head"><h2>التحويلات</h2>
          {data.settlements.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => downloadCsv('settlements.csv', [
            { label: 'التاريخ', value: (r) => dateOnly(r.createdAtUtc) }, { label: 'الطلب', value: (r) => r.orderNumber }, { label: 'المبلغ', value: (r) => r.amount },
            { label: 'الحالة', value: (r) => (r.status === 'Paid' ? 'اتحوّل' : 'مستني') }, { label: 'المرجع', value: (r) => r.paymentReference || '' }], data.settlements)}><Download size={15} /> CSV</button>}</div>
        {!data.settlements.length ? <EmptyState icon="wallet" title="مفيش تحويلات لسه">الإدارة بتسجل التحويلات هنا أول بأول.</EmptyState>
          : <div className="table-wrap"><table className="table"><thead><tr><th>التاريخ</th><th>الطلب</th><th>المبلغ</th><th>الحالة</th><th>المرجع</th></tr></thead>
            <tbody>{data.settlements.map((s) => <tr key={s.id}><td>{dateOnly(s.createdAtUtc)}</td><td dir="ltr">{s.orderNumber}</td><td className="num">{money(s.amount)}</td>
              <td><Badge tone={s.status === 'Paid' ? 'herb' : 'saffron'}>{s.status === 'Paid' ? 'اتحوّل' : 'مستني'}</Badge></td><td dir="ltr" className="muted">{s.paymentReference || '—'}</td></tr>)}</tbody></table></div>}
      </section>
    </>}
  </>;
}

const HEADERS = {
  category: ['القسم', 'category', 'تصنيف'], name: ['الصنف', 'اسم الصنف', 'name', 'item'], description: ['الوصف', 'description'],
  price: ['السعر', 'price'], imageUrl: ['الصورة', 'رابط الصورة', 'image', 'imageurl'], isPopular: ['الأكثر طلبًا', 'الأكثر طلبا', 'popular'],
};

/** Upload a CSV (from Excel: "Save as CSV UTF-8") to add or update many dishes at once. */
export function MenuImport({ restaurantId, onClose, onDone }) {
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const template = () => downloadCsv('menu-template.csv', [
    { label: 'القسم', value: (r) => r[0] }, { label: 'الصنف', value: (r) => r[1] }, { label: 'الوصف', value: (r) => r[2] },
    { label: 'السعر', value: (r) => r[3] }, { label: 'الصورة', value: (r) => r[4] }, { label: 'الأكثر طلبًا', value: (r) => r[5] },
  ], [['ساندوتشات', 'شاورما فراخ', 'عيش سوري وثومية', '85', '', 'نعم'], ['مشروبات', 'ليمون نعناع', '', '35', '', '']]);
  const read = async (file) => {
    setError(''); setRows(null); setResult(null);
    if (!file) return;
    if (!/\.(csv|txt)$/i.test(file.name)) return setError('الملف لازم يكون CSV. من إكسل: حفظ باسم ← CSV UTF-8.');
    const table = parseCsv(await file.text());
    if (table.length < 2) return setError('الملف فاضي.');
    const head = table[0].map((h) => h.trim().toLowerCase());
    const col = (key) => head.findIndex((h) => HEADERS[key].some((x) => x.toLowerCase() === h));
    const idx = Object.fromEntries(Object.keys(HEADERS).map((k) => [k, col(k)]));
    if (idx.name < 0 || idx.price < 0) return setError('لازم يكون فيه عمود «الصنف» وعمود «السعر». نزّل النموذج وامشي عليه.');
    const parsed = table.slice(1).map((r) => ({
      category: idx.category >= 0 ? r[idx.category]?.trim() || '' : '', name: r[idx.name]?.trim() || '',
      description: idx.description >= 0 ? r[idx.description]?.trim() || null : null,
      price: Number(String(r[idx.price] || '').replace(/[^\d.٠-٩]/g, '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))),
      imageUrl: idx.imageUrl >= 0 ? r[idx.imageUrl]?.trim() || null : null,
      isPopular: idx.isPopular >= 0 ? ['نعم', 'yes', 'true', '1', 'ايوه'].includes((r[idx.isPopular] || '').trim().toLowerCase()) : null,
    })).filter((r) => r.name);
    setRows(parsed);
  };
  const upload = async () => {
    setBusy(true); setError('');
    try { const r = await managementApi.importMenu(restaurantId, { rows, updateExisting: true }); setResult(r); toast.success(`اتضاف ${num(r.created)} واتحدث ${num(r.updated)}`); onDone(); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return <Modal title="رفع المنيو من ملف" onClose={onClose}
    footer={<div className="dialog-actions"><button className="btn btn-ghost" onClick={onClose}>قفل</button>{rows && !result && <button className="btn btn-primary" onClick={upload} disabled={busy || !rows.length}>{busy && <Spinner />} ارفع {num(rows.length)} صنف</button>}</div>}>
    <ol className="import-steps">
      <li>نزّل النموذج وافتحه في إكسل أو Google Sheets. <button className="link-btn" onClick={template}><Download size={14} /> نموذج CSV</button></li>
      <li>اكتب أصنافك: القسم، الصنف، الوصف، السعر. الأصناف الموجودة بنفس الاسم هيتحدث سعرها.</li>
      <li>احفظه CSV UTF-8 وارفعه هنا.</li>
    </ol>
    <label className="file-drop"><FileUp size={22} /><span>اختار ملف CSV</span><input type="file" accept=".csv,text/csv" onChange={(e) => read(e.target.files?.[0])} /></label>
    {error && <p className="error-box" role="alert">{error}</p>}
    {rows && !result && <div className="table-wrap import-preview"><table className="table"><thead><tr><th>القسم</th><th>الصنف</th><th>السعر</th></tr></thead>
      <tbody>{rows.slice(0, 8).map((r, i) => <tr key={i} className={r.price > 0 ? '' : 'row-error'}><td>{r.category || '—'}</td><td>{r.name}</td><td className="num">{r.price > 0 ? money(r.price) : 'غلط'}</td></tr>)}</tbody></table>
      {rows.length > 8 && <small className="muted">و {num(rows.length - 8)} صنف كمان</small>}</div>}
    {result?.errors?.length > 0 && <div className="hint-box"><b>سطور اتسابت:</b><ul>{result.errors.map((e) => <li key={e}>{e}</li>)}</ul></div>}
  </Modal>;
}
