import '../tasks/location'; // background task must be defined at startup
import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import * as Linking from 'expo-linking';
import { useFonts, ReadexPro_400Regular, ReadexPro_500Medium, ReadexPro_600SemiBold, ReadexPro_700Bold } from '@expo-google-fonts/readex-pro';
import { AppProviders, useAuth } from '../context/app';
import { Loader } from '../components/ui';
import { registerForPush } from '../lib/push';
import { KEYS, storage } from '../lib/storage';
import { MAX_WIDTH, shadow, useColors } from '../lib/theme';

if (Platform.OS === 'web' && typeof document !== 'undefined') { document.documentElement.dir = 'rtl'; document.documentElement.lang = 'ar'; }

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

function Shell() {
  const { user, ready } = useAuth();
  const c = useColors();

  // Register this phone for order notifications once signed in.
  useEffect(() => { if (user) registerForPush().catch(() => {}); }, [user?.id]);

  // Tapping a notification opens the page it points to (e.g. /orders/{id}).
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const open = (n) => { const url = n?.request?.content?.data?.url; if (typeof url === 'string' && url.startsWith('/') && url !== '/restaurant/home-food') router.push(url.replace(/^\/orders\//, '/order/')); };
    Notifications.getLastNotificationResponseAsync().then((r) => r && open(r.notification)).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification));
    return () => sub.remove();
  }, []);

  // Invite links: lamma://?ref=CODE or https://…/?ref=CODE
  useEffect(() => {
    const save = (url) => { const ref = url && Linking.parse(url).queryParams?.ref; if (typeof ref === 'string' && /^[A-Z0-9]{4,12}$/i.test(ref)) storage.set(KEYS.ref, ref.toUpperCase()); };
    Linking.getInitialURL().then(save);
    const sub = Linking.addEventListener('url', (e) => save(e.url));
    return () => sub.remove();
  }, []);

  if (!ready) return <Loader />;
  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <StatusBar style="auto" />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'slide_from_left' }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="login" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      <Stack.Screen name="courier/index" />
    </Stack>
  </View>;
}

export default function RootLayout() {
  const [loaded] = useFonts({ ReadexPro_400Regular, ReadexPro_500Medium, ReadexPro_600SemiBold, ReadexPro_700Bold });
  if (!loaded) return <Loader />;
  const app = <SafeAreaProvider><AppProviders><Shell /></AppProviders></SafeAreaProvider>;
  if (Platform.OS !== 'web') return app;
  // Web preview on a computer: show the app as a centred phone-sized column instead of stretching it.
  return <View style={{ flex: 1, backgroundColor: '#1B1014', alignItems: 'center' }}>
    <View style={{ flex: 1, width: '100%', maxWidth: MAX_WIDTH, overflow: 'hidden', ...shadow.lg }}>{app}</View>
  </View>;
}
