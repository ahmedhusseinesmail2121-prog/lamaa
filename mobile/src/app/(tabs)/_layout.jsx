import { Redirect, Tabs } from 'expo-router';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { House, Search, ShoppingBag, ReceiptText, User } from 'lucide-react-native';
import { useAuth, useCart } from '../../context/app';
import { font, shadow, useColors } from '../../lib/theme';

export default function TabsLayout() {
  const { user } = useAuth();
  const cart = useCart();
  const c = useColors();
  const insets = useSafeAreaInsets();
  if (user?.role === 'Courier') return <Redirect href="/courier" />;
  const icon = (Icon) => function TabIcon({ color, focused }) {
    return <View style={{ width: 54, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? c.tomato50 : 'transparent' }}>
      <Icon size={21} color={color} strokeWidth={focused ? 2.5 : 1.9} /></View>;
  };
  return <Tabs screenOptions={{
    headerShown: false,
    tabBarActiveTintColor: c.tomato, tabBarInactiveTintColor: c.muted,
    tabBarStyle: { backgroundColor: c.surface, borderTopWidth: 0, height: 76 + insets.bottom, paddingTop: 8, paddingBottom: insets.bottom + 6, ...shadow.md },
    tabBarLabelStyle: { fontFamily: font.medium, fontSize: 11.5, lineHeight: 22, marginTop: 2 },
    tabBarItemStyle: { paddingBottom: Platform.OS === 'web' ? 4 : 0 },
    sceneStyle: { backgroundColor: c.bg },
    animation: Platform.OS === 'web' ? 'none' : 'shift',
  }}>
    <Tabs.Screen name="index" options={{ title: 'الرئيسية', tabBarIcon: icon(House) }} />
    <Tabs.Screen name="search" options={{ title: 'بحث', tabBarIcon: icon(Search) }} />
    <Tabs.Screen name="cart" options={{ title: 'السلة', tabBarIcon: icon(ShoppingBag), tabBarBadge: cart.count || undefined, tabBarBadgeStyle: { backgroundColor: c.tomato, color: '#fff', fontFamily: font.bold, fontSize: 11 } }} />
    <Tabs.Screen name="orders" options={{ title: 'طلباتي', tabBarIcon: icon(ReceiptText) }} />
    <Tabs.Screen name="account" options={{ title: 'حسابي', tabBarIcon: icon(User) }} />
  </Tabs>;
}
