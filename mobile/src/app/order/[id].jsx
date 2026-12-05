import { useEffect, useState } from 'react';
import { AppState, Linking, Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Check, CreditCard, LifeBuoy, Phone, RotateCcw, X } from 'lucide-react-native';
import { Badge, Button, Card, Chip, Divider, ErrorBox, Field, Gradient, gradients, H3, Img, Loader, Row, Screen, Sheet, Stars, TopBar, Txt, useAsync } from '../../components/ui';
import OsmMap from '../../components/OsmMap';
import { useReorder } from '../../components/reorder';
import { connectOrderTracking, deliveryApi, errorMessage, ordersApi, paymentsApi } from '../../lib/api';
import { confirm, useToast } from '../../context/app';
import { PAYMENT, PAYMENT_STATUS, PROGRESS_STEPS, STATUS, dateTime, money, num, timeOnly } from '../../lib/format';
import { radius, shadow, useColors } from '../../lib/theme';
import { PHOTOS } from '../../lib/photos';

const STEP_COPY = { Pending: 'الطلب وصل للمحل', Accepted: 'المحل قبل الطلب', Preparing: 'بيتحضّر', ReadyForPickup: 'جاهز ومستني المندوب', OutForDelivery: 'المندوب في الطريق', Delivered: 'اتوصل' };
const ISSUE_TYPES = { MissingItem: 'صنف ناقص', WrongItem: 'صنف غلط', Quality: 'جودة الأكل', Late: 'التأخير', Courier: 'المندوب', Payment: 'الدفع', Other: 'حاجة تانية' };

const HERO_PHOTOS = { Accepted: 'grill', Preparing: 'grill', ReadyForPickup: 'bag', OutForDelivery: 'courier', Delivered: 'spread' };
const HERO_COLORS = { Delivered: gradients.herb, Cancelled: gradients.night };

/** Big status banner: current state, plus the expected or scheduled time when there is one. */
function Hero({ order, eta }) {
  const time = order.scheduledForUtc ? dateTime(order.scheduledForUtc) : eta ? timeOnly(eta) : null;
  return <View style={[{ borderRadius: radius.xl }, shadow.lg]}>
    <Gradient colors={HERO_COLORS[order.status] || gradients.brand} photo={PHOTOS[HERO_PHOTOS[order.status] || 'restaurant']} style={{ borderRadius: radius.xl, padding: 22, minHeight: 170, justifyContent: 'center', alignItems: 'center', gap: 6 }}>
      <Txt weight="bold" size={20} color="#fff" center>{STATUS[order.status]?.label || order.status}</Txt>
      {!!time && <><Txt size={12.5} color="rgba(255,255,255,.85)" center>{order.scheduledForUtc ? 'مجدول لـ' : 'الوصول المتوقع'}</Txt>
        <Txt weight="bold" size={order.scheduledForUtc ? 20 : 32} color="#fff" center>{time}</Txt></>}
    </Gradient>
  </View>;
}

function Timeline({ order }) {
  const c = useColors();
  const cancelled = order.status === 'Cancelled';
  const idx = PROGRESS_STEPS.indexOf(order.status);
  return <View>
    {PROGRESS_STEPS.map((s, i) => {
      const h = order.history.find((x) => x.status === s);
      const state = cancelled ? (h ? 'done' : 'off') : i < idx ? 'done' : i === idx ? (s === 'Delivered' ? 'done' : 'current') : 'off';
      const color = state === 'off' ? c.lineStrong : state === 'current' ? c.tomato : c.herb;
      return <Row key={s} gap={12} center={false} style={{ minHeight: 44 }}>
        <View style={{ alignItems: 'center', width: 24 }}>
          <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: state === 'off' ? c.surface2 : color, borderWidth: state === 'off' ? 2 : 0, borderColor: c.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
            {state === 'done' && <Check size={14} color="#fff" strokeWidth={3} />}{state === 'current' && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' }} />}</View>
          {i < PROGRESS_STEPS.length - 1 && <View style={{ width: 2, flex: 1, minHeight: 18, backgroundColor: state === 'done' ? c.herb : c.line }} />}
        </View>
        <View style={{ flex: 1, paddingBottom: 10 }}>
          <Txt weight={state === 'current' ? 'bold' : 'medium'} muted={state === 'off'}>{STEP_COPY[s]}</Txt>
          {h && <Txt size={12} muted>{timeOnly(h.createdAtUtc)}</Txt>}
        </View>
      </Row>;
    })}
    {cancelled && <Row gap={12}><View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.chili, alignItems: 'center', justifyContent: 'center' }}><X size={14} color="#fff" /></View>
      <View><Txt weight="bold">الطلب اتلغى</Txt>{!!order.cancellationReason && <Txt size={13} muted>{order.cancellationReason}</Txt>}</View></Row>}
  </View>;
}

