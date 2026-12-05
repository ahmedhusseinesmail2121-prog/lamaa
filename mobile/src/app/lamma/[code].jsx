import { useEffect, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Lock, Plus, Share2, Trash2, Unlock } from 'lucide-react-native';
import { Button, Card, CardTitle, Divider, ErrorBox, IconButton, Img, Loader, Notice, Row, Screen, TopBar, Txt } from '../../components/ui';
import { ProductSheet } from '../../components/store';
import { catalogApi, errorMessage, homeFoodApi } from '../../lib/api';
import { confirm, lineKey, useArea, useAuth, useCart, useToast } from '../../context/app';
import { money, num } from '../../lib/format';
import { SITE_URL } from '../../lib/config';
import { radius, useColors } from '../../lib/theme';

/** One cart line per member + product + options, labelled with the member's name so the cook can pack separately. */
function cartLines(items) {
  const merged = new Map();
  for (const x of items.filter((i) => i.available)) {
    const note = `${x.memberName}${x.note ? `: ${x.note}` : ''}`.slice(0, 200);
    const key = lineKey(x.productId, x.optionIds, note);
    const found = merged.get(key);
    if (found) found.quantity = Math.min(50, found.quantity + x.quantity);
    else merged.set(key, { key, id: x.productId, name: x.name, imageUrl: x.imageUrl, quantity: x.quantity, price: Number(x.unitPrice), optionIds: x.optionIds, optionsSummary: x.optionsSummary || '', note });
  }
  return [...merged.values()];
}

