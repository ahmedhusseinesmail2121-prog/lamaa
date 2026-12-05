import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Bell, ChefHat, ChevronLeft, Search, SlidersHorizontal, TicketPercent } from 'lucide-react-native';
import { MAIN_TYPES, STORE_TYPES } from '../../lib/storeTypes';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip, ErrorBox, Gradient, IconButton, IconTile, Img, Row, Screen, Skeleton, Txt, Empty, Button, useAsync } from '../../components/ui';
import { AreaChip, CartBar, RestaurantCard, Section } from '../../components/store';
import { catalogApi } from '../../lib/api';
import { useArea, useAuth } from '../../context/app';
import { offerText } from '../../lib/format';
import { gradients, homeFood, MAX_WIDTH, radius, shadow, useColors } from '../../lib/theme';
import { PHOTOS, photoFor } from '../../lib/photos';
import { Image } from 'expo-image';

const SORTS = [{ value: '', label: 'المقترح' }, { value: 'rating', label: 'الأعلى تقييمًا' }, { value: 'fastest', label: 'الأسرع' }, { value: 'deliveryFee', label: 'أقل توصيل' }];

function Banners({ banners }) {
  const c = useColors();
  const [index, setIndex] = useState(0);
  const screen = useWindowDimensions().width;
  const w = Math.min(screen, MAX_WIDTH) - 32;
  if (!banners?.length) return null;
  return <View style={{ marginTop: 16 }}>
    <FlatList data={banners} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={(b) => b.id}
      snapToInterval={w + 12} decelerationRate="fast" contentContainerStyle={{ gap: 12 }}
      onMomentumScrollEnd={(e) => setIndex(Math.round(Math.abs(e.nativeEvent.contentOffset.x) / (w + 12)))}
      renderItem={({ item: b }) => <Pressable onPress={() => b.linkUrl?.startsWith('/') && router.push(b.linkUrl.replace(/^\/r\//, '/restaurant/'))} accessibilityLabel={b.title}
        style={{ width: w, aspectRatio: 2.1, borderRadius: radius.lg, overflow: 'hidden' }}>
        <Img uri={b.imageUrl} name={b.title} style={{ position: 'absolute', width: '100%', height: '100%' }} />
        <View style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: 'rgba(42,26,31,.45)' }} />
        <View style={{ flex: 1, justifyContent: 'flex-end', padding: 16, gap: 4 }}>
          <Txt weight="bold" size={20} color="#fff" lines={2}>{b.title}</Txt>
          {!!b.subtitle && <Txt color="#fff" size={13} lines={1} style={{ opacity: 0.92 }}>{b.subtitle}</Txt>}
          {!!b.buttonText && <View style={{ alignSelf: 'flex-start', marginTop: 6, backgroundColor: c.saffron, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 5 }}><Txt weight="bold" size={13} color="#2A1A1F">{b.buttonText}</Txt></View>}
        </View>
      </Pressable>} />
    {banners.length > 1 && <Row gap={6} style={{ justifyContent: 'center', marginTop: 10 }}>{banners.map((b, i) => <View key={b.id} style={{ width: i === index ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i === index ? c.tomato : c.lineStrong }} />)}</Row>}
  </View>;
}

function Cuisine({ label, photo, active, onPress }) {
  const c = useColors();
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }} style={({ pressed }) => ({ alignItems: 'center', width: 80, gap: 6, transform: [{ scale: pressed ? 0.95 : 1 }] })}>
    <View style={[{ width: 74, height: 74, borderRadius: 24, padding: 3, backgroundColor: c.surface, borderWidth: 2, borderColor: active ? c.tomato : c.line }, shadow.sm]}>
      <Image source={photo} style={{ flex: 1, borderRadius: 19 }} contentFit="cover" /></View>
    <Txt size={12.5} center lines={1} weight={active ? 'bold' : 'medium'} color={active ? c.tomato : c.ink}>{label}</Txt>
  </Pressable>;
}

/** Small entry to the home-food section: one slim row, so it is visible without taking the screen. */
function HomeFoodStrip() {
  const c = useColors();
  return <Pressable onPress={() => router.push('/home-kitchens')} accessibilityRole="button" accessibilityLabel="أكل بيتي"
    style={({ pressed }) => ({ marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 12, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: homeFood.clay, backgroundColor: c.saffron50, opacity: pressed ? 0.85 : 1 })}>
    <IconTile icon={ChefHat} tone="saffron" size={36} />
    <View style={{ flex: 1 }}><Txt weight="bold" size={15} color={homeFood.clay}>أكل بيتي</Txt><Txt size={12} muted lines={1}>طبخة النهارده، لَمّة، وعزومات</Txt></View>
    <ChevronLeft size={18} color={c.muted} />
  </Pressable>;
}

function Categories({ type, onChange }) {
  const c = useColors();
  return <Row gap={8} style={{ marginTop: 12 }}>
    {MAIN_TYPES.map((t) => { const { icon, label, tone } = STORE_TYPES[t]; const on = type === t; return <Pressable key={t} onPress={() => onChange(on ? '' : t)} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 10, borderRadius: radius.lg, borderWidth: on ? 2 : 1, borderColor: on ? c.tomato : c.line, backgroundColor: c.surface }}>
      <IconTile icon={icon} tone={tone} size={38} /><Txt size={12.5} weight={on ? 'bold' : 'medium'} lines={1}>{label}</Txt></Pressable>; })}
  </Row>;
}

