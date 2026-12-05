import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell, ChevronLeft, Gift, Heart, LogOut, MapPin, Wallet, Globe } from 'lucide-react-native';
import * as WebBrowser from 'expo-web-browser';
import { Button, Card, Empty, Gradient, H2, IconTile, Row, Screen, Txt, useAsync } from '../../components/ui';
import { meApi, walletApi } from '../../lib/api';
import { SITE_URL } from '../../lib/config';
import { confirm, useAuth } from '../../context/app';
import { money, num } from '../../lib/format';
import { radius, shadow, useColors } from '../../lib/theme';
import { PHOTOS } from '../../lib/photos';

function Item({ icon, tone, label, sub, onPress, danger, last }) {
  const c = useColors();
  return <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13, paddingHorizontal: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line, backgroundColor: pressed ? c.surface2 : 'transparent' })}>
    <IconTile icon={icon} tone={tone} />
    <View style={{ flex: 1 }}><Txt weight="semibold" color={danger ? c.chili : undefined}>{label}</Txt>{!!sub && <Txt size={12.5} muted>{sub}</Txt>}</View>
    {!danger && <ChevronLeft size={18} color={c.muted} />}
  </Pressable>;
}

function Stat({ icon, tone, value, label, onPress }) {
  return <Card style={[{ flex: 1, gap: 6, alignItems: 'center' }, shadow.md]} onPress={onPress}>
    <IconTile icon={icon} tone={tone} size={44} />
    <Txt weight="bold" size={19} center>{value}</Txt>
    <Txt size={12.5} muted center>{label}</Txt>
  </Card>;
}

export default function Account() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { user, logout } = useAuth();
  const stats = useAsync(() => (user ? Promise.all([walletApi.get().catch(() => null), meApi.rewards().catch(() => null)]) : Promise.resolve([null, null])), [user?.id]);
  if (!user) return <Screen><H2>حسابي</H2><Empty icon="food" title="أهلًا بيك في لَمّة" action={<Button size="lg" title="سجّل دخول" onPress={() => router.push('/login')} />}>سجّل برقم موبايلك في ثواني.</Empty></Screen>;
  const [wallet, rewards] = stats.data || [];
  const out = async () => { if (await confirm({ title: 'تسجيل الخروج؟', confirmText: 'اخرج', danger: true })) { await logout(); router.replace('/'); } };
  return <Screen padded={false} edges={[]}>
    <Gradient photo={PHOTOS.oriental} tint={0.8} style={{ paddingTop: insets.top + 24, paddingHorizontal: 20, paddingBottom: 60, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 }}>
      <Row gap={16}>
        <View style={{ width: 70, height: 70, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Txt weight="bold" size={28} color="#E5341B" center>{user.fullName?.[0]}</Txt></View>
        <View style={{ flex: 1 }}><Txt weight="bold" size={22} color="#fff" lines={1}>{user.fullName}</Txt><Txt color="rgba(255,255,255,.9)" size={13.5} lines={1}>{user.phoneNumber || user.email}</Txt></View>
      </Row>
    </Gradient>
    <View style={{ paddingHorizontal: 16 }}>
      <Row gap={12} style={{ marginTop: -38 }}>
        <Stat icon={Wallet} tone="tomato" value={wallet ? money(wallet.balance) : '—'} label="في المحفظة" onPress={() => router.push('/wallet')} />
        <Stat icon={Gift} tone="herb" value={rewards ? num(rewards.points) : '—'} label="نقطة" onPress={() => router.push('/rewards')} />
      </Row>
      <Txt weight="bold" size={13} muted style={{ marginTop: 22, marginBottom: 8 }}>حسابك</Txt>
      <Card padded={false} style={{ overflow: 'hidden', borderRadius: radius.lg }}>
        <Item icon={MapPin} tone="tomato" label="عناويني" onPress={() => router.push('/addresses')} />
        <Item icon={Heart} tone="violet" label="المطاعم المفضلة" onPress={() => router.push('/favorites')} />
        <Item icon={Gift} tone="herb" label="نقاطي ودعواتي" sub={rewards?.referralBonus ? `ادعي صاحبك وخدوا ${money(rewards.referralBonus)}` : undefined} onPress={() => router.push('/rewards')} />
        <Item icon={Bell} tone="saffron" label="الإشعارات" onPress={() => router.push('/notifications')} />
        <Item icon={Globe} tone="info" label="المساعدة والشروط" onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/help`)} last />
      </Card>
      <Card padded={false} style={{ marginTop: 14, overflow: 'hidden', borderColor: c.line }}><Item icon={LogOut} tone="chili" label="تسجيل الخروج" onPress={out} danger last /></Card>
    </View>
  </Screen>;
}
