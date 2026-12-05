import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Phone, MapPin, ArrowRight, RotateCcw, Check, X, CreditCard, CalendarClock, LifeBuoy } from 'lucide-react';
import { connectOrderTracking, deliveryApi, errorMessage, issuesApi, ordersApi, paymentsApi } from '../../services/api';
import { useDialog, useToast } from '../../context/AppProviders';
import { ErrorState, Img, Modal, PageLoader, Spinner, Stars, StatusBadge, useAsync } from '../../components/ui';
import LiveTrackingMap from '../../components/LiveTrackingMap';
import { PAYMENT, PAYMENT_STATUS, PROGRESS_STEPS, STATUS, dateTime, money, num, timeOnly } from '../../lib/format';
import { useReorder } from './OrdersPage';

const STEP_COPY = {
  Pending: 'الطلب وصل للمحل',
  Accepted: 'المحل قبل الطلب',
  Preparing: 'بيتحضّر',
  ReadyForPickup: 'جاهز ومستني المندوب',
  OutForDelivery: 'المندوب في الطريق',
  Delivered: 'اتوصل',
};

function Timeline({ order }) {
  const cancelled = order.status === 'Cancelled';
  const reached = (s) => (order.history || []).find((h) => h.status === s);
  const currentIndex = PROGRESS_STEPS.indexOf(order.status);
  return <ol className="timeline">
    {PROGRESS_STEPS.map((s, i) => {
      const h = reached(s);
      const state = cancelled ? (h ? 'done' : 'off') : i < currentIndex ? 'done' : i === currentIndex ? (s === 'Delivered' ? 'done' : 'current') : 'off';
      return <li key={s} className={`tl-${state}`}><span className="tl-dot">{state === 'done' ? <Check size={13} /> : null}</span><span className="tl-text"><b>{STEP_COPY[s]}</b>{h && <small>{timeOnly(h.createdAtUtc)}</small>}</span></li>;
    })}
    {cancelled && <li className="tl-cancel"><span className="tl-dot"><X size={13} /></span><span className="tl-text"><b>الطلب اتلغى</b><small>{order.cancellationReason}</small></span></li>}
  </ol>;
}

