import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Search as SearchIcon, X } from 'lucide-react-native';
import { Empty, H2, Img, Loader, Row, Screen, Txt } from '../../components/ui';
import { RestaurantCard, Section } from '../../components/store';
import { catalogApi } from '../../lib/api';
import { useArea } from '../../context/app';
import { money } from '../../lib/format';
import { font, radius, shadow, START, useColors } from '../../lib/theme';
import { photoFor } from '../../lib/photos';
import { Image } from 'expo-image';

const IDEAS = ['برجر', 'بيتزا', 'شاورما', 'كشري', 'مشويات', 'حلويات', 'فطير', 'سوشي'];

export default function SearchScreen() {
  const c = useColors();
  const { area } = useArea();
  const [q, setQ] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const input = useRef(null);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResult(null); return undefined; }
    setLoading(true);
    const t = setTimeout(() => catalogApi.search(term, area?.id).then(setResult).catch(() => setResult({ restaurants: [], dishes: [] })).finally(() => setLoading(false)), 300);
    return () => clearTimeout(t);
  }, [q, area?.id]);

  return <Screen>
    <H2 style={{ marginBottom: 12 }}>نفسك في إيه؟</H2>
    <Row style={[{ height: 56, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, paddingHorizontal: 16 }, shadow.md]} gap={10}>
      <SearchIcon size={20} color={c.tomato} />
      <TextInput ref={input} value={q} onChangeText={setQ} placeholder="دوّر على محل أو أكلة" placeholderTextColor={c.muted} autoFocus returnKeyType="search"
        style={[{ flex: 1, minWidth: 0, fontFamily: font.regular, fontSize: 16, color: c.ink, textAlign: START, height: '100%' }, Platform.OS === 'web' && { outlineStyle: 'none' }]} />
      {!!q && <Pressable onPress={() => setQ('')} accessibilityLabel="امسح" hitSlop={8} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}><X size={15} color={c.muted} /></Pressable>}
    </Row>

    {!result && !loading && <Section title="أكلات بيدوّروا عليها">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{IDEAS.map((name) => <Pressable key={name} onPress={() => setQ(name)} accessibilityRole="button" accessibilityLabel={name}
        style={({ pressed }) => [{ flexGrow: 1, flexBasis: '45%', borderRadius: radius.lg, backgroundColor: c.surface, transform: [{ scale: pressed ? 0.96 : 1 }] }, shadow.md]}>
        <View style={{ height: 104, borderRadius: radius.lg, overflow: 'hidden', justifyContent: 'flex-end' }}>
          <Image source={photoFor(name)} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />
          <View style={{ backgroundColor: 'rgba(27,16,20,.55)', paddingVertical: 6 }}><Txt size={14} weight="bold" color="#fff" center>{name}</Txt></View>
        </View></Pressable>)}</View>
    </Section>}
    {loading && !result && <Loader full={false} />}
    {result && !result.restaurants.length && !result.dishes.length && <Empty icon="search" title={`مفيش نتايج لـ «${q.trim()}»`}>جرّب كلمة تانية أو اسم أكلة.</Empty>}

    {result?.dishes?.length > 0 && <Section title="أكلات">
      {result.dishes.map((dish) => <Pressable key={dish.id} onPress={() => router.push(`/restaurant/${dish.restaurantId}?product=${dish.id}`)}
        style={({ pressed }) => [{ flexDirection: 'row', gap: 12, padding: 10, marginBottom: 10, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, opacity: dish.restaurantIsOpen ? 1 : 0.6, transform: [{ scale: pressed ? 0.98 : 1 }] }, shadow.sm]}>
        <Img uri={dish.imageUrl} name={dish.name} style={{ width: 72, height: 72 }} radius={radius.md} />
        <View style={{ flex: 1, justifyContent: 'center', gap: 2 }}>
          <Txt weight="bold" lines={1}>{dish.name}</Txt>
          <Txt size={12.5} muted lines={1}>{dish.restaurantName}</Txt>
          <Txt size={14.5} weight="bold" color={c.tomato}>{money(dish.price)}</Txt>
        </View>
      </Pressable>)}
    </Section>}
    {result?.restaurants?.length > 0 && <Section title="محلات">{result.restaurants.map((r) => <RestaurantCard key={r.id} r={r} />)}</Section>}
  </Screen>;
}
