import { Platform } from 'react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { deliveryApi } from '../lib/api';
import { storage } from '../lib/storage';

/**
 * Courier location while orders are out for delivery — keeps working with the app in the background
 * (Android shows a foreground-service notification). Needs a development/production build, not Expo Go.
 */
export const LOCATION_TASK = 'lamma-courier-location';
const ACTIVE_KEY = 'lamma_active_deliveries';

if (Platform.OS !== 'web') {
  try {
    TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
      if (error || !data?.locations?.length) return;
      const last = data.locations[data.locations.length - 1];
      const orderIds = (await storage.getJson(ACTIVE_KEY, [])) || [];
      await Promise.all(orderIds.map((orderId) => deliveryApi.updateLocation({
        orderId, latitude: Number(last.coords.latitude.toFixed(6)), longitude: Number(last.coords.longitude.toFixed(6)),
        accuracyMeters: last.coords.accuracy ? Math.round(last.coords.accuracy) : null,
      }).catch(() => {})));
    });
  } catch { /* already defined (fast refresh) */ }
}

/** Starts (or updates) background sharing for the given orders; stops when the list is empty. Returns 'on' | 'off' | 'denied' | 'foreground'. */
export async function syncTracking(orderIds) {
  await storage.setJson(ACTIVE_KEY, orderIds);
  if (Platform.OS === 'web') return 'off';
  const running = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false);
  if (!orderIds.length) { if (running) await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => {}); return 'off'; }
  if (running) return 'on';
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return 'denied';
  const bg = await Location.requestBackgroundPermissionsAsync().catch(() => ({ status: 'denied' }));
  try {
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      accuracy: Location.Accuracy.High, timeInterval: 10000, distanceInterval: 25,
      pausesUpdatesAutomatically: false, showsBackgroundLocationIndicator: true,
      foregroundService: { notificationTitle: 'لَمّة: مشاركة موقعك', notificationBody: 'العميل شايف مكانك طول ما الطلب معاك.', notificationColor: '#E5341B' },
    });
    return bg.status === 'granted' ? 'on' : 'foreground';
  } catch { return 'foreground'; }
}
