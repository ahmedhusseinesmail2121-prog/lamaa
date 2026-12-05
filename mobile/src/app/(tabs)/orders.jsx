import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ChevronLeft, RotateCcw, Star } from 'lucide-react-native';
import { Button, Empty, ErrorBox, H2, Img, Row, Screen, Segmented, Skeleton, StatusBadge, Txt, useAsync } from '../../components/ui';
import { useReorder } from '../../components/reorder';
import { ordersApi } from '../../lib/api';
import { useAuth } from '../../context/app';
import { dateTime, money, num, PROGRESS_STEPS } from '../../lib/format';
import { radius, shadow, useColors } from '../../lib/theme';
import { PHOTOS } from '../../lib/photos';

/** Compact progress bar for orders that are still on their way. */
function Progress({ status }) {
  const c = useColors();
  const idx = PROGRESS_STEPS.indexOf(status);
  if (idx < 0 || status === 'Delivered') return null;
  return <Row gap={5} style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
    {PROGRESS_STEPS.map((s, i) => <View key={s} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i <= idx ? c.tomato : c.line }} />)}
  </Row>;
}

export default function OrdersScreen() {
  const c = useColors();
  const { user } = useAuth();
  const [scope, setScope] = useState('active');
  const { data, loading, error, reload } = useAsync(() => (user ? ordersApi.mine(scope) : Promise.resolve([])), [scope, user?.id]);
  const reorder = useReorder();
  useFocusEffect(useCallback(() => { if (user) reload(); }, [user?.id])); // eslint-disable-line react-hooks/exhaustive-deps

  if (!user) return <Screen><H2>طلباتي</H2><Empty icon="receipt" title="سجّل دخولك" action={<Button size="lg" title="سجّل دخول" onPress={() => router.push('/login')} />}>عشان تتابع طلباتك وتطلبها تاني بضغطة.</Empty></Screen>;
  return <Screen refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={c.tomato} />}>
    <H2 style={{ marginBottom: 14 }}>طلباتي</H2>
    <Segmented value={scope} onChange={setScope} options={[{ value: 'active', label: 'شغالة' }, { value: 'past', label: 'السابقة' }]} />
    <View style={{ marginTop: 16 }}>
      {loading && !data ? [0, 1, 2].map((i) => <Skeleton key={i} style={{ height: 104, marginBottom: 12, borderRadius: radius.lg }} />)
        : error ? <ErrorBox message={error} onRetry={reload} />
          : !data.length ? <Empty icon={scope === 'active' ? 'bike' : 'receipt'} title={scope === 'active' ? 'مفيش طلبات شغالة' : 'مفيش طلبات سابقة'} action={<Button title="اطلب حاجة" onPress={() => router.navigate('/')} />}>
            {scope === 'active' ? 'أول ما تطلب هتتابع طلبك من هنا لحظة بلحظة.' : 'طلباتك اللي اتوصلت هتظهر هنا.'}</Empty>
            : data.map((o) => <View key={o.id} style={[{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, marginBottom: 14 }, shadow.sm]}>
              <Pressable onPress={() => router.push(`/order/${o.id}`)} style={({ pressed }) => ({ flexDirection: 'row', gap: 12, padding: 14, alignItems: 'center', opacity: pressed ? 0.8 : 1 })}>
                <Img uri={o.restaurant.logoUrl || o.restaurant.imageUrl} fallback={PHOTOS.restaurant} style={{ width: 60, height: 60 }} radius={radius.md} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Row><Txt weight="bold" size={16} style={{ flex: 1 }} lines={1}>{o.restaurant.name}</Txt><StatusBadge status={o.status} /></Row>
                  <Txt size={12.5} muted lines={1}>{o.items.map((i) => `${num(i.quantity)}× ${i.productName}`).join('، ')}</Txt>
                  <Row><Txt size={11.5} muted style={{ flex: 1 }}>{dateTime(o.createdAtUtc)}</Txt><Txt weight="bold" size={15} color={c.tomato}>{money(o.total)}</Txt></Row>
                </View>
                <ChevronLeft size={18} color={c.muted} />
              </Pressable>
              <Progress status={o.status} />
              {o.status === 'Delivered' && <Row style={{ borderTopWidth: 1, borderTopColor: c.line, paddingHorizontal: 14, paddingVertical: 10 }}>
                <Button size="sm" variant="soft" icon={RotateCcw} title="اطلبه تاني" onPress={() => reorder(o)} />
                {!o.hasReview && <Button size="sm" variant="ghost" icon={Star} title="قيّم الطلب" onPress={() => router.push(`/order/${o.id}`)} />}
              </Row>}
            </View>)}
    </View>
  </Screen>;
}
