import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { EAS_PROJECT_ID } from './config';
import { pushApi } from './api';
import { storage } from './storage';

/**
 * Free native push through the Expo push service (no Firebase server key on our side).
 * Needs a development/production build and an Expo project id in app.json → extra.eas.projectId.
 */
export async function registerForPush() {
  if (Platform.OS === 'web' || !Device.isDevice || !EAS_PROJECT_ID) return null;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('orders', {
      name: 'الطلبات', importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 250, 250, 250], lightColor: '#E5341B', sound: 'default',
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== 'granted') return null;
  const token = (await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID })).data;
  await pushApi.registerExpo(token, Platform.OS);
  await storage.set('lamma_push', token);
  return token;
}

/** Stops notifications for this phone (called on logout, while the session is still valid). */
export async function unregisterPush() {
  const token = await storage.get('lamma_push');
  if (!token) return;
  await pushApi.unregisterExpo(token);
  await storage.set('lamma_push', null);
}
