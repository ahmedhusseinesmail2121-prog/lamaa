import axios from 'axios';
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://localhost:7001/api/v1';
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1\/?$/, '');
const TOKEN_KEY = 'lamma_access_token';
const REFRESH_KEY = 'lamma_refresh_token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  getRefresh: () => localStorage.getItem(REFRESH_KEY),
  setRefresh: (t) => (t ? localStorage.setItem(REFRESH_KEY, t) : localStorage.removeItem(REFRESH_KEY)),
  clear: () => { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(REFRESH_KEY); localStorage.removeItem('lamma_user'); },
};

export const api = axios.create({ baseURL: API_BASE_URL, timeout: 20000 });
api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
// Access tokens are short-lived: on 401, renew once with the refresh token (shared by concurrent requests), then retry.
let refreshing = null;
export async function refreshSession() {
  const refreshToken = tokenStore.getRefresh();
  if (!refreshToken) throw new Error('no refresh token');
  refreshing ??= axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken }, { timeout: 15000 })
    .then((r) => {
      tokenStore.set(r.data.accessToken);
      tokenStore.setRefresh(r.data.refreshToken);
      localStorage.setItem('lamma_user', JSON.stringify(r.data.user));
      window.dispatchEvent(new CustomEvent('lamma:session', { detail: r.data.user }));
      return r.data.accessToken;
    })
    .finally(() => { setTimeout(() => { refreshing = null; }, 0); });
  return refreshing;
}
api.interceptors.response.use(
  (r) => r,
  async (error) => {
    const status = error.response?.status;
    const config = error.config || {};
    const url = config.url || '';
    if (status === 401 && tokenStore.get() && !url.startsWith('/auth/')) {
      if (!config._retried && tokenStore.getRefresh()) {
        try {
          const token = await refreshSession();
          config._retried = true;
          config.headers = { ...config.headers, Authorization: `Bearer ${token}` };
          return api(config);
        } catch (refreshError) {
          // A network blip must not log the user out; only a rejected refresh token does.
          if (!refreshError.response) return Promise.reject(error);
        }
      }
      tokenStore.clear();
      window.dispatchEvent(new Event('lamma:logout'));
    }
    return Promise.reject(error);
  }
);

/** Human-readable error message from any API failure. */
export function errorMessage(error, fallback = 'حصلت مشكلة. حاول تاني.') {
  if (!error?.response) return 'مش قادرين نوصل للسيرفر. اتأكد إن الإنترنت شغال وإن الـ API شغال.';
  return error.response.data?.message || fallback;
}

/** Resolve server-relative media paths (e.g. /media/...) against the API host. */
export const mediaUrl = (url) => (!url ? '' : url.startsWith('/') ? API_ORIGIN + url : url);

const d = (r) => r.data;

// Guards against an API that ignores the storeType filter: without this, plain restaurants would show up as home kitchens.
const onlyTypes = (rows, storeType) => {
  if (!storeType) return rows;
  const wanted = storeType.split(',');
  return rows.filter((r) => wanted.includes(r.storeType || 'Restaurant'));
};

export const catalogApi = {
  restaurants: (params = {}) => api.get('/catalog/restaurants', { params }).then(d).then((rows) => onlyTypes(rows, params.storeType)),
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
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }).then(d),
  otpRequest: (phone) => api.post('/auth/otp/request', { phone }).then(d),
  otpVerify: (payload) => api.post('/auth/otp/verify', payload).then(d),
  logout: (refreshToken) => api.post('/auth/logout', { refreshToken }).catch(() => {}),
  resetPassword: (payload) => api.post('/auth/reset-password', payload).then(d),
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
  kitchen: (id) => api.get(`/management/home-kitchens/${id}`).then(d),
  saveProfile: (id, payload) => api.put(`/management/home-kitchens/${id}/profile`, payload).then(d),
  setDaily: (id, productId, payload) => api.put(`/management/home-kitchens/${id}/dishes/${productId}`, payload).then(d),
  kitchenBanquets: (id) => api.get(`/management/home-kitchens/${id}/banquets`).then(d),
  quote: (id, requestId, payload) => api.post(`/management/home-kitchens/${id}/banquets/${requestId}/quote`, payload).then(d),
};

