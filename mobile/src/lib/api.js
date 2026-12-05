import axios from 'axios';
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { API_BASE_URL, API_ORIGIN } from './config';
import { KEYS, storage } from './storage';

// eslint-disable-next-line import/no-named-as-default-member
export const api = axios.create({ baseURL: API_BASE_URL, timeout: 20000 });

const listeners = new Set();
/** Session events: { type: 'logout' } | { type: 'user', user } */
export const onSession = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (e) => listeners.forEach((fn) => fn(e));

export async function saveSession(data) {
  await storage.set(KEYS.access, data.accessToken);
  if (data.refreshToken) await storage.set(KEYS.refresh, data.refreshToken);
  if (data.user) await storage.setJson(KEYS.user, data.user);
}
export async function clearSession() {
  await Promise.all([storage.set(KEYS.access, null), storage.set(KEYS.refresh, null), storage.set(KEYS.user, null)]);
}

api.interceptors.request.use(async (config) => {
  const token = await storage.get(KEYS.access);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Short-lived access tokens: on 401 renew once with the refresh token (shared by concurrent requests), then retry.
let refreshing = null;
export async function refreshSession() {
  const refreshToken = await storage.get(KEYS.refresh);
  if (!refreshToken) throw new Error('no refresh token');
  refreshing ??= axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken }, { timeout: 15000 })
    .then(async (r) => { await saveSession(r.data); emit({ type: 'user', user: r.data.user }); return r.data.accessToken; })
    .finally(() => { setTimeout(() => { refreshing = null; }, 0); });
  return refreshing;
}
api.interceptors.response.use((r) => r, async (error) => {
  const config = error.config || {};
  if (error.response?.status === 401 && !(config.url || '').startsWith('/auth/') && await storage.get(KEYS.access)) {
    if (!config._retried && await storage.get(KEYS.refresh)) {
      try {
        const token = await refreshSession();
        config._retried = true;
        config.headers = { ...config.headers, Authorization: `Bearer ${token}` };
        return api(config);
      } catch { /* fall through */ }
    }
    await clearSession();
    emit({ type: 'logout' });
  }
  return Promise.reject(error);
});

export function errorMessage(error, fallback = 'حصلت مشكلة. حاول تاني.') {
  if (!error?.response) return 'مش قادرين نوصل للسيرفر. اتأكد إن النت شغال.';
  return error.response.data?.message || fallback;
}
export const mediaUrl = (url) => (!url ? null : url.startsWith('/') ? API_ORIGIN + url : url);

