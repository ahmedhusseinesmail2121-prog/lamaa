import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowRight, Clock3, ExternalLink, Heart, PartyPopper, Plus, Truck, Users } from 'lucide-react-native';
import * as WebBrowser from 'expo-web-browser';
import { typeInfo } from '../../lib/storeTypes';
import { Badge, Button, Empty, ErrorBox, Field, Img, Loader, Notice, Row, Segmented, Stars, Stepper, Txt, useAsync } from '../../components/ui';
import { CartBar, ProductSheet, RestaurantMeta } from '../../components/store';
import { catalogApi, errorMessage, homeFoodApi, meApi } from '../../lib/api';
import { useArea, useAuth, useCart, useToast } from '../../context/app';
import { money, num, offerText, rating, timeAgo } from '../../lib/format';
import { homeFood, radius, shadow, useColors } from '../../lib/theme';
import { PHOTOS } from '../../lib/photos';

const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];

/** Label for a home kitchen's dish of the day, relative to the server's date. */
function dailyLabel(product, today) {
  if (!product.dailyDate) return '';
  if (product.dailyPortions <= 0) return 'خلص';
  return `${product.dailyDate === today ? 'طبخة النهارده' : 'حجز مسبق (جدولة)'} · فاضل ${num(product.dailyPortions)}`;
}

function CookCorner({ restaurant, cook }) {
  const c = useColors();
  const { user } = useAuth();
  const toast = useToast();
  const startGroup = async () => {
    if (!user) return router.push('/login');
    try { const g = await homeFoodApi.createGroup(restaurant.id); router.push(`/lamma/${g.code}`); } catch (e) { toast.error(errorMessage(e)); }
    return undefined;
  };
  return <View style={{ gap: 8 }}>
    {!!cook?.story && <View style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: homeFood.clay, borderRadius: radius.md, backgroundColor: c.saffron50, padding: 12 }}>
      <Txt weight="bold" color={homeFood.clay}>حكاية المطبخ</Txt><Txt size={13.5}>{cook.story}</Txt></View>}
    <Button block icon={Users} title="اعمل لَمّة على المطبخ ده" onPress={startGroup} />
    <Row gap={8} style={{ flexWrap: 'wrap' }}>
      <Button size="sm" variant="ghost" icon={PartyPopper} title="اطلب عزومة" onPress={() => router.push('/banquets')} />
      {!!cook?.socialUrl && <Button size="sm" variant="ghost" icon={ExternalLink} title="صفحة المطبخ" onPress={() => WebBrowser.openBrowserAsync(cook.socialUrl)} />}
    </Row>
  </View>;
}