export const meApi = {
  get: () => api.get('/me').then(d),
  update: (payload) => api.put('/me', payload).then(d),
  changePassword: (payload) => api.post('/me/password', payload).then(d),
  addresses: () => api.get('/me/addresses').then(d),
  addAddress: (payload) => api.post('/me/addresses', payload).then(d),
  updateAddress: (id, payload) => api.put(`/me/addresses/${id}`, payload).then(d),
  deleteAddress: (id) => api.delete(`/me/addresses/${id}`),
  favorites: () => api.get('/me/favorites').then(d),
  favoriteIds: () => api.get('/me/favorites/ids').then(d),
  addFavorite: (id) => api.put(`/me/favorites/${id}`),
  removeFavorite: (id) => api.delete(`/me/favorites/${id}`),
};

export const ordersApi = {
  create: (payload) => api.post('/orders', payload).then(d),
  mine: (scope) => api.get('/orders/mine', { params: scope ? { scope } : {} }).then(d),
  get: (id) => api.get(`/orders/${id}`).then(d),
  cancel: (id, reason) => api.post(`/orders/${id}/cancel`, { reason }).then(d),
  review: (id, payload) => api.post(`/orders/${id}/review`, payload).then(d),
};

export const platformApi = {
  rules: () => api.get('/platform/checkout-rules').then(d),
  rewards: () => api.get('/me/rewards').then(d),
  settings: () => api.get('/admin/platform-settings').then(d),
  saveSettings: (payload) => api.put('/admin/platform-settings', payload).then(d),
};

export const issuesApi = {
  report: (orderId, payload) => api.post(`/orders/${orderId}/issues`, payload).then(d),
  list: (status) => api.get('/admin/issues', { params: { status } }).then(d),
  resolve: (id, payload) => api.post(`/admin/issues/${id}/resolve`, payload).then(d),
};

export const partnersApi = {
  apply: (payload) => api.post('/partners/apply', payload).then(d),
  list: (status) => api.get('/admin/applications', { params: { status } }).then(d),
  review: (id, payload) => api.post(`/admin/applications/${id}/review`, payload).then(d),
};

export const paymentsApi = {
  methods: () => api.get('/payments/methods').then(d),
  checkout: (orderId) => api.post(`/payments/orders/${orderId}/checkout`).then(d),
};

export const managementApi = {
  myRestaurants: () => api.get('/management/restaurants/mine').then(d),
  createRestaurant: (payload) => api.post('/management/restaurants', payload).then(d),
  updateRestaurant: (id, payload) => api.put(`/management/restaurants/${id}`, payload).then(d),
  setOpen: (id, isOpen) => api.patch(`/management/restaurants/${id}/availability`, { isOpen }).then(d),
  setBusy: (id, extraMinutes, durationMinutes) => api.patch(`/management/restaurants/${id}/busy`, { extraMinutes, durationMinutes }).then(d),
  menu: (id) => api.get(`/management/restaurants/${id}/menu`).then(d),
  addCategory: (id, payload) => api.post(`/management/restaurants/${id}/categories`, payload).then(d),
  updateCategory: (id, cid, payload) => api.put(`/management/restaurants/${id}/categories/${cid}`, payload).then(d),
  deleteCategory: (id, cid) => api.delete(`/management/restaurants/${id}/categories/${cid}`),
  addProduct: (id, payload) => api.post(`/management/restaurants/${id}/products`, payload).then(d),
  updateProduct: (id, pid, payload) => api.put(`/management/restaurants/${id}/products/${pid}`, payload).then(d),
  setProductAvailable: (id, pid, isAvailable) => api.patch(`/management/restaurants/${id}/products/${pid}/availability`, { isAvailable }).then(d),
  hours: (id) => api.get(`/management/restaurants/${id}/hours`).then(d),
  setHours: (id, hours) => api.put(`/management/restaurants/${id}/hours`, { hours }).then(d),
  zones: (id) => api.get(`/management/restaurants/${id}/zones`).then(d),
  setZones: (id, zones) => api.put(`/management/restaurants/${id}/zones`, { zones }).then(d),
  stats: (id, days = 7) => api.get(`/management/restaurants/${id}/stats`, { params: { days } }).then(d),
  team: (id) => api.get(`/management/restaurants/${id}/team`).then(d),
  addMember: (id, payload) => api.post(`/management/restaurants/${id}/team`, payload).then(d),
  removeMember: (id, memberId) => api.delete(`/management/restaurants/${id}/team/${memberId}`).then(d),
  finance: (id, params) => api.get(`/management/restaurants/${id}/finance`, { params }).then(d),
  cashHandovers: (id) => api.get(`/management/restaurants/${id}/cash-handovers`).then(d),
  decideCash: (id, handoverId, accept) => api.post(`/management/restaurants/${id}/cash-handovers/${handoverId}/${accept ? 'confirm' : 'reject'}`).then(d),
  importMenu: (id, payload) => api.post(`/management/restaurants/${id}/menu/import`, payload).then(d),
  reviews: (id) => api.get(`/management/restaurants/${id}/reviews`).then(d),
  replyReview: (id, rid, reply) => api.post(`/management/restaurants/${id}/reviews/${rid}/reply`, { reply }).then(d),
  orders: (params = {}) => api.get('/management/orders', { params }).then(d),
  updateOrderStatus: (orderId, status, note) => api.patch(`/management/orders/${orderId}/status`, { status, note }).then(d),
  uploadImage: (file) => { const fd = new FormData(); fd.append('file', file); return api.post('/uploads/images', fd).then(d); },
};