export default function Home() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { area } = useArea();
  const { user } = useAuth();
  const [cuisine, setCuisine] = useState('');
  const [sort, setSort] = useState('');
  const [type, setType] = useState(''); // '' = restaurants, pharmacies and supermarkets together
  const storeType = type || MAIN_TYPES.join(',');
  const top = useAsync(() => Promise.all([catalogApi.banners().catch(() => []), catalogApi.cuisines(storeType).catch(() => []), catalogApi.offers().catch(() => [])]), [storeType]);
  const list = useAsync(() => catalogApi.restaurants({ areaId: area?.id, storeType, cuisine: cuisine || undefined, sort: sort || undefined }), [area?.id, storeType, cuisine, sort]);
  const [banners, cuisines, offers] = top.data || [[], [], []];
  const refresh = () => { top.reload(); list.reload(); };

  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <Screen edges={[]} padded={false} refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} tintColor={c.tomato} />}>
      <Gradient photo={PHOTOS.spread} style={{ paddingTop: insets.top + 16, paddingHorizontal: 16, paddingBottom: 22, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 }}>
        <Row>
          <View style={{ flex: 1 }}><AreaChip light /></View>
          {user && <IconButton icon={Bell} label="الإشعارات" color="#fff" onPress={() => router.push('/notifications')} style={{ backgroundColor: 'rgba(255,255,255,.2)', borderWidth: 0 }} />}
        </Row>
        <Txt weight="bold" size={26} color="#fff" style={{ marginTop: 20 }}>{user?.fullName ? `أهلًا ${user.fullName.split(' ')[0]}` : 'أهلًا بيك في لَمّة'}</Txt>
        <Txt size={14} color="rgba(255,255,255,.9)">أكلك وطلباتك من محلات المنوفية.</Txt>
        <Pressable onPress={() => router.push('/search')} accessibilityRole="search" accessibilityLabel="دوّر على محل أو أكلة"
          style={({ pressed }) => [{ marginTop: 16, height: 56, borderRadius: radius.lg, backgroundColor: c.surface, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingStart: 16, transform: [{ scale: pressed ? 0.98 : 1 }] }, shadow.lg]}>
          <Search size={20} color={c.muted} /><Txt muted style={{ flex: 1 }}>دوّر على محل أو أكلة</Txt>
          <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: c.tomato, alignItems: 'center', justifyContent: 'center' }}><SlidersHorizontal size={18} color="#fff" /></View>
        </Pressable>
      </Gradient>

      <View style={{ paddingHorizontal: 16 }}>
        <HomeFoodStrip />
        <Categories type={type} onChange={(t) => { setType(t); setCuisine(''); }} />
        <Banners banners={banners} />

        {cuisines.length > 0 && <Section title="التصنيفات">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 6 }}>
            <Cuisine label="الكل" photo={PHOTOS.spread} active={!cuisine} onPress={() => setCuisine('')} />
            {cuisines.map((x) => <Cuisine key={x.name} label={x.name} photo={photoFor(x.name)} active={cuisine === x.name} onPress={() => setCuisine(cuisine === x.name ? '' : x.name)} />)}
          </ScrollView>
        </Section>}

        {offers.length > 0 && !cuisine && <Section title="عروض النهارده">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 6 }}>
            {offers.map((o, i) => <Pressable key={o.code} onPress={() => o.restaurantId && router.push(`/restaurant/${o.restaurantId}`)}
              style={({ pressed }) => [{ width: 250, borderRadius: radius.lg, transform: [{ scale: pressed ? 0.97 : 1 }] }, shadow.md]}>
              <Gradient colors={i % 2 ? gradients.night : gradients.brand} style={{ borderRadius: radius.lg, padding: 16, gap: 8 }}>
                <Row gap={8}><TicketPercent size={20} color="#fff" /><Txt weight="bold" size={16} color="#fff" lines={1} style={{ flex: 1 }}>{offerText(o)}</Txt></Row>
                <Txt size={13} color="rgba(255,255,255,.85)" lines={1}>{o.restaurantName || 'كل المحلات'}</Txt>
                <View style={{ alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 3 }}><Txt size={12.5} weight="bold" color="#2A1A1F">الكود: {o.code}</Txt></View>
              </Gradient>
            </Pressable>)}
          </ScrollView>
        </Section>}

        <Section title={cuisine || (area ? `${type ? STORE_TYPES[type].label : 'محلات'} بتوصّل ${area.name}` : type ? STORE_TYPES[type].label : 'كل المحلات')}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 14 }}>
            {SORTS.map((s) => <Chip key={s.value} label={s.label} active={sort === s.value} onPress={() => setSort(s.value)} />)}
          </ScrollView>
          {list.loading && !list.data ? [0, 1, 2].map((i) => <View key={i} style={{ marginBottom: 18, gap: 10 }}><Skeleton style={{ width: '100%', aspectRatio: 2, borderRadius: radius.lg }} /><Skeleton style={{ width: '60%', height: 18 }} /><Skeleton style={{ width: '40%', height: 14 }} /></View>)
            : list.error ? <ErrorBox message={list.error} onRetry={list.reload} />
              : !list.data?.length ? <Empty icon="store" title="مفيش محلات هنا لسه" action={cuisine ? <Button title="شوف الكل" variant="ghost" onPress={() => setCuisine('')} /> : null}>جرّب منطقة تانية أو قسم تاني.</Empty>
                : list.data.map((r) => <RestaurantCard key={r.id} r={r} />)}
        </Section>
        <View style={{ height: 60 }} />
      </View>
    </Screen>
    <CartBar />
  </View>;
}
