import { useEffect, useState } from 'react';
import { AppState, Linking, Platform, Pressable, RefreshControl, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Bike, CheckCircle2, LogOut, MapPin, Navigation, PackageCheck, Phone, Radio, Store, Timer, Wallet } from 'lucide-react-native';
import { Badge, Button, Card, Empty, ErrorBox, Field, Gradient, gradients, IconButton, IconTile, Loader, Row, Screen, Segmented, Sheet, StatusBadge, Toggle, Txt, useAsync } from '../../components/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deliveryApi, errorMessage } from '../../lib/api';
import { CourierCash } from '../../components/CourierCash';
import { syncTracking } from '../../tasks/location';
import { confirm, useAuth, useToast } from '../../context/app';
import { PAYMENT, dateTime, money, num } from '../../lib/format';
import { radius, shadow, useColors } from '../../lib/theme';
import { PHOTOS } from '../../lib/photos';

/** Opens Google Maps / Apple Maps with directions (free, uses the phone's maps app). */
function navigate(lat, lng, address) {
  const dest = lat != null ? `${lat},${lng}` : encodeURIComponent(address || '');
  const url = Platform.OS === 'ios' ? `http://maps.apple.com/?daddr=${dest}` : `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
  Linking.openURL(url).catch(() => {});
}

function Countdown({ until }) {
  const c = useColors();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.round((new Date(until).getTime() - now) / 1000));
  return <Txt weight="bold" color={left < 30 ? c.chili : c.ink}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</Txt>;
}

function Leg({ icon: Icon, label, title, sub, phone, onNav, color }) {
  const c = useColors();
  return <Row gap={12} style={{ paddingVertical: 8 }}>
    <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}><Icon size={16} color="#fff" /></View>
    <View style={{ flex: 1 }}><Txt size={12} muted>{label}</Txt><Txt weight="semibold" lines={1}>{title}</Txt>{!!sub && <Txt size={13} muted lines={2}>{sub}</Txt>}</View>
    {!!phone && <IconButton icon={Phone} label="اتصل" onPress={() => Linking.openURL(`tel:${phone}`)} />}
    {onNav && <IconButton icon={Navigation} label="اتجاهات" color={c.tomato} onPress={onNav} />}
  </Row>;
}

function Job({ o, busy, onOffer, onStatus, sharing }) {
  const c = useColors();
  const cash = o.paymentMethod === 'CashOnDelivery' && o.paymentStatus !== 'Paid';
  if (o.courierAssignmentStatus === 'Pending') {
    return <Card style={{ borderColor: c.tomato, borderWidth: 2, gap: 8 }}>
      <Row><Txt weight="bold" size={17} style={{ flex: 1 }}>طلب جديد مستنيك</Txt><Row gap={4}><Timer size={16} color={c.ink} /><Countdown until={o.courierAssignmentExpiresAtUtc} /></Row></Row>
      <Leg icon={Store} label="استلم من" title={o.restaurant.name} sub={o.restaurant.address} color={c.herb} />
      <Leg icon={MapPin} label="سلّم في" title={o.deliveryAddress} color={c.ink} />
      <Row style={{ justifyContent: 'space-between', backgroundColor: c.surface2, borderRadius: radius.md, padding: 12 }}>
        <Txt>{cash ? 'هتحصّل كاش' : 'مدفوع أونلاين'}</Txt><Txt weight="bold">{money(o.total)}</Txt></Row>
      {o.courierFee > 0 && <Txt size={13} muted>أجرتك: {money(o.courierFee)}{o.tipAmount > 0 ? ` + بقشيش ${money(o.tipAmount)}` : ''}</Txt>}
      <Row gap={10}>
        <Button title="اعتذر" variant="ghost" style={{ flex: 1 }} block disabled={busy} onPress={() => onOffer(o, false)} />
        <Button title="اقبل الطلب" style={{ flex: 2 }} block disabled={busy} onPress={() => onOffer(o, true)} />
      </Row>
    </Card>;
  }
  const live = o.status === 'OutForDelivery';
  return <Card style={{ gap: 6, borderColor: live ? c.tomato : c.line }}>
    <Row><Txt weight="bold" style={{ flex: 1 }}>{o.orderNumber}</Txt><StatusBadge status={o.status} /></Row>
    <Leg icon={Store} label="استلم من" title={o.restaurant.name} sub={o.restaurant.address} phone={o.restaurant.phone} color={c.herb}
      onNav={() => navigate(o.restaurant.latitude, o.restaurant.longitude, o.restaurant.address)} />
    <Leg icon={MapPin} label="سلّم لـ" title={o.customerName} sub={o.deliveryAddress} phone={o.customerPhone} color={c.ink}
      onNav={() => navigate(o.deliveryLatitude, o.deliveryLongitude, o.deliveryAddress)} />
    <Txt size={14}>{o.items.map((i) => `${num(i.quantity)}× ${i.productName}${i.optionsSummary ? ` (${i.optionsSummary})` : ''}${i.note ? ` [${i.note}]` : ''}`).join('، ')}</Txt>
    {!!o.notes && <Txt size={14} color={c.tomato}>ملاحظة: {o.notes}</Txt>}
    <Row style={{ justifyContent: 'space-between', backgroundColor: cash ? c.saffron50 : c.surface2, borderRadius: radius.md, padding: 12, marginTop: 4 }}>
      <Txt weight="medium">{cash ? 'حصّل من العميل' : PAYMENT[o.paymentMethod]}</Txt><Txt weight="bold">{cash ? money(o.total) : 'مدفوع'}</Txt></Row>
    {live && sharing !== 'off' && <Row gap={6}><Radio size={15} color={c.herb} /><Txt size={13} color={c.herb}>{sharing === 'on' ? 'موقعك بيتشارك مع العميل حتى لو قفلت التطبيق' : sharing === 'denied' ? 'اسمح بالموقع من الإعدادات عشان العميل يتابعك' : 'موقعك بيتشارك وإنت فاتح التطبيق'}</Txt></Row>}
    {['Accepted', 'Preparing'].includes(o.status) && <Txt size={14} muted>الطلب لسه بيتحضّر. اتحرك ناحية المطعم.</Txt>}
    {o.status === 'ReadyForPickup' && <Button block size="lg" icon={PackageCheck} title="استلمت الطلب، يلا" disabled={busy} onPress={() => onStatus(o, 'OutForDelivery')} />}
    {live && <Button block size="lg" icon={CheckCircle2} title="سلّمت الطلب" disabled={busy} onPress={() => onStatus(o, 'Delivered')} />}
  </Card>;
}

export default function CourierHome() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, logout } = useAuth();
  const [tab, setTab] = useState('active');
  const me = useAsync(() => deliveryApi.me(), []);
  const jobs = useAsync(() => deliveryApi.myOrders(tab === 'active' ? 'active' : 'past'), [tab]);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState('off');
  const [codeFor, setCodeFor] = useState(null);
  const [code, setCode] = useState('');

  // Refresh every 15s and when the app returns to the foreground.
  useEffect(() => {
    const t = setInterval(() => { if (tab === 'active') jobs.reload(); }, 15000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') { jobs.reload(); me.reload(); } });
    return () => { clearInterval(t); sub.remove(); };
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep background location in sync with the orders that are out for delivery.
  const liveIds = (tab === 'active' && jobs.data ? jobs.data.filter((o) => o.status === 'OutForDelivery' && o.courierAssignmentStatus !== 'Pending').map((o) => o.id) : null);
  const liveKey = liveIds?.join(',');
  useEffect(() => { if (liveIds) syncTracking(liveIds).then(setSharing).catch(() => setSharing('off')); }, [liveKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new offer: vibrate so the courier notices.
  const offers = jobs.data?.filter((o) => o.courierAssignmentStatus === 'Pending').length || 0;
  useEffect(() => { if (offers && Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); }, [offers]);

  if (me.loading && !me.data) return <Loader />;
  if (me.error) return <Screen><ErrorBox message={me.error} onRetry={me.reload} /></Screen>;
  const m = me.data;

  const setShift = async (on) => {
    try { await deliveryApi.setShift(on); me.setData((x) => ({ ...x, isOnShift: on })); toast.success(on ? 'بدأت ورديتك' : 'خلصت الوردية'); }
    catch (e) { toast.error(errorMessage(e)); }
  };
  const onOffer = async (o, accept) => {
    setBusy(true);
    try { if (accept) await deliveryApi.accept(o.id); else await deliveryApi.decline(o.id); toast.success(accept ? 'قبلت الطلب. اتحرك على المطعم.' : 'اعتذرت عن الطلب'); jobs.reload(); me.reload(); }
    catch (e) { toast.error(errorMessage(e)); jobs.reload(); } finally { setBusy(false); }
  };
  const doStatus = async (o, status, deliveryCode) => {
    setBusy(true);
    try {
      await deliveryApi.updateStatus(o.id, status, deliveryCode);
      if (status === 'Delivered') { toast.success('عاش! الطلب اتسلّم'); setCodeFor(null); setCode(''); }
      jobs.reload(); me.reload();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  const onStatus = async (o, status) => {
    if (status !== 'Delivered') return doStatus(o, status);
    if (m.requireDeliveryCode) { setCodeFor(o); return undefined; }
    const cash = o.paymentMethod === 'CashOnDelivery';
    if (await confirm({ title: 'تأكيد التسليم', message: cash ? `اتأكد إنك استلمت ${money(o.total)} كاش.` : 'الطلب مدفوع. سلّمه للعميل.', confirmText: 'اتسلّم' })) return doStatus(o, status);
    return undefined;
  };
  const out = async () => { if (await confirm({ title: 'تسجيل الخروج؟', confirmText: 'اخرج', danger: true })) { await syncTracking([]); await logout(); router.replace('/'); } };
  const stat = (Icon, label, value, sub, tone) => <Card style={[{ flex: 1, gap: 3, padding: 14 }, shadow.md]}>
    <IconTile icon={Icon} tone={tone} size={38} style={{ marginBottom: 4 }} /><Txt weight="bold" size={19}>{value}</Txt><Txt size={12} muted>{label}</Txt>{!!sub && <Txt size={11} muted>{sub}</Txt>}</Card>;

  return <Screen padded={false} edges={[]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => { jobs.reload(); me.reload(); }} tintColor={c.tomato} />}>
    <Gradient colors={m.isOnShift ? gradients.herb : gradients.night} photo={PHOTOS.courier} tint={0.76} style={{ paddingTop: insets.top + 18, paddingHorizontal: 16, paddingBottom: 62, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 }}>
      <Row gap={12}>
        <View style={{ width: 52, height: 52, borderRadius: 18, backgroundColor: 'rgba(255,255,255,.2)', alignItems: 'center', justifyContent: 'center' }}><Bike size={26} color="#fff" /></View>
        <View style={{ flex: 1 }}><Txt size={12.5} color="rgba(255,255,255,.85)">أهلًا يا كابتن</Txt><Txt weight="bold" size={20} color="#fff" lines={1}>{user?.fullName}</Txt></View>
        <IconButton icon={LogOut} label="تسجيل الخروج" color="#fff" onPress={out} style={{ backgroundColor: 'rgba(255,255,255,.2)', borderWidth: 0 }} />
      </Row>
    </Gradient>
    <View style={{ paddingHorizontal: 16 }}>
    <Card style={[{ marginTop: -40, borderColor: m.isOnShift ? c.herb : c.line }, shadow.lg]}>
      <Toggle value={m.isOnShift} onChange={setShift} label={m.isOnShift ? 'إنت في الوردية' : 'إنت برّه الوردية'} sub={m.isOnShift ? 'الطلبات هتتعرض عليك هنا ويوصلك إشعار.' : 'ابدأ الوردية عشان يتبعتلك طلبات.'} />
    </Card>
    <Row gap={12} center={false} style={{ marginTop: 14, alignItems: 'stretch' }}>
      {stat(Bike, 'شغالة', num(m.activeOrders), undefined, 'info')}
      {stat(CheckCircle2, 'النهارده', num(m.deliveredToday), undefined, 'violet')}
    </Row>
    <Row gap={12} center={false} style={{ marginTop: 12, alignItems: 'stretch' }}>
      {stat(Wallet, 'أرباحك النهارده', money(m.earnedToday), `الإجمالي ${money(m.earnedTotal)}`, 'herb')}
    </Row>
    <CourierCash version={m.cashBalance} onChange={me.reload} />
    <View style={{ marginVertical: 16 }}><Segmented value={tab} onChange={setTab} options={[{ value: 'active', label: offers ? `الطلبات (${num(offers)} جديد)` : 'الطلبات' }, { value: 'history', label: 'اللي وصلتها' }]} /></View>
    {jobs.loading && !jobs.data ? <Loader full={false} /> : jobs.error ? <ErrorBox message={jobs.error} onRetry={jobs.reload} />
      : !jobs.data?.length ? <Empty icon="bike" title={tab === 'active' ? 'مفيش طلبات عليك دلوقتي' : 'لسه موصلتش طلبات'}>{tab === 'active' ? (m.isOnShift ? 'أول ما يتعرض عليك طلب هيظهر هنا.' : 'ابدأ الوردية الأول.') : ''}</Empty>
        : tab === 'active' ? <View style={{ gap: 12 }}>{jobs.data.map((o) => <Job key={o.id} o={o} busy={busy} onOffer={onOffer} onStatus={onStatus} sharing={o.status === 'OutForDelivery' ? sharing : 'off'} />)}</View>
          : jobs.data.map((o) => <Pressable key={o.id} style={{ flexDirection: 'row', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line, gap: 10 }}>
            <View style={{ flex: 1 }}><Txt weight="semibold">{o.restaurant.name} ← {o.customerName}</Txt><Txt size={12} muted>{o.orderNumber} · {dateTime(o.deliveredAtUtc)}</Txt></View>
            <View style={{ alignItems: 'flex-end' }}><Txt weight="bold" color={c.herb}>{money((o.courierFee || 0) + (o.tipAmount || 0))}</Txt>{o.status === 'Cancelled' && <Badge>ملغي</Badge>}</View>
          </Pressable>)}

    <Sheet visible={!!codeFor} onClose={() => setCodeFor(null)} title="كود التسليم"
      footer={<Button block size="lg" title="تأكيد التسليم" loading={busy} onPress={() => (code.trim().length === 4 ? doStatus(codeFor, 'Delivered', code.trim()) : toast.error('الكود 4 أرقام'))} />}>
      {codeFor && <Txt style={{ marginBottom: 14 }}>{codeFor.paymentMethod === 'CashOnDelivery' ? `استلم ${money(codeFor.total)} كاش، وبعدين ` : ''}اطلب من العميل الكود المكون من 4 أرقام اللي ظاهر في صفحة طلبه.</Txt>}
      <Field value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={4} autoFocus placeholder="1234" textAlign="center" inputStyle={{ fontSize: 28, letterSpacing: 12 }} />
    </Sheet>
    </View>
  </Screen>;
}