export const adminApi = {
  banners: () => api.get('/admin/banners').then(d),
  createBanner: (payload) => api.post('/admin/banners', payload).then(d),
  updateBanner: (id, payload) => api.put(`/admin/banners/${id}`, payload).then(d),
  deleteBanner: (id) => api.delete(`/admin/banners/${id}`).then(d),
  broadcasts: () => api.get('/admin/broadcasts').then(d),
  sendBroadcast: (payload) => api.post('/admin/broadcasts', payload).then(d),
  estimateBroadcast: (params) => api.get('/admin/broadcasts/estimate', { params }).then(d),
  reports: (params) => api.get('/admin/reports', { params }).then(d),
  dashboard: (days = 14) => api.get('/admin/dashboard', { params: { days } }).then(d),
  users: (params = {}) => api.get('/admin/users', { params }).then(d),
  setUserActive: (id, isActive) => api.patch(`/admin/users/${id}/status`, { isActive }).then(d),
  updateRestaurant: (id, payload) => api.patch(`/admin/restaurants/${id}`, payload).then(d),
  areas: () => api.get('/admin/areas').then(d),
  admins: () => api.get('/admin/admins').then(d),
  createAdmin: (payload) => api.post('/admin/admins', payload).then(d),
  setAdminPermissions: (id, permissions) => api.put(`/admin/admins/${id}/permissions`, { fullName: '', email: '', permissions }).then(d),
  audit: (params = {}) => api.get('/admin/audit', { params }).then(d),
  createArea: (payload) => api.post('/admin/areas', payload).then(d),
  updateArea: (id, payload) => api.put(`/admin/areas/${id}`, payload).then(d),
};

