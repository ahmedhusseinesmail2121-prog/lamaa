import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { AlertCircle, Banknote, CalendarClock, Clock, CreditCard, Gift, HeartHandshake, MapPin, NotebookPen, Plus, Receipt, Smartphone, Trash2, Wallet } from 'lucide-react-native';
import { Button, Card, CardTitle, Chip, Choice, Divider, Empty, Field, H2, Img, Notice, Row, Screen, Sheet, Stepper, Toggle, Txt } from '../../components/ui';
import { catalogApi, couponsApi, errorMessage, meApi, ordersApi, paymentsApi, platformApi, walletApi } from '../../lib/api';
import { useArea, useAuth, useCart, useToast } from '../../context/app';
import { money, num } from '../../lib/format';
import { radius, useColors } from '../../lib/theme';

const dayFmt = (d) => d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'short' });
const timeFmt = (d) => d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });
function slots(days) {
  const start = new Date(Date.now() + 60 * 60000);
  start.setMinutes(start.getMinutes() < 30 ? 30 : 60, 0, 0);
  const out = [];
  for (let t = start.getTime(); t <= Date.now() + days * 864e5; t += 30 * 60000) {
    const d = new Date(t);
    if (d.getHours() < 8 && d.getHours() > 2) continue;
    out.push({ value: d.toISOString(), day: d.toDateString(), dayLabel: dayFmt(d), timeLabel: timeFmt(d) });
  }
  return out;
}

const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Lunch time on the given day when possible, otherwise its first slot. */
const slotOn = (all, day) => { const same = all.filter((s) => localDay(new Date(s.value)) === day); return same.find((s) => new Date(s.value).getHours() >= 14) || same[0]; };

function Line({ x, onNote }) {
  const c = useColors();
  const cart = useCart();
  return <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line }}>
    <Img uri={x.imageUrl} name={x.name} style={{ width: 72, height: 72 }} radius={radius.md} />
    <View style={{ flex: 1, gap: 3 }}>
      <Txt weight="semibold">{x.name}</Txt>
      {!!x.optionsSummary && <Txt size={13} muted>{x.optionsSummary}</Txt>}
      <Pressable onPress={() => onNote(x)} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: x.note ? c.saffron50 : 'transparent', borderRadius: 8, paddingHorizontal: x.note ? 8 : 0, paddingVertical: 2 }}>
        <NotebookPen size={13} color={x.note ? c.ink : c.tomato} /><Txt size={13} color={x.note ? c.ink : c.tomato} weight="medium">{x.note || 'ضيف ملاحظة'}</Txt>
      </Pressable>
      <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
        <Txt weight="bold" size={15.5} color={c.tomato}>{money(x.price * x.quantity)}</Txt>
        <Stepper size="sm" value={x.quantity} onChange={(v) => cart.setQuantity(x.key, v)} />
      </Row>
    </View>
  </View>;
}

