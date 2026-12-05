import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { Phone } from 'lucide-react-native';
import { Badge, Button, Card, CardTitle, Chip, Empty, ErrorBox, Field, Loader, Notice, Row, Screen, TopBar, Txt, useAsync } from '../components/ui';
import { catalogApi, errorMessage, homeFoodApi } from '../lib/api';
import { confirm, useArea, useAuth, useToast } from '../context/app';
import { dateOnly, isPhone, money, num, rating } from '../lib/format';
import { radius, useColors } from '../lib/theme';

const STATUS = { Open: 'مستنية عروض', Accepted: 'اتفقتوا', Cancelled: 'ملغية' };
const isoDay = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const DAYS = Array.from({ length: 30 }, (_, i) => isoDay(i + 1));
const dayLabel = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric', month: 'short' });

function RequestForm({ onCreated }) {
  const { user } = useAuth();
  const { area } = useArea();
  const toast = useToast();
  const areas = useAsync(() => catalogApi.areas(), []);
  const [form, setForm] = useState({ areaId: area?.id || '', eventDate: DAYS[1], people: '15', budget: '', details: '', phone: user?.phoneNumber || '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const submit = async () => {
    setError('');
    if (!form.areaId) return setError('اختار المنطقة.');
    if (!(Number(form.people) >= 5)) return setError('عدد الأفراد 5 على الأقل.');
    if (!isPhone(form.phone)) return setError('اكتب رقم موبايل مصري صحيح.');
    if (form.details.trim().length < 10) return setError('اكتب عايز إيه بالتفصيل شوية.');
    setBusy(true);
    try {
      const r = await homeFoodApi.createBanquet({ ...form, people: Number(form.people), budget: form.budget ? Number(form.budget) : null });
      toast.success(r.notifiedKitchens ? `طلبك وصل لـ ${num(r.notifiedKitchens)} مطبخ` : 'طلبك اتسجل. لسه مفيش مطابخ في منطقتك.');
      setForm((f) => ({ ...f, details: '', budget: '' }));
      onCreated();
    } catch (e) { setError(errorMessage(e, 'مقدرناش نبعت الطلب')); }
    finally { setBusy(false); }
    return undefined;
  };
  const chips = (items, key) => <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
    {items.map((x) => <Chip key={x.value} label={x.label} active={form[key] === x.value} onPress={() => set(key)(x.value)} />)}</ScrollView>;
  return <Card>
    <CardTitle title="احكيلنا عن العزومة" />
    <Txt size={13.5} weight="medium" style={{ marginBottom: 6 }}>المنطقة</Txt>
    {chips((areas.data || []).map((a) => ({ value: a.id, label: a.name })), 'areaId')}
    <Txt size={13.5} weight="medium" style={{ marginBottom: 6 }}>يوم العزومة</Txt>
    {chips(DAYS.map((d) => ({ value: d, label: dayLabel(d) })), 'eventDate')}
    <Field label="عدد الأفراد" value={form.people} onChangeText={set('people')} keyboardType="number-pad" />
    <Field label="الميزانية (اختياري)" value={form.budget} onChangeText={set('budget')} keyboardType="number-pad" />
    <Field label="رقم الموبايل" hint="بيظهر بس للمطبخ اللي تقبل عرضه" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
    <Field label="عايز إيه؟" value={form.details} onChangeText={set('details')} multiline maxLength={1000} placeholder="مثلًا: محشي وفراخ ورز معمر على الغدا" />
    {!!error && <Notice tone="chili" style={{ marginBottom: 12 }}>{error}</Notice>}
    <Button block title="ابعت للمطابخ" loading={busy} onPress={submit} />
  </Card>;
}

/** Banquets: describe the event, get offers from nearby home kitchens, accept one. */
export default function Banquets() {
  const c = useColors();
  const { user, ready } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => (user ? homeFoodApi.myBanquets() : Promise.resolve([])), [user?.id]);
  const run = async (fn, done) => { try { await fn(); toast.success(done); reload(); } catch (e) { toast.error(errorMessage(e)); } };
  const accept = async (b, q) => {
    if (await confirm({ title: 'تقبل العرض ده؟', message: `${q.kitchenName} بمبلغ ${money(q.price)}. رقمك هيظهر للمطبخ ورقمه هيظهر لك، والدفع بينكم مباشرة.`, confirmText: 'اقبل العرض' }))
      run(() => homeFoodApi.acceptQuote(b.id, q.id), 'العرض اتقبل. كلّم المطبخ واتفقوا.');
  };
  const cancel = async (b) => { if (await confirm({ title: 'تلغي العزومة؟', confirmText: 'إلغي', danger: true })) run(() => homeFoodApi.cancelBanquet(b.id), 'اتلغت'); };

  return <Screen padded={false}>
    <TopBar title="عزومتك علينا" sub="مطابخ البيوت تبعتلك عروضها" />
    <View style={{ paddingHorizontal: 16, gap: 14 }}>
      {ready && !user ? <><Notice>سجّل دخولك عشان تطلب عزومة.</Notice><Button block title="دخول" onPress={() => router.push('/login')} /></> : <>
        <RequestForm onCreated={reload} />
        <Txt weight="bold" size={19}>عزوماتي</Txt>
        {loading && !data ? <Loader full={false} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <Empty icon="food" title="لسه مطلبتش عزومة" />
          : data.map((b) => <Card key={b.id}>
            <CardTitle title={`${num(b.people)} فرد · ${dateOnly(b.eventDate)}`} sub={b.areaName} action={<Badge tone="saffron">{STATUS[b.status] || b.status}</Badge>} />
            <Txt>{b.details}</Txt>{b.budget > 0 && <Txt muted size={13}>الميزانية {money(b.budget)}</Txt>}
            {!b.quotes.length && <Txt muted size={13} style={{ marginTop: 8 }}>لسه مفيش عروض.</Txt>}
            {b.quotes.map((q) => <View key={q.id} style={{ marginTop: 10, padding: 12, borderRadius: radius.md, backgroundColor: q.status === 'Accepted' ? c.herb50 : c.surface2, opacity: q.status === 'Rejected' ? 0.5 : 1, gap: 6 }}>
              <Row><Txt weight="bold" style={{ flex: 1 }}>{q.kitchenName}{q.ratingCount > 0 ? `  ★ ${rating(q.rating)}` : ''}</Txt><Txt weight="bold" color={c.tomato}>{money(q.price)}</Txt></Row>
              {!!q.note && <Txt size={13}>{q.note}</Txt>}
              {b.status === 'Open' && <Button size="sm" title="اقبل" onPress={() => accept(b, q)} />}
              {!!q.phone && <Button size="sm" variant="ghost" icon={Phone} title={q.phone} onPress={() => Linking.openURL(`tel:${q.phone}`)} />}
            </View>)}
            {b.status === 'Open' && <Button size="sm" variant="danger" title="إلغي العزومة" onPress={() => cancel(b)} style={{ marginTop: 12 }} />}
          </Card>)}
      </>}
    </View>
  </Screen>;
}