function ReviewSheet({ order, onClose, onDone }) {
  const toast = useToast();
  const [rating, setRating] = useState(0);
  const [courier, setCourier] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!rating) return toast.error('اختار عدد النجوم');
    setBusy(true);
    try { await ordersApi.review(order.id, { rating, comment, courierRating: courier || null }); toast.success('شكرًا على تقييمك'); onDone(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
    return undefined;
  };
  return <Sheet visible onClose={onClose} title="قيّم الطلب" footer={<Button block title="ابعت التقييم" loading={busy} onPress={send} />}>
    <Txt weight="medium" style={{ marginBottom: 8 }}>الأكل من {order.restaurant.name}</Txt>
    <Stars value={rating} onChange={setRating} size={34} />
    {order.hasCourier && <><Txt weight="medium" style={{ marginTop: 18, marginBottom: 8 }}>والمندوب؟</Txt><Stars value={courier} onChange={setCourier} size={28} /></>}
    <Field style={{ marginTop: 18 }} label="تعليق (اختياري)" value={comment} onChangeText={setComment} multiline maxLength={1000} />
  </Sheet>;
}

function ReportSheet({ orderId, onClose, onDone }) {
  const toast = useToast();
  const [type, setType] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!type) return toast.error('اختار نوع المشكلة');
    if (text.trim().length < 5) return toast.error('اكتب اللي حصل بالتفصيل');
    setBusy(true);
    try { const r = await ordersApi.report(orderId, { type, description: text }); toast.success(r.message); onDone(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
    return undefined;
  };
  return <Sheet visible onClose={onClose} title="إيه المشكلة؟" footer={<Button block title="ابعت البلاغ" loading={busy} onPress={send} />}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>{Object.entries(ISSUE_TYPES).map(([k, l]) => <Chip key={k} label={l} active={type === k} onPress={() => setType(k)} />)}</View>
    <Field label="اللي حصل" value={text} onChangeText={setText} multiline maxLength={1000} placeholder="مثلًا: البطاطس مكانتش في الكيس" hint="فريق الدعم هيراجع البلاغ، ولو ليك تعويض هيرجع لمحفظتك." />
  </Sheet>;
}

