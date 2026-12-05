import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Bell, Bike, ReceiptText, Wallet } from 'lucide-react-native';
import { Button, Empty, ErrorBox, IconTile, Loader, Row, Screen, TopBar, Txt, useAsync } from '../components/ui';
import { notificationsApi } from '../lib/api';
import { timeAgo } from '../lib/format';
import { radius, shadow, useColors } from '../lib/theme';

const KINDS = { Order: [ReceiptText, 'tomato'], Delivery: [Bike, 'info'], Wallet: [Wallet, 'herb'] };

export default function Notifications() {
  const c = useColors();
  const { data, loading, error, reload } = useAsync(() => notificationsApi.list(), []);
  const open = async (n) => {
    if (!n.isRead) notificationsApi.markRead(n.id).catch(() => {});
    if (n.link?.startsWith('/orders/')) router.push(n.link.replace('/orders/', '/order/'));
    else if (['/wallet', '/rewards', '/banquets'].includes(n.link)) router.push(n.link);
    else reload();
  };
  return <Screen padded={false}>
    <TopBar title="الإشعارات" right={data?.unreadCount > 0 ? <Button size="sm" variant="soft" title="اتقرت كلها" onPress={async () => { await notificationsApi.markAllRead(); reload(); }} /> : null} />
    {loading && !data ? <Loader full={false} /> : error ? <ErrorBox message={error} onRetry={reload} />
      : !data.items.length ? <Empty icon="bell" title="مفيش إشعارات">هنبلغك هنا بحالة طلباتك والعروض.</Empty>
        : <View style={{ padding: 16, gap: 10 }}>{data.items.map((n) => {
          const [icon, tone] = KINDS[n.type] || [Bell, 'saffron'];
          return <Pressable key={n.id} onPress={() => open(n)} style={({ pressed }) => [{ flexDirection: 'row', gap: 12, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: n.isRead ? c.line : c.tomato, backgroundColor: n.isRead ? c.surface : c.tomato50, transform: [{ scale: pressed ? 0.98 : 1 }] }, shadow.sm]}>
            <IconTile icon={icon} tone={tone} style={!n.isRead && { backgroundColor: c.surface }} />
            <View style={{ flex: 1, gap: 2 }}>
              <Row><Txt weight="bold" size={14.5} style={{ flex: 1 }}>{n.title}</Txt>{!n.isRead && <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.tomato }} />}</Row>
              <Txt size={13.5} muted>{n.message}</Txt><Txt size={11.5} muted>{timeAgo(n.createdAtUtc)}</Txt></View>
          </Pressable>;
        })}</View>}
  </Screen>;
}