export default function GroupOrder() {
  const { code } = useLocalSearchParams();
  const c = useColors();
  const { area } = useArea();
  const { user, ready } = useAuth();
  const cart = useCart();
  const toast = useToast();
  const [group, setGroup] = useState(null);
  const [menu, setMenu] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => homeFoodApi.group(code).then((g) => { setGroup(g); setError(''); }).catch((e) => setError(errorMessage(e, 'مقدرناش نفتح اللَمّة')));
  // Others add from their own phones, so the screen keeps itself up to date.
  useEffect(() => { if (!user) return undefined; setGroup(null); refresh(); const t = setInterval(refresh, 7000); return () => clearInterval(t); }, [code, user?.id]);
  useEffect(() => { if (group?.restaurant.id) catalogApi.restaurant(group.restaurant.id, area?.id).then(setMenu).catch(() => {}); }, [group?.restaurant.id, area?.id]);

  if (ready && !user) return <Screen padded={false}><TopBar title="لَمّة" /><View style={{ padding: 16, gap: 12 }}><Notice>سجّل دخولك عشان تضيف أكلك في اللَمّة.</Notice><Button block title="دخول" onPress={() => router.push('/login')} /></View></Screen>;
  if (error && !group) return <Screen padded={false}><TopBar title="لَمّة" /><ErrorBox message={error} onRetry={refresh} /></Screen>;
  if (!group) return <Loader />;

  const kitchen = group.restaurant;
  const share = () => {
    const link = SITE_URL.includes('localhost') ? '' : `\n${SITE_URL}/lamma/${group.code}`;
    Share.share({ message: `تعالى ضيف أكلك في لَمّة على ${kitchen.name}.\nكود اللَمّة: ${group.code}${link}` }).catch(() => {});
  };
  const act = async (fn) => { try { await fn(); await refresh(); return true; } catch (e) { toast.error(errorMessage(e)); return false; } };
  const add = async (selection, quantity) => {
    const ok = await act(() => homeFoodApi.groupAdd(group.code, { productId: open.id, quantity, optionIds: selection.optionIds, note: selection.note || null }));
    if (ok) toast.success(`${open.name} اتضاف للَمّة`);
    return ok;
  };
  const checkout = async () => {
    if (cart.items.length && !await confirm({ title: 'نستبدل سلتك؟', message: 'سلتك الحالية هتتفضّى ويتحط مكانها طلب اللَمّة.', confirmText: 'كمّل' })) return;
    setBusy(true);
    if (!await act(() => homeFoodApi.groupStatus(group.code, true))) { setBusy(false); return; }
    const latest = await homeFoodApi.group(group.code).catch(() => group);
    cart.replace(latest.restaurant, cartLines(latest.items));
    setBusy(false);
    router.navigate('/cart');
  };
  const dishes = menu?.products.filter((p) => !(p.dailyDate && p.dailyPortions <= 0)) || [];

  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <Screen padded={false}>
      <TopBar title={`لَمّة على ${kitchen.name}`} sub={`الكود: ${group.code}`} />
      <View style={{ paddingHorizontal: 16, gap: 14 }}>
        <Button block icon={Share2} title="ابعت الدعوة لصحابك" onPress={share} />
        {group.isClosed && <Notice icon={Lock}>اللَمّة مقفولة دلوقتي، محدش يقدر يضيف.</Notice>}

        <Card>
          <CardTitle title="مين طلب إيه" sub={`${num(group.items.length)} صنف`} />
          {!group.items.length && <Txt muted>لسه محدش ضاف حاجة. ابدأ إنت.</Txt>}
          {group.items.map((x) => <Row key={x.id} gap={10} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.line, opacity: x.available ? 1 : 0.5 }}>
            <View style={{ flex: 1 }}><Txt weight="semibold">{num(x.quantity)}× {x.name}</Txt><Txt size={12.5} muted>{[x.memberName, x.optionsSummary, x.note, x.available ? '' : 'مبقاش متاح'].filter(Boolean).join(' · ')}</Txt></View>
            {x.available && <Txt size={14}>{money(x.unitPrice * x.quantity)}</Txt>}
            {x.canRemove && <IconButton plain icon={Trash2} label={`شيل ${x.name}`} size={17} onPress={() => act(() => homeFoodApi.groupRemove(group.code, x.id))} />}
          </Row>)}
          {group.members.length > 0 && <View style={{ marginTop: 12, backgroundColor: c.surface2, borderRadius: radius.md, padding: 12, gap: 4 }}>
            {group.members.map((m) => <Row key={m.id}><Txt style={{ flex: 1 }}>{m.name}{m.isMe ? ' (إنت)' : ''}</Txt><Txt weight="bold">{money(m.total)}</Txt></Row>)}
            <Divider style={{ marginVertical: 6 }} />
            <Row><Txt weight="semibold" style={{ flex: 1 }}>مجموع الأكل</Txt><Txt weight="bold">{money(group.subtotal)}</Txt></Row>
            <Txt size={12} muted>التوصيل ورسوم الخدمة بتتحسب عند تأكيد الطلب.</Txt>
          </View>}
          {group.isHost && <View style={{ marginTop: 12, gap: 10 }}>
            <Button block title="كمّل الطلب" loading={busy} disabled={!group.items.some((x) => x.available)} onPress={checkout} />
            <Button block variant="ghost" icon={group.isClosed ? Unlock : Lock} title={group.isClosed ? 'افتح الإضافة' : 'اقفل الإضافة'} onPress={() => act(() => homeFoodApi.groupStatus(group.code, !group.isClosed))} />
          </View>}
        </Card>

        <Card>
          <CardTitle title="المنيو" />
          {!menu ? <Loader full={false} /> : dishes.map((p) => <Pressable key={p.id} disabled={group.isClosed} onPress={() => setOpen(p)} accessibilityLabel={`ضيف ${p.name}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.line, opacity: group.isClosed ? 0.5 : 1 }}>
            <Img uri={p.imageUrl} name={p.name} style={{ width: 52, height: 52 }} radius={radius.md} />
            <View style={{ flex: 1 }}><Txt weight="semibold">{p.name}</Txt><Txt size={12.5} muted>{money(p.price)}{p.dailyDate ? ` · ${p.dailyDate === menu.date ? 'طبخة النهارده' : 'حجز ليوم تاني'}` : ''}</Txt></View>
            <Plus size={20} color={c.tomato} />
          </Pressable>)}
        </Card>
      </View>
    </Screen>
    {open && menu && <ProductSheet product={open} restaurant={menu.restaurant} canOrder={!group.isClosed} blockedText="اللَمّة مقفولة" onAdd={add} addText="ضيف للَمّة" onClose={() => setOpen(null)} />}
  </View>;
}