function ReviewBox({ orderId, hasCourier, onDone }) {
  const [ratingValue, setRating] = useState(0);
  const [courierRating, setCourierRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const submit = async (e) => {
    e.preventDefault(); if (!ratingValue) return;
    setBusy(true);
    try { await ordersApi.review(orderId, { rating: ratingValue, comment, courierRating: courierRating || null }); toast.success('شكرًا على تقييمك!'); onDone(); }
    catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  return <form className="panel review-box" id="review" onSubmit={submit}>
    <h2>الأكل كان عامل إيه؟</h2>
    <Stars value={ratingValue} onChange={setRating} size={32} />
    {hasCourier && <div className="courier-rate"><span>والمندوب؟</span><Stars value={courierRating} onChange={setCourierRating} size={24} /></div>}
    <textarea rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="اكتب رأيك للمحل (اختياري)" aria-label="تعليق" />
    <button className="btn btn-primary" disabled={!ratingValue || busy}>{busy && <Spinner />} ابعت التقييم</button>
  </form>;
}

export default function OrderDetailPage() {
  const { id } = useParams();
  const [reporting, setReporting] = useState(false);
  const { data, loading, error, reload } = useAsync(() => ordersApi.get(id), [id]);
  const [tracking, setTracking] = useState(null);
  const dialog = useDialog();
  const toast = useToast();
  const reorder = useReorder();
  const order = data?.order;
  const live = order && ['Accepted', 'Preparing', 'ReadyForPickup', 'OutForDelivery'].includes(order.status);

  useEffect(() => {
    if (!order || ['Delivered', 'Cancelled'].includes(order.status)) return;
    let connection; let disposed = false;
    if (order.status === 'OutForDelivery') deliveryApi.track(id).then((t) => !disposed && setTracking(t)).catch(() => {});
    connectOrderTracking(id, {
      onLocation: (point) => setTracking((t) => ({ ...(t || {}), latestLocation: point, locationIsLive: true })),
      onStatus: () => { reload(); if (!disposed) deliveryApi.track(id).then(setTracking).catch(() => {}); },
      onAssigned: () => reload(),
    }).then((c) => { if (disposed) c.stop(); else connection = c; }).catch(() => {});
    return () => { disposed = true; connection?.stop(); };
  }, [id, order?.status]);

  if (loading && !data) return <PageLoader />;
  if (error) return <div className="container section"><ErrorState message={error} onRetry={reload} /></div>;

  const cancel = async () => {
    const reason = await dialog.prompt({ title: 'إلغاء الطلب', message: 'تقدر تلغي الطلب طالما المحل لسه مقبلوش.', label: 'سبب الإلغاء (اختياري)', confirmText: 'ألغِ الطلب', danger: true });
    if (reason === null) return;
    try { await ordersApi.cancel(id, reason); toast.success(order.paymentStatus !== 'Paid' ? 'الطلب اتلغى' : order.paymentMethod === 'Wallet' ? 'الطلب اتلغى والفلوس رجعت لمحفظتك' : 'الطلب اتلغى، والمبلغ هيرجع لوسيلة الدفع'); reload(); }
    catch (e) { toast.error(errorMessage(e)); reload(); }
  };
  const eta = order.status !== 'Delivered' && order.status !== 'Cancelled'
    ? new Date(new Date(order.createdAtUtc).getTime() + (order.estimatedDeliveryMinutes || 30) * 60000) : null;

  return <div className="container section order-detail">
    <Link to="/orders" className="back-link"><ArrowRight size={16} /> كل الطلبات</Link>
    <header className="od-head">
      <div>
        <h1 className="page-title">{STATUS[order.status]?.label}</h1>
        <p className="muted">طلب <span dir="ltr">{order.orderNumber}</span> من <Link to={`/r/${order.restaurant.id}`} className="link">{order.restaurant.name}</Link></p>
      </div>
      {order.scheduledForUtc && !['Delivered', 'Cancelled'].includes(order.status) && <div className="eta"><small><CalendarClock size={13} /> مجدول</small><b>{dateTime(order.scheduledForUtc)}</b></div>}
      {eta && !order.scheduledForUtc && order.status !== 'AwaitingPayment' && <div className="eta"><small>الوصول المتوقع</small><b>{timeOnly(eta)}</b></div>}
    </header>
    {order.status === 'AwaitingPayment' && <PayBanner orderId={order.id} onPoll={reload} />}

    <div className="od-grid">
      <div className="od-main">
        <section className="panel"><Timeline order={order} />{live && <p className="live-note"><span className="pulse" /> بنحدّث الحالة لحظيًا</p>}</section>

        {order.status === 'OutForDelivery' && tracking && <section className="panel">
          <LiveTrackingMap courier={tracking.latestLocation} destination={tracking.destination} restaurant={tracking.restaurant} />
        </section>}

        {['ReadyForPickup', 'OutForDelivery'].includes(order.status) && order.deliveryCode && <section className="panel code-card">
          <div><b>كود التسليم</b><small>قول الكود ده للمندوب لما يوصلك، من غيره مش هيقدر يسلّم الطلب.</small></div>
          <span className="code" dir="ltr">{order.deliveryCode}</span>
        </section>}

        {order.courier && !['Delivered', 'Cancelled'].includes(order.status) && <section className="panel courier-card">
          <span className="avatar avatar-lg">{order.courier.fullName?.[0] || '؟'}</span>
          <div><small>المندوب</small><b>{order.courier.fullName}</b></div>
          {order.courier.phoneNumber && <a className="btn btn-ghost btn-sm" href={`tel:${order.courier.phoneNumber}`}><Phone size={16} /> اتصل</a>}
        </section>}

        {data.canReview && <ReviewBox orderId={order.id} hasCourier={order.hasCourier} onDone={reload} />}
        {order.review && <section className="panel"><h2>تقييمك</h2><Stars value={order.review.rating} />{order.review.comment && <p>{order.review.comment}</p>}{order.review.courierRating && <p className="muted courier-rate"><span>المندوب</span><Stars value={order.review.courierRating} size={16} /></p>}{order.review.restaurantReply && <blockquote className="reply"><b>رد المحل:</b> {order.review.restaurantReply}</blockquote>}</section>}
        {order.issues?.length > 0 && <section className="panel"><h2>بلاغاتك</h2><ul className="issue-list">{order.issues.map((i) => <li key={i.id}>
          <span className={`badge ${i.status === 'Open' ? 'badge-saffron' : i.status === 'Resolved' ? 'badge-herb' : 'badge-muted'}`}>{i.status === 'Open' ? 'بنراجعه' : i.status === 'Resolved' ? `اتعوّضت ${money(i.refundAmount)}` : 'اتقفل'}</span>
          <div><b>{ISSUE_TYPES[i.type]}</b><p>{i.description}</p>{i.resolutionNote && <small className="muted">رد الدعم: {i.resolutionNote}</small>}</div></li>)}</ul></section>}
      </div>

      <aside className="od-side">
        <section className="panel">
          <h2>تفاصيل الطلب</h2>
          <ul className="od-items">{order.items.map((i) => <li key={i.id}><Img src={i.imageUrl} alt="" /><span>{num(i.quantity)}× {i.productName}{i.optionsSummary && <span className="line-options">{i.optionsSummary}</span>}{i.note && <span className="line-options">ملاحظة: {i.note}</span>}</span><b>{money(i.unitPrice * i.quantity)}</b></li>)}</ul>
          {order.notes && <p className="od-notes">ملاحظاتك: {order.notes}</p>}
          <dl className="sum-lines">
            <div><dt>الأكل</dt><dd>{money(order.subtotal)}</dd></div>
            {order.discountAmount > 0 && <div className="ok-text"><dt>خصم {order.couponCode}</dt><dd>− {money(order.discountAmount)}</dd></div>}
            {order.pointsDiscount > 0 && <div className="ok-text"><dt>خصم {num(order.pointsUsed)} نقطة</dt><dd>− {money(order.pointsDiscount)}</dd></div>}
            <div><dt>التوصيل</dt><dd>{order.deliveryFee ? money(order.deliveryFee) : 'مجاني'}</dd></div>
            {order.serviceFee > 0 && <div><dt>رسوم الخدمة</dt><dd>{money(order.serviceFee)}</dd></div>}
            {order.tipAmount > 0 && <div><dt>بقشيش المندوب</dt><dd>{money(order.tipAmount)}</dd></div>}
            <div className="sum-total"><dt>الإجمالي</dt><dd>{money(order.total)}</dd></div>
          </dl>
          <p className="od-pay"><b>{PAYMENT[order.paymentMethod]}</b><span className="muted">{PAYMENT_STATUS[order.paymentStatus]}</span></p>
          {order.pointsEarned > 0 && <p className="ok-text small">كسبت {num(order.pointsEarned)} نقطة من الطلب ده</p>}
        </section>
        <section className="panel od-address"><MapPin size={18} /><div><b>العنوان</b><small>{order.deliveryAddress}</small><small dir="ltr">{order.customerPhone}</small></div></section>
        <small className="muted">اتطلب {dateTime(order.createdAtUtc)}</small>
        <div className="od-actions">
          {data.canCancel && <button className="btn btn-danger-ghost btn-block" onClick={cancel}>ألغِ الطلب</button>}
          {['Delivered', 'Cancelled'].includes(order.status) && <button className="btn btn-ghost btn-block" onClick={() => reorder(order)}><RotateCcw size={16} /> اطلبه تاني</button>}
          {data.canReport && <button className="btn btn-ghost btn-block" onClick={() => setReporting(true)}><LifeBuoy size={16} /> فيه مشكلة في الطلب؟</button>}
          {order.restaurant.phone && <a className="btn btn-ghost btn-block" href={`tel:${order.restaurant.phone}`}><Phone size={16} /> كلّم المحل</a>}
        </div>
      </aside>
    </div>
    {reporting && <ReportIssue orderId={order.id} onClose={() => setReporting(false)} onDone={() => { setReporting(false); reload(); }} />}
  </div>;
}

const ISSUE_TYPES = { MissingItem: 'صنف ناقص', WrongItem: 'صنف غلط', Quality: 'جودة الأكل', Late: 'التأخير', Courier: 'المندوب', Payment: 'الدفع', Other: 'حاجة تانية' };

function ReportIssue({ orderId, onClose, onDone }) {
  const toast = useToast();
  const [type, setType] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (!type) return setError('اختار نوع المشكلة');
    if (description.trim().length < 5) return setError('اكتب اللي حصل بالتفصيل');
    setBusy(true); setError('');
    try { const r = await issuesApi.report(orderId, { type, description }); toast.success(r.message); onDone(); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return <Modal title="إيه المشكلة؟" onClose={onClose} size="sm"
    footer={<div className="dialog-actions"><button className="btn btn-ghost" onClick={onClose}>رجوع</button><button className="btn btn-primary" onClick={submit} disabled={busy}>{busy && <Spinner />} ابعت البلاغ</button></div>}>
    <div className="chip-grid" role="radiogroup" aria-label="نوع المشكلة">{Object.entries(ISSUE_TYPES).map(([k, label]) =>
      <button key={k} type="button" role="radio" aria-checked={type === k} className={`chip ${type === k ? 'active' : ''}`} onClick={() => setType(k)}>{label}</button>)}</div>
    <label className="field"><span>اللي حصل</span><textarea rows={4} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="مثلًا: البطاطس مكانتش في الكيس" /></label>
    <small className="muted">فريق الدعم هيراجع البلاغ، ولو ليك تعويض هيرجع لمحفظتك.</small>
    {error && <p className="error-box" role="alert">{error}</p>}
  </Modal>;
}

/** Shown while an online payment is unconfirmed: polls the order (the webhook may land a few seconds after redirect) and lets the customer reopen checkout. */
function PayBanner({ orderId, onPoll }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const returned = new URLSearchParams(window.location.search).get('payment') === 'return';
  useEffect(() => { const t = setInterval(onPoll, 4000); return () => clearInterval(t); }, [onPoll]);
  const pay = async () => {
    setBusy(true);
    try { const { checkoutUrl } = await paymentsApi.checkout(orderId); window.location.assign(checkoutUrl); }
    catch (e) { toast.error(errorMessage(e)); setBusy(false); }
  };
  return <section className="panel pay-banner">
    <CreditCard size={22} />
    <div>
      <b>{returned ? 'بنأكد الدفع مع البنك…' : 'الطلب مستني الدفع'}</b>
      <p className="muted">{returned ? 'الصفحة هتتحدث لوحدها أول ما الدفع يتأكد.' : 'الطلب مش هيوصل للمحل غير بعد الدفع. هيتلغى لوحده لو مدفعش خلال ٣٠ دقيقة.'}</p>
    </div>
    <button className="btn btn-primary" onClick={pay} disabled={busy}>{busy ? <Spinner /> : 'ادفع دلوقتي'}</button>
  </section>;
}
