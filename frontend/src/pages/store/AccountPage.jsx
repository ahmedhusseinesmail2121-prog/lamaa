import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MapPin, Pencil, Trash2, Plus, LogOut, Wallet, ReceiptText, Gift } from 'lucide-react';
import { errorMessage, meApi } from '../../services/api';
import { useAuth, useDialog, useToast } from '../../context/AppProviders';
import { EmptyState, Field, Modal, PageLoader, Spinner, Tabs, useAsync } from '../../components/ui';
import AddressForm, { emptyAddress } from '../../components/AddressForm';
import RestaurantCard from '../../components/RestaurantCard';
import PushToggle from '../../components/PushToggle';
import { isPhone, money, num } from '../../lib/format';

function Profile({ me, onSaved }) {
  const { updateUser } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ fullName: me.fullName, phoneNumber: me.phoneNumber || '', email: me.email || '' });
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    if (form.phoneNumber && !isPhone(form.phoneNumber)) return toast.error('رقم الموبايل غير صحيح');
    setBusy(true);
    try { const u = await meApi.update(form); updateUser({ fullName: u.fullName, phoneNumber: u.phoneNumber }); toast.success('اتحفظت بياناتك'); onSaved(); }
    catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  return <form className="panel form-narrow" onSubmit={save}>
    <Field label="الاسم"><input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required /></Field>
    <Field label="البريد الإلكتروني" hint={me.email ? 'مينفعش يتغير' : 'ضيف بريدك عشان توصلك الفواتير وتقدر تسترجع حسابك'}><input type="email" value={form.email} disabled={!!me.email} onChange={(e) => setForm({ ...form, email: e.target.value })} dir="ltr" /></Field>
    <Field label="الموبايل"><input value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })} inputMode="tel" dir="ltr" placeholder="01xxxxxxxxx" /></Field>
    <button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} احفظ التغييرات</button>
  </form>;
}

function Addresses({ phone }) {
  const { data, loading, reload } = useAsync(() => meApi.addresses(), []);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const dialog = useDialog();
  const toast = useToast();
  const save = async (a) => {
    setBusy(true);
    try { editing.id ? await meApi.updateAddress(editing.id, a) : await meApi.addAddress(a); toast.success('اتحفظ العنوان'); setEditing(null); reload(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  const remove = async (a) => {
    if (!await dialog.confirm({ title: 'تمسح العنوان؟', message: a.fullAddress, confirmText: 'امسح', danger: true })) return;
    await meApi.deleteAddress(a.id).catch(() => {}); reload();
  };
  if (loading) return <PageLoader />;
  return <div>
    {!data.length ? <EmptyState icon="pin" title="مفيش عناوين محفوظة" action={<button className="btn btn-primary" onClick={() => setEditing(emptyAddress(phone))}><Plus size={16} /> ضيف عنوان</button>}>احفظ عنوان البيت والشغل عشان تطلب أسرع.</EmptyState>
      : <><ul className="address-list">{data.map((a) => <li key={a.id} className="panel address-item">
        <MapPin size={20} /><div><b>{a.label} {a.isDefault && <span className="badge badge-herb">الأساسي</span>}</b><small>{a.fullAddress}</small><small dir="ltr" className="phone">{a.phone}</small></div>
        <div className="row-actions"><button className="icon-btn" aria-label="تعديل" onClick={() => setEditing(a)}><Pencil size={17} /></button><button className="icon-btn" aria-label="مسح" onClick={() => remove(a)}><Trash2 size={17} /></button></div>
      </li>)}</ul>
        <button className="btn btn-ghost" onClick={() => setEditing(emptyAddress(phone))}><Plus size={16} /> عنوان جديد</button></>}
    {editing && <Modal title={editing.id ? 'تعديل العنوان' : 'عنوان جديد'} onClose={() => setEditing(null)}>
      <AddressForm initial={{ ...emptyAddress(phone), ...editing }} onSubmit={save} onCancel={() => setEditing(null)} busy={busy} />
    </Modal>}
  </div>;
}

function Favorites() {
  const { data, loading } = useAsync(() => meApi.favorites(), []);
  if (loading) return <PageLoader />;
  return !data.length ? <EmptyState icon="heart" title="لسه مفيش مفضلة" action={<Link to="/" className="btn btn-primary">اكتشف المحلات</Link>}>دوس على القلب في أي محل عشان يتحفظ هنا.</EmptyState>
    : <div className="r-grid">{data.map((r) => <RestaurantCard key={r.id} restaurant={r} />)}</div>;
}

function Password({ hasPassword = true }) {
  const toast = useToast();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    if (form.newPassword.length < 8) return toast.error('كلمة المرور الجديدة 8 حروف على الأقل');
    if (form.newPassword !== form.confirm) return toast.error('كلمتين المرور مش زي بعض');
    setBusy(true);
    try { await meApi.changePassword(form); toast.success('اتغيرت كلمة المرور'); setForm({ currentPassword: '', newPassword: '', confirm: '' }); }
    catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  return <form className="panel form-narrow" onSubmit={save}>
    {hasPassword ? <Field label="كلمة المرور الحالية"><input type="password" autoComplete="current-password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} required /></Field>
      : <p className="hint-box">حسابك بيدخل بكود الموبايل. تقدر تعمل كلمة مرور كمان عشان تدخل بيها.</p>}
    <Field label="كلمة المرور الجديدة" hint="8 حروف على الأقل"><input type="password" autoComplete="new-password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} required /></Field>
    <Field label="أكّد كلمة المرور الجديدة"><input type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} required /></Field>
    <button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} غيّر كلمة المرور</button>
  </form>;
}

export default function AccountPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'addresses';
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { data: me, loading, reload } = useAsync(() => meApi.get(), []);
  useEffect(() => { window.scrollTo(0, 0); }, [tab]);
  if (loading || !me) return <PageLoader />;
  return <div className="container section narrow">
    <header className="account-head">
      <span className="avatar avatar-xl">{me.fullName[0]}</span>
      <div><h1 className="page-title">{me.fullName}</h1><p className="muted" dir="ltr">{me.email || me.phoneNumber}</p></div>
      <button className="btn btn-ghost btn-sm" onClick={() => { logout(); navigate('/'); }}><LogOut size={16} /> خروج</button>
    </header>
    <div className="account-stats">
      <Link to="/orders" className="mini-stat"><ReceiptText size={18} /><b>{num(me.ordersCount)}</b><small>طلب</small></Link>
      <Link to="/wallet" className="mini-stat"><Wallet size={18} /><b>{money(me.walletBalance)}</b><small>في المحفظة</small></Link>
      <Link to="/rewards" className="mini-stat"><Gift size={18} /><b>{num(me.loyaltyPoints || 0)}</b><small>نقطة</small></Link>
    </div>
    <PushToggle />
    <Tabs value={tab} onChange={(t) => setParams({ tab: t })} tabs={[
      { value: 'addresses', label: 'عناويني' }, { value: 'favorites', label: 'المفضلة' }, { value: 'profile', label: 'بياناتي' }, { value: 'password', label: 'كلمة المرور' },
    ]} />
    {tab === 'profile' && <Profile me={me} onSaved={reload} />}
    {tab === 'addresses' && <Addresses phone={me.phoneNumber} />}
    {tab === 'favorites' && <Favorites />}
    {tab === 'password' && <Password hasPassword={me.hasPassword} />}
  </div>;
}
