import { Share, View } from 'react-native';
import { Gift, Minus, Plus, Share2, Users } from 'lucide-react-native';
import { Button, Card, CardTitle, Empty, ErrorBox, Gradient, gradients, IconTile, Loader, Row, Screen, TopBar, Txt, useAsync } from '../components/ui';
import { meApi } from '../lib/api';
import { SITE_URL } from '../lib/config';
import { dateTime, money, num } from '../lib/format';
import { radius, shadow, useColors } from '../lib/theme';
import { PHOTOS } from '../lib/photos';

export default function Rewards() {
  const c = useColors();
  const { data, loading, error, reload } = useAsync(() => meApi.rewards(), []);
  if (loading && !data) return <Loader />;
  if (error) return <Screen padded={false}><TopBar title="نقاطي ودعواتي" /><ErrorBox message={error} onRetry={reload} /></Screen>;
  const link = `${SITE_URL}/?ref=${data.referralCode}`;
  const share = () => Share.share({ message: `اطلب أكلك من لَمّة، وخد ${num(data.referralBonus)} جنيه في محفظتك مع أول طلب. كود الدعوة: ${data.referralCode}\n${link}` }).catch(() => {});
  const toNext = Math.max(0, data.minPointsToRedeem - data.points);
  const progress = data.minPointsToRedeem > 0 ? Math.min(1, data.points / data.minPointsToRedeem) : 1;
  const ink = '#2A1A1F';
  return <Screen padded={false}>
    <TopBar title="نقاطي ودعواتي" />
    <View style={{ padding: 16, gap: 14 }}>
      <View style={[{ borderRadius: radius.xl }, shadow.lg]}>
        <Gradient colors={gradients.gold} photo={PHOTOS.dessert} tint={0.88} style={{ borderRadius: radius.xl, padding: 22, gap: 6 }}>
          <Row gap={8}><Gift size={20} color={ink} /><Txt size={13.5} color={ink} style={{ flex: 1 }}>رصيد نقاطك</Txt></Row>
          <Txt weight="bold" size={36} color={ink}>{num(data.points)} نقطة</Txt>
          <Txt color={ink} weight="semibold">تساوي {money(data.pointsValue)}</Txt>
          <View style={{ height: 10, borderRadius: 5, backgroundColor: 'rgba(42,26,31,.15)', marginTop: 10, overflow: 'hidden', flexDirection: 'row' }}>
            <View style={{ width: `${progress * 100}%`, backgroundColor: ink, borderRadius: 5 }} /></View>
          <Txt size={13} color={ink} style={{ marginTop: 6 }}>{toNext > 0 ? `فاضلك ${num(toNext)} نقطة وتقدر تستخدمها خصم في السلة.` : 'تقدر تستخدم نقاطك خصم من السلة.'} بتكسب {num(data.pointsPerPound)} نقطة على كل جنيه بعد ما الطلب يوصل.</Txt>
        </Gradient>
      </View>
      {data.referralBonus > 0 && <Card style={{ gap: 12 }}>
        <CardTitle icon={Users} tone="violet" title="ادعي صحابك" style={{ marginBottom: 0 }} />
        <Txt size={14}>صاحبك ياخد {money(data.referralBonus)} في محفظته، وإنت كمان تاخد {money(data.referralBonus)} أول ما يوصله أول طلب بـ {money(data.referralMinOrder)} أو أكتر.</Txt>
        <View style={{ borderWidth: 2, borderStyle: 'dashed', borderColor: c.tomato, backgroundColor: c.tomato50, borderRadius: radius.md, padding: 14, alignItems: 'center' }}>
          <Txt weight="bold" size={28} color={c.tomato} style={{ letterSpacing: 6 }}>{data.referralCode}</Txt></View>
        <Button block size="lg" icon={Share2} title="ابعت الدعوة" onPress={share} />
        <Txt size={12.5} muted center>دعيت {num(data.invited)}، وأخدت هدية عن {num(data.rewarded)}.</Txt>
      </Card>}
      <Txt weight="bold" size={18} style={{ marginTop: 8 }}>حركة النقاط</Txt>
      {!data.history.length ? <Empty icon="food" title="لسه مفيش نقاط">اطلب أول طلب وهتبدأ تجمع.</Empty>
        : <Card padded={false}>{data.history.map((h, i) => <Row key={h.id} gap={12} style={{ padding: 14, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
          <IconTile icon={h.points > 0 ? Plus : Minus} tone={h.points > 0 ? 'herb' : 'tomato'} size={40} />
          <View style={{ flex: 1 }}><Txt weight="semibold" size={14}>{h.reason}</Txt><Txt size={12} muted>{dateTime(h.createdAtUtc)}</Txt></View>
          <Txt weight="bold" color={h.points > 0 ? c.herb : c.chili}>{h.points > 0 ? '+' : '−'}{num(Math.abs(h.points))}</Txt>
        </Row>)}</Card>}
    </View>
  </Screen>;
}