const d = (r) => r.data;
export const catalogApi = {
  // The storeType filter is re-checked here so an older API can't list plain restaurants as home kitchens.
  restaurants: (params = {}) => api.get('/catalog/restaurants', { params }).then(d)
    .then((rows) => (params.storeType ? rows.filter((r) => params.storeType.split(',').includes(r.storeType || 'Restaurant')) : rows)),
  restaurant: (id, areaId) => api.get(`/catalog/restaurants/${id}`, { params: areaId ? { areaId } : {} }).then(d),
  delivery: (id, areaId, lat, lng) => api.get(`/catalog/restaurants/${id}/delivery`, { params: { areaId: areaId || undefined, lat: lat ?? undefined, lng: lng ?? undefined } }).then(d),
  areas: () => api.get('/catalog/areas').then(d),
  reviews: (id) => api.get(`/catalog/restaurants/${id}/reviews`).then(d),
  cuisines: (storeType) => api.get('/catalog/cuisines', { params: storeType ? { storeType } : {} }).then(d),
  storeTypes: () => api.get('/catalog/store-types').then(d),
  banners: () => api.get('/catalog/banners').then(d),
  offers: () => api.get('/catalog/offers').then(d),
  search: (q, areaId) => api.get('/catalog/search', { params: { q, areaId: areaId || undefined } }).then(d),
};
export const authApi = {
  login: (payload) => api.post('/auth/login', payload).then(d),
  register: (payload) => api.post('/auth/register', payload).then(d),
  otpRequest: (phone) => api.post('/auth/otp/request', { phone }).then(d),
  otpVerify: (payload) => api.post('/auth/otp/verify', payload).then(d),
  logout: (refreshToken) => api.post('/auth/logout', { refreshToken }).catch(() => {}),
};
export const homeFoodApi = {
  daily: (areaId) => api.get('/home-food/daily', { params: areaId ? { areaId } : {} }).then(d),
  createGroup: (restaurantId) => api.post('/group-orders', { restaurantId }).then(d),
  group: (code) => api.get(`/group-orders/${encodeURIComponent(code)}`).then(d),
  groupAdd: (code, payload) => api.post(`/group-orders/${encodeURIComponent(code)}/items`, payload).then(d),
  groupRemove: (code, itemId) => api.delete(`/group-orders/${encodeURIComponent(code)}/items/${itemId}`).then(d),
  groupStatus: (code, closed) => api.patch(`/group-orders/${encodeURIComponent(code)}/status`, { closed }).then(d),
  myBanquets: () => api.get('/banquets/mine').then(d),
  createBanquet: (payload) => api.post('/banquets', payload).then(d),
  acceptQuote: (id, quoteId) => api.post(`/banquets/${id}/quotes/${quoteId}/accept`).then(d),
  cancelBanquet: (id) => api.post(`/banquets/${id}/cancel`).then(d),
};
export const meApi = {
  get: () => api.get('/me').then(d),
  update: (payload) => api.put('/me', payload).then(d),
  addresses: () => api.get('/me/addresses').then(d),
  addAddress: (payload) => api.post('/me/addresses', payload).then(d),
  updateAddress: (id, payload) => api.put(`/me/addresses/${id}`, payload).then(d),
  deleteAddress: (id) => api.delete(`/me/addresses/${id}`),
  favorites: () => api.get('/me/favorites').then(d),
  favoriteIds: () => api.get('/me/favorites/ids').then(d),
  addFavorite: (id) => api.put(`/me/favorites/${id}`),
  removeFavorite: (id) => api.delete(`/me/favorites/${id}`),
  rewards: () => api.get('/me/rewards').then(d),
};
export const ordersApi = {
  create: (payload) => api.post('/orders', payload).then(d),
  mine: (scope) => api.get('/orders/mine', { params: scope ? { scope } : {} }).then(d),
  get: (id) => api.get(`/orders/${id}`).then(d),
  cancel: (id, reason) => api.post(`/orders/${id}/cancel`, { reason }).then(d),
  review: (id, payload) => api.post(`/orders/${id}/review`, payload).then(d),
  report: (id, payload) => api.post(`/orders/${id}/issues`, payload).then(d),
};
export const platformApi = { rules: () => api.get('/platform/checkout-rules').then(d) };
export const paymentsApi = {
  methods: () => api.get('/payments/methods').then(d),
  checkout: (orderId) => api.post(`/payments/orders/${orderId}/checkout`).then(d),
};
export const couponsApi = { validate: (payload) => api.post('/coupons/validate', payload).then(d) };
export const walletApi = { get: () => api.get('/wallet').then(d) };
export const notificationsApi = {
  list: () => api.get('/notifications').then(d),
  markRead: (id) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.post('/notifications/read-all'),
};
export const pushApi = {
  registerExpo: (token, platform) => api.post('/push/expo', { token, platform }),
  unregisterExpo: (token) => api.post('/push/expo/remove', { token }).catch(() => {}),
};
export const deliveryApi = {
  me: () => api.get('/delivery/me').then(d),
  myCash: () => api.get('/delivery/me/cash').then(d),
  requestHandover: (payload) => api.post('/delivery/me/cash-handovers', payload).then(d),
  cancelHandover: (id) => api.delete(`/delivery/me/cash-handovers/${id}`),
  setShift: (isOnShift) => api.patch('/delivery/me/shift', { isOnShift }).then(d),
  myOrders: (scope) => api.get('/delivery/my-orders', { params: scope ? { scope } : {} }).then(d),
  updateStatus: (orderId, status, deliveryCode) => api.patch(`/delivery/orders/${orderId}/status`, { status, deliveryCode }).then(d),
  accept: (orderId) => api.post(`/delivery/orders/${orderId}/accept`).then(d),
  decline: (orderId) => api.post(`/delivery/orders/${orderId}/decline`).then(d),
  updateLocation: (payload) => api.post('/delivery/locations', payload).then(d),
  track: (orderId) => api.get(`/delivery/orders/${orderId}/tracking`).then(d),
};

function buildHub(path) {
  return new HubConnectionBuilder()
    .withUrl(`${API_ORIGIN}${path}`, { accessTokenFactory: async () => {
      const token = await storage.get(KEYS.access);
      try {
        const exp = JSON.parse(globalThis.atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000;
        if (exp - Date.now() < 30000) return await refreshSession();
      } catch { /* use as is */ }
      return token || '';
    } })
    .withAutomaticReconnect()
    .configureLogging(LogLevel.None) // reconnects are automatic; don't flood the dev overlay on flaky mobile networks
    .build();
}
export async function connectOrderTracking(orderId, handlers = {}) {
  const c = buildHub('/hubs/tracking');
  if (handlers.onLocation) c.on('CourierLocationUpdated', handlers.onLocation);
  if (handlers.onStatus) c.on('OrderStatusChanged', handlers.onStatus);
  if (handlers.onAssigned) c.on('OrderAssigned', handlers.onAssigned);
  c.onreconnected(() => c.invoke('JoinOrderTracking', orderId).catch(() => {}));
  await c.start();
  await c.invoke('JoinOrderTracking', orderId);
  return c;
}
export async function connectNotifications(onNotification) {
  const c = buildHub('/hubs/notifications');
  c.on('NotificationReceived', onNotification);
  await c.start();
  return c;
}
