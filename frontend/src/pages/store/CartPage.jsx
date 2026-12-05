import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Trash2, MapPin, Plus, Wallet, Banknote, TicketPercent, ArrowRight, CreditCard, Smartphone, Clock, CalendarClock, Gift, NotebookPen } from 'lucide-react';
import { catalogApi, couponsApi, errorMessage, meApi, ordersApi, walletApi, paymentsApi, platformApi } from '../../services/api';
import { useArea, useAuth, useCart, useToast } from '../../context/AppProviders';
import { EmptyState, Img, Modal, Spinner, Stepper, Toggle } from '../../components/ui';
import AddressForm, { emptyAddress } from '../../components/AddressForm';
import { money } from '../../lib/format';

export default function CartPage() {
  const cart = useCart();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState('');
  const [adding, setAdding] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [payment, setPayment] = useState('CashOnDelivery');
  const [balance, setBalance] = useState(null);
  const [online, setOnline] = useState({ card: false, mobileWallet: false });
  const [rules, setRules] = useState(null);
  const [rewards, setRewards] = useState(null);
  const [tip, setTip] = useState(0);
  const [when, setWhen] = useState(''); // '' = now, otherwise ISO time
  const [usePoints, setUsePoints] = useState(false);
  const [noteFor, setNoteFor] = useState(null);
  useEffect(() => {
    paymentsApi.methods().then(setOnline).catch(() => {});
    platformApi.rules().then(setRules).catch(() => {});
  }, []);
  useEffect(() => { if (user) platformApi.rewards().then(setRewards).catch(() => {}); }, [user?.id]);
  // A dish booked for a later day can only be ordered for that day, so choose a time on it.
  const preorderDay = cart.items.map((x) => x.dailyDate).filter((x) => x && x > localDay(new Date())).sort()[0] || '';
  useEffect(() => {
    if (!preorderDay || !(rules?.maxScheduleDays > 0)) return;
    if (when && localDay(new Date(when)) === preorderDay) return;
    const slot = slotOn(scheduleSlots(rules.maxScheduleDays), preorderDay);
    if (slot) setWhen(slot.value);
  }, [preorderDay, rules?.maxScheduleDays, when]);
  const [code, setCode] = useState('');
  const [coupon, setCoupon] = useState(null);
  const [couponError, setCouponError] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [quote, setQuote] = useState(null);
  const { setArea } = useArea();

  useEffect(() => {
    if (!user) return;
    meApi.addresses().then((rows) => { setAddresses(rows); setAddressId((rows.find((x) => x.isDefault) || rows[0])?.id || ''); }).catch(() => {});
    walletApi.get().then((w) => setBalance(Number(w.balance))).catch(() => {});
  }, [user?.id]);
  useEffect(() => { setCoupon(null); }, [cart.subtotal]);

  // Delivery terms depend on the chosen address's area (zones) and on opening hours.
  const selectedAddress = addresses.find((a) => a.id === addressId);
  useEffect(() => {
    if (!cart.restaurant) return;
    setQuote(null);
    catalogApi.delivery(cart.restaurant.id, selectedAddress?.areaId, selectedAddress?.latitude, selectedAddress?.longitude).then(setQuote).catch(() => setQuote(null));
    if (selectedAddress?.areaId) setArea({ id: selectedAddress.areaId, name: selectedAddress.area, city: '' });
  }, [cart.restaurant?.id, selectedAddress?.id, selectedAddress?.areaId, selectedAddress?.latitude, selectedAddress?.longitude]);

  if (!cart.items.length) return <div className="container section"><EmptyState icon="bag" title="سلتك فاضية" action={<Link to="/" className="btn btn-primary">اختار محل</Link>}>ضيف طلباتك من أي محل وهتلاقيها هنا.</EmptyState></div>;

  const discount = Number(coupon?.discountAmount || 0);
  const deliveryFee = quote ? Number(quote.deliveryFee) : cart.deliveryFee;
  const minOrder = quote ? Number(quote.minOrderAmount) : cart.restaurant?.minOrderAmount || 0;
  const surge = Number(rules?.surgeFee || 0);
  const afterDiscount = cart.subtotal - discount;
  const serviceFee = rules ? Math.max(0, Math.min(Number(rules.serviceFeeMax) > 0 ? Number(rules.serviceFeeMax) : Infinity,
    Number(rules.serviceFeeFixed) + Math.round(afterDiscount * Number(rules.serviceFeePercent) * 100) / 100)) : 0;
  const redeemable = rewards && rules && rewards.points >= rules.minPointsToRedeem && Number(rules.pointValue) > 0
    ? Math.min(rewards.points, Math.floor((afterDiscount * 0.5) / Number(rules.pointValue))) : 0;
  const pointsDiscount = usePoints ? Math.round(redeemable * Number(rules.pointValue) * 100) / 100 : 0;
  const total = afterDiscount - pointsDiscount + deliveryFee + surge + serviceFee + tip;
  const belowMin = Math.max(0, minOrder - cart.subtotal);
  const walletShort = payment === 'Wallet' && balance !== null && balance < total;
  const closed = quote && !quote.isOpen && !when;
  const noDelivery = user && addressId && quote && !quote.delivers;
  const addressNeedsArea = noDelivery && !selectedAddress?.areaId;

  const applyCoupon = async () => {
    setCouponError(''); setCoupon(null);
    if (!code.trim()) return setCouponError('اكتب الكود الأول');
    if (!user) return navigate('/login?next=/cart');
    setCouponBusy(true);
    try { setCoupon(await couponsApi.validate({ code, restaurantId: cart.restaurant.id, subtotal: cart.subtotal })); }
    catch (e) { setCouponError(errorMessage(e, 'الكود ده مش شغال')); }
    finally { setCouponBusy(false); }
  };
  const saveAddress = async (a) => {
    setSavingAddress(true);
    try { const saved = await meApi.addAddress(a); setAddresses((x) => [saved, ...x.map((y) => (saved.isDefault ? { ...y, isDefault: false } : y))]); setAddressId(saved.id); setAdding(false); }
    catch (e) { toast.error(errorMessage(e)); }
    finally { setSavingAddress(false); }
  };
  const placeOrder = async () => {
    setError('');
    if (!user) return navigate('/login?next=/cart');
    if (!addressId) return setError('اختار عنوان التوصيل أو ضيف عنوان جديد.');
    setBusy(true);
    try {
      const order = await ordersApi.create({
        restaurantId: cart.restaurant.id, addressId, paymentMethod: payment, couponCode: coupon?.code || null, notes: cart.notes || null,
        items: cart.items.map((x) => ({ productId: x.id, quantity: x.quantity, optionIds: x.optionIds || [], note: x.note || null })),
        tipAmount: tip, scheduledForUtc: when || null, usePoints: usePoints && redeemable > 0,
      });
      cart.clear();
      if (order.checkoutUrl) { window.location.assign(order.checkoutUrl); return; }
      toast.success(when ? 'طلبك اتجدول، والمحل هيجهزه في ميعاده' : 'طلبك اتبعت للمحل');
      navigate(`/orders/${order.id}`, { replace: true });
    } catch (e) { setError(errorMessage(e, 'مقدرناش نأكد الطلب')); }
    finally { setBusy(false); }
  };

  return <div className="container section checkout">
    <div className="checkout-main">
      <Link to={`/r/${cart.restaurant.id}`} className="back-link"><ArrowRight size={16} /> كمّل تسوّق من {cart.restaurant.name}</Link>
      <h1 className="page-title">مراجعة الطلب</h1>

      <section className="panel">
        <div className="panel-head"><h2>من {cart.restaurant.name}</h2><button className="link-btn danger" onClick={cart.clear}>فضّي السلة</button></div>
        <ul className="cart-lines">{cart.items.map((x) => <li key={x.key}>
          <Img src={x.imageUrl} alt="" />
          <div className="cl-info"><b>{x.name}</b>{x.optionsSummary && <span className="line-options">{x.optionsSummary}</span>}
            {x.note ? <button className="line-note" onClick={() => setNoteFor(x)}><NotebookPen size={13} /> {x.note}</button> : <button className="link-btn line-note-add" onClick={() => setNoteFor(x)}>+ ملاحظة</button>}
            <small>{money(x.price)}</small></div>
          <Stepper size="sm" value={x.quantity} onChange={(v) => cart.setQuantity(x.key, v)} />
          <b className="cl-total">{money(x.price * x.quantity)}</b>
          <button className="icon-btn" aria-label={`شيل ${x.name}`} onClick={() => cart.setQuantity(x.key, 0)}><Trash2 size={17} /></button>
        </li>)}</ul>
        <label className="field"><span>ملاحظات للمحل</span><textarea rows={2} maxLength={500} value={cart.notes} onChange={(e) => cart.setNotes(e.target.value)} placeholder="من غير بصل، الصوص على جنب..." /></label>
      </section>

      <section className="panel">
        <div className="panel-head"><h2>هنوصّل فين؟</h2>{user && <button className="link-btn" onClick={() => setAdding(true)}><Plus size={15} /> عنوان جديد</button>}</div>
        {!user ? <p className="muted">سجّل دخولك عشان تختار عنوانك. <Link to="/login?next=/cart" className="link">دخول</Link></p>
          : addresses.length === 0 ? <button className="add-address" onClick={() => setAdding(true)}><MapPin size={20} /> ضيف عنوان التوصيل</button>
            : <div className="choice-list" role="radiogroup" aria-label="العناوين">{addresses.map((a) => <label key={a.id} className={`choice ${addressId === a.id ? 'active' : ''}`}>
              <input type="radio" name="address" checked={addressId === a.id} onChange={() => setAddressId(a.id)} />
              <MapPin size={18} /><span><b>{a.label}</b><small>{a.fullAddress}</small><small dir="ltr" className="phone">{a.phone}</small></span></label>)}</div>}
        {noDelivery && <p className="error-box" role="alert">{addressNeedsArea
          ? <>العنوان ده مفيهوش منطقة محددة. <Link to="/account?tab=addresses" className="link">عدّل العنوان واختار المنطقة</Link>.</>
          : <>{cart.restaurant.name} مش بيوصل {selectedAddress?.area}. اختار عنوان تاني أو اطلب من محل تاني.</>}</p>}
      </section>

      {rules?.maxScheduleDays > 0 && <section className="panel">
        <div className="panel-head"><h2>عايزه إمتى؟</h2></div>
        <div className="choice-list two" role="radiogroup" aria-label="ميعاد التوصيل">
          <label className={`choice ${!when ? 'active' : ''}`}><input type="radio" name="when" checked={!when} onChange={() => setWhen('')} /><Clock size={18} /><span><b>دلوقتي</b><small>في حوالي {quote?.deliveryMinutes || cart.restaurant.deliveryMinutes} دقيقة</small></span></label>
          <label className={`choice ${when ? 'active' : ''}`}><input type="radio" name="when" checked={!!when} onChange={() => setWhen(scheduleSlots(rules.maxScheduleDays)[0]?.value || '')} /><CalendarClock size={18} /><span><b>جدولة لميعاد</b><small>لحد {rules.maxScheduleDays} أيام قدام</small></span></label>
        </div>
        {preorderDay && <p className="hint-box">في سلتك صنف حجز ليوم {dayFmt.format(new Date(`${preorderDay}T12:00:00`))}، فاخترنالك ميعاد في نفس اليوم.</p>}
        {when && <SchedulePicker days={rules.maxScheduleDays} value={when} onChange={setWhen} />}
      </section>}

      <section className="panel">
        <div className="panel-head"><h2>هتدفع إزاي؟</h2></div>
        <div className="choice-list" role="radiogroup" aria-label="طريقة الدفع">
          <label className={`choice ${payment === 'CashOnDelivery' ? 'active' : ''}`}><input type="radio" name="pay" checked={payment === 'CashOnDelivery'} onChange={() => setPayment('CashOnDelivery')} /><Banknote size={18} /><span><b>كاش عند الاستلام</b><small>جهّز المبلغ للمندوب</small></span></label>
          <label className={`choice ${payment === 'Wallet' ? 'active' : ''}`}><input type="radio" name="pay" checked={payment === 'Wallet'} onChange={() => setPayment('Wallet')} /><Wallet size={18} /><span><b>محفظة لَمّة</b><small>{balance === null ? 'سجّل دخول لعرض رصيدك' : `رصيدك ${money(balance)}`}</small></span></label>
          {online.card && <label className={`choice ${payment === 'Card' ? 'active' : ''}`}><input type="radio" name="pay" checked={payment === 'Card'} onChange={() => setPayment('Card')} /><CreditCard size={18} /><span><b>بطاقة بنكية</b><small>فيزا أو ماستركارد أو ميزة، دفع آمن عبر Paymob</small></span></label>}
          {online.mobileWallet && <label className={`choice ${payment === 'MobileWallet' ? 'active' : ''}`}><input type="radio" name="pay" checked={payment === 'MobileWallet'} onChange={() => setPayment('MobileWallet')} /><Smartphone size={18} /><span><b>محفظة موبايل</b><small>فودافون كاش، أورنج كاش، اتصالات كاش، WE Pay</small></span></label>}
        </div>
        {walletShort && <p className="hint-box">رصيدك مش مكفّي الطلب ده. <Link to="/wallet" className="link">اشحن المحفظة</Link> أو ادفع كاش.</p>}
      </section>
    </div>

    <aside className="summary">
      <h2>الحساب</h2>
      <div className="coupon">
        <TicketPercent size={18} aria-hidden="true" />
        <input value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setCoupon(null); setCouponError(''); }} placeholder="كود خصم" aria-label="كود الخصم" dir="ltr" />
        <button className="btn btn-ghost btn-sm" onClick={applyCoupon} disabled={couponBusy}>{couponBusy ? <Spinner /> : 'طبّق'}</button>
      </div>
      {couponError && <small className="field-error">{couponError}</small>}
      {coupon && <small className="ok-text">الكود {coupon.code} اتطبق</small>}
      <dl className="sum-lines">
        <div><dt>الأكل</dt><dd>{money(cart.subtotal)}</dd></div>
        {discount > 0 && <div className="ok-text"><dt>الخصم</dt><dd>− {money(discount)}</dd></div>}
        {pointsDiscount > 0 && <div className="ok-text"><dt>خصم النقاط</dt><dd>− {money(pointsDiscount)}</dd></div>}
        <div><dt>التوصيل{selectedAddress?.area ? ` لـ ${selectedAddress.area}` : ''}</dt><dd>{deliveryFee + surge ? money(deliveryFee + surge) : 'مجاني'}</dd></div>
        {surge > 0 && <div className="muted small-line"><dt>منها رسوم وقت الذروة</dt><dd>{money(surge)}</dd></div>}
        {serviceFee > 0 && <div><dt>رسوم الخدمة</dt><dd>{money(serviceFee)}</dd></div>}
        {tip > 0 && <div><dt>بقشيش المندوب</dt><dd>{money(tip)}</dd></div>}
        <div className="sum-total"><dt>الإجمالي</dt><dd>{money(total)}</dd></div>
      </dl>
      {redeemable > 0 && <div className="points-row"><Gift size={18} /><span><b>استخدم {redeemable} نقطة</b><small>توفّر {money(redeemable * Number(rules.pointValue))}</small></span><Toggle checked={usePoints} onChange={setUsePoints} /></div>}
      <div className="tip-row">
        <span><b>بقشيش للمندوب</b><small className="muted">كله بيروح للمندوب</small></span>
        <div className="seg" role="radiogroup" aria-label="البقشيش">{[0, 5, 10, 20].map((v) => <button key={v} type="button" role="radio" aria-checked={tip === v} className={tip === v ? 'active' : ''} onClick={() => setTip(v)}>{v ? money(v) : 'لا'}</button>)}</div>
      </div>
      {belowMin > 0 && <p className="hint-box">الحد الأدنى للطلب {money(minOrder)}. ضيف بـ {money(belowMin)} كمان.</p>}
      {closed && <p className="hint-box">المحل مقفول دلوقتي{quote.nextOpening ? `، ${quote.nextOpening}` : ''}.</p>}
      {error && <p className="error-box" role="alert">{error}</p>}
      <button className="btn btn-primary btn-block btn-lg" onClick={placeOrder} disabled={busy || belowMin > 0 || walletShort || closed || noDelivery}>{busy ? <><Spinner /> بنأكد طلبك...</> : user ? <>أكّد الطلب <span className="btn-price">{money(total)}</span></> : 'سجّل دخول واطلب'}</button>
      <small className="hint center">{when ? `هيوصلك ${scheduleLabel(when)}` : `التوصيل في حوالي ${quote?.deliveryMinutes || cart.restaurant.deliveryMinutes} دقيقة`}</small>
    </aside>

    {noteFor && <NoteModal line={noteFor} onClose={() => setNoteFor(null)} onSave={(n) => { cart.setLineNote(noteFor.key, n); setNoteFor(null); }} />}
    {adding && <Modal title="عنوان جديد" onClose={() => setAdding(false)}><AddressForm initial={emptyAddress(user?.phoneNumber || '')} onSubmit={saveAddress} onCancel={() => setAdding(false)} busy={savingAddress} submitText="احفظ واستخدم العنوان" /></Modal>}
  </div>;
}

