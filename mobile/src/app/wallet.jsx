import { View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { ArrowDownLeft, ArrowUpRight, Plus, Wallet } from 'lucide-react-native';
import { Button, Card, Empty, ErrorBox, Gradient, gradients, IconTile, Loader, Row, Screen, TopBar, Txt, useAsync } from '../components/ui';
import { walletApi } from '../lib/api';
import { SITE_URL } from '../lib/config';
import { dateTime, money } from '../lib/format';
import { radius, shadow, useColors } from '../lib/theme';
import { PHOTOS } from '../lib/photos';

export default function WalletScreen() {
  const c = useColors();
  const { data, loading, error, reload } = useAsync(() => walletApi.get(), []);
  return <Screen padded={false}>
    <TopBar title="المحفظة" />
    {loading && !data ? <Loader full={false} /> : error ? <ErrorBox message={error} onRetry={reload} /> : <View style={{ padding: 16, gap: 14 }}>
      <View style={[{ borderRadius: radius.xl }, shadow.lg]}>
        <Gradient colors={gradients.night} photo={PHOTOS.wallet} tint={0.78} style={{ borderRadius: radius.xl, padding: 22, gap: 6 }}>
          <Row gap={8}><Wallet size={18} color="#FFC24D" /><Txt color="rgba(255,255,255,.8)" size={13.5} style={{ flex: 1 }}>رصيدك</Txt></Row>
          <Txt weight="bold" size={38} color="#fff">{money(data.balance)}</Txt>
          <Txt size={12.5} color="rgba(255,255,255,.75)">تقدر تدفع بيه أي طلب، والاسترجاع والتعويضات بتنزل هنا.</Txt>
          <Button variant="light" block icon={Plus} title="اشحن المحفظة (InstaPay)" style={{ marginTop: 12 }} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/wallet`)} />
        </Gradient>
      </View>
      <Txt weight="bold" size={18} style={{ marginTop: 8 }}>الحركات</Txt>
      {!data.transactions.length ? <Empty icon="wallet" title="لسه مفيش حركات">أول ما تشحن أو تدفع هتلاقي كل حاجة هنا.</Empty>
        : <Card padded={false}>{data.transactions.map((t, i) => {
          const credit = t.type === 'Credit';
          return <Row key={t.id} gap={12} style={{ padding: 14, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
            <IconTile icon={credit ? ArrowDownLeft : ArrowUpRight} tone={credit ? 'herb' : 'tomato'} size={40} />
            <View style={{ flex: 1 }}><Txt weight="semibold" size={14}>{t.description}</Txt><Txt size={12} muted>{dateTime(t.createdAtUtc)}</Txt></View>
            <Txt weight="bold" color={credit ? c.herb : c.ink}>{credit ? '+' : '−'}{money(Math.abs(t.amount))}</Txt>
          </Row>;
        })}</Card>}
    </View>}
  </Screen>;
}
