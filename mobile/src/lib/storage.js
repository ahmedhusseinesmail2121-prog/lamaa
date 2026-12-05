import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Tokens live in the Keychain/Keystore on phones; localStorage only on the web preview. */
const web = Platform.OS === 'web';
const cache = new Map();

export const storage = {
  async get(key) {
    if (cache.has(key)) return cache.get(key);
    let v = null;
    try { v = web ? globalThis.localStorage?.getItem(key) ?? null : await SecureStore.getItemAsync(key); } catch { v = null; }
    cache.set(key, v);
    return v;
  },
  peek: (key) => cache.get(key) ?? null,
  async set(key, value) {
    cache.set(key, value ?? null);
    try {
      if (web) { if (value == null) globalThis.localStorage?.removeItem(key); else globalThis.localStorage?.setItem(key, value); }
      else if (value == null) await SecureStore.deleteItemAsync(key);
      else await SecureStore.setItemAsync(key, value);
    } catch { /* storage unavailable */ }
  },
  async getJson(key, fallback = null) { try { const v = await this.get(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
  setJson(key, value) { return this.set(key, value == null ? null : JSON.stringify(value)); },
};

export const KEYS = { access: 'lamma_access', refresh: 'lamma_refresh', user: 'lamma_user', cart: 'lamma_cart', area: 'lamma_area', ref: 'lamma_ref' };
