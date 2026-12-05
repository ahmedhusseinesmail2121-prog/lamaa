import { useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Bike, Check, ChevronDown, CircleCheck, Clock3, List, MapPin, ShoppingBag, Star, TicketPercent } from 'lucide-react-native';
import { Badge, Button, Divider, Field, Gradient, H3, Img, Notice, Row, Sheet, Stepper, Txt, useAsync } from './ui';
import { catalogApi } from '../lib/api';
import { useArea, useCart, useToast } from '../context/app';
import { money, num, rating } from '../lib/format';
import { radius, shadow, useColors } from '../lib/theme';
import { PHOTOS } from '../lib/photos';
import { matchArea } from '../lib/geo';
import { typeInfo } from '../lib/storeTypes';
import LocationPicker from './LocationPicker';

/* ---------------- Restaurant card ---------------- */
export function RestaurantMeta({ r }) {
  const c = useColors();
  const free = Number(r.deliveryFee) === 0;
  const pill = (Icon, text, bg, fg, fill) => <Row gap={5} style={{ backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
    <Icon size={13} color={fill || fg} fill={fill || 'transparent'} /><Txt size={12} weight="semibold" color={fg}>{text}</Txt></Row>;
  return <Row gap={8} style={{ flexWrap: 'wrap' }}>
    {pill(Star, r.ratingCount > 0 ? `${rating(r.rating)} (${num(r.ratingCount)})` : 'جديد', c.saffron50, c.ink, c.saffron)}
    {pill(Clock3, `${num(r.deliveryMinutes)} د`, c.surface2, c.ink2)}
    {pill(Bike, free ? 'توصيل مجاني' : money(r.deliveryFee), free ? c.herb50 : c.surface2, free ? c.herb : c.ink2)}
  </Row>;
}

export function RestaurantCard({ r, wide = true }) {
  const c = useColors();
  const closed = r.isOpen === false;
  return <Pressable onPress={() => router.push(`/restaurant/${r.id}`)} accessibilityRole="button" accessibilityLabel={r.name}
    style={({ pressed }) => [{ width: wide ? '100%' : 260, marginBottom: wide ? 16 : 0, backgroundColor: c.surface, borderRadius: radius.xl - 4, borderWidth: 1, borderColor: c.line, transform: [{ scale: pressed ? 0.98 : 1 }] }, shadow.md]}>
    <View style={{ borderTopLeftRadius: radius.xl - 5, borderTopRightRadius: radius.xl - 5, overflow: 'hidden' }}>
      <Img uri={r.imageUrl} name={`${r.category || ''} ${r.name}`} tag tagStyle={{ top: 12, end: 12 }} style={{ width: '100%', aspectRatio: 16 / 8, opacity: closed ? 0.5 : 1 }} />
      {!!r.offer && <Row gap={5} style={{ position: 'absolute', top: 12, start: 12, backgroundColor: c.tomato, borderRadius: radius.pill, paddingHorizontal: 11, paddingVertical: 4 }}>
        <TicketPercent size={13} color="#fff" /><Txt size={12} weight="bold" color="#fff">{r.offer}</Txt></Row>}
      {!!r.storeType && r.storeType !== 'Restaurant' && <View style={{ position: 'absolute', bottom: 10, start: 10, backgroundColor: 'rgba(255,255,255,.95)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
        <Txt size={11.5} weight="bold" color="#2A1A1F">{typeInfo(r.storeType).one}</Txt></View>}
      {closed && <View style={{ position: 'absolute', bottom: 10, end: 10, backgroundColor: 'rgba(27,16,20,.85)', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4 }}>
        <Txt size={12} color="#fff" weight="semibold">{r.nextOpening || 'مقفول دلوقتي'}</Txt></View>}
    </View>
    <View style={{ padding: 14, gap: 10 }}>
      <Row gap={12}>
        <View style={[{ marginTop: -40, padding: 3, borderRadius: 20, backgroundColor: c.surface }, shadow.md]}><Img uri={r.logoUrl} fallback={PHOTOS.restaurant} style={{ width: 54, height: 54 }} radius={17} /></View>
        <View style={{ flex: 1 }}>
          <Txt weight="bold" size={17} lines={1}>{r.name}</Txt>
          <Txt size={12.5} muted lines={1}>{r.category}{r.minOrderAmount > 0 ? `  ·  أقل طلب ${money(r.minOrderAmount)}` : ''}</Txt>
        </View>
      </Row>
      <RestaurantMeta r={r} />
    </View>
  </Pressable>;
}

/* ---------------- Delivery area ---------------- */
/** `light` is the version drawn on top of the brand gradient. */
export function AreaChip({ light }) {
  const { area } = useArea();
  const [open, setOpen] = useState(false);
  const c = useColors();
  return <>
    <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="غيّر منطقة التوصيل"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start' }}>
      <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: light ? 'rgba(255,255,255,.2)' : c.tomato50, alignItems: 'center', justifyContent: 'center' }}><MapPin size={20} color={light ? '#fff' : c.tomato} /></View>
      <View><Txt size={12} color={light ? 'rgba(255,255,255,.85)' : c.muted}>التوصيل لـ</Txt><Row gap={4}><Txt weight="bold" size={16} lines={1} color={light ? '#fff' : c.ink} style={{ maxWidth: 230 }}>{area?.street ? `${area.street}، ${area.name}` : area?.name || 'حدد مكانك على الخريطة'}</Txt><ChevronDown size={16} color={light ? '#fff' : c.ink} /></Row></View>
    </Pressable>
    <AreaPicker visible={open} onClose={() => setOpen(false)} />
  </>;
}

export function AreaPicker({ visible, onClose }) {
  // Mounted only while open, so every opening starts fresh.
  return visible ? <DeliveryPicker onClose={onClose} /> : null;
}

/** Pick the delivery spot on a map; the delivery area (which sets fees) follows from the point. */
function DeliveryPicker({ onClose }) {
  const { area, setArea } = useArea();
  const { data } = useAsync(() => catalogApi.areas(), []);
  const [list, setList] = useState(false);
  const [q, setQ] = useState('');
  const [spot, setSpot] = useState(null); // { latitude, longitude, geo, done }
  const picker = useRef(null);
  const c = useColors();
  const areas = data || [];
  const found = spot?.done && data ? matchArea(areas, spot.geo, spot.latitude, spot.longitude) : null;
  const rows = areas.filter((a) => !q || a.name.includes(q.trim()) || a.city?.includes(q.trim()));
  const grouped = rows.reduce((m, a) => { (m[a.city || 'أخرى'] ||= []).push(a); return m; }, {});
  const confirmSpot = () => {
    setArea({ id: found.id, name: found.name, city: found.city, latitude: spot.latitude, longitude: spot.longitude, street: spot.geo?.street || '' });
    onClose();
  };
  const choose = (a) => {
    setArea({ id: a.id, name: a.name, city: a.city, ...(a.latitude != null && { latitude: Number(a.latitude), longitude: Number(a.longitude) }) });
    onClose();
  };
  return <Sheet visible onClose={onClose} title="هنوصّل فين؟" full
    footer={list ? null : <Button block size="lg" title="وصّل هنا" disabled={!found} loading={!!spot && !spot.done} onPress={confirmSpot} />}>
    {list ? <>
      <Button block variant="soft" icon={MapPin} title="ارجع للخريطة" onPress={() => setList(false)} style={{ marginBottom: 12 }} />
      <Field placeholder="دوّر على منطقتك" value={q} onChangeText={setQ} />
      {Object.entries(grouped).map(([city, items]) => <View key={city} style={{ marginBottom: 12 }}>
        <Txt muted weight="medium" size={13} style={{ marginBottom: 6 }}>{city}</Txt>
        {items.map((a) => <Pressable key={a.id} onPress={() => choose(a)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <Txt style={{ flex: 1 }} weight={area?.id === a.id ? 'bold' : 'regular'}>{a.name}</Txt>
          {area?.id === a.id && <Check size={18} color={c.tomato} />}
        </Pressable>)}
      </View>)}
    </> : <>
      <LocationPicker ref={picker} initial={area?.latitude != null ? area : null} autoLocate height={360}
        onMove={(latitude, longitude) => setSpot({ latitude, longitude, done: false })}
        onResolve={(latitude, longitude, geo) => setSpot({ latitude, longitude, geo, done: true })} />
      <Notice style={{ marginTop: 12 }} icon={found ? CircleCheck : MapPin} tone={found ? 'herb' : spot?.done && data ? 'chili' : 'saffron'}>
        {found ? `${spot.geo?.text || 'المكان المحدد'}  ·  منطقة ${found.name}` : !spot ? 'حرّك الخريطة أو دوس عليها لحد ما الدبوس يبقى على مكانك.' : !spot.done || !data ? 'بنحدد العنوان...' : 'المكان ده برا مناطق التوصيل. حرّك الدبوس.'}</Notice>
      <Button size="sm" variant="ghost" icon={List} title="اختار المنطقة من قايمة" onPress={() => setList(true)} style={{ alignSelf: 'center', marginTop: 12 }} />
    </>}
  </Sheet>;
}

/* ---------------- Product sheet (options + note) ---------------- */
const hint = (g) => (g.minSelect >= 1 && g.maxSelect === 1 ? 'اختار واحد' : g.minSelect >= 1 ? `اختار من ${num(g.minSelect)} لـ ${num(g.maxSelect)}` : g.maxSelect === 1 ? 'اختياري' : `اختياري، لحد ${num(g.maxSelect)}`);

export function buildSelection(product, selected) {
  const ids = []; const parts = []; let price = Number(product.price);
  for (const g of product.optionGroups || []) {
    const chosen = g.options.filter((o) => selected[g.id]?.includes(o.id));
    chosen.forEach((o) => { ids.push(o.id); price += Number(o.priceDelta); });
    if (chosen.length) parts.push(`${g.name}: ${chosen.map((o) => o.name).join(' + ')}`);
  }
  return { optionIds: ids, summary: parts.join('، '), unitPrice: price };
}

export function ProductSheet({ product, restaurant, onClose, canOrder, blockedText, onAdd, addText = 'ضيف للسلة' }) {
  const cart = useCart();
  const toast = useToast();
  const c = useColors();
  const groups = product?.optionGroups || [];
  const [selected, setSelected] = useState(() => Object.fromEntries(groups.map((g) => [g.id, g.minSelect >= 1 && g.maxSelect === 1 && g.options.length ? [g.options.find((o) => o.isDefault)?.id || g.options[0].id] : []])));
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const selection = useMemo(() => (product ? buildSelection(product, selected) : null), [product, selected]);
  if (!product) return null;
  const invalid = groups.filter((g) => (selected[g.id]?.length || 0) < g.minSelect);
  const toggle = (g, o) => setSelected((s) => {
    const cur = s[g.id] || [];
    if (g.maxSelect === 1) return { ...s, [g.id]: cur.includes(o.id) && g.minSelect === 0 ? [] : [o.id] };
    if (cur.includes(o.id)) return { ...s, [g.id]: cur.filter((x) => x !== o.id) };
    if (cur.length >= g.maxSelect) return s;
    return { ...s, [g.id]: [...cur, o.id] };
  });
  const add = async () => {
    if (invalid.length) { setShowErrors(true); return; }
    if (onAdd) { if (await onAdd({ ...selection, note }, qty)) onClose(); return; }
    if (await cart.add(product, restaurant, qty, { ...selection, note })) { toast.success(`${product.name} اتضاف للسلة`); onClose(); }
  };
  return <Sheet visible onClose={onClose} full
    footer={canOrder ? <Row gap={12}>
      <Stepper value={qty} onChange={setQty} min={1} />
      <Button title={`${addText}  ${money(selection.unitPrice * qty)}`} onPress={add} style={{ flex: 1 }} block />
    </Row> : <Txt muted center>{blockedText}</Txt>}>
    <Img uri={product.imageUrl} name={product.name} tag style={{ width: '100%', aspectRatio: 16 / 10, marginBottom: 14 }} radius={radius.lg} />
    <Txt weight="bold" size={21}>{product.name}</Txt>
    {!!product.description && <Txt muted style={{ marginTop: 4 }}>{product.description}</Txt>}
    <Txt weight="bold" size={17} color={c.tomato} style={{ marginTop: 6 }}>{money(product.price)}</Txt>
    {groups.map((g) => {
      const err = showErrors && invalid.includes(g);
      return <View key={g.id} style={{ marginTop: 18 }}>
        <Row style={{ marginBottom: 8 }}><H3 style={{ flex: 1 }}>{g.name}</H3><Badge tone={err ? 'chili' : g.minSelect ? 'saffron' : 'muted'}>{err ? 'مطلوب' : hint(g)}</Badge></Row>
        {g.options.map((o) => {
          const on = selected[g.id]?.includes(o.id);
          const square = g.maxSelect > 1;
          return <Pressable key={o.id} onPress={() => toggle(g, o)} accessibilityRole={square ? 'checkbox' : 'radio'} accessibilityState={{ checked: on }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line }}>
            <View style={{ width: 22, height: 22, borderRadius: square ? 6 : 11, borderWidth: 2, borderColor: on ? c.tomato : c.lineStrong, backgroundColor: on ? c.tomato : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {on && <Check size={14} color="#fff" strokeWidth={3} />}</View>
            <Txt style={{ flex: 1 }}>{o.name}</Txt>
            {Number(o.priceDelta) !== 0 && <Txt muted size={14}>+ {money(o.priceDelta)}</Txt>}
          </Pressable>;
        })}
      </View>;
    })}
    {canOrder && <View style={{ marginTop: 18 }}>
      <Field label="ملاحظة على الصنف" hint="اختياري، مثلًا: من غير بصل" value={note} onChangeText={setNote} maxLength={200} multiline placeholder="اكتب طلبك الخاص" />
    </View>}
  </Sheet>;
}

/* ---------------- Floating cart bar ---------------- */
export function CartBar({ restaurantId }) {
  const cart = useCart();
  if (!cart.count || (restaurantId && cart.restaurant?.id !== restaurantId)) return null;
  return <Pressable onPress={() => router.push('/cart')} accessibilityRole="button" accessibilityLabel="افتح السلة"
    style={({ pressed }) => [{ position: 'absolute', left: 16, right: 16, bottom: 16, borderRadius: radius.lg, transform: [{ scale: pressed ? 0.98 : 1 }] }, shadow.brand]}>
    <Gradient style={{ height: 60, borderRadius: radius.lg, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 12 }}>
      <View style={{ backgroundColor: '#fff', borderRadius: 13, minWidth: 34, height: 34, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><Txt weight="bold" color="#E5341B">{num(cart.count)}</Txt></View>
      <Txt weight="bold" color="#fff" size={16} style={{ flex: 1 }}>شوف السلة</Txt>
      <Row gap={8}><Txt weight="bold" color="#fff" size={16}>{money(cart.subtotal)}</Txt><ShoppingBag size={19} color="#fff" /></Row>
    </Gradient>
  </Pressable>;
}

export function Section({ title, action, children, style }) {
  const c = useColors();
  return <View style={[{ marginTop: 26 }, style]}>
    <Row style={{ marginBottom: 14 }} gap={10}><View style={{ width: 4, height: 20, borderRadius: 2, backgroundColor: c.tomato }} /><Txt weight="bold" size={19} style={{ flex: 1 }}>{title}</Txt>{action}</Row>
    {children}
  </View>;
}
export { Divider };