export const deliveryApi = {
  couriers: () => api.get('/delivery/couriers').then(d),
  createCourier: (payload) => api.post('/delivery/couriers', payload).then(d),
  assign: (orderId, courierId) => api.post(`/delivery/orders/${orderId}/assign`, { courierId }).then(d),
  autoAssign: (orderId) => api.post(`/delivery/orders/${orderId}/auto-assign`).then(d),
  me: () => api.get('/delivery/me').then(d),
  setShift: (isOnShift) => api.patch('/delivery/me/shift', { isOnShift }).then(d),
  myOrders: (scope) => api.get('/delivery/my-orders', { params: scope ? { scope } : {} }).then(d),
  updateStatus: (orderId, status, deliveryCode) => api.patch(`/delivery/orders/${orderId}/status`, { status, deliveryCode }).then(d),
  accept: (orderId) => api.post(`/delivery/orders/${orderId}/accept`).then(d),
  decline: (orderId) => api.post(`/delivery/orders/${orderId}/decline`).then(d),
  cash: () => api.get('/delivery/cash').then(d),
  myCash: () => api.get('/delivery/me/cash').then(d),
  requestHandover: (payload) => api.post('/delivery/me/cash-handovers', payload).then(d),
  cancelHandover: (id) => api.delete(`/delivery/me/cash-handovers/${id}`),
  pendingHandovers: () => api.get('/delivery/cash-handovers/pending').then(d),
  decideHandover: (id, accept) => api.post(`/delivery/cash-handovers/${id}/${accept ? 'confirm' : 'reject'}`).then(d),
  recordHandover: (courierId, payload) => api.post(`/delivery/couriers/${courierId}/cash-handovers`, payload).then(d),
  handovers: (courierId) => api.get(`/delivery/couriers/${courierId}/cash-handovers`).then(d),
  updateLocation: (payload) => api.post('/delivery/locations', payload).then(d),
  track: (orderId) => api.get(`/delivery/orders/${orderId}/tracking`).then(d),
};

export const financeApi = {
  overview: (params = {}) => api.get('/admin/finance/overview', { params }).then(d),
  settlements: (params = {}) => api.get('/admin/finance/settlements', { params }).then(d),
  createSettlement: (payload) => api.post('/admin/finance/settlements', payload).then(d),
  markPaid: (id, payload) => api.patch(`/admin/finance/settlements/${id}/pay`, payload).then(d),
  topUpRequests: (params = {}) => api.get('/admin/wallet/top-up-requests', { params }).then(d),
  reviewTopUp: (id, payload) => api.post(`/admin/wallet/top-up-requests/${id}/review`, payload).then(d),
  topUpProof: (id) => api.get(`/admin/wallet/top-up-requests/${id}/proof`, { responseType: 'blob' }).then((r) => URL.createObjectURL(r.data)),
};

export const notificationsApi = {
  list: () => api.get('/notifications').then(d),
  markRead: (id) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.post('/notifications/read-all'),
};

export const walletApi = {
  get: () => api.get('/wallet').then(d),
  paymentOptions: () => api.get('/wallet/payment-options').then(d),
  submitTopUp: (formData) => api.post('/wallet/top-up-requests', formData).then(d),
};

export const couponsApi = {
  validate: (payload) => api.post('/coupons/validate', payload).then(d),
  list: () => api.get('/coupons').then(d),
  create: (payload) => api.post('/coupons', payload).then(d),
  update: (id, payload) => api.put(`/coupons/${id}`, payload).then(d),
  deactivate: (id) => api.delete(`/coupons/${id}`),
};

export default api;

function buildHub(path) {
  return new HubConnectionBuilder()
    // Renew a stale access token before (re)connecting.
    .withUrl(`${API_ORIGIN}${path}`, { accessTokenFactory: async () => {
      const token = tokenStore.get();
      try { const exp = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000; if (exp - Date.now() < 30000) return await refreshSession(); } catch { /* use as is */ }
      return token || '';
    } })
    .withAutomaticReconnect()
    .configureLogging(LogLevel.Warning)
    .build();
}

export async function connectOrderTracking(orderId, handlers = {}) {
  const connection = buildHub('/hubs/tracking');
  if (handlers.onLocation) connection.on('CourierLocationUpdated', handlers.onLocation);
  if (handlers.onStatus) connection.on('OrderStatusChanged', handlers.onStatus);
  if (handlers.onAssigned) connection.on('OrderAssigned', handlers.onAssigned);
  connection.onreconnected(() => connection.invoke('JoinOrderTracking', orderId).catch(() => {}));
  await connection.start();
  await connection.invoke('JoinOrderTracking', orderId);
  return connection;
}

export async function connectNotifications(onNotification) {
  if (!tokenStore.get()) return null;
  const connection = buildHub('/hubs/notifications');
  connection.on('NotificationReceived', onNotification);
  await connection.start();
  return connection;
}
