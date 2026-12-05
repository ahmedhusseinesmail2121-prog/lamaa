import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { PartyPopper, Users } from 'lucide-react-native';
import { Button, Empty, ErrorBox, Field, Img, Loader, Row, Screen, TopBar, Txt, useAsync } from '../components/ui';
import { AreaChip, CartBar, RestaurantCard, Section } from '../components/store';
import { catalogApi, homeFoodApi } from '../lib/api';
import { useArea } from '../context/app';
import { money, num } from '../lib/format';
import { homeFood, radius, shadow, useColors } from '../lib/theme';

function DailyCard({ dish }) {
  const c = useColors();
  const soldOut = dish.portionsLeft <= 0;
  return <Pressable onPress={() => router.push(`/restaurant/${dish.restaurantId}?product=${dish.id}`)} accessibilityRole="button" accessibilityLabel={dish.name}
    style={({ pressed }) => [{ width: 190, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, padding: 8, opacity: soldOut ? 0.6 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }, shadow.sm]}>
    <Img uri={dish.imageUrl} name={dish.name} style={{ width: '100%', aspectRatio: 4 / 3 }} radius={radius.md} />
    <View style={{ position: 'absolute', top: 16, start: 16, backgroundColor: homeFood.clay, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 2 }}>
      <Txt size={11.5} weight="bold" color="#fff">{dish.isTomorrow ? 'احجز لبكرة' : 'النهارده'}</Txt></View>
    <Txt weight="bold" lines={1} style={{ marginTop: 8 }}>{dish.name}</Txt>
    <Txt size={12} muted lines={1}>من {dish.kitchenName}</Txt>
    <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
      <Txt weight="bold" color={c.tomato}>{money(dish.price)}</Txt>
      <Txt size={12} weight="semibold" color={c.herb}>{soldOut ? 'خلص' : `فاضل ${num(dish.portionsLeft)}`}</Txt>
    </Row>
  </Pressable>;
}

/** Home food: dishes of the day, home kitchens, group orders and banquets. */
export default function HomeKitchens() {
  const c = useColors();
  const { area } = useArea();
  const [code, setCode] = useState('');
  const list = useAsync(() => catalogApi.restaurants({ areaId: area?.id, storeType: 'HomeKitchen' }), [area?.id]);
  const daily = useAsync(() => homeFoodApi.daily(area?.id).catch(() => []), [area?.id]);
  const join = () => { const key = code.trim().toUpperCase(); if (key.length >= 6) { setCode(''); router.push(`/lamma/${key}`); } };

  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <Screen padded={false}>
      <TopBar title="أكل بيتي" sub="من بيوت المنوفية لحد باب بيتك" />
      <View style={{ paddingHorizontal: 16 }}>
        <AreaChip />
        <Row gap={10} style={{ marginTop: 14 }}>
          <Button variant="ghost" icon={PartyPopper} title="عندك عزومة؟" onPress={() => router.push('/banquets')} style={{ flex: 1 }} block />
        </Row>

        <Section title="طبخة النهارده وبكرة">
          {daily.loading && !daily.data ? <Loader full={false} /> : daily.data?.length
            ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 6 }}>{daily.data.map((d) => <DailyCard key={d.id} dish={d} />)}</ScrollView>
            : <Txt muted size={13.5}>لسه محدش نزّل طبخة النهارده.</Txt>}
        </Section>

        <Section title="دخلت على لَمّة حد؟">
          <Row gap={10}>
            <Field icon={Users} placeholder="اكتب كود اللَمّة" value={code} onChangeText={setCode} autoCapitalize="characters" maxLength={12} style={{ flex: 1, marginBottom: 0 }} />
            <Button title="ادخل" onPress={join} disabled={code.trim().length < 6} />
          </Row>
          <Txt muted size={12.5} style={{ marginTop: 6 }}>عشان تعمل لَمّة جديدة افتح أي مطبخ ودوس «اعمل لَمّة».</Txt>
        </Section>

        <Section title="مطابخ بلدنا">
          {list.loading && !list.data ? <Loader full={false} /> : list.error ? <ErrorBox message={list.error} onRetry={list.reload} />
            : !list.data?.length ? <Empty icon="store" title="لسه مفيش مطابخ هنا">جرّب منطقة تانية.</Empty>
              : list.data.map((r) => <RestaurantCard key={r.id} r={r} />)}
        </Section>
        <View style={{ height: 70 }} />
      </View>
    </Screen>
    <CartBar />
  </View>;
}