export default function OrderScreen() {
  const { id } = useLocalSearchParams();
  const c = useColors();
  const toast = useToast();
  const reorder = useReorder();
  const { data, loading, error, reload } = useAsync(() => ordersApi.get(id), [id]);
  const [tracking, setTracking] = useState(null);
  const [sheet, setSheet] = useState('');
  const order = data?.order;

  // Live updates over SignalR, plus a refresh when the app comes back to the foreground (e.g. after paying).
  useEffect(() => {
    if (!order || ['Delivered', 'Cancelled'].includes(order.status)) return undefined;
    let conn; let disposed = false;
    if (order.status === 'OutForDelivery') deliveryApi.track(id).then((t) => !disposed && setTracking(t)).catch(() => {});
    connectOrderTracking(id, {
      onLocation: (p) => setTracking((t) => ({ ...(t || {}), latestLocation: p })),
      onStatus: () => { reload(); deliveryApi.track(id).then((t) => !disposed && setTracking(t)).catch(() => {}); },
      onAssigned: () => reload(),
    }).then((x) => { if (disposed) x.stop(); else conn = x; }).catch(() => {});
    const sub = AppState.addEventListener('change', (s) => s === 'active' && reload());
    const poll = order.status === 'AwaitingPayment' ? setInterval(reload, 4000) : null;
    return () => { disposed = true; conn?.stop(); sub.remove(); if (poll) clearInterval(poll); };
  }, [id, order?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading && !data) return <Loader />;
  if (error) return <Screen><TopBar title="الطلب" /><ErrorBox message={error} onRetry={reload} /></Screen>;
  const cancel = async () => {
    if (!await confirm({ title: 'تلغي الطلب؟', message: 'تقدر تلغي طالما المحل لسه مقبلوش.', confirmText: 'ألغِ الطلب', danger: true })) return;
    try { await ordersApi.cancel(id, null); toast.success(order.paymentStatus === 'Paid' ? 'الطلب اتلغى والمبلغ هيرجعلك' : 'الطلب اتلغى'); reload(); }
    catch (e) { toast.error(errorMessage(e)); reload(); }
  };
  const pay = async () => {
    try { const { checkoutUrl } = await paymentsApi.checkout(id); await WebBrowser.openBrowserAsync(checkoutUrl); reload(); }
    catch (e) { toast.error(errorMessage(e)); }
  };
  const eta = !['Delivered', 'Cancelled', 'AwaitingPayment'].includes(order.status) && !order.scheduledForUtc
    ? new Date(new Date(order.createdAtUtc).getTime() + (order.estimatedDeliveryMinutes || 30) * 60000) : null;
  const pt = (p) => (p?.latitude != null ? { lat: Number(p.latitude), lng: Number(p.longitude) } : null);
  const points = tracking ? { courier: pt(tracking.latestLocation), home: pt(tracking.destination), restaurant: pt(tracking.restaurant) } : null;
  const sum = (label, value, color) => <Row style={{ justifyContent: 'space-between', paddingVertical: 3 }}><Txt muted={!color} color={color}>{label}</Txt><Txt color={color}>{value}</Txt></Row>;

  return <Screen padded={false}>
    <TopBar title="تتبع الطلب" sub={`طلب ${order.orderNumber} من ${order.restaurant.name}`} />
    <View style={{ padding: 16, gap: 14 }}>
      {order.status === 'AwaitingPayment' && <Card style={{ borderColor: c.saffron, backgroundColor: c.saffron50, gap: 10 }}>
        <Row gap={10}><CreditCard size={22} color={c.tomato} /><View style={{ flex: 1 }}><Txt weight="bold">الطلب مستني الدفع</Txt><Txt size={13} muted>الطلب مش هيوصل للمحل غير بعد الدفع، وهيتلغى لوحده بعد 30 دقيقة.</Txt></View></Row>
        <Button title="ادفع دلوقتي" onPress={pay} block />
      </Card>}

      <Hero order={order} eta={eta} />

      {order.status === 'OutForDelivery' && points && <View style={{ height: 240, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: c.line }}>
        <OsmMap points={points} center={points.courier ? [points.courier.lat, points.courier.lng] : points.home ? [points.home.lat, points.home.lng] : undefined} zoom={15} style={{ flex: 1 }} />
      </View>}

      {['ReadyForPickup', 'OutForDelivery'].includes(order.status) && !!order.deliveryCode && <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}><Txt weight="bold">كود التسليم</Txt><Txt size={13} muted>قوله للمندوب لما يوصلك. من غيره مش هيقدر يسلّم الطلب.</Txt></View>
        <Txt weight="bold" size={30} color={c.tomato} style={{ letterSpacing: 6 }}>{order.deliveryCode}</Txt>
      </Card>}

      {order.courier && !['Delivered', 'Cancelled'].includes(order.status) && <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.saffron, alignItems: 'center', justifyContent: 'center' }}><Txt weight="bold" size={18} color="#2A1A1F">{order.courier.fullName[0]}</Txt></View>
        <View style={{ flex: 1 }}><Txt size={12} muted>المندوب</Txt><Txt weight="bold">{order.courier.fullName}</Txt></View>
        {!!order.courier.phoneNumber && <Button size="sm" variant="ghost" icon={Phone} title="اتصل" onPress={() => Linking.openURL(`tel:${order.courier.phoneNumber}`)} />}
      </Card>}

      <Card><Timeline order={order} /></Card>

      {data.canReview && <Button block variant="soft" title="قيّم الطلب" onPress={() => setSheet('review')} />}
      {order.review && <Card style={{ gap: 6 }}><H3>تقييمك</H3><Stars value={order.review.rating} />{!!order.review.comment && <Txt>{order.review.comment}</Txt>}
        {!!order.review.courierRating && <Row><Txt muted size={13}>المندوب</Txt><Stars value={order.review.courierRating} size={14} /></Row>}
        {!!order.review.restaurantReply && <Txt size={13} muted>رد المحل: {order.review.restaurantReply}</Txt>}</Card>}

      {order.issues?.length > 0 && <Card style={{ gap: 10 }}><H3>بلاغاتك</H3>{order.issues.map((i) => <View key={i.id} style={{ gap: 4 }}>
        <Row><Txt weight="semibold" style={{ flex: 1 }}>{ISSUE_TYPES[i.type]}</Txt><Badge tone={i.status === 'Open' ? 'saffron' : i.status === 'Resolved' ? 'herb' : 'muted'}>{i.status === 'Open' ? 'بنراجعه' : i.status === 'Resolved' ? `اتعوّضت ${money(i.refundAmount)}` : 'اتقفل'}</Badge></Row>
        <Txt size={14}>{i.description}</Txt>{!!i.resolutionNote && <Txt size={13} muted>رد الدعم: {i.resolutionNote}</Txt>}</View>)}</Card>}

      <Card>
        <H3 style={{ marginBottom: 8 }}>تفاصيل الطلب</H3>
        {order.items.map((i) => <Row key={i.id} gap={10} style={{ paddingVertical: 8 }} center={false}>
          <Img uri={i.imageUrl} name={i.productName} style={{ width: 44, height: 44 }} radius={radius.sm} />
          <View style={{ flex: 1 }}><Txt>{num(i.quantity)}× {i.productName}</Txt>{!!i.optionsSummary && <Txt size={12} muted>{i.optionsSummary}</Txt>}{!!i.note && <Txt size={12} color={c.tomato}>ملاحظة: {i.note}</Txt>}</View>
          <Txt weight="medium">{money(i.unitPrice * i.quantity)}</Txt>
        </Row>)}
        <Divider />
        {sum('الأكل', money(order.subtotal))}
        {order.discountAmount > 0 && sum(`خصم ${order.couponCode || ''}`, `− ${money(order.discountAmount)}`, c.herb)}
        {order.pointsDiscount > 0 && sum(`خصم ${num(order.pointsUsed)} نقطة`, `− ${money(order.pointsDiscount)}`, c.herb)}
        {sum('التوصيل', order.deliveryFee ? money(order.deliveryFee) : 'مجاني')}
        {order.serviceFee > 0 && sum('رسوم الخدمة', money(order.serviceFee))}
        {order.tipAmount > 0 && sum('بقشيش المندوب', money(order.tipAmount))}
        <Divider />
        <Row style={{ justifyContent: 'space-between', backgroundColor: c.tomato50, borderRadius: radius.md, padding: 13 }}><Txt weight="bold" size={17}>الإجمالي</Txt><Txt weight="bold" size={20} color={c.tomato}>{money(order.total)}</Txt></Row>
        <Txt size={13} muted style={{ marginTop: 6 }}>{PAYMENT[order.paymentMethod]} · {PAYMENT_STATUS[order.paymentStatus]}</Txt>
        {order.pointsEarned > 0 && <Txt size={13} color={c.herb}>كسبت {num(order.pointsEarned)} نقطة من الطلب ده</Txt>}
        <Txt size={13} muted style={{ marginTop: 6 }}>التوصيل لـ: {order.deliveryAddress}</Txt>
      </Card>

      {data.canCancel && <Button block variant="danger" icon={X} title="ألغِ الطلب" onPress={cancel} />}
      {order.status === 'Delivered' && <Button block variant="ghost" icon={RotateCcw} title="اطلبه تاني" onPress={() => reorder(order)} />}
      {data.canReport && <Button block variant="ghost" icon={LifeBuoy} title="فيه مشكلة في الطلب؟" onPress={() => setSheet('report')} />}
      {!!order.restaurant.phone && <Pressable onPress={() => Linking.openURL(`tel:${order.restaurant.phone}`)} style={{ alignSelf: 'center', padding: 8 }}><Txt color={c.tomato} weight="medium">اتصل بالمحل</Txt></Pressable>}
    </View>
    {sheet === 'review' && <ReviewSheet order={order} onClose={() => setSheet('')} onDone={() => { setSheet(''); reload(); }} />}
    {sheet === 'report' && <ReportSheet orderId={order.id} onClose={() => setSheet('')} onDone={() => { setSheet(''); reload(); }} />}
  </Screen>;
}