function ProductRow({ product, restaurant, onOpen, canOrder: open, today }) {
  const canOrder = open && !(product.dailyDate && product.dailyPortions <= 0);
  const daily = dailyLabel(product, today);
  const c = useColors();
  const cart = useCart();
  const toast = useToast();
  const hasOptions = product.optionGroups?.length > 0;
  const qty = cart.quantityOf(product.id);
  const plain = cart.items.find((x) => x.id === product.id && !x.optionIds?.length && !x.note);
  const quickAdd = async () => {
    if (hasOptions) return onOpen(product);
    if (await cart.add(product, restaurant)) toast.success(`${product.name} اتضاف للسلة`);
    return undefined;
  };
  return <Pressable onPress={() => onOpen(product)} style={({ pressed }) => [{ flexDirection: 'row', gap: 12, padding: 12, marginBottom: 14, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, opacity: pressed ? 0.92 : 1 }, shadow.sm]}>
    <View style={{ flex: 1, gap: 3 }}>
      <Row gap={6}><Txt weight="semibold" size={16} style={{ flexShrink: 1 }}>{product.name}</Txt>{product.isPopular && <Badge tone="saffron">الأكثر طلبًا</Badge>}</Row>
      {!!daily && <Badge tone="saffron">{daily}</Badge>}
      {!!product.description && <Txt size={13} muted lines={2}>{product.description}</Txt>}
      <Txt weight="bold" size={15.5} color={c.tomato} style={{ marginTop: 4 }}>{hasOptions ? 'يبدأ من ' : ''}{money(product.price)}</Txt>
    </View>
    <View style={{ width: 100 }}>
      <Img uri={product.imageUrl} name={product.name} style={{ width: 100, height: 100 }} radius={radius.md} />
      {canOrder && <View style={{ position: 'absolute', bottom: -10, alignSelf: 'center' }}>
        {plain && !hasOptions
          ? <View style={{ backgroundColor: c.surface, borderRadius: radius.pill, padding: 3, borderWidth: 1, borderColor: c.line }}><Stepper size="sm" value={plain.quantity} onChange={(v) => cart.setQuantity(plain.key, v)} /></View>
          : <Pressable onPress={quickAdd} accessibilityLabel={`ضيف ${product.name}`} style={[{ width: 38, height: 38, borderRadius: 19, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center' }, shadow.md]}>
            {qty > 0 ? <Txt weight="bold" color={c.tomato}>{num(qty)}</Txt> : <Plus size={20} color={c.tomato} />}</Pressable>}
      </View>}
    </View>
  </Pressable>;
}

function Reviews({ restaurant }) {
  const c = useColors();
  const { data, loading } = useAsync(() => catalogApi.reviews(restaurant.id), [restaurant.id]);
  if (loading) return <Loader full={false} />;
  if (!data?.length) return <Empty icon="food" title="لسه مفيش تقييمات">اطلب وكن أول واحد يقيّم.</Empty>;
  return <View>
    <Row style={{ marginBottom: 12 }} gap={10}><Txt weight="bold" size={30}>{rating(restaurant.rating)}</Txt><View><Stars value={restaurant.rating} /><Txt size={13} muted>{num(restaurant.ratingCount)} تقييم</Txt></View></Row>
    {data.map((r) => <View key={r.id} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line, gap: 4 }}>
      <Row><Txt weight="semibold" style={{ flex: 1 }}>{r.customer}</Txt><Txt size={12} muted>{timeAgo(r.createdAtUtc)}</Txt></Row>
      <Stars value={r.rating} size={14} />
      {!!r.comment && <Txt>{r.comment}</Txt>}
      {!!r.restaurantReply && <View style={{ backgroundColor: c.surface2, borderRadius: radius.md, padding: 10, marginTop: 4 }}><Txt size={13}><Txt size={13} weight="bold">رد المحل: </Txt>{r.restaurantReply}</Txt></View>}
    </View>)}
  </View>;
}

export default function RestaurantScreen() {
  const { id, product: productParam } = useLocalSearchParams();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { area } = useArea();
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => catalogApi.restaurant(id, area?.id), [id, area?.id]);
  const [tab, setTab] = useState('menu');
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(null);
  const [fav, setFav] = useState(false);
  const scroller = useRef(null);
  const offsets = useRef({});
  const base = useRef(0);

  useEffect(() => { if (user?.role === 'Customer') meApi.favoriteIds().then((ids) => setFav(ids.includes(id))).catch(() => {}); }, [user?.id, id]);
  useEffect(() => { if (data && productParam) setOpen(data.products.find((p) => p.id === productParam) || null); }, [data, productParam]);

  const sections = useMemo(() => {
    if (!data) return [];
    const t = term.trim();
    const products = t ? data.products.filter((p) => p.name.includes(t) || p.description?.includes(t)) : data.products;
    const out = [];
    const popular = !t && products.filter((p) => p.isPopular);
    if (popular?.length) out.push({ id: 'popular', name: 'الأكثر طلبًا', items: popular });
    for (const cat of data.categories) { const items = products.filter((p) => p.menuCategoryId === cat.id); if (items.length) out.push({ id: cat.id, name: cat.name, items }); }
    const other = products.filter((p) => !p.menuCategoryId || !data.categories.some((cat) => cat.id === p.menuCategoryId));
    if (other.length) out.push({ id: 'other', name: data.categories.length ? 'أصناف تانية' : 'المنيو', items: other });
    return out;
  }, [data, term]);

  if (loading && !data) return <Loader />;
  if (error) return <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: c.bg }}><ErrorBox message={error} onRetry={reload} /></View>;
  const r = data.restaurant;
  const canOrder = r.isOpen && r.deliversToArea !== false;
  const blockedText = !r.isOpen ? `المحل مقفول دلوقتي${r.nextOpening ? `، ${r.nextOpening}` : ''}` : 'المحل ده مش بيوصل لمنطقتك';
  const today = data.hours.filter((h) => h.dayOfWeek === data.today);
  const toggleFav = async () => {
    if (!user) return router.push('/login');
    try { if (fav) await meApi.removeFavorite(r.id); else await meApi.addFavorite(r.id); setFav(!fav); toast.success(fav ? 'اتشال من المفضلة' : 'اتضاف للمفضلة'); } catch { toast.error('مقدرناش نحفظ'); }
    return undefined;
  };
  const roundBtn = (Icon, label, onPress, active) => <Pressable onPress={onPress} accessibilityLabel={label} style={[{ width: 44, height: 44, borderRadius: 15, backgroundColor: 'rgba(255,255,255,.96)', alignItems: 'center', justifyContent: 'center' }, shadow.md]}>
    <Icon size={20} color={active ? c.tomato : '#2A1A1F'} fill={active ? c.tomato : 'transparent'} /></Pressable>;

  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <ScrollView ref={scroller} contentContainerStyle={{ paddingBottom: 110 }} stickyHeaderIndices={[2]} keyboardShouldPersistTaps="handled">
      <View>
        <Img uri={r.imageUrl} name={`${r.category || ''} ${r.name}`} tag tagStyle={{ bottom: 40, alignSelf: 'center' }} style={{ width: '100%', height: 230 + insets.top }} />
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(27,16,20,.22)' }} />
        <Row style={{ position: 'absolute', top: insets.top + 10, start: 14, end: 14, justifyContent: 'space-between' }}>
          {roundBtn(ArrowRight, 'رجوع', () => (router.canGoBack() ? router.back() : router.replace('/')))}
          {(!user || user.role === 'Customer') && roundBtn(Heart, fav ? 'شيل من المفضلة' : 'ضيف للمفضلة', toggleFav, fav)}
        </Row>
      </View>
      <View style={{ padding: 16, gap: 10, marginTop: -30, backgroundColor: c.bg, borderTopLeftRadius: 30, borderTopRightRadius: 30 }}>
        <Row gap={14}>
          <View style={[{ marginTop: -46, padding: 4, borderRadius: 26, backgroundColor: c.surface }, shadow.md]}><Img uri={r.logoUrl} fallback={PHOTOS.restaurant} style={{ width: 72, height: 72 }} radius={22} /></View>
          <View style={{ flex: 1 }}><Txt weight="bold" size={23} lines={2}>{r.name}</Txt><Txt muted size={13.5}>{r.category}</Txt></View>
        </Row>
        <RestaurantMeta r={r} />
        {data.hours.length > 0 && <Row gap={6}><Clock3 size={14} color={c.muted} /><Txt size={13} muted>{today.length ? `النهارده ${today.map((h) => `${h.opensAt} لـ ${h.closesAt}`).join('، ')}` : `النهارده إجازة`}  ·  {DAYS[data.today]}</Txt></Row>}
        {r.minOrderAmount > 0 && <Txt size={13} muted>أقل طلب {money(r.minOrderAmount)}</Txt>}
        {!canOrder && <Notice icon={r.isOpen ? Truck : Clock3}>{blockedText}. تقدر تتفرج على المنيو.</Notice>}
        {data.offers.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {data.offers.map((o) => <View key={o.code} style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: c.tomato, backgroundColor: c.tomato50, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 6 }}>
            <Txt size={13} color={c.tomato} weight="semibold">{offerText(o)} بكود {o.code}</Txt></View>)}
        </ScrollView>}
        {r.storeType === 'HomeKitchen' && <CookCorner restaurant={r} cook={data.cook} />}
        <View style={{ marginTop: 6 }}><Segmented value={tab} onChange={setTab} options={[{ value: 'menu', label: typeInfo(r.storeType).menu }, { value: 'reviews', label: `التقييمات (${num(r.ratingCount)})` }]} /></View>
      </View>
      <View style={{ backgroundColor: c.bg, borderBottomWidth: tab === 'menu' ? 1 : 0, borderBottomColor: c.line }}>
        {tab === 'menu' && sections.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
          {sections.map((s) => <Pressable key={s.id} onPress={() => scroller.current?.scrollTo({ y: base.current + (offsets.current[s.id] || 0) - 50, animated: true })}
            style={({ pressed }) => [{ paddingHorizontal: 16, height: 38, borderRadius: radius.pill, backgroundColor: pressed ? c.tomato50 : c.surface, borderWidth: 1, borderColor: c.line, justifyContent: 'center' }]}><Txt size={13.5} weight="semibold">{s.name}</Txt></Pressable>)}
        </ScrollView>}
      </View>
      <View style={{ paddingHorizontal: 16 }} onLayout={(e) => { base.current = e.nativeEvent.layout.y; }}>
        {tab === 'reviews' ? <View style={{ paddingTop: 12 }}><Reviews restaurant={r} /></View> : <>
          {data.products.length > 8 && <View style={{ marginTop: 12 }}><Field placeholder="دوّر في المنيو" value={term} onChangeText={setTerm} style={{ marginBottom: 0 }} /></View>}
          {!sections.length && <Empty icon="search" title={term ? 'مفيش أصناف بالاسم ده' : 'المنيو لسه فاضي'} />}
          {sections.map((s) => <View key={s.id} onLayout={(e) => { offsets.current[s.id] = e.nativeEvent.layout.y; }} style={{ marginTop: 18 }}>
            <Row gap={10} style={{ marginBottom: 12 }}><View style={{ width: 4, height: 20, borderRadius: 2, backgroundColor: c.tomato }} /><Txt weight="bold" size={19}>{s.name}</Txt></Row>
            {s.items.map((p) => <ProductRow key={`${s.id}-${p.id}`} product={p} restaurant={r} canOrder={canOrder} onOpen={setOpen} today={data.date} />)}
          </View>)}
        </>}
      </View>
    </ScrollView>
    {open && <ProductSheet product={open} restaurant={r} canOrder={canOrder && !(open.dailyDate && open.dailyPortions <= 0)} blockedText={canOrder ? 'خلص' : blockedText} onClose={() => setOpen(null)} />}
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom }}><CartBar restaurantId={r.id} /></View>
  </View>;
}
