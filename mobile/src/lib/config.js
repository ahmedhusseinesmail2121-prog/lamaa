import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * API address. Set EXPO_PUBLIC_API_URL in mobile/.env (e.g. http://192.168.1.10:5001/api/v1 for a phone on your Wi-Fi),
 * or change expo.extra.apiUrl in app.json. 10.0.2.2 is the PC from inside the Android emulator.
 */
const fromConfig = Constants.expoConfig?.extra?.apiUrl;
export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || (Platform.OS === 'ios' && fromConfig?.includes('10.0.2.2') ? fromConfig.replace('10.0.2.2', 'localhost') : fromConfig) || 'http://10.0.2.2:5001/api/v1').replace(/\/$/, '');
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1$/, '');
export const EAS_PROJECT_ID = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId || undefined;
/** The website (for wallet top-up, help pages, invite links). */
export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL || Constants.expoConfig?.extra?.siteUrl || 'http://localhost:5173').replace(/\/$/, '');