export default function CartScreen() {
  const c = useColors();
  const cart = useCart();
  const { user } = useAuth();
  const { area, setArea } = useArea();
  const toast = useToast();
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState('');
  const [quote, setQuote] = useState(null);
  const [rules, setRules] = useState(null);
  const [online, setOnline] = useState({ card: false, mobileWallet: false });
  const [balance, setBalance] = useState(null);
  const [rewards, setRewards] = useState(null);
  const [payment, setPayment] = useState('CashOnDelivery');
  const [when, setWhen] = useState('');
  const [tip, setTip] = useState(0);
  const [usePoints, setUsePoints] = useState(false);
  const [code, setCode] = useState('');
  const [coupon, setCoupon] = useState(null);
  const [couponError, setCouponError] = useState('');
  const [noteFor, setNoteFor] = useState(null);
  const [noteText, setNoteText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // A dish booked for a later day can only be ordered for that day, so choose a time on it.
  const preorderDay = cart.items.map((x) => x.dailyDate).filter((x) => x && x > localDay(new Date())).sort()[0] || '';
  useEffect(() => {
    if (!preorderDay || !(rules?.maxScheduleDays > 0)) return;
    if (when && localDay(new Date(when)) === preorderDay) return;
    const slot = slotOn(slots(rules.maxScheduleDays), preorderDay);
    if (slot) setWhen(slot.value);
  }, [preorderDay, rules?.maxScheduleDays, when]);

  const known = useRef(null);
  const loadAddresses = () => meApi.addresses().then((rows) => {
    const added = known.current && rows.find((a) => !known.current.includes(a.id)); // just created: select it
    known.current = rows.map((a) => a.id);
    setAddresses(rows);
    setAddressId((cur) => added?.id || (rows.some((a) => a.id === cur) ? cur : (rows.find((a) => a.isDefault) || rows[0])?.id || ''));
  }).catch(() => {});
  useEffect(() => {
    platformApi.rules().then(setRules).catch(() => {});
    paymentsApi.methods().then(setOnline).catch(() => {});
  }, []);
  useEffect(() => { known.current = null; }, [user?.id]);
  // Reload on every visit: addresses, wallet and points may have changed on another screen.
  useFocusEffect(useCallback(() => {
    if (!user) return;
    loadAddresses();
    walletApi.get().then((w) => setBalance(Number(w.balance))).catch(() => {});
    meApi.rewards().then(setRewards).catch(() => {});
  }, [user?.id])); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setCoupon(null); }, [cart.subtotal]);
  const selected = addresses.find((a) => a.id === addressId);
  useEffect(() => {
    if (!cart.restaurant) return;
    setQuote(null);
    catalogApi.delivery(cart.restaurant.id, selected?.areaId, selected?.latitude, selected?.longitude).then(setQuote).catch(() => {});
    if (selected?.areaId && selected.areaId !== area?.id) setArea({ id: selected.areaId, name: selected.area, city: '' });
  }, [cart.restaurant?.id, selected?.id, selected?.latitude, selected?.longitude]); // eslint-disable-line react-hooks/exhaustive-deps

  const allSlots = useMemo(() => (rules?.maxScheduleDays ? slots(rules.maxScheduleDays) : []), [rules?.maxScheduleDays]);
  if (!cart.items.length) return <Screen><H2>السلة</H2><Empty icon="food" title="سلتك فاضية" action={<Button size="lg" title="اختار محل" onPress={() => router.navigate('/')} />}>ضيف طلباتك من أي محل وهتلاقيها هنا.</Empty></Screen>;

  const discount = Number(coupon?.discountAmount || 0);
  const deliveryFee = quote ? Number(quote.deliveryFee) : cart.restaurant.deliveryFee;
  const minOrder = quote ? Number(quote.minOrderAmount) : cart.restaurant.minOrderAmount || 0;
  const surge = Number(rules?.surgeFee || 0);
  const afterDiscount = cart.subtotal - discount;
  const serviceFee = rules ? Math.max(0, Math.min(Number(rules.serviceFeeMax) > 0 ? Number(rules.serviceFeeMax) : Infinity, Number(rules.serviceFeeFixed) + Math.round(afterDiscount * Number(rules.serviceFeePercent) * 100) / 100)) : 0;
  const redeemable = rewards && rules && rewards.points >= rules.minPointsToRedeem && Number(rules.pointValue) > 0 ? Math.min(rewards.points, Math.floor((afterDiscount * 0.5) / Number(rules.pointValue))) : 0;
  const pointsDiscount = usePoints ? Math.round(redeemable * Number(rules.pointValue) * 100) / 100 : 0;
  const total = afterDiscount - pointsDiscount + deliveryFee + surge + serviceFee + tip;
  const belowMin = Math.max(0, minOrder - cart.subtotal);
  const closed = Boolean(quote && !quote.isOpen && !when);
  const noDelivery = Boolean(user && addressId && quote && !quote.delivers);
  const walletShort = payment === 'Wallet' && balance !== null && balance < total;
  const day = when ? new Date(when).toDateString() : '';

  const applyCoupon = async () => {
    setCouponError(''); setCoupon(null);
    if (!code.trim()) return setCouponError('اكتب الكود الأول');
    try { setCoupon(await couponsApi.validate({ code: code.trim().toUpperCase(), restaurantId: cart.restaurant.id, subtotal: cart.subtotal })); }
    catch (e) { setCouponError(errorMessage(e, 'الكود ده مش شغال')); }
    return undefined;
  };
  const place = async () => {
    setError('');
    if (!user) return router.push('/login');
    if (!addressId) return setError('اختار عنوان التوصيل أو ضيف عنوان جديد.');
    setBusy(true);
    try {
      const order = await ordersApi.create({
        restaurantId: cart.restaurant.id, addressId, paymentMethod: payment, couponCode: coupon?.code || null, notes: cart.notes || null,
        items: cart.items.map((x) => ({ productId: x.id, quantity: x.quantity, optionIds: x.optionIds || [], note: x.note || null })),
        tipAmount: tip, scheduledForUtc: when || null, usePoints: usePoints && redeemable > 0,
      });
      cart.clear();
      router.push(`/order/${order.id}`);
      if (order.checkoutUrl) await WebBrowser.openBrowserAsync(order.checkoutUrl, { toolbarColor: c.bg, controlsColor: c.tomato });
      else toast.success(when ? 'طلبك اتجدول' : 'طلبك اتبعت للمحل');
    } catch (e) { setError(errorMessage(e, 'مقدرناش نأكد الطلب')); }
    finally { setBusy(false); }
    return undefined;
  };
  const sumRow = (label, value, color) => <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}><Txt muted={!color} color={color}>{label}</Txt><Txt color={color} weight="medium">{value}</Txt></Row>;

  return <Screen footer={<View style={{ gap: 6 }}>
    {!!error && <Txt color={c.chili} center size={14}>{error}</Txt>}
    <Button size="lg" block loading={busy} disabled={belowMin > 0 || closed || noDelivery || walletShort}
      title={!user ? 'سجّل دخولك وكمّل' : `${payment === 'Card' || payment === 'MobileWallet' ? 'ادفع وأكّد' : 'أكّد الطلب'}  ·  ${money(total)}`} onPress={place} />
  </View>}>
    <H2>السلة</H2>
    <Txt muted>من {cart.restaurant.name}</Txt>

    <Card style={{ marginTop: 14, paddingVertical: 4 }}>
      {cart.items.map((x) => <Line key={x.key} x={x} onNote={(l) => { setNoteFor(l); setNoteText(l.note || ''); }} />)}
      <Row style={{ justifyContent: 'space-between', paddingTop: 10 }}>
        <Pressable onPress={() => router.push(`/restaurant/${cart.restaurant.id}`)} style={{ flexDirection: 'row', gap: 4, alignItems: 'center', paddingVertical: 6 }}><Plus size={16} color={c.tomato} /><Txt color={c.tomato} weight="semibold">ضيف أصناف</Txt></Pressable>
        <Pressable onPress={cart.clear} style={{ flexDirection: 'row', gap: 4, alignItems: 'center', paddingVertical: 6 }}><Trash2 size={15} color={c.muted} /><Txt muted size={14}>فضّي السلة</Txt></Pressable>
      </Row>
      <Field placeholder="ملاحظات للمحل (اختياري)" value={cart.notes} onChangeText={cart.setNotes} multiline maxLength={500} style={{ marginTop: 8, marginBottom: 12 }} />
    </Card>

    {user && <Card style={{ marginTop: 14 }}>
      <CardTitle icon={MapPin} title="هنوصّل فين؟" action={<Button size="sm" variant="soft" icon={Plus} title="جديد" accessibilityLabel="عنوان جديد" onPress={() => router.push('/address')} />} />
      {!addresses.length ? <Txt muted>ضيف عنوانك عشان نعرف نوصلك.</Txt>
        : addresses.map((a) => <Choice key={a.id} selected={addressId === a.id} onPress={() => setAddressId(a.id)} icon={MapPin} title={a.label || a.area || 'عنوان'} sub={[a.area, a.street, a.building && `عمارة ${a.building}`].filter(Boolean).join('، ')} />)}
      {noDelivery && <Txt color={c.chili} size={14}>المحل ده مش بيوصل للعنوان ده.</Txt>}
    </Card>}

    {rules?.maxScheduleDays > 0 && <Card style={{ marginTop: 14 }}>
      <CardTitle icon={Clock} tone="info" title="عايزه إمتى؟" />
      <Choice selected={!when} onPress={() => setWhen('')} icon={Clock} title="دلوقتي" sub={`في حوالي ${num(quote?.deliveryMinutes || cart.restaurant.deliveryMinutes)} دقيقة`} />
      <Choice selected={!!when} onPress={() => setWhen(allSlots[0]?.value || '')} icon={CalendarClock} title="جدولة لميعاد" sub={`لحد ${num(rules.maxScheduleDays)} أيام قدام`} />
      {!!when && <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
          {[...new Map(allSlots.map((s) => [s.day, s.dayLabel])).entries()].map(([k, label]) => <Chip key={k} label={label} active={day === k} onPress={() => setWhen(allSlots.find((s) => s.day === k).value)} />)}
        </ScrollView>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          {allSlots.filter((s) => s.day === day).map((s) => <Chip key={s.value} label={s.timeLabel} active={when === s.value} onPress={() => setWhen(s.value)} />)}
        </View>
      </>}
    </Card>}

    <Card style={{ marginTop: 14 }}>
      <CardTitle icon={Wallet} tone="violet" title="هتدفع إزاي؟" />
      <Choice selected={payment === 'CashOnDelivery'} onPress={() => setPayment('CashOnDelivery')} icon={Banknote} title="كاش عند الاستلام" sub="جهّز المبلغ للمندوب" />
      <Choice selected={payment === 'Wallet'} onPress={() => setPayment('Wallet')} icon={Wallet} title="محفظة لَمّة" sub={balance === null ? 'سجّل دخول لعرض رصيدك' : `رصيدك ${money(balance)}`} />
      {online.card && <Choice selected={payment === 'Card'} onPress={() => setPayment('Card')} icon={CreditCard} title="بطاقة بنكية" sub="فيزا أو ماستركارد أو ميزة، دفع آمن عبر Paymob" />}
      {online.mobileWallet && <Choice selected={payment === 'MobileWallet'} onPress={() => setPayment('MobileWallet')} icon={Smartphone} title="محفظة موبايل" sub="فودافون كاش، أورنج كاش، اتصالات كاش، WE Pay" />}
      {walletShort && <Txt color={c.chili} size={14}>رصيد المحفظة مش كفاية. اشحنها من الموقع أو اختار طريقة تانية.</Txt>}
    </Card>

    <Card style={{ marginTop: 14 }}>
      <CardTitle icon={Receipt} tone="herb" title="الحساب" />
      <Row gap={8}>
        <Field placeholder="كود خصم" value={code} onChangeText={(t) => { setCode(t.toUpperCase()); setCoupon(null); setCouponError(''); }} autoCapitalize="characters" style={{ flex: 1, marginBottom: 0 }} textAlign="left" />
        <Button title="طبّق" variant="ghost" onPress={applyCoupon} />
      </Row>
      {!!couponError && <Txt color={c.chili} size={13} style={{ marginTop: 4 }}>{couponError}</Txt>}
      {coupon && <Txt color={c.herb} size={13} style={{ marginTop: 4 }}>اتطبق الكود {coupon.code}</Txt>}
      <Divider />
      {sumRow('الأكل', money(cart.subtotal))}
      {discount > 0 && sumRow('الخصم', `− ${money(discount)}`, c.herb)}
      {pointsDiscount > 0 && sumRow('خصم النقاط', `− ${money(pointsDiscount)}`, c.herb)}
      {sumRow(`التوصيل${selected?.area ? ` لـ ${selected.area}` : ''}`, deliveryFee + surge ? money(deliveryFee + surge) : 'مجاني')}
      {serviceFee > 0 && sumRow('رسوم الخدمة', money(serviceFee))}
      {tip > 0 && sumRow('بقشيش المندوب', money(tip))}
      <Divider />
      <Row style={{ justifyContent: 'space-between', backgroundColor: c.tomato50, borderRadius: radius.md, padding: 13 }}><Txt weight="bold" size={17}>الإجمالي</Txt><Txt weight="bold" size={21} color={c.tomato}>{money(total)}</Txt></Row>
      {redeemable > 0 && <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8 }}>
        <Row gap={10}><Gift size={20} color={c.herb} /><View style={{ flex: 1 }}><Toggle value={usePoints} onChange={setUsePoints} label={`استخدم ${num(redeemable)} نقطة`} sub={`توفّر ${money(redeemable * Number(rules.pointValue))}`} /></View></Row>
      </View>}
      <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12, gap: 8 }}>
        <CardTitle icon={HeartHandshake} tone="saffron" title="بقشيش للمندوب" sub="كله بيروح للمندوب" style={{ marginBottom: 2 }} />
        <Row gap={8}>{[0, 5, 10, 20].map((v) => <Pressable key={v} onPress={() => setTip(v)} accessibilityRole="radio" accessibilityState={{ selected: tip === v }}
          style={{ flex: 1, height: 40, borderRadius: radius.pill, borderWidth: 1.5, borderColor: tip === v ? c.tomato : c.line, backgroundColor: tip === v ? c.tomato50 : c.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Txt weight="semibold" size={14} color={tip === v ? c.tomato : c.ink}>{v ? money(v) : 'لا'}</Txt></Pressable>)}</Row>
      </View>
      {belowMin > 0 && <Notice icon={AlertCircle} style={{ marginTop: 12 }}>فاضل {money(belowMin)} وتوصل للحد الأدنى للطلب.</Notice>}
      {closed && <Notice icon={Clock} style={{ marginTop: 12 }}>المحل مقفول دلوقتي{quote.nextOpening ? `، ${quote.nextOpening}` : ''}. تقدر تجدول الطلب.</Notice>}
    </Card>

    <Sheet visible={!!noteFor} onClose={() => setNoteFor(null)} title={noteFor ? `ملاحظة على ${noteFor.name}` : ''}
      footer={<Button block title="احفظ" onPress={() => { cart.setLineNote(noteFor.key, noteText); setNoteFor(null); }} />}>
      <Field value={noteText} onChangeText={setNoteText} multiline maxLength={200} autoFocus placeholder="من غير بصل، الصوص على جنب، زيادة شطة..." />
    </Sheet>
  </Screen>;
}