const dayFmt = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
const timeFmt = new Intl.DateTimeFormat('ar-EG', { hour: 'numeric', minute: '2-digit' });
const scheduleLabel = (iso) => { const d = new Date(iso); return `${dayFmt.format(d)}، ${timeFmt.format(d)}`; };

/** Half-hour slots starting one hour from now. The server re-checks opening hours. */
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Lunch time on the given day when possible, otherwise its first slot. */
const slotOn = (slots, day) => { const same = slots.filter((s) => localDay(new Date(s.value)) === day); return same.find((s) => new Date(s.value).getHours() >= 14) || same[0]; };

function scheduleSlots(days) {
  const start = new Date(Date.now() + 60 * 60000);
  start.setMinutes(start.getMinutes() < 30 ? 30 : 60, 0, 0);
  const end = Date.now() + days * 24 * 3600000;
  const out = [];
  for (let t = start.getTime(); t <= end; t += 30 * 60000) {
    const d = new Date(t);
    if (d.getHours() < 8 && d.getHours() > 2) continue; // skip dead night hours
    out.push({ value: d.toISOString(), day: d.toDateString(), dayLabel: dayFmt.format(d), timeLabel: timeFmt.format(d) });
  }
  return out;
}

function SchedulePicker({ days, value, onChange }) {
  const slots = scheduleSlots(days);
  const dayKeys = [...new Map(slots.map((s) => [s.day, s.dayLabel])).entries()];
  const currentDay = new Date(value).toDateString();
  return <div className="schedule-picker">
    <label className="field"><span>اليوم</span>
      <select value={currentDay} onChange={(e) => onChange(slots.find((s) => s.day === e.target.value)?.value)}>
        {dayKeys.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select></label>
    <label className="field"><span>الساعة</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {slots.filter((s) => s.day === currentDay).map((s) => <option key={s.value} value={s.value}>{s.timeLabel}</option>)}
      </select></label>
  </div>;
}

function NoteModal({ line, onClose, onSave }) {
  const [note, setNote] = useState(line.note || '');
  return <Modal title={`ملاحظة على ${line.name}`} onClose={onClose} size="sm"
    footer={<div className="dialog-actions"><button className="btn btn-ghost" onClick={onClose}>رجوع</button><button className="btn btn-primary" onClick={() => onSave(note)}>احفظ</button></div>}>
    <textarea className="note-input" rows={3} maxLength={200} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="من غير بصل، الصوص على جنب، زيادة شطة..." />
  </Modal>;
}
